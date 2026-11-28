import type { NewTaskDraft } from '@comobytes/agent-crew-sdk/web';
import { toProblemFromInternalIssue } from './linear.mappers.js';
import type { LinearIssue, LinearPr, LinearState } from './linear.types.js';

/** Column order of the board by state type; anything else goes last. */
export const COLUMN_ORDER = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'] as const;

export type BoardColumn = { id: string; type: string; title: string; issues: LinearIssue[] };

/** One column per workflow state that has issues, ordered by state type, then by the team's own state order. */
export function groupIssuesByState(issues: LinearIssue[], states: LinearState[]): BoardColumn[] {
  const rank = (type: string) => { const i = (COLUMN_ORDER as readonly string[]).indexOf(type); return i < 0 ? COLUMN_ORDER.length : i; };
  const ordered = states.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s.type) - rank(b.s.type) || a.i - b.i).map((x) => x.s);
  const columns: BoardColumn[] = ordered.flatMap((s) => {
    const list = issues.filter((i) => i.stateId === s.id);
    return list.length ? [{ id: s.id, type: s.type, title: s.name, issues: list }] : [];
  });
  const known = new Set(states.map((s) => s.id));
  const rest = issues.filter((i) => !i.stateId || !known.has(i.stateId));
  return rest.length ? [...columns, { id: 'other', type: 'other', title: 'Other', issues: rest }] : columns;
}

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
