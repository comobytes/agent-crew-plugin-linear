import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Dropdown, Empty, Flex, Select, Skeleton, Tag, Typography } from 'antd';
import type { NewTaskDraft, WebPluginContext } from '@agent-crew/plugin-sdk/web';
import { pickTeam, readTeam, saveTeam } from './board';
import type { LinearTeam, TriageIssue, TriageList, TriageSource } from './linear.types';
import {
  countPastSla, SOURCE_LABELS, toDraftWithReport, toSkillArg, toSlaLevel, toSourceCounts, toVisibleTriage, toWaitingSince, toWaitingText, type TriageSort,
} from './triage';
import { TriageOff } from './TriageOff';

/** A run of a skill on an issue, as the host reports it. */
export type TriageRun = { state: 'running' | 'done' | 'failed'; skill: string; startedAt: number; summary?: string; report?: string; cost?: string; url?: string };

/**
 * Optional host capabilities (generic, shared with the Sentry and GitHub plugins). Hosts without them
 * still get the list and the detail; "triage" then opens New Task with the skill call as the problem.
 */
export type TriageHost = WebPluginContext & {
  newTask?: (draft: NewTaskDraft) => void;
  runSkill?: (skill: string, arg: string, opts: { link: { label: string; url?: string } }) => Promise<void>;
  /** Runs linked to an issue key (the run link's label), newest first. */
  runsFor?: (label: string) => Promise<TriageRun[]>;
};

const SKILLS = ['triage-investigation', 'product-loop', 'sentry-issue-triage'];
const SLA_COLOR = { none: undefined, ok: undefined, near: '#d48806', breached: '#cf1322' } as const;

const Row = ({ issue, now, run, selected, skill, host, onSelect, onRun }: {
  issue: TriageIssue; now: number; run?: TriageRun; selected: boolean; skill: string; host: TriageHost; onSelect: () => void; onRun: (skill: string) => void;
}) => {
  const level = toSlaLevel(issue, now);
  const waiting = toWaitingText(toWaitingSince(issue), now);
  const others = SKILLS.filter((s) => s !== skill && (s !== 'sentry-issue-triage' || issue.source === 'sentry'));
  return (
    <Flex gap={12} align="flex-start" onClick={onSelect} style={{ padding: 8, cursor: 'pointer', border: '1px solid rgba(128,128,128,.3)', borderRadius: 6, background: selected ? 'rgba(128,128,128,.12)' : undefined }}>
      <Flex vertical gap={2} style={{ flex: 1, minWidth: 0 }}>
        <Flex gap={8} wrap align="center"><Typography.Text type="secondary">{issue.priority}</Typography.Text><b>{issue.key}</b><span>{issue.title}</span></Flex>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>via {SOURCE_LABELS[issue.source]}{issue.sourceDetail ? ` · ${issue.sourceDetail}` : ''}{issue.reporter ? ` · ${issue.reporter}` : ''}</Typography.Text>
        {run?.state === 'running' && <Typography.Text style={{ fontSize: 12 }}>● {run.skill} · {toWaitingText(run.startedAt, now)}{run.url && <> · <a href={run.url} onClick={(e) => e.stopPropagation()}>open run →</a></>}</Typography.Text>}
        {run?.state === 'done' && <Typography.Text style={{ fontSize: 12, color: '#722ed1' }}>{run.summary || 'Report ready'} · <a onClick={onSelect}>read report →</a></Typography.Text>}
        {run?.state === 'failed' && <Typography.Text type="danger" style={{ fontSize: 12 }}>{run.skill} failed</Typography.Text>}
      </Flex>
      <Flex vertical gap={4} align="flex-end" onClick={(e) => e.stopPropagation()}>
        <span style={{ color: SLA_COLOR[level], fontSize: 12 }}>{level === 'breached' ? '⚑ ' : ''}{waiting}</span>
        {(!run || run.state === 'failed') && (
          <Dropdown.Button
            size="small"
            onClick={() => onRun(skill)}
            menu={{ items: [...others.map((s) => ({ key: s, label: s })), { key: '__task', label: 'start a task instead' }], onClick: ({ key }) => (key === '__task' ? host.newTask?.(toDraftWithReport(issue)) : onRun(key)) }}
          >⚡ triage</Dropdown.Button>
        )}
        {issue.url && <a href={issue.url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>accept in Linear ↗</a>}
      </Flex>
    </Flex>
  );
};

const Detail = ({ issue, run, host }: { issue: TriageIssue; run?: TriageRun; host: TriageHost }) => (
  <Flex vertical gap={8} style={{ flex: '0 0 340px', minWidth: 0 }}>
    <Typography.Title level={5} style={{ margin: 0 }}>{issue.key} · {issue.title}</Typography.Title>
    <Typography.Text type="secondary">via {SOURCE_LABELS[issue.source]}{issue.reporter ? ` · ${issue.reporter}` : ''} · waiting {toWaitingText(toWaitingSince(issue), Date.now())}</Typography.Text>
    {issue.description && <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{issue.description}</Typography.Paragraph>}
    {run?.state === 'done' && run.report && (
      <div style={{ border: '1px solid #722ed1', borderRadius: 6, padding: 8 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>triage report · {run.skill}{run.cost ? ` · ${run.cost}` : ''}</Typography.Text>
        <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{run.report}</Typography.Paragraph>
      </div>
    )}
    <Flex gap={8} wrap>
      <Button size="small" type="primary" disabled={!host.newTask} onClick={() => host.newTask?.(toDraftWithReport(issue, run?.state === 'done' ? run.report : undefined))}>Start task with report</Button>
      {issue.url && <Button size="small" href={issue.url} target="_blank">accept in Linear ↗</Button>}
    </Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>The plugin is read-only: accept, decline, assign and merge happen in Linear.</Typography.Text>
  </Flex>
);

/** The team's Triage inbox: filters, a row action to run a triage skill, and the report. */
export const TriageView = ({ ctx, teams, defaultTeam, skill, reloadKey, onCount, onHide }: {
  ctx: TriageHost; teams: LinearTeam[]; defaultTeam?: string; skill: string; reloadKey: number; onCount: (n: number | null) => void; onHide: () => Promise<void>;
}) => {
  const [team, setTeam] = useState<string | undefined>(() => pickTeam(teams, readTeam(), defaultTeam));
  const [data, setData] = useState<TriageList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<TriageSource | null>(null);
  const [sort, setSort] = useState<TriageSort>('oldest');
  const [selected, setSelected] = useState<string | null>(null);
  const [runs, setRuns] = useState<Record<string, TriageRun>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const loadRuns = useCallback(async (issues: TriageIssue[]) => {
    if (!ctx.runsFor) return;
    const found = await Promise.all(issues.map(async (i) => [i.key, (await ctx.runsFor!(i.key).catch(() => []))[0]] as const));
    setRuns(Object.fromEntries(found.filter((f): f is [string, TriageRun] => !!f[1])));
  }, [ctx]);

  const load = useCallback(async () => {
    if (!team) return;
    setData(null);
    setError(null);
    try {
      const out = await ctx.api<TriageList>(`/triage?team=${encodeURIComponent(team)}`);
      setData(out);
      onCount(out.triageEnabled ? out.issues.length : null);
      void loadRuns(out.issues);
    } catch (e) { setError((e as Error).message); }
  }, [ctx, team, loadRuns, onCount]);

  useEffect(() => { void load(); }, [load, reloadKey]);
  useEffect(() => { const id = setInterval(() => { setNow(Date.now()); if (ctx.runsFor && data) void loadRuns(data.issues); }, 15_000); return () => clearInterval(id); }, [ctx, data, loadRuns]);

  const run = async (issue: TriageIssue, name: string) => {
    if (!ctx.runSkill) {
      // Older host: hand the skill call to New Task.
      if (ctx.newTask) ctx.newTask({ ...toDraftWithReport(issue), problem: `/${name} ${toSkillArg(issue)}` });
      else setNotice('This version of Agent Crew cannot run a skill from a plugin tab. Update the app.');
      return;
    }
    setRuns((r) => ({ ...r, [issue.key]: { state: 'running', skill: name, startedAt: Date.now() } }));
    try { await ctx.runSkill(name, toSkillArg(issue), { link: { label: issue.key, url: issue.url } }); void loadRuns(data?.issues ?? []); }
    catch (e) { setRuns((r) => ({ ...r, [issue.key]: { state: 'failed', skill: name, startedAt: Date.now() } })); setNotice((e as Error).message); }
  };

  const issues = data?.issues ?? [];
  const visible = useMemo(() => toVisibleTriage([...issues], source, sort), [issues, source, sort]);
  const untriaged = issues.filter((i) => !runs[i.key] || runs[i.key]!.state === 'failed');
  const current = issues.find((i) => i.key === selected);
  const past = countPastSla(issues, now);

  return (
    <Flex vertical gap={12}>
      <Flex gap={8} align="center" wrap>
        <Typography.Text type="secondary" code>$ linear issues --team {team ?? ''} --state triage</Typography.Text>
        <Select style={{ width: 220 }} value={team} onChange={(k: string) => { saveTeam(k); setTeam(k); setSource(null); setSelected(null); }} options={teams.map((t) => ({ value: t.key, label: `${t.key} · ${t.name}` }))} />
        <Button size="small" onClick={() => void load()}>Refresh</Button>
      </Flex>
      {notice && <Alert type="info" showIcon closable message={notice} onClose={() => setNotice(null)} />}
      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void load()}>Retry</Button>} />}
      {!error && !data && <Skeleton active />}
      {data && !data.triageEnabled && (
        <TriageOff teamName={teams.find((t) => t.key === team)?.name ?? team ?? ''} settingsUrl={data.settingsUrl} onHide={onHide} />
      )}
      {data?.triageEnabled && (issues.length === 0 ? <Empty description="Nothing waiting in triage" /> : (
        <>
          <Alert
            type="warning"
            showIcon
            message={`${issues.length} issue${issues.length === 1 ? '' : 's'} waiting in ${team}'s triage${past ? ` · ${past} past its SLA` : ''}`}
            description="Triage holds new issues from Slack, Sentry, GitHub and email until someone accepts or declines them in Linear."
            action={<Button size="small" disabled={!untriaged.length} onClick={() => untriaged.forEach((i) => void run(i, skill))}>triage all untriaged ({untriaged.length})</Button>}
          />
          <Flex gap={6} wrap align="center">
            <Tag.CheckableTag checked={source === null} onChange={() => setSource(null)}>all {issues.length}</Tag.CheckableTag>
            {toSourceCounts(issues).map((c) => <Tag.CheckableTag key={c.source} checked={source === c.source} onChange={() => setSource(c.source)}>{SOURCE_LABELS[c.source]} {c.count}</Tag.CheckableTag>)}
            <Select size="small" value={sort} onChange={setSort} options={[{ value: 'oldest', label: 'oldest first' }, { value: 'newest', label: 'newest first' }, { value: 'priority', label: 'priority' }]} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>🔒 everyone's · not only mine</Typography.Text>
          </Flex>
          <Flex gap={12} align="flex-start" wrap>
            <Flex vertical gap={8} style={{ flex: 1, minWidth: 280 }}>
              {visible.map((i) => <Row key={i.key} issue={i} now={now} run={runs[i.key]} selected={i.key === selected} skill={skill} host={ctx} onSelect={() => setSelected(i.key)} onRun={(s) => void run(i, s)} />)}
            </Flex>
            {current && <Detail issue={current} run={runs[current.key]} host={ctx} />}
          </Flex>
        </>
      ))}
    </Flex>
  );
};
