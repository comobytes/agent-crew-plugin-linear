import { definePlugin } from '@comobytes/agent-crew-sdk';
import { toTextFromInternalIssue } from './linear.mappers.js';
import { linearRepository, type LinearRepository } from './linear.repository.js';
import { createLinearService } from './linear.service.js';
import { createPrSync, PR_SYNC_INTERVAL_MS } from './prSync.js';

/** The plugin over a repository, so tests can stub Linear. */
export const createLinearPlugin = (repo: LinearRepository) => {
  let getSettings: () => Record<string, string | number | boolean | undefined> = () => ({});
  return definePlugin({
    setup(ctx) {
      getSettings = () => ctx.settings.get();
      const linear = createLinearService(repo, () => ctx.settings.get());

      ctx.router
        .get('/status', () => linear.status())
        .get('/teams', async () => {
          const defaultTeam = String(ctx.settings.get().defaultTeam ?? '').trim();
          const [teams, workspaceUrl] = await Promise.all([linear.teams(), linear.workspaceUrl()]);
          return { teams, ...(defaultTeam ? { defaultTeam } : {}), ...(workspaceUrl ? { workspaceUrl } : {}) };
        })
        .get('/states', async (req) => ({ states: await linear.states(req.query.get('team')) }))
      // Without `team` this stays the flat list of my open issues the New Task picker uses.
        .get('/issues', async (req) => {
          const team = req.query.get('team');
          return { issues: team !== null ? await linear.board(team, req.query.get('states')) : await linear.mine() };
        })
        .get('/prs', async (req) => ({ prs: await linear.prs(req.query.get('team'), req.query.get('states')) }))
        .get('/triage', async (req) => linear.triage(req.query.get('team')))
        .get('/config', () => ({
          defaultTriageSkill: String(ctx.settings.get().defaultTriageSkill ?? '').trim() || 'triage-investigation',
          showTriage: ctx.settings.get().showTriage !== false && String(ctx.settings.get().showTriage) !== 'false',
        }))
        .get('/issue', async (req) => ({ issue: await linear.issue(req.query.get('key')) }))
        .post('/issue', async (req) => {
          const issue = await linear.create({
            teamKey: req.body.teamKey,
            title: req.body.title,
            description: req.body.description,
            priority: req.body.priority,
          });
          ctx.emit('created', { key: issue.key });
          return { issue };
        });

      ctx.agentTools.add(
        {
          name: 'get_issue',
          description: 'Read one Linear ticket (title, status, description, link). Use it when the task mentions a ticket key like ENG-123.',
          input: { key: { type: 'string', description: 'Ticket key such as ENG-123, or its URL' } },
          handler: async (args) => toTextFromInternalIssue(await linear.issue(args.key)),
        },
        {
          name: 'create_issue',
          description: 'Create a Linear ticket, e.g. for follow-up work you found but should not do now. Returns its key and link.',
          input: {
            title: { type: 'string', description: 'Short ticket title' },
            description: { type: 'string', description: 'What and why, in markdown', optional: true },
            teamKey: { type: 'string', description: 'Team key such as ENG; omit to use the default team', optional: true },
            priority: { type: 'number', description: '0 none, 1 urgent, 2 high, 3 medium, 4 low', optional: true },
          },
          handler: async (args) => {
            const i = await linear.create({
              title: String(args.title ?? ''),
              description: args.description === undefined ? undefined : String(args.description),
              teamKey: args.teamKey === undefined ? undefined : String(args.teamKey),
              priority: args.priority as number | undefined,
            });
            return `Created ${i.key}: ${i.title}\n${i.url ?? ''}`;
          },
        },
      );

      const syncPrs = createPrSync({
        pluginId: ctx.id,
        runs: ctx.runs,
        isConfigured: () => !!String(ctx.settings.get().apiKey ?? '').trim(),
        attach: async (a) => {
          await linear.attachPr(a);
          ctx.log.info(`Attached ${a.url} to ${a.key}`);
        },
        warn: (m) => ctx.log.warn(m),
      });
      const unsubscribe = ctx.runs.onStatus(() => syncPrs());
      const timer = setInterval(() => void syncPrs(), PR_SYNC_INTERVAL_MS);
      timer.unref();
      void syncPrs();
      return () => { clearInterval(timer); unsubscribe(); };
    },

    /** The one method is the MCP server with the API key: connect with it and list the tools. */
    async checkAuth() {
      const key = String(getSettings().apiKey ?? '').trim();
      if (!key) return { state: 'off', title: 'No API key set', detail: 'Set your Linear API key in Settings → Plugins → Linear.', reason: 'not-set' };
      try { await repo.withSession(key, async () => undefined); } catch (e) {
        const message = (e as Error).message;
        return { state: 'error', title: /rejected/i.test(message) ? 'Linear rejected the API key' : 'Linear could not be reached', detail: message, reason: /rejected/i.test(message) ? 'rejected' : 'error' };
      }
      return { state: 'ok', title: 'Connected to mcp.linear.app', host: 'mcp.linear.app', reason: 'ok' };
    },

    async validateSettings(values) {
      const key = String(values.apiKey ?? '').trim();
      if (!key) return;
      try { await repo.withSession(key, async () => undefined); } catch (e) { throw new Error(`Linear: ${(e as Error).message}`); }
    },
  });
};

export default createLinearPlugin(linearRepository);
