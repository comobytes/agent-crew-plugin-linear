import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AutoComplete, Button, Card, Flex, Segmented, Skeleton, Tag, Typography } from 'antd';
import { defineWebPlugin, type NewTaskProps, type WebPluginContext } from '@comobytes/agent-crew-sdk/web';
import { clearCache, readTabCache, saveTabCache } from './boardCache';
import { pickTeam, readTeam, takePendingDraft } from './board';
import { LinearBoard } from './LinearBoard';
import { TriageView } from './TriageView';
import { readView, saveTriageHidden, saveView, type LinearView } from './triage';
import { toProblemFromInternalIssue } from './linear.mappers';
import type { LinearIssue, LinearStatus, LinearTeam, TriageList } from './linear.types';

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

/** The tab: the tickets assigned to you, as a board, and the triage list. */
const Tab = ({ ctx }: { ctx: WebPluginContext }) => {
  // The last visit's teams and settings, so the tab can be drawn before Linear answers.
  const [cached] = useState(readTabCache);
  const [status, setStatus] = useState<LinearStatus | null>(null);
  const [teams, setTeams] = useState<LinearTeam[]>(cached?.teams ?? []);
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [defaultTeam, setDefaultTeam] = useState<string | undefined>(cached?.defaultTeam);
  const [reload, setReload] = useState(0);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const latest = useRef(0);
  const [view, setView] = useState<LinearView>(readView);
  const [config, setConfig] = useState(cached?.config ?? { defaultTriageSkill: 'triage-investigation', showTriage: true });
  const [mineCount, setMineCount] = useState<number | null>(null);
  const [triageCount, setTriageCount] = useState<number | null>(null);

  const choose = useCallback((v: LinearView) => { setView(v); saveView(v); }, []);
  const hideTriage = useCallback(async () => {
    await saveTriageHidden(ctx.id);
    setConfig((c) => ({ ...c, showTriage: false }));
    // The next visit draws from the cache before /config answers.
    const kept = readTabCache();
    if (kept?.config) saveTabCache({ ...kept, config: { ...kept.config, showTriage: false } });
    choose('mine');
  }, [ctx, choose]);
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

  /** `reloadViews` makes the board and triage fetch again; on mount they already are. */
  const refresh = useCallback(async (reloadViews = true) => {
    const mine = ++latest.current;
    const reloadNow = () => { if (reloadViews) setReload((n) => n + 1); };
    const s = await ctx.api<LinearStatus>('/status').catch((e: Error) => ({ configured: false, error: e.message }) as LinearStatus);
    if (mine !== latest.current) return;
    setStatus(s);
    if (!s.configured) {
      // A missing or rejected key must not keep showing the old list; an unreachable Linear may.
      if (/api key/i.test(s.error ?? '')) { clearCache(); setTeams([]); }
      else reloadNow();
      return;
    }
    let t: { teams: LinearTeam[]; defaultTeam?: string };
    try {
      t = await ctx.api<{ teams: LinearTeam[]; defaultTeam?: string }>('/teams');
    } catch (e) {
      if (mine !== latest.current) return;
      setTeamsError((e as Error).message);
      reloadNow();
      return;
    }
    if (mine !== latest.current) return;
    setTeamsError(null);
    setTeams(t.teams);
    setTeamsLoaded(true);
    setDefaultTeam(t.defaultTeam);
    reloadNow();
    const remember = (c?: typeof config) => saveTabCache({ teams: t.teams, defaultTeam: t.defaultTeam, config: c });
    remember(readTabCache()?.config);
    ctx.api<typeof config>('/config').then((c) => { setConfig(c); remember(c); }).catch(() => undefined);
    const first = pickTeam(t.teams, readTeam(), t.defaultTeam);
    if (first) ctx.api<TriageList>(`/triage?team=${encodeURIComponent(first)}`).then((o) => setTriageCount(o.triageEnabled ? o.issues.length : null)).catch(() => setTriageCount(null));
  }, [ctx]);

  useEffect(() => { void refresh(false); return ctx.on('created', () => void refresh()); }, [ctx, refresh]);

  // An unreachable Linear leaves the cached board up; the board shows its own error.
  if (status && !status.configured && !teams.length) return <Card size="small" title="Linear"><Typography.Text type="secondary">{status.error ?? 'Not set up'}</Typography.Text></Card>;
  return (
    <Flex vertical gap={12}>
      <Card size="small" variant="borderless" style={{ background: 'transparent' }} styles={{ header: { borderBottom: 'none', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, fontWeight: 400, opacity: 0.7 } }} title={config.showTriage && view === 'triage' ? '$ triage' : `$ assigned to me${status?.viewer ? ` · ${status.viewer}` : ''}`} extra={<Button size="small" onClick={() => void refresh()}>Refresh</Button>}>
        {teamsError && !teams.length ? <Alert type="error" showIcon message={teamsError} action={<Button size="small" onClick={() => { setTeamsError(null); void refresh(); }}>Retry</Button>} />
          : teams.length || !teamsLoaded ? (
            <Flex vertical gap={12}>
              {config.showTriage && (
                <Segmented
                  style={{ alignSelf: 'flex-start' }}
                  value={view}
                  onChange={(v) => choose(v as LinearView)}
                  options={[
                    { value: 'mine', label: `my issues${mineCount === null ? '' : ` · ${mineCount}`}` },
                    { value: 'triage', label: <span>triage{triageCount === null ? '' : <span style={{ color: triageCount > 0 ? 'var(--ac-warn)' : undefined }}> · {triageCount}</span>}</span> },
                  ]}
                />
              )}
              {config.showTriage && view === 'triage'
                // Triage picks its team when it mounts, so it waits for the teams.
                ? !teams.length ? <Skeleton active /> : <TriageView ctx={ctx} teams={teams} defaultTeam={defaultTeam} skill={config.defaultTriageSkill} reloadKey={reload} onCount={setTriageCount} onHide={hideTriage} />
                : <LinearBoard ctx={ctx} teams={teams} defaultTeam={defaultTeam} reloadKey={reload} onRetryTeams={() => void refresh()} onCount={setMineCount} />}
            </Flex>
          )
          : <Typography.Text type="secondary">No teams found in this workspace.</Typography.Text>}
      </Card>
    </Flex>
  );
};

export default defineWebPlugin({ Tab, NewTask });
