import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { analyze, checkRetry, unpack, summaryOf } from '../src/core.mjs';
import { render } from '../src/action.mjs';

const load = name => unpack(JSON.parse(readFileSync(
  new URL('../examples/' + name + '.json', import.meta.url), 'utf8'
)));

test('real ARM incident: one acquisition failure, followed by a pass on the same run', () => {
  const data = load('swift-retry');
  const run = data.runs[0];
  const summary = analyze(data);
  assert.deepEqual([summary.count, summary.lost, summary.active, summary.recovered, summary.wait],
    [2, 1, 0, 1, 901]);
  assert.equal(render(data).outputs.decision, 'recovered');
  assert.equal(render(data).outputs['candidate-job-id'], '');
  assert.equal(summaryOf(data, 'inspect').jobs[0].preflight_candidate, false);
  const [first, second] = summary.lanes[0].jobs;
  assert.equal(first.bound, 'no');
  assert.equal(first.stepCount, 0);
  assert.equal(first.signal, 'read');
  assert.equal(second.bound, 'yes');
  assert.equal(second.conclusion, 'success');
  assert.ok(checkRetry(run, first.id, Date.parse(second.completed_at)));
  assert.ok(checkRetry(run, second.id, Date.parse(second.completed_at)));
});

test('same Swift source, real Intel control: a failing step must never look like queue loss', () => {
  const data = load('swift-assertion');
  const run = data.runs[0];
  const summary = analyze(data);
  assert.equal(summary.lost, 0);
  assert.equal(summary.lanes[0].state, 'failure');
  assert.equal(render(data).outputs.decision, 'inspect-steps');
  const job = summary.lanes[0].last;
  assert.ok(job.stepCount > 0);
  assert.equal(job.bound, 'yes');
  assert.ok(checkRetry(run, job.id, Date.parse(job.completed_at)));
});

test('combined viewer import keeps the independent incidents separate, with no correlation IDs', () => {
  const runs = [...load('swift-retry').runs, ...load('swift-assertion').runs];
  const data = unpack({schema:'macqueue/1',runs});
  const a = analyze(data);
  assert.equal(a.lanes.length, 2);
  assert.equal(a.count, 3);
  assert.ok(data.runs.flatMap(r=>r.jobs).every(j=>!j.correlation));
  assert.ok(summaryOf(data,'inspect').jobs.every(j=>!j.preflight_candidate));
});
