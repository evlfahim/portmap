import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { scanPorts } from '../core/scanner.js';
import { checkHealthAll } from '../core/health.js';
import { loadStore, saveStore, followBindings, listServices, getService } from '../core/store.js';
import { openService } from '../core/open.js';
import type { PortEntry } from '../core/scanner.js';
import type { HealthResult } from '../core/health.js';
import type { ServiceBinding } from '../core/store.js';

export interface ServerOptions {
  port?: number;   // default 4173
  host?: string;   // default 127.0.0.1
}

export interface DashboardData {
  generatedAt: string;
  ports: Array<PortEntry & { health?: HealthResult; service?: string }>;
  services: Array<ServiceBinding & { live: boolean }>;
}

export async function buildDashboardData(): Promise<DashboardData> {
  const entries = scanPorts();
  const store = loadStore();
  const changed = followBindings(store, entries);
  if (changed.length) saveStore(store);
  const services = listServices(store);
  const nameByPort = new Map(services.map((s) => [s.port, s.name]));
  const livePorts = entries.map((e) => e.port);
  const health = await checkHealthAll(livePorts);
  const healthByPort = new Map(health.map((h) => [h.port, h]));
  const ports = entries.map((e) => ({
    ...e,
    health: healthByPort.get(e.port),
    service: nameByPort.get(e.port),
  }));
  const livePortSet = new Set(livePorts);
  const serviceList = services.map((s) => ({ ...s, live: livePortSet.has(s.port) }));
  return { generatedAt: new Date().toISOString(), ports, services: serviceList };
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  const text = JSON.stringify(body, null, 2);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

function sendHtml(res: ServerResponse, html: string) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(html);
}

const DASHBOARD_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PortMap</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #0d1117; color: #e6edf3; }
  header { padding: 20px 24px; border-bottom: 1px solid #21262d; display: flex; align-items: baseline; gap: 16px; }
  h1 { font-size: 20px; margin: 0; letter-spacing: 0.5px; }
  #meta { color: #8b949e; font-size: 12px; }
  main { padding: 20px 24px; max-width: 1200px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #21262d; vertical-align: top; }
  th { color: #8b949e; font-weight: 600; text-transform: uppercase; font-size: 11px; letter-spacing: 0.5px; }
  tr:hover td { background: #161b22; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 700; }
  .up { background: #0f3d1e; color: #3fb950; }
  .down { background: #3d1414; color: #f85149; }
  .degraded { background: #3d2e0f; color: #d29922; }
  .name { color: #58a6ff; font-weight: 700; }
  .muted { color: #8b949e; }
  .cmd { max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cwd { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #8b949e; font-size: 12px; }
  a.port { color: #58a6ff; text-decoration: none; font-weight: 700; }
  a.port:hover { text-decoration: underline; }
  h2 { font-size: 14px; color: #8b949e; text-transform: uppercase; letter-spacing: 1px; margin: 28px 0 10px; }
  .empty { color: #8b949e; padding: 24px 0; }
</style>
</head>
<body>
<header><h1>PortMap</h1><span id="meta">loading…</span></header>
<main>
  <h2>Listening ports</h2>
  <table>
    <thead><tr><th>Port</th><th>Service</th><th>Health</th><th>PID</th><th>Command</th><th>CWD</th><th>Parent</th></tr></thead>
    <tbody id="rows"></tbody>
  </table>
  <h2>Bound services</h2>
  <table>
    <thead><tr><th>Name</th><th>Port</th><th>PID</th><th>Status</th><th></th></tr></thead>
    <tbody id="svc-rows"></tbody>
  </table>
</main>
<script>
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
async function refresh() {
  try {
    const res = await fetch('/api/ports');
    const data = await res.json();
    document.getElementById('meta').textContent = 'updated ' + new Date(data.generatedAt).toLocaleTimeString() + ' · auto-refresh 3s';
    const rows = document.getElementById('rows');
    rows.innerHTML = data.ports.length ? data.ports.map(p => {
      const h = p.health;
      const badge = h ? '<span class="badge ' + h.status + '">' + h.status.toUpperCase() + '</span>' : '<span class="muted">—</span>';
      const lat = h && h.latencyMs !== undefined ? '<div class="muted">' + h.latencyMs + 'ms</div>' : '';
      return '<tr><td><a class="port" href="http://127.0.0.1:' + p.port + '/" target="_blank" rel="noopener">:' + p.port + '</a></td>'
        + '<td>' + (p.service ? '<span class="name">' + esc(p.service) + '</span>' : '<span class="muted">—</span>') + '</td>'
        + '<td>' + badge + lat + '</td>'
        + '<td>' + esc(p.pid ?? '?') + '</td>'
        + '<td class="cmd" title="' + esc(p.command) + '">' + esc(p.command ?? '?') + '</td>'
        + '<td class="cwd" title="' + esc(p.cwd) + '">' + esc(p.cwd ?? '?') + '</td>'
        + '<td class="cwd" title="' + esc(p.parentCommand) + '">' + (p.parentPid ? '<span class="muted">' + esc(p.parentPid) + '</span> ' + esc(p.parentCommand ?? '?') : '<span class="muted">—</span>') + '</td></tr>';
    }).join('') : '<tr><td colspan="7" class="empty">No listening ports found.</td></tr>';
    const svc = document.getElementById('svc-rows');
    svc.innerHTML = data.services.length ? data.services.map(s =>
      '<tr><td class="name">' + esc(s.name) + '</td><td>:' + s.port + '</td><td>' + esc(s.pid ?? '?') + '</td>'
      + '<td>' + (s.live ? '<span class="badge up">LIVE</span>' : '<span class="badge down">NOT LISTENING</span>') + '</td>'
      + '<td><a class="port" href="http://127.0.0.1:' + s.port + '/" target="_blank" rel="noopener">open</a></td></tr>'
    ).join('') : '<tr><td colspan="5" class="empty">No bound services.</td></tr>';
  } catch (err) {
    document.getElementById('meta').textContent = 'error: ' + err.message;
  }
}
refresh();
setInterval(refresh, 3000);
</script>
</body>
</html>`;

export function createDashboardServer(opts: ServerOptions = {}) {
  const port = opts.port ?? 4173;
  const host = opts.host ?? '127.0.0.1';

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', `http://${host}:${port}`);
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        sendHtml(res, DASHBOARD_HTML);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/ports') {
        sendJson(res, 200, await buildDashboardData());
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/health') {
        const entries = scanPorts();
        const results = await checkHealthAll(entries.map((e) => e.port));
        sendJson(res, 200, { generatedAt: new Date().toISOString(), results });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/open') {
        const name = url.searchParams.get('name');
        const portParam = url.searchParams.get('port');
        const store = loadStore();
        let port: number | undefined;
        if (name) {
          const binding = getService(store, name);
          if (!binding) { sendJson(res, 404, { error: `no service named '${name}'` }); return; }
          port = binding.port;
        } else if (portParam) {
          port = parseInt(portParam, 10);
        }
        if (!port || isNaN(port)) { sendJson(res, 400, { error: 'provide ?name= or ?port=' }); return; }
        const url2 = openService(port);
        sendJson(res, 200, { url: url2, port });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/services') {
        const store = loadStore();
        const entries = scanPorts();
        const changed = followBindings(store, entries);
        if (changed.length) saveStore(store);
        const livePortSet = new Set(entries.map((e) => e.port));
        sendJson(res, 200, {
          generatedAt: new Date().toISOString(),
          services: listServices(store).map((s) => ({ ...s, live: livePortSet.has(s.port) })),
        });
        return;
      }
      sendJson(res, 404, { error: 'not found' });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  return new Promise<{ server: typeof server; port: number; host: string }>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({ server, port: actualPort, host });
    });
  });
}
