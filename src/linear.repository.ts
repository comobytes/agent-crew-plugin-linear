import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export type McpToolInfo = { name: string; properties: string[] };

/** One short-lived session with Linear's MCP server. */
export type LinearSession = {
  tools: McpToolInfo[];
  /** Calls a tool and returns its text content (Linear sends JSON as text). */
  call(name: string, args: Record<string, unknown>): Promise<string>;
};

export type LinearRepository = {
  withSession<T>(apiKey: string, fn: (s: LinearSession) => Promise<T>): Promise<T>;
  /** One GraphQL query against api.linear.app. The key goes in the header, never into an error message. */
  graphql<T>(apiKey: string, query: string, variables: Record<string, unknown>): Promise<T>;
};

export const LINEAR_GRAPHQL_URL = 'https://api.linear.app/graphql';

export const LINEAR_MCP_URL = 'https://mcp.linear.app/mcp';

/** The slice of the MCP client the repository uses; tests pass a fake. */
export type McpClientLike = {
  connect(): Promise<void>;
  listTools(): Promise<{ tools: { name: string; inputSchema?: unknown }[] }>;
  callTool(p: { name: string; arguments: Record<string, unknown> }): Promise<{ content?: unknown; isError?: unknown }>;
  close(): Promise<void>;
};
export type McpOpen = (apiKey: string) => McpClientLike;

const openMcp: McpOpen = (apiKey) => {
  const client = new Client({ name: 'agent-crew-linear', version: '1.1.0' });
  const transport = new StreamableHTTPClientTransport(new URL(LINEAR_MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(45_000) },
  });
  return {
    connect: () => client.connect(transport),
    listTools: () => client.listTools(),
    callTool: (p) => client.callTool(p) as Promise<{ content?: unknown; isError?: unknown }>,
    close: () => client.close(),
  };
};

/** Error text that can never carry the API key. */
export const redactKey = (text: string, apiKey: string): string => (apiKey ? text.split(apiKey).join('***') : text);

/** Linear's hosted MCP server and GraphQL API. A personal API key is accepted as a Bearer token on MCP. No decisions here. */
export const createLinearRepository = (open: McpOpen = openMcp): LinearRepository => ({
  async withSession(apiKey, fn) {
    const safe = (e: unknown) => redactKey(String((e as Error)?.message ?? e), apiKey);
    const client = open(apiKey);
    try {
      await client.connect();
    } catch (e) {
      throw new Error(/401|403|unauthor/i.test(safe(e)) ? 'Linear rejected the API key' : `Could not reach Linear's MCP server: ${safe(e)}`);
    }
    try {
      let tools: McpToolInfo[];
      try {
        const listed = await client.listTools();
        tools = listed.tools.map((t) => ({ name: t.name, properties: Object.keys((t.inputSchema as { properties?: object } | undefined)?.properties ?? {}) }));
      } catch (e) {
        throw new Error(`Could not list Linear's tools: ${safe(e)}`);
      }
      return await fn({
        tools,
        async call(name, args) {
          let res: Awaited<ReturnType<McpClientLike['callTool']>>;
          try {
            res = await client.callTool({ name, arguments: args });
          } catch (e) {
            throw new Error(`Linear tool ${name} failed: ${safe(e)}`);
          }
          const text = (Array.isArray(res.content) ? res.content : [])
            .map((c) => (c && typeof c === 'object' && (c as { type?: string }).type === 'text' ? String((c as { text?: string }).text ?? '') : ''))
            .join('\n').trim();
          if (res.isError) throw new Error(redactKey(text, apiKey) || `Linear tool ${name} failed`);
          return redactKey(text, apiKey);
        },
      });
    } finally {
      await client.close().catch(() => undefined);
    }
  },

  async graphql<T>(apiKey: string, query: string, variables: Record<string, unknown>): Promise<T> {
    let res: Response;
    try {
      // A personal API key is sent as is; `Bearer` is for OAuth tokens only.
      res = await fetch(LINEAR_GRAPHQL_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: apiKey },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(45_000),
      });
    } catch (e) {
      throw new Error(`Could not reach Linear: ${String((e as Error).message).split(apiKey).join('***')}`);
    }
    if (res.status === 401 || res.status === 403) throw new Error('Linear rejected the API key');
    if (res.status === 429) throw new Error('Linear rate limit reached, try again in a few minutes');
    const body = (await res.json().catch(() => ({}))) as { data?: T; errors?: { message?: string; extensions?: { code?: string } }[] };
    const first = body.errors?.[0];
    if (first) {
      if (/AUTHENTICATION|FORBIDDEN/i.test(first.extensions?.code ?? '') || /authentication/i.test(first.message ?? '')) throw new Error('Linear rejected the API key');
      if (first.extensions?.code === 'RATELIMITED') throw new Error('Linear rate limit reached, try again in a few minutes');
      throw new Error(`Linear error: ${String(first.message ?? 'unknown').split(apiKey).join('***')}`);
    }
    if (!res.ok || !body.data) throw new Error(`Linear answered HTTP ${res.status}`);
    return body.data;
  },
});

export const linearRepository: LinearRepository = createLinearRepository();
