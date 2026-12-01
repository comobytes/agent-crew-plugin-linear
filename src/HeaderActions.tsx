import { useEffect, useState } from 'react';
import { Button } from 'antd';
import styled from 'styled-components';
import { toWaitingText } from './triage';

const Synced = styled.span`
  color: var(--ac-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
`;

const toSyncText = (syncedAt: number | undefined, now: number, syncing: boolean): string => {
  const age = syncedAt === undefined ? '' : toWaitingText(syncedAt, Math.max(now, syncedAt));
  const synced = age && `synced ${age === 'just now' ? age : `${age} ago`}`;
  return [synced, syncing ? 'syncing…' : ''].filter(Boolean).join(' · ');
};

type HeaderActionsProps = { linearUrl?: string; syncedAt?: number; syncing: boolean; onSync: () => void };

/** The page header's right side: how old the shown list is, Resync, and the link to Linear. */
export const HeaderActions = ({ linearUrl, syncedAt, syncing, onSync }: HeaderActionsProps) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const text = toSyncText(syncedAt, now, syncing);
  return (
    <>
      {text && <Synced aria-live="polite">{text}</Synced>}
      <Button
        size="large"
        disabled={syncing}
        onClick={onSync}
      >
        resync
      </Button>
      {linearUrl && (
        <Button
          size="large"
          href={linearUrl}
          target="_blank"
          rel="noreferrer"
        >
          open in Linear ↗
        </Button>
      )}
    </>
  );
};
