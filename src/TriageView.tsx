import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Dropdown, Empty, Flex, Select, Skeleton, Tag, Typography } from 'antd';
import type { WebPluginContext } from '@comobytes/agent-crew-sdk/web';
import { pickTeam, readTeam, saveTeam, toDraftFromInternalIssue } from './board';
import type { LinearTeam, TriageIssue, TriageList, TriageSource } from './linear.types';
import {
  countPastSla, SOURCE_LABELS, toSlaLevel, toSourceCounts, toTriageOptions, toVisibleTriage, toWaitingSince, toWaitingText, type TriageSort,
} from './triage';

const SKILLS = ['triage-investigation', 'product-loop', 'sentry-issue-triage'];
const SLA_COLOR = { none: undefined, ok: undefined, near: '#d48806', breached: '#cf1322' } as const;

const Row = ({ issue, now, starting, selected, skill, host, onSelect, onRun }: {
  issue: TriageIssue; now: number; starting: boolean; selected: boolean; skill: string; host: WebPluginContext; onSelect: () => void; onRun: (skill: string) => void;
}) => {
  const level = toSlaLevel(issue, now);
  const waiting = toWaitingText(toWaitingSince(issue), now);
  const others = SKILLS.filter((s) => s !== skill && (s !== 'sentry-issue-triage' || issue.source === 'sentry'));
  return (
    <Flex gap={12} align="flex-start" onClick={onSelect} style={{ padding: 8, cursor: 'pointer', border: '1px solid rgba(128,128,128,.3)', borderRadius: 6, background: selected ? 'rgba(128,128,128,.12)' : undefined }}>
      <Flex vertical gap={2} style={{ flex: 1, minWidth: 0 }}>
        <Flex gap={8} wrap align="center"><Typography.Text type="secondary">{issue.priority}</Typography.Text><b>{issue.key}</b><span>{issue.title}</span></Flex>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>via {SOURCE_LABELS[issue.source]}{issue.sourceDetail ? ` · ${issue.sourceDetail}` : ''}{issue.reporter ? ` · ${issue.reporter}` : ''}</Typography.Text>
      </Flex>
      <Flex vertical gap={4} align="flex-end" onClick={(e) => e.stopPropagation()}>
        <span style={{ color: SLA_COLOR[level], fontSize: 12 }}>{level === 'breached' ? '⚑ ' : ''}{waiting}</span>
        <Dropdown.Button
          size="small"
          loading={starting}
          disabled={starting}
          onClick={() => onRun(skill)}
          menu={{ items: [...others.map((s) => ({ key: s, label: s })), { key: '__task', label: 'start a task instead' }], onClick: ({ key }) => (key === '__task' ? host.newTask?.(toDraftFromInternalIssue(issue)) : onRun(key)) }}
        >⚡ triage</Dropdown.Button>
        {issue.url && <a href={issue.url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>accept in Linear ↗</a>}
      </Flex>
    </Flex>
  );
};

const Detail = ({ issue, host }: { issue: TriageIssue; host: WebPluginContext }) => (
  <Flex vertical gap={8} style={{ flex: '0 0 340px', minWidth: 0 }}>
    <Typography.Title level={5} style={{ margin: 0 }}>{issue.key} · {issue.title}</Typography.Title>
    <Typography.Text type="secondary">via {SOURCE_LABELS[issue.source]}{issue.reporter ? ` · ${issue.reporter}` : ''} · waiting {toWaitingText(toWaitingSince(issue), Date.now())}</Typography.Text>
    {issue.description && <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{issue.description}</Typography.Paragraph>}
    <Flex gap={8} wrap>
      <Button size="small" type="primary" disabled={!host.newTask} onClick={() => host.newTask?.(toDraftFromInternalIssue(issue))}>Start task</Button>
      {issue.url && <Button size="small" href={issue.url} target="_blank">accept in Linear ↗</Button>}
    </Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>The plugin is read-only: accept, decline, assign and merge happen in Linear.</Typography.Text>
  </Flex>
);

/** The team's Triage inbox: filters, and a row action to start a triage skill. */
export const TriageView = ({ ctx, teams, defaultTeam, skill, repoPath, reloadKey, onCount }: {
  ctx: WebPluginContext; teams: LinearTeam[]; defaultTeam?: string; skill: string; repoPath: string; reloadKey: number; onCount: (n: number | null) => void;
}) => {
  const [team, setTeam] = useState<string | undefined>(() => pickTeam(teams, readTeam(), defaultTeam));
  const [data, setData] = useState<TriageList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<TriageSource | null>(null);
  const [sort, setSort] = useState<TriageSort>('oldest');
  const [selected, setSelected] = useState<string | null>(null);
  const [starting, setStarting] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    if (!team) return;
    setData(null);
    setError(null);
    try {
      const out = await ctx.api<TriageList>(`/triage?team=${encodeURIComponent(team)}`);
      setData(out);
      onCount(out.triageEnabled ? out.issues.length : null);
    } catch (e) { setError((e as Error).message); }
  }, [ctx, team, onCount]);

  useEffect(() => { void load(); }, [load, reloadKey]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(id); }, []);

  const run = async (issue: TriageIssue, name: string) => {
    const draft = toDraftFromInternalIssue(issue);
    if (!ctx.startTask) {
      // Older host: hand the skill call to New Task.
      if (ctx.newTask) ctx.newTask({ ...draft, problem: `/${name} ${issue.key}\n\n${draft.problem}` });
      else setNotice('This version of Agent Crew cannot start a task from a plugin tab. Update the app.');
      return;
    }
    setNotice(null);
    setStarting((keys) => [...keys, issue.key]);
    try { await ctx.startTask(draft, toTriageOptions(name, repoPath)); }
    catch (e) { setNotice((e as Error).message); }
    finally { setStarting((keys) => keys.filter((k) => k !== issue.key)); }
  };

  const issues = data?.issues ?? [];
  const visible = useMemo(() => toVisibleTriage([...issues], source, sort), [issues, source, sort]);
  const current = issues.find((i) => i.key === selected);
  const past = countPastSla(issues, now);

  return (
    <Flex vertical gap={12}>
      <Flex gap={8} align="center" wrap>
        <Typography.Text type="secondary" code>linear issues --team {team ?? ''} --state triage</Typography.Text>
        <Select style={{ width: 220 }} value={team} onChange={(k: string) => { saveTeam(k); setTeam(k); setSource(null); setSelected(null); }} options={teams.map((t) => ({ value: t.key, label: `${t.key} · ${t.name}` }))} />
        <Button size="small" onClick={() => void load()}>Refresh</Button>
      </Flex>
      {ctx.startTask && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {repoPath
            ? <>⚡ triage starts right away in <code>{repoPath}</code></>
            : "⚡ triage starts right away in an empty folder, so a repository's skills are not available. Set the triage repository in the Linear plugin settings to use them."}
        </Typography.Text>
      )}
      {notice && <Alert type="info" showIcon closable message={notice} onClose={() => setNotice(null)} />}
      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void load()}>Retry</Button>} />}
      {!error && !data && <Skeleton active />}
      {data && !data.triageEnabled && (
        <Empty description={<><b>Triage is off for {team}</b><br />Turn it on in Linear → team settings → Triage.</>} />
      )}
      {data?.triageEnabled && (issues.length === 0 ? <Empty description="Nothing waiting in triage" /> : (
        <>
          <Alert
            type="warning"
            showIcon
            message={`${issues.length} issue${issues.length === 1 ? '' : 's'} waiting in ${team}'s triage${past ? ` · ${past} past its SLA` : ''}`}
            description="Triage holds new issues from Slack, Sentry, GitHub and email until someone accepts or declines them in Linear."
          />
          <Flex gap={6} wrap align="center">
            <Tag.CheckableTag checked={source === null} onChange={() => setSource(null)}>all {issues.length}</Tag.CheckableTag>
            {toSourceCounts(issues).map((c) => <Tag.CheckableTag key={c.source} checked={source === c.source} onChange={() => setSource(c.source)}>{SOURCE_LABELS[c.source]} {c.count}</Tag.CheckableTag>)}
            <Select size="small" value={sort} onChange={setSort} options={[{ value: 'oldest', label: 'oldest first' }, { value: 'newest', label: 'newest first' }, { value: 'priority', label: 'priority' }]} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>🔒 everyone's · not only mine</Typography.Text>
          </Flex>
          <Flex gap={12} align="flex-start" wrap>
            <Flex vertical gap={8} style={{ flex: 1, minWidth: 280 }}>
              {visible.map((i) => <Row key={i.key} issue={i} now={now} starting={starting.includes(i.key)} selected={i.key === selected} skill={skill} host={ctx} onSelect={() => setSelected(i.key)} onRun={(s) => void run(i, s)} />)}
            </Flex>
            {current && <Detail issue={current} host={ctx} />}
          </Flex>
        </>
      ))}
    </Flex>
  );
};
