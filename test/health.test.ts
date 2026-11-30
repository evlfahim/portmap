import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import { checkHealth, probeTcp } from '../src/core/health.js';

let server: Server;
let port: number;
let mode: 'ok' | 'fail' | 'slow' = 'ok';

beforeAll(async () => {
  server = createServer((req, res) => {
    if (mode === 'slow') {
      setTimeout(() => { res.statusCode = 200; res.end('ok'); }, 500);
      return;
    }
    if (mode === 'fail') {
      res.statusCode = 503;
      res.end('bad');
      return;
    }
    res.statusCode = 200;
    res.end('ok');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as any).port;
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
});

describe('health checks', () => {
  it('reports up for a listening TCP port', async () => {
    const r = await checkHealth(port);
    expect(r.status).toBe('up');
    expect(r.tcp).toBe(true);
  });

  it('reports down for a closed port', async () => {
    const r = await checkHealth(1, { timeoutMs: 500 });
    expect(r.status).toBe('down');
    expect(r.tcp).toBe(false);
  });

  it('reports up when HTTP endpoint returns 2xx', async () => {
    mode = 'ok';
    const r = await checkHealth(port, { httpPath: '/health' });
    expect(r.status).toBe('up');
    expect(r.http?.ok).toBe(true);
    expect(r.http?.statusCode).toBe(200);
  });

  it('reports degraded when HTTP endpoint returns 5xx', async () => {
    mode = 'fail';
    const r = await checkHealth(port, { httpPath: '/health' });
    expect(r.status).toBe('degraded');
    expect(r.http?.ok).toBe(false);
    expect(r.http?.statusCode).toBe(503);
  });

  it('reports degraded when HTTP endpoint times out', async () => {
    mode = 'slow';
    const r = await checkHealth(port, { httpPath: '/health', timeoutMs: 100 });
    expect(r.status).toBe('degraded');
    expect(r.http?.ok).toBe(false);
  });

  it('probeTcp reports latency', async () => {
    const r = await probeTcp(port);
    expect(r.ok).toBe(true);
    expect(r.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
