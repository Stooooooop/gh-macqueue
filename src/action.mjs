import {appendFile} from 'node:fs/promises';
import {parseURL,scan,summaryOf,urlOf} from './core.mjs';

const guidance={
  preflight:'One job qualifies for a local preflight. Review the workflow and its downstream jobs before retrying.',
  review:'Review the run and its Checks annotations. No single job is proposed for retry.',
  'inspect-steps':'Some steps ran. Inspect the first failed step or cancellation reason.',
  wait:'A task is still queued or running. Check labels, concurrency and approvals.',
  recovered:'A later attempt passed. No retry is needed for the recovered task.',
  clear:'No confirmed acquisition failure remains in the observed tasks.',
  incomplete:'Evidence is incomplete. Check permissions, annotations and job coverage before deciding.',
  'out-of-scope':'No supported macOS or Xcode job was found. Explicit self-hosted labels are excluded.'
};

function decide(summary) {
  const has=(...states)=>summary.jobs.some(j=>states.includes(j.state));
  if (summary.partial || summary.uncertain) return 'incomplete';
  if (!summary.tasks) return 'out-of-scope';
  if (summary.active) return summary.active===1 && summary.jobs.some(j=>j.preflight_candidate) ? 'preflight':'review';
  if (has('failure','interrupted')) return 'inspect-steps';
  if (has('waiting','running')) return 'wait';
  if (has('other')) return 'review';
  if (summary.recovered) return 'recovered';
  return 'clear';
}

export function render(data) {
  const s=summaryOf(data,'action');
  const decision=decide(s);
  const run=urlOf(data.runs[0]);
  const candidate=decision==='preflight'?s.jobs.find(j=>j.preflight_candidate):null;
  const outputs={decision,confirmed:s.confirmed,active:s.active,recovered:s.recovered,
    uncertain:s.uncertain,'candidate-job-id':candidate?.id??''};
  // The summary only interpolates validated URLs, labels, enums and counts.
  // Never copy workflow / job names, annotation text or error bodies to runner files.
  const priority={lost:0,suspect:1,unknown:2,failure:3,interrupted:4,other:5,waiting:6,running:7,recovered:8};
  const rows=s.jobs.slice().sort((a,b)=>(priority[a.state]??9)-(priority[b.state]??9)).slice(0,40);
  const lines=['## MacQueue · '+decision,'','[View run]('+run+') · read-only diagnosis','',
    guidance[decision],'',
    '**'+s.confirmed+'** confirmed attempts · **'+s.active+'** unresolved tasks · **'+s.recovered+'** recovered tasks · **'+s.uncertain+'** uncertain tasks',''];
  if (candidate) lines.push('Local preflight only. This Action never requests a rerun.','',
    '```sh','gh macqueue rescue '+run,'```','');
  if (rows.length) {
    lines.push('| Latest job | Label | State | Runner | Steps | Checks | Confirmed / observed |',
      '|---|---|---|---|---:|---|---:|');
    for(const j of rows) {
      const a=j.attempts.at(-1);
      lines.push('| ['+j.id+']('+j.job+') | '+j.label+' | '+j.state+' | '+a.runner+' | '+(a.steps??'?')+
        ' | '+a.checks+' | '+j.confirmed+' / '+j.attempts.length+' |');
    }
    if (s.tasks>rows.length) lines.push('','Showing 40 of '+s.tasks+' tasks. Counts include all observed tasks.');
  }
  return {outputs,markdown:lines.join('\n')+'\n'};
}

export function apiReader(token,fetchImpl=fetch) {
  if (!token?.trim()) throw Error('Missing GitHub token');
  return async path=>{
    if (!path.startsWith('repos/') || path.split('/').includes('..'))
      throw Error('Invalid GitHub API path');
    const response=await fetchImpl('https://api.github.com/'+path,{
      method:'GET',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token}
    });
    if (!response.ok) {
      const error=Error('GitHub API HTTP '+response.status);
      error.rateLimited=response.status===429 || response.headers?.get('x-ratelimit-remaining')==='0';
      throw error;
    }
    return response.json();
  };
}
export async function runAction(env=process.env,fetchImpl=fetch) {
  if (env.GITHUB_SERVER_URL!=='https://github.com' || !env.GITHUB_OUTPUT || !env.GITHUB_STEP_SUMMARY)
    throw Error('A github.com Actions runner is required');
  const id=env['INPUT_RUN-ID']?.trim();
  if (!/^[1-9]\d*$/.test(id)) throw Error('Expected a numeric run-id');
  const target=urlOf(parseURL('https://github.com/'+env.GITHUB_REPOSITORY+'/actions/runs/'+id));
  const {data}=await scan(target,apiReader(env.INPUT_TOKEN,fetchImpl),undefined,100);
  const result=render(data);
  await appendFile(env.GITHUB_STEP_SUMMARY,result.markdown);
  await appendFile(env.GITHUB_OUTPUT,Object.entries(result.outputs).map(([k,v])=>k+'='+v+'\n').join(''));
  return result;
}
