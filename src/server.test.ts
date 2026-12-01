import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLinearPlugin } from './server.js';
import { fakeRepo, setupPlugin } from './server.testutil.js';

const KEY = 'lin_api_SECRET';
const teams = [{ id: 't1', key: 'AGE', name: 'Agent Crew' }, { id: 't2', key: 'OPS', name: 'Ops' }];
const statuses = [
  { id: 's-triage', name: 'Triage', type: 'triage' }, { id: 's-todo', name: 'Todo', type: 'unstarted' },
  { id: 's-prog', name: 'In Progress', type: 'started' }, { id: 's-done', name: 'Done', type: 'completed' },
  { id: 's-dup', name: 'Duplicate', type: 'canceled' },
];
const issue = (n: number, extra: Record<string, unknown> = {}) => ({ identifier: `AGE-${n}`, title: `Issue ${n}`, url: `https://linear.app/x/issue/AGE-${n}`, priority: { value: 2, name: 'High' }, team: { key: 'AGE' }, labels: ['bug', { name: 'ui' }], ...extra });

const answer = (name: string, args: Record<string, unknown>): unknown => {
  if (name === 'list_teams') return { teams };
  if (name === 'list_issue_statuses') return { statuses: args.team === 'AGE' ? statuses : [] };
  if (name === 'list_issues') {
    const inState = (list: unknown[], name: string) => list.map((i) => ({ ...(i as object), status: name }));
    if (args.state === 's-todo') return args.cursor ? { issues: inState([issue(2)], 'Todo') } : { issues: inState([issue(1)], 'Todo'), hasNextPage: true, cursor: 'c1' };
    if (args.state === 's-prog') return { issues: inState([issue(3), issue(1)], 'In Progress') };
    return { issues: [] };
  }
  throw new Error(`unexpected ${name}`);
};
const setup = (opts: Partial<Parameters<typeof fakeRepo>[0]> = {}, settings: Record<string, string> = { apiKey: KEY }) => {
  const fake = fakeRepo({ answer, ...opts });
  return { ...fake, ...setupPlugin(createLinearPlugin(fake.repo), settings) };
};

test('registers the board routes next to the existing ones', () => {
  const { routes } = setup();
  assert.deepEqual(Object.keys(routes).sort(), ['GET /config', 'GET /issue', 'GET /issues', 'GET /prs', 'GET /states', 'GET /status', 'GET /teams', 'GET /triage', 'POST /issue']);
});

test('/teams reports the default team setting', async () => {
  const { call } = setup({}, { apiKey: KEY, defaultTeam: 'OPS' });
  assert.deepEqual(await call('GET /teams'), { teams, defaultTeam: 'OPS' });
});

test('/teams adds the workspace link when Linear gives it', async () => {
  const { call } = setup({ graphql: () => ({ organization: { urlKey: 'acme' } }) });
  assert.deepEqual(await call('GET /teams'), { teams, workspaceUrl: 'https://linear.app/acme' });
});

test('/states returns the workflow states of the team (by key, case-insensitive)', async () => {
  const { call, calls } = setup();
  const out = (await call('GET /states', 'team=age')) as { states: unknown[] };
  assert.equal(out.states.length, 5);
  assert.deepEqual(out.states[0], statuses[0]);
  assert.equal(calls.find((c) => c.name === 'list_issue_statuses')?.args.team, 'AGE');
});

test('/issues without a team stays the flat list of my open issues', async () => {
  const { call, calls } = setup({
    answer: (n, a) => (n === 'list_issues' ? { issues: [{ ...issue(1), state: { name: 'Todo' } }, { ...issue(9), state: { name: 'Done' } }] } : answer(n, a)),
  });
  const out = (await call('GET /issues')) as { issues: { key: string }[] };
  assert.deepEqual(out.issues.map((i) => i.key), ['AGE-1']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.args.assignee, 'me');
  assert.equal(calls[0]!.args.team, undefined);
});

test('/states orders states by type, then by the position set in Linear', async () => {
  const list = [
    { id: 's-rev', name: 'In Review', type: 'started' }, { id: 's-done', name: 'Done', type: 'completed' },
    { id: 's-prog', name: 'In Progress', type: 'started' }, { id: 's-todo', name: 'Todo', type: 'unstarted' },
  ];
  const { call, gqlCalls } = setup({
    answer: (n, a) => (n === 'list_issue_statuses' ? list : answer(n, a)),
    graphql: () => ({ team: { states: { nodes: [{ id: 's-rev', position: 1002 }, { id: 's-done', position: 3 }, { id: 's-prog', position: 2 }, { id: 's-todo', position: 1 }] } } }),
  });
  const out = (await call('GET /states', 'team=AGE')) as { states: { name: string }[] };
  assert.deepEqual(out.states.map((s) => s.name), ['Todo', 'In Progress', 'In Review', 'Done']);
  assert.deepEqual(gqlCalls[0]!.variables, { team: 't1' });
});

test('/states still answers, ordered by type, when the positions cannot be read', async () => {
  const list = [{ id: 's-done', name: 'Done', type: 'completed' }, { id: 's-todo', name: 'Todo', type: 'unstarted' }];
  const { call } = setup({ answer: (n, a) => (n === 'list_issue_statuses' ? list : answer(n, a)), graphql: () => { throw new Error('Linear rate limit reached'); } });
  const out = (await call('GET /states', 'team=AGE')) as { states: { name: string }[] };
  assert.deepEqual(out.states.map((s) => s.name), ['Todo', 'Done']);
});

test('/issues with a team adds Linear\'s sort values, following pagination', async () => {
  const node = (n: number) => ({ identifier: `AGE-${n}`, priority: 2, sortOrder: n * 10, prioritySortOrder: -n });
  const { call, gqlCalls } = setup({
    graphql: (_k, _q, v) => (v.after ? { issues: { nodes: [node(2), node(3)], pageInfo: { hasNextPage: false } } } : { issues: { nodes: [node(1)], pageInfo: { hasNextPage: true, endCursor: 'p2' } } }),
  });
  const out = (await call('GET /issues', 'team=AGE&states=s-todo,s-prog')) as { issues: { key: string; priorityValue: number; sortOrder: number; prioritySortOrder: number }[] };
  assert.deepEqual(out.issues.map((i) => [i.key, i.priorityValue, i.sortOrder, i.prioritySortOrder]), [['AGE-1', 2, 10, -1], ['AGE-2', 2, 20, -2], ['AGE-3', 2, 30, -3]]);
  assert.deepEqual(gqlCalls.map((c) => c.variables), [{ team: 't1', states: ['s-todo', 's-prog'], after: null }, { team: 't1', states: ['s-todo', 's-prog'], after: 'p2' }]);
});

test('/issues still lists the board when the sort values cannot be read', async () => {
  const { call } = setup({ graphql: () => { throw new Error('Linear rate limit reached'); } });
  const out = (await call('GET /issues', 'team=AGE&states=s-todo')) as { issues: Record<string, unknown>[] };
  assert.deepEqual(out.issues.map((i) => i.key), ['AGE-1', 'AGE-2']);
  assert.ok(out.issues.every((i) => !('sortOrder' in i)));
});

test('/issues with a team lists only my issues per chosen state, paginated, tagged and de-duplicated', async () => {
  const { call, calls } = setup();
  const out = (await call('GET /issues', 'team=AGE&states=s-todo,s-prog')) as { issues: { key: string; status: string; statusType: string; stateId: string; labels: string[]; priority: string }[] };
  assert.deepEqual(out.issues.map((i) => [i.key, i.status, i.statusType]), [['AGE-1', 'Todo', 'unstarted'], ['AGE-2', 'Todo', 'unstarted'], ['AGE-3', 'In Progress', 'started']]);
  assert.deepEqual(out.issues[0]!.labels, ['bug', 'ui']);
  assert.equal(out.issues[0]!.priority, 'High');
  const lists = calls.filter((c) => c.name === 'list_issues');
  assert.equal(lists.length, 3); // Todo page 1, Todo page 2, In Progress
  assert.ok(lists.every((c) => c.args.assignee === 'me' && c.args.team === 'AGE'));
  assert.equal(lists[1]!.args.cursor, 'c1');
});

test('omitted states mean open work; an empty list means nothing', async () => {
  const { call, calls } = setup();
  await call('GET /issues', 'team=AGE');
  assert.deepEqual(calls.filter((c) => c.name === 'list_issues').map((c) => c.args.state).sort(), ['s-prog', 's-todo', 's-todo', 's-triage']);
  calls.length = 0;
  assert.deepEqual(await call('GET /issues', 'team=AGE&states='), { issues: [] });
  assert.equal(calls.filter((c) => c.name === 'list_issues').length, 0);
});

test('rejects an unknown team and a state id from another team', async () => {
  const { call } = setup();
  await assert.rejects(() => call('GET /issues', 'team=NOPE'), /No team NOPE/);
  await assert.rejects(() => call('GET /issues', 'team=AGE&states=s-todo,other-team-state'), /Unknown workflow state.*other-team-state/);
  await assert.rejects(() => call('GET /states'), /Choose a team/);
});

test('refuses to list when the MCP tool cannot filter by assignee, team or state', async () => {
  const { call, calls } = setup({ tools: { list_teams: [], list_issue_statuses: ['team'], list_issues: ['team', 'state', 'limit'] } });
  await assert.rejects(() => call('GET /issues', 'team=AGE&states=s-todo'), /no assignee argument/);
  assert.equal(calls.filter((c) => c.name === 'list_issues').length, 0);
});

test('refuses statuses when the tool has no team argument', async () => {
  const { call } = setup({ tools: { list_teams: [], list_issue_statuses: [], list_issues: ['assignee', 'team', 'state'] } });
  await assert.rejects(() => call('GET /states', 'team=AGE'), /no team argument/);
});

test('/prs batches one GraphQL query for the board and keeps only PR / MR attachments', async () => {
  const { call, gqlCalls, calls } = setup({
    graphql: () => ({ issues: { pageInfo: { hasNextPage: false }, nodes: [
      { identifier: 'AGE-1', attachments: { nodes: [
        { url: 'https://github.com/o/r/pull/7', title: 'Fix', sourceType: 'github', metadata: { status: 'merged' } },
        { url: 'https://github.com/o/r/pull/7', title: 'dup', metadata: {} },
        { url: 'https://example.com/doc', title: 'Doc' },
        { url: 'javascript:alert(1)//pull/1', title: 'bad' },
      ] } },
      { identifier: 'AGE-2', attachments: { nodes: [{ url: 'https://gitlab.example.com/g/p/-/merge_requests/3', metadata: { draft: true } }, { url: 'https://github.com/o/r/pull/8', metadata: { state: 'weird' } }] } },
      { identifier: 'AGE-3', attachments: { nodes: [] } },
    ] } }),
  });
  const out = (await call('GET /prs', 'team=AGE&states=s-todo,s-prog')) as { prs: Record<string, unknown[]> };
  assert.deepEqual(out.prs, {
    'AGE-1': [{ url: 'https://github.com/o/r/pull/7', state: 'merged', title: 'Fix' }],
    'AGE-2': [{ url: 'https://gitlab.example.com/g/p/-/merge_requests/3', state: 'draft' }, { url: 'https://github.com/o/r/pull/8' }],
  });
  assert.equal(gqlCalls.length, 1);
  assert.deepEqual(gqlCalls[0]!.variables, { team: 't1', states: ['s-todo', 's-prog'], after: null });
  assert.equal(gqlCalls[0]!.key, KEY);
  assert.equal(calls.filter((c) => c.name === 'get_issue').length, 0); // no per-card request
});

test('/prs follows GraphQL pagination and skips the query when no state is chosen', async () => {
  let n = 0;
  const { call, gqlCalls } = setup({
    graphql: (_k, _q, v) => (++n === 1
      ? { issues: { pageInfo: { hasNextPage: true, endCursor: 'x' }, nodes: [] } }
      : { issues: { pageInfo: { hasNextPage: false }, nodes: [{ identifier: 'AGE-5', attachments: { nodes: [{ url: 'https://github.com/o/r/pull/1' }] } }] }, after: v.after }),
  });
  assert.deepEqual(await call('GET /prs', 'team=AGE&states=s-todo'), { prs: { 'AGE-5': [{ url: 'https://github.com/o/r/pull/1' }] } });
  assert.equal(gqlCalls[1]!.variables.after, 'x');
  gqlCalls.length = 0;
  assert.deepEqual(await call('GET /prs', 'team=AGE&states='), { prs: {} });
  assert.equal(gqlCalls.length, 0);
});

test('without an API key every board route asks for one, and the key is never in a response', async () => {
  const { call } = setup({}, {});
  for (const r of ['GET /teams', 'GET /states', 'GET /issues', 'GET /prs']) await assert.rejects(() => call(r, 'team=AGE'), /Set your Linear API key/);
  const ok = setup({ graphql: () => ({ issues: { pageInfo: { hasNextPage: false }, nodes: [] } }) });
  for (const r of ['GET /teams', 'GET /states', 'GET /issues', 'GET /prs']) assert.ok(!JSON.stringify(await ok.call(r, 'team=AGE')).includes(KEY));
});

test('auth and network errors from Linear reach the client as clear messages', async () => {
  const bad = setup({ graphql: () => { throw new Error('Linear rejected the API key'); } });
  await assert.rejects(() => bad.call('GET /prs', 'team=AGE&states=s-todo'), /rejected the API key/);
  const down = createLinearPlugin({
    withSession: async () => { throw new Error("Could not reach Linear's MCP server: offline"); },
    graphql: async () => { throw new Error('unused'); },
  });
  await assert.rejects(() => setupPlugin(down, { apiKey: KEY }).call('GET /issues', 'team=AGE'), /Could not reach/);
});

test('an empty ?team= is an error, not the flat all-teams list', async () => {
  const { call, calls } = setup();
  await assert.rejects(() => call('GET /issues', 'team='), /Choose a team/);
  assert.equal(calls.filter((c) => c.name === 'list_issues').length, 0);
});

test('a row that says it is in another state is an error, not a silently dropped card', async () => {
  const withRow = (row: Record<string, unknown>) => setup({ answer: (n, a) => (n === 'list_issues' ? { issues: [row] } : answer(n, a)) }).call('GET /issues', 'team=AGE&states=s-todo');
  await assert.rejects(() => withRow({ ...issue(2), state: { id: 's-prog', name: 'In Progress', type: 'started' } }), /AGE-2 outside the state Todo/);
  await assert.rejects(() => withRow({ ...issue(3), status: 'Backlog' }), /AGE-3 outside the state Todo/);
  await assert.rejects(() => withRow({ ...issue(4), statusType: 'started' }), /AGE-4 outside the state Todo/);
  await assert.rejects(() => withRow(issue(5)), /did not say which state AGE-5/);
  assert.equal(((await withRow({ ...issue(6), status: 'todo' })) as { issues: unknown[] }).issues.length, 1);
});

test('an unreadable answer is an error, not an empty board', async () => {
  const garble = (only: string | null) => {
    const fake = fakeRepo({ answer });
    return createLinearPlugin({
      ...fake.repo,
      withSession: (k, fn) => fake.repo.withSession(k, (s) => fn({ ...s, call: async (name, args) => (only === null || name === only ? 'Sorry, something went wrong' : s.call(name, args)) })),
    });
  };
  await assert.rejects(() => setupPlugin(garble('list_issues'), { apiKey: KEY }).call('GET /issues', 'team=AGE&states=s-todo'), /could not be read/);
  await assert.rejects(() => setupPlugin(garble(null), { apiKey: KEY }).call('GET /teams'), /could not be read/);
});

test('hitting the page cap is an error instead of a silently short board', async () => {
  let n = 0;
  const { call, calls } = setup({
    answer: (name, a) => (name === 'list_issues' ? { issues: [{ ...issue(++n), status: 'Todo' }], hasNextPage: true, cursor: 'more' } : answer(name, a)),
  });
  await assert.rejects(() => call('GET /issues', 'team=AGE&states=s-todo'), /Too many issues/);
  assert.equal(calls.filter((c) => c.name === 'list_issues').length, 10);
});

test('PR links need a path boundary; self-hosted GitHub works through sourceType', async () => {
  const { call } = setup({
    graphql: () => ({ issues: { pageInfo: { hasNextPage: false }, nodes: [{ identifier: 'AGE-1', attachments: { nodes: [
      { url: 'https://github.com/o/r/pull/7abc' },
      { url: 'https://git.corp.example/o/r/pull/7', sourceType: 'github' },
      { url: 'https://git.corp.example/o/r/pull/8' },
    ] } }] } }),
  });
  assert.deepEqual(await call('GET /prs', 'team=AGE&states=s-todo'), { prs: { 'AGE-1': [{ url: 'https://git.corp.example/o/r/pull/7' }] } });
});

const gqlNode = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `u${n}`, identifier: `AGE-${n}`, title: `Triage ${n}`, url: `https://linear.app/x/issue/AGE-${n}`, priority: 2, priorityLabel: 'High',
  createdAt: '2026-11-20T10:00:00Z', startedTriageAt: '2026-11-21T10:00:00Z', slaBreachesAt: '2026-11-23T10:00:00Z',
  state: { id: 's-triage', name: 'Triage', type: 'triage' }, team: { key: 'AGE' }, creator: { name: 'Ana' },
  labels: { nodes: [{ name: 'bug' }] }, attachments: { nodes: [{ sourceType: 'slack', subtitle: '#support' }] }, ...extra,
});

test('/triage lists everyone\'s triage issues with source, reporter and SLA fields, paginated', async () => {
  const { call, gqlCalls, calls } = setup({
    graphql: (_k, _q, v) => (v.after ? { issues: { nodes: [gqlNode(2, { attachments: { nodes: [] } })], pageInfo: { hasNextPage: false } } } : { issues: { nodes: [gqlNode(1)], pageInfo: { hasNextPage: true, endCursor: 'g1' } } }),
  });
  const out = (await call('GET /triage', 'team=AGE')) as { triageEnabled: boolean; issues: Record<string, unknown>[] };
  assert.equal(out.triageEnabled, true);
  assert.deepEqual(out.issues.map((i) => [i.key, i.source, i.reporter, i.priority]), [['AGE-1', 'slack', 'Ana', 'High'], ['AGE-2', 'linear', 'Ana', 'High']]);
  assert.equal(out.issues[0]!.sourceDetail, '#support');
  assert.equal(out.issues[0]!.startedTriageAt, '2026-11-21T10:00:00Z');
  assert.equal(out.issues[0]!.slaBreachesAt, '2026-11-23T10:00:00Z');
  assert.equal(gqlCalls.length, 2);
  assert.ok(gqlCalls.every((c) => c.key === KEY && c.variables.team === 't1'));
  assert.equal(calls.filter((c) => c.name === 'list_issues').length, 0);
});

test('/triage reports triageEnabled false when the team has no triage state, without querying issues', async () => {
  const { call, gqlCalls } = setup({
    answer: (n, a) => (n === 'list_issue_statuses' ? { statuses: statuses.filter((s) => s.type !== 'triage') } : answer(n, a)),
    graphql: () => ({ organization: { urlKey: 'acme' } }),
  });
  assert.deepEqual(await call('GET /triage', 'team=age'), { triageEnabled: false, issues: [], settingsUrl: 'https://linear.app/acme/settings/teams/AGE/triage' });
  assert.equal(gqlCalls.length, 1); // the workspace only
});

test('/triage still reports triage off, without a settings link, when the workspace cannot be read', async () => {
  const { call } = setup({
    answer: (n, a) => (n === 'list_issue_statuses' ? { statuses: statuses.filter((s) => s.type !== 'triage') } : answer(n, a)),
    graphql: () => { throw new Error('Linear rate limit reached'); },
  });
  assert.deepEqual(await call('GET /triage', 'team=AGE'), { triageEnabled: false, issues: [] });
});

test('/triage needs a team and an API key', async () => {
  await assert.rejects(setup().call('GET /triage'), /Choose a team/);
  await assert.rejects(setup({}, {}).call('GET /triage', 'team=AGE'), /API key/);
});

test('/config defaults the triage skill and shows the view', async () => {
  assert.deepEqual(await setup().call('GET /config'), { defaultTriageSkill: 'triage-investigation', showTriage: true });
  assert.deepEqual(await setup({}, { apiKey: KEY, defaultTriageSkill: 'product-loop', showTriage: 'false' }).call('GET /config'), { defaultTriageSkill: 'product-loop', showTriage: false });
});

test('plugin.json declares the MCP sign-in with the API key setting', async () => {
  const { readFileSync } = await import('node:fs');
  const m = JSON.parse(readFileSync(new URL('../plugin.json', import.meta.url), 'utf8')) as { auth: { kind: string; server: string; setting: string }[]; settings: { key: string; type: string }[] };
  assert.deepEqual(m.auth.map((a) => [a.kind, a.server, a.setting]), [['mcp', 'https://mcp.linear.app/mcp', 'apiKey']]);
  assert.equal(m.settings.find((s) => s.key === 'apiKey')?.type, 'secret');
});

test('checkAuth tests the API key against Linear and names the problem', async () => {
  const ok = createLinearPlugin(fakeRepo({ answer: () => [] }).repo);
  setupPlugin(ok, { apiKey: KEY });
  assert.equal((await ok.checkAuth?.({ kind: 'mcp' }))?.state, 'ok');
  setupPlugin(ok, {});
  assert.equal((await ok.checkAuth?.({ kind: 'mcp' }))?.reason, 'not-set');
  const bad = createLinearPlugin({ withSession: async () => { throw new Error('Linear rejected the API key'); }, graphql: async () => ({}) } as never);
  setupPlugin(bad, { apiKey: KEY });
  assert.equal((await bad.checkAuth?.({ kind: 'mcp' }))?.reason, 'rejected');
});
