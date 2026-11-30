import { connect } from 'node:net';
import { get } from 'node:http';

export type HealthStatus = 'up' | 'down' | 'degraded';

export interface HealthResult {
  port: number;
  status: HealthStatus;
  tcp: boolean;
  http?: {
    url: string;
    statusCode?: number;
    ok: boolean;
    error?: string;
  };
  latencyMs?: number;
  error?: string;
}

export interface HealthOptions {
  host?: string;       // default '127.0.0.1'
  timeoutMs?: number;  // default 2000
  httpPath?: string;   // e.g. '/health'; if set, also probe HTTP
}

export function probeTcp(port: number, host = '127.0.0.1', timeoutMs = 2000): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = connect({ port, host });
    let done = false;
    const finish = (ok: boolean, error?: string) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ ok, latencyMs: Date.now() - start, error });
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, 'timeout'));
    socket.once('error', (err) => finish(false, err.message));
  });
}

export function probeHttp(port: number, path = '/health', host = '127.0.0.1', timeoutMs = 2000): Promise<{ ok: boolean; statusCode?: number; error?: string; latencyMs: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const url = `http://${host}:${port}${path}`;
    const req = get(url, { timeout: timeoutMs }, (res) => {
      const statusCode = res.statusCode ?? 0;
      res.resume();
      const ok = statusCode >= 200 && statusCode < 400;
      resolve({ ok, statusCode, latencyMs: Date.now() - start });
    });
    req.once('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout', latencyMs: Date.now() - start });
    });
    req.once('error', (err) => {
      resolve({ ok: false, error: err.message, latencyMs: Date.now() - start });
    });
  });
}

export async function checkHealth(port: number, opts: HealthOptions = {}): Promise<HealthResult> {
  const host = opts.host ?? '127.0.0.1';
  const timeoutMs = opts.timeoutMs ?? 2000;
  const tcp = await probeTcp(port, host, timeoutMs);
  if (!tcp.ok) {
    return { port, status: 'down', tcp: false, latencyMs: tcp.latencyMs, error: tcp.error };
  }
  if (!opts.httpPath) {
    return { port, status: 'up', tcp: true, latencyMs: tcp.latencyMs };
  }
  const http = await probeHttp(port, opts.httpPath, host, timeoutMs);
  const status: HealthStatus = http.ok ? 'up' : 'degraded';
  return {
    port,
    status,
    tcp: true,
    latencyMs: tcp.latencyMs,
    http: {
      url: `http://${host}:${port}${opts.httpPath}`,
      statusCode: http.statusCode,
      ok: http.ok,
      error: http.error,
    },
  };
}

export async function checkHealthAll(ports: number[], opts: HealthOptions = {}): Promise<HealthResult[]> {
  return Promise.all(ports.map((p) => checkHealth(p, opts)));
}
