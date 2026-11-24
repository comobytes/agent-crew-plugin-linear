import { useCallback, useEffect, useState } from 'react';
import { Alert, AutoComplete, Button, Card, Collapse, Flex, Input, Segmented, Select, Tag, Typography } from 'antd';
import { defineWebPlugin, type NewTaskProps, type WebPluginContext } from '@agent-crew/plugin-sdk/web';
import { pickTeam, readTeam, takePendingDraft } from './board';
import { LinearBoard } from './LinearBoard';
import { TriageView, type TriageHost } from './TriageView';
import { readView, saveView, type LinearView } from './triage';
import { toProblemFromInternalIssue } from './linear.mappers';
import type { LinearIssue, LinearStatus, LinearTeam, TriageList } from './linear.types';

const PRIORITIES = [
  { value: 0, label: 'No priority' }, { value: 1, label: 'Urgent' }, { value: 2, label: 'High' },
  { value: 3, label: 'Medium' }, { value: 4, label: 'Low' },
];

/** Start a task from a Linear ticket: pick one of yours or paste a key / URL. */
const NewTask = ({ ctx, open, linked, onPick, onClear }: NewTaskProps) => {
  const [status, setStatus] = useState<LinearStatus | null>(null);
  const [issues, setIssues] = useState<LinearIssue[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // A "Start task" click on the board when the host could not open this dialog itself.
    const waiting = takePendingDraft();
    if (waiting) onPick(waiting);
    setError(null);
    ctx.api<LinearStatus>('/status').then(async (s) => {
      setStatus(s);
      if (s.configured) setIssues((await ctx.api<{ issues: LinearIssue[] }>('/issues').catch((e: Error) => { setError(e.message); return { issues: [] }; })).issues);
    }).catch((e: Error) => setStatus({ configured: false, error: e.message }));
  }, [open, ctx]);

  const load = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      const { issue } = await ctx.api<{ issue: LinearIssue }>(`/issue?key=${encodeURIComponent(value)}`);
      onPick({ title: `${issue.key}: ${issue.title}`, problem: toProblemFromInternalIssue(issue), link: { label: issue.key, url: issue.url } });
      setText('');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  if (!status) return null;
  if (!status.configured) return <Typography.Paragraph type="secondary">Linear: {status.error ?? 'not set up'}</Typography.Paragraph>;
  if (linked) return (
    <Flex gap={8} align="center" style={{ marginBottom: 12 }}>
      <Typography.Text type="secondary">Linked to Linear ticket</Typography.Text>
      <Tag closable onClose={onClear}>{linked}</Tag>
    </Flex>
  );
  return (
    <div style={{ marginBottom: 12 }}>
      <Flex gap={8}>
        <AutoComplete
          style={{ flex: 1 }}
          value={text}
          onChange={setText}
          onSelect={(v: string) => void load(v)}
          options={issues.map((i) => ({ value: i.key, label: `${i.key} · ${i.title} (${i.status})` }))}
          placeholder="Start from a Linear ticket: pick one of yours or paste ENG-123 / its URL"
          filterOption={(input, o) => String(o?.label ?? '').toLowerCase().includes(input.toLowerCase())}
          disabled={busy}
          popupMatchSelectWidth
        />
        <Button loading={busy} disabled={!text.trim()} onClick={() => void load(text.trim())}>Load</Button>
      </Flex>
      {error && <Typography.Text type="secondary">{error}</Typography.Text>}
    </div>
  );
};

/** The tab: create a ticket, and see the open tickets assigned to you. */
const Tab = ({ ctx }: { ctx: WebPluginContext }) => {
  const [status, setStatus] = useState<LinearStatus | null>(null);
  const [teams, setTeams] = useState<LinearTeam[]>([]);
  const [defaultTeam, setDefaultTeam] = useState<string | undefined>();
  const [reload, setReload] = useState(0);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [team, setTeam] = useState<string | undefined>();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [view, setView] = useState<LinearView>(readView);
  const [config, setConfig] = useState({ defaultTriageSkill: 'triage-investigation', showTriage: true });
  const [mineCount, setMineCount] = useState<number | null>(null);
  const [triageCount, setTriageCount] = useState<number | null>(null);

  const choose = useCallback((v: LinearView) => { setView(v); saveView(v); }, []);
  // `g m` my issues, `g t` triage.
  useEffect(() => {
    let armed = 0;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'g') { armed = Date.now(); return; }
      if (Date.now() - armed < 1500 && (e.key === 'm' || e.key === 't')) { choose(e.key === 'm' ? 'mine' : 'triage'); armed = 0; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choose]);

  const refresh = useCallback(async () => {
    const s = await ctx.api<LinearStatus>('/status').catch((e: Error) => ({ configured: false, error: e.message }) as LinearStatus);
    setStatus(s);
    if (!s.configured) return;
    let t: { teams: LinearTeam[]; defaultTeam?: string };
    try {
      t = await ctx.api<{ teams: LinearTeam[]; defaultTeam?: string }>('/teams');
      setTeamsError(null);
    } catch (e) {
      setTeamsError((e as Error).message);
      return;
    }
    setTeams(t.teams);
    setDefaultTeam(t.defaultTeam);
    setTeam((cur) => cur ?? t.defaultTeam ?? t.teams[0]?.key);
    setReload((n) => n + 1);
    ctx.api<typeof config>('/config').then(setConfig).catch(() => undefined);
    const first = pickTeam(t.teams, readTeam(), t.defaultTeam);
    if (first) ctx.api<TriageList>(`/triage?team=${encodeURIComponent(first)}`).then((o) => setTriageCount(o.triageEnabled ? o.issues.length : null)).catch(() => setTriageCount(null));
  }, [ctx]);

  useEffect(() => { void refresh(); return ctx.on('created', () => void refresh()); }, [ctx, refresh]);

  const create = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { issue } = await ctx.api<{ issue: LinearIssue }>('/issue', { teamKey: team, title, description, priority });
      setMessage(`Created ${issue.key}${issue.url ? ` · ${issue.url}` : ''}`);
      setTitle('');
      setDescription('');
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  };

  if (!status) return null;
  if (!status.configured) return <Card size="small" title="Linear"><Typography.Text type="secondary">{status.error ?? 'Not set up'}</Typography.Text></Card>;
  return (
    <Flex vertical gap={12}>
      <Card size="small" title={config.showTriage && view === 'triage' ? 'Triage' : `Assigned to me${status.viewer ? ` · ${status.viewer}` : ''}`} extra={<Button size="small" onClick={() => void refresh()}>Refresh</Button>}>
        {teamsError ? <Alert type="error" showIcon message={teamsError} action={<Button size="small" onClick={() => void refresh()}>Retry</Button>} />
          : teams.length ? (
            <Flex vertical gap={12}>
              {config.showTriage && (
                <Segmented
                  value={view}
                  onChange={(v) => choose(v as LinearView)}
                  options={[
                    { value: 'mine', label: `my issues${mineCount === null ? '' : ` · ${mineCount}`}` },
                    { value: 'triage', label: <span>triage{triageCount === null ? '' : <span style={{ color: triageCount > 0 ? '#d48806' : undefined }}> · {triageCount}</span>}</span> },
                  ]}
                />
              )}
              {config.showTriage && view === 'triage'
                ? <TriageView ctx={ctx as TriageHost} teams={teams} defaultTeam={defaultTeam} skill={config.defaultTriageSkill} reloadKey={reload} onCount={setTriageCount} />
                : <LinearBoard ctx={ctx} teams={teams} defaultTeam={defaultTeam} reloadKey={reload} onCount={setMineCount} />}
            </Flex>
          )
          : <Typography.Text type="secondary">No teams found in this workspace.</Typography.Text>}
      </Card>
      <Collapse
        size="small"
        items={[{ key: 'new', label: 'New ticket', children: (
        <Flex vertical gap={8}>
          <Flex gap={8}>
            <Select style={{ width: 160 }} value={team} onChange={setTeam} options={teams.map((t) => ({ value: t.key, label: `${t.key} · ${t.name}` }))} placeholder="Team" />
            <Select style={{ width: 140 }} value={priority} onChange={setPriority} options={PRIORITIES} />
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" onPressEnter={() => title.trim() && void create()} />
          </Flex>
          <Input.TextArea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="Description (markdown)" />
          <Flex gap={8} align="center">
            <Button type="primary" loading={busy} disabled={!title.trim()} onClick={() => void create()}>Create ticket</Button>
            {message && <Typography.Text type="secondary">{message}</Typography.Text>}
          </Flex>
        </Flex>
        ) }]}
      />
    </Flex>
  );
};

export default defineWebPlugin({ Tab, NewTask });
