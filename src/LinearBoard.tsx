import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty, Flex, Segmented, Select, Skeleton } from 'antd';
import type { NewTaskDraft, WebPluginContext } from '@comobytes/agent-crew-sdk/web';
import {
  filterByStates, groupIssuesByState, hasSortValues, pickTeam, readSort, readTeam, saveSort, saveTeam, setPendingDraft, sortIssues, SORTS, toDraftFromInternalIssue, toPrText,
} from './board';
import { boardCache } from './boardCache';
import { Chip, type ChipTone } from './Chip';
import { FilterPills } from './FilterPills';
import { createBoardLoader, type BoardState } from './boardLoader';
import type { LinearIssue, LinearPr, LinearTeam } from './linear.types';
import { toWaitingText } from './triage';

/** Hosts that can open New Task from a tab offer `ctx.newTask`; older ones do not. */
type CtxWithNewTask = WebPluginContext & { newTask?: (draft: NewTaskDraft) => void };

const PR_TONES: Record<string, ChipTone> = { open: 'accent', draft: 'neutral', merged: 'violet', closed: 'red' };

/** Terminal look of the board; scoped under .lb so it cannot leak into the host. Colors and radii are the host's, so it follows its light and dark mode. */
const CSS = `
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

const COLUMN_TAG: Record<string, string> = { triage: 'TRIAGE', backlog: 'BACKLOG', unstarted: 'UNSTARTED', started: 'STARTED', completed: 'COMPLETED', canceled: 'CANCELED' };
const MUTED_DOT = 'var(--ac-muted)';
const STATE_DOT: Record<string, string> = { triage: MUTED_DOT, backlog: MUTED_DOT, unstarted: 'var(--ac-text)', started: 'var(--ac-warn)', completed: 'var(--ac-primary)', canceled: MUTED_DOT };

const IssueCard = ({ issue, prs, prsFailed, onStart }: { issue: LinearIssue; prs: LinearPr[]; prsFailed: boolean; onStart: (i: LinearIssue) => void }) => (
  <div className="lb-card">
    <Flex gap={8} align="center" justify="space-between">
      <span className="lb-key">
        {issue.url ? <a href={issue.url} target="_blank" rel="noreferrer">{issue.key}</a> : issue.key}
        {issue.priority ? ` · ${issue.priority}` : ''}
      </span>
      {issue.url && <a className="lb-key" href={issue.url} target="_blank" rel="noreferrer" aria-label={`Open ${issue.key} in Linear`}>↗</a>}
    </Flex>
    <div className="lb-issue-title">{issue.title}</div>
    {!!issue.labels?.length && <Flex gap={4} wrap>{issue.labels.map((l) => <Chip key={l} tone="violet">{l}</Chip>)}</Flex>}
    {(prs.length > 0 || prsFailed) && (
      <Flex gap={6} wrap align="center">
        {prs.map((pr) => (
          <a key={pr.url} href={pr.url} target="_blank" rel="noreferrer">
            <Chip tone={pr.state ? PR_TONES[pr.state] : undefined}>{toPrText(pr)}</Chip>
          </a>
        ))}
        {prsFailed && <span className="lb-key">PR links unavailable</span>}
      </Flex>
    )}
    <div className="lb-sep"><Button size="small" onClick={() => onStart(issue)}>▷ start task</Button></div>
  </div>
);

const SLOW_MS = 10_000;

/** The loading panel: a skeleton, and after 10 s a way to try again. */
const LoadingBoard = ({ team, onRetry }: { team?: string; onRetry: () => void }) => {
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setSlow(false);
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [attempt]);
  return (
    <Flex vertical gap={12} role="status">
      <Skeleton active paragraph={{ rows: 6 }} />
      <div className="lb-prompt">$ fetching issues{team ? ` for ${team}` : ''}</div>
      {slow && (
        <Flex gap={10} align="center" wrap>
          <span style={{ color: 'var(--lb-warn)', fontSize: 12 }}>This is taking longer than 10 s.</span>
          <Button size="small" onClick={() => { setAttempt((n) => n + 1); onRetry(); }}>↻ retry</Button>
        </Flex>
      )}
    </Flex>
  );
};

/** My issues in one team, by workflow state, with PR links and a Start task button. */
export const LinearBoard = ({ ctx, defaultTeam, teams, reloadKey, onRetryTeams, onCount }: { ctx: WebPluginContext; defaultTeam?: string; teams: LinearTeam[]; reloadKey: number; onRetryTeams: () => void; onCount?: (n: number | null) => void }) => {
  const [board, setBoard] = useState<BoardState>({ states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null, refreshing: false });
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [sort, setSort] = useState(readSort);
  const loader = useMemo(() => createBoardLoader((path) => ctx.api(path), setBoard, boardCache), [ctx]);
  const firstReload = useRef(reloadKey);
  const opened = useRef<string | undefined>(undefined);

  useEffect(() => () => { opened.current = undefined; loader.dispose(); }, [loader]);

  // The teams may arrive after the board is on screen. A refreshed list must not reset it, unless its team is gone.
  useEffect(() => {
    if (opened.current && teams.some((t) => t.key === opened.current)) return;
    const first = pickTeam(teams, readTeam(), defaultTeam);
    if (!first) return;
    opened.current = first;
    void loader.open(first);
  }, [loader, teams]);

  useEffect(() => { if (reloadKey !== firstReload.current) void loader.refresh(); }, [loader, reloadKey]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);

  const start = (issue: LinearIssue) => {
    const draft = toDraftFromInternalIssue(issue);
    const open = (ctx as CtxWithNewTask).newTask;
    if (open) { open(draft); return; }
    setPendingDraft(draft);
    setNotice(`Open New Task and choose linear: ${issue.key} is ready to load.`);
  };

  const { team, states, selected, issues, prs, prsFailed, error, refreshing, syncedAt } = board;
  const synced = syncedAt === undefined ? '' : toWaitingText(syncedAt, Math.max(now, syncedAt));
  // Without teams there is no team to reload yet, so ask for the teams again.
  const retry = () => { if (team) void loader.refresh(); else onRetryTeams(); };
  const shown = issues ? filterByStates(issues, selected ?? []) : null;
  const count = shown?.length;
  useEffect(() => { onCount?.(count ?? null); }, [count, onCount]);
  // No columns until the issues are in, so loading and errors do not look like empty states.
  const columns = shown ? groupIssuesByState(sortIssues(shown, sort), states, selected ?? []) : [];
  const teamName = teams.find((t) => t.key === team)?.name;
  return (
    <div className="lb">
      <style>{CSS}</style>
      <Flex vertical gap={16}>
        <div>
          <div className="lb-prompt">$ <b>linear issues --assignee me{team ? ` --team ${team}` : ''}</b></div>
          <Flex gap={12} align="baseline" wrap style={{ marginTop: 6 }}>
            <h2 className="lb-title">Linear<i>.</i></h2>
            <span className="lb-prompt" style={{ fontSize: 13 }}>my issues{count !== undefined ? ` · ${count} issues · ${columns.length} states` : ''}</span>
          </Flex>
        </div>
        <Flex gap={8} align="center" wrap justify="flex-end">
          <Select
            style={{ width: 220 }}
            value={team}
            onChange={(k: string) => { saveTeam(k); opened.current = k; void loader.selectTeam(k); }}
            options={teams.map((t) => ({ value: t.key, label: `${t.key} · ${t.name}` }))}
            placeholder="Team"
            aria-label={teamName ? `Team ${teamName}` : 'Team'}
          />
          {synced && <span className="lb-prompt" aria-live="polite">synced {synced === 'just now' ? synced : `${synced} ago`}{refreshing ? ' · refreshing…' : ''}</span>}
          <Button onClick={retry}>↻ refresh</Button>
        </Flex>
        <Flex gap={8} align="center" wrap justify="flex-end" role="group" aria-label="Sort cards">
          {sort !== 'updated' && !hasSortValues(shown ?? []) && <span className="lb-prompt" style={{ color: 'var(--lb-warn)' }}>Linear’s order is unavailable for some cards; try refresh</span>}
          <span className="lb-prompt">sort</span>
          <Segmented<(typeof SORTS)[number]>
            value={sort}
            onChange={(s) => { saveSort(s); setSort(s); }}
            options={SORTS.map((s) => ({ value: s, label: s === 'updated' ? 'last updated' : s }))}
          />
        </Flex>
        {!!states.length && (
          <Flex className="lb-bar" gap={8} wrap align="center">
            <span className="lb-prompt">state</span>
            <FilterPills
              label="Show states"
              multiple
              options={states.map((s) => {
                const on = !!selected?.includes(s.id);
                return {
                  key: s.id,
                  label: <><span style={{ color: STATE_DOT[s.type] ?? MUTED_DOT }}>●</span>{s.name}</>,
                  count: on ? columns.find((c) => c.id === s.id)?.issues.length : undefined,
                  on,
                  onSelect: () => void loader.setSelected((selected ?? []).filter((id) => id !== s.id).concat(on ? [] : [s.id])),
                };
              })}
            />
          </Flex>
        )}
        {notice && <Alert type="info" showIcon closable message={notice} onClose={() => setNotice(null)} />}
        {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={retry}>Retry</Button>} />}
        {!error && issues === null && <LoadingBoard team={team ?? readTeam() ?? defaultTeam} onRetry={retry} />}
        {!error && count === 0 && !columns.length && <Empty description="No issues assigned to you in these states" />}
        {!!columns.length && (
          <Flex gap={14} align="flex-start" style={{ overflowX: 'auto', paddingBottom: 8 }}>
            {columns.map((c) => (
              <div key={c.id} className="lb-col">
                <Flex vertical gap={10}>
                  <div className="lb-col-h">
                    <span><span style={{ color: STATE_DOT[c.type] ?? MUTED_DOT }}>●</span> {c.title} <span className="lb-key">{c.issues.length}</span></span>
                    <small>{COLUMN_TAG[c.type] ?? ''}</small>
                  </div>
                  {c.issues.map((i) => <IssueCard key={i.key} issue={i} prs={prs[i.key] ?? []} prsFailed={prsFailed} onStart={start} />)}
                </Flex>
              </div>
            ))}
          </Flex>
        )}
      </Flex>
    </div>
  );
};
