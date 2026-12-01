import type { PluginAgentTool, PluginContext, PluginDefinition, PluginHandler } from '@comobytes/agent-crew-sdk';
import type { LinearRepository, LinearSession } from './linear.repository.js';

/** Runs a plugin's `setup` against a recording context and exposes its routes and agent tools. */
export function setupPlugin(def: PluginDefinition, settings: Record<string, string | number | boolean | undefined> = {}) {
  const routes: Record<string, PluginHandler> = {};
  const tools: Record<string, PluginAgentTool> = {};
  const router = {
    get: (p: string, h: PluginHandler) => { routes[`GET ${p}`] = h; return router; },
    post: (p: string, h: PluginHandler) => { routes[`POST ${p}`] = h; return router; },
    put: (p: string, h: PluginHandler) => { routes[`PUT ${p}`] = h; return router; },
    delete: (p: string, h: PluginHandler) => { routes[`DELETE ${p}`] = h; return router; },
  };
  const ctx = {
    id: 'test', router, settings: { get: () => settings }, emit: () => {},
    log: { info: () => {}, warn: () => {}, error: () => {} },
    runs: { list: () => [], onStatus: () => () => {} },
    agentTools: { add: (...ts: PluginAgentTool[]) => { for (const t of ts) tools[t.name] = t; } },
  } as unknown as PluginContext;
  def.setup(ctx);
  const call = async (route: string, query = ''): Promise<unknown> => routes[route]!({ params: {}, query: new URLSearchParams(query), body: {} } as never);
  return { routes, tools, call };
}

export type ToolCall = { name: string; args: Record<string, unknown> };

/** A fake Linear: MCP tools answer from `answer(name, args)`; GraphQL from `graphql`. Records every call. */
export function fakeRepo(opts: {
  tools?: Record<string, string[]>;
  answer: (name: string, args: Record<string, unknown>) => unknown;
  graphql?: (key: string, query: string, variables: Record<string, unknown>) => unknown;
}) {
  const tools = opts.tools ?? {
    list_teams: ['limit'],
    list_issue_statuses: ['team', 'limit'],
    list_issues: ['assignee', 'team', 'state', 'limit', 'cursor', 'orderBy', 'includeArchived'],
    get_issue: ['id'],
  };
  const calls: ToolCall[] = [];
  const gqlCalls: { key: string; variables: Record<string, unknown> }[] = [];
  const repo: LinearRepository = {
    async withSession<T>(_key: string, fn: (s: LinearSession) => Promise<T>) {
      return fn({
        tools: Object.entries(tools).map(([name, properties]) => ({ name, properties })),
        async call(name, args) { calls.push({ name, args }); return JSON.stringify(opts.answer(name, args)); },
      });
    },
    async graphql<T>(key: string, query: string, variables: Record<string, unknown>) {
      gqlCalls.push({ key, variables });
      if (!opts.graphql) throw new Error('no graphql stub');
      return opts.graphql(key, query, variables) as T;
    },
  };
  return { repo, calls, gqlCalls };
}
