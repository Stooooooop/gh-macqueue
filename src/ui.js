const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=id=>'<svg class="icon" aria-hidden="true"><use href="#i-'+id+'"/></svg>';
const link=(url,text)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(text)+icon('out')+'</a>';
const dot=s=>'<i class="tone '+s+' dot"></i>';
const state=s=>'<span class="state tone '+s+'">'+dot(s)+names[s]+'</span>';
const normalHint=$('hint').innerHTML;
let snapshot,kind,summary,selected,controller,toastTimer,observedAt,batch=0;
function toast(msg){ clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3400); }
function error(msg=''){ $('issues').textContent=msg;$('issues').hidden=!msg; }
function source(){return kind==='demo'?'公开案例节选 · 根据 GitHub 讨论和作业记录重建，非实时采集':kind==='live'?'GitHub 匿名只读查询 · '+observedAt:'本地快照 · 数据来源由导入者提供';}
function show(data,mode) {
  error();snapshot=data;kind=mode;observedAt=new Date().toISOString();summary=analyze(data);
  const a=summary, n=data.runs.length;
  $('title').textContent=kind==='demo'?'公开案例回放':n===1?data.runs[0].repo:n+' 条运行的诊断结果';
  $('mode').textContent=kind==='demo'?'真实记录节选':kind==='live'?'公开仓库':'离线快照';
  $('demo').hidden=kind==='demo';$('compare').hidden=!a.count;
  const metric=(title,val,note,cls='')=>'<div class="stat"><div class="statline">'+title+'</div><b class="'+cls+'">'+val+'</b><div class="sub">'+note+'</div></div>';
  const time=a.wait===null?'—':(a.wait>=60?Math.floor(a.wait/60)+'<small>分</small>':'')+a.wait%60+'<small>秒</small>';
  $('stats').innerHTML=metric('macOS 任务',a.lanes.length,n+' 条运行 · 共 '+a.count+' 次尝试')+
    metric('确认未分配',a.lost+'<small>次</small>','影响 '+a.affected+' 个任务')+
    metric('重试后通过',a.recovered+'<small>个</small>',a.active+' 个任务仍未分配')+
    metric('未分配累计耗时',time,a.lost?'有起止时间的尝试 '+a.timed+' / '+a.lost:'暂无可计时的未分配事件','waitnum');
  const notes=[];
  if(kind==='demo')notes.push('按 2026 年 12 月的公开记录重建，仅展示选定任务。');
  else if(data.runs.some(r=>r.partial))notes.push('仅含部分作业或存在重复记录，不能据此判断整条运行。');
  if(a.unknown)notes.push(a.unknown+' 个任务证据不足。');
  if(a.lanes.some(l=>l.jobs.some(j=>['missing','partial','denied'].includes(j.signal)&&['suspect','unknown'].includes(classify(j)))))notes.push('部分批注不可用，已保留不确定状态。');
  if(a.lost)notes.push('耗时按作业从创建到结束累加，可能重叠，不代表计费时长。');
  if(!notes.length)notes.push('仅按 macOS 和 Xcode 标签统计，排除标明 self-hosted 的作业。');
  $('notice').textContent=notes.join(' ');
  const states=[...new Set(a.lanes.map(l=>l.state))];
  $('filter').innerHTML='<option value="all">全部状态</option>'+states.map(s=>'<option value="'+s+'">'+names[s]+' ('+a.lanes.filter(l=>l.state===s).length+')</option>').join('');
  $('legend').innerHTML=[...new Set(a.lanes.flatMap(l=>l.jobs.map(classify)))].map(s=>'<span>'+dot(s)+names[s]+'</span>').join('');
  $('legend').hidden=!a.count;
  selected=a.lanes.find(l=>l.state==='lost')||a.lanes.find(l=>!['ok','skip'].includes(l.state))||a.lanes[0];
  renderList();renderDetail();
}
function steps(l) {
  const arr=l.jobs.length>7?[...l.jobs.slice(0,2),null,...l.jobs.slice(-3)]:l.jobs;
  return arr.map(j=>{
    if(!j)return '…';
    const st=classify(j);
    return '<span class="node tone '+st+'" title="尝试 '+(j.run_attempt||'?')+' · '+names[st]+'">'+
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
    '<div class="sub" title="'+esc(sub)+'">'+esc(sub)+'</div><div class="steps"><code>'+esc(l.label)+'</code>'+steps(l)+'<span class="times">'+l.jobs.length+' 次尝试</span>'+icon('chev')+'</div></button>';
  }).join(''):'<div class="empty"><strong>没有符合条件的 macOS 任务</strong>请检查运行链接，以及作业是否使用 macos-* 或 xcode-* 标签。<br>不统计显式标注 self-hosted 的作业。</div>';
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
  const terms={yes:'已分配',no:'无分配记录',unknown:'未知'};
  const signal={missing:'无完整批注',read:j.lost?'命中未分配报错':'未命中未分配报错',denied:'批注读取失败',partial:'批注可能不全'};
  return 'Runner '+terms[j.bound]+' · 步骤 '+(j.stepCount??'未知')+' · '+signal[j.signal]+
    (j.capacity?' · 有容量提示':'')+(j.other?' · 另有取消或权限等信号':'')+
    (j.created_at&&j.completed_at?'<br>'+j.created_at.slice(5,19).replace('T',' ')+' → '+j.completed_at.slice(5,19).replace('T',' ')+' UTC':'')+
    (j.correlation?'<br>Correlation ID <code>'+esc(j.correlation)+'</code>':'')+
    '<br>'+link(urlOf(selected.run,j),'Job #'+j.id);
}
function renderDetail() {
  const l=selected,el=$('detail');
  if(!l){el.innerHTML='<div class="empty">没有可显示的尝试记录</div>';return;}
  const r=l.run,rows=[...l.jobs].reverse().map((j,i)=>'<details '+(i===0?'open':'')+'><summary class="evidence">'+icon('chev')+'第 '+(j.run_attempt??'?')+' 次'+state(classify(j))+'<span class="duration">'+duration(seconds(j))+'</span></summary><div class="reason">'+reason(j)+'</div></details>').join('');
  const plan=kind==='live' && !checkRetry(r,l.last.id);
  el.innerHTML='<div class="cardhead"><h3>诊断详情</h3>'+state(l.state)+'</div><div class="inside"><strong>'+esc(l.last.name)+'</strong>'+
    '<div class="meta">'+link(urlOf(r),'Run #'+r.id)+'<code>'+esc(l.label)+'</code>'+(r.sha?'<code>'+r.sha.slice(0,8)+'</code>':'')+'</div>'+
    '<div class="suggestion"><strong>'+(l.lost?l.lost+' 次未分配'+(l.state==='recovered'?'，后续通过':''):'处理建议')+'</strong>'+esc(advice(l))+'</div>'+
    '<div class="attempts">'+rows+'</div><div class="controls"><button id="ticket">'+icon('copy')+'生成工单</button>'+
    (plan?'<button id="plan">重试预检</button>':'')+(kind==='demo'?link(caseURLs[r.id],'查看原帖'):link(urlOf(r,l.last),'打开作业'))+'</div></div>';
  $('ticket').onclick=()=>reader('GitHub 支持工单',ticket(l)+(kind==='demo'?'\n\nPublic case study (reconstructed). Source: '+caseURLs[r.id]:''),'可复制英文草稿。内容可能含仓库名、作业名、提交和故障关联 ID，请在分享前核对。应用不会发送工单。');
  if(plan)$('plan').onclick=()=>reader('单作业重试预检',cliPlan(r,l.last),'在源码包目录运行下方命令，只读核对 GitHub 当前状态。重试可能执行下游任务并产生费用，请先核查工作流。');
}
function modal(title,body){$('modalTitle').textContent=title;$('body').innerHTML=body;if(!$('modal').open)$('modal').showModal();}
function reader(title,value,note) {
  modal(title,'<p>'+esc(note)+'</p><textarea aria-label="待复制内容" id="draft" readonly rows="12"></textarea><div class="controls"><button id="copy">'+icon('copy')+'复制内容</button></div>');
  $('draft').value=value;
  $('copy').onclick=async()=>{
    const area=$('draft');area.focus();area.select();
    try{await navigator.clipboard.writeText(value);$('copy').textContent='已复制';}
    catch{let ok=false;try{ok=document.execCommand('copy');}catch{}$('copy').textContent=ok?'已复制':'已选中，请按 ⌘C 或 Ctrl+C';}
  };
}
function help() {
  modal('使用指南','<b>公开仓库</b><p>打开 GitHub → Actions，选择一次运行并复制完整网址。粘贴后点「开始诊断」。可用作业或尝试链接，查询范围为整条运行。匿名访问受 GitHub API 限流。页面只向 api.github.com 发起读取，不传 Cookie 或令牌。</p>'+
    '<b>私有仓库与批量比较</b><p>解压源码包，在该目录用 Node.js 18+ 与已登录的 GitHub CLI 执行以下命令。把 RUN_URL 换成实际运行链接，可用空格分隔多条。然后拖入导出的 JSON 快照。</p>'+
    '<pre>node macqueue.mjs scan RUN_URL --out jobs.json</pre><p>或按仓库采集最近 30 天内最新的 10 条已结束运行，可将 10 调至 1–30。下方 OWNER/REPO 替换成组织名及仓库名。</p><pre>node macqueue.mjs audit OWNER/REPO --limit 10 --out recent.json</pre><p>需要 Actions 和 Checks 的读取权限。快照包含仓库名、SHA、作业名、状态、诊断标志、故障关联 ID 和时间等元数据。不包含令牌、日志正文或完整批注。</p>'+
    '<b>查看与转交</b><p>选中任务，展开尝试查看依据。工单可预览并手动复制，Markdown 报告覆盖全部任务。网页不写入 GitHub。CLI 的 watch 最多观察约 30 分钟，retry 默认仅预检。</p><button id="rules">查看诊断规则</button>');
  $('rules').onclick=policy;
}
function policy() {
  modal('诊断规则','<b>什么时候可以确认未分配</b><p>作业必须匹配 macos-* 或 xcode-* 标签，且没有 self-hosted 标签。作业已经结束，结论为取消、失败或超时。还必须同时满足步骤列表为空、无机器分配记录，以及 Checks 批注含 GitHub 托管机器未接单的明确报错。人工取消、并发替换或账单冲突等已知干扰会阻止确认。</p>'+
    '<b>证据和时长</b><p>缺失信息和单独的容量提示不会计入确认数。记录含步骤时先排查执行过程。耗时只累计有创建与结束时间的确认事件，可能包含等待审批等时间。空白时间代表未计入。网页最多检查 30 个候选作业，每个读取前 100 条批注。</p>'+
    '<b>如何认定恢复</b><p>同一运行、同名、同标签的任务此前确认未分配，最后一次尝试成功。矩阵重名或无法排序时拆开显示。所有结论均以本次快照为准，不能预测未来排队时间。</p>'+
    '<b>数据边界</b><p>案例仅为公开记录节选，并非当前状态。导入 JSON 可能经他人编辑，不作为执行依据。命令行重试会重新读取 GitHub 信息，具体限制见源码包说明。</p>');
}

function idle() {
  $('scan').innerHTML='开始诊断 '+icon('arrow');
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
  try{parseURL(raw);}catch(e){error(e.message+' 下方仍是上一次的结果。');$('url').focus();return;}
  controller=new AbortController();
  const signal=controller.signal,seq=++batch;
  $('scan').textContent='停止查询';$('url').disabled=true;
  let timer=setTimeout(()=>controller?.abort(),60000);
  async function get(path){
    const res=await fetch('https://api.github.com/'+path,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal});
    if(res.status===404)throw Error('运行不存在或无法公开读取，私有仓库请导入快照。');
    if(res.status===403||res.status===429)throw Object.assign(new Error('GitHub 拒绝请求或已限流，请稍后重试或使用 CLI 快照。'),{rateLimited:true});
    if(!res.ok)throw Error('GitHub HTTP '+res.status+'，请稍后重试。');
    return res.json();
  }
  try {
    const {data}=await scan(raw,get,msg=>{if(seq===batch)$('hint').textContent=msg;});
    if(seq===batch)show(data,'live');
  } catch(err) {
    if(seq===batch)error((err.name==='AbortError'?'查询超时。':err instanceof TypeError?'无法连接 GitHub API，请检查网络或导入本地快照。':err.message)+' 下方仍是上一次的结果。');
  } finally {clearTimeout(timer);if(seq===batch)idle();}
}
async function loadFiles(files) {
  cancel();const seq=batch;
  try {
    if(!files.length)return;
    if(files.length>30||files.reduce((n,f)=>n+f.size,0)>16*1024*1024)throw Error('请选择不超过 30 个 JSON 文件，总计不超过 16 MB。');
    const runs=[];
    for(const file of files){
      const item=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      runs.push(...unpack(item).runs);
    }
    const data=unpack({schema,runs});
    if(seq===batch){show(data,'file');$('url').value='';}
  }catch(e){if(seq===batch)error((e instanceof SyntaxError?'文件不是有效的 JSON。':e.message)+' 未替换原有结果。');}
  finally{$('file').value='';}
}
function saveFile(ext,content,type) {
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));
  a.href=url;a.download='MacQueue-'+(kind==='demo'?'example':snapshot.runs[0].id)+'-'+Date.now()+'.'+ext;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);toast('已请求下载 · 分享前请核对仓库与任务信息');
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
show(unpack(sample),'demo');

$('compare').onclick=()=>{
  const rows=byLabel(summary).map(t=>'<tr><td>'+esc(t.label)+'</td><td>'+t.count+'</td><td>'+t.tries+'</td><td>'+t.lost+'</td><td>'+t.recovered+'</td></tr>').join('');
  modal('按 Runner 标签对比','<p>统计当前快照的所有任务。重试后通过的任务只计一次。不同镜像可能使用相同的机器池，不能据此预测等待时间。</p><div style="overflow:auto"><table><thead><tr><th>标签</th><th>任务</th><th>尝试</th><th>未分配次数</th><th>恢复任务</th></tr></thead><tbody>'+rows+'</tbody></table></div><p>包含跳过和未结束的尝试。请结合运行范围判断，样本不代表全站可用率。</p>');
};
