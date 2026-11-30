# PortMap

Local dev-port map: who holds each port, why, and whether it's healthy — with one-click open and a VS Code plugin path.

## Install / build

```
npm install
npm run build
npm test
```

The CLI is `dist/cli.js` (bin `portmap`).

## CLI

```
portmap list                 List listening ports (pid, command, cwd)
portmap get <name>           Show a bound service
portmap health [--json]      Health check bound services (or all ports)
portmap run <name> -- <cmd>  Run a command and bind it as a service
portmap bind <name> <port>   Bind a name to a port
portmap unbind <name>        Remove a binding
portmap serve [--port N]     Start the local dashboard + JSON API (default :4173)
```

## Dashboard + JSON API

`portmap serve` starts a localhost dashboard at `http://127.0.0.1:4173/` with auto-refresh (3s).

Endpoints:
- `GET /` — HTML dashboard
- `GET /api/ports` — ports with pid/command/cwd + health + bound service name
- `GET /api/health` — health results for all listening ports
- `GET /api/services` — bound services with live status

## Layout

- `src/core` — dependency-free library: scanner, health, store (VS Code plugin reuses this)
- `src/ui` — dashboard server + HTML
- `src/cli.ts` — CLI entry

## VS Code plugin path

Reuse `src/core` (scan/health/store) in the extension host: a TreeView of ports with health badges, a status bar item showing healthy port count, and a command palette entry for one-click open. No UI code lives in core.
