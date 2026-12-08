# Nakoda

**You're the captain, the agents are your crew.** A personal agent orchestrator for doc-driven engineering.

*Nakoda* comes from the Indonesian *nakhoda* (Persian *nākhudā*, "master of the ship"): the one who sets the course, reads the charts, commands the crew and has the final say. Here you set the course (PRD, Figma, iteration), the agents work from your docs, each in its own workspace, and every important step waits for you.

Nakoda runs on your own machine: a small local runtime plus a web UI in your browser. The architecture follows [Orca](https://github.com/stablyai/orca).

> **Status:** `v0.1.0-beta`: Claude only, macOS, one user.

## What it does

- **Projects and workspaces.** Add your git repos as projects. Each workspace is a **git worktree on its own branch**, so your main checkout is never touched. A new workspace can run a project **setup script** (for example `pnpm install`) before you start.
- **Chat with Claude inside a workspace.** Pick an account and a model, then chat. Reading and editing inside the workspace just runs; commands and anything outside the workspace show an **Approve / Deny** card, and `git push` and `rm -rf` always ask. Chats survive a restart.
- **Workflows.** Define templates (for example *Planning* or *Defect*) with fields such as PRD, Figma link, iteration or base branch. The filled-in values and your instructions are sent to Claude with every message, so nobody copy-pastes the PRD again.
- **Docs, read-only.** Point Nakoda at a markdown folder (an Obsidian vault, say) and browse it in the UI, with Mermaid diagrams. You keep editing the docs in your own editor.
- **Tasks board.** A Backlog / In progress / Review / Done board. Connect [Helix](https://project.sesi.id), list your tickets under **External**, and transfer one to the board. From a ticket's "⋯" menu you can open it in Helix, **break a story down into subtasks** (from a breakdown document, or a draft Claude writes from the spec), and **update Helix** (move the status, comment). Every change to Helix is previewed and confirmed first.
- **Status and notifications.** A dot per workspace shows *working*, *needs approval*, *done* or *error*; optional browser notifications tell you when a workspace needs you. Claude usage limits per account are shown too.
- **People gates stay yours.** Nothing is pushed or sent to Helix without your confirmation.

## Requirements

| Need | Notes |
|---|---|
| macOS | the only platform tested in the beta |
| Node 26 | `nvm install 26 && nvm use` (the repo has an `.nvmrc`) |
| pnpm 11 | `corepack enable` or `npm i -g pnpm` |
| git | any recent version |
| Claude Code, logged in | with a claude.ai subscription. Check: `claude auth status --json` shows `"loggedIn": true` |

## Run it

```bash
git clone git@github.com:danangace/Nakoda.git
cd Nakoda
nvm use
pnpm install
pnpm nakoda start
```

`nakoda start` builds the UI, starts the runtime on `http://127.0.0.1:4317` and opens your browser. Stop it with **Ctrl+C**.

| Command | What it does |
|---|---|
| `pnpm nakoda start` | build the UI, start the runtime, open the browser |
| `pnpm nakoda start --port 4400` | use another port |
| `pnpm nakoda start --no-open` | start without opening a browser (prints the link) |
| `pnpm nakoda open` | open the UI of an already running Nakoda |
| `pnpm nakoda open --print` | print the private link, to paste into another browser |

For a global `nakoda` command, run `pnpm link --global` once, then use `nakoda start` from anywhere.

A browser that did not open the link from `nakoda start` shows **"This browser isn't connected"**. That is the security guard, not an error: run `nakoda open --print` and paste the link.

### First-time setup (in the UI)

1. **Settings → General:** set your **Docs root** (the markdown folder).
2. **Add project** in the sidebar: browse to a repo, clone from a URL, or create a new one. Set the project's base branch and branch prefix.
3. **Settings → Accounts:** attach the Claude login Nakoda found, or sign in a new one.
4. Create a **New workspace**, choose *Free chat* or a workflow, and send your first message.

The full walkthrough, with troubleshooting, is in **[docs/getting-started.md](docs/getting-started.md)**.

## Development

Run the runtime and the UI separately, each with hot reload:

```bash
pnpm dev:runtime   # runtime on :4317 (NAKODA_DEV=1 allows the Vite dev host)
pnpm dev:ui        # React UI on :5173 (Vite), proxies /api and /ws to the runtime
```

Open the link the runtime prints, or `pnpm nakoda open --print`, but with the port `5173`.

Checks:

```bash
pnpm typecheck     # tsc
pnpm lint          # oxlint
pnpm test          # vitest
pnpm test:e2e      # Playwright smoke test (uses the installed Chrome and a fake agent, no Claude usage)
```

### Tech stack

Node 26 · TypeScript · [Hono](https://hono.dev) + WebSocket runtime · built-in `node:sqlite` · [Claude Agent SDK](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk) · React 19 · Vite · Tailwind CSS 4 · [Base UI](https://base-ui.com) (shadcn components, being adopted step by step) · Zustand · Zod.

### Layout

| Path | Purpose |
|---|---|
| `src/main/` | runtime (Node + Hono): settings, accounts, docs, projects, workspaces, chat, tasks, connectors, breakdown |
| `src/main/sqlite/migrations/` | database migrations, applied on start |
| `src/renderer/` | React UI (`pages/`, `components/`, `store/`) |
| `src/shared/` | contracts shared by the runtime, the UI and the CLI |
| `src/cli/` | the `nakoda` command |
| `e2e/` | Playwright smoke test and its fake-agent server |
| `docs/` | user documentation |

## Where your data lives

Everything stays on your machine, under `~/.nakoda/`:

| What | Where |
|---|---|
| Database (projects, workspaces, chats, tasks) | `~/.nakoda/nakoda.db` |
| Session token for the local UI | `~/.nakoda/token` (mode 600) |
| Helix tokens | `~/.nakoda/secrets.json` (mode 600), or read from an environment variable you name |
| Accounts created by "Sign in new account" | `~/.nakoda/accounts/claude/<id>/` |
| Chat history | Claude's own transcripts in the account folder; never copied |
| Worktrees | your **Workspaces folder** (default `~/nakoda/workspaces`) |

Data from the old name (`~/.fitrah`, `FITRAH_*` variables) is used in place; nothing to migrate. Set `NAKODA_HOME` or `NAKODA_PORT` to change the data folder or the port.

The runtime listens on `127.0.0.1` only, every API call needs the session token, and requests with a foreign `Origin` or `Host` are refused.

## Contributing

See [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md). For security issues, see [.github/SECURITY.md](.github/SECURITY.md).

## Credits

Architecture inspired by [Orca](https://github.com/stablyai/orca) (MIT, © Lovecast Inc.).

## License

MIT, see [LICENSE](LICENSE).
