import { toDefaultStateIds } from './linear.mappers.js';
import type { LinearIssue, LinearPr, LinearState } from './linear.types.js';

export type BoardState = {
  team?: string;
  states: LinearState[];
  /** Chosen state ids; null while the team's states load for the first time. */
  selected: string[] | null;
  /** null while loading */
  issues: LinearIssue[] | null;
  prs: Record<string, LinearPr[]>;
  prsFailed: boolean;
  error: string | null;
};

export type BoardApi = <T>(path: string) => Promise<T>;

const EMPTY: BoardState = { states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null };

/**
 * The board's loading logic without React, so it can be tested. Every action starts a new "run";
 * answers that belong to an older run are dropped, so a slow reply for the previous team or
 * selection can never overwrite the current one.
 */
export function createBoardLoader(api: BoardApi, onChange: (s: BoardState) => void) {
  let state: BoardState = EMPTY;
  let run = 0;
  let disposed = false;
  const set = (patch: Partial<BoardState>) => {
    state = { ...state, ...patch };
    if (!disposed) onChange(state);
  };

  async function loadIssues(): Promise<void> {
    const mine = ++run;
    const { team, selected } = state;
    if (!team || !selected) return;
    const qs = `team=${encodeURIComponent(team)}&states=${encodeURIComponent(selected.join(','))}`;
    set({ issues: null, error: null, prs: {}, prsFailed: false });
    let issues: LinearIssue[];
    try {
      issues = (await api<{ issues: LinearIssue[] }>(`/issues?${qs}`)).issues;
    } catch (e) {
      if (mine === run) set({ error: (e as Error).message });
      return;
    }
    if (mine !== run) return;
    set({ issues });
    if (!issues.length) return;
    // One batched request for the whole board, never one per card.
    try {
      const { prs } = await api<{ prs: Record<string, LinearPr[]> }>(`/prs?${qs}`);
      if (mine === run) set({ prs });
    } catch {
      if (mine === run) set({ prsFailed: true });
    }
  }

  /** Loads the team's states, then its issues. `keepSelection` (refresh, retry) keeps the chosen chips that still exist. */
  async function loadTeam(team: string, keepSelection: boolean): Promise<void> {
    const mine = ++run;
    const keep = keepSelection && state.team === team ? state.selected : null;
    set({ team, states: keep ? state.states : [], selected: keep, issues: null, error: null, prs: {}, prsFailed: false });
    let states: LinearState[];
    try {
      states = (await api<{ states: LinearState[] }>(`/states?team=${encodeURIComponent(team)}`)).states;
    } catch (e) {
      if (mine === run) set({ error: (e as Error).message });
      return;
    }
    if (mine !== run) return;
    set({ states, selected: keep ? keep.filter((id) => states.some((s) => s.id === id)) : toDefaultStateIds(states) });
    return loadIssues();
  }

  return {
    /** Starts (or restarts) the board; also un-mutes a loader that React's StrictMode disposed and mounted again. */
    selectTeam: (team: string) => { disposed = false; return loadTeam(team, false); },
    /** Reloads states and issues of the current team; the chips stay as they are. */
    refresh: () => (state.team ? loadTeam(state.team, true) : Promise.resolve()),
    setSelected(ids: string[]) { set({ selected: ids }); return loadIssues(); },
    /** Drops pending answers and silences updates until `selectTeam` is called again. */
    dispose() { disposed = true; run++; },
  };
}
