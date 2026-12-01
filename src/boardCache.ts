import type { LinearIssue, LinearPr, LinearState, LinearTeam } from './linear.types.js';

/** The last loaded board of one team. */
export type BoardSnapshot = {
  states: LinearState[];
  selected: string[];
  issues: LinearIssue[];
  prs: Record<string, LinearPr[]>;
  /** When the issues were loaded (epoch ms). */
  syncedAt: number;
};

/** What the tab needs to draw itself before Linear answers. */
export type TabSnapshot = { teams: LinearTeam[]; defaultTeam?: string; workspaceUrl?: string; config?: { defaultTriageSkill: string; showTriage: boolean } };

const PREFIX = 'linear.cache.';
const read = <T>(key: string, valid: (v: T) => boolean): T | null => {
  try {
    const v = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as T | null;
    return v && valid(v) ? v : null;
  } catch { return null; }
};
const write = (key: string, v: unknown): void => { try { localStorage.setItem(PREFIX + key, JSON.stringify(v)); } catch { /* storage may be blocked or full */ } };

export const boardCache = {
  read: (team: string) => read<BoardSnapshot>(`board.all.${team}`, (v) => [v.states, v.selected, v.issues].every(Array.isArray) && !!v.prs && typeof v.syncedAt === 'number'),
  write: (team: string, v: BoardSnapshot) => write(`board.all.${team}`, v),
};
export type BoardCache = typeof boardCache;

export const readTabCache = (): TabSnapshot | null => read<TabSnapshot>('tab', (v) => Array.isArray(v.teams));
export const saveTabCache = (v: TabSnapshot): void => write('tab', v);

/** Forgets every cached list, for when the key is gone or rejected. */
export const clearCache = (): void => {
  try { Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k)); } catch { /* storage may be blocked */ }
};
