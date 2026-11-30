#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { scanPorts } from './core/scanner.js';
import { checkHealth, checkHealthAll } from './core/health.js';
import { loadStore, saveStore, bindService, unbindService, getService, followBindings, listServices } from './core/store.js';
import type { PortEntry } from './core/scanner.js';
import { createDashboardServer } from './ui/server.js';
import { openService } from './core/open.js';

const args = process.argv.slice(2);
const cmd = args[0];

function usage(): never {
  console.error(`portmap — local dev-port map

Usage:
  portmap list                 List listening ports
  portmap get <name> [--json]  Show a bound service
  portmap health [--json]      Health check all bound services (or all ports); --json emits agent-friendly JSON
  portmap run <name> -- <cmd>  Run a command and bind it as a service
  portmap bind <name> <port>   Bind a name to a port
  portmap unbind <name>        Remove a binding
  portmap serve [--port N]    Start the local dashboard + JSON API
  portmap open <name>          Open a bound service in the browser
  portmap help                 Show this help`);
  process.exit(cmd ? 1 : 0);
}

function fmtEntry(e: PortEntry): string {
  const cmd = e.command ? e.command.split('\n').join(' ') : '?';
  const parent = e.parentPid ? `  (parent pid=${e.parentPid}${e.parentCommand ? ` ${e.parentCommand.split('\n').join(' ')}` : ''})` : '';
  return `:${e.port}  pid=${e.pid ?? '?'}  ${cmd}${e.cwd ? `  (${e.cwd})` : ''}${parent}`;
}

async function cmdList() {
  const entries = scanPorts();
  const store = loadStore();
  const changed = followBindings(store, entries);
  if (changed.length) saveStore(store);
  const byPort = new Map(entries.map((e) => [e.port, e]));
  const names = new Map(listServices(store).map((s) => [s.port, s.name]));
  if (entries.length === 0) {
    console.log('No listening ports found.');
    return;
  }
  for (const e of entries) {
    const name = names.get(e.port);
    const tag = name ? ` [${name}]` : '';
    console.log(fmtEntry(e) + tag);
  }
  // bound services with no live port
  for (const s of listServices(store)) {
    if (!byPort.has(s.port)) console.log(`:${s.port}  [${s.name}]  (not listening)`);
  }
}

async function cmdGet(rest: string[]) {
  const json = rest.includes('--json');
  const name = rest.find((a) => !a.startsWith('--'));
  if (!name) { console.error('Usage: portmap get <name> [--json]'); process.exit(1); }
  const store = loadStore();
  const entries = scanPorts();
  const changed = followBindings(store, entries);
  if (changed.length) saveStore(store);
  const binding = getService(store, name);
  if (!binding) { console.error(`No service named '${name}'.`); process.exit(1); }
  const live = entries.find((e) => e.pid === binding.pid || e.port === binding.port);
  const port = live?.port ?? binding.port;
  if (json) {
    console.log(JSON.stringify({
      name: binding.name,
      port,
      listening: !!live,
      pid: live?.pid ?? binding.pid ?? null,
      command: live?.command ?? binding.command ?? null,
      cwd: live?.cwd ?? null,
      parentPid: live?.parentPid ?? null,
      parentCommand: live?.parentCommand ?? null,
      url: `http://127.0.0.1:${port}/`,
    }, null, 2));
    return;
  }
  console.log(`${binding.name}: port ${port}`);
  if (live) {
    console.log(`  pid:     ${live.pid ?? '?'}`);
    console.log(`  command: ${live.command ?? '?'}`);
    if (live.cwd) console.log(`  cwd:     ${live.cwd}`);
    if (live.parentPid) console.log(`  parent:  pid=${live.parentPid}${live.parentCommand ? `  ${live.parentCommand}` : ''}`);
  } else {
    console.log('  status:  not listening');
  }
}

async function cmdHealth(rest: string[]) {
  const json = rest.includes('--json');
  const store = loadStore();
  const entries = scanPorts();
  const changed = followBindings(store, entries);
  if (changed.length) saveStore(store);
  const services = listServices(store);
  const ports = services.length ? services.map((s) => s.port) : entries.map((e) => e.port);
  const results = await checkHealthAll(ports);
  const nameByPort = new Map(services.map((s) => [s.port, s.name]));
  if (json) {
    console.log(JSON.stringify(results.map((r) => ({
      name: nameByPort.get(r.port) ?? null,
      port: r.port,
      status: r.status,
      tcp: r.tcp,
      latencyMs: r.latencyMs ?? null,
      httpStatus: r.http?.statusCode ?? null,
      error: r.error ?? null,
    })), null, 2));
    return;
  }
  for (const r of results) {
    const name = nameByPort.get(r.port);
    console.log(`:${r.port}${name ? ` [${name}]` : ''}  ${r.status.toUpperCase()}  tcp=${r.tcp ? 'ok' : 'fail'}${r.latencyMs !== undefined ? `  ${r.latencyMs}ms` : ''}${r.error ? `  (${r.error})` : ''}`);
  }
}

async function cmdRun(rest: string[]) {
  const sep = rest.indexOf('--');
  if (sep < 1) { console.error('Usage: portmap run <name> -- <cmd> [args...]'); process.exit(1); }
  const name = rest[0];
  const command = rest.slice(sep + 1);
  if (!command.length) { console.error('Usage: portmap run <name> -- <cmd> [args...]'); process.exit(1); }
  const child = spawn(command[0], command.slice(1), { stdio: 'inherit' });
  const deadline = Date.now() + 15000;
  let bound = false;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) break;
    const entries = scanPorts();
    const match = entries.find((e) => e.pid === child.pid);
    if (match) {
      const store = loadStore();
      bindService(store, name, { port: match.port, pid: match.pid, command: match.command });
      saveStore(store);
      console.log(`[portmap] bound '${name}' -> :${match.port} (pid ${match.pid})`);
      bound = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!bound) console.error(`[portmap] warning: '${name}' did not open a listening port within 15s`);
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve) => child.once('exit', resolve));
}

async function cmdServe(rest: string[]) {
  let port: number | undefined;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--port' && rest[i + 1]) { port = parseInt(rest[i + 1], 10); i++; }
    else if (rest[i].startsWith('--port=')) { port = parseInt(rest[i].slice(7), 10); }
  }
  const { server, port: actualPort, host } = await createDashboardServer({ port });
  console.log(`PortMap dashboard: http://${host}:${actualPort}/`);
  console.log(`JSON API:          http://${host}:${actualPort}/api/ports`);
  console.log('Press Ctrl+C to stop.');
  const shutdown = () => { server.close(() => process.exit(0)); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

async function cmdOpen(rest: string[]) {
  const name = rest[0];
  if (!name) { console.error('Usage: portmap open <name>'); process.exit(1); }
  const store = loadStore();
  const entries = scanPorts();
  const changed = followBindings(store, entries);
  if (changed.length) saveStore(store);
  const binding = getService(store, name);
  if (!binding) { console.error(`No service named '${name}'.`); process.exit(1); }
  const live = entries.find((e) => e.pid === binding.pid || e.port === binding.port);
  if (!live) {
    console.error(`Service '${binding.name}' is not listening on :${binding.port} — not opening.`);
    process.exit(2);
  }
  const url = openService(live.port);
  console.log(`Opening ${url} (${binding.name})`);
}

async function cmdBind(rest: string[]) {
  const [name, portStr] = rest;
  const port = parseInt(portStr ?? '', 10);
  if (!name || !port) { console.error('Usage: portmap bind <name> <port>'); process.exit(1); }
  const entries = scanPorts();
  const match = entries.find((e) => e.port === port);
  const store = loadStore();
  bindService(store, name, { port, pid: match?.pid, command: match?.command });
  saveStore(store);
  console.log(`Bound '${name}' -> :${port}`);
}

async function cmdUnbind(rest: string[]) {
  const name = rest[0];
  if (!name) { console.error('Usage: portmap unbind <name>'); process.exit(1); }
  const store = loadStore();
  if (unbindService(store, name)) {
    saveStore(store);
    console.log(`Unbound '${name}'`);
  } else {
    console.error(`No service named '${name}'.`);
    process.exit(1);
  }
}

try {
  switch (cmd) {
    case 'list': await cmdList(); break;
    case 'get': await cmdGet(args.slice(1)); break;
    case 'health': await cmdHealth(args.slice(1)); break;
    case 'run': await cmdRun(args.slice(1)); break;
    case 'serve': await cmdServe(args.slice(1)); break;
    case 'open': await cmdOpen(args.slice(1)); break;
    case 'bind': await cmdBind(args.slice(1)); break;
    case 'unbind': await cmdUnbind(args.slice(1)); break;
    case undefined: usage(); break;
    case 'help': case '--help': case '-h': usage(); break;
    default: console.error(`Unknown command: ${cmd}`); usage();
  }
} catch (err) {
  console.error(`portmap: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
