# Changelog

## 0.1.0

Initial release.

- Port scanner: list listening ports with pid, command, cwd and parent process (via `/proc`)
- Health checks: TCP connect probe plus optional HTTP health endpoint; `up` / `down` / `degraded` status
- Name binding store (`~/.portmap.json`, override with `PORTMAP_FILE`): name → port, with auto-follow on port change
- CLI: `portmap list`, `portmap get <name>`, `portmap health`, `portmap run <name> -- <cmd>`, `portmap bind`, `portmap unbind`, `portmap open <name>`, `portmap serve`
- Local dashboard + JSON API (`portmap serve`): auto-refreshing localhost UI with health badges, parent process and one-click open; `/api/ports`, `/api/health`, `/api/services`, `/api/open`
- One-click open: launch the service URL in the browser from the dashboard and CLI
- Why-held detail view: pid, full command, working directory and parent process per port
- Agent-friendly output: `portmap get <name>` prints the port; `portmap health --json` emits JSON
- VS Code plugin path: dependency-free core library ready to wrap as a TreeView / status bar extension
