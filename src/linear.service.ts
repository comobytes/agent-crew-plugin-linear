import {
  fromRawAttachmentToInternalPr, fromRawIssueToInternalIssue, fromRawIssueToInternalTriageIssue, fromRawListToInternalIssues, fromRawListToInternalStates, fromRawListToInternalTeams,
  fromTextToInternalJson, toArrayFromInternalJson, toDefaultStateIds, toKeyFromInternalInput, toOrderedStates, toPageFromInternalJson, toPositionsFromRawStates,
  toPriorityFromInternalInput, toSortValuesFromRawIssue, type SortValues,
} from './linear.mappers.js';
import type { PrAttachment } from './prSync.js';
import type { LinearRepository, LinearSession } from './linear.repository.js';
import type { LinearCreateInput, LinearIssue, LinearPr, LinearState, LinearStatus, LinearTeam, TriageList } from './linear.types.js';

const NO_KEY = 'Set your Linear API key in Settings → Plugins → Linear.';

/** Linear's MCP tool names have changed over time, so each action tries the known names in order. */
const TOOLS = {
  listIssues: ['list_issues'],
  getIssue: ['get_issue'],
  createIssue: ['create_issue', 'save_issue'],
  listTeams: ['list_teams'],
  listStatuses: ['list_issue_statuses'],
} as const;

/** Small pages: Linear caps one query at 10,000 complexity points and nested connections multiply it. */
const PRS_QUERY = `query Prs($team: ID!, $states: [ID!]!, $after: String) {
  issues(first: 50, after: $after, filter: { assignee: { isMe: { eq: true } }, team: { id: { eq: $team } }, state: { id: { in: $states } } }) {
    nodes { identifier attachments(first: 10) { nodes { url title sourceType metadata } } }
    pageInfo { hasNextPage endCursor }
  }
}`;

/** The MCP issue list can only order by date, so Linear's board order comes from here. */
const ORDER_QUERY = `query Order($team: ID!, $states: [ID!]!, $after: String) {
  issues(first: 100, after: $after, filter: { assignee: { isMe: { eq: true } }, team: { id: { eq: $team } }, state: { id: { in: $states } } }) {
    nodes { identifier priority sortOrder prioritySortOrder }
    pageInfo { hasNextPage endCursor }
  }
}`;

/** The MCP status list has neither a meaningful order nor positions. */
const STATE_POSITIONS_QUERY = `query StatePositions($team: String!) {
  team(id: $team) { states(first: 100) { nodes { id position } } }
}`;

const TRIAGE_QUERY = `query Triage($team: ID!, $after: String) {
  issues(first: 50, after: $after, filter: { team: { id: { eq: $team } }, state: { type: { eq: "triage" } } }) {
    nodes {
      id identifier title url description priority priorityLabel createdAt startedTriageAt
      slaStartedAt slaMediumRiskAt slaHighRiskAt slaBreachesAt
      state { id name type } team { key } creator { name } labels(first: 10) { nodes { name } }
      attachments(first: 5) { nodes { sourceType subtitle } }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

/** Not `attachmentCreate`: this one lets Linear's GitHub / GitLab integration recognise the PR. */
const LINK_PR_MUTATION = `mutation LinkPr($issueId: String!, $url: String!, $title: String) {
  attachmentLinkURL(issueId: $issueId, url: $url, title: $title) { success }
}`;

const WORKSPACE_QUERY = `query Workspace { organization { urlKey } }`;

/** Reads and creates Linear tickets through Linear's MCP server. `getSettings` is read on every call. */
export function createLinearService(repo: LinearRepository, getSettings: () => Record<string, string | number | boolean | undefined>) {
  const apiKey = (): string => {
    const key = String(getSettings().apiKey ?? '').trim();
    if (!key) throw new Error(NO_KEY);
    return key;
  };
  const session = <T>(fn: (s: LinearSession) => Promise<T>): Promise<T> => repo.withSession(apiKey(), fn);
  const pick = (s: LinearSession, names: readonly string[]) => {
    const tool = s.tools.find((t) => names.includes(t.name));
    if (!tool) throw new Error(`Linear's MCP server has no ${names.join(' / ')} tool (it offers: ${s.tools.map((t) => t.name).join(', ') || 'nothing'})`);
    return tool;
  };
  /** Keeps only the arguments the tool declares, so a renamed optional argument does not fail the call. */
  const run = async (s: LinearSession, names: readonly string[], args: Record<string, unknown>) => {
    const tool = pick(s, names);
    const allowed = Object.fromEntries(Object.entries(args).filter(([k]) => tool.properties.includes(k)));
    return s.call(tool.name, allowed);
  };
  /** Parses a tool answer; text that is not JSON is an error, not an empty list. */
  const jsonOf = (text: string, what: string): unknown => {
    const data = fromTextToInternalJson(text);
    if (data === undefined) throw new Error(`Linear's ${what} answer could not be read`);
    return data;
  };
  const teamsIn = async (s: LinearSession): Promise<LinearTeam[]> =>
    fromRawListToInternalTeams(toArrayFromInternalJson(jsonOf(await run(s, TOOLS.listTeams, { limit: 100 }), 'team list')));

  /** Like `run`, but fails when the tool lacks an argument that narrows the result: dropping it would widen the answer. */
  const runScoped = (s: LinearSession, names: readonly string[], required: string[], args: Record<string, unknown>) => {
    const tool = pick(s, names);
    const missing = required.filter((k) => !tool.properties.includes(k));
    if (missing.length) throw new Error(`Linear's MCP tool ${tool.name} has no ${missing.join(' / ')} argument, so the board cannot be filtered safely`);
    return run(s, names, args);
  };
  const listIn = async (s: LinearSession, names: readonly string[], required: string[], args: Record<string, unknown>) =>
    toArrayFromInternalJson(jsonOf(await runScoped(s, names, required, args), names[0]!));

  /** The team (by key, name or id), its states, and the chosen state ids (default: open work; empty list: none). */
  const scope = async (s: LinearSession, teamInput: unknown, statesParam: string | null | undefined) => {
    const wanted = String(teamInput ?? '').trim();
    if (!wanted) throw new Error('Choose a team');
    const all = await teamsIn(s);
    const team = all.find((t) => t.id === wanted || t.key.toUpperCase() === wanted.toUpperCase() || t.name.toUpperCase() === wanted.toUpperCase());
    if (!team) throw new Error(`No team ${wanted}. Teams: ${all.map((t) => t.key).join(', ')}`);
    const states: LinearState[] = fromRawListToInternalStates(await listIn(s, TOOLS.listStatuses, ['team'], { team: team.key, limit: 100 }));
    if (statesParam === null || statesParam === undefined) return { team, states, selected: states.filter((st) => toDefaultStateIds(states).includes(st.id)) };
    const ids = [...new Set(statesParam.split(',').map((x) => x.trim()).filter(Boolean))];
    const unknown = ids.filter((id) => !states.some((st) => st.id === id));
    if (unknown.length) throw new Error(`Unknown workflow state for ${team.key}: ${unknown.join(', ')}`);
    return { team, states, selected: states.filter((st) => ids.includes(st.id)) };
  };

  const MAX_PAGES = 10;

  /** Every node of a paginated GraphQL query over `issues`; throws `tooMany` past the page limit. */
  const allIssueNodes = async <N>(key: string, query: string, variables: Record<string, unknown>, tooMany: string): Promise<N[]> => {
    type Page = { issues: { nodes: N[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } } };
    const nodes: N[] = [];
    let after: string | null = null;
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) throw new Error(tooMany);
      const data: Page = await repo.graphql<Page>(key, query, { ...variables, after });
      nodes.push(...data.issues.nodes);
      if (!data.issues.pageInfo.hasNextPage || !data.issues.pageInfo.endCursor) return nodes;
      after = data.issues.pageInfo.endCursor;
    }
  };

  /** Adds Linear's sort values to board issues. If they cannot be read, the issues come back unchanged. */
  const withSortValues = async (key: string, teamId: string, stateIds: string[], issues: LinearIssue[]): Promise<LinearIssue[]> => {
    if (!issues.length) return issues;
    try {
      const nodes = await allIssueNodes<{ identifier?: string }>(key, ORDER_QUERY, { team: teamId, states: stateIds }, 'Too many issues to sort');
      const values = new Map<string | undefined, SortValues | undefined>(nodes.map((n) => [n.identifier, toSortValuesFromRawIssue(n)]));
      return issues.map((i) => ({ ...i, ...values.get(i.key) }));
    } catch {
      return issues;
    }
  };

  /** `https://linear.app/<workspace>`. Only used for links, so a workspace that cannot be read gives none. */
  const toWorkspaceUrl = (key: string): Promise<string | undefined> => repo.graphql<{ organization: { urlKey?: string } }>(key, WORKSPACE_QUERY, {})
    .then((d) => (d.organization.urlKey ? `https://linear.app/${encodeURIComponent(d.organization.urlKey)}` : undefined))
    .catch(() => undefined);

  return {
    async status(): Promise<LinearStatus> {
      if (!String(getSettings().apiKey ?? '').trim()) return { configured: false, error: NO_KEY };
      try {
        await session(async (s) => { pick(s, TOOLS.listIssues); });
        return { configured: true };
      } catch (e) { return { configured: false, error: (e as Error).message }; }
    },

    teams: () => session(teamsIn),

    workspaceUrl: async (): Promise<string | undefined> => toWorkspaceUrl(apiKey()),

    mine: () => session(async (s) =>
      fromRawListToInternalIssues(toArrayFromInternalJson(fromTextToInternalJson(await run(s, TOOLS.listIssues, { assignee: 'me', includeArchived: false, limit: 30, orderBy: 'updatedAt' })))),
    ).then((all) => all.filter((i) => !/^(done|completed|canceled|cancelled|duplicate)$/i.test(i.status))),

    /** The team's states in the order Linear shows them. If positions cannot be read, they are ordered by type only. */
    states: async (team: unknown): Promise<LinearState[]> => {
      const key = apiKey();
      const { team: t, states } = await session((s) => scope(s, team, undefined));
      try {
        const data = await repo.graphql<{ team?: { states?: { nodes?: unknown[] } } }>(key, STATE_POSITIONS_QUERY, { team: t.id });
        return toOrderedStates(states, toPositionsFromRawStates(data.team?.states?.nodes));
      } catch {
        return toOrderedStates(states);
      }
    },

    /** My issues in a team, one MCP query per selected state, each tagged with its state and Linear's sort values. */
    board: async (team: unknown, statesParam: string | null | undefined): Promise<LinearIssue[]> => {
      const key = apiKey();
      const { teamId, stateIds, issues } = await session(async (s) => {
        const { team: t, selected } = await scope(s, team, statesParam);
        const seen = new Map<string, LinearIssue>();
        for (const st of selected) {
          let cursor: string | undefined;
          for (let page = 0; ; page++) {
            if (page === MAX_PAGES) throw new Error(`Too many issues in ${st.name} to load`);
            const data = jsonOf(await runScoped(s, TOOLS.listIssues, ['assignee', 'team', 'state'], {
              assignee: 'me', team: t.key, state: st.id, includeArchived: false, limit: 50, orderBy: 'updatedAt', ...(cursor ? { cursor } : {}),
            }), 'issue list');
            for (const i of fromRawListToInternalIssues(toArrayFromInternalJson(data))) {
              // The tool should filter by state; if a row says otherwise (or says nothing) the board would lie, so fail.
              if (!i.stateId && !i.statusType && !i.status) throw new Error(`Linear did not say which state ${i.key} is in`);
              const other = (i.stateId && i.stateId !== st.id) || (i.statusType && i.statusType !== st.type) || (i.status && i.status.toLowerCase() !== st.name.toLowerCase());
              if (other) throw new Error(`Linear returned ${i.key} outside the state ${st.name}`);
              if (seen.has(i.key)) continue;
              seen.set(i.key, { ...i, status: st.name, statusType: st.type, stateId: st.id, team: i.team || t.key });
            }
            const next = toPageFromInternalJson(data);
            if (!next.hasNextPage || !pick(s, TOOLS.listIssues).properties.includes('cursor')) break;
            cursor = next.cursor;
          }
        }
        return { teamId: t.id, stateIds: selected.map((st) => st.id), issues: [...seen.values()] };
      });
      return withSortValues(key, teamId, stateIds, issues);
    },

    /** PR / MR attachments of my issues in one batched GraphQL query (a few pages), keyed by issue key. */
    prs: async (team: unknown, statesParam: string | null | undefined): Promise<Record<string, LinearPr[]>> => {
      const key = apiKey();
      const { team: t, selected } = await session((s) => scope(s, team, statesParam));
      const out: Record<string, LinearPr[]> = {};
      if (!selected.length) return out;
      type Node = { identifier?: string; attachments?: { nodes?: unknown[] } };
      for (const n of await allIssueNodes<Node>(key, PRS_QUERY, { team: t.id, states: selected.map((st) => st.id) }, 'Too many issues to look up PR links')) {
        const prs = (n.attachments?.nodes ?? []).flatMap((a) => { const p = fromRawAttachmentToInternalPr(a); return p ? [p] : []; });
        const unique = prs.filter((p, i) => prs.findIndex((q) => q.url === p.url) === i);
        if (n.identifier && unique.length) out[n.identifier] = unique;
      }
      return out;
    },

    /** The team's Triage inbox, everyone's issues, via GraphQL (the MCP list tool cannot filter by state type). Empty and `triageEnabled: false` when the team has no triage state. */
    triage: async (team: unknown): Promise<TriageList> => {
      const key = apiKey();
      const { team: t, states } = await session((s) => scope(s, team, undefined));
      if (!states.some((st) => st.type === 'triage')) {
        // The link is a convenience: if the workspace cannot be read, still say triage is off.
        const workspaceUrl = await toWorkspaceUrl(key);
        return { triageEnabled: false, issues: [], ...(workspaceUrl ? { settingsUrl: `${workspaceUrl}/settings/teams/${encodeURIComponent(t.key)}/triage` } : {}) };
      }
      type Page = { issues: { nodes: unknown[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } } };
      const issues: TriageList['issues'] = [];
      let after: string | null = null;
      for (let page = 0; ; page++) {
        if (page === MAX_PAGES) throw new Error('Too many issues in triage to load');
        const data: Page = await repo.graphql<Page>(key, TRIAGE_QUERY, { team: t.id, after });
        for (const n of data.issues.nodes) { const i = fromRawIssueToInternalTriageIssue(n); if (i) issues.push({ ...i, team: i.team || t.key }); }
        if (!data.issues.pageInfo.hasNextPage || !data.issues.pageInfo.endCursor) break;
        after = data.issues.pageInfo.endCursor;
      }
      return { triageEnabled: true, issues };
    },

    /** Attaches a pull request to a ticket, by its key. */
    attachPr: async ({ key, url, title }: PrAttachment): Promise<void> => {
      const data = await repo.graphql<{ attachmentLinkURL?: { success?: boolean } }>(apiKey(), LINK_PR_MUTATION, { issueId: key, url, title });
      if (!data.attachmentLinkURL?.success) throw new Error('Linear did not confirm the attachment');
    },

    issue: (rawKey: unknown): Promise<LinearIssue> => {
      const key = toKeyFromInternalInput(rawKey);
      if (!key) throw new Error('Enter a ticket key like ENG-123 or paste its URL');
      return session(async (s) => {
        const issue = fromRawIssueToInternalIssue(fromTextToInternalJson(await run(s, TOOLS.getIssue, { id: key })));
        if (!issue) throw new Error(`Could not read ${key}`);
        return issue;
      });
    },

    create: (input: LinearCreateInput): Promise<LinearIssue> => {
      const title = String(input.title ?? '').trim();
      if (!title) throw new Error('A ticket needs a title');
      const priority = toPriorityFromInternalInput(input.priority);
      return session(async (s) => {
        const wanted = String(input.teamKey || getSettings().defaultTeam || '').trim().toUpperCase();
        const all = await teamsIn(s);
        const team = wanted ? all.find((t) => t.key.toUpperCase() === wanted || t.name.toUpperCase() === wanted) : all.length === 1 ? all[0] : undefined;
        if (!team) throw new Error(wanted ? `No team ${wanted}. Teams: ${all.map((t) => t.key).join(', ')}` : `Choose a team (${all.map((t) => t.key).join(', ')}) or set a default team in the plugin settings`);
        const description = input.description?.trim();
        const out = await run(s, TOOLS.createIssue, { team: team.name || team.key, teamId: team.id, title, ...(description ? { description } : {}), ...(priority !== undefined ? { priority } : {}) });
        const issue = fromRawIssueToInternalIssue(fromTextToInternalJson(out));
        if (issue) return issue;
        // Some versions answer with prose; the ticket exists, so report what we can.
        const key = toKeyFromInternalInput(out);
        if (!key) throw new Error('Linear did not confirm the ticket');
        return { id: key, key, title, status: '', priority: '', team: team.key };
      });
    },
  };
}
export type LinearService = ReturnType<typeof createLinearService>;
