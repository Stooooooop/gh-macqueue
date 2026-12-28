import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile,writeFile } from 'node:fs/promises';
import { scan,analyze,report,parseURL,unpack,checkRetry,urlOf,names,schema,audit,summaryOf } from './core.mjs';
const call = promisify(execFile);
export const readUsage = 'MacQueue · Node 18+ / GitHub CLI\n'+
'node macqueue.mjs demo\n'+
'node macqueue.mjs inspect path/to/snapshot.json [--md report.md]\n'+
'node macqueue.mjs scan RUN_URL [RUN_URL ...] [--out snapshot.json] [--md report.md]\n'+
'node macqueue.mjs audit OWNER/REPO [--limit 10] [--out snapshot.json] [--md report.md]\n'+
'node macqueue.mjs watch RUN_URL [--out snapshot.json] [--md report.md]\n'+
'以上命令均为只读，可单独加 --json 输出结构化诊断。';
export async function github(path) {
  const args=['api','--hostname','github.com','--method','GET',path];
  try {
    const result=await call('gh',args,{encoding:'utf8',timeout:35000,maxBuffer:24*1024*1024,env:{...process.env,GH_PROMPT_DISABLED:'1'}});
    return JSON.parse(result.stdout);
  } catch(e) {
    if(e.code==='ENOENT')throw Error('找不到 gh。请安装并登录 GitHub CLI，或直接打开 MacQueue.html。');
    const m=(e.stderr||'').match(/HTTP \d+/);
    throw Error('GitHub 读取失败'+(m?'（'+m[0]+'）':'')+'。检查访问权限、网络、API 额度和 gh auth status。');
  }
}
async function save(path,contents) {
  if(!path) return;
  await writeFile(path,contents,{flag:'wx',mode:0o600});
  console.log('已保存 '+path);
}
export async function diagnose(argv) {
  const [mode,...args]=argv;
  if(!mode||['-h','--help','help'].includes(mode)){console.log(readUsage);return;}
  const inputs=[],opts={};
  for(let i=0;i<args.length;i++) {
    const key=args[i];
    if(['--out','--md',...(mode==='audit'?['--limit']:[])].includes(key)){
      if(!args[i+1]||args[i+1].startsWith('-')) throw Error('缺少参数 '+key);
      opts[key]=args[++i];
    } else if(key==='--json')opts.json=true;
    else if(key.startsWith('-'))throw Error('未知选项 '+key);
    else inputs.push(key);
  }
  if (opts.json && (opts['--md'] || opts['--out'])) throw Error('请单独使用 --json，或指定导出文件。');
  let data;
  if ((mode==='demo' && !inputs.length) || (mode==='inspect' && inputs.length===1)){
    const path=mode==='demo'?new URL('../examples/public-cases.json',import.meta.url):inputs[0];
    const raw=await readFile(path,'utf8');
    let parsed;
    try { parsed=JSON.parse(raw); } catch { throw Error('快照不是有效的 JSON。'); }
    data=unpack(parsed);
  } else if(mode==='audit' && inputs.length===1) {
    data=await audit(inputs[0],opts['--limit']??10,github,msg=>console.error(msg));
  } else if ((mode==='scan'||mode==='watch') && inputs.length && inputs.length<=30){
    const seen=new Set();
    data={schema,runs:[]};
    if(mode==='watch' && inputs.length!==1)throw Error('watch 只接受一条运行链接。');
    for(const raw of inputs) {
      const key=urlOf(parseURL(raw)).toLowerCase();
      if(seen.has(key))continue;
      seen.add(key);
      if(mode==='watch'){
        for(let tick=0;tick<30;tick++) {
          const p=parseURL(raw);
          const meta=await github('repos/'+p.repo+'/actions/runs/'+p.id);
          console.error('['+(tick+1)+'/30] '+meta.status);
          if(meta.status==='completed'||tick===29)break;
          await new Promise(done=>setTimeout(done,60000));
        }
      }
      data.runs.push((await scan(raw,github,msg=>console.error(msg),100)).data.runs[0]);
    }
  } else throw Error(readUsage);
  const source=mode==='demo'?'公开案例节选，按公开记录重建，非实时':mode==='inspect'?'本地快照':'GitHub CLI 只读采集';
  if (opts.json) {
    console.log(JSON.stringify(summaryOf(data,mode),null,2));
    return;
  }
  const result=analyze(data);
  console.log(source+' · '+result.lanes.length+' 个 macOS 任务 · '+result.lost+' 次未分配 · '+result.recovered+' 个恢复');
  for (const l of result.lanes) {
    console.log('  '+names[l.state]+' · '+l.label+' · '+l.last.name+' · '+urlOf(l.run,l.last));
    if(['watch','scan','audit'].includes(mode)&&!checkRetry(l.run,l.last.id))console.log('  只读预检  gh macqueue rescue '+urlOf(l.run));
  }
  if(data.runs.some(r=>r.partial))console.log('提示：仅含部分记录。');
  if(result.unknown)console.log('有 '+result.unknown+' 个任务证据不足，请到 GitHub 查看 Checks。');
  await save(opts['--out'],JSON.stringify(data,null,2)+'\n');
  await save(opts['--md'],report(data,source));
}
