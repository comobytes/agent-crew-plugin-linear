import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AutoComplete, Button, Card, Flex, Segmented, Skeleton, Tag, Typography } from 'antd';
import { defineWebPlugin, type NewTaskProps, type WebPluginContext } from '@comobytes/agent-crew-sdk/web';
import styled from 'styled-components';
import { clearCache, readTabCache, saveTabCache } from './boardCache';
import { pickTeam, readTeam, takePendingDraft } from './board';
import { HeaderActions } from './HeaderActions';
import { LinearBoard } from './LinearBoard';
import { PageHeader } from '@comobytes/agent-crew-ui/PageHeader';
import { TriageView } from './TriageView';
import { readView, saveTriageHidden, saveView, toLinearViewUrl, type LinearView, type ViewStatus } from './triage';
import { toProblemFromInternalIssue } from './linear.mappers';
import type { LinearIssue, LinearStatus, LinearTeam, TriageList } from './linear.types';

const LinkedRow = styled(Flex)`
  margin-bottom: 12px;
`;

const Picker = styled.div`
  margin-bottom: 12px;
`;

const TicketInput = styled(AutoComplete<string>)`
  && { flex: 1; }
`;

/** Where the open view puts its filters: the right side of the view switch's row. */
const FilterSlot = styled.div`
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 16px;
`;

const TriageCount = styled.span<{ $waiting: boolean }>`
  color: ${({ $waiting }) => ($waiting ? 'var(--ac-warn)' : 'inherit')};
`;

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
    <LinkedRow
      gap={8}
      align="center"
    >
      <Typography.Text type="secondary">Linked to Linear ticket</Typography.Text>
      <Tag
        closable
        onClose={onClear}
      >
        {linked}
      </Tag>
    </LinkedRow>
  );
  return (
    <Picker>
      <Flex gap={8}>
        <TicketInput
          value={text}
          onChange={setText}
          onSelect={(v: string) => void load(v)}
          options={issues.map((i) => ({ value: i.key, label: `${i.key} · ${i.title} (${i.status})` }))}
          placeholder="Start from a Linear ticket: pick one of yours or paste ENG-123 / its URL"
          filterOption={(input, o) => String(o?.label ?? '').toLowerCase().includes(input.toLowerCase())}
          disabled={busy}
          popupMatchSelectWidth
        />
        <Button
          loading={busy}
          disabled={!text.trim()}
          onClick={() => void load(text.trim())}
        >
          Load
        </Button>
      </Flex>
      {error && <Typography.Text type="secondary">{error}</Typography.Text>}
    </Picker>
  );
};

type TabProps = { ctx: WebPluginContext };

/** The tab: the tickets assigned to you, as a board, and the triage list. */
const Tab = ({ ctx }: TabProps) => {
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
  const [workspaceUrl, setWorkspaceUrl] = useState(cached?.workspaceUrl);
  const [viewStatus, setViewStatus] = useState<ViewStatus>({ syncing: false });
  // True while Sync (or the first load) asks for the status and the teams, before the view reloads.
  const [refreshing, setRefreshing] = useState(true);
  const [filterSlot, setFilterSlot] = useState<HTMLDivElement | null>(null);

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
  const load = useCallback(async (reloadViews: boolean) => {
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
    type Teams = { teams: LinearTeam[]; defaultTeam?: string; workspaceUrl?: string };
    let t: Teams;
    try {
      t = await ctx.api<Teams>('/teams');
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
    setWorkspaceUrl(t.workspaceUrl);
    reloadNow();
    const remember = (c?: typeof config) => saveTabCache({ teams: t.teams, defaultTeam: t.defaultTeam, workspaceUrl: t.workspaceUrl, config: c });
    remember(readTabCache()?.config);
    ctx.api<typeof config>('/config').then((c) => { setConfig(c); remember(c); }).catch(() => undefined);
    const first = pickTeam(t.teams, readTeam(), t.defaultTeam);
    if (first) ctx.api<TriageList>(`/triage?team=${encodeURIComponent(first)}`).then((o) => setTriageCount(o.triageEnabled ? o.issues.length : null)).catch(() => setTriageCount(null));
  }, [ctx]);

  const refresh = useCallback(async (reloadViews = true) => {
    setRefreshing(true);
    const running = load(reloadViews);
    const mine = latest.current;
    // An older call that ends late must not re-enable Resync while a newer one runs.
    try { await running; } finally { if (mine === latest.current) setRefreshing(false); }
  }, [load]);

  useEffect(() => { void refresh(false); return ctx.on('created', () => void refresh()); }, [ctx, refresh]);

  const retryTeams = () => {
    setTeamsError(null);
    void refresh();
  };

  const head = {
    command: 'agent-crew --plugin --linear',
    title: 'Linear',
    description: 'Your tickets and the triage queue, each one click from a task.',
  };
  // An unreachable Linear leaves the cached board up; the board shows its own error.
  if (status && !status.configured && !teams.length) return (
    <Flex
      vertical
      gap={12}
    >
      <PageHeader {...head} />
      <Card size="small">
        <Typography.Text type="secondary">{status.error ?? 'Not set up'}</Typography.Text>
      </Card>
    </Flex>
  );

  const retryButton = (
    <Button
      size="small"
      onClick={retryTeams}
    >
      Retry
    </Button>
  );
  const myLabel = `my issues${mineCount === null ? '' : ` · ${mineCount}`}`;
  const triageLabel = <span>triage{triageCount === null ? '' : <TriageCount $waiting={triageCount > 0}> · {triageCount}</TriageCount>}</span>;

  const shownView: LinearView = config.showTriage ? view : 'mine';

  /** The view under the switch. Triage picks its team when it mounts, so it waits for the teams. */
  const toView = () => {
    if (shownView !== 'triage') return (
      <LinearBoard
        ctx={ctx}
        teams={teams}
        defaultTeam={defaultTeam}
        reloadKey={reload}
        onRetryTeams={() => void refresh()}
        onCount={setMineCount}
        filterSlot={filterSlot}
        onStatus={setViewStatus}
      />
    );
    if (!teams.length) return <Skeleton active />;
    return (
      <TriageView
        ctx={ctx}
        teams={teams}
        defaultTeam={defaultTeam}
        skill={config.defaultTriageSkill}
        reloadKey={reload}
        onCount={setTriageCount}
        onHide={hideTriage}
        filterSlot={filterSlot}
        onStatus={setViewStatus}
      />
    );
  };

  const toBody = () => {
    if (teamsError && !teams.length) return (
      <Alert
        type="error"
        showIcon
        message={teamsError}
        action={retryButton}
      />
    );
    if (!teams.length && teamsLoaded) return <Typography.Text type="secondary">No teams found in this workspace.</Typography.Text>;
    return (
      <Flex
        vertical
        gap={12}
      >
        <Flex
          gap={16}
          align="center"
          wrap
        >
          {config.showTriage && (
            <Segmented<LinearView>
              value={view}
              onChange={choose}
              options={[{ value: 'mine', label: myLabel }, { value: 'triage', label: triageLabel }]}
            />
          )}
          <FilterSlot ref={setFilterSlot} />
        </Flex>
        {toView()}
      </Flex>
    );
  };

  return (
    <Flex
      vertical
      gap={12}
    >
      <PageHeader {...head}>
        <HeaderActions
          linearUrl={workspaceUrl && viewStatus.team ? toLinearViewUrl(workspaceUrl, viewStatus.team, shownView) : undefined}
          syncedAt={viewStatus.syncedAt}
          syncing={refreshing || viewStatus.syncing}
          onSync={() => void refresh()}
        />
      </PageHeader>
      {toBody()}
    </Flex>
  );
};

export default defineWebPlugin({ Tab, NewTask });
