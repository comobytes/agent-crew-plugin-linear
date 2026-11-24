// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/web.tsx
const __shared_react_0 = globalThis.__AGENT_CREW__.shared["react"];
const { useCallback: useCallback2, useEffect: useEffect3, useState: useState3 } = __shared_react_0;
const __shared_antd_1 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert3, AutoComplete, Button: Button3, Card: Card2, Collapse, Flex: Flex3, Input, Segmented, Select: Select3, Tag: Tag3, Typography: Typography3 } = __shared_antd_1;

// plugin-sdk/web.ts
var defineWebPlugin = (definition) => definition;

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/linear.mappers.ts
var toProblemFromInternalIssue = (i) => `${i.key}: ${i.title}${i.description ? `

${i.description}` : ""}${i.url ? `

Ticket: ${i.url}` : ""}`;
var toDefaultStateIds = (states) => states.filter((s) => s.type !== "completed" && s.type !== "canceled" && !/^duplicate$/i.test(s.name)).map((s) => s.id);

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/board.ts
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

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/LinearBoard.tsx
const __shared_react_2 = globalThis.__AGENT_CREW__.shared["react"];
const { useEffect, useMemo, useRef, useState } = __shared_react_2;
const __shared_antd_3 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert, Button, Card, Empty, Flex, Select, Skeleton, Tag, Typography } = __shared_antd_3;

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/boardLoader.ts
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

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/LinearBoard.tsx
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
var LinearBoard = ({ ctx, defaultTeam, teams, reloadKey, onCount }) => {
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
  useEffect(() => {
    onCount?.(issues ? issues.length : null);
  }, [issues, onCount]);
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

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/TriageView.tsx
const __shared_react_5 = globalThis.__AGENT_CREW__.shared["react"];
const { useCallback, useEffect: useEffect2, useMemo: useMemo2, useState: useState2 } = __shared_react_5;
const __shared_antd_6 = globalThis.__AGENT_CREW__.shared["antd"];
const { Alert: Alert2, Button: Button2, Dropdown, Empty: Empty2, Flex: Flex2, Select: Select2, Skeleton: Skeleton2, Tag: Tag2, Typography: Typography2 } = __shared_antd_6;

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/triage.ts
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
var toSkillArg = (i) => i.key;
var toDraftWithReport = (i, report) => ({
  title: `${i.key}: ${i.title}`,
  problem: `${toProblemFromInternalIssue(i)}${report?.trim() ? `

Triage report:
${report.trim()}` : ""}`,
  link: { label: i.key, url: i.url }
});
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

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/TriageView.tsx
const __shared_react_jsx_runtime_7 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { Fragment, jsx: jsx2, jsxs: jsxs2 } = __shared_react_jsx_runtime_7;
var SKILLS = ["triage-investigation", "product-loop", "sentry-issue-triage"];
var SLA_COLOR = { none: void 0, ok: void 0, near: "#d48806", breached: "#cf1322" };
var Row = ({ issue, now, run, selected, skill, host, onSelect, onRun }) => {
  const level = toSlaLevel(issue, now);
  const waiting = toWaitingText(toWaitingSince(issue), now);
  const others = SKILLS.filter((s) => s !== skill && (s !== "sentry-issue-triage" || issue.source === "sentry"));
  return /* @__PURE__ */ jsxs2(Flex2, { gap: 12, align: "flex-start", onClick: onSelect, style: { padding: 8, cursor: "pointer", border: "1px solid rgba(128,128,128,.3)", borderRadius: 6, background: selected ? "rgba(128,128,128,.12)" : void 0 }, children: [
    /* @__PURE__ */ jsxs2(Flex2, { vertical: true, gap: 2, style: { flex: 1, minWidth: 0 }, children: [
      /* @__PURE__ */ jsxs2(Flex2, { gap: 8, wrap: true, align: "center", children: [
        /* @__PURE__ */ jsx2(Typography2.Text, { type: "secondary", children: issue.priority }),
        /* @__PURE__ */ jsx2("b", { children: issue.key }),
        /* @__PURE__ */ jsx2("span", { children: issue.title })
      ] }),
      /* @__PURE__ */ jsxs2(Typography2.Text, { type: "secondary", style: { fontSize: 12 }, children: [
        "via ",
        SOURCE_LABELS[issue.source],
        issue.sourceDetail ? ` \xB7 ${issue.sourceDetail}` : "",
        issue.reporter ? ` \xB7 ${issue.reporter}` : ""
      ] }),
      run?.state === "running" && /* @__PURE__ */ jsxs2(Typography2.Text, { style: { fontSize: 12 }, children: [
        "\u25CF ",
        run.skill,
        " \xB7 ",
        toWaitingText(run.startedAt, now),
        run.url && /* @__PURE__ */ jsxs2(Fragment, { children: [
          " \xB7 ",
          /* @__PURE__ */ jsx2("a", { href: run.url, onClick: (e) => e.stopPropagation(), children: "open run \u2192" })
        ] })
      ] }),
      run?.state === "done" && /* @__PURE__ */ jsxs2(Typography2.Text, { style: { fontSize: 12, color: "#722ed1" }, children: [
        run.summary || "Report ready",
        " \xB7 ",
        /* @__PURE__ */ jsx2("a", { onClick: onSelect, children: "read report \u2192" })
      ] }),
      run?.state === "failed" && /* @__PURE__ */ jsxs2(Typography2.Text, { type: "danger", style: { fontSize: 12 }, children: [
        run.skill,
        " failed"
      ] })
    ] }),
    /* @__PURE__ */ jsxs2(Flex2, { vertical: true, gap: 4, align: "flex-end", onClick: (e) => e.stopPropagation(), children: [
      /* @__PURE__ */ jsxs2("span", { style: { color: SLA_COLOR[level], fontSize: 12 }, children: [
        level === "breached" ? "\u2691 " : "",
        waiting
      ] }),
      (!run || run.state === "failed") && /* @__PURE__ */ jsx2(
        Dropdown.Button,
        {
          size: "small",
          onClick: () => onRun(skill),
          menu: { items: [...others.map((s) => ({ key: s, label: s })), { key: "__task", label: "start a task instead" }], onClick: ({ key }) => key === "__task" ? host.newTask?.(toDraftWithReport(issue)) : onRun(key) },
          children: "\u26A1 triage"
        }
      ),
      issue.url && /* @__PURE__ */ jsx2("a", { href: issue.url, target: "_blank", rel: "noreferrer", style: { fontSize: 12 }, children: "accept in Linear \u2197" })
    ] })
  ] });
};
var Detail = ({ issue, run, host }) => /* @__PURE__ */ jsxs2(Flex2, { vertical: true, gap: 8, style: { flex: "0 0 340px", minWidth: 0 }, children: [
  /* @__PURE__ */ jsxs2(Typography2.Title, { level: 5, style: { margin: 0 }, children: [
    issue.key,
    " \xB7 ",
    issue.title
  ] }),
  /* @__PURE__ */ jsxs2(Typography2.Text, { type: "secondary", children: [
    "via ",
    SOURCE_LABELS[issue.source],
    issue.reporter ? ` \xB7 ${issue.reporter}` : "",
    " \xB7 waiting ",
    toWaitingText(toWaitingSince(issue), Date.now())
  ] }),
  issue.description && /* @__PURE__ */ jsx2(Typography2.Paragraph, { style: { whiteSpace: "pre-wrap", margin: 0 }, children: issue.description }),
  run?.state === "done" && run.report && /* @__PURE__ */ jsxs2("div", { style: { border: "1px solid #722ed1", borderRadius: 6, padding: 8 }, children: [
    /* @__PURE__ */ jsxs2(Typography2.Text, { type: "secondary", style: { fontSize: 12 }, children: [
      "triage report \xB7 ",
      run.skill,
      run.cost ? ` \xB7 ${run.cost}` : ""
    ] }),
    /* @__PURE__ */ jsx2(Typography2.Paragraph, { style: { whiteSpace: "pre-wrap", margin: 0 }, children: run.report })
  ] }),
  /* @__PURE__ */ jsxs2(Flex2, { gap: 8, wrap: true, children: [
    /* @__PURE__ */ jsx2(Button2, { size: "small", type: "primary", disabled: !host.newTask, onClick: () => host.newTask?.(toDraftWithReport(issue, run?.state === "done" ? run.report : void 0)), children: "Start task with report" }),
    issue.url && /* @__PURE__ */ jsx2(Button2, { size: "small", href: issue.url, target: "_blank", children: "accept in Linear \u2197" })
  ] }),
  /* @__PURE__ */ jsx2(Typography2.Text, { type: "secondary", style: { fontSize: 12 }, children: "The plugin is read-only: accept, decline, assign and merge happen in Linear." })
] });
var TriageView = ({ ctx, teams, defaultTeam, skill, reloadKey, onCount }) => {
  const [team, setTeam] = useState2(() => pickTeam(teams, readTeam(), defaultTeam));
  const [data, setData] = useState2(null);
  const [error, setError] = useState2(null);
  const [source, setSource] = useState2(null);
  const [sort, setSort] = useState2("oldest");
  const [selected, setSelected] = useState2(null);
  const [runs, setRuns] = useState2({});
  const [notice, setNotice] = useState2(null);
  const [now, setNow] = useState2(() => Date.now());
  const loadRuns = useCallback(async (issues2) => {
    if (!ctx.runsFor) return;
    const found = await Promise.all(issues2.map(async (i) => [i.key, (await ctx.runsFor(i.key).catch(() => []))[0]]));
    setRuns(Object.fromEntries(found.filter((f) => !!f[1])));
  }, [ctx]);
  const load = useCallback(async () => {
    if (!team) return;
    setData(null);
    setError(null);
    try {
      const out = await ctx.api(`/triage?team=${encodeURIComponent(team)}`);
      setData(out);
      onCount(out.triageEnabled ? out.issues.length : null);
      void loadRuns(out.issues);
    } catch (e) {
      setError(e.message);
    }
  }, [ctx, team, loadRuns, onCount]);
  useEffect2(() => {
    void load();
  }, [load, reloadKey]);
  useEffect2(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      if (ctx.runsFor && data) void loadRuns(data.issues);
    }, 15e3);
    return () => clearInterval(id);
  }, [ctx, data, loadRuns]);
  const run = async (issue, name) => {
    if (!ctx.runSkill) {
      if (ctx.newTask) ctx.newTask({ ...toDraftWithReport(issue), problem: `/${name} ${toSkillArg(issue)}` });
      else setNotice("This version of Agent Crew cannot run a skill from a plugin tab. Update the app.");
      return;
    }
    setRuns((r) => ({ ...r, [issue.key]: { state: "running", skill: name, startedAt: Date.now() } }));
    try {
      await ctx.runSkill(name, toSkillArg(issue), { link: { label: issue.key, url: issue.url } });
      void loadRuns(data?.issues ?? []);
    } catch (e) {
      setRuns((r) => ({ ...r, [issue.key]: { state: "failed", skill: name, startedAt: Date.now() } }));
      setNotice(e.message);
    }
  };
  const issues = data?.issues ?? [];
  const visible = useMemo2(() => toVisibleTriage([...issues], source, sort), [issues, source, sort]);
  const untriaged = issues.filter((i) => !runs[i.key] || runs[i.key].state === "failed");
  const current = issues.find((i) => i.key === selected);
  const past = countPastSla(issues, now);
  return /* @__PURE__ */ jsxs2(Flex2, { vertical: true, gap: 12, children: [
    /* @__PURE__ */ jsxs2(Flex2, { gap: 8, align: "center", wrap: true, children: [
      /* @__PURE__ */ jsxs2(Typography2.Text, { type: "secondary", code: true, children: [
        "linear issues --team ",
        team ?? "",
        " --state triage"
      ] }),
      /* @__PURE__ */ jsx2(Select2, { style: { width: 220 }, value: team, onChange: (k) => {
        saveTeam(k);
        setTeam(k);
        setSource(null);
        setSelected(null);
      }, options: teams.map((t) => ({ value: t.key, label: `${t.key} \xB7 ${t.name}` })) }),
      /* @__PURE__ */ jsx2(Button2, { size: "small", onClick: () => void load(), children: "Refresh" })
    ] }),
    notice && /* @__PURE__ */ jsx2(Alert2, { type: "info", showIcon: true, closable: true, message: notice, onClose: () => setNotice(null) }),
    error && /* @__PURE__ */ jsx2(Alert2, { type: "error", showIcon: true, message: error, action: /* @__PURE__ */ jsx2(Button2, { size: "small", onClick: () => void load(), children: "Retry" }) }),
    !error && !data && /* @__PURE__ */ jsx2(Skeleton2, { active: true }),
    data && !data.triageEnabled && /* @__PURE__ */ jsx2(Empty2, { description: /* @__PURE__ */ jsxs2(Fragment, { children: [
      /* @__PURE__ */ jsxs2("b", { children: [
        "Triage is off for ",
        team
      ] }),
      /* @__PURE__ */ jsx2("br", {}),
      "Turn it on in Linear \u2192 team settings \u2192 Triage."
    ] }) }),
    data?.triageEnabled && (issues.length === 0 ? /* @__PURE__ */ jsx2(Empty2, { description: "Nothing waiting in triage" }) : /* @__PURE__ */ jsxs2(Fragment, { children: [
      /* @__PURE__ */ jsx2(
        Alert2,
        {
          type: "warning",
          showIcon: true,
          message: `${issues.length} issue${issues.length === 1 ? "" : "s"} waiting in ${team}'s triage${past ? ` \xB7 ${past} past its SLA` : ""}`,
          description: "Triage holds new issues from Slack, Sentry, GitHub and email until someone accepts or declines them in Linear.",
          action: /* @__PURE__ */ jsxs2(Button2, { size: "small", disabled: !untriaged.length, onClick: () => untriaged.forEach((i) => void run(i, skill)), children: [
            "triage all untriaged (",
            untriaged.length,
            ")"
          ] })
        }
      ),
      /* @__PURE__ */ jsxs2(Flex2, { gap: 6, wrap: true, align: "center", children: [
        /* @__PURE__ */ jsxs2(Tag2.CheckableTag, { checked: source === null, onChange: () => setSource(null), children: [
          "all ",
          issues.length
        ] }),
        toSourceCounts(issues).map((c) => /* @__PURE__ */ jsxs2(Tag2.CheckableTag, { checked: source === c.source, onChange: () => setSource(c.source), children: [
          SOURCE_LABELS[c.source],
          " ",
          c.count
        ] }, c.source)),
        /* @__PURE__ */ jsx2(Select2, { size: "small", value: sort, onChange: setSort, options: [{ value: "oldest", label: "oldest first" }, { value: "newest", label: "newest first" }, { value: "priority", label: "priority" }] }),
        /* @__PURE__ */ jsx2(Typography2.Text, { type: "secondary", style: { fontSize: 12 }, children: "\u{1F512} everyone's \xB7 not only mine" })
      ] }),
      /* @__PURE__ */ jsxs2(Flex2, { gap: 12, align: "flex-start", wrap: true, children: [
        /* @__PURE__ */ jsx2(Flex2, { vertical: true, gap: 8, style: { flex: 1, minWidth: 280 }, children: visible.map((i) => /* @__PURE__ */ jsx2(Row, { issue: i, now, run: runs[i.key], selected: i.key === selected, skill, host: ctx, onSelect: () => setSelected(i.key), onRun: (s) => void run(i, s) }, i.key)) }),
        current && /* @__PURE__ */ jsx2(Detail, { issue: current, run: runs[current.key], host: ctx })
      ] })
    ] }))
  ] });
};

// ../../.agent-crew/worktrees/agent-crew-plugin-linear-20261124-72e8c8/src/web.tsx
const __shared_react_jsx_runtime_8 = globalThis.__AGENT_CREW__.shared["react/jsx-runtime"];
const { jsx: jsx3, jsxs: jsxs3 } = __shared_react_jsx_runtime_8;
var PRIORITIES = [
  { value: 0, label: "No priority" },
  { value: 1, label: "Urgent" },
  { value: 2, label: "High" },
  { value: 3, label: "Medium" },
  { value: 4, label: "Low" }
];
var NewTask = ({ ctx, open, linked, onPick, onClear }) => {
  const [status, setStatus] = useState3(null);
  const [issues, setIssues] = useState3([]);
  const [text, setText] = useState3("");
  const [busy, setBusy] = useState3(false);
  const [error, setError] = useState3(null);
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
  if (!status.configured) return /* @__PURE__ */ jsxs3(Typography3.Paragraph, { type: "secondary", children: [
    "Linear: ",
    status.error ?? "not set up"
  ] });
  if (linked) return /* @__PURE__ */ jsxs3(Flex3, { gap: 8, align: "center", style: { marginBottom: 12 }, children: [
    /* @__PURE__ */ jsx3(Typography3.Text, { type: "secondary", children: "Linked to Linear ticket" }),
    /* @__PURE__ */ jsx3(Tag3, { closable: true, onClose: onClear, children: linked })
  ] });
  return /* @__PURE__ */ jsxs3("div", { style: { marginBottom: 12 }, children: [
    /* @__PURE__ */ jsxs3(Flex3, { gap: 8, children: [
      /* @__PURE__ */ jsx3(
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
      /* @__PURE__ */ jsx3(Button3, { loading: busy, disabled: !text.trim(), onClick: () => void load(text.trim()), children: "Load" })
    ] }),
    error && /* @__PURE__ */ jsx3(Typography3.Text, { type: "secondary", children: error })
  ] });
};
var Tab = ({ ctx }) => {
  const [status, setStatus] = useState3(null);
  const [teams, setTeams] = useState3([]);
  const [defaultTeam, setDefaultTeam] = useState3();
  const [reload, setReload] = useState3(0);
  const [teamsError, setTeamsError] = useState3(null);
  const [team, setTeam] = useState3();
  const [title, setTitle] = useState3("");
  const [description, setDescription] = useState3("");
  const [priority, setPriority] = useState3(0);
  const [busy, setBusy] = useState3(false);
  const [message, setMessage] = useState3(null);
  const [view, setView] = useState3(readView);
  const [config, setConfig] = useState3({ defaultTriageSkill: "triage-investigation", showTriage: true });
  const [mineCount, setMineCount] = useState3(null);
  const [triageCount, setTriageCount] = useState3(null);
  const choose = useCallback2((v) => {
    setView(v);
    saveView(v);
  }, []);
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
  const refresh = useCallback2(async () => {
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
    ctx.api("/config").then(setConfig).catch(() => void 0);
    const first = pickTeam(t.teams, readTeam(), t.defaultTeam);
    if (first) ctx.api(`/triage?team=${encodeURIComponent(first)}`).then((o) => setTriageCount(o.triageEnabled ? o.issues.length : null)).catch(() => setTriageCount(null));
  }, [ctx]);
  useEffect3(() => {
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
  if (!status.configured) return /* @__PURE__ */ jsx3(Card2, { size: "small", title: "Linear", children: /* @__PURE__ */ jsx3(Typography3.Text, { type: "secondary", children: status.error ?? "Not set up" }) });
  return /* @__PURE__ */ jsxs3(Flex3, { vertical: true, gap: 12, children: [
    /* @__PURE__ */ jsx3(Card2, { size: "small", title: config.showTriage && view === "triage" ? "Triage" : `Assigned to me${status.viewer ? ` \xB7 ${status.viewer}` : ""}`, extra: /* @__PURE__ */ jsx3(Button3, { size: "small", onClick: () => void refresh(), children: "Refresh" }), children: teamsError ? /* @__PURE__ */ jsx3(Alert3, { type: "error", showIcon: true, message: teamsError, action: /* @__PURE__ */ jsx3(Button3, { size: "small", onClick: () => void refresh(), children: "Retry" }) }) : teams.length ? /* @__PURE__ */ jsxs3(Flex3, { vertical: true, gap: 12, children: [
      config.showTriage && /* @__PURE__ */ jsx3(
        Segmented,
        {
          value: view,
          onChange: (v) => choose(v),
          options: [
            { value: "mine", label: `my issues${mineCount === null ? "" : ` \xB7 ${mineCount}`}` },
            { value: "triage", label: /* @__PURE__ */ jsxs3("span", { children: [
              "triage",
              triageCount === null ? "" : /* @__PURE__ */ jsxs3("span", { style: { color: triageCount > 0 ? "#d48806" : void 0 }, children: [
                " \xB7 ",
                triageCount
              ] })
            ] }) }
          ]
        }
      ),
      config.showTriage && view === "triage" ? /* @__PURE__ */ jsx3(TriageView, { ctx, teams, defaultTeam, skill: config.defaultTriageSkill, reloadKey: reload, onCount: setTriageCount }) : /* @__PURE__ */ jsx3(LinearBoard, { ctx, teams, defaultTeam, reloadKey: reload, onCount: setMineCount })
    ] }) : /* @__PURE__ */ jsx3(Typography3.Text, { type: "secondary", children: "No teams found in this workspace." }) }),
    /* @__PURE__ */ jsx3(
      Collapse,
      {
        size: "small",
        items: [{ key: "new", label: "New ticket", children: /* @__PURE__ */ jsxs3(Flex3, { vertical: true, gap: 8, children: [
          /* @__PURE__ */ jsxs3(Flex3, { gap: 8, children: [
            /* @__PURE__ */ jsx3(Select3, { style: { width: 160 }, value: team, onChange: setTeam, options: teams.map((t) => ({ value: t.key, label: `${t.key} \xB7 ${t.name}` })), placeholder: "Team" }),
            /* @__PURE__ */ jsx3(Select3, { style: { width: 140 }, value: priority, onChange: setPriority, options: PRIORITIES }),
            /* @__PURE__ */ jsx3(Input, { value: title, onChange: (e) => setTitle(e.target.value), placeholder: "Title", onPressEnter: () => title.trim() && void create() })
          ] }),
          /* @__PURE__ */ jsx3(Input.TextArea, { value: description, onChange: (e) => setDescription(e.target.value), rows: 4, placeholder: "Description (markdown)" }),
          /* @__PURE__ */ jsxs3(Flex3, { gap: 8, align: "center", children: [
            /* @__PURE__ */ jsx3(Button3, { type: "primary", loading: busy, disabled: !title.trim(), onClick: () => void create(), children: "Create ticket" }),
            message && /* @__PURE__ */ jsx3(Typography3.Text, { type: "secondary", children: message })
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
