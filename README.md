# Linear plugin

Connects Agent Crew to [Linear](https://linear.app) through Linear's MCP server (`mcp.linear.app`), authenticated with a personal API key. The plugin declares this as its sign-in method (MCP server `https://mcp.linear.app/mcp` with the `apiKey` setting), so the Integrations page shows it and **test** connects with the key.

## Features

- **Start a task from a ticket.** Pick one of your assigned issues, or paste a key (`ENG-123`) or URL. The ticket becomes the task's problem statement and stays linked.
- **Linear tab: board of my issues.** Pick a team (remembered; defaults to `defaultTeam`) and workflow states (loaded from Linear; default: all except completed, canceled and duplicate). Only issues assigned to the API key's user are shown, in columns by state type with key, title, priority, labels and a link. **Start task** on a card opens New Task prefilled and linked. Cards show a link to their GitHub PR / GitLab MR (with its state when Linear provides it). New tickets are created from a collapsed section below the board.
  - Start task calls `ctx.newTask(draft)` when the host offers it. On older hosts it keeps the draft and fills it in the next time the New Task dialog is opened on the Linear source.
- **Agent tools.** Agents can call:
  - `get_issue`: read a ticket's title, status, description and link.
  - `create_issue`: file a follow-up ticket (title, description, team, priority) and get its key and link back.

## Settings

| Setting | Description |
|---------|-------------|
| `apiKey` | Personal API key. Linear → Settings → Account → Security & access → Personal API keys. Validated when saved. |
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

Server routes: `GET /status`, `/teams` (+ `defaultTeam`), `/states?team=`, `/issues` (my open issues; with `?team=&states=id,id` the board's issues), `/prs?team=&states=` (PR links of those issues, one batched GraphQL query), `/issue?key=`, and `POST /issue`. Omitted `states` means the defaults; an empty value means none.

PR links use Linear's GraphQL API (`api.linear.app/graphql`) because the MCP tools only expose attachments per issue. Both calls run on the server; the key never reaches the browser.

## Development

`npm test` (node test runner via tsx) and `npm run typecheck`. Lint and bundling run from the host repo: `npm run plugin:build -- <path to this folder>`.
