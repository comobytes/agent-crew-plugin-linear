import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterByStates, groupIssuesByState, hasSortValues, sortIssues, PENDING_DRAFT_TTL_MS, pickTeam, setPendingDraft, takePendingDraft, toDraftFromInternalIssue, toPrText } from './board.js';
import { isPrUrl, toDefaultStateIds, toPrStateFromMetadata } from './linear.mappers.js';
import type { LinearIssue } from './linear.types.js';

const i = (key: string, statusType: string | undefined, status: string): LinearIssue => ({ id: key, key, title: `T ${key}`, status, priority: 'High', team: 'AGE', url: `https://linear.app/${key}`, ...(statusType ? { statusType } : {}) });

test('one column per state, ordered by state type then the team order; unknown issues go to Other', () => {
  const states = [
    { id: 'done', name: 'Done', type: 'completed' }, { id: 'prog', name: 'In Progress', type: 'started' },
    { id: 'rev', name: 'In Review', type: 'started' }, { id: 'tri', name: 'Triage', type: 'triage' }, { id: 'empty', name: 'Backlog', type: 'backlog' },
  ];
  const withState = (key: string, stateId?: string): LinearIssue => ({ ...i(key, undefined, ''), ...(stateId ? { stateId } : {}) });
  const cols = groupIssuesByState([withState('A-1', 'prog'), withState('A-2', 'tri'), withState('A-3', 'rev'), withState('A-4', 'gone'), withState('A-5'), withState('A-6', 'done')], states);
  assert.deepEqual(cols.map((c) => [c.title, c.issues.length]), [['Triage', 1], ['In Progress', 1], ['In Review', 1], ['Done', 1], ['Other', 2]]);
});

test('a selected state keeps its column when it has no issues', () => {
  const states = [{ id: 'todo', name: 'Todo', type: 'unstarted' }, { id: 'prog', name: 'In Progress', type: 'started' }, { id: 'done', name: 'Done', type: 'completed' }];
  const cols = groupIssuesByState([{ ...i('A-1', undefined, ''), stateId: 'prog' }], states, ['todo', 'prog']);
  assert.deepEqual(cols.map((c) => [c.title, c.issues.length]), [['Todo', 0], ['In Progress', 1]]);
});

test('filtering keeps only the issues in the chosen states', () => {
  const list = [{ ...i('A-1', undefined, ''), stateId: 'todo' }, { ...i('A-2', undefined, ''), stateId: 'done' }];
  assert.deepEqual(filterByStates(list, ['done']).map((x) => x.key), ['A-2']);
  assert.deepEqual(filterByStates(list, []), []);
});

test('the default state selection leaves out completed, canceled and duplicate', () => {
  const ids = toDefaultStateIds([
    { id: '1', name: 'Triage', type: 'triage' }, { id: '2', name: 'Done', type: 'completed' },
    { id: '3', name: 'Cancelled', type: 'canceled' }, { id: '4', name: 'Duplicate', type: 'other' }, { id: '5', name: 'In Review', type: 'started' },
  ]);
  assert.deepEqual(ids, ['1', '5']);
});

test('Start task builds the same draft as the ticket picker, and a pending draft is taken once', () => {
  const d = toDraftFromInternalIssue({ ...i('AGE-9', 'unstarted', 'Todo'), description: 'Do it' });
  assert.equal(d.title, 'AGE-9: T AGE-9');
  assert.equal(d.problem, 'AGE-9: T AGE-9\n\nDo it\n\nTicket: https://linear.app/AGE-9');
  assert.deepEqual(d.link, { label: 'AGE-9', url: 'https://linear.app/AGE-9' });
  setPendingDraft(d);
  assert.equal(takePendingDraft(), d);
  assert.equal(takePendingDraft(), null);
});

test('the team is the remembered one, else the default, else the first; stale values are ignored', () => {
  const teams = [{ key: 'AGE' }, { key: 'OPS' }];
  assert.equal(pickTeam(teams, 'ops', 'AGE'), 'OPS');
  assert.equal(pickTeam(teams, 'GONE', 'OPS'), 'OPS');
  assert.equal(pickTeam(teams, null, 'GONE'), 'AGE');
  assert.equal(pickTeam([], null), undefined);
});

test('PR URLs: only http(s) GitHub pulls and GitLab merge requests count', () => {
  assert.ok(isPrUrl('https://github.com/o/r/pull/12'));
  assert.ok(isPrUrl('https://gitlab.com/g/s/p/-/merge_requests/4'));
  assert.ok(!isPrUrl('https://github.com/o/r/issues/12'));
  assert.ok(!isPrUrl('https://github.com/o/r'));
  assert.ok(!isPrUrl('ftp://github.com/o/r/pull/1'));
  assert.ok(!isPrUrl('not a url'));
});

test('PR state is read from the usual metadata keys and is undefined when unknown', () => {
  assert.equal(toPrStateFromMetadata({ merged: true }), 'merged');
  assert.equal(toPrStateFromMetadata({ status: 'Merged' }), 'merged');
  assert.equal(toPrStateFromMetadata({ state: 'closed' }), 'closed');
  assert.equal(toPrStateFromMetadata({ state: 'open', draft: true }), 'draft');
  assert.equal(toPrStateFromMetadata({ state: 'opened' }), 'open');
  assert.equal(toPrStateFromMetadata({}), undefined);
  assert.equal(toPrStateFromMetadata(null), undefined);
  assert.equal(toPrText({ url: 'u' }), 'PR');
  assert.equal(toPrText({ url: 'u', state: 'merged' }), 'PR · merged');
});

test('a pending draft expires after 10 minutes', () => {
  const d = { title: 'x' };
  setPendingDraft(d, 1_000);
  assert.equal(takePendingDraft(1_000 + PENDING_DRAFT_TTL_MS), d);
  setPendingDraft(d, 1_000);
  assert.equal(takePendingDraft(1_000 + PENDING_DRAFT_TTL_MS + 1), null);
  assert.equal(takePendingDraft(1_000), null); // and it is gone either way
});

test('a column sorts by priority (level, then Linear order inside it), by manual order, or stays as loaded', () => {
  const card = (key: string, priorityValue: number, prioritySortOrder: number, sortOrder: number): LinearIssue => ({ ...i(key, 'started', ''), priorityValue, prioritySortOrder, sortOrder });
  const list = [card('none', 0, -9, 1), card('low', 4, -8, 2), card('high-b', 2, 5, -3), card('urgent', 1, 7, 4), card('high-a', 2, -1, 3), i('unknown', 'started', '')];
  const keys = (sort: 'priority' | 'manual' | 'updated') => sortIssues(list, sort).map((x) => x.key);
  assert.deepEqual(keys('priority'), ['urgent', 'high-a', 'high-b', 'low', 'none', 'unknown']);
  assert.deepEqual(keys('manual'), ['high-b', 'none', 'low', 'high-a', 'urgent', 'unknown']);
  assert.deepEqual(keys('updated'), list.map((x) => x.key));
  assert.equal(list[0]!.key, 'none'); // the input is not reordered
  assert.equal(hasSortValues(list.slice(0, 5)), true);
  assert.equal(hasSortValues(list), false);
});
