import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PluginRunSummary } from '@comobytes/agent-crew-sdk';
import { createPrSync, toPrAttachmentsFromRun, type PrAttachment } from './prSync.js';

const URL1 = 'https://github.com/o/r/pull/1';
const run = (extra: Partial<PluginRunSummary> = {}): PluginRunSummary => ({
  id: 'r1', title: 'AGE-1: Fix', problem: '', status: 'done', workflowId: 'w', repoPath: '/r', costUsd: 0,
  prUrl: URL1, links: [{ label: 'AGE-1', plugin: 'linear' }], ...extra,
});

test('only runs with a PR and a ticket linked by this plugin are attached', () => {
  assert.deepEqual(toPrAttachmentsFromRun(run(), 'linear'), [{ key: 'AGE-1', url: URL1, title: 'AGE-1: Fix' }]);
  assert.deepEqual(toPrAttachmentsFromRun(run({ prUrl: undefined }), 'linear'), []);
  assert.deepEqual(toPrAttachmentsFromRun(run({ links: [{ label: 'ABC-2', plugin: 'jira' }, { label: 'AGE-3' }] }), 'linear'), []);
});

test('attaches once, and picks up a PR opened later', async () => {
  const runs = [run({ prUrl: undefined })];
  const seen: PrAttachment[] = [];
  const sync = createPrSync({ pluginId: 'linear', runs: { list: () => runs }, isConfigured: () => true, attach: async (a) => { seen.push(a); }, warn: () => {} });
  await sync();
  runs[0] = run();
  await Promise.all([sync(), sync()]);
  await sync();
  assert.equal(seen.length, 1);
});

test('does nothing without an API key', async () => {
  let calls = 0;
  await createPrSync({ pluginId: 'linear', runs: { list: () => [run()] }, isConfigured: () => false, attach: async () => { calls++; }, warn: () => {} })();
  assert.equal(calls, 0);
});

test('a failure is retried after a growing delay', async () => {
  let time = 0, calls = 0;
  const warnings: string[] = [];
  const sync = createPrSync({
    pluginId: 'linear', runs: { list: () => [run()] }, isConfigured: () => true, now: () => time, warn: (m) => warnings.push(m),
    attach: async () => { calls++; if (calls < 3) throw new Error('down'); },
  });
  const at = async (t: number) => { time = t; await sync(); return calls; };
  assert.equal(await at(0), 1);
  assert.equal(await at(59_999), 1);
  assert.equal(await at(60_000), 2);
  assert.equal(await at(179_999), 2);
  assert.equal(await at(180_000), 3);
  assert.equal(await at(10_000_000), 3);
  assert.equal(warnings.length, 2);
});
