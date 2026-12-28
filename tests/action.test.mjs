import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {render,runAction,apiReader} from '../src/action.mjs';
import {unpack} from '../src/core.mjs';

const sha='b'.repeat(40);
const note='The job was not acquired by Runner of type hosted even after multiple attempts.';
const item={id:50,run_id:42,name:'build | [link](https://invalid.example)\n::error::injected',
  labels:['macos-15'],runner_id:0,run_attempt:1,steps:[],status:'completed',conclusion:'cancelled',
  check_run_url:'https://api.github.com/repos/org/app/check-runs/98'};
const run={id:42,repository:{full_name:'org/app'},head_sha:sha,run_attempt:1,event:'push',name:'CI',
  created_at:new Date(Date.now()-5000).toISOString(),status:'completed',conclusion:'failure'};
const env={GITHUB_SERVER_URL:'https://github.com',GITHUB_REPOSITORY:'org/app','INPUT_RUN-ID':'42',INPUT_TOKEN:'unit-test-placeholder'};
const result=(jobs,extra={})=>render(unpack({repo:'org/app',...run,attempt:1,sha,jobs,...extra})).outputs;
const lost={...item,annotations:[{message:note}]};
async function outputs(t) {
  const dir=await mkdtemp(join(tmpdir(),'mq-action-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return {...env,GITHUB_OUTPUT:join(dir,'out'),GITHUB_STEP_SUMMARY:join(dir,'summary')};
}
function api(calls,allowChecks=true) {
  return async (url,options)=>{
    assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,'Bearer '+env.INPUT_TOKEN);
    assert.ok(options.signal);
    const root='https://api.github.com/repos/org/app/';
    assert.ok(url.startsWith(root));
    const path=url.slice(root.length);
    calls.push(path);
    const json=d=>({ok:true,json:async()=>d});
    if (path==='actions/runs/42') return json(run);
    if (path==='actions/runs/42/jobs?filter=all&per_page=100&page=1') return json({total_count:1,jobs:[item]});
    if (path==='check-runs/98/annotations?per_page=100') return allowChecks?json([{message:note}]):{status:403,ok:false};
    assert.fail('unexpected path');
  };
}
test('Action uses only GET and writes bounded, safe outputs plus a preflight command',async t=>{
  const files=await outputs(t),calls=[];
  const action=await runAction(files,api(calls));
  assert.equal(calls.length,3);
  assert.deepEqual(action.outputs,{decision:'preflight',confirmed:1,active:1,recovered:0,uncertain:0,'candidate-job-id':50});
  const md=await readFile(files.GITHUB_STEP_SUMMARY,'utf8');
  const out=await readFile(files.GITHUB_OUTPUT,'utf8');
  assert.match(out,/^candidate-job-id=50$/m);
  assert.match(md,/gh macqueue rescue https:\/\/github.com\/org\/app\/actions\/runs\/42/);
  assert.doesNotMatch(md+out,/invalid\.example|injected|unit-test-placeholder|--execute|not acquired/);
});
test('missing Checks read permission yields incomplete, not a retry recommendation',async t=>{
  const action=await runAction(await outputs(t),api([],false));
  assert.equal(action.outputs.decision,'incomplete');
  assert.equal(action.outputs.uncertain,1);
  assert.equal(action.outputs['candidate-job-id'],'');
  assert.doesNotMatch(action.markdown,/gh macqueue rescue/);
});
test('fail before contacting any other server or accepting an invalid run ID',async t=>{
  const files=await outputs(t),calls=[];
  for (const over of [{GITHUB_REPOSITORY:'../escape'},{'INPUT_RUN-ID':'4\nX=1'},{'INPUT_RUN-ID':'42/job/88'},
    {GITHUB_SERVER_URL:'https://elsewhere.invalid'},{'INPUT_RUN-ID':''},{INPUT_TOKEN:''}]) {
    await assert.rejects(runAction({...files,...over},api(calls)));
  }
  await assert.rejects(apiReader('test',api(calls))('https://example.org'));
  assert.equal(calls.length,0);
});
test('Action differentiates mixed failures, protected workflows, queueing, success and recovery',()=>{
  const success={...item,conclusion:'success'};
  const fail={...item,steps:[{}],conclusion:'failure'};
  for (const [jobs,over,expected] of [
    [[],{},'out-of-scope'],[[lost],{partial:true},'incomplete'],[[lost],{event:'pull_request'},'review'],
    [[lost],{name:'Publish'},'review'],[[{...item,status:'queued',conclusion:null}],{},'wait'],
    [[fail],{},'inspect-steps'],[[success],{},'clear'],
    [[lost,{...fail,id:71,name:'lint'}],{},'review'],
    [[lost,{...success,id:80,run_attempt:2}],{attempt:2},'recovered']
  ]) {
    const out=result(jobs,over);
    assert.equal(out.decision,expected);
    assert.equal(out['candidate-job-id'],'');
  }
});
test('Action table truncation keeps the aggregate and puts unresolved jobs first',()=>{
  const jobs=[...Array.from({length:80},(_,i)=>({...item,id:100+i,name:'test '+i,conclusion:'success'})),lost];
  const {markdown,outputs}=render(unpack({repo:'org/app',...run,attempt:1,sha,jobs}));
  assert.match(markdown,/Showing 40 of 81/);
  assert.match(markdown,/job\/50\)/);
  assert.equal(outputs.confirmed,1);
});
