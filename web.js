// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-614983/src/web.tsx
const __shared_react_0 = globalThis.__AGENT_CREW__.shared["react"];
const { useCallback, useEffect: useEffect2, useState: useState2 } = __shared_react_0;
const __shared_antd_1 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert2, AutoComplete, Button: Button2, Card, Flex: Flex2, Tag: Tag2, Typography } = __shared_antd_1;

// plugin-sdk/web.ts
var defineWebPlugin = (definition) => definition;

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-614983/src/linear.mappers.ts
var toProblemFromInternalIssue = (i) => `${i.key}: ${i.title}${i.description ? `

${i.description}` : ""}${i.url ? `

Ticket: ${i.url}` : ""}`;
var toDefaultStateIds = (states) => states.filter((s) => s.type !== "completed" && s.type !== "canceled" && !/^duplicate$/i.test(s.name)).map((s) => s.id);

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-614983/src/board.ts
var COLUMN_ORDER = ["triage", "backlog", "unstarted", "started", "completed", "canceled"];
function groupIssuesByState(issues, states) {
  const rank = (type) => {
    const i = COLUMN_ORDER.indexOf(type);
    return i < 0 ? COLUMN_ORDER.length : i;
  };
  const ordered = states.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s.type) - rank(b.s.type) || a.i - b.i).map((x) => x.s);
  const columns = ordered.flatMap((s) => {
    const list = issues.filter((i) => i.stateId === s.id);
    return list.length ? [{ id: s.id, type: s.type, title: s.name, issues: list }] : [];
  });
  const known = new Set(states.map((s) => s.id));
  const rest = issues.filter((i) => !i.stateId || !known.has(i.stateId));
  return rest.length ? [...columns, { id: "other", type: "other", title: "Other", issues: rest }] : columns;
}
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

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-614983/src/LinearBoard.tsx
const __shared_react_2 = globalThis.__AGENT_CREW__.shared["react"];
const { useEffect, useMemo, useRef, useState } = __shared_react_2;
const __shared_antd_3 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert, Button, Empty, Flex, Select, Skeleton, Tag } = __shared_antd_3;

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-614983/src/boardLoader.ts
var EMPTY = { states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null };
function createBoardLoader(api, onChange) {
  let state = EMPTY;
  let run = 0;
  let disposed = false;
  const set = (patch) => {
    state = { ...state, ...patch };
    if (!disposed) onChange(state);
  };
  async function loadIssues() {
    const mine = ++run;
    const { team, selected } = state;
    if (!team || !selected) return;
    const qs = `team=${encodeURIComponent(team)}&states=${encodeURIComponent(selected.join(","))}`;
    set({ issues: null, error: null, prs: {}, prsFailed: false });
    let issues;
    try {
      issues = (await api(`/issues?${qs}`)).issues;
    } catch (e) {
      if (mine === run) set({ error: e.message });
      return;
    }
    if (mine !== run) return;
    set({ issues });
    if (!issues.length) return;
    try {
      const { prs } = await api(`/prs?${qs}`);
      if (mine === run) set({ prs });
    } catch {
      if (mine === run) set({ prsFailed: true });
    }
  }
  async function loadTeam(team, keepSelection) {
    const mine = ++run;
    const keep = keepSelection && state.team === team ? state.selected : null;
    set({ team, states: keep ? state.states : [], selected: keep, issues: null, error: null, prs: {}, prsFailed: false });
    let states;
    try {
      states = (await api(`/states?team=${encodeURIComponent(team)}`)).states;
    } catch (e) {
      if (mine === run) set({ error: e.message });
      return;
    }
    if (mine !== run) return;
    set({ states, selected: keep ? keep.filter((id) => states.some((s) => s.id === id)) : toDefaultStateIds(states) });
    return loadIssues();
  }
  return {
    /** Starts (or restarts) the board; also un-mutes a loader that React's StrictMode disposed and mounted again. */
    selectTeam: (team) => {
      disposed = false;
      return loadTeam(team, false);
    },
    /** Reloads states and issues of the current team; the chips stay as they are. */
    refresh: () => state.team ? loadTeam(state.team, true) : Promise.resolve(),
    setSelected(ids) {
      set({ selected: ids });
      return loadIssues();
    },
    /** Drops pending answers and silences updates until `selectTeam` is called again. */
    dispose() {
      disposed = true;
      run++;
    }
  };
}

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-614983/src/LinearBoard.tsx
const __shared_react_jsx_runtime_4 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx, jsxs } = __shared_react_jsx_runtime_4;
var PR_COLORS = { open: "green", draft: "default", merged: "purple", closed: "red" };
var CSS = `
.lb{--lb-bg:#0b100e;--lb-card:#0e1512;--lb-line:#1d2925;--lb-fg:#e6efe9;--lb-dim:#7d8c85;--lb-accent:#3dff8f;--lb-warn:#f5a524;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--lb-fg)}
.lb *{font-family:inherit}
.lb-prompt{color:var(--lb-dim);font-size:12px}
.lb-prompt b{color:var(--lb-fg);font-weight:400}
.lb-title{font-size:30px;font-weight:700;margin:0;line-height:1.1}
.lb-title i{color:var(--lb-accent);font-style:normal}
.lb-bar{border:1px solid var(--lb-line);border-radius:8px;padding:10px 14px;background:var(--lb-card)}
.lb-chip{cursor:pointer;user-select:none;border:1px solid var(--lb-line);border-radius:999px;padding:3px 12px;font-size:12px;color:var(--lb-dim);background:transparent;display:inline-flex;gap:6px;align-items:center}
.lb-chip.on{border-color:#1f5a3c;color:var(--lb-fg);background:#0f2219}
.lb-chip:hover{border-color:var(--lb-accent)}
.lb-chip em{font-style:normal;font-size:11px;opacity:.7}
.lb-col{border:1px solid var(--lb-line);border-radius:10px;padding:14px;background:var(--lb-bg);min-width:272px;flex:0 0 272px}
.lb-col-h{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700}
.lb-col-h small{color:var(--lb-dim);font-size:10px;letter-spacing:.08em;font-weight:400}
.lb-card{border:1px solid var(--lb-line);border-radius:8px;padding:12px;background:var(--lb-card);display:flex;flex-direction:column;gap:8px}
.lb-card:hover{border-color:#2b4a3b}
.lb-key{color:var(--lb-dim);font-size:11px}
.lb-key a{color:var(--lb-dim)}
.lb-key a:hover{color:var(--lb-accent)}
.lb-issue-title{font-size:13px;font-weight:700;line-height:1.35}
.lb-label{align-self:flex-start;font-size:11px;padding:1px 8px;border-radius:4px;color:#c9a6ff;background:#1e1530;border:1px solid #3a2a5c}
.lb-start{align-self:flex-end;font-size:12px;padding:3px 12px;border-radius:5px;border:1px solid var(--lb-accent);color:var(--lb-accent);background:transparent;cursor:pointer}
.lb-start:hover{background:#0f2a1c}
.lb-btn{font-size:12px;padding:5px 12px;border-radius:6px;border:1px solid var(--lb-line);color:var(--lb-fg);background:var(--lb-card);cursor:pointer}
.lb-btn:hover{border-color:var(--lb-accent)}
.lb-sep{border-top:1px dashed var(--lb-line);padding-top:8px;display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
`;
var COLUMN_TAG = { triage: "TRIAGE", backlog: "BACKLOG", unstarted: "UNSTARTED", started: "STARTED", completed: "COMPLETED", canceled: "CANCELED" };
var STATE_DOT = { triage: "#7d8c85", backlog: "#7d8c85", unstarted: "#e6efe9", started: "#f5a524", completed: "#3dff8f", canceled: "#7d8c85" };
var IssueCard = ({ issue, prs, prsFailed, onStart }) => /* @__PURE__ */ jsxs("div", { className: "lb-card", children: [
  /* @__PURE__ */ jsxs(Flex, { gap: 8, align: "center", justify: "space-between", children: [
    /* @__PURE__ */ jsxs("span", { className: "lb-key", children: [
      issue.url ? /* @__PURE__ */ jsx("a", { href: issue.url, target: "_blank", rel: "noreferrer", children: issue.key }) : issue.key,
      issue.priority ? ` \xB7 ${issue.priority}` : ""
    ] }),
    issue.url && /* @__PURE__ */ jsx("a", { className: "lb-key", href: issue.url, target: "_blank", rel: "noreferrer", "aria-label": `Open ${issue.key} in Linear`, children: "\u2197" })
  ] }),
  /* @__PURE__ */ jsx("div", { className: "lb-issue-title", children: issue.title }),
  !!issue.labels?.length && /* @__PURE__ */ jsx(Flex, { gap: 4, wrap: true, children: issue.labels.map((l) => /* @__PURE__ */ jsx("span", { className: "lb-label", children: l }, l)) }),
  (prs.length > 0 || prsFailed) && /* @__PURE__ */ jsxs(Flex, { gap: 6, wrap: true, align: "center", children: [
    prs.map((pr) => /* @__PURE__ */ jsx("a", { href: pr.url, target: "_blank", rel: "noreferrer", children: /* @__PURE__ */ jsx(Tag, { color: pr.state ? PR_COLORS[pr.state] : void 0, style: { cursor: "pointer", margin: 0 }, children: toPrText(pr) }) }, pr.url)),
    prsFailed && /* @__PURE__ */ jsx("span", { className: "lb-key", children: "PR links unavailable" })
  ] }),
  /* @__PURE__ */ jsx("div", { className: "lb-sep", children: /* @__PURE__ */ jsx("button", { type: "button", className: "lb-start", onClick: () => onStart(issue), children: "\u25B7 start task" }) })
] });
var LinearBoard = ({ ctx, defaultTeam, teams, reloadKey }) => {
  const [board, setBoard] = useState({ states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null });
  const [notice, setNotice] = useState(null);
  const loader = useMemo(() => createBoardLoader((path) => ctx.api(path), setBoard), [ctx]);
  const firstReload = useRef(reloadKey);
  useEffect(() => {
    const first = pickTeam(teams, readTeam(), defaultTeam);
    if (first) void loader.selectTeam(first);
    return () => loader.dispose();
  }, [loader]);
  useEffect(() => {
    if (reloadKey !== firstReload.current) void loader.refresh();
  }, [loader, reloadKey]);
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
  const { team, states, selected, issues, prs, prsFailed, error } = board;
  const columns = groupIssuesByState(issues ?? [], states);
  const teamName = teams.find((t) => t.key === team)?.name;
  const count = issues?.length;
  return /* @__PURE__ */ jsxs("div", { className: "lb", children: [
    /* @__PURE__ */ jsx("style", { children: CSS }),
    /* @__PURE__ */ jsxs(Flex, { vertical: true, gap: 16, children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsxs("div", { className: "lb-prompt", children: [
          "$ ",
          /* @__PURE__ */ jsxs("b", { children: [
            "linear issues --assignee me",
            team ? ` --team ${team}` : ""
          ] })
        ] }),
        /* @__PURE__ */ jsxs(Flex, { gap: 12, align: "baseline", wrap: true, style: { marginTop: 6 }, children: [
          /* @__PURE__ */ jsxs("h2", { className: "lb-title", children: [
            "Linear",
            /* @__PURE__ */ jsx("i", { children: "." })
          ] }),
          /* @__PURE__ */ jsxs("span", { className: "lb-prompt", style: { fontSize: 13 }, children: [
            "my issues",
            count !== void 0 ? ` \xB7 ${count} issues \xB7 ${columns.length} states` : ""
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs(Flex, { gap: 8, align: "center", wrap: true, justify: "flex-end", children: [
        /* @__PURE__ */ jsx(
          Select,
          {
            style: { width: 220 },
            value: team,
            onChange: (k) => {
              saveTeam(k);
              void loader.selectTeam(k);
            },
            options: teams.map((t) => ({ value: t.key, label: `${t.key} \xB7 ${t.name}` })),
            placeholder: "Team",
            "aria-label": teamName ? `Team ${teamName}` : "Team"
          }
        ),
        /* @__PURE__ */ jsx("button", { type: "button", className: "lb-btn", onClick: () => void loader.refresh(), children: "\u21BB refresh" })
      ] }),
      !!states.length && /* @__PURE__ */ jsxs(Flex, { className: "lb-bar", gap: 8, wrap: true, align: "center", children: [
        /* @__PURE__ */ jsx("span", { className: "lb-prompt", children: "state" }),
        states.map((s) => {
          const on = !!selected?.includes(s.id);
          const n = columns.find((c) => c.id === s.id)?.issues.length;
          return /* @__PURE__ */ jsxs(
            "span",
            {
              role: "button",
              tabIndex: 0,
              "aria-pressed": on,
              className: `lb-chip${on ? " on" : ""}`,
              onClick: () => void loader.setSelected((selected ?? []).filter((id) => id !== s.id).concat(on ? [] : [s.id])),
              onKeyDown: (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.currentTarget.click();
                }
              },
              children: [
                /* @__PURE__ */ jsx("span", { style: { color: STATE_DOT[s.type] ?? "#7d8c85" }, children: "\u25CF" }),
                s.name,
                on && n !== void 0 && /* @__PURE__ */ jsx("em", { children: n })
              ]
            },
            s.id
          );
        })
      ] }),
      notice && /* @__PURE__ */ jsx(Alert, { type: "info", showIcon: true, closable: true, message: notice, onClose: () => setNotice(null) }),
      error && /* @__PURE__ */ jsx(Alert, { type: "error", showIcon: true, message: error, action: /* @__PURE__ */ jsx(Button, { size: "small", onClick: () => void loader.refresh(), children: "Retry" }) }),
      !error && issues === null && /* @__PURE__ */ jsx(Skeleton, { active: true }),
      !error && issues?.length === 0 && /* @__PURE__ */ jsx(Empty, { description: "No issues assigned to you in these states" }),
      !error && !!columns.length && /* @__PURE__ */ jsx(Flex, { gap: 14, align: "flex-start", style: { overflowX: "auto", paddingBottom: 8 }, children: columns.map((c) => /* @__PURE__ */ jsx("div", { className: "lb-col", children: /* @__PURE__ */ jsxs(Flex, { vertical: true, gap: 10, children: [
        /* @__PURE__ */ jsxs("div", { className: "lb-col-h", children: [
          /* @__PURE__ */ jsxs("span", { children: [
            /* @__PURE__ */ jsx("span", { style: { color: STATE_DOT[c.type] ?? "#7d8c85" }, children: "\u25CF" }),
            " ",
            c.title,
            " ",
            /* @__PURE__ */ jsx("span", { className: "lb-key", children: c.issues.length })
          ] }),
          /* @__PURE__ */ jsx("small", { children: COLUMN_TAG[c.type] ?? "" })
        ] }),
        c.issues.map((i) => /* @__PURE__ */ jsx(IssueCard, { issue: i, prs: prs[i.key] ?? [], prsFailed, onStart: start }, i.key))
      ] }) }, c.id)) })
    ] })
  ] });
};

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-614983/src/web.tsx
const __shared_react_jsx_runtime_5 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx2, jsxs: jsxs2 } = __shared_react_jsx_runtime_5;
var NewTask = ({ ctx, open, linked, onPick, onClear }) => {
  const [status, setStatus] = useState2(null);
  const [issues, setIssues] = useState2([]);
  const [text, setText] = useState2("");
  const [busy, setBusy] = useState2(false);
  const [error, setError] = useState2(null);
  useEffect2(() => {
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
  if (!status.configured) return /* @__PURE__ */ jsxs2(Typography.Paragraph, { type: "secondary", children: [
    "Linear: ",
    status.error ?? "not set up"
  ] });
  if (linked) return /* @__PURE__ */ jsxs2(Flex2, { gap: 8, align: "center", style: { marginBottom: 12 }, children: [
    /* @__PURE__ */ jsx2(Typography.Text, { type: "secondary", children: "Linked to Linear ticket" }),
    /* @__PURE__ */ jsx2(Tag2, { closable: true, onClose: onClear, children: linked })
  ] });
  return /* @__PURE__ */ jsxs2("div", { style: { marginBottom: 12 }, children: [
    /* @__PURE__ */ jsxs2(Flex2, { gap: 8, children: [
      /* @__PURE__ */ jsx2(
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
      /* @__PURE__ */ jsx2(Button2, { loading: busy, disabled: !text.trim(), onClick: () => void load(text.trim()), children: "Load" })
    ] }),
    error && /* @__PURE__ */ jsx2(Typography.Text, { type: "secondary", children: error })
  ] });
};
var Tab = ({ ctx }) => {
  const [status, setStatus] = useState2(null);
  const [teams, setTeams] = useState2([]);
  const [defaultTeam, setDefaultTeam] = useState2();
  const [reload, setReload] = useState2(0);
  const [teamsError, setTeamsError] = useState2(null);
  const refresh = useCallback(async () => {
    const s = await ctx.api("/status").catch((e) => ({ configured: false, error: e.message }));
    setStatus(s);
    if (!s.configured) return;
    let t;
    try {
      t = await ctx.api("/teams");
      setTeamsError(null);
    } catch (e) {
      setTeamsError(e.message);
      return;
    }
    setTeams(t.teams);
    setDefaultTeam(t.defaultTeam);
    setReload((n) => n + 1);
  }, [ctx]);
  useEffect2(() => {
    void refresh();
    return ctx.on("created", () => void refresh());
  }, [ctx, refresh]);
  if (!status) return null;
  if (!status.configured) return /* @__PURE__ */ jsx2(Card, { size: "small", title: "Linear", children: /* @__PURE__ */ jsx2(Typography.Text, { type: "secondary", children: status.error ?? "Not set up" }) });
  return /* @__PURE__ */ jsx2(Flex2, { vertical: true, gap: 12, children: /* @__PURE__ */ jsx2(Card, { size: "small", variant: "borderless", style: { background: "transparent" }, styles: { header: { borderBottom: "none", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12, fontWeight: 400, opacity: 0.7 } }, title: `$ assigned to me${status.viewer ? ` \xB7 ${status.viewer}` : ""}`, extra: /* @__PURE__ */ jsx2(Button2, { size: "small", onClick: () => void refresh(), children: "Refresh" }), children: teamsError ? /* @__PURE__ */ jsx2(Alert2, { type: "error", showIcon: true, message: teamsError, action: /* @__PURE__ */ jsx2(Button2, { size: "small", onClick: () => void refresh(), children: "Retry" }) }) : teams.length ? /* @__PURE__ */ jsx2(LinearBoard, { ctx, teams, defaultTeam, reloadKey: reload }) : /* @__PURE__ */ jsx2(Typography.Text, { type: "secondary", children: "No teams found in this workspace." }) }) });
};
var web_default = defineWebPlugin({ Tab, NewTask });
export {
  web_default as default
};
