import { spawn } from 'node:child_process';
import { platform } from 'node:os';

export interface OpenOptions {
  host?: string;
  open?: (url: string) => void; // injectable for tests
}

function defaultOpen(url: string): void {
  const p = platform();
  const cmd = p === 'darwin' ? 'open' : p === 'win32' ? 'cmd' : 'xdg-open';
  const args = p === 'win32' ? ['/c', 'start', '', url] : [url];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.unref();
}

export function serviceUrl(port: number, host = '127.0.0.1'): string {
  return `http://${host}:${port}/`;
}

export function openService(port: number, opts: OpenOptions = {}): string {
  const url = serviceUrl(port, opts.host);
  (opts.open ?? defaultOpen)(url);
  return url;
}
