import type { PluginRunSummary, PluginRuns } from '@comobytes/agent-crew-sdk';
import { toKeyFromInternalInput } from './linear.mappers.js';

/** Opening a PR does not change a run's status, so `onStatus` alone would miss it. */
export const PR_SYNC_INTERVAL_MS = 30_000;
const MAX_RETRY_DELAY_MS = 60 * 60_000;

export type PrAttachment = { key: string; url: string; title: string };

/** The PR of a run for each ticket this plugin linked to it. */
export const toPrAttachmentsFromRun = (run: PluginRunSummary, pluginId: string): PrAttachment[] => {
  const url = run.prUrl;
  if (!url) return [];
  return run.links.flatMap((l) => {
    const key = l.plugin === pluginId ? toKeyFromInternalInput(l.label) : undefined;
    return key ? [{ key, url, title: run.title }] : [];
  });
};

type PrSyncDeps = {
  pluginId: string;
  runs: Pick<PluginRuns, 'list'>;
  isConfigured: () => boolean;
  attach: (a: PrAttachment) => Promise<void>;
  warn: (message: string) => void;
  now?: () => number;
};

/**
 * Attaches each run's PR to its Linear ticket, once per server start (Linear keeps one attachment per URL on an issue,
 * so attaching again after a restart adds no copy). A failure is retried later, waiting longer each time.
 */
export const createPrSync = ({ pluginId, runs, isConfigured, attach, warn, now = Date.now }: PrSyncDeps) => {
  const done = new Set<string>();
  const failed = new Map<string, { tries: number; retryAt: number }>();
  let running: Promise<void> | null = null;

  const pass = async () => {
    if (!isConfigured()) return;
    for (const a of runs.list().flatMap((r) => toPrAttachmentsFromRun(r, pluginId))) {
      const id = `${a.key} ${a.url}`;
      if (done.has(id) || now() < (failed.get(id)?.retryAt ?? 0)) continue;
      try {
        await attach(a);
        done.add(id);
        failed.delete(id);
      } catch (e) {
        const tries = (failed.get(id)?.tries ?? 0) + 1;
        failed.set(id, { tries, retryAt: now() + Math.min(PR_SYNC_INTERVAL_MS * 2 ** tries, MAX_RETRY_DELAY_MS) });
        warn(`Could not attach ${a.url} to ${a.key}: ${(e as Error).message}`);
      }
    }
  };

  /** One pass at a time: a call during a pass gets that pass. */
  return (): Promise<void> => {
    running ??= pass().catch((e: Error) => warn(`PR sync failed: ${e.message}`)).finally(() => { running = null; });
    return running;
  };
};
