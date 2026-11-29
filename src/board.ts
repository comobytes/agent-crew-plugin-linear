import type { NewTaskDraft } from '@comobytes/agent-crew-sdk/web';
import { toOrderedStates, toProblemFromInternalIssue } from './linear.mappers.js';
import type { LinearIssue, LinearPr, LinearState } from './linear.types.js';

export type BoardColumn = { id: string; type: string; title: string; issues: LinearIssue[] };

/** One column per workflow state that is selected or has issues, ordered by state type, then as `states` came in (Linear's order). */
export function groupIssuesByState(issues: LinearIssue[], states: LinearState[], selected: string[] = []): BoardColumn[] {
  const columns: BoardColumn[] = toOrderedStates(states).flatMap((s) => {
    const list = issues.filter((i) => i.stateId === s.id);
    return list.length || selected.includes(s.id) ? [{ id: s.id, type: s.type, title: s.name, issues: list }] : [];
  });
  const known = new Set(states.map((s) => s.id));
  const rest = issues.filter((i) => !i.stateId || !known.has(i.stateId));
  return rest.length ? [...columns, { id: 'other', type: 'other', title: 'Other', issues: rest }] : columns;
}

/** The issues in the chosen states. */
export const filterByStates = (issues: LinearIssue[], selected: string[]): LinearIssue[] => issues.filter((i) => !!i.stateId && selected.includes(i.stateId));

export const SORTS = ['priority', 'manual', 'updated'] as const;
export type BoardSort = (typeof SORTS)[number];

/** Whether every issue carries Linear's sort values, so the priority and manual orders are complete. */
export const hasSortValues = (issues: LinearIssue[]): boolean => issues.every((i) => i.sortOrder !== undefined);

/** Priority levels are 1 (urgent) to 4 (low); 0 (none) goes after them, and unknown after that. */
const priorityRank = (i: LinearIssue): number => (i.priorityValue === undefined ? 6 : i.priorityValue || 5);
const ascending = (a = Number.MAX_VALUE, b = Number.MAX_VALUE): number => (a === b ? 0 : a < b ? -1 : 1);

/** A sorted copy. `updated` keeps the loaded order (last updated); issues without sort values go last. */
export function sortIssues(issues: LinearIssue[], sort: BoardSort): LinearIssue[] {
  if (sort === 'updated') return [...issues];
  if (sort === 'manual') return [...issues].sort((a, b) => ascending(a.sortOrder, b.sortOrder));
  return [...issues].sort((a, b) => priorityRank(a) - priorityRank(b) || ascending(a.prioritySortOrder, b.prioritySortOrder));
}

const SORT_KEY = 'linear.board.sort';
export const readSort = (): BoardSort => { try { const v = localStorage.getItem(SORT_KEY); return SORTS.find((s) => s === v) ?? 'priority'; } catch { return 'priority'; } };
export const saveSort = (v: BoardSort): void => { try { localStorage.setItem(SORT_KEY, v); } catch { /* storage may be blocked */ } };

/** What "Start task" hands to New Task: same title, problem and link as the ticket picker. */
export const toDraftFromInternalIssue = (i: LinearIssue): NewTaskDraft => ({
  title: `${i.key}: ${i.title}`,
  problem: toProblemFromInternalIssue(i),
  link: { label: i.key, url: i.url },
});

/**
 * Hosts without `ctx.newTask` cannot open New Task for us. The draft waits here, and the New Task section
 * (same module instance, the host caches one per plugin version) applies it once when it opens.
 */
export const PENDING_DRAFT_TTL_MS = 10 * 60_000;
let pending: { draft: NewTaskDraft; at: number } | null = null;
export const setPendingDraft = (d: NewTaskDraft | null, now = Date.now()): void => { pending = d ? { draft: d, at: now } : null; };
/** The waiting draft, once; a draft older than 10 minutes is forgotten so it cannot fill an unrelated New Task later. */
export const takePendingDraft = (now = Date.now()): NewTaskDraft | null => {
  const p = pending;
  pending = null;
  return p && now - p.at <= PENDING_DRAFT_TTL_MS ? p.draft : null;
};

export const PR_LABELS: Record<string, string> = { open: 'open', draft: 'draft', merged: 'merged', closed: 'closed' };
export const toPrText = (pr: LinearPr): string => `PR${pr.state ? ` · ${PR_LABELS[pr.state]}` : ''}`;

const TEAM_KEY = 'linear.board.team';
/** The remembered team, else the default team, else the first one (only teams that still exist). */
export function pickTeam(teams: { key: string }[], remembered: string | null, defaultTeam?: string): string | undefined {
  const has = (k?: string | null) => (k && teams.find((t) => t.key.toUpperCase() === k.toUpperCase())?.key) || undefined;
  return has(remembered) ?? has(defaultTeam) ?? teams[0]?.key;
}
export const readTeam = (): string | null => { try { return localStorage.getItem(TEAM_KEY); } catch { return null; } };
export const saveTeam = (key: string): void => { try { localStorage.setItem(TEAM_KEY, key); } catch { /* storage may be blocked */ } };
