import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createLinearRepository, linearRepository, type McpClientLike } from './linear.repository.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const reply = (status: number, body: unknown) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as typeof fetch; };

test('graphql sends the raw key in Authorization, without Bearer', async () => {
  let seen: RequestInit | undefined;
  globalThis.fetch = (async (_u: unknown, init?: RequestInit) => { seen = init; return new Response(JSON.stringify({ data: { ok: 1 } })); }) as typeof fetch;
  assert.deepEqual(await linearRepository.graphql('KEY', 'query{a}', { x: 1 }), { ok: 1 });
  assert.equal((seen!.headers as Record<string, string>).Authorization, 'KEY');
});

test('graphql maps 401, auth errors and rate limits to readable messages', async () => {
  reply(401, {});
  await assert.rejects(() => linearRepository.graphql('K', 'q', {}), /rejected the API key/);
  reply(200, { errors: [{ message: 'x', extensions: { code: 'AUTHENTICATION_ERROR' } }] });
  await assert.rejects(() => linearRepository.graphql('K', 'q', {}), /rejected the API key/);
  reply(429, {});
  await assert.rejects(() => linearRepository.graphql('K', 'q', {}), /rate limit/);
  reply(200, { errors: [{ message: 'boom', extensions: { code: 'RATELIMITED' } }] });
  await assert.rejects(() => linearRepository.graphql('K', 'q', {}), /rate limit/);
});

test('graphql errors never contain the key', async () => {
  reply(200, { errors: [{ message: 'bad token SECRET123' }] });
  await assert.rejects(() => linearRepository.graphql('SECRET123', 'q', {}), (e: Error) => !e.message.includes('SECRET123') && /Linear error/.test(e.message));
  globalThis.fetch = (async () => { throw new Error('connect failed for SECRET123'); }) as typeof fetch;
  await assert.rejects(() => linearRepository.graphql('SECRET123', 'q', {}), (e: Error) => !e.message.includes('SECRET123') && /Could not reach/.test(e.message));
});

const SECRET = 'lin_api_SECRET123';
const fakeClient = (over: Partial<McpClientLike>): McpClientLike => ({
  connect: async () => undefined, listTools: async () => ({ tools: [{ name: 't', inputSchema: { properties: { a: {} } } }] }),
  callTool: async () => ({ content: [{ type: 'text', text: 'ok' }] }), close: async () => undefined, ...over,
});
const noKey = (e: unknown) => !String((e as Error).message).includes(SECRET);

test('MCP errors never carry the key: connect, listTools, callTool throws and isError text', async () => {
  const withClient = (over: Partial<McpClientLike>) => createLinearRepository(() => fakeClient(over));
  await assert.rejects(() => withClient({ connect: async () => { throw new Error(`connect failed ${SECRET}`); } }).withSession(SECRET, async () => 1), (e) => noKey(e) && /Could not reach/.test((e as Error).message));
  await assert.rejects(() => withClient({ listTools: async () => { throw new Error(`boom ${SECRET}`); } }).withSession(SECRET, async () => 1), (e) => noKey(e) && /Could not list/.test((e as Error).message));
  await assert.rejects(() => withClient({ callTool: async () => { throw new Error(`bad ${SECRET}`); } }).withSession(SECRET, (s) => s.call('t', {})), (e) => noKey(e) && /failed/.test((e as Error).message));
  await assert.rejects(() => withClient({ callTool: async () => ({ isError: true, content: [{ type: 'text', text: `denied ${SECRET}` }] }) }).withSession(SECRET, (s) => s.call('t', {})), (e) => noKey(e) && /denied \*\*\*/.test((e as Error).message));
  assert.equal(await withClient({}).withSession(SECRET, (s) => s.call('t', {})), 'ok');
  assert.deepEqual(await withClient({}).withSession(SECRET, async (s) => s.tools), [{ name: 't', properties: ['a'] }]);
});

test('an auth failure on connect is reported as a rejected key', async () => {
  const repo = createLinearRepository(() => fakeClient({ connect: async () => { throw new Error('HTTP 401 Unauthorized'); } }));
  await assert.rejects(() => repo.withSession(SECRET, async () => 1), /rejected the API key/);
});
