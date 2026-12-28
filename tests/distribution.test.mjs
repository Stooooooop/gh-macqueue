import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const cli=join(root,'gh-macqueue');
const example=join(root,'examples/synthetic-mixed.json');
const invoke=(cwd,...argv)=>spawnSync(process.execPath,argv,{cwd,encoding:'utf8',timeout:10000});
async function temp(t) {
  const d=await mkdtemp(join(tmpdir(),'mq-distribution-'));
  t.after(()=>rm(d,{recursive:true,force:true}));
  return d;
}
test('portable project skill runs outside the source tree and will not merge or retry',async t=>{
  const d=await temp(t);
  const first=invoke(d,cli,'install-skill','--project');
  assert.equal(first.status,0,first.stderr);
  const skill=join(d,'.agents/skills/macqueue/scripts/macqueue.mjs');
  const demo=invoke(d,skill,'demo','--json');
  assert.equal(demo.status,0,demo.stderr);
  const expected=JSON.parse(invoke(d,cli,'demo','--json').stdout);
  assert.deepEqual(JSON.parse(demo.stdout),expected);
  assert.equal(expected.confirmed,7);
  assert.equal(expected.recovered,2);
  assert.equal(expected.jobs.filter(j=>j.preflight_candidate).length,0);
  assert.equal(invoke(d,cli,'install-skill','--project').status,1);
  assert.equal(invoke(d,skill,'rescue','https://github.com/org/app/actions/runs/42','--execute').status,1);
  assert.doesNotMatch(await readFile(skill,'utf8'),/--execute|'POST'|--method','PATCH/);
});
test('machine-readable output covers a mixed snapshot and does not authorize preflight',async t=>{
  const d=await temp(t);
  const res=invoke(d,cli,'inspect',example,'--json');
  assert.equal(res.status,0,res.stderr);
  const summary=JSON.parse(res.stdout);
  assert.equal(summary.tasks,5);
  assert.equal(summary.confirmed,1);
  assert.ok(summary.jobs.every(j=>!j.preflight_candidate));
});
test('no overwrite and no disclosure of malformed JSON contents',async t=>{
  const d=await temp(t);
  await writeFile(join(d,'out.md'),'existing');
  assert.equal(invoke(d,cli,'inspect',example,'--md','out.md').status,1);
  assert.equal(await readFile(join(d,'out.md'),'utf8'),'existing');
  await writeFile(join(d,'bad.json'),'SENSITIVE_PAYLOAD');
  const res=invoke(d,cli,'inspect','bad.json');
  assert.equal(res.status,1);
  assert.doesNotMatch(res.stderr,/SENSITIVE_PAYLOAD/);
});
test('reject unexpected execution flags, ambiguous options and mixed JSON output',async t=>{
  const d=await temp(t);
  for (const args of [['demo','--execute'],['demo','--json','--md','output.md'],['rescue','--job','14'],
    ['retry','--execute','--execute'],['install-skill'],['inspect',example,'--limit','10']])
    assert.equal(invoke(d,cli,...args).status,1);
});

test('locale flags and environment change human output but leave machine results unchanged',async t=>{
  const d=await temp(t);
  const en=invoke(d,cli,'--lang','en','demo','--md','report.md');
  const zh=invoke(d,cli,'demo','--lang=zh');
  assert.equal(en.status,0,en.stderr);
  assert.match(en.stdout,/Recovered jobs 2/);
  assert.doesNotMatch(en.stdout,/[\u4E00-\u9FFF]/);
  assert.match(zh.stdout,/2 个恢复/);
  assert.doesNotMatch(await readFile(join(d,'report.md'),'utf8'),/[\u4E00-\u9FFF]/);
  assert.match(invoke(d,cli,'help','--lang','en').stdout,/Read-only/);
  for(const lang of ['zh','en']){
    const env={...process.env,MACQUEUE_LANG:lang};
    const result=spawnSync(process.execPath,[cli,'demo'],{cwd:d,env,encoding:'utf8'});
    assert.match(result.stdout,lang==='en'?/Recovered jobs 2/:/2 个恢复/);
  }
  assert.equal(invoke(d,cli,'--lang','zh','demo','--json').stdout,
    invoke(d,cli,'demo','--json','--lang','en').stdout);
  assert.equal(invoke(d,cli,'demo','--lang','ja').status,1);
  assert.equal(invoke(d,cli,'--lang','zh','demo','--lang=en').status,1);
  assert.match(invoke(d,cli,'scan','bad','--lang=en').stderr,/full GitHub run URL/);
  assert.match(invoke(d,cli,'scan','bad','--lang=zh').stderr,/请粘贴/);
  const portable=join(root,'skills/macqueue/scripts/macqueue.mjs');
  assert.match(invoke(d,portable,'demo','--lang','zh').stdout,/2 个恢复/);
  assert.match(invoke(d,portable,'demo','--lang','en').stdout,/Recovered jobs 2/);
});
