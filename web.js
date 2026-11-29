// src/web.tsx
const __shared_react_0 = globalThis.__AGENT_CREW__.shared["react"];
const { useCallback: useCallback2, useEffect: useEffect3, useRef: useRef2, useState: useState4 } = __shared_react_0;
const __shared_antd_1 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert4, AutoComplete, Button: Button5, Card, Flex: Flex4, Segmented: Segmented2, Skeleton: Skeleton3, Tag, Typography: Typography3 } = __shared_antd_1;

// node_modules/@comobytes/agent-crew-sdk/dist/web.js
var defineWebPlugin = (definition) => definition;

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
const __shared_react_2 = globalThis.__AGENT_CREW__.shared["react"];
const { useEffect, useMemo, useRef, useState } = __shared_react_2;
const __shared_antd_3 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert, Button, Empty, Flex, Segmented, Select, Skeleton } = __shared_antd_3;

// src/Chip.tsx
const __shared_react_jsx_runtime_4 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx } = __shared_react_jsx_runtime_4;
var tint = (name, fg) => ({ fg: `var(--ac-${fg})`, bg: `var(--ac-tint${name}Bg)`, line: `var(--ac-tint${name}Line)` });
var TONES = {
  accent: tint("Accent", "primary"),
  violet: tint("Violet", "violet"),
  amber: tint("Amber", "warn"),
  // The palette has no red tint pair, so it is mixed the way the others are: 12% fill, 25% border.
  red: { fg: "var(--ac-bad)", bg: "color-mix(in srgb, var(--ac-bad) 12%, var(--ac-panel))", line: "color-mix(in srgb, var(--ac-bad) 25%, var(--ac-panel))" },
  neutral: { fg: "var(--ac-text2)", bg: "var(--ac-panelRaised)", line: "var(--ac-lineStrong)" }
};
var toStyle = (tone) => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  padding: "1px 6px",
  fontSize: 11,
  fontWeight: 600,
  lineHeight: "18px",
  whiteSpace: "nowrap",
  border: `1px solid ${TONES[tone].line}`,
  borderRadius: "var(--ac-radius-chip, 3px)",
  background: TONES[tone].bg,
  color: TONES[tone].fg
});
var Chip = ({ tone = "neutral", title, children }) => /* @__PURE__ */ jsx("span", { style: toStyle(tone), title, children });

// src/FilterPills.tsx
const __shared_react_5 = globalThis.__AGENT_CREW__.shared["react"];
const { useId } = __shared_react_5;
const __shared_react_jsx_runtime_6 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx2, jsxs } = __shared_react_jsx_runtime_6;
var CSS = `
.ac-pills{display:flex;flex-wrap:wrap;gap:8px}
.ac-pill{position:relative;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid var(--ac-lineStrong);border-radius:999px;color:var(--ac-text2);font-size:12px;white-space:nowrap;cursor:pointer}
.ac-pill.on{border-color:var(--ac-tintAccentLine);background:var(--ac-tintAccentBg);color:var(--ac-primary)}
.ac-pill:focus-within{outline:2px solid var(--ac-primary);outline-offset:2px}
.ac-pill input{position:absolute;inset:0;margin:0;opacity:0;cursor:pointer}
.ac-pill em{font-style:normal;color:var(--ac-muted)}
`;
var FilterPills = ({ label, options, multiple = false }) => {
  const name = useId();
  return /* @__PURE__ */ jsxs("div", { className: "ac-pills", role: multiple ? "group" : "radiogroup", "aria-label": label, children: [
    /* @__PURE__ */ jsx2("style", { children: CSS }),
    options.map((o) => /* @__PURE__ */ jsxs("label", { className: `ac-pill${o.on ? " on" : ""}`, children: [
      /* @__PURE__ */ jsx2("input", { type: multiple ? "checkbox" : "radio", name, checked: o.on, onChange: o.onSelect }),
      o.label,
      " ",
      o.count !== void 0 && /* @__PURE__ */ jsx2("em", { children: o.count })
    ] }, o.key))
  ] });
};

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
const __shared_react_jsx_runtime_7 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { Fragment, jsx: jsx3, jsxs: jsxs2 } = __shared_react_jsx_runtime_7;
var PR_TONES = { open: "accent", draft: "neutral", merged: "violet", closed: "red" };
var CSS2 = `
.lb{--lb-bg:var(--ac-inset);--lb-card:var(--ac-panel);--lb-line:var(--ac-line);--lb-fg:var(--ac-text);--lb-dim:var(--ac-muted);--lb-accent:var(--ac-primary);--lb-warn:var(--ac-warn);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--lb-fg)}
.lb *{font-family:inherit}
.lb-prompt{color:var(--lb-dim);font-size:12px}
.lb-prompt b{color:var(--lb-fg);font-weight:400}
.lb-title{font-size:30px;font-weight:700;margin:0;line-height:1.1}
.lb-title i{color:var(--lb-accent);font-style:normal}
.lb-bar{border:1px solid var(--lb-line);border-radius:var(--ac-radius-card,8px);padding:10px 14px;background:var(--lb-card)}
.lb-col{border:1px solid var(--lb-line);border-radius:var(--ac-radius-card,8px);padding:14px;background:var(--lb-bg);min-width:272px;flex:0 0 272px}
.lb-col-h{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700}
.lb-col-h small{color:var(--lb-dim);font-size:10px;letter-spacing:.08em;font-weight:400}
.lb-card{border:1px solid var(--lb-line);border-radius:var(--ac-radius-card,8px);padding:12px;background:var(--lb-card);display:flex;flex-direction:column;gap:8px}
.lb-card:hover{border-color:var(--ac-lineStrong)}
.lb-key{color:var(--lb-dim);font-size:11px}
.lb-key a{color:var(--lb-dim)}
.lb-key a:hover{color:var(--lb-accent)}
.lb-issue-title{font-size:13px;font-weight:700;line-height:1.35}
.lb-sep{border-top:1px dashed var(--lb-line);padding-top:8px;display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
`;
var COLUMN_TAG = { triage: "TRIAGE", backlog: "BACKLOG", unstarted: "UNSTARTED", started: "STARTED", completed: "COMPLETED", canceled: "CANCELED" };
var MUTED_DOT = "var(--ac-muted)";
var STATE_DOT = { triage: MUTED_DOT, backlog: MUTED_DOT, unstarted: "var(--ac-text)", started: "var(--ac-warn)", completed: "var(--ac-primary)", canceled: MUTED_DOT };
var IssueCard = ({ issue, prs, prsFailed, onStart }) => /* @__PURE__ */ jsxs2("div", { className: "lb-card", children: [
  /* @__PURE__ */ jsxs2(Flex, { gap: 8, align: "center", justify: "space-between", children: [
    /* @__PURE__ */ jsxs2("span", { className: "lb-key", children: [
      issue.url ? /* @__PURE__ */ jsx3("a", { href: issue.url, target: "_blank", rel: "noreferrer", children: issue.key }) : issue.key,
      issue.priority ? ` \xB7 ${issue.priority}` : ""
    ] }),
    issue.url && /* @__PURE__ */ jsx3("a", { className: "lb-key", href: issue.url, target: "_blank", rel: "noreferrer", "aria-label": `Open ${issue.key} in Linear`, children: "\u2197" })
  ] }),
  /* @__PURE__ */ jsx3("div", { className: "lb-issue-title", children: issue.title }),
  !!issue.labels?.length && /* @__PURE__ */ jsx3(Flex, { gap: 4, wrap: true, children: issue.labels.map((l) => /* @__PURE__ */ jsx3(Chip, { tone: "violet", children: l }, l)) }),
  (prs.length > 0 || prsFailed) && /* @__PURE__ */ jsxs2(Flex, { gap: 6, wrap: true, align: "center", children: [
    prs.map((pr) => /* @__PURE__ */ jsx3("a", { href: pr.url, target: "_blank", rel: "noreferrer", children: /* @__PURE__ */ jsx3(Chip, { tone: pr.state ? PR_TONES[pr.state] : void 0, children: toPrText(pr) }) }, pr.url)),
    prsFailed && /* @__PURE__ */ jsx3("span", { className: "lb-key", children: "PR links unavailable" })
  ] }),
  /* @__PURE__ */ jsx3("div", { className: "lb-sep", children: /* @__PURE__ */ jsx3(Button, { size: "small", onClick: () => onStart(issue), children: "\u25B7 start task" }) })
] });
var SLOW_MS = 1e4;
var LoadingBoard = ({ team, onRetry }) => {
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setSlow(false);
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [attempt]);
  return /* @__PURE__ */ jsxs2(Flex, { vertical: true, gap: 12, role: "status", children: [
    /* @__PURE__ */ jsx3(Skeleton, { active: true, paragraph: { rows: 6 } }),
    /* @__PURE__ */ jsxs2("div", { className: "lb-prompt", children: [
      "$ fetching issues",
      team ? ` for ${team}` : ""
    ] }),
    slow && /* @__PURE__ */ jsxs2(Flex, { gap: 10, align: "center", wrap: true, children: [
      /* @__PURE__ */ jsx3("span", { style: { color: "var(--lb-warn)", fontSize: 12 }, children: "This is taking longer than 10 s." }),
      /* @__PURE__ */ jsx3(Button, { size: "small", onClick: () => {
        setAttempt((n) => n + 1);
        onRetry();
      }, children: "\u21BB retry" })
    ] })
  ] });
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
  return /* @__PURE__ */ jsxs2("div", { className: "lb", children: [
    /* @__PURE__ */ jsx3("style", { children: CSS2 }),
    /* @__PURE__ */ jsxs2(Flex, { vertical: true, gap: 16, children: [
      /* @__PURE__ */ jsxs2("div", { children: [
        /* @__PURE__ */ jsxs2("div", { className: "lb-prompt", children: [
          "$ ",
          /* @__PURE__ */ jsxs2("b", { children: [
            "linear issues --assignee me",
            team ? ` --team ${team}` : ""
          ] })
        ] }),
        /* @__PURE__ */ jsxs2(Flex, { gap: 12, align: "baseline", wrap: true, style: { marginTop: 6 }, children: [
          /* @__PURE__ */ jsxs2("h2", { className: "lb-title", children: [
            "Linear",
            /* @__PURE__ */ jsx3("i", { children: "." })
          ] }),
          /* @__PURE__ */ jsxs2("span", { className: "lb-prompt", style: { fontSize: 13 }, children: [
            "my issues",
            count !== void 0 ? ` \xB7 ${count} issues \xB7 ${columns.length} states` : ""
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs2(Flex, { gap: 8, align: "center", wrap: true, justify: "flex-end", children: [
        /* @__PURE__ */ jsx3(
          Select,
          {
            style: { width: 220 },
            value: team,
            onChange: (k) => {
              saveTeam(k);
              opened.current = k;
              void loader.selectTeam(k);
            },
            options: teams.map((t) => ({ value: t.key, label: `${t.key} \xB7 ${t.name}` })),
            placeholder: "Team",
            "aria-label": teamName ? `Team ${teamName}` : "Team"
          }
        ),
        synced && /* @__PURE__ */ jsxs2("span", { className: "lb-prompt", "aria-live": "polite", children: [
          "synced ",
          synced === "just now" ? synced : `${synced} ago`,
          refreshing ? " \xB7 refreshing\u2026" : ""
        ] }),
        /* @__PURE__ */ jsx3(Button, { onClick: retry, children: "\u21BB refresh" })
      ] }),
      /* @__PURE__ */ jsxs2(Flex, { gap: 8, align: "center", wrap: true, justify: "flex-end", role: "group", "aria-label": "Sort cards", children: [
        sort !== "updated" && !hasSortValues(shown ?? []) && /* @__PURE__ */ jsx3("span", { className: "lb-prompt", style: { color: "var(--lb-warn)" }, children: "Linear\u2019s order is unavailable for some cards; try refresh" }),
        /* @__PURE__ */ jsx3("span", { className: "lb-prompt", children: "sort" }),
        /* @__PURE__ */ jsx3(
          Segmented,
          {
            value: sort,
            onChange: (s) => {
              saveSort(s);
              setSort(s);
            },
            options: SORTS.map((s) => ({ value: s, label: s === "updated" ? "last updated" : s }))
          }
        )
      ] }),
      !!states.length && /* @__PURE__ */ jsxs2(Flex, { className: "lb-bar", gap: 8, wrap: true, align: "center", children: [
        /* @__PURE__ */ jsx3("span", { className: "lb-prompt", children: "state" }),
        /* @__PURE__ */ jsx3(
          FilterPills,
          {
            label: "Show states",
            multiple: true,
            options: states.map((s) => {
              const on = !!selected?.includes(s.id);
              return {
                key: s.id,
                label: /* @__PURE__ */ jsxs2(Fragment, { children: [
                  /* @__PURE__ */ jsx3("span", { style: { color: STATE_DOT[s.type] ?? MUTED_DOT }, children: "\u25CF" }),
                  s.name
                ] }),
                count: on ? columns.find((c) => c.id === s.id)?.issues.length : void 0,
                on,
                onSelect: () => void loader.setSelected((selected ?? []).filter((id) => id !== s.id).concat(on ? [] : [s.id]))
              };
            })
          }
        )
      ] }),
      notice && /* @__PURE__ */ jsx3(Alert, { type: "info", showIcon: true, closable: true, message: notice, onClose: () => setNotice(null) }),
      error && /* @__PURE__ */ jsx3(Alert, { type: "error", showIcon: true, message: error, action: /* @__PURE__ */ jsx3(Button, { size: "small", onClick: retry, children: "Retry" }) }),
      !error && issues === null && /* @__PURE__ */ jsx3(LoadingBoard, { team: team ?? readTeam() ?? defaultTeam, onRetry: retry }),
      !error && count === 0 && !columns.length && /* @__PURE__ */ jsx3(Empty, { description: "No issues assigned to you in these states" }),
      !!columns.length && /* @__PURE__ */ jsx3(Flex, { gap: 14, align: "flex-start", style: { overflowX: "auto", paddingBottom: 8 }, children: columns.map((c) => /* @__PURE__ */ jsx3("div", { className: "lb-col", children: /* @__PURE__ */ jsxs2(Flex, { vertical: true, gap: 10, children: [
        /* @__PURE__ */ jsxs2("div", { className: "lb-col-h", children: [
          /* @__PURE__ */ jsxs2("span", { children: [
            /* @__PURE__ */ jsx3("span", { style: { color: STATE_DOT[c.type] ?? MUTED_DOT }, children: "\u25CF" }),
            " ",
            c.title,
            " ",
            /* @__PURE__ */ jsx3("span", { className: "lb-key", children: c.issues.length })
          ] }),
          /* @__PURE__ */ jsx3("small", { children: COLUMN_TAG[c.type] ?? "" })
        ] }),
        c.issues.map((i) => /* @__PURE__ */ jsx3(IssueCard, { issue: i, prs: prs[i.key] ?? [], prsFailed, onStart: start }, i.key))
      ] }) }, c.id)) })
    ] })
  ] });
};

// src/TriageView.tsx
const __shared_react_8 = globalThis.__AGENT_CREW__.shared["react"];
const { useCallback, useEffect: useEffect2, useMemo: useMemo2, useState: useState3 } = __shared_react_8;
const __shared_antd_9 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert3, Button: Button4, Dropdown, Empty: Empty2, Flex: Flex3, Select: Select2, Skeleton: Skeleton2, Space, Typography: Typography2 } = __shared_antd_9;

// src/IconButton.tsx
const __shared_antd_10 = globalThis.__AGENT_CREW__.shared["antd"];
const { Button: Button2 } = __shared_antd_10;
const __shared_react_jsx_runtime_11 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx4 } = __shared_react_jsx_runtime_11;
var IconButton = ({ label, icon, size = 32, ...rest }) => /* @__PURE__ */ jsx4(Button2, { ...rest, size: size === 24 ? "small" : "middle", icon, "aria-label": label });

// src/TriageOff.tsx
const __shared_react_12 = globalThis.__AGENT_CREW__.shared["react"];
const { useState: useState2 } = __shared_react_12;
const __shared_antd_13 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert2, Button: Button3, Flex: Flex2, Typography } = __shared_antd_13;
const __shared_react_jsx_runtime_14 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx5, jsxs: jsxs3 } = __shared_react_jsx_runtime_14;
var Icon = () => /* @__PURE__ */ jsxs3("svg", { width: "28", height: "28", viewBox: "0 0 24 24", fill: "none", stroke: "var(--ac-warn)", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
  /* @__PURE__ */ jsx5("circle", { cx: "12", cy: "12", r: "10" }),
  /* @__PURE__ */ jsx5("path", { d: "M6 12h3l2-4 2 8 2-4h3" })
] });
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
  return /* @__PURE__ */ jsxs3(Flex2, { vertical: true, gap: 12, align: "center", style: { padding: "32px 16px", textAlign: "center", border: "1px dashed var(--ac-lineStrong)", borderRadius: "var(--ac-radius-card, 8px)" }, children: [
    /* @__PURE__ */ jsx5(Icon, {}),
    /* @__PURE__ */ jsxs3(Typography.Title, { level: 5, style: { margin: 0 }, children: [
      "Triage is off for ",
      teamName
    ] }),
    /* @__PURE__ */ jsx5(Typography.Text, { type: "secondary", style: { maxWidth: 420 }, children: "Turn it on in Linear (team settings \u2192 Triage) and new issues from Slack, Sentry or email will wait here for someone to look at them." }),
    /* @__PURE__ */ jsxs3(Flex2, { gap: 8, wrap: true, justify: "center", children: [
      settingsUrl && /* @__PURE__ */ jsx5(Button3, { href: settingsUrl, target: "_blank", rel: "noreferrer", children: "open team settings \u2197" }),
      /* @__PURE__ */ jsx5(Button3, { loading: saving, onClick: () => void hide(), children: "hide the triage view" })
    ] }),
    error && /* @__PURE__ */ jsx5(Alert2, { type: "error", showIcon: true, message: error })
  ] });
};

// src/TriageView.tsx
const __shared_react_jsx_runtime_15 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { Fragment: Fragment2, jsx: jsx6, jsxs: jsxs4 } = __shared_react_jsx_runtime_15;
var SLA_COLOR = { none: void 0, ok: void 0, near: "var(--ac-warn)", breached: "var(--ac-bad)" };
var Row = ({ issue, now, selected, ctx, onSelect, onRun }) => {
  const level = toSlaLevel(issue, now);
  const waiting = toWaitingText(toWaitingSince(issue), now);
  return /* @__PURE__ */ jsxs4(Flex3, { gap: 12, align: "flex-start", onClick: onSelect, style: { padding: 8, cursor: "pointer", border: "1px solid var(--ac-line)", borderRadius: "var(--ac-radius-card, 8px)", background: selected ? "rgba(128,128,128,.12)" : void 0 }, children: [
    /* @__PURE__ */ jsxs4(Flex3, { vertical: true, gap: 2, style: { flex: 1, minWidth: 0 }, children: [
      /* @__PURE__ */ jsxs4(Flex3, { gap: 8, wrap: true, align: "center", children: [
        /* @__PURE__ */ jsx6(Typography2.Text, { type: "secondary", children: issue.priority }),
        /* @__PURE__ */ jsx6("b", { children: issue.key }),
        /* @__PURE__ */ jsx6("span", { children: issue.title })
      ] }),
      /* @__PURE__ */ jsxs4(Typography2.Text, { type: "secondary", style: { fontSize: 12 }, children: [
        "via ",
        SOURCE_LABELS[issue.source],
        issue.sourceDetail ? ` \xB7 ${issue.sourceDetail}` : "",
        issue.reporter ? ` \xB7 ${issue.reporter}` : ""
      ] })
    ] }),
    /* @__PURE__ */ jsxs4(Flex3, { vertical: true, gap: 4, align: "flex-end", onClick: (e) => e.stopPropagation(), children: [
      /* @__PURE__ */ jsxs4("span", { style: { color: SLA_COLOR[level], fontSize: 12 }, children: [
        level === "breached" ? "\u2691 " : "",
        waiting
      ] }),
      /* @__PURE__ */ jsxs4(Space.Compact, { children: [
        /* @__PURE__ */ jsx6(Button4, { size: "small", onClick: onRun, children: "\u26A1 triage" }),
        /* @__PURE__ */ jsx6(Dropdown, { trigger: ["click"], menu: { items: [{ key: "task", label: "start a task instead" }], onClick: () => ctx.newTask?.(toDraftFromInternalIssue(issue)) }, children: /* @__PURE__ */ jsx6(IconButton, { size: 24, label: `More actions for ${issue.key}`, icon: /* @__PURE__ */ jsx6("span", { "aria-hidden": "true", children: "\u25BE" }) }) })
      ] }),
      issue.url && /* @__PURE__ */ jsx6("a", { href: issue.url, target: "_blank", rel: "noreferrer", style: { fontSize: 12 }, children: "accept in Linear \u2197" })
    ] })
  ] });
};
var Detail = ({ issue, ctx }) => /* @__PURE__ */ jsxs4(Flex3, { vertical: true, gap: 8, style: { flex: "0 0 340px", minWidth: 0 }, children: [
  /* @__PURE__ */ jsxs4(Typography2.Title, { level: 5, style: { margin: 0 }, children: [
    issue.key,
    " \xB7 ",
    issue.title
  ] }),
  /* @__PURE__ */ jsxs4(Typography2.Text, { type: "secondary", children: [
    "via ",
    SOURCE_LABELS[issue.source],
    issue.reporter ? ` \xB7 ${issue.reporter}` : "",
    " \xB7 waiting ",
    toWaitingText(toWaitingSince(issue), Date.now())
  ] }),
  issue.description && /* @__PURE__ */ jsx6(Typography2.Paragraph, { style: { whiteSpace: "pre-wrap", margin: 0 }, children: issue.description }),
  /* @__PURE__ */ jsxs4(Flex3, { gap: 8, wrap: true, children: [
    /* @__PURE__ */ jsx6(Button4, { size: "small", type: "primary", disabled: !ctx.newTask, onClick: () => ctx.newTask?.(toDraftFromInternalIssue(issue)), children: "Start task" }),
    issue.url && /* @__PURE__ */ jsx6(Button4, { size: "small", href: issue.url, target: "_blank", children: "accept in Linear \u2197" })
  ] }),
  /* @__PURE__ */ jsx6(Typography2.Text, { type: "secondary", style: { fontSize: 12 }, children: "The plugin is read-only: accept, decline, assign and merge happen in Linear." })
] });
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
  return /* @__PURE__ */ jsxs4(Flex3, { vertical: true, gap: 12, children: [
    /* @__PURE__ */ jsxs4(Flex3, { gap: 8, align: "center", wrap: true, children: [
      /* @__PURE__ */ jsxs4(Typography2.Text, { type: "secondary", code: true, children: [
        "$ linear issues --team ",
        team ?? "",
        " --state triage"
      ] }),
      /* @__PURE__ */ jsx6(Select2, { style: { width: 220 }, value: team, onChange: (k) => {
        saveTeam(k);
        setTeam(k);
        setSource(null);
        setSelected(null);
      }, options: teams.map((t) => ({ value: t.key, label: `${t.key} \xB7 ${t.name}` })) }),
      /* @__PURE__ */ jsx6(Button4, { size: "small", onClick: () => void load(), children: "Refresh" })
    ] }),
    notice && /* @__PURE__ */ jsx6(Alert3, { type: "info", showIcon: true, closable: true, message: notice, onClose: () => setNotice(null) }),
    error && /* @__PURE__ */ jsx6(Alert3, { type: "error", showIcon: true, message: error, action: /* @__PURE__ */ jsx6(Button4, { size: "small", onClick: () => void load(), children: "Retry" }) }),
    !error && !data && /* @__PURE__ */ jsx6(Skeleton2, { active: true }),
    data && !data.triageEnabled && /* @__PURE__ */ jsx6(TriageOff, { teamName: teams.find((t) => t.key === team)?.name ?? team ?? "", settingsUrl: data.settingsUrl, onHide }),
    data?.triageEnabled && (issues.length === 0 ? /* @__PURE__ */ jsx6(Empty2, { description: "Nothing waiting in triage" }) : /* @__PURE__ */ jsxs4(Fragment2, { children: [
      /* @__PURE__ */ jsx6(
        Alert3,
        {
          type: "warning",
          showIcon: true,
          message: `${issues.length} issue${issues.length === 1 ? "" : "s"} waiting in ${team}'s triage${past ? ` \xB7 ${past} past its SLA` : ""}`,
          description: "Triage holds new issues from Slack, Sentry, GitHub and email until someone accepts or declines them in Linear."
        }
      ),
      /* @__PURE__ */ jsxs4(Flex3, { gap: 6, wrap: true, align: "center", children: [
        /* @__PURE__ */ jsx6(
          FilterPills,
          {
            label: "Show sources",
            options: [
              { key: "all", label: "all", count: issues.length, on: source === null, onSelect: () => setSource(null) },
              ...toSourceCounts(issues).map((c) => ({ key: c.source, label: SOURCE_LABELS[c.source], count: c.count, on: source === c.source, onSelect: () => setSource(c.source) }))
            ]
          }
        ),
        /* @__PURE__ */ jsx6(Select2, { size: "small", value: sort, onChange: setSort, options: [{ value: "oldest", label: "oldest first" }, { value: "newest", label: "newest first" }, { value: "priority", label: "priority" }] }),
        /* @__PURE__ */ jsx6(Typography2.Text, { type: "secondary", style: { fontSize: 12 }, children: "\u{1F512} everyone's \xB7 not only mine" })
      ] }),
      /* @__PURE__ */ jsxs4(Flex3, { gap: 12, align: "flex-start", wrap: true, children: [
        /* @__PURE__ */ jsx6(Flex3, { vertical: true, gap: 8, style: { flex: 1, minWidth: 280 }, children: visible.map((i) => /* @__PURE__ */ jsx6(Row, { issue: i, now, selected: i.key === selected, ctx, onSelect: () => setSelected(i.key), onRun: () => run(i) }, i.key)) }),
        current && /* @__PURE__ */ jsx6(Detail, { issue: current, ctx })
      ] })
    ] }))
  ] });
};

// src/web.tsx
const __shared_react_jsx_runtime_16 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx7, jsxs: jsxs5 } = __shared_react_jsx_runtime_16;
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
  if (!status.configured) return /* @__PURE__ */ jsxs5(Typography3.Paragraph, { type: "secondary", children: [
    "Linear: ",
    status.error ?? "not set up"
  ] });
  if (linked) return /* @__PURE__ */ jsxs5(Flex4, { gap: 8, align: "center", style: { marginBottom: 12 }, children: [
    /* @__PURE__ */ jsx7(Typography3.Text, { type: "secondary", children: "Linked to Linear ticket" }),
    /* @__PURE__ */ jsx7(Tag, { closable: true, onClose: onClear, children: linked })
  ] });
  return /* @__PURE__ */ jsxs5("div", { style: { marginBottom: 12 }, children: [
    /* @__PURE__ */ jsxs5(Flex4, { gap: 8, children: [
      /* @__PURE__ */ jsx7(
        AutoComplete,
        {
          style: { flex: 1 },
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
      /* @__PURE__ */ jsx7(Button5, { loading: busy, disabled: !text.trim(), onClick: () => void load(text.trim()), children: "Load" })
    ] }),
    error && /* @__PURE__ */ jsx7(Typography3.Text, { type: "secondary", children: error })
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
  if (status && !status.configured && !teams.length) return /* @__PURE__ */ jsx7(Card, { size: "small", title: "Linear", children: /* @__PURE__ */ jsx7(Typography3.Text, { type: "secondary", children: status.error ?? "Not set up" }) });
  return /* @__PURE__ */ jsx7(Flex4, { vertical: true, gap: 12, children: /* @__PURE__ */ jsx7(Card, { size: "small", variant: "borderless", style: { background: "transparent" }, styles: { header: { borderBottom: "none", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12, fontWeight: 400, opacity: 0.7 } }, title: config.showTriage && view === "triage" ? "$ triage" : `$ assigned to me${status?.viewer ? ` \xB7 ${status.viewer}` : ""}`, extra: /* @__PURE__ */ jsx7(Button5, { size: "small", onClick: () => void refresh(), children: "Refresh" }), children: teamsError && !teams.length ? /* @__PURE__ */ jsx7(Alert4, { type: "error", showIcon: true, message: teamsError, action: /* @__PURE__ */ jsx7(Button5, { size: "small", onClick: () => {
    setTeamsError(null);
    void refresh();
  }, children: "Retry" }) }) : teams.length || !teamsLoaded ? /* @__PURE__ */ jsxs5(Flex4, { vertical: true, gap: 12, children: [
    config.showTriage && /* @__PURE__ */ jsx7(
      Segmented2,
      {
        style: { alignSelf: "flex-start" },
        value: view,
        onChange: (v) => choose(v),
        options: [
          { value: "mine", label: `my issues${mineCount === null ? "" : ` \xB7 ${mineCount}`}` },
          { value: "triage", label: /* @__PURE__ */ jsxs5("span", { children: [
            "triage",
            triageCount === null ? "" : /* @__PURE__ */ jsxs5("span", { style: { color: triageCount > 0 ? "var(--ac-warn)" : void 0 }, children: [
              " \xB7 ",
              triageCount
            ] })
          ] }) }
        ]
      }
    ),
    config.showTriage && view === "triage" ? !teams.length ? /* @__PURE__ */ jsx7(Skeleton3, { active: true }) : /* @__PURE__ */ jsx7(TriageView, { ctx, teams, defaultTeam, skill: config.defaultTriageSkill, reloadKey: reload, onCount: setTriageCount, onHide: hideTriage }) : /* @__PURE__ */ jsx7(LinearBoard, { ctx, teams, defaultTeam, reloadKey: reload, onRetryTeams: () => void refresh(), onCount: setMineCount })
  ] }) : /* @__PURE__ */ jsx7(Typography3.Text, { type: "secondary", children: "No teams found in this workspace." }) }) });
};
var web_default = defineWebPlugin({ Tab, NewTask });
export {
  web_default as default
};
