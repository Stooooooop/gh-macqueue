import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseURL,unpack,scan,analyze,classify,seconds,report,checkRetry,ticket,macJob} from '../src/core.mjs';
import {verify,retry} from '../macqueue.mjs';
const target='https://github.com/org/app/actions/runs/12';
const sha='a'.repeat(40);
const msg='The job was not acquired by Runner of type hosted even after multiple attempts.';
const capacity='Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.';
const meta={id:12,repository:{full_name:'org/app'},head_repository:{full_name:'org/app'},head_branch:'main',head_sha:sha,
  run_attempt:1,event:'push',name:'CI',created_at:new Date(Date.now()-2000000).toISOString(),status:'completed',conclusion:'failure'};
const item={id:14,run_id:12,run_attempt:1,name:'test (macos-15)',labels:['macos-15'],status:'completed',conclusion:'cancelled',
  steps:[],runner_id:0,runner_name:'',check_run_url:'https://api.github.com/repos/org/app/check-runs/120',
  created_at:'2026-12-10T13:00:10Z',started_at:'2026-12-10T13:00:11Z',completed_at:'2026-12-10T13:15:11Z'};
const confirmed={...item,annotations:[{message:msg}]};
const raw=(jobs,extra={})=>unpack({repo:'org/app',id:12,sha,event:'push',created_at:meta.created_at,attempt:1,
  status:'completed',conclusion:'failure',jobs,...extra});
const one=(over={})=>raw([{...confirmed,...over}]).runs[0].jobs[0];
function fake({jobs=[item],run=meta,ann=[{message:msg}],head=sha,tags=[],calls=[],refresh}={}){
  let reads=0;
  return async path=>{
    calls.push(path);
    if(path==='repos/org/app/actions/runs/12')return refresh?refresh(++reads):run;
    if(path.includes('/jobs?filter=all&per_page=100&page=')){
      const i=(Number(path.split('=').at(-1))-1)*100;
      return {total_count:jobs.length,jobs:jobs.slice(i,i+100)};
    }
    if(path==='repos/org/app/check-runs/120/annotations?per_page=100'){
      if(ann instanceof Error)throw ann;
      return ann;
    }
    if(path==='repos/org/app/git/ref/heads/main')return {ref:'refs/heads/main',object:{sha:head}};
    if(path==='repos/org/app/git/matching-refs/tags/main')return tags;
    assert.fail('Unexpected path '+path);
  };
}
test('parse native run, job, attempt and query URLs',()=>{
  for(const x of ['','?foo=z','/attempts/2','/job/522#step:2:1','/jobs/3/'])assert.deepEqual(parseURL(target+x),{repo:'org/app',id:12});
});
test('reject credentials, untrusted hosts, bogus identifiers and path traversal',()=>{
  for(const u of ['http://github.com/org/app/actions/runs/2',target.replace('org','u@org'),
    target.replace('github.com','github.com.evil'),target.replace('app','..'),target+';pwd',target+'9'.repeat(25),''])
    assert.throws(()=>parseURL(u));
});
test('requires the acquisition annotation and empty runner and step fields',()=>{
  assert.equal(classify(one()),'lost');
  assert.equal(seconds(one()),901);
  assert.equal(classify(one({annotations:[capacity]})),'suspect');
  assert.equal(classify(one({annotations:[]})),'suspect');
  assert.equal(classify(one({runner_id:null,runner_name:null})),'suspect');
  assert.equal(classify(one({steps:null})),'suspect');
  assert.equal(classify(one({annotations:[msg,'billing warning']})),'other');
  assert.equal(classify(one({runner_id:2})),'other');
  assert.equal(classify(one({runner_name:'mac1'})),'other');
});
test('non-empty steps, cancelled by a human, skips and pending jobs never authorize',()=>{
  for(const [over,result] of [[{steps:[{}],conclusion:'failure'},'failure'],[{steps:[{}]},'interrupted'],
    [{status:'queued'},'waiting'],[{status:'in_progress'},'running'],[{conclusion:'skipped'},'skip'],
    [{annotations:[msg,'Cancelled by a user']} ,'other']])assert.equal(classify(one(over)),result);
});
test('label selection excludes self-hosted and linux jobs named macos',()=>{
  for(const label of ['macos-latest','macos-26-intel','macos-15','xcode-27','macos-15-xlarge'])assert.equal(macJob(one({labels:[label]})),true);
  for(const labels of [['ubuntu-latest'],['self-hosted','macos-15'],[],['macos-any'],['xcode-script']])assert.equal(macJob(one({labels})),false);
});
test('scope by run, deduplicate jobs, do not overmatch repeated matrix names',()=>{
  assert.equal(analyze(raw([confirmed,confirmed])).lost,1);
  assert.equal(raw([confirmed,confirmed]).runs[0].partial,true);
  const b={...confirmed,id:15,conclusion:'success'};
  const summary=analyze(raw([confirmed,b]));
  assert.equal(summary.lanes.length,2);assert.equal(summary.recovered,0);
  assert.equal(analyze(raw([confirmed,{...b,run_attempt:2}])).recovered,1);
  assert.equal(analyze(raw([confirmed,{...b,run_attempt:2,labels:['xcode-27']}])).recovered,0);
});
test('never extrapolate missing or negative intervals',()=>{
  assert.equal(seconds(one({created_at:null})),null);assert.equal(seconds(one({completed_at:'2026-12-08T01:00:01Z'})),null);
  assert.equal(seconds(one({steps:[{}]})),null);
});
test('public reconstruction and JSON round trip',()=>{
  const x=unpack(JSON.parse(readFileSync(new URL('../examples/public-cases.json',import.meta.url))));
  assert.deepEqual(unpack(x),x);
  const a=analyze(x);
  assert.deepEqual([a.lanes.length,a.count,a.lost,a.active,a.recovered,a.timed,a.wait],[3,10,7,1,2,4,3656]);
  assert.ok(report(x).includes('4/7'));assert.ok(ticket(a.lanes[0]).includes('152424015961'));
});
test('reject malformed snapshots, duplicates and cross-run jobs',()=>{
  for(const x of [null,{},[],{runs:[]},{schema:'unknown'}, {repo:'x/y',id:2,jobs:[confirmed]},{repo:'../../bad',id:12,jobs:[]},
    {runs:[raw([]).runs[0],raw([]).runs[0]]}])assert.throws(()=>unpack(x));
});
test('redact raw check text, machine name, arbitrary metadata and step payloads',()=>{
  const data=raw([{...confirmed,steps:[{name:'DO_NOT_INCLUDE'}],annotations:['DO_NOT_INCLUDE'],runner_name:'DO_NOT_INCLUDE',note:'DO_NOT_INCLUDE'}]);
  assert.ok(!JSON.stringify(data).includes('DO_NOT_INCLUDE'));
});
test('read all pages and use check_run_url, not job ID',async()=>{
  const calls=[],jobs=[...Array.from({length:100},(_,i)=>({...item,id:1000+i,labels:['ubuntu-latest']})),item];
  const {data}=await scan(target,fake({calls,jobs}));
  assert.equal(calls.length,4);assert.equal(data.runs[0].jobs.length,101);assert.equal(analyze(data).lost,1);
  assert.ok(calls.at(-1).includes('/check-runs/120/'));
});
test('do not fetch foreign URLs or mark unavailable annotations as confirmed',async()=>{
  for(const opts of [{jobs:[{...item,check_run_url:'https://bad.com/123'}]},{ann:new Error('403')},{ann:Array(100).fill(msg)}]){
    const calls=[];const {data}=await scan(target,fake({...opts,calls}));
    assert.equal(analyze(data).lost,0);assert.ok(calls.every(path=>path.startsWith('repos/org/app/')));
  }
});
test('refuse incomplete, sensitive, old, mixed or repeated attempts',()=>{
  for(const over of [{attempt:2},{name:'Release pipeline'},{event:'pull_request'},{partial:true},{created_at:'2021-01-01T00:00:00Z'},{status:'queued'}])
    assert.ok(checkRetry(raw([confirmed],over).runs[0],14));
  for(const j of [{name:'deploy',conclusion:'skipped'},{name:'lint',conclusion:'failure'}])
    assert.ok(checkRetry(raw([confirmed,{...item,id:15,...j}]).runs[0],14));
});
test('refuse different sha, stale branch, tags, other repositories and races',async()=>{
  for(const opt of [{head:'e'.repeat(40)},{tags:[{ref:'refs/tags/main'}]},{run:{...meta,head_repository:{full_name:'fork/app'}}},
    {refresh:i=>i===1?meta:{...meta,run_attempt:2}}]) await assert.rejects(verify(target,14,sha,fake(opt)));
  await assert.rejects(verify(target,14,'b'.repeat(40),fake()));
});
test('default no mutation, cancelled confirmation no mutation, one scoped mock POST on approval',async()=>{
  const posted=[],post=async path=>posted.push(path);
  await retry(target,'14',sha,false,async()=>true,fake(),post);
  await assert.rejects(retry(target,'14',sha,true,async()=>false,fake(),post));
  assert.equal(posted.length,0);
  await retry(target,'14',sha,true,async()=>true,fake(),post);
  assert.deepEqual(posted,['repos/org/app/actions/jobs/14/rerun']);
});
test('revalidate the whole workflow after confirmation',async()=>{
  const posted=[];
  await assert.rejects(retry(target,'14',sha,true,async()=>true,fake({refresh:i=>i>2?{...meta,run_attempt:2}:meta}),path=>posted.push(path)));
  assert.equal(posted.length,0);
});

import { audit,byLabel } from '../src/core.mjs';
test('repository audit validates scope, limits and label totals',async()=>{
  const get=fake();
  const data=await audit('org/app',3,async path=>{
    if(path.includes('runs?status=')){
      assert.ok(path.includes('per_page=3&created=%3E%3D'));return {workflow_runs:[{id:12},{id:12}]};
    }
    return get(path);
  });
  assert.equal(data.runs.length,1);
  assert.deepEqual(byLabel(analyze(data)),[{label:'macos-15',count:1,tries:1,lost:1,recovered:0}]);
  await assert.rejects(audit('org/app',31,get));
  await assert.rejects(audit('org/../evil',1,get));
});
test('extract only a well-formed GitHub correlation ID, never free-form annotation text',()=>{
  const id='1da03dea-b842-4915-8294-77703c13bf32';
  const data=raw([{...confirmed,annotations:[msg,'Internal server error. Correlation ID: '+id+' private details']}]);
  assert.equal(data.runs[0].jobs[0].correlation,id);
  assert.ok(ticket(analyze(data).lanes[0]).includes(id));
  assert.ok(!JSON.stringify(data).includes('private details'));
  assert.equal(one({annotations:['Correlation ID: invalid']}).correlation,'');
});

import {rescue} from '../macqueue.mjs';
test('rescue discovers exactly one job and rechecks it at confirmation',async()=>{
  const posted=[];
  const post=p=>posted.push(p);
  assert.match(await rescue(target,false,undefined,fake(),post),/尚未发送/);
  assert.deepEqual(posted,[]);
  await rescue(target,true,async (run,id)=>run.repo==='org/app' && id==='14',fake(),post);
  assert.deepEqual(posted,['repos/org/app/actions/jobs/14/rerun']);
});
test('rescue declines a job URL, a repeated matrix label or two active failures',async()=>{
  const writes=[];
  for(const [url,jobs] of [[target+'/job/55',[item]],[target,[item,{...item,id:16}]],
    [target,[item,{...item,id:16,conclusion:'success'}]],[target,[{...item,steps:[{}]}]]]) {
    await assert.rejects(rescue(url,true,async()=>true,fake({jobs}),p=>writes.push(p)));
  }
  assert.deepEqual(writes,[]);
});
test('ignore fabricated annotations on live jobs and truncated sensitive names',async()=>{
  const {data}=await scan(target,fake({jobs:[{...confirmed,check_run_url:undefined}]}));
  assert.equal(analyze(data).lost,0);
  const long={...item,name:'test'.repeat(70)+' deploy'};
  await assert.rejects(verify(target,14,sha,fake({jobs:[long]})));
  assert.ok(!macJob(one({labels:['macos-15',...Array(25).fill('x'),'self-hosted']})));
});
test('a fresh run with a different origin or branch never authorizes a retry',async()=>{
  for (const change of [{event:'pull_request'},{head_branch:'other'},{id:23},{head_repository:{full_name:'fork/app'}}])
    await assert.rejects(verify(target,14,sha,fake({refresh:i=>i===1?meta:{...meta,...change}})));
});
