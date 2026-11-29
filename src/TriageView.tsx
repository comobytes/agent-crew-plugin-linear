import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Dropdown, Empty, Flex, Select, Skeleton, Space, Typography } from 'antd';
import type { WebPluginContext } from '@comobytes/agent-crew-sdk/web';
import styled from 'styled-components';
import { FilterPills } from '@comobytes/agent-crew-ui/FilterPills';
import { IconButton } from '@comobytes/agent-crew-ui/IconButton';
import { pickTeam, readTeam, saveTeam, toDraftFromInternalIssue } from './board';
import type { LinearTeam, TriageIssue, TriageList, TriageSource } from './linear.types';
import {
  countPastSla, SOURCE_LABELS, toSkillDraft, toSlaLevel, toSourceCounts, toVisibleTriage, toWaitingSince, toWaitingText, type TriageSort,
} from './triage';
import { TriageOff } from './TriageOff';

const SLA_COLOR = { none: undefined, ok: undefined, near: 'var(--ac-warn)', breached: 'var(--ac-bad)' } as const;

const RowBox = styled(Flex)<{ $selected: boolean }>`
  padding: 8px;
  cursor: pointer;
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
  background: ${({ $selected }) => ($selected ? 'rgba(128,128,128,.12)' : 'transparent')};
`;

const RowText = styled(Flex)`
  flex: 1;
  min-width: 0;
`;

const SmallText = styled(Typography.Text)`
  && { font-size: 12px; }
`;

const Waiting = styled.span<{ $level: keyof typeof SLA_COLOR }>`
  color: ${({ $level }) => SLA_COLOR[$level] ?? 'inherit'};
  font-size: 12px;
`;

const SmallLink = styled.a`
  font-size: 12px;
`;

const DetailBox = styled(Flex)`
  flex: 0 0 340px;
  min-width: 0;
`;

const DetailTitle = styled(Typography.Title)`
  && { margin: 0; }
`;

const Description = styled(Typography.Paragraph)`
  && { white-space: pre-wrap; margin: 0; }
`;

const TeamSelect = styled(Select<string>)`
  && { width: 220px; }
`;

const List = styled(Flex)`
  flex: 1;
  min-width: 280px;
`;

type RowProps = { issue: TriageIssue; now: number; selected: boolean; ctx: WebPluginContext; onSelect: () => void; onRun: () => void };

const Row = ({ issue, now, selected, ctx, onSelect, onRun }: RowProps) => {
  const level = toSlaLevel(issue, now);
  const waiting = toWaitingText(toWaitingSince(issue), now);
  return (
    <RowBox
      gap={12}
      align="flex-start"
      onClick={onSelect}
      $selected={selected}
    >
      <RowText
        vertical
        gap={2}
      >
        <Flex
          gap={8}
          wrap
          align="center"
        >
          <Typography.Text type="secondary">{issue.priority}</Typography.Text><b>{issue.key}</b><span>{issue.title}</span>
        </Flex>
        <SmallText type="secondary">via {SOURCE_LABELS[issue.source]}{issue.sourceDetail ? ` · ${issue.sourceDetail}` : ''}{issue.reporter ? ` · ${issue.reporter}` : ''}</SmallText>
      </RowText>
      <Flex
        vertical
        gap={4}
        align="flex-end"
        onClick={(e) => e.stopPropagation()}
      >
        <Waiting $level={level}>{level === 'breached' ? '⚑ ' : ''}{waiting}</Waiting>
        <Space.Compact>
          <Button
            size="small"
            onClick={onRun}
          >
            ⚡ triage
          </Button>
          <Dropdown
            trigger={['click']}
            menu={{ items: [{ key: 'task', label: 'start a task instead' }], onClick: () => ctx.newTask?.(toDraftFromInternalIssue(issue)) }}
          >
            <IconButton
              size={24}
              label={`More actions for ${issue.key}`}
              icon={<span aria-hidden="true">▾</span>}
            />
          </Dropdown>
        </Space.Compact>
        {issue.url && (
          <SmallLink
            href={issue.url}
            target="_blank"
            rel="noreferrer"
          >
            accept in Linear ↗
          </SmallLink>
        )}
      </Flex>
    </RowBox>
  );
};

type DetailProps = { issue: TriageIssue; ctx: WebPluginContext };

const Detail = ({ issue, ctx }: DetailProps) => (
  <DetailBox
    vertical
    gap={8}
  >
    <DetailTitle level={5}>{issue.key} · {issue.title}</DetailTitle>
    <Typography.Text type="secondary">via {SOURCE_LABELS[issue.source]}{issue.reporter ? ` · ${issue.reporter}` : ''} · waiting {toWaitingText(toWaitingSince(issue), Date.now())}</Typography.Text>
    {issue.description && <Description>{issue.description}</Description>}
    <Flex
      gap={8}
      wrap
    >
      <Button
        size="small"
        type="primary"
        disabled={!ctx.newTask}
        onClick={() => ctx.newTask?.(toDraftFromInternalIssue(issue))}
      >
        Start task
      </Button>
      {issue.url && (
        <Button
          size="small"
          href={issue.url}
          target="_blank"
        >
          accept in Linear ↗
        </Button>
      )}
    </Flex>
    <SmallText type="secondary">The plugin is read-only: accept, decline, assign and merge happen in Linear.</SmallText>
  </DetailBox>
);

type TriageViewProps = {
  ctx: WebPluginContext;
  teams: LinearTeam[];
  defaultTeam?: string;
  skill: string;
  reloadKey: number;
  onCount: (n: number | null) => void;
  onHide: () => Promise<void>;
};

/** The team's Triage inbox: filters, a row action that opens New Task with a triage skill, and the issue's detail. */
export const TriageView = ({ ctx, teams, defaultTeam, skill, reloadKey, onCount, onHide }: TriageViewProps) => {
  const [team, setTeam] = useState<string | undefined>(() => pickTeam(teams, readTeam(), defaultTeam));
  const [data, setData] = useState<TriageList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<TriageSource | null>(null);
  const [sort, setSort] = useState<TriageSort>('oldest');
  const [selected, setSelected] = useState<string | null>(null);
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

  const run = (issue: TriageIssue) => {
    if (ctx.newTask) ctx.newTask(toSkillDraft(issue, skill));
    else setNotice('This version of Agent Crew cannot open New Task from a plugin tab. Update the app.');
  };

  const issues = data?.issues ?? [];
  const visible = useMemo(() => toVisibleTriage([...issues], source, sort), [issues, source, sort]);
  const current = issues.find((i) => i.key === selected);
  const past = countPastSla(issues, now);

  const selectTeam = (k: string) => {
    saveTeam(k);
    setTeam(k);
    setSource(null);
    setSelected(null);
  };

  return (
    <Flex
      vertical
      gap={12}
    >
      <Flex
        gap={8}
        align="center"
        wrap
      >
        <Typography.Text
          type="secondary"
          code
        >
          $ linear issues --team {team ?? ''} --state triage
        </Typography.Text>
        <TeamSelect
          value={team}
          onChange={selectTeam}
          options={teams.map((t) => ({ value: t.key, label: `${t.key} · ${t.name}` }))}
        />
        <Button
          size="small"
          onClick={() => void load()}
        >
          Refresh
        </Button>
      </Flex>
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
              onClick={() => void load()}
            >
              Retry
            </Button>
          )}
        />
      )}
      {!error && !data && <Skeleton active />}
      {data && !data.triageEnabled && (
        <TriageOff
          teamName={teams.find((t) => t.key === team)?.name ?? team ?? ''}
          settingsUrl={data.settingsUrl}
          onHide={onHide}
        />
      )}
      {data?.triageEnabled && (issues.length === 0 ? <Empty description="Nothing waiting in triage" /> : (
        <>
          <Alert
            type="warning"
            showIcon
            message={`${issues.length} issue${issues.length === 1 ? '' : 's'} waiting in ${team}'s triage${past ? ` · ${past} past its SLA` : ''}`}
            description="Triage holds new issues from Slack, Sentry, GitHub and email until someone accepts or declines them in Linear."
          />
          <Flex
            gap={6}
            wrap
            align="center"
          >
            <FilterPills
              label="Show sources"
              value={source ?? 'all'}
              onChange={(v) => setSource(v === 'all' ? null : v)}
              options={[
                { value: 'all' as const, label: 'all', count: issues.length },
                ...toSourceCounts(issues).map((c) => ({ value: c.source, label: SOURCE_LABELS[c.source], count: c.count })),
              ]}
            />
            <Select
              size="small"
              value={sort}
              onChange={setSort}
              options={[{ value: 'oldest', label: 'oldest first' }, { value: 'newest', label: 'newest first' }, { value: 'priority', label: 'priority' }]}
            />
            <SmallText type="secondary">🔒 everyone's · not only mine</SmallText>
          </Flex>
          <Flex
            gap={12}
            align="flex-start"
            wrap
          >
            <List
              vertical
              gap={8}
            >
              {visible.map((i) => (
                <Row
                  key={i.key}
                  issue={i}
                  now={now}
                  selected={i.key === selected}
                  ctx={ctx}
                  onSelect={() => setSelected(i.key)}
                  onRun={() => run(i)}
                />
              ))}
            </List>
            {current && (
              <Detail
                issue={current}
                ctx={ctx}
              />
            )}
          </Flex>
        </>
      ))}
    </Flex>
  );
};
