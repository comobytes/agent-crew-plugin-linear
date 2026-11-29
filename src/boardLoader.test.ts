import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BoardSnapshot } from './boardCache.js';
import { createBoardLoader, type BoardState } from './boardLoader.js';

const states = (team: string) => [{ id: `${team}-todo`, name: 'Todo', type: 'unstarted' }, { id: `${team}-done`, name: 'Done', type: 'completed' }];
const issue = (key: string) => ({ id: key, key, title: key, status: 'Todo', priority: '', team: '' });

/** An api whose answers are released by hand, so tests control the order replies arrive in. */
function manualApi() {
  const paths: string[] = [];
  const waiting = new Map<string, (v: unknown) => void>();
  const failing = new Map<string, (e: Error) => void>();
  const api = <T,>(path: string) => { paths.push(path); return new Promise<T>((res, rej) => { waiting.set(path, res as (v: unknown) => void); failing.set(path, rej); }); };
  return { api, paths, answer: (path: string, v: unknown) => waiting.get(path)!(v), fail: (path: string, m: string) => failing.get(path)!(new Error(m)) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('switching team loads that team\'s states and issues, and a late reply for the old team is dropped', async () => {
  const m = manualApi();
  let last!: BoardState;
  const loader = createBoardLoader(m.api, (s) => { last = s; });
  void loader.selectTeam('AGE');
  void loader.selectTeam('OPS'); // user switches before AGE answered
  m.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  assert.equal(last.team, 'OPS');
  assert.deepEqual(last.states, []);
  m.answer('/states?team=OPS', { states: states('OPS') });
  await tick();
  assert.deepEqual(last.selected, ['OPS-todo']); // defaults: not completed
  assert.ok(m.paths.includes('/issues?team=OPS&states=OPS-todo'));
  assert.ok(!m.paths.some((p) => p.startsWith('/issues?team=AGE')));
  m.answer('/issues?team=OPS&states=OPS-todo', { issues: [issue('OPS-1')] });
  await tick();
  assert.deepEqual(last.issues?.map((i) => i.key), ['OPS-1']);
});

test('a slow issues reply for an older selection never overwrites the newer one', async () => {
  const m = manualApi();
  let last!: BoardState;
  const loader = createBoardLoader(m.api, (s) => { last = s; });
  void loader.selectTeam('AGE');
  m.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  void loader.setSelected(['AGE-todo', 'AGE-done']);
  m.answer('/issues?team=AGE&states=AGE-todo%2CAGE-done', { issues: [issue('AGE-2')] });
  m.answer('/issues?team=AGE&states=AGE-todo', { issues: [issue('AGE-1')] }); // the older request answers last
  await tick();
  assert.deepEqual(last.issues?.map((i) => i.key), ['AGE-2']);
});

test('one /prs request per board load, only when there are issues', async () => {
  const m = manualApi();
  const loader = createBoardLoader(m.api, () => undefined);
  void loader.selectTeam('AGE');
  m.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  m.answer('/issues?team=AGE&states=AGE-todo', { issues: [issue('AGE-1'), issue('AGE-2'), issue('AGE-3')] });
  await tick();
  assert.equal(m.paths.filter((p) => p.startsWith('/prs')).length, 1);
});

test('refresh and retry keep the chosen chips; a failed first load falls back to the defaults', async () => {
  const m = manualApi();
  let last!: BoardState;
  const loader = createBoardLoader(m.api, (s) => { last = s; });
  void loader.selectTeam('AGE');
  m.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  m.answer('/issues?team=AGE&states=AGE-todo', { issues: [] });
  await tick();
  void loader.setSelected(['AGE-done']);
  m.answer('/issues?team=AGE&states=AGE-done', { issues: [] });
  await tick();
  void loader.refresh();
  assert.deepEqual(last.selected, ['AGE-done']); // not reset while reloading
  m.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  assert.deepEqual(last.selected, ['AGE-done']);

  const m2 = manualApi();
  const l2 = createBoardLoader(m2.api, (s) => { last = s; });
  void l2.selectTeam('AGE');
  m2.fail('/states?team=AGE', 'Linear rejected the API key');
  await tick();
  assert.equal(last.error, 'Linear rejected the API key');
  assert.equal(last.selected, null);
  void l2.refresh();
  assert.equal(last.error, null);
  m2.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  assert.deepEqual(last.selected, ['AGE-todo']);
});

test('a PR lookup failure keeps the board; an issues failure shows the error', async () => {
  const m = manualApi();
  let last!: BoardState;
  const loader = createBoardLoader(m.api, (s) => { last = s; });
  void loader.selectTeam('AGE');
  m.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  m.answer('/issues?team=AGE&states=AGE-todo', { issues: [issue('AGE-1')] });
  await tick();
  m.fail('/prs?team=AGE&states=AGE-todo', 'boom');
  await tick();
  assert.equal(last.prsFailed, true);
  assert.equal(last.issues?.length, 1);
  assert.equal(last.error, null);
  void loader.setSelected(['AGE-done']);
  m.fail('/issues?team=AGE&states=AGE-done', 'Could not reach Linear');
  await tick();
  assert.equal(last.error, 'Could not reach Linear');
});

test('a loader disposed by StrictMode and started again keeps reporting', async () => {
  const m = manualApi();
  let last: BoardState | undefined;
  const loader = createBoardLoader(m.api, (s) => { last = s; });
  void loader.selectTeam('AGE');
  loader.dispose(); // StrictMode: cleanup runs before the effect runs again
  void loader.selectTeam('AGE');
  m.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  assert.deepEqual(last?.selected, ['AGE-todo']);
  loader.dispose();
  const before = last;
  m.answer('/issues?team=AGE&states=AGE-todo', { issues: [] });
  await tick();
  assert.equal(last, before); // really unmounted: no more updates
});

function memoryCache() {
  const saved = new Map<string, BoardSnapshot>();
  return { saved, read: (team: string) => saved.get(team) ?? null, write: (team: string, v: BoardSnapshot) => { saved.set(team, v); } };
}
const snapshot = (): BoardSnapshot => ({ states: states('AGE'), selected: ['AGE-todo'], issues: [issue('AGE-1')], prs: {}, syncedAt: 1000 });

test('a second visit shows the cached list before any reply, then replaces it', async () => {
  const m = manualApi();
  const cache = memoryCache();
  cache.saved.set('AGE', snapshot());
  let last!: BoardState;
  const loader = createBoardLoader(m.api, (s) => { last = s; }, cache);
  void loader.open('AGE');
  assert.deepEqual(last.issues?.map((i) => i.key), ['AGE-1']); // synchronously
  assert.equal(last.syncedAt, 1000);
  assert.equal(last.refreshing, true);
  m.answer('/states?team=AGE', { states: states('AGE') });
  await tick();
  assert.deepEqual(last.issues?.map((i) => i.key), ['AGE-1']); // still shown while issues load
  m.answer('/issues?team=AGE&states=AGE-todo', { issues: [issue('AGE-2')] });
  await tick();
  assert.deepEqual(last.issues?.map((i) => i.key), ['AGE-2']);
  assert.equal(last.refreshing, false);
  assert.ok(last.syncedAt! > 1000);
  assert.deepEqual(cache.saved.get('AGE')?.issues.map((i) => i.key), ['AGE-2']);
});

test('a failed background refresh keeps the cached list and its sync time', async () => {
  for (const path of ['/states?team=AGE', '/issues?team=AGE&states=AGE-todo']) {
    const m = manualApi();
    const cache = memoryCache();
    cache.saved.set('AGE', snapshot());
    let last!: BoardState;
    const loader = createBoardLoader(m.api, (s) => { last = s; }, cache);
    void loader.open('AGE');
    if (path.startsWith('/issues')) { m.answer('/states?team=AGE', { states: states('AGE') }); await tick(); }
    m.fail(path, 'Could not reach Linear');
    await tick();
    assert.equal(last.error, 'Could not reach Linear');
    assert.equal(last.issues?.length, 1);
    assert.equal(last.syncedAt, 1000);
    assert.equal(last.refreshing, false);
  }
});

test('picking a team or changing states does not show a stale list', () => {
  const cache = memoryCache();
  cache.saved.set('AGE', snapshot());
  let last!: BoardState;
  const loader = createBoardLoader(manualApi().api, (s) => { last = s; }, cache);
  void loader.selectTeam('AGE');
  assert.equal(last.issues, null);
  void loader.open('AGE');
  void loader.setSelected(['AGE-done']);
  assert.equal(last.issues, null);
  assert.equal(last.syncedAt, undefined);
});
