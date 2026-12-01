# Linear plugin

Connects Agent Crew to [Linear](https://linear.app) through Linear's MCP server (`mcp.linear.app`), authenticated with a personal API key. The plugin declares this as its sign-in method (MCP server `https://mcp.linear.app/mcp` with the `apiKey` setting), so the Integrations page shows it and **test** connects with the key.

## Features

- **Start a task from a ticket.** Pick one of your assigned issues, or paste a key (`ENG-123`) or URL. The ticket becomes the task's problem statement and stays linked.
- **Linear tab: board of my issues.** Pick a team (remembered; defaults to `defaultTeam`) and workflow states (loaded from Linear; default: all except completed, canceled and duplicate). Issues of every state are loaded at once, so choosing states filters instantly without calling Linear. Only issues assigned to the API key's user are shown, in columns ordered as in Linear (by state type, then the team's own state order; the state chips follow the same order; every selected state has a column, even an empty one) and a **sort** control for the cards in a column (remembered): **priority** (default; Urgent to Low, then none, in Linear's order within a level), **manual** (Linear's drag order) or **last updated**. Each card has the key, title, priority, labels and a link. **Start task** on a card opens New Task prefilled and linked. Cards show a link to their GitHub PR / GitLab MR (with its state when Linear provides it). New tickets are created from a collapsed section below the board.
  - The page header has **open in Linear** (the selected team's active issues, or its Triage page in the triage view), the list's age ("synced 2m ago") and **sync**, which is disabled while loading. The view switch and the filters share one row.
  - The header, tabs and a loading skeleton show at once. After 10 s of loading, a line offers **retry**. The last loaded list of each team is kept in the browser's `localStorage` (including issue descriptions), shows at once on later visits and refreshes in the background. It is cleared when the API key is missing or rejected.
  - Start task calls `ctx.newTask(draft)` when the host offers it. On older hosts it keeps the draft and fills it in the next time the New Task dialog is opened on the Linear source.
- **Linear tab: triage view.** A **my issues / triage** switch (remembered; `g m` / `g t`) sits under the title. Triage lists the selected team's Triage inbox, everyone's issues, oldest first (or newest / priority), with source chips (Sentry, Slack, GitHub, email, created in Linear), waiting time and Linear's SLA colours (amber near, red past). **⚡ triage** opens New Task with `/<skill> KEY` (the default triage skill), followed by the same ticket text as **Start task**, so you can review it before it starts. **Start task** opens New Task with the ticket. Read-only: accept, decline and assign in Linear. A team without a triage state shows "Triage is off for <team name>", with **open team settings** (the team's Triage page in Linear) and **hide the triage view**. Hiding turns off the **Show the triage view** setting; turn it back on in Toolkit → Linear settings. The plugin SDK cannot save settings, so the button calls the host's own `PUT /api/plugins/linear/settings` route.
  - Linear's triage suggestions (label, assignee, duplicate) are not shown: the API does not expose them to this plugin.
- **PR on the ticket.** When a task linked to a ticket gets a pull / merge request opened by Agent Crew, the plugin attaches it to that ticket in Linear (GraphQL `attachmentLinkURL`). Opening a PR does not change a run's status, so the plugin also checks its runs every 30 s. Earlier runs with a PR are attached too, and checked again after each restart. A failure is logged and retried, waiting longer each time (up to 1 h). A PR the run does not record (for example one an agent opens itself with `gh pr create`) is not seen. The API key needs write access.
- **Agent tools.** Agents can call:
  - `get_issue`: read a ticket's title, status, description and link.
  - `create_issue`: file a follow-up ticket (title, description, team, priority) and get its key and link back.

## Settings

| Setting | Description |
|---------|-------------|
| `apiKey` | Personal API key. Linear → Settings → Account → Security & access → Personal API keys. Validated when saved. |
| `defaultTriageSkill` | Skill the triage view runs (default `triage-investigation`). |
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

Server routes: `GET /status`, `/teams` (+ `defaultTeam`, `workspaceUrl`), `/states?team=` (ordered; positions come from a GraphQL query), `/issues` (my open issues; with `?team=&states=id,id` the board's issues, with Linear's sort values from one paginated GraphQL query), `/triage?team=` (triage inbox + `triageEnabled`, one paginated GraphQL query), `/config`, `/prs?team=&states=` (PR links of those issues, one batched GraphQL query), `/issue?key=`, and `POST /issue`. Omitted `states` means the defaults; an empty value means none.

PR links use Linear's GraphQL API (`api.linear.app/graphql`) because the MCP tools only expose attachments per issue. Both calls run on the server; the key never reaches the browser.

## Development

Written against [`@comobytes/agent-crew-sdk`](https://www.npmjs.com/package/@comobytes/agent-crew-sdk). After `npm install`:

- `npm run build` (or `npm run watch`) bundles `src/server.ts` into `server.mjs` and `src/web.tsx` into `web.js`. Commit both: **Install from Git** uses the built files.
- `npm test` (node test runner via tsx) and `npm run typecheck`.
- Base components come from `@comobytes/agent-crew-ui` (import by subpath). They follow the app's theme, so do not add `UIProvider`.
- `npm run lint`, after `npm ci --prefix tools/lint` once. The rules are a copy of the Agent Crew app's, in their own package because typescript-eslint needs the TypeScript 6 API. Styling goes through styled-components or AntD props, never inline `style`.
