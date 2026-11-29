# Linear plugin

Connects Agent Crew to [Linear](https://linear.app) through Linear's MCP server (`mcp.linear.app`), authenticated with a personal API key. The plugin declares this as its sign-in method (MCP server `https://mcp.linear.app/mcp` with the `apiKey` setting), so the Integrations page shows it and **test** connects with the key.

## Features

- **Start a task from a ticket.** Pick one of your assigned issues, or paste a key (`ENG-123`) or URL. The ticket becomes the task's problem statement and stays linked.
- **Linear tab: board of my issues.** Pick a team (remembered; defaults to `defaultTeam`) and workflow states (loaded from Linear; default: all except completed, canceled and duplicate). Only issues assigned to the API key's user are shown, in columns ordered as in Linear (by state type, then the team's own state order; the state chips follow the same order) and a **sort** control for the cards in a column (remembered): **priority** (default; Urgent to Low, then none, in Linear's order within a level), **manual** (Linear's drag order) or **last updated**. Each card has the key, title, priority, labels and a link. **Start task** on a card opens New Task prefilled and linked. Cards show a link to their GitHub PR / GitLab MR (with its state when Linear provides it). New tickets are created from a collapsed section below the board.
  - The header, tabs and skeleton columns show at once. After 10 s of loading, a line offers **retry**. The last loaded list of each team is kept in the browser's `localStorage` (including issue descriptions), shows at once on later visits and refreshes in the background ("synced 2m ago"). It is cleared when the API key is missing or rejected.
  - Start task calls `ctx.newTask(draft)` when the host offers it. On older hosts it keeps the draft and fills it in the next time the New Task dialog is opened on the Linear source.
- **Linear tab: triage view.** A **my issues / triage** switch (remembered; `g m` / `g t`) sits under the title. Triage lists the selected team's Triage inbox, everyone's issues, oldest first (or newest / priority), with source chips (Sentry, Slack, GitHub, email, created in Linear), waiting time and Linear's SLA colours (amber near, red past). **⚡ triage** starts an interactive session with the default triage skill and the ticket (key, title, description, link). **Start task** opens New Task linked to the issue. Read-only: accept, decline and assign in Linear. A team without a triage state shows "Triage is off".
  - It uses `ctx.startTask`, which starts right away and returns no result: follow the session in Agent Crew. With the **Triage repository** setting it runs there, in a new git worktree (a skill from that repository must be committed in its `.claude/skills`); without it, in an empty folder. A ticket over the app's 24,000 character limit is refused with its message.
  - The ticket text starts without your review, and triage tickets can hold text from outside people (Slack, email, Sentry). On hosts without `ctx.startTask`, **⚡ triage** opens New Task with `/<skill> KEY` and the ticket instead.
  - Linear's triage suggestions (label, assignee, duplicate) are not shown: the API does not expose them to this plugin.
- **Agent tools.** Agents can call:
  - `get_issue`: read a ticket's title, status, description and link.
  - `create_issue`: file a follow-up ticket (title, description, team, priority) and get its key and link back.

## Settings

| Setting | Description |
|---------|-------------|
| `apiKey` | Personal API key. Linear → Settings → Account → Security & access → Personal API keys. Validated when saved. |
| `defaultTriageSkill` | Skill the triage view runs (default `triage-investigation`). |
| `triageRepoPath` | Optional absolute path of the repository **⚡ triage** runs in. Empty: it starts in an empty folder. |
| `showTriage` | Show the my issues / triage switch (default on). |
| `defaultTeam` | Optional team key (e.g. `ENG`) used when creating a ticket without choosing a team, and as the board's first team. |

## Layout

```
src/
├── server.ts            ← routes + agent tools
├── web.tsx              ← tab and new-task UI
├── LinearBoard.tsx      ← the board (team, states, cards, PR links)
├── board.ts             ← pure board helpers: grouping, draft, team choice
├── linear.repository.ts ← MCP session / calls to Linear
├── linear.service.ts    ← business logic
├── linear.mappers.ts    ← Linear data → internal types and text
└── linear.types.ts
```

Server routes: `GET /status`, `/teams` (+ `defaultTeam`), `/states?team=` (ordered; positions come from a GraphQL query), `/issues` (my open issues; with `?team=&states=id,id` the board's issues, with Linear's sort values from one paginated GraphQL query), `/triage?team=` (triage inbox + `triageEnabled`, one paginated GraphQL query), `/config`, `/prs?team=&states=` (PR links of those issues, one batched GraphQL query), `/issue?key=`, and `POST /issue`. Omitted `states` means the defaults; an empty value means none.

PR links use Linear's GraphQL API (`api.linear.app/graphql`) because the MCP tools only expose attachments per issue. Both calls run on the server; the key never reaches the browser.

## Development

Written in TypeScript against [`@comobytes/agent-crew-sdk`](https://www.npmjs.com/package/@comobytes/agent-crew-sdk). After `npm install`:

- `npm run build` (or `npm run watch`) bundles `src/server.ts` into `server.mjs` and `src/web.tsx` into `web.js`. Commit both: **Install from Git** uses the built files.
- `npm test` (node test runner via tsx) and `npm run typecheck`.
