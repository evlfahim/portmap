import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist', 'cli.js');

let dir: string;
let storeFile: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'portmap-cli-'));
  storeFile = join(dir, 'store.json');
  env = { ...process.env, PORTMAP_FILE: storeFile };
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function runCli(args: string[]): { stdout: string; stderr: string; code: number } {
  try {
    const stdout = execFileSync(process.execPath, [cli, ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { stdout, stderr: '', code: 0 };
  } catch (e: any) {
    return { stdout: e.stdout ?? '', stderr: e.stderr ?? '', code: e.status ?? 1 };
  }
}

describe('portmap run fast-exit regression', () => {
  it('exits 0 when the child exits before the port-wait loop ends', () => {
    const { stdout, stderr, code } = runCli(['run', 't', '--', process.execPath, '-e', 'setTimeout(()=>{},1500)']);
    expect(code).toBe(0);
    expect(stderr + stdout).not.toMatch(/unsettled top-level await/i);
  }, 30000);
});

describe('list/get parent output', () => {
  it('list and get print parent pid/command for a live service', async () => {
    // start a long-lived child that listens on a port
    const child = spawn(process.execPath, ['-e', `
      const http = require('http');
      const srv = http.createServer((q,s)=>s.end('ok'));
      srv.listen(0, '127.0.0.1', () => console.log('PORT=' + srv.address().port));
    `], { stdio: ['ignore', 'pipe', 'inherit'] });
    try {
      const port = await new Promise<number>((resolve, reject) => {
        let buf = '';
        child.stdout!.on('data', (d) => {
          buf += d;
          const m = buf.match(/PORT=(\d+)/);
          if (m) resolve(parseInt(m[1], 10));
        });
        child.on('exit', () => reject(new Error('child exited early: ' + buf)));
        setTimeout(() => reject(new Error('timeout waiting for port: ' + buf)), 10000);
      });
      const bind = runCli(['bind', 'svc', String(port)]);
      expect(bind.code).toBe(0);

      const list = runCli(['list']);
      expect(list.code).toBe(0);
      const line = list.stdout.split('\n').find((l) => l.includes(`:${port}`));
      expect(line).toBeTruthy();
      expect(line).toMatch(/\(parent pid=\d+/);

      const get = runCli(['get', 'svc']);
      expect(get.code).toBe(0);
      expect(get.stdout).toMatch(/parent:\s+pid=\d+/);
    } finally {
      child.kill('SIGKILL');
    }
  }, 30000);
});
