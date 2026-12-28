// Exercise the actual inline script with in-memory DOM stubs. Does not test layout.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../MacQueue.html',import.meta.url),'utf8');
const js=html.split('<script>')[1].split('</script>')[0];
function boot(){
  const nodes=new Map(),events={},downloads=[];
  function discover(s){
    for (const match of s.matchAll(/\sid="([^"]+)"/g)) {
      const id=match[1];if(!nodes.has(id))nodes.set(id,make());
    }
  }
  function make(){
    let content='';
    return {hidden:false,disabled:false,value:'',textContent:'',open:false,
      showModal(){this.open=true;},close(){this.open=false;},focus(){},select(){},
      set innerHTML(s){content=s;discover(s);if(s.includes('<option value="all">'))this.value='all';},
      get innerHTML(){return content;},click(){downloads.push(this.download);},remove(){}};
  }
  discover(html.split('<script>')[0]);
  const $=id=>{assert.ok(nodes.has(id),'element missing '+id);return nodes.get(id);};
  const document={getElementById:$,addEventListener:(name,cb)=>events[name]=cb,createElement:()=>make(),body:{appendChild(){}}};
  const context=vm.createContext({document,Blob,URL,AbortController,setTimeout(){return 0;},clearTimeout(){},
    fetch(){throw Error('No network expected');},navigator:{clipboard:{writeText:async v=>{events.clipboard=v;}}}});
  vm.runInContext(js,context);
  return {$,events,downloads,context};
}
test('inline startup, filter, evidence, label comparison, support draft and exports',async()=>{
  const {$,downloads,events}=boot();
  assert.equal($('title').textContent,'公开案例回放');
  assert.ok($('stats').innerHTML.includes('61')===false);
  assert.match($('stats').innerHTML,/60<small>分<\/small>56/);
  assert.match($('detail').innerHTML,/4 次未分配/);
  $('filter').value='recovered';$('filter').onchange();
  assert.equal($('count').textContent,2);assert.match($('detail').innerHTML,/后续通过/);
  $('compare').onclick();assert.match($('body').innerHTML,/xcode-27/);
  $('close').onclick();$('ticket').onclick();await $('copy').onclick();
  assert.match(events.clipboard,/gentslava\/orca/);
  $('report').onclick();$('json').onclick();
  assert.match(downloads[0],/\.md$/);assert.match(downloads[1],/\.json$/);
  $('help').onclick();$('rules').onclick();assert.match($('body').innerHTML,/self-hosted/);
});
test('offline file import, untrusted job names, invalid file, restore and empty filter',async()=>{
  const {$}=boot();
  const sample=JSON.parse(readFileSync(new URL('../examples/public-cases.json',import.meta.url)));
  const r=sample.runs[0];r.jobs.forEach(j=>j.name='<img onerror=bad>');
  async function load(text){await $('file').onchange({target:{files:[{size:100,text:async()=>text}]}});}
  await load(JSON.stringify({...sample,runs:[r]}));
  assert.equal($('mode').textContent,'离线快照');assert.ok(!$('detail').innerHTML.includes('<img'));
  await load('{');assert.match($('issues').textContent,/有效的 JSON/);assert.equal($('count').textContent,1);
  await load('{"repo":"a/b","id":1,"jobs":[]}');assert.match($('list').innerHTML,/没有符合/);
  $('demo').onclick();assert.equal($('count').textContent,3);
});
test('anonymous API through the inline form, handling bad links, rate limits and plans',async()=>{
  const {$,context}=boot();const submit=()=>$('lookup').onsubmit({preventDefault(){}});
  $('url').value='not-github';await submit();assert.equal($('issues').hidden,false);
  $('url').value='https://github.com/org/a/actions/runs/101';
  context.fetch=async()=>({status:429});await submit();assert.match($('issues').textContent,/限流/);
  const meta={id:101,name:'Tests',repository:{full_name:'org/a'},head_sha:'a'.repeat(40),status:'completed',conclusion:'failure',
    run_attempt:1,event:'push',created_at:new Date(Date.now()-60000).toISOString()};
  const jobs=[{id:5,run_attempt:1,run_id:101,status:'completed',conclusion:'cancelled',name:'tests',steps:[],runner_id:0,
    labels:['macos-latest'],check_run_url:'https://api.github.com/repos/org/a/check-runs/789'}];
  const answers=[meta,{jobs,total_count:1},[{message:'The job was not acquired by Runner of type hosted even after multiple attempts.'}]];
  const calls=[];
  context.fetch=async (url,opts)=>{calls.push([url,opts.credentials]);return {status:200,ok:true,json:async()=>answers.shift()};};
  await submit();assert.equal($('issues').hidden,true);
  assert.equal($('title').textContent,'org/a');assert.equal(calls.length,3);assert.ok(calls.every(x=>x[1]==='omit'));
  $('plan').onclick();assert.match($('draft').value,/--job 5/);assert.ok(!$('draft').value.includes('--execute'));
});

test('both hosted and offline builds contain the same standalone viewer',async()=>{
  const online=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
  assert.equal(online,html);
  assert.doesNotMatch(online,/<script[^>]+src=|<link[^>]+stylesheet/i);
  assert.match(online,/connect-src https:\/\/api\.github\.com;/);
});
test('both cases and help render in English, then switch back with the current snapshot intact',()=>{
  const {$,context}=boot();
  $('language').onclick();
  assert.equal($('language').textContent,'中文');
  assert.match($('stats').innerHTML,/Recovered/);
  $('retryCase').onclick();
  assert.match($('detail').innerHTML,/15m 1s/);
  assert.match($('detail').innerHTML,/acquisition error found/);
  assert.match($('detail').innerHTML,/Recovered/);
  assert.doesNotMatch($('detail').innerHTML,/[\u4E00-\u9FFF]/);
  $('compare').onclick();assert.match($('body').innerHTML,/Recovered/);$('close').onclick();
  $('help').onclick();assert.match($('body').innerHTML,/private repositories/i);$('close').onclick();
  $('testCase').onclick();assert.match($('detail').innerHTML,/Step failure/);
  assert.match($('detail').innerHTML,/Steps 6/);
  assert.equal(vm.runInContext('summary.lost',context),0);
  $('language').onclick();
  assert.match($('detail').innerHTML,/执行后失败/);
  assert.match($('detail').innerHTML,/161746287665/);
});
test('locale switching preserves imported data without sending it to GitHub',async()=>{
  const {$,context}=boot();
  const raw=readFileSync(new URL('../examples/swift-retry.json',import.meta.url),'utf8');
  await $('file').onchange({target:{files:[{size:raw.length,text:async()=>raw}]}});
  const before=vm.runInContext('JSON.stringify(snapshot)',context);
  $('language').onclick();
  assert.equal($('mode').textContent,'Local snapshot');
  assert.equal(vm.runInContext('JSON.stringify(snapshot)',context),before);
  assert.match($('detail').innerHTML,/Recovered/);
  $('url').value='https://bad.invalid';
  await $('lookup').onsubmit({preventDefault(){}});
  assert.match($('issues').textContent,/full GitHub run URL/);
});
