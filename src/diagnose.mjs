import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile,writeFile } from 'node:fs/promises';
import { setLanguage,pick,advice,scan,analyze,report,parseURL,unpack,checkRetry,urlOf,names,schema,audit,summaryOf } from './core.mjs';
const call = promisify(execFile);
export function cliLanguage(argv) {
  const args=[...argv];
  let explicit;
  for(let i=0;i<args.length;i++){
    if(args[i]!=='--lang'&&!args[i].startsWith('--lang='))continue;
    const value=args[i]==='--lang' ? args.splice(i,2)[1] : args.splice(i,1)[0].slice(7);
    if(explicit||! /^(en|zh|zh-CN)$/i.test(value??''))throw Error('Use --lang en or --lang zh once. 请选择一种语言。');
    explicit=value;
    i--;
  }
  const env=process.env;
  const locale=explicit||env.MACQUEUE_LANG||env.LC_ALL||env.LC_MESSAGES||env.LANG||'en';
  setLanguage(/^zh([_.-]|$)/i.test(locale)?'zh':'en');
  return args;
}
export const readUsage = () => 'MacQueue · Node 18+ / GitHub CLI\n'+
'node macqueue.mjs demo\n'+
'node macqueue.mjs inspect path/to/snapshot.json [--md report.md]\n'+
'node macqueue.mjs scan RUN_URL [RUN_URL ...] [--out snapshot.json] [--md report.md]\n'+
'node macqueue.mjs audit OWNER/REPO [--limit 10] [--out snapshot.json] [--md report.md]\n'+
'node macqueue.mjs watch RUN_URL [--out snapshot.json] [--md report.md]\n'+
'--lang en | --lang zh   (MACQUEUE_LANG)\n'+
pick('以上命令均为只读，可单独加 --json 输出结构化诊断。','Read-only commands. Use --json alone for structured output.');
export async function github(path) {
  const args=['api','--hostname','github.com','--method','GET',path];
  try {
    const result=await call('gh',args,{encoding:'utf8',timeout:35000,maxBuffer:24*1024*1024,env:{...process.env,GH_PROMPT_DISABLED:'1'}});
    return JSON.parse(result.stdout);
  } catch(e) {
    if(e.code==='ENOENT')throw Error(pick('找不到 gh。请安装并登录 GitHub CLI，或直接打开 MacQueue.html。',"Install GitHub CLI and sign in, or open MacQueue.html."));
    const m=(e.stderr||'').match(/HTTP \d+/);
    throw Error(pick('GitHub 读取失败',"Could not read GitHub")+(m?pick('（'," (")+m[0]+pick('）',")"):'')+pick('。检查访问权限、网络、API 额度和 gh auth status。',". Check permissions, connectivity, API limits and gh auth status."));
  }
}
async function save(path,contents) {
  if(!path) return;
  await writeFile(path,contents,{flag:'wx',mode:0o600});
  console.log(pick('已保存 ',"Saved ")+path);
}
export async function diagnose(argv) {
  const [mode,...args]=argv;
  if(!mode||['-h','--help','help'].includes(mode)){console.log(readUsage());return;}
  const inputs=[],opts={};
  for(let i=0;i<args.length;i++) {
    const key=args[i];
    if(['--out','--md',...(mode==='audit'?['--limit']:[])].includes(key)){
      if(!args[i+1]||args[i+1].startsWith('-')) throw Error(pick('缺少参数 ',"Missing value for ")+key);
      opts[key]=args[++i];
    } else if(key==='--json')opts.json=true;
    else if(key.startsWith('-'))throw Error(pick('未知选项 ',"Unknown option ")+key);
    else inputs.push(key);
  }
  if (opts.json && (opts['--md'] || opts['--out'])) throw Error(pick('请单独使用 --json，或指定导出文件。',"Use --json alone or select export files."));
  let data;
  if ((mode==='demo' && !inputs.length) || (mode==='inspect' && inputs.length===1)){
    const path=mode==='demo'?new URL('../examples/public-cases.json',import.meta.url):inputs[0];
    const raw=await readFile(path,'utf8');
    let parsed;
    try { parsed=JSON.parse(raw); } catch { throw Error(pick('快照不是有效的 JSON。',"Invalid JSON snapshot.")); }
    data=unpack(parsed);
  } else if(mode==='audit' && inputs.length===1) {
    data=await audit(inputs[0],opts['--limit']??10,github,msg=>console.error(msg));
  } else if ((mode==='scan'||mode==='watch') && inputs.length && inputs.length<=30){
    const seen=new Set();
    data={schema,runs:[]};
    if(mode==='watch' && inputs.length!==1)throw Error(pick('watch 只接受一条运行链接。',"watch requires exactly one run URL."));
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
  } else throw Error(readUsage());
  const source=mode==='demo'?pick('公开案例节选，按公开记录重建，非实时',"Reconstructed public cases (offline)"):mode==='inspect'?pick('本地快照',"Local snapshot"):pick('GitHub CLI 只读采集',"GitHub CLI read-only scan");
  if (opts.json) {
    console.log(JSON.stringify(summaryOf(data,mode),null,2));
    return;
  }
  const result=analyze(data);
  console.log(source+' · '+pick(result.lanes.length+' 个 macOS 任务 · '+result.lost+' 次未分配 · '+result.recovered+' 个恢复',
    'macOS jobs '+result.lanes.length+' · Acquisition failures '+result.lost+' · Recovered jobs '+result.recovered));
  for (const l of result.lanes) {
    console.log('  '+names[l.state]+' · '+l.label+' · '+l.last.name+' · '+urlOf(l.run,l.last));
    console.log('    '+advice(l));
    if(['watch','scan','audit'].includes(mode)&&!checkRetry(l.run,l.last.id))console.log(pick('  只读预检  gh macqueue rescue ',"  Read-only preflight  gh macqueue rescue ")+urlOf(l.run));
  }
  if(data.runs.some(r=>r.partial))console.log(pick('提示：仅含部分记录。',"Only a subset of jobs is included."));
  if(result.unknown)console.log(pick('有 ',"")+result.unknown+pick(' 个任务证据不足，请到 GitHub 查看 Checks。'," job(s) have incomplete evidence. Review Checks on GitHub."));
  await save(opts['--out'],JSON.stringify(data,null,2)+'\n');
  await save(opts['--md'],report(data,source));
}
