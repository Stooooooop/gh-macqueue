// Shared by the viewer, CLI, skill and Action. Only whitelisted diagnostic fields survive.
export const schema = 'macqueue/1';
const slug = /^[a-z\d](?:[a-z\d-]{0,38})\/[a-z\d_.-]{1,100}$/i;
const shaPattern = /^[a-f0-9]{40}$/i;
function validRepo(s) {
  return typeof s === 'string' && slug.test(s) && !/\/\.{1,2}$/.test(s);
}
function number(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  return /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}
function clean(s, len=220) {
  return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0,len) : '';
}
function instant(s) {
  return typeof s === 'string' && /^\d{4}-\d\d-\d\dT/.test(s) && Number.isFinite(Date.parse(s)) ? new Date(s).toISOString() : '';
}
function need(v, hint) { if (!v) throw new Error(hint); return v; }
export function parseURL(raw) {
  const bad = pick('请粘贴完整的 https://github.com/组织/仓库/actions/runs/数字 链接。',"Paste a full GitHub run URL like https://github.com/OWNER/REPO/actions/runs/123.");
  const m = /^https:\/\/github\.com\/([^/?#]+\/[^/?#]+)\/actions\/runs\/(\d+)(?:\/(?:attempts\/\d+|jobs?\/\d+))?\/?(?:[?#]\S*)?$/i.exec(String(raw).trim());
  need(m && validRepo(m[1]) && number(m[2]), bad);
  return {repo:m[1], id:Number(m[2])};
}
export const urlOf = (r,j) => 'https://github.com/'+r.repo+'/actions/runs/'+r.id+(j?'/job/'+j.id:'');
export const macLabel = j => j.labels.find(t=>/^(?:macos-(?:latest|\d+(?:\.\d+)?)(?:-[a-z0-9]+)*|xcode-\d+(?:\.\d+)?(?:-[a-z0-9]+)*)$/i.test(t)) || '';
export const macJob = j => Boolean(macLabel(j)) && !j.labels.some(t=>/^self-hosted$/i.test(t));
export const badResult = j => ['failure','cancelled','timed_out','startup_failure','action_required','stale'].includes(j.conclusion);
const lostMessage = /^(?:error:\s*)?the job was not acquired by runner of type ['"]?hosted['"]? even after multiple attempts\b/i;
const otherMessage = /billing|spending limit|payment|manually cancelle?d|cancel(?:led|ed) by|concurrency|superseded|approval required|higher priority|cancel-in-progress|action required|insufficient permissions/i;
const tracePattern=/\bcorrelation\s+id\s*[:=]\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i;
function checks(annotations) {
  let correlation='';
  let lost=false, capacity=false, other=false;
  for (const a of annotations) {
    const msg = (typeof a === 'string' ? a : a?.message || '').toString().trim();
    if (!correlation)correlation=msg.match(tracePattern)?.[1]||'';
    if (lostMessage.test(msg)) lost=true;
    if (/due to capacity constraints.*macos/i.test(msg)) capacity=true;
    if (otherMessage.test(msg)) other=true;
  }
  return {lost,capacity,other,correlation};
}
function job(raw,run,packed) {
  need(number(raw?.id) && (!raw.run_id || number(raw.run_id)===run.id), pick('作业 ID 或所属运行不匹配。',"The job ID is invalid or belongs to another run."));
  const labels = Array.isArray(raw.labels) ? raw.labels.slice(0,25).map(x=>clean(x,100)).filter(Boolean) : [];
  if (Array.isArray(raw.labels) && raw.labels.slice(25).some(t=>/^self-hosted$/i.test(clean(t))))
    labels[24]='self-hosted';
  const bound = packed ? raw.bound : (raw.runner_id>0 || Boolean(clean(raw.runner_name)) ? 'yes'
    : (raw.runner_id===0 || raw.runner_name==='') ? 'no' : 'unknown');
  const steps = packed ? raw.stepCount : Array.isArray(raw.steps) ? raw.steps.length : null;
  const ann = Array.isArray(raw.annotations) ? raw.annotations : [];
  const flags = packed ? raw : checks(ann);
  const signals=packed ? raw.signal : Array.isArray(raw.annotations) ? 'read' : 'missing';
  const attempt = number(raw.run_attempt);
  const status = clean(raw.status,32);
  const conclusion = clean(raw.conclusion,32);
  return {id:number(raw.id),name:clean(raw.name)||'Job '+raw.id,
    run_attempt:attempt,labels,status,conclusion,
    bound:['yes','no'].includes(bound)?bound:'unknown',
    stepCount:Number.isSafeInteger(steps)&&steps>=0 ? steps : null,
    created_at:instant(raw.created_at),started_at:instant(raw.started_at),completed_at:instant(raw.completed_at),
    lost:flags?.lost===true,capacity:flags?.capacity===true,other:flags?.other===true,
    correlation:('correlation id: '+clean(flags?.correlation)).match(tracePattern)?.[1]||'',
    signal:['read','denied','partial','missing'].includes(signals)?signals:'missing'};
}
function runOf(raw, packed) {
  need(validRepo(raw?.repo) && number(raw.id) && Array.isArray(raw.jobs),pick('快照需要合法的 owner/repo、运行 ID 和 jobs 列表。',"Snapshots require a valid owner/repo, run ID and jobs array."));
  need(raw.jobs.length<=5000, pick('单条运行超过 5,000 个作业，需缩小范围。',"Select a smaller run with at most 5,000 jobs."));
  const r={repo:raw.repo,id:number(raw.id),name:clean(raw.name)||'Workflow',event:clean(raw.event,48),
    sha:shaPattern.test(raw.sha)?raw.sha.toLowerCase():'',status:clean(raw.status,32),conclusion:clean(raw.conclusion,32),
    attempt:number(raw.attempt),created_at:instant(raw.created_at),partial:raw.partial===true};
  const ids=new Set();
  r.jobs=raw.jobs.map(j=>job(j,r,packed)).filter(j=>{
    if (ids.has(j.id)){r.partial=true; return false;}
    ids.add(j.id);return true;
  });
  return r;
}
export function unpack(data) {
  const packed=data?.schema===schema;
  need(packed || data?.schema===undefined,pick('暂不支持此格式版本。',"Unsupported snapshot version. Use a snapshot saved with --out, rather than a --json summary."));
  const list= data?.runs || (data?.jobs && data.repo ? [data] : null);
  need(Array.isArray(list) && list.length>0 && list.length<=100,pick('请选择 MacQueue 快照，或包含 repo、id、jobs 的 JSON。',"Choose a MacQueue snapshot or JSON containing repo, id and jobs. The limit is 100 runs."));
  const runs=list.map(raw=>runOf(raw,packed));
  need(new Set(runs.map(x=>urlOf(x).toLowerCase())).size===runs.length, pick('快照中有重复运行，请去重后重试。',"Remove duplicate runs from the snapshot."));
  return {schema,runs};
}

const zhStates={lost:'未分配',suspect:'待核实',other:'其他原因',failure:'执行后失败',interrupted:'执行中止',
  ok:'通过',running:'执行中',waiting:'等候中',skip:'已跳过',unknown:'信息不足',recovered:'已恢复'};
const enStates={lost:'No runner',suspect:'Check evidence',other:'Other cause',failure:'Step failure',
  interrupted:'Interrupted',ok:'Passed',running:'Running',waiting:'Waiting',skip:'Skipped',
  unknown:'Incomplete',recovered:'Recovered'};

// One language per viewer or CLI invocation. Keep JSON fields and decision codes stable.
export let names=zhStates;
export function setLanguage(lang) {
  names=/^en(?:[-_]|$)/i.test(lang) ? enStates : zhStates;
}
export function pick(zh,en) { return names===enStates ? en : zh; }

export function classify(j) {
  if (j.conclusion==='skipped') return 'skip';
  if (['queued','pending','requested','waiting'].includes(j.status)) return 'waiting';
  if (j.status==='in_progress') return 'running';
  if (j.status!=='completed') return 'unknown';
  if (j.conclusion==='success') return 'ok';
  if (!badResult(j)) return 'other';
  if (j.stepCount>0) return j.conclusion==='failure'?'failure':'interrupted';
  if (j.bound==='yes' || j.other) return 'other';
  if (!['failure','cancelled','timed_out'].includes(j.conclusion)) return 'other';
  if (j.stepCount===0 && j.bound==='no' && j.lost && j.signal==='read' && macJob(j)) return 'lost';
  if (j.stepCount===0 || j.lost || j.capacity) return 'suspect';
  return 'unknown';
}
export function seconds(j) {
  if (classify(j)!=='lost' || !j.created_at || !j.completed_at) return null;
  const elapsed=(Date.parse(j.completed_at)-Date.parse(j.created_at))/1000;
  return elapsed<0?null:Math.floor(elapsed);
}
export function duration(s) {
  if (s==null) return '—';
  const m=Math.floor(s/60);
  return ((m?m+pick(' 分 ',"m "):'')+(s%60 || !m ? s%60+pick(' 秒',"s"):'')).trim();
}
export function analyze(data) {
  const lanes=[];
  for(const r of data.runs) {
    const jobs=r.jobs.filter(macJob);
    const groups=new Map();
    for (const j of jobs) {
      const key=JSON.stringify([j.name,[...j.labels].sort()]);
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(j);
    }
    function add(list,ambiguous) {
      const last=list.at(-1);
      const lost=list.filter(j=>classify(j)==='lost');
      const result=classify(last);
      const ok=lost.length>0 && result==='ok';
      const timed=lost.map(seconds).filter(t=>t!==null);
      lanes.push({run:r,jobs:list,last,ambiguous,label:macLabel(last),lost:lost.length,
        timed:timed.length,wait:timed.length?timed.reduce((a,b)=>a+b,0):null,
        state:ok?'recovered':result});
    }
    for(const list of groups.values()){
      // Matrix names can repeat. Do not infer a recovery from ambiguous siblings.
      const unique=new Set(list.map(j=>j.run_attempt));
      if (list.length>1 && (unique.size!==list.length || unique.has(null))) list.forEach(j=>add([j],true));
      else add(list.sort((a,b)=>a.run_attempt-b.run_attempt),false);
    }
  }
  const all=lanes.flatMap(l=>l.jobs);
  const affected=lanes.filter(l=>l.lost);
  const timed=all.map(seconds).filter(s=>s!==null);
  return {lanes,count:all.length,lost:affected.reduce((a,l)=>a+l.lost,0),affected:affected.length,
    recovered:lanes.filter(l=>l.state==='recovered').length,
    timed:timed.length,wait:timed.length?timed.reduce((a,b)=>a+b,0):null,
    active:lanes.filter(l=>l.state==='lost').length,
    unknown:lanes.filter(l=>['suspect','unknown'].includes(l.state)).length};
}
export function advice(l) {
  if (l.ambiguous) return pick('作业重名或尝试序号不完整。已拆开显示，请到 GitHub 核对矩阵。',"Job names overlap or attempt numbers are missing. Check the separate matrix jobs on GitHub.");
  if (l.state==='recovered') return pick('同一运行的后续尝试已经通过。无需再次触发，保留记录用于排查复发。',"A later attempt passed. Stop retrying and keep this record in case the issue returns.");
  if (l.state==='lost' && l.lost>1) return pick('同一任务多次未分配。暂停重复提交，将记录发给 GitHub 支持，或评估相同架构的备用机。',"Several attempts failed to get a runner. Pause retries and review this evidence with GitHub Support or look for another runner with the same architecture.");
  if (l.state==='lost') return pick('没有步骤执行。先核对同批失败和下游任务，确认无发布副作用后，可考虑单次重试。',"No steps ran. Check other failures and all downstream jobs. Consider a single retry only if every affected step is safe to repeat.");
  if (l.state==='failure'||l.state==='interrupted') return pick('已有步骤记录，先检查第一个异常步骤和取消原因。不要按未分配故障处理。',"GitHub recorded steps. Inspect the first failed step or the reason for cancellation before retrying.");
  if (l.state==='suspect'||l.state==='unknown') return pick('证据不足。核对 Runner 字段、步骤和 Checks 批注，同时排除手动取消、并发限制和账单问题。',"Evidence is incomplete. Check runner assignment, steps and Checks annotations. Look for manual cancellation, concurrency or billing issues.");
  if (l.state==='waiting'||l.state==='running') return pick('任务尚未结束。检查并发占用、审批和标签，再刷新结果。',"This job is still active. Check concurrency, approvals and labels, then scan again.");
  if (l.state==='skip') return pick('检查上游依赖与触发条件。跳过的作业不计入未分配。',"Review upstream dependencies and trigger conditions. Skipped jobs are excluded from acquisition failures.");
  if (l.state==='ok') return pick('该作业已通过，无需处理。',"The job passed. No action needed.");
  return pick('核对审批、并发、余额或手工取消等其他原因。此作业不计入未分配。',"Check approvals, concurrency, billing and manual cancellations. No runner acquisition failure was confirmed.");
}

export async function scan(raw, get, progress=()=>{}, limit=30) {
  const {repo,id}=parseURL(raw);
  const root='repos/'+repo+'/', path=root+'actions/runs/'+id;
  progress(pick('读取运行信息…',"Reading run details…"));
  const meta=await get(path);
  need(number(meta.id)===id && meta.repository?.full_name?.toLowerCase()===repo.toLowerCase(),pick('仓库与响应不一致，请检查地址是否已迁移。',"The repository or run ID differs from the URL. Check whether the project moved."));
  let rows=[],total=0,partial=false;
  for(let p=1;p<=50;p++){
    progress(pick('读取所有尝试 · 第 ',"Reading attempts · page ")+p+pick(' 页',""));
    const page=await get(path+'/jobs?filter=all&per_page=100&page='+p);
    need(Array.isArray(page.jobs) && Number.isSafeInteger(page.total_count) && page.total_count>=0,pick('GitHub 作业列表格式异常。',"Unexpected jobs response from GitHub."));
    if(p>1 && total!==page.total_count) partial=true;
    total=page.total_count;
    need(total<=5000,pick('超过 5,000 条作业，请缩小运行范围。',"This run exceeds the limit of 5,000 jobs."));
    for (const j of page.jobs) {
      need(number(j.run_id)===id,pick('GitHub 返回了其他运行的作业。',"GitHub returned a job from a different run."));
      if ((j.head_sha && j.head_sha!==meta.head_sha) || (j.labels?.length>25) || (j.name?.length>220)) partial=true;
      rows.push(j);
    }
    if(rows.length>=total || !page.jobs.length)break;
  }
  if (meta.name?.length>220) partial=true;
  const r=runOf({repo,id,sha:meta.head_sha,event:meta.event,name:meta.name,status:meta.status,
    conclusion:meta.conclusion,attempt:meta.run_attempt,created_at:meta.created_at,jobs:rows,partial:partial||rows.length!==total},false);
  // Only the Checks endpoint supplies live annotations. Ignore inline fields on job records.
  for (const j of r.jobs) Object.assign(j,checks([]),{signal:'missing'});
  const rawMap = new Map(rows.map(j=>[number(j.id),j]));
  const candidates=r.jobs.filter(j=>macJob(j)&&badResult(j)&&j.bound!=='yes'&&!j.stepCount);
  let fetched=0;
  for (const j of candidates.sort((a,b)=>b.id-a.id)) {
    if(fetched>=limit) break;
    const uri=rawMap.get(j.id).check_run_url||'';
    const prefix='https://api.github.com/'+root+'check-runs/';
    const checkID=typeof uri==='string' && uri.toLowerCase().startsWith(prefix.toLowerCase()) && number(uri.slice(prefix.length));
    if(!checkID)continue;
    progress(pick('核对 Checks 批注 · ',"Checking annotations · ")+(++fetched)+' / '+Math.min(limit,candidates.length));
    try {
      const ann=await get(root+'check-runs/'+checkID+'/annotations?per_page=100');
      need(Array.isArray(ann),pick('批注格式不正确。',"Invalid annotations response."));
      Object.assign(j,checks(ann),{signal:ann.length>=100?'partial':'read'});
    } catch(e) {
      if (e.name==='AbortError')throw e;
      j.signal='denied';
      if(e.rateLimited)break;
    }
  }
  return {data:{schema,runs:[r]},meta};
}
export function checkRetry(run,jid,now=Date.now()) {
  const j=run.jobs.find(j=>j.id===number(jid));
  if (!j || !macJob(j) || classify(j)!=='lost') return pick('未满足确认未分配的全部条件',"No confirmed runner acquisition failure for this job.");
  if (run.partial || run.jobs.some(o=>!o.run_attempt||o.run_attempt>run.attempt)) return pick('此次采集不完整',"Incomplete job data.");
  if (run.jobs.some(o=>o.id!==j.id && o.name===j.name &&
      JSON.stringify([...o.labels].sort())===JSON.stringify([...j.labels].sort()))) return pick('同名矩阵作业无法区分',"Ambiguous matrix job name.");
  if (run.status!=='completed' || run.conclusion!=='failure') return pick('工作流尚未结束，或结论不是失败',"A completed, failed workflow is required.");
  if (run.attempt!==1 || j.run_attempt!==1) return pick('仅允许首次运行后的单次重试',"Only the first attempt is eligible for one retry.");
  if (!run.sha || run.event!=='push') return pick('仅受理已知提交的 push 运行',"A push run with a known commit is required.");
  if (!run.created_at || now-Date.parse(run.created_at)>86400000*30 || now<Date.parse(run.created_at)) return pick('运行时间缺失或超出重试范围',"The run timestamp is missing or outside the retry window.");
  if (run.jobs.some(o=>o.id!==j.id && (o.status!=='completed'||!['success','skipped','neutral'].includes(o.conclusion)))) return pick('还有其他失败、取消或未完成的作业',"Other jobs failed, were cancelled or are unfinished.");
  const sensitive=/(deploy|publish|release|notari[zs]|codesign|signing|production|upload|distribut|发布|部署|签名|推送|上线|发版)/i;
  if (sensitive.test(run.name)||run.jobs.some(o=>sensitive.test(o.name))) return pick('可能涉及发布、部署等操作',"Possible release or deployment. Review the workflow manually.");
  return '';
}
export function cliPlan(r,j) {
  return 'node macqueue.mjs retry '+urlOf(r)+' --job '+j.id+' --sha '+r.sha;
}

function literal(s) {
  return String(s).replace(/[\x60|<>@\\\[\]*_~]/g, c=>'&#'+c.charCodeAt(0)+';');
}
export function ticket(l) {
  const r=l.run;
  return ['### macOS runner investigation · '+literal(l.label),
    'Run: '+urlOf(r), 'Job: '+literal(l.last.name), 'Commit: '+(r.sha||'not captured'),
    'Scope: '+(r.partial?'selected records only':'captured run')+(l.ambiguous?' (ambiguous job name)':''),
    '',...l.jobs.map(j=>[
      '- '+urlOf(r,j)+' · attempt '+(j.run_attempt??'?')+' · '+literal(j.conclusion||j.status),
      '  - Runner assigned: '+j.bound+' / steps listed: '+(j.stepCount??'unknown')+' / checks: '+j.signal,
      '  - Acquisition error: '+(j.lost?'observed':'not observed')+' / capacity notice: '+(j.capacity?'observed':'not observed')+' / conflicting signal: '+(j.other?'yes':'not observed'),
      ...(j.correlation?['  - Correlation ID: '+j.correlation]:[]),
      '  - Created / completed (UTC): '+(j.created_at||'?')+' / '+(j.completed_at||'?')+(seconds(j)!==null?' ('+seconds(j)+'s elapsed)':'')
    ].join('\n')),'',
    l.lost?'Could you check runner acquisition for the job IDs above? No workflow step was recorded for the affected attempts.':'Please review the job evidence above. A runner acquisition failure is not confirmed.'].join('\n');
}
export function report(data,source=pick('本地快照',"Local snapshot")) {
  const a=analyze(data);
  return [pick('# MacQueue · macOS 作业诊断',"# MacQueue · macOS job diagnosis"),'',source,'',
    pick(data.runs.length+' 条运行，'+a.lanes.length+' 个任务，'+a.count+' 次尝试。确认未分配 '+a.lost+' 次，涉及 '+a.affected+' 个任务，其中 '+a.recovered+' 个后续通过。',
      'Runs '+data.runs.length+' · Jobs '+a.lanes.length+' · Attempts '+a.count+' · Confirmed acquisition failures '+a.lost+' · Affected jobs '+a.affected+' · Recovered jobs '+a.recovered),
    pick('可计时的未分配尝试合计 '+duration(a.wait)+'（'+a.timed+'/'+a.lost+'）。这是作业创建至结束的累计经过时间，可能重叠，不能换算成账单或人力损失。',
      'Elapsed time for recorded failures '+duration(a.wait)+' ('+a.timed+'/'+a.lost+'). Intervals may overlap and do not measure billed minutes or developer time.'),
    pick('识别范围为带标准 macos-* 或 xcode-* 版本标签的作业，不含显式 self-hosted。快照仅反映采集时状态。分享前请检查仓库名、作业名和 SHA。',"Includes supported macos-* and xcode-* labels and excludes explicit self-hosted jobs. This is a point-in-time snapshot. Check repository and job names and commit IDs before sharing."),
    '', pick('## 按标签核对',"## Runner labels"), '', pick('| 标签 | 任务 | 尝试 | 确认未分配 | 后续通过的任务 |',"| Label | Jobs | Attempts | No runner | Recovered jobs |"), '|---|---:|---:|---:|---:|',
    ...byLabel(a).map(t=>'| '+literal(t.label)+' | '+t.count+' | '+t.tries+' | '+t.lost+' | '+t.recovered+' |'),
    pick('仅反映所选记录。尝试包括跳过和未结束的作业，不用于推算全站可用性。',"Only the selected records are included. Counts include skipped and unfinished attempts and cannot establish platform availability."),'',
    ...a.lanes.map(l=>['## '+names[l.state]+' · '+literal(l.run.repo),advice(l),'',ticket(l),''].join('\n'))].join('\n');
}

export function byLabel(summary) {
  const labels=new Map();
  for(const l of summary.lanes) {
    if(!labels.has(l.label))labels.set(l.label,{label:l.label,count:0,tries:0,lost:0,recovered:0});
    const t=labels.get(l.label);
    t.count++;t.tries+=l.jobs.length;t.lost+=l.lost;t.recovered+=Number(l.state==='recovered');
  }
  return [...labels.values()].sort((a,b)=>b.lost-a.lost);
}
export async function audit(repo,limit,get,progress=()=>{},now=Date.now()){
  need(validRepo(repo)&&number(limit)&&Number(limit)<=30,pick('请指定 owner/repo 以及 1–30 的 --limit。',"Specify owner/repo and a --limit between 1 and 30."));
  const since=new Date(now-30*86400000).toISOString().replace(/\.\d+Z$/,'Z');
  const list=await get('repos/'+repo+'/actions/runs?status=completed&per_page='+Number(limit)+'&created='+encodeURIComponent('>='+since));
  need(Array.isArray(list.workflow_runs),pick('无法识别运行列表。',"Unexpected workflow run list."));
  const ids=[...new Set(list.workflow_runs.map(r=>number(r.id)).filter(Boolean))].slice(0,Number(limit));
  need(ids.length>0,pick('最近 30 天没有已结束的运行。',"No completed runs in the last 30 days."));
  const runs=[];
  for (const id of ids) {
    progress('['+(runs.length+1)+'/'+ids.length+'] '+repo+' #'+id);
    runs.push((await scan(urlOf({repo,id}),get,()=>{},100)).data.runs[0]);
  }
  return {schema,runs};
}

// Compact machine output. Deliberately omits commands, full annotations and raw logs.
export function summaryOf(data,source) {
  const a=analyze(data);
  const live=['scan','audit','watch','action'].includes(source);
  return {
    schema:'macqueue-summary/1', source, runs:data.runs.length,
    partial:data.runs.some(r=>r.partial),
    tasks:a.lanes.length,attempts:a.count,confirmed:a.lost,active:a.active,
    recovered:a.recovered,uncertain:a.unknown,timed:a.timed,elapsed_seconds:a.wait,
    jobs:a.lanes.map(l=>({
      run:urlOf(l.run),job:urlOf(l.run,l.last),id:l.last.id,label:l.label,
      state:l.state,ambiguous:l.ambiguous,confirmed:l.lost,
      preflight_candidate:live && !l.ambiguous && !checkRetry(l.run,l.last.id),
      attempts:l.jobs.map(j=>({
        id:j.id,attempt:j.run_attempt,state:classify(j),runner:j.bound,steps:j.stepCount,
        checks:j.signal,acquisition_error:j.lost,capacity_notice:j.capacity,conflict:j.other,
        elapsed_seconds:seconds(j),conclusion:j.conclusion
      }))
    }))
  };
}
