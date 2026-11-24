import { useCallback, useEffect, useState } from 'react';
import { Alert, AutoComplete, Button, Card, Flex, Tag, Typography } from 'antd';
import { defineWebPlugin, type NewTaskProps, type WebPluginContext } from '@agent-crew/plugin-sdk/web';
import { takePendingDraft } from './board';
import { LinearBoard } from './LinearBoard';
import { toProblemFromInternalIssue } from './linear.mappers';
import type { LinearIssue, LinearStatus, LinearTeam } from './linear.types';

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

/** The tab: the tickets assigned to you, as a board. */
const Tab = ({ ctx }: { ctx: WebPluginContext }) => {
  const [status, setStatus] = useState<LinearStatus | null>(null);
  const [teams, setTeams] = useState<LinearTeam[]>([]);
  const [defaultTeam, setDefaultTeam] = useState<string | undefined>();
  const [reload, setReload] = useState(0);
  const [teamsError, setTeamsError] = useState<string | null>(null);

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
    setReload((n) => n + 1);
  }, [ctx]);

  useEffect(() => { void refresh(); return ctx.on('created', () => void refresh()); }, [ctx, refresh]);

  if (!status) return null;
  if (!status.configured) return <Card size="small" title="Linear"><Typography.Text type="secondary">{status.error ?? 'Not set up'}</Typography.Text></Card>;
  return (
    <Flex vertical gap={12}>
      <Card size="small" variant="borderless" style={{ background: 'transparent' }} styles={{ header: { borderBottom: 'none', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, fontWeight: 400, opacity: 0.7 } }} title={`$ assigned to me${status.viewer ? ` · ${status.viewer}` : ''}`} extra={<Button size="small" onClick={() => void refresh()}>Refresh</Button>}>
        {teamsError ? <Alert type="error" showIcon message={teamsError} action={<Button size="small" onClick={() => void refresh()}>Retry</Button>} />
          : teams.length ? <LinearBoard ctx={ctx} teams={teams} defaultTeam={defaultTeam} reloadKey={reload} />
          : <Typography.Text type="secondary">No teams found in this workspace.</Typography.Text>}
      </Card>
    </Flex>
  );
};

export default defineWebPlugin({ Tab, NewTask });
