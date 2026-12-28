#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { homedir } from 'node:os';
import { mkdir,copyFile,constants } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { pick,scan,analyze,checkRetry,urlOf } from './src/core.mjs';
import { cliLanguage,diagnose,github,readUsage } from './src/diagnose.mjs';

const call=promisify(execFile);
const helpText=()=>readUsage().replaceAll('node macqueue.mjs','gh macqueue')+'\n'+
'gh macqueue install-skill (--user | --project)\n'+
'gh macqueue rescue RUN_URL [--execute]\n'+
'gh macqueue retry RUN_URL --job ID --sha FULL_SHA [--execute]\n'+
pick('默认只读。仅在指定 --execute 并经终端再次确认后，才会请求重跑作业及其下游。',"Read-only by default. Reruns may include dependent jobs and require both --execute and terminal confirmation.");

async function submit(path) {
  try {
    await call('gh',['api','--hostname','github.com','--method','POST',path,'--silent'],
      {timeout:35000,env:{...process.env,GH_PROMPT_DISABLED:'1'}});
  } catch {
    throw Error(pick('重试请求未确认。请在 Actions 检查最新状态，请勿直接重复执行。',"Retry submission is uncertain. Check Actions before submitting again."));
  }
}
function requireRunURL(raw) {
  if (!/^https:\/\/github\.com\/[^/?#]+\/[^/?#]+\/actions\/runs\/\d+\/?(?:[?#]\S*)?$/i.test(raw))
    throw Error(pick('预检和重试仅接受运行主页链接，请移除 job 或 attempts 后缀。',"Use the run homepage for preflight and retry. Remove the job or attempts suffix."));
}
export async function verify(raw,id,sha,get=github,now=Date.now()) {
  requireRunURL(raw);
  const {data,meta}=await scan(raw,get);
  const r=data.runs[0];
  const blocked=checkRetry(r,id,now);
  if (blocked)throw Error(blocked);
  if (!sha || r.sha!==sha || meta.head_repository?.full_name?.toLowerCase()!==r.repo.toLowerCase())
    throw Error(pick('提交或来源仓库不匹配',"The commit or source repository differs."));
  const branch=meta.head_branch;
  if (!branch || !/^[a-z0-9][a-z0-9_./-]*$/i.test(branch) || branch.includes('..')||branch.split('/').some(part=>part==='.'||!part))
    throw Error(pick('分支信息不完整',"Incomplete branch information."));
  const base='repos/'+r.repo+'/git/ref/';
  const head=await get(base+'heads/'+branch);
  if (head.ref!=='refs/heads/'+branch || head.object?.sha!==sha)throw Error(pick('分支已有更新或目标不是分支',"The branch moved or the target is not a branch."));
  // A tag of the same name makes the push ambiguous. Do not retry if the lookup is inconclusive.
  const tags=await get('repos/'+r.repo+'/git/matching-refs/tags/'+branch);
  if (!Array.isArray(tags) || tags.some(t=>t.ref==='refs/tags/'+branch)) throw Error(pick('同名标签或标签信息不明',"A tag shares this name or tag information is unavailable."));
  const latest=await get('repos/'+r.repo+'/actions/runs/'+r.id);
  if (latest.id!==r.id || latest.head_branch!==branch || latest.event!=='push' ||
      latest.repository?.full_name?.toLowerCase()!==r.repo.toLowerCase() ||
      latest.head_repository?.full_name?.toLowerCase()!==r.repo.toLowerCase() ||
      latest.run_attempt!==1 || latest.head_sha!==sha || latest.status!=='completed' || latest.conclusion!=='failure')
    throw Error(pick('运行状态已变更',"Run state changed."));
  return r;
}
export async function retry(raw,id,sha,execute,confirm,get=github,post=submit) {
  if (!Number.isSafeInteger(Number(id))||!/^[1-9]\d*$/.test(id)||!/^[a-f0-9]{40}$/.test(sha)) throw Error(pick('需要正整数 --job 和完整的小写 40 位 --sha。',"Supply a positive --job ID and a full 40-character lowercase --sha."));
  const r=await verify(raw,id,sha,get);
  if (!execute) return pick('预检通过，尚未发送请求。检查工作流及下游任务后，可加 --execute 手工确认。',"Preflight passed. No request was sent. Review the workflow and dependent jobs before using --execute to confirm manually.");
  if (!await confirm(r,id)) throw Error(pick('未确认，已退出。',"Confirmation did not match. Exiting."));
  await verify(raw,id,sha,get);
  await post('repos/'+r.repo+'/actions/jobs/'+id+'/rerun');
  return pick('已请求重试。请检查 ',"Retry requested. Check ")+urlOf(r);
}
async function approve(r,id) {
  if(!process.stdin.isTTY||!process.stdout.isTTY) throw Error(pick('写操作只接受交互式终端。',"Writes require an interactive terminal."));
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try {
    console.log(pick('即将重试 ',"Rerunning ")+urlOf(r)+pick(' 的作业 '," job ")+id+pick(' 及其下游，可能产生费用、使用密钥或发布制品。'," and its dependents may incur charges, use secrets or publish artifacts."));
    console.log(pick('名称筛查无法证明无副作用。请核查此提交的工作流和全部下游，确认可安全重复执行。',"Names cannot rule out side effects. Verify the workflow at this commit and all downstream jobs are safe to repeat."));
    return await rl.question(pick('输入 ',"Type ")+r.repo+'#'+id+pick(' 以继续，直接回车退出 > '," to continue, or press Enter to cancel > "))===r.repo+'#'+id;
  } finally {rl.close();}
}

// Discovery never authorizes a write. Bind the choice to a live job ID and SHA,
// then follow the same preflight and confirmation path as explicit retry.
export async function rescue(raw,execute=false,confirm=approve,get=github,post=submit) {
  requireRunURL(raw);
  const {data}=await scan(raw,get);
  const active=analyze(data).lanes.filter(l=>l.state==='lost');
  if (!active.length) throw Error(pick('没有尚未恢复的确认未分配作业。请用 scan 查看各次尝试。',"No unresolved acquisition failure. Use scan to review each attempt."));
  if (active.length!==1) throw Error(pick('有多个未分配作业，无法唯一选择。请用 scan 检查全部作业。',"Multiple jobs could not get a runner. Use scan to review all jobs."));
  const {run,last}=active[0];
  const blocked=checkRetry(run,last.id);
  if (blocked) throw Error(blocked);
  const message=await retry(raw,String(last.id),run.sha,execute,confirm,get,post);
  return urlOf(run,last)+'\n'+run.sha+'\n'+message;
}
// Copy only the three reviewed skill files. Do not merge into an existing skill.
export async function installSkill(base) {
  const root=resolve(base,'.agents','skills');
  await mkdir(root,{recursive:true});
  const dest=resolve(root,'macqueue');
  try { await mkdir(dest); }
  catch(e) {
    if (e.code==='EEXIST') throw Error(pick('已存在，拒绝覆盖 / Already exists: ',"Already exists. Refusing to overwrite ")+dest);
    throw e;
  }
  for (const dir of ['agents','scripts']) await mkdir(resolve(dest,dir));
  for (const name of ['SKILL.md','agents/openai.yaml','scripts/macqueue.mjs']) {
    const src=new URL('./skills/macqueue/'+name,import.meta.url);
    await copyFile(src,resolve(dest,name),constants.COPYFILE_EXCL);
  }
  return dest;
}
export async function main(argv) {
  argv=cliLanguage(argv);
  const usage=helpText();
  const [mode,...args]=argv;
  if (!mode || ['-h','--help','help'].includes(mode)) { console.log(usage); return; }
  if (mode==='install-skill') {
    if (args.length!==1 || !['--user','--project'].includes(args[0])) throw Error(usage);
    const dest=await installSkill(args[0]==='--user'?homedir():process.cwd());
    console.log(pick('已安装 MacQueue 到 ','Installed MacQueue in ')+dest);
    return;
  }
  if (!['retry','rescue'].includes(mode)) return diagnose(argv);
  const opts=new Map();
  let raw;
  for (let i=0;i<args.length;i++) {
    const key=args[i];
    if (opts.has(key)) throw Error(pick('重复参数 ',"Duplicate flag ")+key);
    if (key==='--execute') opts.set(key,true);
    else if (mode==='retry' && ['--job','--sha'].includes(key)) {
      if (!args[i+1] || args[i+1].startsWith('-')) throw Error(pick('缺少参数 ',"Missing value for ")+key);
      opts.set(key,args[++i]);
    } else if (key.startsWith('-') || raw) throw Error(usage);
    else raw=key;
  }
  if (!raw) throw Error(usage);
  const execute=opts.has('--execute');
  console.log(mode==='rescue'?await rescue(raw,execute):await retry(raw,opts.get('--job'),opts.get('--sha'),execute,approve));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e=>{ console.error(e.message); process.exitCode=1; });
}
