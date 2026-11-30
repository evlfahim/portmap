# PortMap

> A local dev-port map that shows not just which port is held, but who holds it, why, and whether it's healthy — with one-click open and a VS Code plugin path.

Task: PortMap: local dev port/service map with health checks, owner and one-click open; better than port lists by showing why a port is held and later a VS Code plugin #devtools #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- portmap (naming only): adds health checks, process owner/why-held, and one-click open
- plain port lists: explains why a port is held (pid, command, cwd) instead of just listing numbers
- manual netstat/lsof: live dashboard with auto-refresh and health status instead of raw output

## Features
- Scan listening ports (lsof/netstat/proc) and map each to pid, command, cwd, and owning process tree
- Health checks: TCP probe plus optional HTTP /health endpoint, with up/down/degraded status
- One-click open: launch the service in the browser from the dashboard
- Stable service names: bind names to ports, auto-follow port changes for tracked processes
- Live dashboard (localhost web UI) with auto-refresh and a JSON API for agents
- Explain why a port is held: show pid, full command, working directory, and which agent/terminal started it
- Agent-friendly CLI: `portmap get <name>`, `portmap list`, `portmap health` for scripting
- VS Code plugin: same core logic wrapped as a TreeView/status bar showing healthy ports and one-click open

## Stack
TypeScript/Node (core logic as a dependency-free library) + plain web dashboard (no paid services); core kept separate from UI so it can be wrapped as a VS Code extension

## Becoming a plugin
VS Code extension: reuse the core library (scan/health/open) in the extension host; expose a TreeView of ports with health badges, a status bar item, and a command palette entry for one-click open — no UI code in the core

## Steps
- [x] 1. Set up project: npm init, TypeScript, vitest, and a `src/core` vs `src/ui` split; run `npm test` to confirm green
- [x] 2. Implement port scanner: list listening ports with pid/command/cwd via lsof/netstat/proc; unit-test with fixtures
- [x] 3. Implement health checks: TCP connect probe plus optional HTTP health endpoint; unit-test up/down/degraded states
- [x] 4. Implement name binding store (~/.portmap.json or PORTMAP_FILE): name->port, auto-follow on port change; unit-test
- [x] 5. Build CLI: `portmap list`, `portmap get <name>`, `portmap health`, `portmap run <name> -- <cmd>`; verify with `portmap list`
- [x] 6. Build JSON API + local dashboard server (localhost, auto-refresh): `portmap serve`; verify with curl and browser
- [x] 7. Add one-click open: open service URL in browser from dashboard and CLI (`portmap open <name>`); verify with `portmap open api`
- [x] 8. Add 'why held' detail view: show pid, full command, cwd, and parent process per port; verify in dashboard
- [x] 9. Add agent-facing output: `portmap get <name>` prints port, `portmap health --json` for agents; verify with `portmap get api`
- [x] 10. Write README: how to install/run, CLI/dashboard usage, and how to turn it into a VS Code plugin (core reuse, TreeView, status bar)
- [ ] 11. Fix the unsettled top-level await in `portmap run`: check child exit state before attaching the exit listener (or resolve immediately if already exited)
- [ ] 12. Make `portmap list` and non-JSON `portmap get` print parentPid/parentCommand to match the README and JSON output
- [ ] 13. Decide and document behavior for `portmap open` on a non-listening service (e.g. warn and exit non-zero or skip opening)
- [ ] 14. Add a regression test for the `portmap run` fast-exit case and for list/get parent output
