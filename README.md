# PortMap

**Who holds each dev port, why, and whether it's healthy — with one-click open.**

PortMap scans listening ports, maps each to its pid, command, working directory and parent process, probes TCP/HTTP health, and lets you bind stable service names to ports that auto-follow port changes. It ships as a dependency-free core library, a CLI, and a localhost dashboard with a JSON API for agents.

![PortMap dashboard (desktop)](docs/screenshots/desktop.png)

![PortMap dashboard (mobile)](docs/screenshots/mobile.png)

## Why it's better

| Tool | What it shows | What it misses |
| --- | --- | --- |
| `portmap` (naming only) | Port → name | Health checks, process owner / why-held, one-click open |
| Plain port lists | Port numbers | Who holds it, why, and whether it's healthy |
| `netstat` / `lsof` | Raw output | Live dashboard, health status, auto-refresh, one-click open |

PortMap adds health checks, process owner/why-held, and one-click open on top of a plain port list — and explains *why* a port is held (pid, full command, cwd, parent) instead of just listing numbers.

## Features

- **Scan listening ports** (via `/proc`) with pid, command, cwd and parent process
- **Health checks**: TCP connect probe plus optional HTTP health endpoint — `up` / `down` / `degraded`
- **One-click open**: launch the service URL in the browser from the dashboard or CLI
- **Stable service names**: bind names to ports; bindings auto-follow port changes for tracked processes
- **Live dashboard** (localhost web UI) with auto-refresh and a JSON API for agents
- **Why-held detail view**: pid, full command, working directory, and parent process per port
- **Agent-friendly CLI**: `portmap get <name>`, `portmap list`, `portmap health` for scripting
- **VS Code plugin path**: same core logic wrapped as a TreeView / status bar

## Install / build

Requires Node.js >= 18 (Linux; scanner reads `/proc`).

```
npm install
npm run build
npm test
```

The CLI is `dist/cli.js` (bin `portmap`). To use it globally:

```
npm link        # puts `portmap` on your PATH
```

## CLI

```
portmap list                 List listening ports (pid, command, cwd, parent)
portmap get <name> [--json]  Show a bound service (JSON for agents)
portmap health [--json]      Health check bound services (or all ports); --json emits agent-friendly JSON
portmap run <name> -- <cmd>  Run a command and bind it as a service
portmap bind <name> <port>   Bind a name to a port
portmap unbind <name>        Remove a binding
portmap open <name>          Open a bound service in the browser
portmap serve [--port N]     Start the local dashboard + JSON API (default :4173)
portmap help                 Show usage
```

Examples:

```
portmap list
portmap run api -- npm run dev
portmap get api --json
portmap health --json
portmap open api
```

`portmap open <name>` opens the service URL in the browser. If the bound service is not currently listening, it prints a warning to stderr and exits with code 2 (no browser is opened); exit 1 means the service name is unknown.

`portmap run` spawns the command, waits up to 15s for it to open a listening port, binds it as `<name>`, then waits for the child to exit. Bindings auto-follow port changes: if a tracked process restarts on a new port, the next `list`/`get`/`health`/`serve` run updates the binding.

## Dashboard + JSON API

`portmap serve` starts a localhost dashboard at `http://127.0.0.1:4173/` with auto-refresh (3s).

Endpoints:

- `GET /` — HTML dashboard (listening ports table with health badges, parent process, and bound-services table with one-click open)
- `GET /api/ports` — ports with pid/command/cwd/parent + health + bound service name
- `GET /api/health` — health results for all listening ports
- `GET /api/services` — bound services with live status
- `POST /api/open?name=<name>` or `POST /api/open?port=<port>` — open the service URL in the browser

## Health checks

Each port is probed with a TCP connect (2s timeout). If an HTTP health path is configured (`HealthOptions.httpPath`, e.g. `/health`), the port is also probed over HTTP; a 2xx/3xx response means `up`, otherwise `degraded`. TCP failure means `down`.

## Storage

Service bindings live in `~/.portmap.json` (override with the `PORTMAP_FILE` env var). The file is created on first save and is safe to delete.

## Layout

- `src/core` — dependency-free library: scanner, health, store, open (reused by the VS Code plugin)
- `src/ui` — dashboard server + HTML
- `src/cli.ts` — CLI entry

## VS Code plugin path

The core is a plain dependency-free TypeScript library (`src/core`, exported from `dist/core/index.js`) with no UI code, so it can be reused directly in the extension host.

To turn PortMap into a VS Code extension:

1. Create an extension package (`package.json` with `contributes`, `engines.vscode`, `main`) that depends on the core library (or bundles `dist/core`).
2. In `activate()`, import `scanPorts`, `checkHealth`/`checkHealthAll`, `loadStore`/`followBindings`/`bindService` from the core.
3. Add a TreeView (`vscode.TreeDataProvider`) listing listening ports with health badges (up/down/degraded), pid, command and cwd; refresh on a timer or on file/process events.
4. Add a status bar item showing the healthy port count (e.g. `PortMap: 3/5 up`), clickable to reveal the tree.
5. Add a command palette entry (`PortMap: Open Service`) that resolves a bound service and calls `openService(port)` (or `vscode.env.openExternal(url)`).
6. Keep all logic in core; the extension only wires core calls to VS Code APIs.

## Development

```
npm test          # vitest unit tests (fixtures under test/fixtures)
npm run typecheck # tsc --noEmit
npm run build     # emit dist/
```
