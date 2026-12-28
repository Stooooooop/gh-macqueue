const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=id=>'<svg class="icon" aria-hidden="true"><use href="#i-'+id+'"/></svg>';
const link=(url,text)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(text)+icon('out')+'</a>';
const dot=s=>'<i class="tone '+s+' dot"></i>';
const state=s=>'<span class="state tone '+s+'">'+dot(s)+names[s]+'</span>';
let normalHint;
const repoURL='https://github.com/Stooooooop/gh-macqueue';
const exampleModes={demo:'public',retry:'retryCase',test:'testCase'};
function localize(locale) {
  setLanguage(locale);
  const lang=pick('zh-CN','en');
  if(document.documentElement) document.documentElement.lang=lang;
  document.title=pick('MacQueue · macOS 构建诊断','MacQueue · macOS build diagnostics');
  $('language').textContent=pick('English','中文');
  $('language').lang=pick('en','zh-CN');
  $('readonly').textContent=pick('本地分析 · 页面只读','Read-only · Local analysis');
  $('help').innerHTML=icon('help')+pick('指南','Help');
  $('heroTitle').textContent=pick('macOS 构建诊断','Did your macOS job get a runner?');
  $('subtitle').textContent=pick('粘贴运行链接，查看任务有没有拿到机器、记录了多少步骤，以及是否值得重试。','Check runner assignment, step counts and retries across every attempt.');
  $('url').placeholder=pick('粘贴 GitHub Actions 运行链接，例如 https://github.com/owner/repo/actions/runs/…','Paste a GitHub Actions link, e.g. https://github.com/owner/repo/actions/runs/…');
  $('url').ariaLabel=pick('GitHub Actions 运行链接','GitHub Actions run URL');
  $('filter').ariaLabel=pick('筛选任务','Filter jobs');
  $('close').ariaLabel=pick('关闭','Close');
  normalHint=pick('公开仓库可直接查询，私有仓库请导入本地快照。','Use a public run URL or import a private snapshot. ')+
    '<button class="text" id="how">'+pick('如何生成快照','How to get a snapshot')+'</button>';
  $('upload').innerHTML=icon('import')+pick('导入 JSON','Import JSON');
  $('tryTitle').textContent=pick('试用案例','Try an example');
  $('public').textContent=pick('公开记录','Public cases');
  $('retryCase').textContent=pick('Swift 重试成功','Swift retry');
  $('testCase').textContent=pick('测试失败','Failed test');
  $('guide').textContent=pick('案例复盘','See the timeline');
  $('guide').href=repoURL+'/blob/main/docs/retry-drill'+pick('.zh-CN','')+'.md';
  $('demo').textContent=pick('返回案例','Examples');
  $('compare').textContent=pick('标签对比','Compare labels');
  $('json').innerHTML=icon('down')+pick('保存快照','Save JSON');
  $('report').innerHTML=icon('down')+pick('导出报告','Export report');
  $('listTitle').textContent=pick('任务列表','Jobs');
  $('privacy').textContent=pick('仅在主动查询时访问 GitHub API，不读取构建日志。','GitHub API access only on request. No build logs collected.');
  $('offline').textContent=pick('下载离线版','Download offline viewer');
  $('policy').textContent=pick('诊断规则','Diagnosis rules');
  idle();
}
function countText(n,zh,singular,plural=singular+'s') {
  return n+pick(zh,' '+(n===1?singular:plural));
}
let snapshot,kind,summary,selected,controller,toastTimer,observedAt,batch=0;
function toast(msg){ clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3400); }
function error(msg=''){ $('issues').textContent=msg;$('issues').hidden=!msg; }
function source() {
  if(kind==='demo')return pick('公开案例节选 · 根据 GitHub 讨论和作业记录重建，非实时采集','Selected public reports reconstructed from GitHub records.');
  if(kind==='live')return pick('GitHub 匿名只读查询 · ','Anonymous GitHub scan · ')+observedAt;
  if(kind==='file')return pick('本地快照 · 数据来源由导入者提供','Local snapshot supplied by the user');
  return pick('Swift 实测快照 · ','Swift drill snapshot · ')+urlOf(snapshot.runs[0]);
}
function show(data,mode,refresh=false) {
  const oldFilter=$('filter').value, oldSelection=selected;
  const expanded=refresh ? [...($('detail').querySelectorAll?.('details')||[])].map(el=>el.open) : [];
  error();snapshot=data;kind=mode;
  if(!refresh)observedAt=new Date().toISOString();
  summary=analyze(data);
  const a=summary, n=data.runs.length;
  const titles={demo:pick('公开案例回放','Public case replay'),retry:pick('Swift 重试成功','Swift retry'),test:pick('测试执行失败','Failed test')};
  $('title').textContent=titles[mode]||(n===1?data.runs[0].repo:countText(n,' 条运行的诊断结果','run'));
  $('mode').textContent=mode==='live'?pick('公开仓库','Public run'):mode==='file'?pick('离线快照','Local snapshot'):pick('案例回放','Example');
  for(const [key,id] of Object.entries(exampleModes))$(id).setAttribute?.('aria-pressed',String(mode===key));
  $('demo').hidden=Boolean(titles[mode]);$('compare').hidden=!a.count;
  const metric=(title,val,note,cls='')=>'<div class="stat"><div class="statline">'+title+'</div><b class="'+cls+'">'+val+'</b><div class="sub">'+note+'</div></div>';
  const time=a.wait===null?'—':(a.wait>=60?Math.floor(a.wait/60)+'<small>'+pick('分','m')+'</small>':'')+a.wait%60+'<small>'+pick('秒','s')+'</small>';
  $('stats').innerHTML=metric(pick('macOS 任务','macOS jobs'),a.lanes.length,countText(n,' 条运行','run')+' · '+countText(a.count,' 次尝试','attempt'))+
    metric(pick('确认未分配','No runner'),a.lost+pick('<small>次</small>',''),pick('影响 ','')+countText(a.affected,' 个任务','job')+pick('',' affected'))+
    metric(pick('重试后通过','Recovered'),a.recovered+pick('<small>个</small>',''),countText(a.active,' 个任务仍未分配','job')+pick('',' still unassigned'))+
    metric(pick('未分配累计耗时','Time without a runner'),time,a.lost?pick('有起止时间的尝试 ','Timed attempts ')+a.timed+' / '+a.lost:pick('暂无可计时的未分配事件','No timed failures'),'waitnum');
  const notes=[];
  if(kind==='demo')notes.push(pick('按 2026 年 12 月的公开记录重建，仅展示选定任务。','Reconstructed from selected public records from December 2026.'));
  else if(kind==='retry')notes.push(pick('首次等待 15 分 01 秒仍未分配机器。手动重试后，同一提交的两项 Swift 测试均通过。','The first attempt ended after 15m 01s without a runner. A manual rerun passed both Swift tests on the same commit.'));
  else if(kind==='test')notes.push(pick('对照实验中，Intel Mac 已执行测试，按设计触发断言失败。','The Intel Mac ran the tests. One assertion failed deliberately in this control.'));
  else if(data.runs.some(r=>r.partial))notes.push(pick('仅含部分作业或存在重复记录，不能据此判断整条运行。','Partial or duplicate data. The results may omit jobs.'));
  if(a.unknown)notes.push(pick(a.unknown+' 个任务证据不足。','Jobs with incomplete evidence · '+a.unknown+'.'));
  if(a.lanes.some(l=>l.jobs.some(j=>['missing','partial','denied'].includes(j.signal)&&['suspect','unknown'].includes(classify(j)))))notes.push(pick('部分批注不可用，已保留不确定状态。','Missing annotations leave some results inconclusive.'));
  if(a.lost)notes.push(pick('耗时按作业从创建到结束累加，可能重叠，不代表计费时长。','Elapsed times can overlap and do not measure billed minutes.'));
  if(!notes.length)notes.push(pick('仅按 macOS 和 Xcode 标签统计，排除标明 self-hosted 的作业。','Only macOS and Xcode labels are included. Explicit self-hosted jobs are excluded.'));
  $('notice').textContent=notes.join(' ');
  const states=[...new Set(a.lanes.map(l=>l.state))];
  $('filter').innerHTML='<option value="all">'+pick('全部状态','All states')+'</option>'+states.map(s=>'<option value="'+s+'">'+names[s]+' ('+a.lanes.filter(l=>l.state===s).length+')</option>').join('');
  $('legend').innerHTML=[...new Set(a.lanes.flatMap(l=>l.jobs.map(classify)))].map(s=>'<span>'+dot(s)+names[s]+'</span>').join('');
  $('legend').hidden=!a.count;
  if(refresh && states.includes(oldFilter))$('filter').value=oldFilter;
  selected=(refresh&&a.lanes.find(l=>l.last===oldSelection?.last))||a.lanes.find(l=>l.state==='lost')||a.lanes.find(l=>!['ok','skip'].includes(l.state))||a.lanes[0];
  renderList();renderDetail();
  if(expanded.length) $('detail').querySelectorAll('details').forEach((el,i)=>{el.open=expanded[i];});
}
function steps(l) {
  const arr=l.jobs.length>7?[...l.jobs.slice(0,2),null,...l.jobs.slice(-3)]:l.jobs;
  return arr.map(j=>{
    if(!j)return '…';
    const st=classify(j);
    return '<span class="node tone '+st+'" title="'+pick('尝试 ','Attempt ')+(j.run_attempt||'?')+' · '+names[st]+'">'+
      (st==='ok'?icon('check'):st==='lost'?'!':st==='failure'?icon('close'):st==='suspect'||st==='unknown'?'?':'·')+'</span>';
  }).join('<i></i>');
}
function renderList() {
  const list=summary.lanes.filter(l=>$('filter').value==='all'||l.state===$('filter').value);
  if(!list.includes(selected))selected=list[0];
  $('count').textContent=list.length;
  $('list').innerHTML=list.length?list.map((l,i)=>{
    const top=snapshot.runs.length===1?l.last.name:l.run.repo;
    const sub=snapshot.runs.length===1?'Run #'+l.run.id+' · '+(l.run.sha.slice(0,8)||l.run.name):l.last.name;
    return '<button class="job" data-i="'+i+'" aria-pressed="'+(selected===l)+'"><div class="rowhead"><strong title="'+esc(top)+'">'+esc(top)+'</strong><span class="push"></span>'+state(l.state)+'</div>'+
    '<div class="sub" title="'+esc(sub)+'">'+esc(sub)+'</div><div class="steps"><code>'+esc(l.label)+'</code>'+steps(l)+'<span class="times">' +countText(l.jobs.length,' 次尝试','attempt')+'</span>'+icon('chev')+'</div></button>';
  }).join(''):pick('<div class="empty"><strong>没有符合条件的 macOS 任务</strong>请检查运行链接，以及作业是否使用 macos-* 或 xcode-* 标签。<br>不统计显式标注 self-hosted 的作业。</div>',"<div class=\"empty\"><strong>No matching macOS jobs</strong>Check the run URL and the macos-* or xcode-* labels. Jobs marked self-hosted are excluded.</div>");
  $('list').onclick=e=>{
    const btn=e.target.closest('.job');if(!btn)return;
    selected=list[Number(btn.dataset.i)];
    for(const el of $('list').querySelectorAll('.job'))el.setAttribute('aria-pressed',el===btn);
    renderDetail();
    if(matchMedia('(max-width:740px)').matches)$('detail').scrollIntoView({block:'start'});
  };
  $('list').scrollTop=0;
}
function reason(j) {
  const terms={yes:pick('已分配',"assigned"),no:pick('无分配记录',"unassigned"),unknown:pick('未知',"unknown")};
  const signal={missing:pick('无完整批注',"no complete annotations"),read:j.lost?pick('命中未分配报错',"acquisition error found"):pick('未命中未分配报错',"no acquisition error found"),denied:pick('批注读取失败',"could not read annotations"),partial:pick('批注可能不全',"annotations may be incomplete")};
  return 'Runner '+terms[j.bound]+pick(' · 步骤 '," · Steps ")+(j.stepCount??pick('未知',"unknown"))+' · '+signal[j.signal]+
    (j.capacity?pick(' · 有容量提示'," · Capacity warning"):'')+(j.other?pick(' · 另有取消或权限等信号'," · Conflicting signal"):'')+
    (j.created_at&&j.completed_at?'<br>'+j.created_at.slice(5,19).replace('T',' ')+' → '+j.completed_at.slice(5,19).replace('T',' ')+' UTC':'')+
    (j.correlation?'<br>Correlation ID <code>'+esc(j.correlation)+'</code>':'')+
    '<br>'+link(urlOf(selected.run,j),'Job #'+j.id);
}
function renderDetail() {
  const l=selected,el=$('detail');
  if(!l){el.innerHTML='<div class="empty">没有可显示的尝试记录</div>';return;}
  const r=l.run,rows=[...l.jobs].reverse().map((j,i)=>'<details '+(i===0?'open':'')+'><summary class="evidence">'+icon('chev')+pick('第 ','Attempt ')+(j.run_attempt??'?')+pick(' 次','')+state(classify(j))+'<span class="duration">'+duration(seconds(j))+'</span></summary><div class="reason">'+reason(j)+'</div></details>').join('');
  const plan=kind==='live' && !checkRetry(r,l.last.id);
  el.innerHTML='<div class="cardhead"><h3>'+pick('诊断详情','Job details')+'</h3>'+state(l.state)+'</div><div class="inside"><strong>'+esc(l.last.name)+'</strong>'+
    '<div class="meta">'+link(urlOf(r),'Run #'+r.id)+'<code>'+esc(l.label)+'</code>'+(r.sha?'<code>'+r.sha.slice(0,8)+'</code>':'')+'</div>'+
    '<div class="suggestion"><strong>'+(l.lost?countText(l.lost,' 次未分配','acquisition failure')+(l.state==='recovered'?pick('，后续通过',', later passed'):''):pick('处理建议',"Next step"))+'</strong>'+esc(advice(l))+'</div>'+
    '<div class="attempts">'+rows+'</div><div class="controls"><button id="ticket">'+icon('copy') +pick('生成工单','Draft ticket')+'</button>'+
    (plan?pick('<button id="plan">重试预检</button>',"<button id=\"plan\">Preflight</button>"):'')+(kind==='demo'?link(caseURLs[r.id],pick('查看原帖',"Source")):link(urlOf(r,l.last),pick('打开作业',"Open job")))+'</div></div>';
  $('ticket').onclick=()=>reader(pick('GitHub 支持工单',"GitHub Support draft"),ticket(l)+(kind==='demo'?'\n\nPublic case study (reconstructed). Source: '+caseURLs[r.id]:''),pick('可复制英文草稿。内容可能含仓库名、作业名、提交和故障关联 ID，请在分享前核对。应用不会发送工单。',"Review repository and job names, commit and correlation IDs before copying this draft. Nothing is sent."));
  if(plan)$('plan').onclick=()=>reader(pick('单作业重试预检',"Single-job preflight"),cliPlan(r,l.last),pick('在源码包目录运行下方命令，只读核对 GitHub 当前状态。重试可能执行下游任务并产生费用，请先核查工作流。',"Run this read-only command from the source directory. A rerun could trigger dependent jobs and incur charges. Review the workflow first."));
}
function modal(title,body){$('modalTitle').textContent=title;$('body').innerHTML=body;if(!$('modal').open)$('modal').showModal();}
function reader(title,value,note) {
  modal(title,'<p>'+esc(note)+'</p><textarea aria-label="'+pick('待复制内容','Text to copy')+'" id="draft" readonly rows="12"></textarea><div class="controls"><button id="copy">'+icon('copy') +pick('复制内容','Copy')+'</button></div>');
  $('draft').value=value;
  $('copy').onclick=async()=>{
    const area=$('draft');area.focus();area.select();
    try{await navigator.clipboard.writeText(value);$('copy').textContent=pick('已复制',"Copied");}
    catch{let ok=false;try{ok=document.execCommand('copy');}catch{}$('copy').textContent=ok?pick('已复制',"Copied"):pick('已选中，请按 ⌘C 或 Ctrl+C',"Press ⌘C or Ctrl+C");}
  };
}
function help() {
  modal(pick('使用指南','Getting started'),pick('<b>公开仓库</b><p>打开 GitHub → Actions，选择一次运行并复制完整网址。粘贴后点「开始诊断」。可用作业或尝试链接，查询范围为整条运行。匿名访问受 GitHub API 限流。页面只向 api.github.com 发起读取，不传 Cookie 或令牌。</p>'+
    '<b>私有仓库与批量比较</b><p>解压源码包，在该目录用 Node.js 18+ 与已登录的 GitHub CLI 执行以下命令。把 RUN_URL 换成实际运行链接，可用空格分隔多条。然后拖入导出的 JSON 快照。</p>'+
    '<pre>node macqueue.mjs scan RUN_URL --out jobs.json</pre><p>或按仓库采集最近 30 天内最新的 10 条已结束运行，可将 10 调至 1–30。下方 OWNER/REPO 替换成组织名及仓库名。</p><pre>node macqueue.mjs audit OWNER/REPO --limit 10 --out recent.json</pre><p>需要 Actions 和 Checks 的读取权限。快照包含仓库名、SHA、作业名、状态、诊断标志、故障关联 ID 和时间等元数据。不包含令牌、日志正文或完整批注。</p>'+
    '<b>查看与转交</b><p>选中任务，展开尝试查看依据。工单可预览并手动复制，Markdown 报告覆盖全部任务。网页不写入 GitHub。CLI 的 watch 最多观察约 30 分钟，retry 默认仅预检。</p><button id="rules">查看诊断规则</button>',
    '<b>Public repositories</b><p>Open Actions in a GitHub repository. Copy the URL of a run, paste it here and click Diagnose. A job or attempt link scans the full run. Anonymous requests to api.github.com are rate limited. No credentials are sent.</p>'+
    '<b>Private repositories</b><p>Install Node.js 18+ and GitHub CLI. Sign in to github.com with Actions and Checks read access. Replace RUN_URL with your run link. Then drag the generated JSON file here.</p>'+
    '<pre>gh extension install Stooooooop/gh-macqueue\ngh macqueue scan RUN_URL --out jobs.json</pre>'+
    '<p>For up to 30 completed runs from the past 30 days, use the repository name and a limit.</p><pre>gh macqueue audit OWNER/REPO --limit 10 --out recent.json</pre>'+
    '<b>Share carefully</b><p>Open a job and expand each attempt to check its evidence. Snapshots, reports and ticket drafts may include repository and job names, commits and correlation IDs. No logs or credentials are collected. The viewer never submits retries or support tickets.</p><button id="rules">Diagnosis rules</button>'));
  $('rules').onclick=policy;
}
function policy() {
  modal(pick('诊断规则','Diagnosis rules'),pick('<b>什么时候可以确认未分配</b><p>作业必须匹配 macos-* 或 xcode-* 标签，且没有 self-hosted 标签。作业已经结束，结论为取消、失败或超时。还必须同时满足步骤列表为空、无机器分配记录，以及 Checks 批注含 GitHub 托管机器未接单的明确报错。人工取消、并发替换或账单冲突等已知干扰会阻止确认。</p>'+
    '<b>证据和时长</b><p>缺失信息和单独的容量提示不会计入确认数。记录含步骤时先排查执行过程。耗时只累计有创建与结束时间的确认事件，可能包含等待审批等时间。空白时间代表未计入。网页最多检查 30 个候选作业，每个读取前 100 条批注。</p>'+
    '<b>如何认定恢复</b><p>同一运行、同名、同标签的任务此前确认未分配，最后一次尝试成功。矩阵重名或无法排序时拆开显示。所有结论均以本次快照为准，不能预测未来排队时间。</p>'+
    '<b>数据边界</b><p>案例仅为公开记录节选，并非当前状态。导入 JSON 可能经他人编辑，不作为执行依据。命令行重试会重新读取 GitHub 信息，具体限制见源码包说明。</p>',
    '<b>When a runner failure is confirmed</b><p>A completed macos-* or xcode-* job failed, timed out or was cancelled. It has zero steps, no runner assignment and a specific hosted runner acquisition error in Checks. Self-hosted jobs and conflicting evidence such as billing, concurrency or manual cancellation are excluded.</p>'+
    '<b>Missing evidence</b><p>Capacity warnings alone are insufficient. Check any recorded steps first. The viewer checks up to 30 candidates and the first 100 annotations per job. Elapsed time covers creation to completion and can include overlapping intervals.</p>'+
    '<b>Recovery</b><p>The latest attempt passed after an acquisition failure in the same run with the same name and labels. Ambiguous jobs are kept separate. Examples and snapshots cannot authorize a retry.</p>'));
}

function idle() {
  $('scan').innerHTML=pick('开始诊断 ',"Diagnose ")+icon('arrow');
  $('hint').innerHTML=normalHint;
  $('url').disabled=false;
  controller=null;
}
function cancel(){batch++;controller?.abort();idle();}
async function lookup(e){
  e.preventDefault();
  if(controller){cancel();return;}
  error();
  const raw=$('url').value;
  try{parseURL(raw);}catch(e){error(e.message+pick(' 下方仍是上一次的结果。'," Previous results remain below."));$('url').focus();return;}
  controller=new AbortController();
  const signal=controller.signal,seq=++batch;
  $('scan').textContent=pick('停止查询',"Stop scan");$('url').disabled=true;
  let timer=setTimeout(()=>controller?.abort(),60000);
  async function get(path){
    const res=await fetch('https://api.github.com/'+path,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal});
    if(res.status===404)throw Error(pick('运行不存在或无法公开读取，私有仓库请导入快照。',"Run unavailable. Import a snapshot for private repositories."));
    if(res.status===403||res.status===429)throw Object.assign(new Error(pick('GitHub 拒绝请求或已限流，请稍后重试或使用 CLI 快照。',"GitHub denied or rate-limited the request. Try later or import a CLI snapshot.")),{rateLimited:true});
    if(!res.ok)throw Error('GitHub HTTP '+res.status+pick('，请稍后重试。',". Try again later."));
    return res.json();
  }
  try {
    const {data}=await scan(raw,get,msg=>{if(seq===batch)$('hint').textContent=msg;});
    if(seq===batch)show(data,'live');
  } catch(err) {
    if(seq===batch)error((err.name==='AbortError'?pick('查询超时。',"The scan timed out."):err instanceof TypeError?pick('无法连接 GitHub API，请检查网络或导入本地快照。',"Could not connect to the GitHub API. Check your network or import a snapshot."):err.message)+pick(' 下方仍是上一次的结果。'," Previous results remain below."));
  } finally {clearTimeout(timer);if(seq===batch)idle();}
}
async function loadFiles(files) {
  cancel();const seq=batch;
  try {
    if(!files.length)return;
    if(files.length>30||files.reduce((n,f)=>n+f.size,0)>16*1024*1024)throw Error(pick('请选择不超过 30 个 JSON 文件，总计不超过 16 MB。',"Select up to 30 JSON files totaling at most 16 MB."));
    const runs=[];
    for(const file of files){
      const item=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      runs.push(...unpack(item).runs);
    }
    const data=unpack({schema,runs});
    if(seq===batch){show(data,'file');$('url').value='';}
  }catch(e){if(seq===batch)error((e instanceof SyntaxError?pick('文件不是有效的 JSON。',"Invalid JSON file."):e.message)+pick(' 未替换原有结果。'," Previous results were kept."));}
  finally{$('file').value='';}
}
function saveFile(ext,content,type) {
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));
  a.href=url;a.download='MacQueue-'+(kind==='demo'?'example':snapshot.runs[0].id)+'-'+Date.now()+'.'+ext;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);toast(pick('已请求下载 · 分享前请核对仓库与任务信息',"Download requested. Check job details before sharing."));
}
$('help').onclick=help;$('policy').onclick=policy;
$('hint').onclick=e=>{if(e.target.id==='how')help();};
$('close').onclick=()=>$('modal').close();
$('modal').onclick=e=>{if(e.target===$('modal')&&e.target.getBoundingClientRect().top>e.clientY)$('modal').close();};
$('filter').onchange=()=>{renderList();renderDetail();};
$('lookup').onsubmit=lookup;
$('upload').onclick=()=>$('file').click();
$('file').onchange=e=>loadFiles([...e.target.files]);
$('json').onclick=()=>saveFile('json',JSON.stringify(snapshot,null,2),'application/json');
$('report').onclick=()=>saveFile('md',report(snapshot,source()),'text/markdown;charset=utf-8');
$('demo').onclick=()=>{cancel();$('url').value='';show(unpack(sample),'demo');};
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop').classList.add('over');}});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').classList.remove('over');});
document.addEventListener('drop',e=>{e.preventDefault();$('drop').classList.remove('over');if(e.dataTransfer.files.length)loadFiles([...e.dataTransfer.files]);});
const params=globalThis.location ? new URLSearchParams(location.search) : {get:()=>null};
function initialLocale(){
  const arg=params.get('lang');
  if(/^(zh(-CN)?|en)$/i.test(arg))return arg;
  try { const pref=localStorage.getItem('macqueue.lang');if(['zh','en'].includes(pref))return pref; }catch{}
  return /^zh/i.test(navigator.language||'zh')?'zh':'en';
}
localize(initialLocale());
$('language').onclick=()=>{
  const lang=pick('en','zh');
  cancel();
  localize(lang);
  try {localStorage.setItem('macqueue.lang',lang);}catch{}
  try {
    const u=new URL(location.href);
    u.searchParams.set('lang',lang);
    history.replaceState(null,'',u);
  }catch{}
  show(snapshot,kind,true);
};
function example(mode) {
  cancel();
  $('url').value='';
  show(unpack(mode==='test'?testSample:mode==='retry'?retrySample:sample),mode);
}
for(const [key,id] of Object.entries(exampleModes))$(id).onclick=()=>example(key);
example(['retry','test'].includes(params.get('case'))?params.get('case'):'demo');

$('compare').onclick=()=>{
  const rows=byLabel(summary).map(t=>'<tr><td>'+esc(t.label)+'</td><td>'+t.count+'</td><td>'+t.tries+'</td><td>'+t.lost+'</td><td>'+t.recovered+'</td></tr>').join('');
  modal(pick('按 Runner 标签对比',"Compare runner labels"),pick('<p>统计当前快照的所有任务。重试后通过的任务只计一次。不同镜像可能使用相同的机器池，不能据此预测等待时间。</p><div style="overflow:auto"><table><thead><tr><th>标签</th><th>任务</th><th>尝试</th><th>未分配次数</th><th>恢复任务</th></tr></thead><tbody>',"<p>Each recovered job is counted once. Different images may share runners. These numbers cannot predict wait times.</p><div style=\"overflow:auto\"><table><thead><tr><th>Label</th><th>Jobs</th><th>Attempts</th><th>No runner</th><th>Recovered</th></tr></thead><tbody>")+rows+pick('</tbody></table></div><p>包含跳过和未结束的尝试。请结合运行范围判断，样本不代表全站可用率。</p>',"</tbody></table></div><p>Includes skipped and unfinished attempts. This sample cannot establish overall availability.</p>"));
};
