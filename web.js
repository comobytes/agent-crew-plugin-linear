// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-d5c1e7/src/web.tsx
const __shared_react_0 = globalThis.__AGENT_CREW__.shared["react"];
const { useCallback, useEffect: useEffect2, useState: useState2 } = __shared_react_0;
const __shared_antd_1 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert2, AutoComplete, Button: Button2, Card: Card2, Collapse, Flex: Flex2, Input, Select: Select2, Tag: Tag2, Typography: Typography2 } = __shared_antd_1;

// plugin-sdk/web.ts
var defineWebPlugin = (definition) => definition;

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-d5c1e7/src/linear.mappers.ts
var toProblemFromInternalIssue = (i) => `${i.key}: ${i.title}${i.description ? `

${i.description}` : ""}${i.url ? `

Ticket: ${i.url}` : ""}`;
var toDefaultStateIds = (states) => states.filter((s) => s.type !== "completed" && s.type !== "canceled" && !/^duplicate$/i.test(s.name)).map((s) => s.id);

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-d5c1e7/src/board.ts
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

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-d5c1e7/src/LinearBoard.tsx
const __shared_react_2 = globalThis.__AGENT_CREW__.shared["react"];
const { useEffect, useMemo, useRef, useState } = __shared_react_2;
const __shared_antd_3 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert, Button, Card, Empty, Flex, Select, Skeleton, Tag, Typography } = __shared_antd_3;

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-d5c1e7/src/boardLoader.ts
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

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-d5c1e7/src/LinearBoard.tsx
const __shared_react_jsx_runtime_4 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx, jsxs } = __shared_react_jsx_runtime_4;
var PR_COLORS = { open: "green", draft: "default", merged: "purple", closed: "red" };
var IssueCard = ({ issue, prs, prsFailed, onStart }) => /* @__PURE__ */ jsx(Card, { size: "small", style: { width: "100%" }, children: /* @__PURE__ */ jsxs(Flex, { vertical: true, gap: 6, children: [
  /* @__PURE__ */ jsxs(Flex, { gap: 8, align: "center", wrap: true, children: [
    issue.url ? /* @__PURE__ */ jsx("a", { href: issue.url, target: "_blank", rel: "noreferrer", children: /* @__PURE__ */ jsx("b", { children: issue.key }) }) : /* @__PURE__ */ jsx("b", { children: issue.key }),
    /* @__PURE__ */ jsx(Typography.Text, { type: "secondary", children: issue.priority })
  ] }),
  /* @__PURE__ */ jsx(Typography.Text, { children: issue.title }),
  !!issue.labels?.length && /* @__PURE__ */ jsx(Flex, { gap: 4, wrap: true, children: issue.labels.map((l) => /* @__PURE__ */ jsx(Tag, { style: { margin: 0 }, children: l }, l)) }),
  prs.map((pr) => /* @__PURE__ */ jsx("a", { href: pr.url, target: "_blank", rel: "noreferrer", children: /* @__PURE__ */ jsx(Tag, { color: pr.state ? PR_COLORS[pr.state] : void 0, style: { cursor: "pointer" }, children: toPrText(pr) }) }, pr.url)),
  prsFailed && /* @__PURE__ */ jsx(Typography.Text, { type: "secondary", style: { fontSize: 12 }, children: "PR links unavailable" }),
  /* @__PURE__ */ jsx(Button, { size: "small", type: "primary", onClick: () => onStart(issue), children: "Start task" })
] }) });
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
  return /* @__PURE__ */ jsxs(Flex, { vertical: true, gap: 12, children: [
    /* @__PURE__ */ jsxs(Flex, { gap: 8, align: "center", wrap: true, children: [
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
          placeholder: "Team"
        }
      ),
      /* @__PURE__ */ jsx(Button, { size: "small", onClick: () => void loader.refresh(), children: "Refresh" })
    ] }),
    !!states.length && /* @__PURE__ */ jsx(Flex, { gap: 6, wrap: true, children: states.map((s) => /* @__PURE__ */ jsx(
      Tag.CheckableTag,
      {
        checked: !!selected?.includes(s.id),
        onChange: (on) => void loader.setSelected((selected ?? []).filter((id) => id !== s.id).concat(on ? [s.id] : [])),
        children: s.name
      },
      s.id
    )) }),
    notice && /* @__PURE__ */ jsx(Alert, { type: "info", showIcon: true, closable: true, message: notice, onClose: () => setNotice(null) }),
    error && /* @__PURE__ */ jsx(Alert, { type: "error", showIcon: true, message: error, action: /* @__PURE__ */ jsx(Button, { size: "small", onClick: () => void loader.refresh(), children: "Retry" }) }),
    !error && issues === null && /* @__PURE__ */ jsx(Skeleton, { active: true }),
    !error && issues?.length === 0 && /* @__PURE__ */ jsx(Empty, { description: "No issues assigned to you in these states" }),
    !error && !!columns.length && /* @__PURE__ */ jsx(Flex, { gap: 12, align: "flex-start", style: { overflowX: "auto", paddingBottom: 8 }, children: columns.map((c) => /* @__PURE__ */ jsxs(Flex, { vertical: true, gap: 8, style: { minWidth: 260, flex: "0 0 260px" }, children: [
      /* @__PURE__ */ jsxs(Typography.Text, { strong: true, children: [
        c.title,
        " \xB7 ",
        c.issues.length
      ] }),
      c.issues.map((i) => /* @__PURE__ */ jsx(IssueCard, { issue: i, prs: prs[i.key] ?? [], prsFailed, onStart: start }, i.key))
    ] }, c.id)) })
  ] });
};

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-d5c1e7/src/web.tsx
const __shared_react_jsx_runtime_5 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx2, jsxs: jsxs2 } = __shared_react_jsx_runtime_5;
var PRIORITIES = [
  { value: 0, label: "No priority" },
  { value: 1, label: "Urgent" },
  { value: 2, label: "High" },
  { value: 3, label: "Medium" },
  { value: 4, label: "Low" }
];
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
  if (!status.configured) return /* @__PURE__ */ jsxs2(Typography2.Paragraph, { type: "secondary", children: [
    "Linear: ",
    status.error ?? "not set up"
  ] });
  if (linked) return /* @__PURE__ */ jsxs2(Flex2, { gap: 8, align: "center", style: { marginBottom: 12 }, children: [
    /* @__PURE__ */ jsx2(Typography2.Text, { type: "secondary", children: "Linked to Linear ticket" }),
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
    error && /* @__PURE__ */ jsx2(Typography2.Text, { type: "secondary", children: error })
  ] });
};
var Tab = ({ ctx }) => {
  const [status, setStatus] = useState2(null);
  const [teams, setTeams] = useState2([]);
  const [defaultTeam, setDefaultTeam] = useState2();
  const [reload, setReload] = useState2(0);
  const [teamsError, setTeamsError] = useState2(null);
  const [team, setTeam] = useState2();
  const [title, setTitle] = useState2("");
  const [description, setDescription] = useState2("");
  const [priority, setPriority] = useState2(0);
  const [busy, setBusy] = useState2(false);
  const [message, setMessage] = useState2(null);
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
    setTeam((cur) => cur ?? t.defaultTeam ?? t.teams[0]?.key);
    setReload((n) => n + 1);
  }, [ctx]);
  useEffect2(() => {
    void refresh();
    return ctx.on("created", () => void refresh());
  }, [ctx, refresh]);
  const create = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { issue } = await ctx.api("/issue", { teamKey: team, title, description, priority });
      setMessage(`Created ${issue.key}${issue.url ? ` \xB7 ${issue.url}` : ""}`);
      setTitle("");
      setDescription("");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (!status) return null;
  if (!status.configured) return /* @__PURE__ */ jsx2(Card2, { size: "small", title: "Linear", children: /* @__PURE__ */ jsx2(Typography2.Text, { type: "secondary", children: status.error ?? "Not set up" }) });
  return /* @__PURE__ */ jsxs2(Flex2, { vertical: true, gap: 12, children: [
    /* @__PURE__ */ jsx2(Card2, { size: "small", title: `Assigned to me${status.viewer ? ` \xB7 ${status.viewer}` : ""}`, extra: /* @__PURE__ */ jsx2(Button2, { size: "small", onClick: () => void refresh(), children: "Refresh" }), children: teamsError ? /* @__PURE__ */ jsx2(Alert2, { type: "error", showIcon: true, message: teamsError, action: /* @__PURE__ */ jsx2(Button2, { size: "small", onClick: () => void refresh(), children: "Retry" }) }) : teams.length ? /* @__PURE__ */ jsx2(LinearBoard, { ctx, teams, defaultTeam, reloadKey: reload }) : /* @__PURE__ */ jsx2(Typography2.Text, { type: "secondary", children: "No teams found in this workspace." }) }),
    /* @__PURE__ */ jsx2(
      Collapse,
      {
        size: "small",
        items: [{ key: "new", label: "New ticket", children: /* @__PURE__ */ jsxs2(Flex2, { vertical: true, gap: 8, children: [
          /* @__PURE__ */ jsxs2(Flex2, { gap: 8, children: [
            /* @__PURE__ */ jsx2(Select2, { style: { width: 160 }, value: team, onChange: setTeam, options: teams.map((t) => ({ value: t.key, label: `${t.key} \xB7 ${t.name}` })), placeholder: "Team" }),
            /* @__PURE__ */ jsx2(Select2, { style: { width: 140 }, value: priority, onChange: setPriority, options: PRIORITIES }),
            /* @__PURE__ */ jsx2(Input, { value: title, onChange: (e) => setTitle(e.target.value), placeholder: "Title", onPressEnter: () => title.trim() && void create() })
          ] }),
          /* @__PURE__ */ jsx2(Input.TextArea, { value: description, onChange: (e) => setDescription(e.target.value), rows: 4, placeholder: "Description (markdown)" }),
          /* @__PURE__ */ jsxs2(Flex2, { gap: 8, align: "center", children: [
            /* @__PURE__ */ jsx2(Button2, { type: "primary", loading: busy, disabled: !title.trim(), onClick: () => void create(), children: "Create ticket" }),
            message && /* @__PURE__ */ jsx2(Typography2.Text, { type: "secondary", children: message })
          ] })
        ] }) }]
      }
    )
  ] });
};
var web_default = defineWebPlugin({ Tab, NewTask });
export {
  web_default as default
};
