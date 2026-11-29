// src/web.tsx
const __shared_react_0 = globalThis.__AGENT_CREW__.shared["react"];
const { useCallback: useCallback2, useEffect: useEffect3, useRef: useRef2, useState: useState4 } = __shared_react_0;
const __shared_antd_1 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert4, AutoComplete, Button: Button5, Card: Card2, Flex: Flex4, Segmented: Segmented2, Skeleton: Skeleton3, Tag, Typography: Typography2 } = __shared_antd_1;

// node_modules/@comobytes/agent-crew-sdk/dist/web.js
var defineWebPlugin = (definition) => definition;

// src/web.tsx
const __shared_styled_components_2 = globalThis.__AGENT_CREW__.shared["styled-components"];
const styled15 = __shared_styled_components_2.default ?? __shared_styled_components_2;

// src/boardCache.ts
var PREFIX = "linear.cache.";
var read = (key, valid) => {
  try {
    const v = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null");
    return v && valid(v) ? v : null;
  } catch {
    return null;
  }
};
var write = (key, v) => {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(v));
  } catch {
  }
};
var boardCache = {
  read: (team) => read(`board.all.${team}`, (v) => [v.states, v.selected, v.issues].every(Array.isArray) && !!v.prs && typeof v.syncedAt === "number"),
  write: (team, v) => write(`board.all.${team}`, v)
};
var readTabCache = () => read("tab", (v) => Array.isArray(v.teams));
var saveTabCache = (v) => write("tab", v);
var clearCache = () => {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch {
  }
};

// src/linear.mappers.ts
var toProblemFromInternalIssue = (i) => `${i.key}: ${i.title}${i.description ? `

${i.description}` : ""}${i.url ? `

Ticket: ${i.url}` : ""}`;
var STATE_TYPE_ORDER = ["triage", "backlog", "unstarted", "started", "completed", "canceled"];
var toStateTypeRank = (type) => {
  const i = STATE_TYPE_ORDER.indexOf(type);
  return i < 0 ? STATE_TYPE_ORDER.length : i;
};
var toOrderedStates = (states, positions = /* @__PURE__ */ new Map()) => {
  const at = (s) => positions.get(s.id) ?? Number.MAX_VALUE;
  return [...states].sort((a, b) => toStateTypeRank(a.type) - toStateTypeRank(b.type) || at(a) - at(b));
};
var toDefaultStateIds = (states) => states.filter((s) => s.type !== "completed" && s.type !== "canceled" && !/^duplicate$/i.test(s.name)).map((s) => s.id);

// src/board.ts
function groupIssuesByState(issues, states, selected = []) {
  const columns = toOrderedStates(states).flatMap((s) => {
    const list = issues.filter((i) => i.stateId === s.id);
    return list.length || selected.includes(s.id) ? [{ id: s.id, type: s.type, title: s.name, issues: list }] : [];
  });
  const known = new Set(states.map((s) => s.id));
  const rest = issues.filter((i) => !i.stateId || !known.has(i.stateId));
  return rest.length ? [...columns, { id: "other", type: "other", title: "Other", issues: rest }] : columns;
}
var filterByStates = (issues, selected) => issues.filter((i) => !!i.stateId && selected.includes(i.stateId));
var SORTS = ["priority", "manual", "updated"];
var hasSortValues = (issues) => issues.every((i) => i.sortOrder !== void 0);
var priorityRank = (i) => i.priorityValue === void 0 ? 6 : i.priorityValue || 5;
var ascending = (a = Number.MAX_VALUE, b = Number.MAX_VALUE) => a === b ? 0 : a < b ? -1 : 1;
function sortIssues(issues, sort) {
  if (sort === "updated") return [...issues];
  if (sort === "manual") return [...issues].sort((a, b) => ascending(a.sortOrder, b.sortOrder));
  return [...issues].sort((a, b) => priorityRank(a) - priorityRank(b) || ascending(a.prioritySortOrder, b.prioritySortOrder));
}
var SORT_KEY = "linear.board.sort";
var readSort = () => {
  try {
    const v = localStorage.getItem(SORT_KEY);
    return SORTS.find((s) => s === v) ?? "priority";
  } catch {
    return "priority";
  }
};
var saveSort = (v) => {
  try {
    localStorage.setItem(SORT_KEY, v);
  } catch {
  }
};
var toDraftFromInternalIssue = (i) => ({
  title: `${i.key}: ${i.title}`,
  problem: toProblemFromInternalIssue(i),
  link: { label: i.key, url: i.url }
});
var PENDING_DRAFT_TTL_MS = 10 * 6e4;
var pending = null;
var setPendingDraft = (d, now = Date.now()) => {
  pending = d ? { draft: d, at: now } : null;
};
var takePendingDraft = (now = Date.now()) => {
  const p = pending;
  pending = null;
  return p && now - p.at <= PENDING_DRAFT_TTL_MS ? p.draft : null;
};
var PR_LABELS = { open: "open", draft: "draft", merged: "merged", closed: "closed" };
var toPrText = (pr) => `PR${pr.state ? ` \xB7 ${PR_LABELS[pr.state]}` : ""}`;
var TEAM_KEY = "linear.board.team";
function pickTeam(teams, remembered, defaultTeam) {
  const has = (k) => k && teams.find((t) => t.key.toUpperCase() === k.toUpperCase())?.key || void 0;
  return has(remembered) ?? has(defaultTeam) ?? teams[0]?.key;
}
var readTeam = () => {
  try {
    return localStorage.getItem(TEAM_KEY);
  } catch {
    return null;
  }
};
var saveTeam = (key) => {
  try {
    localStorage.setItem(TEAM_KEY, key);
  } catch {
  }
};

// src/LinearBoard.tsx
const __shared_react_3 = globalThis.__AGENT_CREW__.shared["react"];
const { useEffect, useMemo, useRef, useState } = __shared_react_3;
const __shared_styled_components_4 = globalThis.__AGENT_CREW__.shared["styled-components"];
const styled6 = __shared_styled_components_4.default ?? __shared_styled_components_4;
const __shared_antd_5 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert, Button, Flex, Segmented, Select } = __shared_antd_5;

// node_modules/@comobytes/agent-crew-ui/dist/components/BoardSkeleton.js
const __shared_react_jsx_runtime_6 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx2, jsxs: _jsxs } = __shared_react_jsx_runtime_6;
const __shared_styled_components_7 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled: styled2 } = __shared_styled_components_7;

// node_modules/@comobytes/agent-crew-ui/dist/components/Skeleton.js
const __shared_react_jsx_runtime_8 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx } = __shared_react_jsx_runtime_8;
const __shared_antd_9 = globalThis.__AGENT_CREW__.shared["antd"];
const { Skeleton } = __shared_antd_9;
const __shared_styled_components_10 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled } = __shared_styled_components_10;

// node_modules/@comobytes/agent-crew-ui/dist/theme/palettes.js
var PALETTES = {
  dark: {
    bg: "#0a0c0b",
    panel: "#101412",
    line: "#1f2722",
    lineSoft: "#1c2420",
    text: "#e6f0ea",
    text2: "#a9b8af",
    muted: "#85948b",
    primary: "#3df58a",
    ok: "#3df58a",
    warn: "#ffb547",
    bad: "#ff6b6b",
    link: "#5ce1e6",
    blue: "#6e9bff",
    violet: "#c792ea",
    onPrimary: "#04140a",
    inset: "#0c0f0d",
    control: "#0f1311",
    panelActive: "#13201a",
    panelRaised: "#1a231e",
    lineStrong: "#263029",
    controlLine: "#5c6e63",
    gutter: "#7e8d84",
    editorBg: "#0c0f0d",
    selectBg: "rgba(61, 245, 138, 0.18)",
    commentBg: "rgba(255, 181, 71, 0.12)",
    tintAccentBg: "#13201a",
    tintAccentLine: "#1f3a2a",
    tintBlueBg: "#141c2e",
    tintBlueLine: "#24345a",
    tintVioletBg: "#21182a",
    tintVioletLine: "#3a2a4a",
    tintAmberBg: "#241c0c",
    tintAmberLine: "#4a3814",
    tintCyanBg: "#0f2023",
    tintCyanLine: "#1b3a3e",
    tintRedBg: "#241214",
    tintRedLine: "#4a2326",
    tintInternalFg: "#8fb0ff",
    tintInternalBg: "#1a1f2b",
    tintInternalLine: "#2a3550"
  },
  light: {
    bg: "#f2f5f0",
    panel: "#fbfdf9",
    line: "#cbd6c7",
    lineSoft: "#dde5da",
    text: "#14211a",
    text2: "#4a6154",
    muted: "#51685a",
    primary: "#08703a",
    ok: "#08703a",
    warn: "#864f06",
    bad: "#b02a38",
    link: "#09646d",
    blue: "#2755c4",
    violet: "#7c3ba8",
    onPrimary: "#ffffff",
    inset: "#eef3ec",
    control: "#f6f9f4",
    panelActive: "#def0e4",
    panelRaised: "#e8eee5",
    lineStrong: "#a9b7a9",
    controlLine: "#738775",
    gutter: "#53685b",
    editorBg: "#f9fcf7",
    selectBg: "rgba(8, 112, 58, 0.20)",
    commentBg: "rgba(134, 79, 6, 0.12)",
    tintAccentBg: "#def0e4",
    tintAccentLine: "#b8dec7",
    tintBlueBg: "#e3eaf5",
    tintBlueLine: "#c2d2f0",
    tintVioletBg: "#ede7f1",
    tintVioletLine: "#dbcae7",
    tintAmberBg: "#f1ebdc",
    tintAmberLine: "#e4d2b6",
    tintCyanBg: "#deeeec",
    tintCyanLine: "#b8dada",
    tintRedBg: "#f6e4e3",
    tintRedLine: "#e8c3c4",
    tintInternalFg: "#32529f",
    tintInternalBg: "#e6ebf5",
    tintInternalLine: "#c8d4ec"
  }
};

// node_modules/@comobytes/agent-crew-ui/dist/theme/tokens.js
var MONO = '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
var FALLBACKS = {
  onPrimary: "bg",
  controlLine: "muted",
  tintRedBg: "panel",
  tintRedLine: "bad"
};
var reference = (key) => {
  const other = FALLBACKS[key];
  return other ? `var(--ac-${key}, var(--ac-${other}))` : `var(--ac-${key})`;
};
var COLOR = Object.fromEntries(Object.keys(PALETTES.dark).map((k) => [k, reference(k)]));
var RADIUS = {
  chip: "var(--ac-radius-chip, 3px)",
  line: "var(--ac-radius-line, 4px)",
  control: "var(--ac-radius, 6px)",
  card: "var(--ac-radius-card, 8px)",
  modal: "var(--ac-radius-modal, 10px)",
  pill: "999px",
  round: "50%"
};

// node_modules/@comobytes/agent-crew-ui/dist/components/Skeleton.js
var Block = styled.div`
  width: ${({ $width }) => typeof $width === "number" ? `${$width}px` : $width};
  max-width: 100%;
  flex-shrink: 0;
  /* Repeated classes: AntD injects its styles later. */
  & .ant-skeleton.ant-skeleton { display: block; width: 100%; }
  & .ant-skeleton.ant-skeleton .ant-skeleton-input.ant-skeleton-input {
    display: block;
    width: 100%;
    min-width: 0;
    height: ${({ $height }) => $height}px;
    border-radius: ${({ $shape }) => RADIUS[$shape]};
    animation-duration: 1.6s;
    animation-timing-function: linear;
  }
  @media (prefers-reduced-motion: reduce) {
    & .ant-skeleton.ant-skeleton .ant-skeleton-input.ant-skeleton-input {
      animation: none;
      background: color-mix(in srgb, ${COLOR.panelRaised} 60%, ${COLOR.inset});
    }
  }
`;
var SkeletonBlock = ({ width = "100%", height = 10, shape = "line" }) => _jsx(Block, { $width: width, $height: height, $shape: shape, "aria-hidden": "true", children: _jsx(Skeleton.Input, { active: true, block: true }) });
var Region = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ $gap }) => $gap}px;
  min-width: 0;
`;
var SkeletonRegion = ({ gap = 14, children }) => _jsx(Region, { $gap: gap, role: "status", "aria-label": "Loading", "aria-busy": "true", children });
var SkeletonCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 16px;
  background: ${COLOR.panel};
  border: 1px solid ${COLOR.line};
  border-radius: ${RADIUS.card};
`;
var SkeletonGrid = styled.div`
  display: grid;
  grid-template-columns: ${({ $cols }) => $cols};
  gap: 16px;
  align-items: start;
  @media (max-width: 900px) { grid-template-columns: minmax(0, 1fr); }
`;

// node_modules/@comobytes/agent-crew-ui/dist/components/BoardSkeleton.js
var Board = styled2.div`
  display: grid;
  grid-template-columns: repeat(${({ $count }) => $count}, minmax(180px, 1fr));
  gap: 10px;
  overflow: hidden;
`;
var Title = styled2.h3`
  margin: 0;
  font-size: 12px;
`;
var BoardSkeleton = ({ titles, columns = titles?.length ?? 3 }) => _jsx2(SkeletonRegion, { children: _jsx2(Board, { $count: columns, children: Array.from({ length: columns }, (_, i) => _jsxs(SkeletonCard, { children: [titles?.[i] ? _jsx2(Title, { children: titles[i] }) : _jsx2(SkeletonBlock, { width: 60 }), [0, 1, 2].map((card) => _jsxs(SkeletonCard, { children: [_jsx2(SkeletonBlock, { width: "90%" }), _jsx2(SkeletonBlock, { width: "50%" })] }, card))] }, i)) }) });

// node_modules/@comobytes/agent-crew-ui/dist/components/Chip.js
const __shared_react_jsx_runtime_11 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx3 } = __shared_react_jsx_runtime_11;
const __shared_styled_components_12 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { css, styled: styled3 } = __shared_styled_components_12;
var CHIP_TONES = {
  accent: { fg: COLOR.primary, bg: COLOR.tintAccentBg, line: COLOR.tintAccentLine },
  blue: { fg: COLOR.blue, bg: COLOR.tintBlueBg, line: COLOR.tintBlueLine },
  violet: { fg: COLOR.violet, bg: COLOR.tintVioletBg, line: COLOR.tintVioletLine },
  amber: { fg: COLOR.warn, bg: COLOR.tintAmberBg, line: COLOR.tintAmberLine },
  cyan: { fg: COLOR.link, bg: COLOR.tintCyanBg, line: COLOR.tintCyanLine },
  red: { fg: COLOR.bad, bg: COLOR.tintRedBg, line: COLOR.tintRedLine },
  internal: { fg: COLOR.tintInternalFg, bg: COLOR.tintInternalBg, line: COLOR.tintInternalLine },
  neutral: { fg: COLOR.text2, bg: COLOR.panelRaised, line: COLOR.lineStrong },
  muted: { fg: COLOR.muted, bg: COLOR.panel, line: COLOR.line }
};
var Box = styled3.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 6px;
  border-radius: ${RADIUS.chip};
  font-size: 11px;
  line-height: 18px;
  font-weight: 600;
  white-space: nowrap;
  ${({ $tone }) => {
  const t = CHIP_TONES[$tone];
  return css`color: ${t.fg}; background: ${t.bg}; border: 1px solid ${t.line};`;
}}
  ${({ $large }) => $large && css`height: 32px; padding: 0 12px; font-size: 14px; border-radius: ${RADIUS.control};`}
  a { color: inherit; }
`;
var Chip = ({ tone = "neutral", title, large = false, children }) => _jsx3(Box, { $tone: tone, $large: large, title, children });

// node_modules/@comobytes/agent-crew-ui/dist/components/InlineEmpty.js
const __shared_react_jsx_runtime_13 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx4 } = __shared_react_jsx_runtime_13;
const __shared_styled_components_14 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled: styled4 } = __shared_styled_components_14;
var Box2 = styled4.p`
  margin: 0;
  padding: 18px 14px;
  text-align: center;
  font-size: 12px;
  color: ${COLOR.muted};
  background: ${COLOR.inset};
  border: 1px dashed ${COLOR.lineStrong};
  border-radius: ${RADIUS.control};
`;
var InlineEmpty = ({ children }) => _jsx4(Box2, { children });

// src/TogglePills.tsx
const __shared_styled_components_15 = globalThis.__AGENT_CREW__.shared["styled-components"];
const styled5 = __shared_styled_components_15.default ?? __shared_styled_components_15;
const __shared_react_jsx_runtime_16 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx, jsxs } = __shared_react_jsx_runtime_16;
var Row = styled5.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;
var Pill = styled5.label`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid ${({ $on }) => $on ? "var(--ac-tintAccentLine)" : "var(--ac-lineStrong)"};
  border-radius: 999px;
  background: ${({ $on }) => $on ? "var(--ac-tintAccentBg)" : "transparent"};
  color: ${({ $on }) => $on ? "var(--ac-primary)" : "var(--ac-text2)"};
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  &:focus-within { outline: 2px solid var(--ac-primary); outline-offset: 2px; }
  & > input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
  & em { font-style: normal; color: var(--ac-muted); }
`;
var TogglePills = ({ label, options }) => /* @__PURE__ */ jsx(
  Row,
  {
    role: "group",
    "aria-label": label,
    children: options.map((o) => /* @__PURE__ */ jsxs(
      Pill,
      {
        $on: o.on,
        children: [
          /* @__PURE__ */ jsx(
            "input",
            {
              type: "checkbox",
              checked: o.on,
              onChange: o.onSelect
            }
          ),
          o.label,
          " ",
          o.count !== void 0 && /* @__PURE__ */ jsx("em", { children: o.count })
        ]
      },
      o.key
    ))
  }
);

// src/boardLoader.ts
var EMPTY = { states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null, refreshing: false };
function createBoardLoader(api, onChange, cache) {
  let state = EMPTY;
  let run = 0;
  let disposed = false;
  const set = (patch) => {
    state = { ...state, ...patch };
    if (!disposed) onChange(state);
  };
  const save = () => {
    const { team, states, selected, issues, prs, syncedAt } = state;
    if (team && selected && issues && syncedAt !== void 0) cache?.write(team, { states, selected, issues, prs, syncedAt });
  };
  async function loadIssues() {
    const mine = ++run;
    const { team, states } = state;
    if (!team) return;
    const qs = `team=${encodeURIComponent(team)}&states=${encodeURIComponent(states.map((s) => s.id).join(","))}`;
    set({ error: null, prsFailed: false, refreshing: true });
    let issues;
    try {
      issues = (await api(`/issues?${qs}`)).issues;
    } catch (e) {
      if (mine === run) set({ error: e.message, refreshing: false });
      return;
    }
    if (mine !== run) return;
    set({ issues, syncedAt: Date.now(), refreshing: false, ...issues.length ? {} : { prs: {} } });
    save();
    if (!issues.length) return;
    try {
      const { prs } = await api(`/prs?${qs}`);
      if (mine !== run) return;
      set({ prs });
      save();
    } catch {
      if (mine === run) set({ prs: {}, prsFailed: true });
    }
  }
  async function loadTeam(team, shown) {
    const mine = ++run;
    const keep = shown?.selected ?? null;
    set({
      team,
      states: keep ? shown.states : [],
      selected: keep,
      issues: shown?.issues ?? null,
      prs: shown?.prs ?? {},
      syncedAt: shown?.syncedAt,
      error: null,
      prsFailed: false,
      refreshing: true
    });
    let states;
    try {
      states = (await api(`/states?team=${encodeURIComponent(team)}`)).states;
    } catch (e) {
      if (mine === run) set({ error: e.message, refreshing: false });
      return;
    }
    if (mine !== run) return;
    set({ states, selected: state.selected ? state.selected.filter((id) => states.some((s) => s.id === id)) : toDefaultStateIds(states) });
    return loadIssues();
  }
  return {
    /** First show of a team: its cached list appears at once and is refreshed behind. */
    open: (team) => {
      disposed = false;
      return loadTeam(team, cache?.read(team) ?? null);
    },
    /** The user picked a team: starts from its default states. Also un-mutes a loader that React's StrictMode disposed. */
    selectTeam: (team) => {
      disposed = false;
      return loadTeam(team, null);
    },
    /** Reloads states and issues of the current team; the list and chips stay as they are. */
    refresh: () => state.team ? loadTeam(state.team, state) : Promise.resolve(),
    /** Only changes the filter; nothing is fetched. */
    setSelected(ids) {
      set({ selected: ids });
      save();
    },
    /** Drops pending answers and silences updates until `open` or `selectTeam` is called again. */
    dispose() {
      disposed = true;
      run++;
    }
  };
}

// src/triage.ts
var SOURCE_LABELS = { sentry: "Sentry", slack: "Slack", github: "GitHub", email: "email", linear: "created in Linear" };
var ms = (iso) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? void 0 : t;
};
var toWaitingSince = (i) => ms(i.startedTriageAt) ?? ms(i.createdAt);
function toSlaLevel(i, now) {
  const breach = ms(i.slaBreachesAt);
  if (breach === void 0) return "none";
  if (now >= breach) return "breached";
  const risk = [ms(i.slaMediumRiskAt), ms(i.slaHighRiskAt)].filter((t) => t !== void 0);
  return risk.some((t) => now >= t) ? "near" : "ok";
}
function toWaitingText(since, now) {
  if (since === void 0) return "";
  const m = Math.max(0, Math.floor((now - since) / 6e4));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 60 / 24)}d`;
}
var toSourceCounts = (issues) => Object.keys(SOURCE_LABELS).flatMap((source) => {
  const count = issues.filter((i) => i.source === source).length;
  return count ? [{ source, count }] : [];
});
var PRIORITY_RANK = { Urgent: 1, High: 2, Medium: 3, Low: 4, "No priority": 5 };
function toVisibleTriage(issues, source, sort) {
  const since = (i) => toWaitingSince(i) ?? Number.POSITIVE_INFINITY;
  const byPriority = (i) => PRIORITY_RANK[i.priority] ?? 5;
  return issues.filter((i) => source === null || i.source === source).sort((a, b) => sort === "newest" ? since(b) === since(a) ? 0 : since(b) - since(a) || 0 : sort === "priority" ? byPriority(a) - byPriority(b) || since(a) - since(b) : since(a) === since(b) ? 0 : since(a) < since(b) ? -1 : 1);
}
var countPastSla = (issues, now) => issues.filter((i) => toSlaLevel(i, now) === "breached").length;
function toSkillDraft(i, skill) {
  const draft = toDraftFromInternalIssue(i);
  return { ...draft, problem: `/${skill} ${i.key}

${draft.problem}` };
}
async function saveTriageHidden(pluginId, send = fetch) {
  const res = await send(`/api/plugins/${encodeURIComponent(pluginId)}/settings`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ showTriage: false }) });
  if (res.ok) return;
  const body = await res.json().catch(() => ({}));
  throw new Error(body.error || `Could not save the setting (HTTP ${res.status})`);
}
var VIEW_KEY = "linear.view";
var readView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === "triage" ? "triage" : "mine";
  } catch {
    return "mine";
  }
};
var saveView = (v) => {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
  }
};

// src/LinearBoard.tsx
const __shared_react_jsx_runtime_17 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { Fragment, jsx: jsx2, jsxs: jsxs2 } = __shared_react_jsx_runtime_17;
var PR_TONES = { open: "accent", draft: "neutral", merged: "violet", closed: "red" };
var COLUMN_TAG = { triage: "TRIAGE", backlog: "BACKLOG", unstarted: "UNSTARTED", started: "STARTED", completed: "COMPLETED", canceled: "CANCELED" };
var MUTED_DOT = "var(--ac-muted)";
var STATE_DOT = { triage: MUTED_DOT, backlog: MUTED_DOT, unstarted: "var(--ac-text)", started: "var(--ac-warn)", completed: "var(--ac-primary)", canceled: MUTED_DOT };
var Board2 = styled6.div`
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--ac-text);
  & * { font-family: inherit; }
`;
var Prompt = styled6.span`
  color: ${({ $warn }) => $warn ? "var(--ac-warn)" : "var(--ac-muted)"};
  font-size: 12px;
`;
var Subtitle = styled6(Prompt)`
  font-size: 13px;
`;
var TeamSelect = styled6(Select)`
  && { width: 220px; }
`;
var StateBar = styled6(Flex)`
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
  padding: 10px 14px;
  background: var(--ac-panel);
`;
var Dot = styled6.span`
  color: ${({ $type }) => STATE_DOT[$type] ?? MUTED_DOT};
`;
var Columns = styled6(Flex)`
  overflow-x: auto;
  padding-bottom: 8px;
`;
var Column = styled6.div`
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
  padding: 14px;
  background: var(--ac-inset);
  min-width: 272px;
  flex: 0 0 272px;
`;
var ColumnHeader = styled6.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  font-weight: 700;
  & small { color: var(--ac-muted); font-size: 10px; letter-spacing: .08em; font-weight: 400; }
`;
var Card = styled6.div`
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
  padding: 12px;
  background: var(--ac-panel);
  display: flex;
  flex-direction: column;
  gap: 8px;
  &:hover { border-color: var(--ac-lineStrong); }
`;
var Key = styled6.span`
  color: var(--ac-muted);
  font-size: 11px;
  & a { color: var(--ac-muted); }
  & a:hover { color: var(--ac-primary); }
`;
var IssueTitle = styled6.div`
  font-size: 13px;
  font-weight: 700;
  line-height: 1.35;
`;
var CardActions = styled6.div`
  border-top: 1px dashed var(--ac-line);
  padding-top: 8px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
`;
var IssueCard = ({ issue, prs, prsFailed, onStart }) => /* @__PURE__ */ jsxs2(Card, { children: [
  /* @__PURE__ */ jsxs2(
    Flex,
    {
      gap: 8,
      align: "center",
      justify: "space-between",
      children: [
        /* @__PURE__ */ jsxs2(Key, { children: [
          issue.url ? /* @__PURE__ */ jsx2(
            "a",
            {
              href: issue.url,
              target: "_blank",
              rel: "noreferrer",
              children: issue.key
            }
          ) : issue.key,
          issue.priority ? ` \xB7 ${issue.priority}` : ""
        ] }),
        issue.url && /* @__PURE__ */ jsx2(
          Key,
          {
            as: "a",
            href: issue.url,
            target: "_blank",
            rel: "noreferrer",
            "aria-label": `Open ${issue.key} in Linear`,
            children: "\u2197"
          }
        )
      ]
    }
  ),
  /* @__PURE__ */ jsx2(IssueTitle, { children: issue.title }),
  !!issue.labels?.length && /* @__PURE__ */ jsx2(
    Flex,
    {
      gap: 4,
      wrap: true,
      children: issue.labels.map((l) => /* @__PURE__ */ jsx2(
        Chip,
        {
          tone: "violet",
          children: l
        },
        l
      ))
    }
  ),
  (prs.length > 0 || prsFailed) && /* @__PURE__ */ jsxs2(
    Flex,
    {
      gap: 6,
      wrap: true,
      align: "center",
      children: [
        prs.map((pr) => /* @__PURE__ */ jsx2(
          "a",
          {
            href: pr.url,
            target: "_blank",
            rel: "noreferrer",
            children: /* @__PURE__ */ jsx2(Chip, { tone: pr.state ? PR_TONES[pr.state] : void 0, children: toPrText(pr) })
          },
          pr.url
        )),
        prsFailed && /* @__PURE__ */ jsx2(Key, { children: "PR links unavailable" })
      ]
    }
  ),
  /* @__PURE__ */ jsx2(CardActions, { children: /* @__PURE__ */ jsx2(
    Button,
    {
      size: "small",
      onClick: () => onStart(issue),
      children: "\u25B7 start task"
    }
  ) })
] });
var SLOW_MS = 1e4;
var LoadingBoard = ({ onRetry }) => {
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setSlow(false);
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [attempt]);
  const retry = () => {
    setAttempt((n) => n + 1);
    onRetry();
  };
  return /* @__PURE__ */ jsxs2(
    Flex,
    {
      vertical: true,
      gap: 12,
      children: [
        /* @__PURE__ */ jsx2(BoardSkeleton, {}),
        slow && /* @__PURE__ */ jsxs2(
          Flex,
          {
            gap: 10,
            align: "center",
            wrap: true,
            children: [
              /* @__PURE__ */ jsx2(Prompt, { $warn: true, children: "This is taking longer than 10 s." }),
              /* @__PURE__ */ jsx2(
                Button,
                {
                  size: "small",
                  onClick: retry,
                  children: "\u21BB retry"
                }
              )
            ]
          }
        )
      ]
    }
  );
};
var LinearBoard = ({ ctx, defaultTeam, teams, reloadKey, onRetryTeams, onCount }) => {
  const [board, setBoard] = useState({ states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null, refreshing: false });
  const [notice, setNotice] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [sort, setSort] = useState(readSort);
  const loader = useMemo(() => createBoardLoader((path) => ctx.api(path), setBoard, boardCache), [ctx]);
  const firstReload = useRef(reloadKey);
  const opened = useRef(void 0);
  useEffect(() => () => {
    opened.current = void 0;
    loader.dispose();
  }, [loader]);
  useEffect(() => {
    if (opened.current && teams.some((t) => t.key === opened.current)) return;
    const first = pickTeam(teams, readTeam(), defaultTeam);
    if (!first) return;
    opened.current = first;
    void loader.open(first);
  }, [loader, teams]);
  useEffect(() => {
    if (reloadKey !== firstReload.current) void loader.refresh();
  }, [loader, reloadKey]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 3e4);
    return () => clearInterval(id);
  }, []);
  const start = (issue) => {
    const draft = toDraftFromInternalIssue(issue);
    const open = ctx.newTask;
    if (open) {
      open(draft);
      return;
    }
    setPendingDraft(draft);
    setNotice(`Open New Task and choose linear: ${issue.key} is ready to load.`);
  };
  const { team, states, selected, issues, prs, prsFailed, error, refreshing, syncedAt } = board;
  const synced = syncedAt === void 0 ? "" : toWaitingText(syncedAt, Math.max(now, syncedAt));
  const retry = () => {
    if (team) void loader.refresh();
    else onRetryTeams();
  };
  const shown = issues ? filterByStates(issues, selected ?? []) : null;
  const count = shown?.length;
  useEffect(() => {
    onCount?.(count ?? null);
  }, [count, onCount]);
  const columns = shown ? groupIssuesByState(sortIssues(shown, sort), states, selected ?? []) : [];
  const teamName = teams.find((t) => t.key === team)?.name;
  const selectTeam = (k) => {
    saveTeam(k);
    opened.current = k;
    void loader.selectTeam(k);
  };
  const changeSort = (s) => {
    saveSort(s);
    setSort(s);
  };
  return /* @__PURE__ */ jsx2(Board2, { children: /* @__PURE__ */ jsxs2(
    Flex,
    {
      vertical: true,
      gap: 16,
      children: [
        /* @__PURE__ */ jsxs2(Subtitle, { children: [
          "my issues",
          count !== void 0 ? ` \xB7 ${count} issues \xB7 ${columns.length} states` : ""
        ] }),
        /* @__PURE__ */ jsxs2(
          Flex,
          {
            gap: 8,
            align: "center",
            wrap: true,
            justify: "flex-end",
            children: [
              /* @__PURE__ */ jsx2(
                TeamSelect,
                {
                  value: team,
                  onChange: selectTeam,
                  options: teams.map((t) => ({ value: t.key, label: `${t.key} \xB7 ${t.name}` })),
                  placeholder: "Team",
                  "aria-label": teamName ? `Team ${teamName}` : "Team"
                }
              ),
              synced && /* @__PURE__ */ jsxs2(Prompt, { "aria-live": "polite", children: [
                "synced ",
                synced === "just now" ? synced : `${synced} ago`,
                refreshing ? " \xB7 refreshing\u2026" : ""
              ] }),
              /* @__PURE__ */ jsx2(Button, { onClick: retry, children: "\u21BB refresh" })
            ]
          }
        ),
        /* @__PURE__ */ jsxs2(
          Flex,
          {
            gap: 8,
            align: "center",
            wrap: true,
            justify: "flex-end",
            role: "group",
            "aria-label": "Sort cards",
            children: [
              sort !== "updated" && !hasSortValues(shown ?? []) && /* @__PURE__ */ jsx2(Prompt, { $warn: true, children: "Linear\u2019s order is unavailable for some cards; try refresh" }),
              /* @__PURE__ */ jsx2(Prompt, { children: "sort" }),
              /* @__PURE__ */ jsx2(
                Segmented,
                {
                  value: sort,
                  onChange: changeSort,
                  options: SORTS.map((s) => ({ value: s, label: s === "updated" ? "last updated" : s }))
                }
              )
            ]
          }
        ),
        !!states.length && /* @__PURE__ */ jsxs2(
          StateBar,
          {
            gap: 8,
            wrap: true,
            align: "center",
            children: [
              /* @__PURE__ */ jsx2(Prompt, { children: "state" }),
              /* @__PURE__ */ jsx2(
                TogglePills,
                {
                  label: "Show states",
                  options: states.map((s) => {
                    const on = !!selected?.includes(s.id);
                    return {
                      key: s.id,
                      label: /* @__PURE__ */ jsxs2(Fragment, { children: [
                        /* @__PURE__ */ jsx2(Dot, { $type: s.type, children: "\u25CF" }),
                        s.name
                      ] }),
                      count: on ? columns.find((c) => c.id === s.id)?.issues.length : void 0,
                      on,
                      onSelect: () => void loader.setSelected((selected ?? []).filter((id) => id !== s.id).concat(on ? [] : [s.id]))
                    };
                  })
                }
              )
            ]
          }
        ),
        notice && /* @__PURE__ */ jsx2(
          Alert,
          {
            type: "info",
            showIcon: true,
            closable: true,
            message: notice,
            onClose: () => setNotice(null)
          }
        ),
        error && /* @__PURE__ */ jsx2(
          Alert,
          {
            type: "error",
            showIcon: true,
            message: error,
            action: /* @__PURE__ */ jsx2(
              Button,
              {
                size: "small",
                onClick: retry,
                children: "Retry"
              }
            )
          }
        ),
        !error && issues === null && /* @__PURE__ */ jsx2(
          LoadingBoard,
          {
            onRetry: retry
          }
        ),
        !error && count === 0 && !columns.length && /* @__PURE__ */ jsx2(InlineEmpty, { children: "No issues assigned to you in these states" }),
        !!columns.length && /* @__PURE__ */ jsx2(
          Columns,
          {
            gap: 14,
            align: "flex-start",
            children: columns.map((c) => /* @__PURE__ */ jsx2(Column, { children: /* @__PURE__ */ jsxs2(
              Flex,
              {
                vertical: true,
                gap: 10,
                children: [
                  /* @__PURE__ */ jsxs2(ColumnHeader, { children: [
                    /* @__PURE__ */ jsxs2("span", { children: [
                      /* @__PURE__ */ jsx2(Dot, { $type: c.type, children: "\u25CF" }),
                      " ",
                      c.title,
                      " ",
                      /* @__PURE__ */ jsx2(Key, { children: c.issues.length })
                    ] }),
                    /* @__PURE__ */ jsx2("small", { children: COLUMN_TAG[c.type] ?? "" })
                  ] }),
                  c.issues.map((i) => /* @__PURE__ */ jsx2(
                    IssueCard,
                    {
                      issue: i,
                      prs: prs[i.key] ?? [],
                      prsFailed,
                      onStart: start
                    },
                    i.key
                  ))
                ]
              }
            ) }, c.id))
          }
        )
      ]
    }
  ) });
};

// node_modules/@comobytes/agent-crew-ui/dist/components/PageHeader.js
const __shared_react_jsx_runtime_18 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx5, jsxs: _jsxs2 } = __shared_react_jsx_runtime_18;
const __shared_styled_components_19 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled: styled7 } = __shared_styled_components_19;
var Bar = styled7.header`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  font-family: ${MONO};
`;
var Titles = styled7.div`
  flex: 1;
  min-width: 240px;
`;
var Actions = styled7.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`;
var Prompt2 = styled7.div`
  font-size: 12px;
  color: ${COLOR.muted};
`;
var H1 = styled7.h1`
  margin: 4px 0 0;
  font-size: 28px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -1px;
  color: ${COLOR.text};
  & > span { color: ${COLOR.primary}; }
`;
var Description = styled7.p`
  margin: 4px 0 0;
  color: ${COLOR.text2};
`;
var PageHeader = ({ command, title, description, children }) => _jsxs2(Bar, { children: [_jsxs2(Titles, { children: [_jsxs2(Prompt2, { children: ["$ ", command] }), _jsxs2(H1, { children: [title, _jsx5("span", { "aria-hidden": "true", children: "." })] }), description && _jsx5(Description, { children: description })] }), children && _jsx5(Actions, { children })] });

// src/TriageView.tsx
const __shared_react_20 = globalThis.__AGENT_CREW__.shared["react"];
const { useCallback, useEffect: useEffect2, useMemo: useMemo2, useState: useState3 } = __shared_react_20;
const __shared_antd_21 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert3, Button: Button4, Dropdown, Empty, Flex: Flex3, Select: Select2, Skeleton: Skeleton2, Space, Typography } = __shared_antd_21;
const __shared_styled_components_22 = globalThis.__AGENT_CREW__.shared["styled-components"];
const styled14 = __shared_styled_components_22.default ?? __shared_styled_components_22;

// node_modules/@comobytes/agent-crew-ui/dist/components/FilterPills.js
const __shared_react_jsx_runtime_23 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx6, jsxs: _jsxs3 } = __shared_react_jsx_runtime_23;
const __shared_react_24 = globalThis.__AGENT_CREW__.shared["react"];
const { useId } = __shared_react_24;
const __shared_styled_components_25 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled: styled8 } = __shared_styled_components_25;
var Row2 = styled8.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;
var Option = styled8.label`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid ${({ $on }) => $on ? COLOR.primary : COLOR.lineStrong};
  border-radius: ${RADIUS.pill};
  background: ${({ $on }) => $on ? COLOR.tintAccentBg : "transparent"};
  color: ${({ $on }) => $on ? COLOR.primary : COLOR.text2};
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  &:hover { color: ${COLOR.primary}; }
  &:focus-within { outline: 2px solid ${COLOR.primary}; outline-offset: 2px; }
  /* The native radio stays for keyboard and screen readers, under the pill's own look. */
  & > input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
`;
var Count = styled8.span`
  color: ${({ $on }) => $on ? COLOR.primary : COLOR.muted};
`;
var FilterPills = ({ label, options, value, onChange, clearTo }) => {
  const name = useId();
  const clearIfActive = (v) => () => {
    if (clearTo !== void 0 && v === value)
      onChange(clearTo);
  };
  return _jsx6(Row2, { role: "radiogroup", "aria-label": label, children: options.map((o) => _jsxs3(Option, { $on: o.value === value, children: [_jsx6("input", { type: "radio", name, value: o.value, checked: o.value === value, onChange: () => onChange(o.value), onClick: clearIfActive(o.value) }), o.label, " ", o.count !== void 0 && _jsx6(Count, { $on: o.value === value, children: o.count })] }, o.value)) });
};

// node_modules/@comobytes/agent-crew-ui/dist/components/IconButton.js
const __shared_react_jsx_runtime_26 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx9 } = __shared_react_jsx_runtime_26;
const __shared_react_27 = globalThis.__AGENT_CREW__.shared["react"];
const { forwardRef: forwardRef2 } = __shared_react_27;
const __shared_styled_components_28 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled: styled11 } = __shared_styled_components_28;

// node_modules/@comobytes/agent-crew-ui/dist/components/Button.js
const __shared_react_jsx_runtime_29 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { Fragment: _Fragment, jsx: _jsx8, jsxs: _jsxs4 } = __shared_react_jsx_runtime_29;
const __shared_react_30 = globalThis.__AGENT_CREW__.shared["react"];
const { forwardRef } = __shared_react_30;
const __shared_antd_31 = globalThis.__AGENT_CREW__.shared["antd"];
const { Button: AntButton } = __shared_antd_31;
const __shared_styled_components_32 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { css: css2, styled: styled10 } = __shared_styled_components_32;

// node_modules/@comobytes/agent-crew-ui/dist/components/Kbd.js
const __shared_react_jsx_runtime_33 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx7 } = __shared_react_jsx_runtime_33;
const __shared_styled_components_34 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled: styled9 } = __shared_styled_components_34;
var Key2 = styled9.kbd`
  display: inline-block;
  padding: 0 4px;
  border: 1px solid currentColor;
  border-radius: ${RADIUS.chip};
  font: inherit;
  font-size: 10px;
  line-height: 14px;
`;
var Kbd = ({ children, className }) => _jsx7(Key2, { className, children });

// node_modules/@comobytes/agent-crew-ui/dist/components/Button.js
var tinted = (fg, bg, line) => css2`
  &.ant-btn.ant-btn:not(:disabled) { color: ${fg}; background: ${bg}; border-color: ${line}; }
  &.ant-btn.ant-btn:not(:disabled):hover { color: ${fg}; border-color: ${fg}; }
`;
var KINDS = {
  outline: tinted(COLOR.primary, "transparent", COLOR.primary),
  danger: tinted(COLOR.bad, COLOR.tintRedBg, COLOR.tintRedLine),
  amber: tinted(COLOR.warn, COLOR.tintAmberBg, COLOR.tintAmberLine),
  link: css2`&.ant-btn.ant-btn:not(:disabled) { color: ${COLOR.link}; }`
};
var Styled = styled10(AntButton)`
  ${({ $kind }) => KINDS[$kind]}
  &.ant-btn.ant-btn:focus-visible { outline: 2px solid ${COLOR.primary}; outline-offset: 2px; }
  ${({ $busy }) => $busy && css2`&.ant-btn.ant-btn { opacity: 0.6; cursor: progress; }`}
`;
var TYPE = { primary: "primary", link: "link", text: "text" };
var Button2 = forwardRef(({ kind = "default", shortcut, busy = false, onClick, children, ...rest }, ref) => {
  const handleClick = (e) => {
    if (busy) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };
  return _jsxs4(Styled, { ...rest, ref, type: TYPE[kind], autoInsertSpace: false, $kind: kind, $busy: busy, "aria-busy": busy || void 0, "aria-disabled": busy || void 0, onClick: handleClick, children: [children, shortcut && _jsxs4(_Fragment, { children: [" ", _jsx8(Kbd, { children: shortcut })] })] });
});
Button2.displayName = "Button";

// node_modules/@comobytes/agent-crew-ui/dist/components/IconButton.js
var Square = styled11(Button2)`
  &.ant-btn.ant-btn:not(:disabled) { ${({ $tone }) => $tone && `color: ${$tone === "accent" ? COLOR.primary : COLOR.bad};`} }
`;
var IconButton = forwardRef2(({ label, icon, size = 32, tone, ...rest }, ref) => _jsx9(Square, { ...rest, ref, size: size === 24 ? "small" : "middle", $tone: tone, icon, "aria-label": label }));
IconButton.displayName = "IconButton";

// src/TriageOff.tsx
const __shared_react_35 = globalThis.__AGENT_CREW__.shared["react"];
const { useState: useState2 } = __shared_react_35;
const __shared_antd_36 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert2, Button: Button3, Flex: Flex2 } = __shared_antd_36;

// node_modules/@comobytes/agent-crew-ui/dist/components/ButtonGroup.js
const __shared_styled_components_37 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled: styled12 } = __shared_styled_components_37;
var ButtonGroup = styled12.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`;

// node_modules/@comobytes/agent-crew-ui/dist/components/EmptyState.js
const __shared_react_jsx_runtime_38 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: _jsx10, jsxs: _jsxs5 } = __shared_react_jsx_runtime_38;
const __shared_styled_components_39 = globalThis.__AGENT_CREW__.shared["styled-components"];
const { styled: styled13 } = __shared_styled_components_39;
var Box3 = styled13.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 32px 16px;
  border: 1px dashed ${COLOR.lineStrong};
  border-radius: ${RADIUS.modal};
  text-align: center;
`;
var Icon = styled13.div`
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border: 1px dashed ${COLOR.primary};
  border-radius: ${RADIUS.modal};
  color: ${COLOR.primary};
  font-size: 18px;
`;
var Command = styled13.div`
  font: 12px ${MONO};
  color: ${COLOR.muted};
  overflow-wrap: anywhere;
`;
var Title2 = styled13.h2`
  margin: 0;
  color: ${COLOR.text};
  font: 700 15px ${MONO};
`;
var Help = styled13.p`
  max-width: 46ch;
  margin: 0;
  font-size: 12px;
  color: ${COLOR.text2};
`;
var EmptyState = ({ title, help, action, icon, command }) => _jsxs5(Box3, { children: [icon && _jsx10(Icon, { "aria-hidden": "true", children: icon }), command && _jsxs5(Command, { children: ["$ ", command] }), _jsx10(Title2, { children: title }), _jsx10(Help, { children: help }), action] });

// src/TriageOff.tsx
const __shared_react_jsx_runtime_40 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx3, jsxs: jsxs3 } = __shared_react_jsx_runtime_40;
var Icon2 = () => /* @__PURE__ */ jsxs3(
  "svg",
  {
    width: "24",
    height: "24",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "var(--ac-warn)",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
    children: [
      /* @__PURE__ */ jsx3(
        "circle",
        {
          cx: "12",
          cy: "12",
          r: "10"
        }
      ),
      /* @__PURE__ */ jsx3("path", { d: "M6 12h3l2-4 2 8 2-4h3" })
    ]
  }
);
var TriageOff = ({ teamName, settingsUrl, onHide }) => {
  const [saving, setSaving] = useState2(false);
  const [error, setError] = useState2(null);
  const hide = async () => {
    setSaving(true);
    setError(null);
    try {
      await onHide();
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };
  return /* @__PURE__ */ jsxs3(
    Flex2,
    {
      vertical: true,
      gap: 12,
      children: [
        /* @__PURE__ */ jsx3(
          EmptyState,
          {
            icon: /* @__PURE__ */ jsx3(Icon2, {}),
            title: `Triage is off for ${teamName}`,
            help: "Turn it on in Linear (team settings \u2192 Triage) and new issues from Slack, Sentry or email will wait here for someone to look at them.",
            action: /* @__PURE__ */ jsxs3(ButtonGroup, { children: [
              settingsUrl && /* @__PURE__ */ jsx3(
                Button3,
                {
                  href: settingsUrl,
                  target: "_blank",
                  rel: "noreferrer",
                  children: "open team settings \u2197"
                }
              ),
              /* @__PURE__ */ jsx3(
                Button3,
                {
                  loading: saving,
                  onClick: () => void hide(),
                  children: "hide the triage view"
                }
              )
            ] })
          }
        ),
        error && /* @__PURE__ */ jsx3(
          Alert2,
          {
            type: "error",
            showIcon: true,
            message: error
          }
        )
      ]
    }
  );
};

// src/TriageView.tsx
const __shared_react_jsx_runtime_41 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { Fragment: Fragment2, jsx: jsx4, jsxs: jsxs4 } = __shared_react_jsx_runtime_41;
var SLA_COLOR = { none: void 0, ok: void 0, near: "var(--ac-warn)", breached: "var(--ac-bad)" };
var RowBox = styled14(Flex3)`
  padding: 8px;
  cursor: pointer;
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
  background: ${({ $selected }) => $selected ? "rgba(128,128,128,.12)" : "transparent"};
`;
var RowText = styled14(Flex3)`
  flex: 1;
  min-width: 0;
`;
var SmallText = styled14(Typography.Text)`
  && { font-size: 12px; }
`;
var Waiting = styled14.span`
  color: ${({ $level }) => SLA_COLOR[$level] ?? "inherit"};
  font-size: 12px;
`;
var SmallLink = styled14.a`
  font-size: 12px;
`;
var DetailBox = styled14(Flex3)`
  flex: 0 0 340px;
  min-width: 0;
`;
var DetailTitle = styled14(Typography.Title)`
  && { margin: 0; }
`;
var Description2 = styled14(Typography.Paragraph)`
  && { white-space: pre-wrap; margin: 0; }
`;
var TeamSelect2 = styled14(Select2)`
  && { width: 220px; }
`;
var List = styled14(Flex3)`
  flex: 1;
  min-width: 280px;
`;
var Row3 = ({ issue, now, selected, ctx, onSelect, onRun }) => {
  const level = toSlaLevel(issue, now);
  const waiting = toWaitingText(toWaitingSince(issue), now);
  return /* @__PURE__ */ jsxs4(
    RowBox,
    {
      gap: 12,
      align: "flex-start",
      onClick: onSelect,
      $selected: selected,
      children: [
        /* @__PURE__ */ jsxs4(
          RowText,
          {
            vertical: true,
            gap: 2,
            children: [
              /* @__PURE__ */ jsxs4(
                Flex3,
                {
                  gap: 8,
                  wrap: true,
                  align: "center",
                  children: [
                    /* @__PURE__ */ jsx4(Typography.Text, { type: "secondary", children: issue.priority }),
                    /* @__PURE__ */ jsx4("b", { children: issue.key }),
                    /* @__PURE__ */ jsx4("span", { children: issue.title })
                  ]
                }
              ),
              /* @__PURE__ */ jsxs4(SmallText, { type: "secondary", children: [
                "via ",
                SOURCE_LABELS[issue.source],
                issue.sourceDetail ? ` \xB7 ${issue.sourceDetail}` : "",
                issue.reporter ? ` \xB7 ${issue.reporter}` : ""
              ] })
            ]
          }
        ),
        /* @__PURE__ */ jsxs4(
          Flex3,
          {
            vertical: true,
            gap: 4,
            align: "flex-end",
            onClick: (e) => e.stopPropagation(),
            children: [
              /* @__PURE__ */ jsxs4(Waiting, { $level: level, children: [
                level === "breached" ? "\u2691 " : "",
                waiting
              ] }),
              /* @__PURE__ */ jsxs4(Space.Compact, { children: [
                /* @__PURE__ */ jsx4(
                  Button4,
                  {
                    size: "small",
                    onClick: onRun,
                    children: "\u26A1 triage"
                  }
                ),
                /* @__PURE__ */ jsx4(
                  Dropdown,
                  {
                    trigger: ["click"],
                    menu: { items: [{ key: "task", label: "start a task instead" }], onClick: () => ctx.newTask?.(toDraftFromInternalIssue(issue)) },
                    children: /* @__PURE__ */ jsx4(
                      IconButton,
                      {
                        size: 24,
                        label: `More actions for ${issue.key}`,
                        icon: /* @__PURE__ */ jsx4("span", { "aria-hidden": "true", children: "\u25BE" })
                      }
                    )
                  }
                )
              ] }),
              issue.url && /* @__PURE__ */ jsx4(
                SmallLink,
                {
                  href: issue.url,
                  target: "_blank",
                  rel: "noreferrer",
                  children: "accept in Linear \u2197"
                }
              )
            ]
          }
        )
      ]
    }
  );
};
var Detail = ({ issue, ctx }) => /* @__PURE__ */ jsxs4(
  DetailBox,
  {
    vertical: true,
    gap: 8,
    children: [
      /* @__PURE__ */ jsxs4(DetailTitle, { level: 5, children: [
        issue.key,
        " \xB7 ",
        issue.title
      ] }),
      /* @__PURE__ */ jsxs4(Typography.Text, { type: "secondary", children: [
        "via ",
        SOURCE_LABELS[issue.source],
        issue.reporter ? ` \xB7 ${issue.reporter}` : "",
        " \xB7 waiting ",
        toWaitingText(toWaitingSince(issue), Date.now())
      ] }),
      issue.description && /* @__PURE__ */ jsx4(Description2, { children: issue.description }),
      /* @__PURE__ */ jsxs4(
        Flex3,
        {
          gap: 8,
          wrap: true,
          children: [
            /* @__PURE__ */ jsx4(
              Button4,
              {
                size: "small",
                type: "primary",
                disabled: !ctx.newTask,
                onClick: () => ctx.newTask?.(toDraftFromInternalIssue(issue)),
                children: "Start task"
              }
            ),
            issue.url && /* @__PURE__ */ jsx4(
              Button4,
              {
                size: "small",
                href: issue.url,
                target: "_blank",
                children: "accept in Linear \u2197"
              }
            )
          ]
        }
      ),
      /* @__PURE__ */ jsx4(SmallText, { type: "secondary", children: "The plugin is read-only: accept, decline, assign and merge happen in Linear." })
    ]
  }
);
var TriageView = ({ ctx, teams, defaultTeam, skill, reloadKey, onCount, onHide }) => {
  const [team, setTeam] = useState3(() => pickTeam(teams, readTeam(), defaultTeam));
  const [data, setData] = useState3(null);
  const [error, setError] = useState3(null);
  const [source, setSource] = useState3(null);
  const [sort, setSort] = useState3("oldest");
  const [selected, setSelected] = useState3(null);
  const [notice, setNotice] = useState3(null);
  const [now, setNow] = useState3(() => Date.now());
  const load = useCallback(async () => {
    if (!team) return;
    setData(null);
    setError(null);
    try {
      const out = await ctx.api(`/triage?team=${encodeURIComponent(team)}`);
      setData(out);
      onCount(out.triageEnabled ? out.issues.length : null);
    } catch (e) {
      setError(e.message);
    }
  }, [ctx, team, onCount]);
  useEffect2(() => {
    void load();
  }, [load, reloadKey]);
  useEffect2(() => {
    const id = setInterval(() => setNow(Date.now()), 15e3);
    return () => clearInterval(id);
  }, []);
  const run = (issue) => {
    if (ctx.newTask) ctx.newTask(toSkillDraft(issue, skill));
    else setNotice("This version of Agent Crew cannot open New Task from a plugin tab. Update the app.");
  };
  const issues = data?.issues ?? [];
  const visible = useMemo2(() => toVisibleTriage([...issues], source, sort), [issues, source, sort]);
  const current = issues.find((i) => i.key === selected);
  const past = countPastSla(issues, now);
  const selectTeam = (k) => {
    saveTeam(k);
    setTeam(k);
    setSource(null);
    setSelected(null);
  };
  return /* @__PURE__ */ jsxs4(
    Flex3,
    {
      vertical: true,
      gap: 12,
      children: [
        /* @__PURE__ */ jsxs4(
          Flex3,
          {
            gap: 8,
            align: "center",
            wrap: true,
            children: [
              /* @__PURE__ */ jsxs4(
                Typography.Text,
                {
                  type: "secondary",
                  code: true,
                  children: [
                    "$ linear issues --team ",
                    team ?? "",
                    " --state triage"
                  ]
                }
              ),
              /* @__PURE__ */ jsx4(
                TeamSelect2,
                {
                  value: team,
                  onChange: selectTeam,
                  options: teams.map((t) => ({ value: t.key, label: `${t.key} \xB7 ${t.name}` }))
                }
              ),
              /* @__PURE__ */ jsx4(
                Button4,
                {
                  size: "small",
                  onClick: () => void load(),
                  children: "Refresh"
                }
              )
            ]
          }
        ),
        notice && /* @__PURE__ */ jsx4(
          Alert3,
          {
            type: "info",
            showIcon: true,
            closable: true,
            message: notice,
            onClose: () => setNotice(null)
          }
        ),
        error && /* @__PURE__ */ jsx4(
          Alert3,
          {
            type: "error",
            showIcon: true,
            message: error,
            action: /* @__PURE__ */ jsx4(
              Button4,
              {
                size: "small",
                onClick: () => void load(),
                children: "Retry"
              }
            )
          }
        ),
        !error && !data && /* @__PURE__ */ jsx4(Skeleton2, { active: true }),
        data && !data.triageEnabled && /* @__PURE__ */ jsx4(
          TriageOff,
          {
            teamName: teams.find((t) => t.key === team)?.name ?? team ?? "",
            settingsUrl: data.settingsUrl,
            onHide
          }
        ),
        data?.triageEnabled && (issues.length === 0 ? /* @__PURE__ */ jsx4(Empty, { description: "Nothing waiting in triage" }) : /* @__PURE__ */ jsxs4(Fragment2, { children: [
          /* @__PURE__ */ jsx4(
            Alert3,
            {
              type: "warning",
              showIcon: true,
              message: `${issues.length} issue${issues.length === 1 ? "" : "s"} waiting in ${team}'s triage${past ? ` \xB7 ${past} past its SLA` : ""}`,
              description: "Triage holds new issues from Slack, Sentry, GitHub and email until someone accepts or declines them in Linear."
            }
          ),
          /* @__PURE__ */ jsxs4(
            Flex3,
            {
              gap: 6,
              wrap: true,
              align: "center",
              children: [
                /* @__PURE__ */ jsx4(
                  FilterPills,
                  {
                    label: "Show sources",
                    value: source ?? "all",
                    onChange: (v) => setSource(v === "all" ? null : v),
                    options: [
                      { value: "all", label: "all", count: issues.length },
                      ...toSourceCounts(issues).map((c) => ({ value: c.source, label: SOURCE_LABELS[c.source], count: c.count }))
                    ]
                  }
                ),
                /* @__PURE__ */ jsx4(
                  Select2,
                  {
                    size: "small",
                    value: sort,
                    onChange: setSort,
                    options: [{ value: "oldest", label: "oldest first" }, { value: "newest", label: "newest first" }, { value: "priority", label: "priority" }]
                  }
                ),
                /* @__PURE__ */ jsx4(SmallText, { type: "secondary", children: "\u{1F512} everyone's \xB7 not only mine" })
              ]
            }
          ),
          /* @__PURE__ */ jsxs4(
            Flex3,
            {
              gap: 12,
              align: "flex-start",
              wrap: true,
              children: [
                /* @__PURE__ */ jsx4(
                  List,
                  {
                    vertical: true,
                    gap: 8,
                    children: visible.map((i) => /* @__PURE__ */ jsx4(
                      Row3,
                      {
                        issue: i,
                        now,
                        selected: i.key === selected,
                        ctx,
                        onSelect: () => setSelected(i.key),
                        onRun: () => run(i)
                      },
                      i.key
                    ))
                  }
                ),
                current && /* @__PURE__ */ jsx4(
                  Detail,
                  {
                    issue: current,
                    ctx
                  }
                )
              ]
            }
          )
        ] }))
      ]
    }
  );
};

// src/web.tsx
const __shared_react_jsx_runtime_42 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx5, jsxs: jsxs5 } = __shared_react_jsx_runtime_42;
var LinkedRow = styled15(Flex4)`
  margin-bottom: 12px;
`;
var Picker = styled15.div`
  margin-bottom: 12px;
`;
var TicketInput = styled15(AutoComplete)`
  && { flex: 1; }
`;
var ViewSwitch = styled15(Segmented2)`
  && { align-self: flex-start; }
`;
var TriageCount = styled15.span`
  color: ${({ $waiting }) => $waiting ? "var(--ac-warn)" : "inherit"};
`;
var NewTask = ({ ctx, open, linked, onPick, onClear }) => {
  const [status, setStatus] = useState4(null);
  const [issues, setIssues] = useState4([]);
  const [text, setText] = useState4("");
  const [busy, setBusy] = useState4(false);
  const [error, setError] = useState4(null);
  useEffect3(() => {
    if (!open) return;
    const waiting = takePendingDraft();
    if (waiting) onPick(waiting);
    setError(null);
    ctx.api("/status").then(async (s) => {
      setStatus(s);
      if (s.configured) setIssues((await ctx.api("/issues").catch((e) => {
        setError(e.message);
        return { issues: [] };
      })).issues);
    }).catch((e) => setStatus({ configured: false, error: e.message }));
  }, [open, ctx]);
  const load = async (value) => {
    setBusy(true);
    setError(null);
    try {
      const { issue } = await ctx.api(`/issue?key=${encodeURIComponent(value)}`);
      onPick({ title: `${issue.key}: ${issue.title}`, problem: toProblemFromInternalIssue(issue), link: { label: issue.key, url: issue.url } });
      setText("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (!status) return null;
  if (!status.configured) return /* @__PURE__ */ jsxs5(Typography2.Paragraph, { type: "secondary", children: [
    "Linear: ",
    status.error ?? "not set up"
  ] });
  if (linked) return /* @__PURE__ */ jsxs5(
    LinkedRow,
    {
      gap: 8,
      align: "center",
      children: [
        /* @__PURE__ */ jsx5(Typography2.Text, { type: "secondary", children: "Linked to Linear ticket" }),
        /* @__PURE__ */ jsx5(
          Tag,
          {
            closable: true,
            onClose: onClear,
            children: linked
          }
        )
      ]
    }
  );
  return /* @__PURE__ */ jsxs5(Picker, { children: [
    /* @__PURE__ */ jsxs5(Flex4, { gap: 8, children: [
      /* @__PURE__ */ jsx5(
        TicketInput,
        {
          value: text,
          onChange: setText,
          onSelect: (v) => void load(v),
          options: issues.map((i) => ({ value: i.key, label: `${i.key} \xB7 ${i.title} (${i.status})` })),
          placeholder: "Start from a Linear ticket: pick one of yours or paste ENG-123 / its URL",
          filterOption: (input, o) => String(o?.label ?? "").toLowerCase().includes(input.toLowerCase()),
          disabled: busy,
          popupMatchSelectWidth: true
        }
      ),
      /* @__PURE__ */ jsx5(
        Button5,
        {
          loading: busy,
          disabled: !text.trim(),
          onClick: () => void load(text.trim()),
          children: "Load"
        }
      )
    ] }),
    error && /* @__PURE__ */ jsx5(Typography2.Text, { type: "secondary", children: error })
  ] });
};
var Tab = ({ ctx }) => {
  const [cached] = useState4(readTabCache);
  const [status, setStatus] = useState4(null);
  const [teams, setTeams] = useState4(cached?.teams ?? []);
  const [teamsLoaded, setTeamsLoaded] = useState4(false);
  const [defaultTeam, setDefaultTeam] = useState4(cached?.defaultTeam);
  const [reload, setReload] = useState4(0);
  const [teamsError, setTeamsError] = useState4(null);
  const latest = useRef2(0);
  const [view, setView] = useState4(readView);
  const [config, setConfig] = useState4(cached?.config ?? { defaultTriageSkill: "triage-investigation", showTriage: true });
  const [mineCount, setMineCount] = useState4(null);
  const [triageCount, setTriageCount] = useState4(null);
  const choose = useCallback2((v) => {
    setView(v);
    saveView(v);
  }, []);
  const hideTriage = useCallback2(async () => {
    await saveTriageHidden(ctx.id);
    setConfig((c) => ({ ...c, showTriage: false }));
    const kept = readTabCache();
    if (kept?.config) saveTabCache({ ...kept, config: { ...kept.config, showTriage: false } });
    choose("mine");
  }, [ctx, choose]);
  useEffect3(() => {
    let armed = 0;
    const onKey = (e) => {
      const el = e.target;
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === "g") {
        armed = Date.now();
        return;
      }
      if (Date.now() - armed < 1500 && (e.key === "m" || e.key === "t")) {
        choose(e.key === "m" ? "mine" : "triage");
        armed = 0;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose]);
  const refresh = useCallback2(async (reloadViews = true) => {
    const mine = ++latest.current;
    const reloadNow = () => {
      if (reloadViews) setReload((n) => n + 1);
    };
    const s = await ctx.api("/status").catch((e) => ({ configured: false, error: e.message }));
    if (mine !== latest.current) return;
    setStatus(s);
    if (!s.configured) {
      if (/api key/i.test(s.error ?? "")) {
        clearCache();
        setTeams([]);
      } else reloadNow();
      return;
    }
    let t;
    try {
      t = await ctx.api("/teams");
    } catch (e) {
      if (mine !== latest.current) return;
      setTeamsError(e.message);
      reloadNow();
      return;
    }
    if (mine !== latest.current) return;
    setTeamsError(null);
    setTeams(t.teams);
    setTeamsLoaded(true);
    setDefaultTeam(t.defaultTeam);
    reloadNow();
    const remember = (c) => saveTabCache({ teams: t.teams, defaultTeam: t.defaultTeam, config: c });
    remember(readTabCache()?.config);
    ctx.api("/config").then((c) => {
      setConfig(c);
      remember(c);
    }).catch(() => void 0);
    const first = pickTeam(t.teams, readTeam(), t.defaultTeam);
    if (first) ctx.api(`/triage?team=${encodeURIComponent(first)}`).then((o) => setTriageCount(o.triageEnabled ? o.issues.length : null)).catch(() => setTriageCount(null));
  }, [ctx]);
  useEffect3(() => {
    void refresh(false);
    return ctx.on("created", () => void refresh());
  }, [ctx, refresh]);
  const retryTeams = () => {
    setTeamsError(null);
    void refresh();
  };
  const head = {
    command: "agent-crew --plugin --linear",
    title: "Linear",
    description: "Your tickets and the triage queue, each one click from a task."
  };
  if (status && !status.configured && !teams.length) return /* @__PURE__ */ jsxs5(
    Flex4,
    {
      vertical: true,
      gap: 12,
      children: [
        /* @__PURE__ */ jsx5(PageHeader, { ...head }),
        /* @__PURE__ */ jsx5(Card2, { size: "small", children: /* @__PURE__ */ jsx5(Typography2.Text, { type: "secondary", children: status.error ?? "Not set up" }) })
      ]
    }
  );
  const retryButton = /* @__PURE__ */ jsx5(
    Button5,
    {
      size: "small",
      onClick: retryTeams,
      children: "Retry"
    }
  );
  const myLabel = `my issues${mineCount === null ? "" : ` \xB7 ${mineCount}`}`;
  const triageLabel = /* @__PURE__ */ jsxs5("span", { children: [
    "triage",
    triageCount === null ? "" : /* @__PURE__ */ jsxs5(TriageCount, { $waiting: triageCount > 0, children: [
      " \xB7 ",
      triageCount
    ] })
  ] });
  const toView = () => {
    if (!config.showTriage || view !== "triage") return /* @__PURE__ */ jsx5(
      LinearBoard,
      {
        ctx,
        teams,
        defaultTeam,
        reloadKey: reload,
        onRetryTeams: () => void refresh(),
        onCount: setMineCount
      }
    );
    if (!teams.length) return /* @__PURE__ */ jsx5(Skeleton3, { active: true });
    return /* @__PURE__ */ jsx5(
      TriageView,
      {
        ctx,
        teams,
        defaultTeam,
        skill: config.defaultTriageSkill,
        reloadKey: reload,
        onCount: setTriageCount,
        onHide: hideTriage
      }
    );
  };
  const toBody = () => {
    if (teamsError && !teams.length) return /* @__PURE__ */ jsx5(
      Alert4,
      {
        type: "error",
        showIcon: true,
        message: teamsError,
        action: retryButton
      }
    );
    if (!teams.length && teamsLoaded) return /* @__PURE__ */ jsx5(Typography2.Text, { type: "secondary", children: "No teams found in this workspace." });
    return /* @__PURE__ */ jsxs5(
      Flex4,
      {
        vertical: true,
        gap: 12,
        children: [
          config.showTriage && /* @__PURE__ */ jsx5(
            ViewSwitch,
            {
              value: view,
              onChange: choose,
              options: [{ value: "mine", label: myLabel }, { value: "triage", label: triageLabel }]
            }
          ),
          toView()
        ]
      }
    );
  };
  return /* @__PURE__ */ jsxs5(
    Flex4,
    {
      vertical: true,
      gap: 12,
      children: [
        /* @__PURE__ */ jsx5(PageHeader, { ...head, children: /* @__PURE__ */ jsx5(
          Button5,
          {
            size: "large",
            onClick: () => void refresh(),
            children: "refresh"
          }
        ) }),
        toBody()
      ]
    }
  );
};
var web_default = defineWebPlugin({ Tab, NewTask });
export {
  web_default as default
};
