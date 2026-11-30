import { describe, it, expect, afterEach } from 'vitest';
import { createDashboardServer } from '../src/ui/server.js';

let server: import('node:http').Server | undefined;

afterEach(async () => {
  if (server) await new Promise((r) => server!.close(() => r(null)));
  server = undefined;
});

describe('dashboard server', () => {
  it('serves HTML at / and JSON at /api/ports', async () => {
    const { server: s, port } = await createDashboardServer({ port: 0 });
    server = s;
    const html = await fetch(`http://127.0.0.1:${port}/`);
    expect(html.status).toBe(200);
    expect(await html.text()).toContain('PortMap');
    const api = await fetch(`http://127.0.0.1:${port}/api/ports`);
    expect(api.status).toBe(200);
    const data = await api.json();
    expect(data).toHaveProperty('ports');
    expect(data).toHaveProperty('services');
    expect(data).toHaveProperty('generatedAt');
  });

  it('returns 404 for unknown paths', async () => {
    const { server: s, port } = await createDashboardServer({ port: 0 });
    server = s;
    const res = await fetch(`http://127.0.0.1:${port}/nope`);
    expect(res.status).toBe(404);
  });
});
