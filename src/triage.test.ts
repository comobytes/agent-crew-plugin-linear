import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TriageIssue } from './linear.types.js';
import { saveTriageHidden, toLinearViewUrl, toSkillDraft, toSlaLevel, toSourceCounts, toVisibleTriage, toWaitingText } from './triage.js';

const NOW = Date.parse('2026-11-24T12:00:00Z');
const t = (n: number, extra: Partial<TriageIssue> = {}): TriageIssue => ({ id: `${n}`, key: `AGE-${n}`, title: `T${n}`, status: 'Triage', priority: 'No priority', team: 'AGE', source: 'linear', ...extra });

test('SLA level follows Linear fields only', () => {
  assert.equal(toSlaLevel(t(1), NOW), 'none');
  assert.equal(toSlaLevel(t(1, { slaBreachesAt: '2026-11-25T00:00:00Z' }), NOW), 'ok');
  assert.equal(toSlaLevel(t(1, { slaBreachesAt: '2026-11-25T00:00:00Z', slaHighRiskAt: '2026-11-24T10:00:00Z' }), NOW), 'near');
  assert.equal(toSlaLevel(t(1, { slaBreachesAt: '2026-11-24T11:00:00Z' }), NOW), 'breached');
});

test('the Linear link follows the open view', () => {
  assert.equal(toLinearViewUrl('https://linear.app/acme', 'AGE', 'mine'), 'https://linear.app/acme/team/AGE/active');
  assert.equal(toLinearViewUrl('https://linear.app/acme', 'AGE', 'triage'), 'https://linear.app/acme/team/AGE/triage');
});

test('waiting time text', () => {
  assert.equal(toWaitingText(undefined, NOW), '');
  assert.equal(toWaitingText(NOW - 10_000, NOW), 'just now');
  assert.equal(toWaitingText(NOW - 12 * 60_000, NOW), '12m');
  assert.equal(toWaitingText(NOW - 5 * 3_600_000, NOW), '5h');
  assert.equal(toWaitingText(NOW - 3 * 86_400_000, NOW), '3d');
});

test('oldest first by default, using triage start before creation; missing dates last', () => {
  const list = [t(1, { createdAt: '2026-11-20T00:00:00Z', startedTriageAt: '2026-11-23T00:00:00Z' }), t(2, { createdAt: '2026-11-22T00:00:00Z' }), t(3), t(4, { createdAt: '2026-11-21T00:00:00Z' })];
  assert.deepEqual(toVisibleTriage(list, null, 'oldest').map((i) => i.key), ['AGE-4', 'AGE-2', 'AGE-1', 'AGE-3']);
  assert.deepEqual(toVisibleTriage(list, null, 'newest').map((i) => i.key).slice(0, 3), ['AGE-3', 'AGE-1', 'AGE-2']);
});

test('priority sort and source filter with counts', () => {
  const list = [t(1, { priority: 'Low', source: 'slack' }), t(2, { priority: 'Urgent', source: 'sentry' }), t(3, { priority: 'High', source: 'slack' })];
  assert.deepEqual(toVisibleTriage(list, null, 'priority').map((i) => i.key), ['AGE-2', 'AGE-3', 'AGE-1']);
  assert.deepEqual(toVisibleTriage(list, 'slack', 'oldest').map((i) => i.key).sort(), ['AGE-1', 'AGE-3']);
  assert.deepEqual(toSourceCounts(list), [{ source: 'sentry', count: 1 }, { source: 'slack', count: 2 }]);
});

test('a skill draft calls the skill with the issue key, adds the ticket text and keeps the title and link', () => {
  const d = toSkillDraft({ ...t(7), description: 'It breaks.', url: 'https://l/AGE-7' }, 'product-loop');
  assert.deepEqual(d, { title: 'AGE-7: T7', problem: '/product-loop AGE-7\n\nAGE-7: T7\n\nIt breaks.\n\nTicket: https://l/AGE-7', link: { label: 'AGE-7', url: 'https://l/AGE-7' } });
});

test('hiding the triage view saves only that setting, and reports a refusal', async () => {
  const sent: [string, RequestInit | undefined][] = [];
  await saveTriageHidden('linear', async (url, init) => { sent.push([String(url), init]); return new Response('{}'); });
  assert.equal(sent[0]![0], '/api/plugins/linear/settings');
  assert.equal(sent[0]![1]!.method, 'PUT');
  assert.deepEqual(JSON.parse(String(sent[0]![1]!.body)), { showTriage: false });
  await assert.rejects(saveTriageHidden('linear', async () => new Response('{"error":"Linear: rejected"}', { status: 400 })), /Linear: rejected/);
});
