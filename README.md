<p align="center">
  <a href="https://github.com/danangace/Nakoda/releases"><img src="https://img.shields.io/github/v/release/danangace/Nakoda?include_prereleases&display_name=tag&sort=semver" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="MIT license"></a>
  <a href="https://github.com/danangace/Nakoda/graphs/contributors"><img src="https://img.shields.io/github/contributors/danangace/Nakoda?style=flat-square" alt="Contributors"></a>
  <a href="https://github.com/danangace/Nakoda/stargazers"><img src="https://img.shields.io/github/stars/danangace/Nakoda?style=flat-square" alt="Stars"></a>
  <img src="https://img.shields.io/badge/status-beta-orange?style=flat-square" alt="Beta">
  <img src="https://img.shields.io/badge/node-26-339933?style=flat-square" alt="Node 26">
  <img src="https://img.shields.io/badge/platform-macOS-lightgrey?style=flat-square" alt="macOS">
</p>

# Nakoda

[Features](#features) · [Quick start](#quick-start) · [Status and roadmap](#status-and-roadmap) · [Development](#development) · [Contributing](#contributing)

> You're the captain, the agents are your crew.
> Nakoda runs the agents. You keep the decisions.

Nakoda is a local-first agent orchestrator for doc-driven engineering. You give it the context (a PRD, a Figma link, a Helix ticket); it gives each piece of work its own git worktree, an AI agent that already knows that context, and an Approve / Deny gate before anything risky happens. It is a web UI in your browser on top of a small runtime on your own machine.

*Nakoda* comes from the Indonesian *nakhoda* (Persian *nākhudā*, "master of the ship"): the one who sets the course, reads the charts, commands the crew and has the final say. Here you set the course (a PRD, a Figma link, a ticket), the agents work from your docs, each in its own isolated workspace, and every important step waits for you.

Nothing is hosted, and your tokens never leave your computer. The architecture follows [Orca](https://github.com/stablyai/orca).

> **Beta.** Nakoda is used daily by its author, but it is young: one user, one OS, rough edges. Expect changes between releases.

## Why Nakoda

AI coding agents are good at a task and bad at context: the PRD is in one tab, the design in another, the ticket in a third, and the branch you were working on is somewhere else. Nakoda puts that context in one place and keeps the work safe:

- **One workspace per piece of work.** A git worktree on its own branch, so your main checkout is never touched and several tasks run side by side.
- **Docs and tickets are inputs, not copy-paste.** Your markdown docs, Figma links and Helix ticket travel with every message.
- **You stay in control.** Edits inside the workspace just run; commands and anything outside it ask first; `git push` and `rm -rf` always ask.
- **Your accounts, your quota.** Use the Claude (and Codex) subscription you already pay for, with the limits visible in the UI.

## Features

### Workspaces

- Add your git repos as **projects**; each **workspace** is a git worktree and branch (with a branch prefix and base branch you choose).
- An optional per-project **setup script** (for example `pnpm install`) runs when a workspace is created.
- A workspace has a **state** that mirrors the ticket's column on the board (Backlog, In progress, Review, Done). Change it in the workspace and the ticket moves too.
- A dot per workspace shows *working*, *needs approval*, *done* or *error*, with optional browser notifications when one needs you.

### Chat with Claude

- Pick an account and a model, then chat inside the workspace. Chats survive a restart.
- **Approve / Deny** cards for commands and for anything outside the workspace.
- **Workflows** (templates such as *Planning* or *Defect*) with fields like PRD, Figma link, iteration or base branch. The values and your instructions are sent with every message.
- The agent is told which **Helix ticket** the workspace belongs to.

### Tasks board and Helix

- A **Backlog / In progress / Review / Done** board for your own work.
- **Connect [Helix](https://project.sesi.id)**: list your tickets under *External* and transfer one to the board. Defect tickets fill the environment, handling and page URL for you.
- From a ticket's "⋯" menu: open it in Helix, **break a story down into subtasks** (from a breakdown document, or a draft Claude writes from the spec), and **update Helix** (move the status, comment).
- Every write to Helix is **previewed and confirmed first**. Nothing is sent silently.
- A task links to its workspace, and a workspace links back to its card.

### Docs

- Point Nakoda at a markdown folder (an Obsidian vault, for example) and browse it in the UI, **read-only**, with Mermaid diagrams. Keep editing in your own editor.
- A workspace shows the docs related to its ticket and lets you open them.

### Accounts and usage

- **Claude:** attach an existing login (`claude auth login` in your terminal first). Nakoda stores only a folder path, never a token.
- **Codex:** attach `~/.codex` after `codex login` in your terminal. See [Status and roadmap](#status-and-roadmap) for what works today.
- A compact **usage list** at the bottom left: one line per account, and a detail view with the session and weekly limits and a refresh button.

## Quick start

### Requirements

| Need | Notes |
|---|---|
| macOS | the only platform tested in the beta |
| Node 26 | `nvm install 26 && nvm use` (the repo has an `.nvmrc`) |
| pnpm 11 | `corepack enable` or `npm i -g pnpm` |
| git | any recent version |
| Claude Code, logged in | with a claude.ai subscription. Check: `claude auth status --json` shows `"loggedIn": true` |
| Codex CLI (optional) | for Codex accounts. Check: `codex login status` |

### Install from npm (beta)

> The first npm release is being prepared; until it is published, use "Run it (from a git checkout)" below.

```bash
npm i -g @danangace/nakoda      # needs Node 26
nakoda start         # runs on http://127.0.0.1:4317 and opens your browser
```

The package ships the UI prebuilt, so nothing is built on your machine. You still need git and the agent CLI you use (`claude` / `codex`), logged in. Nakoda depends on, but does not bundle, Anthropic's [Claude Agent SDK](https://github.com/anthropics/claude-agent-sdk-typescript), which is under Anthropic's own terms (see below).

### Run it (from a git checkout)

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
2. **Add project** in the sidebar: browse to a repo, clone from a URL, or create a new one. Set the base branch and branch prefix.
3. **Settings → Accounts:** log in with the CLI in your terminal (`claude auth login` / `codex login`), then attach the login Nakoda found.
4. *(Optional)* **Settings → Connectors:** add your Helix token to see your tickets under **Tasks → External**.
5. Create a **New workspace**, choose *Free chat* or a workflow, and send your first message.

The full walkthrough, with troubleshooting, is in **[docs/getting-started.md](docs/getting-started.md)**.

## Status and roadmap

| Area | State | Notes |
|---|---|---|
| Workspaces (git worktrees) | Available | |
| Chat with Claude, approvals, workflows | Available | |
| Docs browser (read-only, Mermaid) | Available | |
| Tasks board | Available | |
| Helix connector (list, transfer, subtasks, update) | Available | the only ticket system so far |
| Claude accounts and usage limits | Available | |
| Codex accounts: attach, status, usage limits | Available | |
| Chat with Codex in a workspace | Beta | text chat, tool calls and approvals, model and effort pickers, resume. After a restart the transcript is not reloaded (history reader pending) |
| Other ticket systems (Jira, Linear, GitHub Issues) | Planned | the connector seam exists, only Helix is built |
| Claude reads live Helix ticket details on its own | Planned | today it gets the ticket key and your workflow fields |
| Install from a package registry (`npm i -g @danangace/nakoda`) | In progress | builds and runs from a packed tarball; first publish pending |
| Run on a server / VPS | Exploring | needs a configurable host, real authentication and TLS; it is local-only by design today |
| Linux and Windows | Exploring | untested; macOS only for now |
| Other agents (Copilot, Gemini) | Exploring | listed in the provider picker as "coming soon" |

*Available* works today. *Planned* is intended and designed. *Exploring* is an idea without a commitment. Ideas and votes are welcome in the issues.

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

Node 26 · TypeScript · [Hono](https://hono.dev) + WebSocket runtime · built-in `node:sqlite` · [Claude Agent SDK](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk) · React 19 · Vite · Tailwind CSS 4 · [Base UI](https://base-ui.com) (shadcn components) · Zustand · Zod.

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

## Privacy and security

Everything stays on your machine, under `~/.nakoda/`:

| What | Where |
|---|---|
| Database (projects, workspaces, chats, tasks) | `~/.nakoda/nakoda.db` |
| Session token for the local UI | `~/.nakoda/token` (mode 600) |
| Helix tokens | `~/.nakoda/secrets.json` (mode 600), or read from an environment variable you name |
| Chat history | the agent's own transcripts in the account folder; never copied |
| Worktrees | your **Workspaces folder** (default `~/nakoda/workspaces`) |

- Nakoda never reads or copies your Claude or Codex login tokens; accounts are folder paths, and status comes from each CLI.
- The runtime listens on `127.0.0.1` only, every API call needs the session token, and requests with a foreign `Origin` or `Host` are refused.
- Data from the old name (`~/.fitrah`, `FITRAH_*` variables) is used in place; nothing to migrate. Set `NAKODA_HOME` or `NAKODA_PORT` to change the data folder or the port.

### Your Claude and Codex accounts

Nakoda never collects, stores or forwards your agent credentials, and it does not resell or share anyone's subscription. Each person signs in to the unmodified `claude` / `codex` CLI with their own account on their own machine; Nakoda only starts those CLIs and reads what they report. Anthropic's [legal and compliance page](https://code.claude.com/docs/en/legal-and-compliance) governs how Claude Code and the Agent SDK may be used, including authentication. If you plan to offer Nakoda to others as a product or service, read it first (it recommends API-key authentication for products built on the Agent SDK).

To report a vulnerability, see [.github/SECURITY.md](.github/SECURITY.md).

## Contributing

Contributions are welcome, from bug reports to roadmap items. Read [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) first: keep changes focused, add a test with a fix, and run `pnpm typecheck && pnpm lint && pnpm test` before opening a pull request. Please follow the [Code of Conduct](.github/CODE_OF_CONDUCT.md).

## Maintainers

<p align="center">
  <a href="https://github.com/danangace"><img src="https://images.weserv.nl/?url=github.com/danangace.png&mask=circle&w=96&h=96" width="96" alt="danangace" /></a>
</p>

## Contributors

Thanks to everyone who helps make Nakoda better.

<p align="center">
  <a href="https://github.com/danangace/Nakoda/graphs/contributors">
    <img src="https://contrib.rocks/image?repo=danangace/Nakoda" alt="Nakoda contributors" width="812" />
  </a>
</p>

## Star history

[![Star History Chart](https://api.star-history.com/chart?repos=danangace/Nakoda&type=date&legend=top-left)](https://www.star-history.com/?repos=danangace%2FNakoda&type=date&legend=top-left)

## Credits

Architecture inspired by [Orca](https://github.com/stablyai/orca) (MIT, © Lovecast Inc.).

## License

MIT, see [LICENSE](LICENSE).
