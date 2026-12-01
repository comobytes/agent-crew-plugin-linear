import type { NewTaskDraft } from '@comobytes/agent-crew-sdk/web';
import type { LinearIssue, TriageIssue, TriageSource } from './linear.types.js';
import { toDraftFromInternalIssue } from './board.js';

export type TriageSort = 'oldest' | 'newest' | 'priority';
export type SlaLevel = 'none' | 'ok' | 'near' | 'breached';

export const SOURCE_LABELS: Record<TriageSource, string> = { sentry: 'Sentry', slack: 'Slack', github: 'GitHub', email: 'email', linear: 'created in Linear' };

const ms = (iso?: string): number | undefined => { const t = iso ? Date.parse(iso) : NaN; return Number.isNaN(t) ? undefined : t; };

/** When the issue entered triage: its triage start, else its creation. */
export const toWaitingSince = (i: TriageIssue): number | undefined => ms(i.startedTriageAt) ?? ms(i.createdAt);

/** Linear's SLA fields decide: breached once `slaBreachesAt` has passed, near once the medium or high risk time has. */
export function toSlaLevel(i: TriageIssue, now: number): SlaLevel {
  const breach = ms(i.slaBreachesAt);
  if (breach === undefined) return 'none';
  if (now >= breach) return 'breached';
  const risk = [ms(i.slaMediumRiskAt), ms(i.slaHighRiskAt)].filter((t): t is number => t !== undefined);
  return risk.some((t) => now >= t) ? 'near' : 'ok';
}

/** "3d", "5h", "12m"; "just now" under a minute. */
export function toWaitingText(since: number | undefined, now: number): string {
  if (since === undefined) return '';
  const m = Math.max(0, Math.floor((now - since) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 60 / 24)}d`;
}

export const toSourceCounts = (issues: TriageIssue[]): { source: TriageSource; count: number }[] =>
  (Object.keys(SOURCE_LABELS) as TriageSource[]).flatMap((source) => { const count = issues.filter((i) => i.source === source).length; return count ? [{ source, count }] : []; });

const PRIORITY_RANK: Record<string, number> = { Urgent: 1, High: 2, Medium: 3, Low: 4, 'No priority': 5 };

/** Filter by source (`null` = all), then sort. Oldest first is the default; missing dates go last. */
export function toVisibleTriage(issues: TriageIssue[], source: TriageSource | null, sort: TriageSort): TriageIssue[] {
  const since = (i: TriageIssue) => toWaitingSince(i) ?? Number.POSITIVE_INFINITY;
  const byPriority = (i: TriageIssue) => PRIORITY_RANK[i.priority] ?? 5;
  return issues.filter((i) => source === null || i.source === source).sort((a, b) =>
    sort === 'newest' ? (since(b) === since(a) ? 0 : since(b) - since(a) || 0)
      : sort === 'priority' ? byPriority(a) - byPriority(b) || since(a) - since(b)
    : (since(a) === since(b) ? 0 : since(a) < since(b) ? -1 : 1));
}

/** New Task for running a skill on the issue: the skill call with the issue key, then the same ticket text as Start Task. */
export function toSkillDraft(i: LinearIssue, skill: string): NewTaskDraft {
  const draft = toDraftFromInternalIssue(i);
  return { ...draft, problem: `/${skill} ${i.key}\n\n${draft.problem}` };
}

/**
 * Turns off the "Show the triage view" setting. The SDK lets a plugin read its settings but not save them, so this calls the
 * route the host's settings form uses; settings left out of the body keep their saved value.
 */
export async function saveTriageHidden(pluginId: string, send: typeof fetch = fetch): Promise<void> {
  const res = await send(`/api/plugins/${encodeURIComponent(pluginId)}/settings`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ showTriage: false }) });
  if (res.ok) return;
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error || `Could not save the setting (HTTP ${res.status})`);
}

/** What the open view tells the page header: its team, when its list was loaded (epoch ms) and whether it is loading. */
export type ViewStatus = { team?: string; syncedAt?: number; syncing: boolean };

/** The team's page in Linear for the open view: its triage inbox, or its active issues. */
export const toLinearViewUrl = (workspaceUrl: string, team: string, view: LinearView): string =>
  `${workspaceUrl}/team/${encodeURIComponent(team)}/${view === 'triage' ? 'triage' : 'active'}`;

const VIEW_KEY = 'linear.view';
export type LinearView = 'mine' | 'triage';
export const readView = (): LinearView => { try { return localStorage.getItem(VIEW_KEY) === 'triage' ? 'triage' : 'mine'; } catch { return 'mine'; } };
export const saveView = (v: LinearView): void => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage may be blocked */ } };
