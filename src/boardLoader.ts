import type { BoardCache } from './boardCache.js';
import { toDefaultStateIds } from './linear.mappers.js';
import type { LinearIssue, LinearPr, LinearState } from './linear.types.js';

export type BoardState = {
  team?: string;
  states: LinearState[];
  /** Chosen state ids; null while the team's states load for the first time. */
  selected: string[] | null;
  /** My issues in every state of the team, whatever is selected; null while loading. */
  issues: LinearIssue[] | null;
  prs: Record<string, LinearPr[]>;
  prsFailed: boolean;
  error: string | null;
  /** True while states or issues are being fetched, also behind a list that is already shown. */
  refreshing: boolean;
  /** When the shown issues were loaded (epoch ms). */
  syncedAt?: number;
};

type Shown = Pick<BoardState, 'states' | 'selected' | 'issues' | 'prs' | 'syncedAt'>;

export type BoardApi = <T>(path: string) => Promise<T>;

const EMPTY: BoardState = { states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null, refreshing: false };

/**
 * The board's loading logic without React, so it can be tested. Every action starts a new "run";
 * answers that belong to an older run are dropped, so a slow reply for the previous team or
 * selection can never overwrite the current one.
 */
export function createBoardLoader(api: BoardApi, onChange: (s: BoardState) => void, cache?: BoardCache) {
  let state: BoardState = EMPTY;
  let run = 0;
  let disposed = false;
  const set = (patch: Partial<BoardState>) => {
    state = { ...state, ...patch };
    if (!disposed) onChange(state);
  };

  const save = () => {
    const { team, states, selected, issues, prs, syncedAt } = state;
    if (team && selected && issues && syncedAt !== undefined) cache?.write(team, { states, selected, issues, prs, syncedAt });
  };

  async function loadIssues(): Promise<void> {
    const mine = ++run;
    const { team, states } = state;
    if (!team) return;
    // Every state is fetched, so choosing states only filters what is already here.
    const qs = `team=${encodeURIComponent(team)}&states=${encodeURIComponent(states.map((s) => s.id).join(','))}`;
    set({ error: null, prsFailed: false, refreshing: true });
    let issues: LinearIssue[];
    try {
      issues = (await api<{ issues: LinearIssue[] }>(`/issues?${qs}`)).issues;
    } catch (e) {
      if (mine === run) set({ error: (e as Error).message, refreshing: false });
      return;
    }
    if (mine !== run) return;
    set({ issues, syncedAt: Date.now(), refreshing: false, ...(issues.length ? {} : { prs: {} }) });
    save();
    if (!issues.length) return;
    // One batched request for the whole board, never one per card.
    try {
      const { prs } = await api<{ prs: Record<string, LinearPr[]> }>(`/prs?${qs}`);
      if (mine !== run) return;
      set({ prs });
      save();
    } catch {
      if (mine === run) set({ prs: {}, prsFailed: true });
    }
  }

  /** Loads the team's states, then its issues. `shown` (cache, refresh, retry) stays on screen meanwhile and keeps its chosen chips that still exist. */
  async function loadTeam(team: string, shown: Shown | null): Promise<void> {
    const mine = ++run;
    const keep = shown?.selected ?? null;
    set({
      team, states: keep ? shown!.states : [], selected: keep, issues: shown?.issues ?? null, prs: shown?.prs ?? {}, syncedAt: shown?.syncedAt,
      error: null, prsFailed: false, refreshing: true,
    });
    let states: LinearState[];
    try {
      states = (await api<{ states: LinearState[] }>(`/states?team=${encodeURIComponent(team)}`)).states;
    } catch (e) {
      if (mine === run) set({ error: (e as Error).message, refreshing: false });
      return;
    }
    if (mine !== run) return;
    // `state.selected`, not `keep`: chips may have been clicked while the states were loading.
    set({ states, selected: state.selected ? state.selected.filter((id) => states.some((s) => s.id === id)) : toDefaultStateIds(states) });
    return loadIssues();
  }

  return {
    /** First show of a team: its cached list appears at once and is refreshed behind. */
    open: (team: string) => { disposed = false; return loadTeam(team, cache?.read(team) ?? null); },
    /** The user picked a team: starts from its default states. Also un-mutes a loader that React's StrictMode disposed. */
    selectTeam: (team: string) => { disposed = false; return loadTeam(team, null); },
    /** Reloads states and issues of the current team; the list and chips stay as they are. */
    refresh: () => (state.team ? loadTeam(state.team, state) : Promise.resolve()),
    /** Only changes the filter; nothing is fetched. */
    setSelected(ids: string[]) { set({ selected: ids }); save(); },
    /** Drops pending answers and silences updates until `open` or `selectTeam` is called again. */
    dispose() { disposed = true; run++; },
  };
}
