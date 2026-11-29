import type { LinearIssue, LinearPr, LinearPrState, LinearState, LinearTeam, TriageIssue, TriageSource } from './linear.types.js';

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

const KEY = /\b([A-Za-z][A-Za-z0-9]*)-(\d+)\b/;
const PRIORITIES = ['No priority', 'Urgent', 'High', 'Medium', 'Low'];

/** `ENG-123` from a key, a Linear URL (`…/issue/ENG-123/slug`) or text around it; undefined when there is none. */
export const toKeyFromInternalInput = (raw: unknown): string | undefined => {
  const m = KEY.exec(String(raw ?? ''));
  return m ? `${m[1]!.toUpperCase()}-${m[2]}` : undefined;
};

/** A number (0-4), a name, or `{ value, name }` as MCP tools tend to send it. */
export const toPriorityLabel = (p: unknown): string => {
  if (typeof p === 'string') return p;
  const o = obj(p);
  if (str(o.name)) return str(o.name);
  const n = typeof p === 'number' ? p : typeof o.value === 'number' ? o.value : 0;
  return PRIORITIES[n] ?? PRIORITIES[0]!;
};

/** `{ name }` or a plain string. */
const nameOf = (v: unknown): string => (typeof v === 'string' ? v : str(obj(v).name) || str(obj(v).key));

/** Linear priorities are 0 (none) to 4 (low); anything else is rejected. */
export const toPriorityFromInternalInput = (raw: unknown): number | undefined => {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 4) throw new Error('Priority must be 0 (none), 1 (urgent), 2 (high), 3 (medium) or 4 (low)');
  return n;
};

export function fromRawIssueToInternalIssue(raw: unknown): LinearIssue | null {
  const r = obj(raw);
  const key = str(r.identifier) || str(r.id);
  const id = str(r.id) || key;
  if (!key) return null;
  const description = str(r.description).trim();
  const rawLabels = Array.isArray(r.labels) ? r.labels : Array.isArray(obj(r.labels).nodes) ? (obj(r.labels).nodes as unknown[]) : [];
  const labels = rawLabels.map(nameOf).filter(Boolean);
  return {
    id,
    key,
    title: str(r.title),
    status: nameOf(r.state) || str(r.status),
    priority: toPriorityLabel(r.priority),
    team: str(obj(r.team).key) || nameOf(r.team),
    ...(str(r.url) ? { url: str(r.url) } : {}),
    ...(description ? { description } : {}),
    ...(str(r.statusType) || str(obj(r.state).type) ? { statusType: (str(r.statusType) || str(obj(r.state).type)).toLowerCase() } : {}),
    ...(str(obj(r.state).id) ? { stateId: str(obj(r.state).id) } : {}),
    ...(labels.length ? { labels } : {}),
  };
}

/** What a Linear MCP tool printed: JSON text, or (when it is not JSON) nothing we can read. */
export function fromTextToInternalJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

/** A list answer: an array, or an object holding one (`issues`, `teams`, `nodes`). */
export const toArrayFromInternalJson = (data: unknown): unknown[] => {
  if (Array.isArray(data)) return data;
  const o = obj(data);
  for (const k of ['issues', 'teams', 'statuses', 'states', 'nodes', 'items', 'results']) if (Array.isArray(o[k])) return o[k] as unknown[];
  return [];
};

export const fromRawListToInternalIssues = (nodes: unknown): LinearIssue[] =>
  (Array.isArray(nodes) ? nodes : []).flatMap((n) => { const i = fromRawIssueToInternalIssue(n); return i ? [i] : []; });

export const fromRawListToInternalTeams = (nodes: unknown): LinearTeam[] =>
  (Array.isArray(nodes) ? nodes : []).flatMap((n) => {
    const t = obj(n);
    return str(t.id) && (str(t.key) || str(t.name)) ? [{ id: str(t.id), key: str(t.key) || str(t.name), name: str(t.name) }] : [];
  });

/** The task text a run starts from: `ENG-1: title`, then the ticket description and link. */
export const toProblemFromInternalIssue = (i: LinearIssue): string =>
  `${i.key}: ${i.title}${i.description ? `\n\n${i.description}` : ''}${i.url ? `\n\nTicket: ${i.url}` : ''}`;

export const toTextFromInternalIssue = (i: LinearIssue): string =>
  `${i.key} [${i.status}, ${i.priority}] ${i.title}\n${i.url ?? ''}\n\n${i.description ?? '(no description)'}`;

export const fromRawListToInternalStates = (nodes: unknown): LinearState[] =>
  (Array.isArray(nodes) ? nodes : []).flatMap((n) => {
    const s = obj(n);
    return str(s.id) && str(s.name) ? [{ id: str(s.id), name: str(s.name), type: str(s.type).toLowerCase() || 'other' }] : [];
  });

/** Linear's left-to-right order of state types; anything else goes last. */
const STATE_TYPE_ORDER = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'];
export const toStateTypeRank = (type: string): number => { const i = STATE_TYPE_ORDER.indexOf(type); return i < 0 ? STATE_TYPE_ORDER.length : i; };

/** State positions by id, from a GraphQL `team.states.nodes` list. */
export const toPositionsFromRawStates = (nodes: unknown): Map<string, number> =>
  new Map((Array.isArray(nodes) ? nodes : []).flatMap((n): [string, number][] => {
    const s = obj(n);
    return str(s.id) && typeof s.position === 'number' ? [[str(s.id), s.position]] : [];
  }));

/** By state type, then by Linear's position. States without a position keep their given order, after the others of their type. */
export const toOrderedStates = (states: LinearState[], positions: Map<string, number> = new Map()): LinearState[] => {
  const at = (s: LinearState) => positions.get(s.id) ?? Number.MAX_VALUE;
  return [...states].sort((a, b) => toStateTypeRank(a.type) - toStateTypeRank(b.type) || at(a) - at(b));
};

export type SortValues = Pick<LinearIssue, 'priorityValue' | 'sortOrder' | 'prioritySortOrder'>;

/** The sort values of a GraphQL issue node; undefined unless all three are numbers. */
export const toSortValuesFromRawIssue = (raw: unknown): SortValues | undefined => {
  const { priority, sortOrder, prioritySortOrder } = obj(raw);
  return typeof priority === 'number' && typeof sortOrder === 'number' && typeof prioritySortOrder === 'number'
    ? { priorityValue: priority, sortOrder, prioritySortOrder } : undefined;
};

/** The paging info of a list answer, when the tool reports any. */
export const toPageFromInternalJson = (data: unknown): { hasNextPage: boolean; cursor?: string } => {
  const o = obj(data);
  const cursor = str(o.cursor) || str(obj(o.pageInfo).endCursor);
  return { hasNextPage: (o.hasNextPage === true || obj(o.pageInfo).hasNextPage === true) && !!cursor, ...(cursor ? { cursor } : {}) };
};

/** Default board filter: every state that is still open work. */
export const toDefaultStateIds = (states: LinearState[]): string[] =>
  states.filter((s) => s.type !== 'completed' && s.type !== 'canceled' && !/^duplicate$/i.test(s.name)).map((s) => s.id);

const GITHUB_PR = /^\/[^/]+\/[^/]+\/pull\/\d+(?:\/|$)/;
const GITLAB_MR = /\/-\/merge_requests\/\d+(?:\/|$)/;

/** True for an http(s) GitHub pull request (github.com, or any host whose attachment says `sourceType: github`) or GitLab merge request URL. */
export const isPrUrl = (raw: string, sourceType = ''): boolean => {
  try {
    const u = new URL(raw);
    return (u.protocol === 'https:' || u.protocol === 'http:') && (((u.hostname === 'github.com' || sourceType.toLowerCase() === 'github') && GITHUB_PR.test(u.pathname)) || GITLAB_MR.test(u.pathname));
  } catch { return false; }
};

/** Linear does not document PR attachment metadata, so look at the usual keys and give up quietly. */
export const toPrStateFromMetadata = (metadata: unknown): LinearPrState | undefined => {
  const m = obj(metadata);
  if (m.merged === true) return 'merged';
  const word = [m.status, m.state].map((v) => str(v).toLowerCase()).find(Boolean);
  if (word === 'merged') return 'merged';
  if (word === 'closed') return 'closed';
  if (word === 'draft' || m.draft === true) return 'draft';
  if (word === 'open' || word === 'opened') return 'open';
  return undefined;
};

export function fromRawAttachmentToInternalPr(raw: unknown): LinearPr | null {
  const a = obj(raw);
  const url = str(a.url);
  if (!isPrUrl(url, str(a.sourceType))) return null;
  const state = toPrStateFromMetadata(a.metadata);
  return { url, ...(state ? { state } : {}), ...(str(a.title) ? { title: str(a.title) } : {}) };
}

const SOURCES: Record<string, TriageSource> = { sentry: 'sentry', slack: 'slack', github: 'github', githubcommit: 'github', email: 'email', intercom: 'email', zendesk: 'email' };

/** The origin of an issue from its attachments' `sourceType`; issues made in Linear have none. */
export const toSourceFromRawAttachments = (nodes: unknown): { source: TriageSource; sourceDetail?: string } => {
  for (const n of Array.isArray(nodes) ? nodes : []) {
    const a = obj(n);
    const source = SOURCES[str(a.sourceType).toLowerCase()];
    if (source) { const detail = str(a.subtitle) || str(obj(a.metadata).channelName); return { source, ...(detail ? { sourceDetail: detail } : {}) }; }
  }
  return { source: 'linear' };
};

/** A triage issue from a GraphQL issue node. */
export function fromRawIssueToInternalTriageIssue(raw: unknown): TriageIssue | null {
  const r = obj(raw);
  const base = fromRawIssueToInternalIssue({ ...r, identifier: r.identifier, priority: { value: r.priority, name: str(r.priorityLabel) || undefined } });
  if (!base) return null;
  const date = (k: string) => (Number.isNaN(Date.parse(str(r[k]))) ? {} : { [k]: str(r[k]) });
  const reporter = str(obj(r.creator).name);
  return {
    ...base,
    ...toSourceFromRawAttachments(obj(r.attachments).nodes),
    ...(reporter ? { reporter } : {}),
    ...date('createdAt'), ...date('startedTriageAt'), ...date('slaStartedAt'), ...date('slaMediumRiskAt'), ...date('slaHighRiskAt'), ...date('slaBreachesAt'),
  };
}
