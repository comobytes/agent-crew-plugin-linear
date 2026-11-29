import { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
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

const COLUMN_TAG: Record<string, string> = { triage: 'TRIAGE', backlog: 'BACKLOG', unstarted: 'UNSTARTED', started: 'STARTED', completed: 'COMPLETED', canceled: 'CANCELED' };
const MUTED_DOT = 'var(--ac-muted)';
const STATE_DOT: Record<string, string> = { triage: MUTED_DOT, backlog: MUTED_DOT, unstarted: 'var(--ac-text)', started: 'var(--ac-warn)', completed: 'var(--ac-primary)', canceled: MUTED_DOT };

/** Terminal look of the board. Colors and radii are the host's, so it follows its light and dark mode. */
const Board = styled.div`
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--ac-text);
  & * { font-family: inherit; }
`;

const Prompt = styled.span<{ $warn?: boolean }>`
  color: ${({ $warn }) => ($warn ? 'var(--ac-warn)' : 'var(--ac-muted)')};
  font-size: 12px;
  & b { color: var(--ac-text); font-weight: 400; }
`;

const Subtitle = styled(Prompt)`
  font-size: 13px;
`;

const TitleRow = styled(Flex)`
  margin-top: 6px;
`;

const Title = styled.h2`
  font-size: 30px;
  font-weight: 700;
  margin: 0;
  line-height: 1.1;
  & i { color: var(--ac-primary); font-style: normal; }
`;

const TeamSelect = styled(Select<string>)`
  && { width: 220px; }
`;

const StateBar = styled(Flex)`
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
  padding: 10px 14px;
  background: var(--ac-panel);
`;

const Dot = styled.span<{ $type: string }>`
  color: ${({ $type }) => STATE_DOT[$type] ?? MUTED_DOT};
`;

const Columns = styled(Flex)`
  overflow-x: auto;
  padding-bottom: 8px;
`;

const Column = styled.div`
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
  padding: 14px;
  background: var(--ac-inset);
  min-width: 272px;
  flex: 0 0 272px;
`;

const ColumnHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  font-weight: 700;
  & small { color: var(--ac-muted); font-size: 10px; letter-spacing: .08em; font-weight: 400; }
`;

const Card = styled.div`
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
  padding: 12px;
  background: var(--ac-panel);
  display: flex;
  flex-direction: column;
  gap: 8px;
  &:hover { border-color: var(--ac-lineStrong); }
`;

const Key = styled.span`
  color: var(--ac-muted);
  font-size: 11px;
  & a { color: var(--ac-muted); }
  & a:hover { color: var(--ac-primary); }
`;

const IssueTitle = styled.div`
  font-size: 13px;
  font-weight: 700;
  line-height: 1.35;
`;

const CardActions = styled.div`
  border-top: 1px dashed var(--ac-line);
  padding-top: 8px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
`;

type IssueCardProps = { issue: LinearIssue; prs: LinearPr[]; prsFailed: boolean; onStart: (i: LinearIssue) => void };

const IssueCard = ({ issue, prs, prsFailed, onStart }: IssueCardProps) => (
  <Card>
    <Flex
      gap={8}
      align="center"
      justify="space-between"
    >
      <Key>
        {issue.url ? (
          <a
            href={issue.url}
            target="_blank"
            rel="noreferrer"
          >
            {issue.key}
          </a>
) : issue.key}
        {issue.priority ? ` · ${issue.priority}` : ''}
      </Key>
      {issue.url && (
        <Key
          as="a"
          href={issue.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${issue.key} in Linear`}
        >
          ↗
        </Key>
      )}
    </Flex>
    <IssueTitle>{issue.title}</IssueTitle>
    {!!issue.labels?.length && (
      <Flex
        gap={4}
        wrap
      >
        {issue.labels.map((l) => (
          <Chip
            key={l}
            tone="violet"
          >
            {l}
          </Chip>
        ))}
      </Flex>
    )}
    {(prs.length > 0 || prsFailed) && (
      <Flex
        gap={6}
        wrap
        align="center"
      >
        {prs.map((pr) => (
          <a
            key={pr.url}
            href={pr.url}
            target="_blank"
            rel="noreferrer"
          >
            <Chip tone={pr.state ? PR_TONES[pr.state] : undefined}>{toPrText(pr)}</Chip>
          </a>
        ))}
        {prsFailed && <Key>PR links unavailable</Key>}
      </Flex>
    )}
    <CardActions>
      <Button
        size="small"
        onClick={() => onStart(issue)}
      >
        ▷ start task
      </Button>
    </CardActions>
  </Card>
);

const SLOW_MS = 10_000;

type LoadingBoardProps = { team?: string; onRetry: () => void };

/** The loading panel: a skeleton, and after 10 s a way to try again. */
const LoadingBoard = ({ team, onRetry }: LoadingBoardProps) => {
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setSlow(false);
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [attempt]);
  const retry = () => {
    setAttempt((n) => n + 1);
    onRetry();
  };
  return (
    <Flex
      vertical
      gap={12}
      role="status"
    >
      <Skeleton
        active
        paragraph={{ rows: 6 }}
      />
      <Prompt as="div">$ fetching issues{team ? ` for ${team}` : ''}</Prompt>
      {slow && (
        <Flex
          gap={10}
          align="center"
          wrap
        >
          <Prompt $warn>This is taking longer than 10 s.</Prompt>
          <Button
            size="small"
            onClick={retry}
          >
            ↻ retry
          </Button>
        </Flex>
      )}
    </Flex>
  );
};

type LinearBoardProps = {
  ctx: WebPluginContext;
  defaultTeam?: string;
  teams: LinearTeam[];
  reloadKey: number;
  onRetryTeams: () => void;
  onCount?: (n: number | null) => void;
};

/** My issues in one team, by workflow state, with PR links and a Start task button. */
export const LinearBoard = ({ ctx, defaultTeam, teams, reloadKey, onRetryTeams, onCount }: LinearBoardProps) => {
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
  const selectTeam = (k: string) => {
    saveTeam(k);
    opened.current = k;
    void loader.selectTeam(k);
  };
  const changeSort = (s: (typeof SORTS)[number]) => {
    saveSort(s);
    setSort(s);
  };
  return (
    <Board>
      <Flex
        vertical
        gap={16}
      >
        <div>
          <Prompt as="div">$ <b>linear issues --assignee me{team ? ` --team ${team}` : ''}</b></Prompt>
          <TitleRow
            gap={12}
            align="baseline"
            wrap
          >
            <Title>Linear<i>.</i></Title>
            <Subtitle>my issues{count !== undefined ? ` · ${count} issues · ${columns.length} states` : ''}</Subtitle>
          </TitleRow>
        </div>
        <Flex
          gap={8}
          align="center"
          wrap
          justify="flex-end"
        >
          <TeamSelect
            value={team}
            onChange={selectTeam}
            options={teams.map((t) => ({ value: t.key, label: `${t.key} · ${t.name}` }))}
            placeholder="Team"
            aria-label={teamName ? `Team ${teamName}` : 'Team'}
          />
          {synced && <Prompt aria-live="polite">synced {synced === 'just now' ? synced : `${synced} ago`}{refreshing ? ' · refreshing…' : ''}</Prompt>}
          <Button onClick={retry}>↻ refresh</Button>
        </Flex>
        <Flex
          gap={8}
          align="center"
          wrap
          justify="flex-end"
          role="group"
          aria-label="Sort cards"
        >
          {sort !== 'updated' && !hasSortValues(shown ?? []) && <Prompt $warn>Linear’s order is unavailable for some cards; try refresh</Prompt>}
          <Prompt>sort</Prompt>
          <Segmented<(typeof SORTS)[number]>
            value={sort}
            onChange={changeSort}
            options={SORTS.map((s) => ({ value: s, label: s === 'updated' ? 'last updated' : s }))}
          />
        </Flex>
        {!!states.length && (
          <StateBar
            gap={8}
            wrap
            align="center"
          >
            <Prompt>state</Prompt>
            <FilterPills
              label="Show states"
              multiple
              options={states.map((s) => {
                const on = !!selected?.includes(s.id);
                return {
                  key: s.id,
                  label: <><Dot $type={s.type}>●</Dot>{s.name}</>,
                  count: on ? columns.find((c) => c.id === s.id)?.issues.length : undefined,
                  on,
                  onSelect: () => void loader.setSelected((selected ?? []).filter((id) => id !== s.id).concat(on ? [] : [s.id])),
                };
              })}
            />
          </StateBar>
        )}
        {notice && (
          <Alert
            type="info"
            showIcon
            closable
            message={notice}
            onClose={() => setNotice(null)}
          />
        )}
        {error && (
          <Alert
            type="error"
            showIcon
            message={error}
            action={(
              <Button
                size="small"
                onClick={retry}
              >
                Retry
              </Button>
            )}
          />
        )}
        {!error && issues === null && (
          <LoadingBoard
            team={team ?? readTeam() ?? defaultTeam}
            onRetry={retry}
          />
        )}
        {!error && count === 0 && !columns.length && <Empty description="No issues assigned to you in these states" />}
        {!!columns.length && (
          <Columns
            gap={14}
            align="flex-start"
          >
            {columns.map((c) => (
              <Column key={c.id}>
                <Flex
                  vertical
                  gap={10}
                >
                  <ColumnHeader>
                    <span><Dot $type={c.type}>●</Dot> {c.title} <Key>{c.issues.length}</Key></span>
                    <small>{COLUMN_TAG[c.type] ?? ''}</small>
                  </ColumnHeader>
                  {c.issues.map((i) => (
                    <IssueCard
                      key={i.key}
                      issue={i}
                      prs={prs[i.key] ?? []}
                      prsFailed={prsFailed}
                      onStart={start}
                    />
                  ))}
                </Flex>
              </Column>
            ))}
          </Columns>
        )}
      </Flex>
    </Board>
  );
};
