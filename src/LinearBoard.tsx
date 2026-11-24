import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, Empty, Flex, Select, Skeleton, Tag, Typography } from 'antd';
import type { NewTaskDraft, WebPluginContext } from '@agent-crew/plugin-sdk/web';
import { groupIssuesByState, pickTeam, readTeam, saveTeam, setPendingDraft, toDraftFromInternalIssue, toPrText } from './board';
import { createBoardLoader, type BoardState } from './boardLoader';
import type { LinearIssue, LinearPr, LinearTeam } from './linear.types';

/** Hosts that can open New Task from a tab offer `ctx.newTask`; older ones do not. */
type CtxWithNewTask = WebPluginContext & { newTask?: (draft: NewTaskDraft) => void };

const PR_COLORS: Record<string, string> = { open: 'green', draft: 'default', merged: 'purple', closed: 'red' };

const IssueCard = ({ issue, prs, prsFailed, onStart }: { issue: LinearIssue; prs: LinearPr[]; prsFailed: boolean; onStart: (i: LinearIssue) => void }) => (
  <Card size="small" style={{ width: '100%' }}>
    <Flex vertical gap={6}>
      <Flex gap={8} align="center" wrap>
        {issue.url ? <a href={issue.url} target="_blank" rel="noreferrer"><b>{issue.key}</b></a> : <b>{issue.key}</b>}
        <Typography.Text type="secondary">{issue.priority}</Typography.Text>
      </Flex>
      <Typography.Text>{issue.title}</Typography.Text>
      {!!issue.labels?.length && <Flex gap={4} wrap>{issue.labels.map((l) => <Tag key={l} style={{ margin: 0 }}>{l}</Tag>)}</Flex>}
      {prs.map((pr) => (
        <a key={pr.url} href={pr.url} target="_blank" rel="noreferrer">
          <Tag color={pr.state ? PR_COLORS[pr.state] : undefined} style={{ cursor: 'pointer' }}>{toPrText(pr)}</Tag>
        </a>
      ))}
      {prsFailed && <Typography.Text type="secondary" style={{ fontSize: 12 }}>PR links unavailable</Typography.Text>}
      <Button size="small" type="primary" onClick={() => onStart(issue)}>Start task</Button>
    </Flex>
  </Card>
);

/** My issues in one team, by workflow state, with PR links and a Start task button. */
export const LinearBoard = ({ ctx, defaultTeam, teams, reloadKey, onCount }: { ctx: WebPluginContext; defaultTeam?: string; teams: LinearTeam[]; reloadKey: number; onCount?: (n: number | null) => void }) => {
  const [board, setBoard] = useState<BoardState>({ states: [], selected: null, issues: null, prs: {}, prsFailed: false, error: null });
  const [notice, setNotice] = useState<string | null>(null);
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
  const columns = groupIssuesByState(issues ?? [], states);
  return (
    <Flex vertical gap={12}>
      <Flex gap={8} align="center" wrap>
        <Select
          style={{ width: 220 }}
          value={team}
          onChange={(k: string) => { saveTeam(k); void loader.selectTeam(k); }}
          options={teams.map((t) => ({ value: t.key, label: `${t.key} · ${t.name}` }))}
          placeholder="Team"
        />
        <Button size="small" onClick={() => void loader.refresh()}>Refresh</Button>
      </Flex>
      {!!states.length && (
        <Flex gap={6} wrap>
          {states.map((s) => (
            <Tag.CheckableTag
              key={s.id}
              checked={!!selected?.includes(s.id)}
              onChange={(on) => void loader.setSelected((selected ?? []).filter((id) => id !== s.id).concat(on ? [s.id] : []))}
            >
              {s.name}
            </Tag.CheckableTag>
          ))}
        </Flex>
      )}
      {notice && <Alert type="info" showIcon closable message={notice} onClose={() => setNotice(null)} />}
      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void loader.refresh()}>Retry</Button>} />}
      {!error && issues === null && <Skeleton active />}
      {!error && issues?.length === 0 && <Empty description="No issues assigned to you in these states" />}
      {!error && !!columns.length && (
        <Flex gap={12} align="flex-start" style={{ overflowX: 'auto', paddingBottom: 8 }}>
          {columns.map((c) => (
            <Flex key={c.id} vertical gap={8} style={{ minWidth: 260, flex: '0 0 260px' }}>
              <Typography.Text strong>{c.title} · {c.issues.length}</Typography.Text>
              {c.issues.map((i) => <IssueCard key={i.key} issue={i} prs={prs[i.key] ?? []} prsFailed={prsFailed} onStart={start} />)}
            </Flex>
          ))}
        </Flex>
      )}
    </Flex>
  );
};
