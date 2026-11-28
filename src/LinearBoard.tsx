import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty, Flex, Select, Skeleton, Tag } from 'antd';
import type { NewTaskDraft, WebPluginContext } from '@agent-crew/plugin-sdk/web';
import {
  groupIssuesByState, hasSortValues, pickTeam, readSort, readTeam, saveSort, saveTeam, setPendingDraft, sortIssues, SORTS, toDraftFromInternalIssue, toPrText,
} from './board';
import { createBoardLoader, type BoardState } from './boardLoader';
import type { LinearIssue, LinearPr, LinearTeam } from './linear.types';

/** Hosts that can open New Task from a tab offer `ctx.newTask`; older ones do not. */
type CtxWithNewTask = WebPluginContext & { newTask?: (draft: NewTaskDraft) => void };

const PR_COLORS: Record<string, string> = { open: 'green', draft: 'default', merged: 'purple', closed: 'red' };

/** Terminal look of the board; scoped under .lb so it cannot leak into the host. */
const CSS = `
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

const COLUMN_TAG: Record<string, string> = { triage: 'TRIAGE', backlog: 'BACKLOG', unstarted: 'UNSTARTED', started: 'STARTED', completed: 'COMPLETED', canceled: 'CANCELED' };
const STATE_DOT: Record<string, string> = { triage: '#7d8c85', backlog: '#7d8c85', unstarted: '#e6efe9', started: '#f5a524', completed: '#3dff8f', canceled: '#7d8c85' };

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
    {!!issue.labels?.length && <Flex gap={4} wrap>{issue.labels.map((l) => <span key={l} className="lb-label">{l}</span>)}</Flex>}
    {(prs.length > 0 || prsFailed) && (
      <Flex gap={6} wrap align="center">
        {prs.map((pr) => (
          <a key={pr.url} href={pr.url} target="_blank" rel="noreferrer">
            <Tag color={pr.state ? PR_COLORS[pr.state] : undefined} style={{ cursor: 'pointer', margin: 0 }}>{toPrText(pr)}</Tag>
          </a>
        ))}
        {prsFailed && <span className="lb-key">PR links unavailable</span>}
      </Flex>
    )}
    <div className="lb-sep"><button type="button" className="lb-start" onClick={() => onStart(issue)}>▷ start task</button></div>
  </div>
);

/** My issues in one team, by workflow state, with PR links and a Start task button. */
export const LinearBoard = ({ ctx, defaultTeam, teams, reloadKey, onCount }: { ctx: WebPluginContext; defaultTeam?: string; teams: LinearTeam[]; reloadKey: number; onCount?: (n: number | null) => void }) => {
  const [board, setBoard] = useState<BoardState>({ states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null });
  const [notice, setNotice] = useState<string | null>(null);
  const [sort, setSort] = useState(readSort);
  const loader = useMemo(() => createBoardLoader((path) => ctx.api(path), setBoard), [ctx]);
  const firstReload = useRef(reloadKey);

  useEffect(() => {
    const first = pickTeam(teams, readTeam(), defaultTeam);
    if (first) void loader.selectTeam(first);
    return () => loader.dispose();
    // Only on mount: a refreshed teams list must not reset the board.
  }, [loader]);

  useEffect(() => { if (reloadKey !== firstReload.current) void loader.refresh(); }, [loader, reloadKey]);

  const start = (issue: LinearIssue) => {
    const draft = toDraftFromInternalIssue(issue);
    const open = (ctx as CtxWithNewTask).newTask;
    if (open) { open(draft); return; }
    setPendingDraft(draft);
    setNotice(`Open New Task and choose linear: ${issue.key} is ready to load.`);
  };

  const { team, states, selected, issues, prs, prsFailed, error } = board;
  useEffect(() => { onCount?.(issues ? issues.length : null); }, [issues, onCount]);
  const columns = groupIssuesByState(sortIssues(issues ?? [], sort), states);
  const teamName = teams.find((t) => t.key === team)?.name;
  const count = issues?.length;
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
            onChange={(k: string) => { saveTeam(k); void loader.selectTeam(k); }}
            options={teams.map((t) => ({ value: t.key, label: `${t.key} · ${t.name}` }))}
            placeholder="Team"
            aria-label={teamName ? `Team ${teamName}` : 'Team'}
          />
          <button type="button" className="lb-btn" onClick={() => void loader.refresh()}>↻ refresh</button>
        </Flex>
        <Flex gap={8} align="center" wrap justify="flex-end" role="group" aria-label="Sort cards">
          {sort !== 'updated' && !hasSortValues(issues ?? []) && <span className="lb-prompt" style={{ color: 'var(--lb-warn)' }}>Linear’s order is unavailable for some cards; try refresh</span>}
          <span className="lb-prompt">sort</span>
          {SORTS.map((s) => (
            <button key={s} type="button" aria-pressed={sort === s} className={`lb-chip${sort === s ? ' on' : ''}`} onClick={() => { saveSort(s); setSort(s); }}>
              {s === 'updated' ? 'last updated' : s}
            </button>
          ))}
        </Flex>
        {!!states.length && (
          <Flex className="lb-bar" gap={8} wrap align="center">
            <span className="lb-prompt">state</span>
            {states.map((s) => {
              const on = !!selected?.includes(s.id);
              const n = columns.find((c) => c.id === s.id)?.issues.length;
              return (
                <span
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={on}
                  className={`lb-chip${on ? ' on' : ''}`}
                  onClick={() => void loader.setSelected((selected ?? []).filter((id) => id !== s.id).concat(on ? [] : [s.id]))}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
                >
                  <span style={{ color: STATE_DOT[s.type] ?? '#7d8c85' }}>●</span>{s.name}{on && n !== undefined && <em>{n}</em>}
                </span>
              );
            })}
          </Flex>
        )}
        {notice && <Alert type="info" showIcon closable message={notice} onClose={() => setNotice(null)} />}
        {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void loader.refresh()}>Retry</Button>} />}
        {!error && issues === null && <Skeleton active />}
        {!error && issues?.length === 0 && <Empty description="No issues assigned to you in these states" />}
        {!error && !!columns.length && (
          <Flex gap={14} align="flex-start" style={{ overflowX: 'auto', paddingBottom: 8 }}>
            {columns.map((c) => (
              <div key={c.id} className="lb-col">
                <Flex vertical gap={10}>
                  <div className="lb-col-h">
                    <span><span style={{ color: STATE_DOT[c.type] ?? '#7d8c85' }}>●</span> {c.title} <span className="lb-key">{c.issues.length}</span></span>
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
