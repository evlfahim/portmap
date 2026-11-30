import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  loadStore, saveStore, bindService, unbindService, getService,
  followBindings, listServices, defaultStorePath,
} from '../src/core/store.js';
import type { PortEntry } from '../src/core/scanner.js';

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'portmap-store-'));
  file = join(dir, 'store.json');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('store load/save', () => {
  it('returns empty store when file missing', () => {
    const s = loadStore(file);
    expect(s.services).toEqual({});
  });

  it('round-trips bindings', () => {
    const s = loadStore(file);
    bindService(s, 'api', { port: 3000, pid: 123, command: 'node server.js' });
    saveStore(s, file);
    const loaded = loadStore(file);
    expect(loaded.services.api.port).toBe(3000);
    expect(loaded.services.api.pid).toBe(123);
    expect(loaded.services.api.command).toBe('node server.js');
    expect(loaded.services.api.updatedAt).toBeTruthy();
  });

  it('handles corrupt JSON gracefully', () => {
    writeFileSync(file, 'not json{');
    expect(loadStore(file).services).toEqual({});
  });

  it('defaultStorePath respects PORTMAP_FILE', () => {
    const old = process.env.PORTMAP_FILE;
    process.env.PORTMAP_FILE = '/tmp/custom-portmap.json';
    try {
      expect(defaultStorePath()).toBe('/tmp/custom-portmap.json');
    } finally {
      if (old === undefined) delete process.env.PORTMAP_FILE;
      else process.env.PORTMAP_FILE = old;
    }
  });
});

describe('bind/unbind/get', () => {
  it('binds and gets a service', () => {
    const s = loadStore(file);
    bindService(s, 'web', { port: 8080 });
    expect(getService(s, 'web')?.port).toBe(8080);
  });

  it('unbinds a service', () => {
    const s = loadStore(file);
    bindService(s, 'web', { port: 8080 });
    expect(unbindService(s, 'web')).toBe(true);
    expect(getService(s, 'web')).toBeUndefined();
    expect(unbindService(s, 'web')).toBe(false);
  });

  it('listServices sorts by name', () => {
    const s = loadStore(file);
    bindService(s, 'zeta', { port: 1 });
    bindService(s, 'alpha', { port: 2 });
    expect(listServices(s).map((x) => x.name)).toEqual(['alpha', 'zeta']);
  });
});

describe('followBindings', () => {
  const entry = (port: number, pid?: number, command?: string): PortEntry => ({
    port, pid, command, protocol: 'tcp',
  });

  it('follows a port change by pid', () => {
    const s = loadStore(file);
    bindService(s, 'api', { port: 3000, pid: 42, command: 'node server.js' });
    const changed = followBindings(s, [entry(4000, 42, 'node server.js')]);
    expect(changed).toEqual(['api']);
    expect(s.services.api.port).toBe(4000);
  });

  it('falls back to port match when pid unknown', () => {
    const s = loadStore(file);
    bindService(s, 'api', { port: 3000 });
    const changed = followBindings(s, [entry(3000, 99, 'node server.js')]);
    expect(changed).toEqual(['api']); // pid/command added
    expect(s.services.api.pid).toBe(99);
  });

  it('leaves binding unchanged when no match', () => {
    const s = loadStore(file);
    bindService(s, 'api', { port: 3000, pid: 42 });
    const changed = followBindings(s, [entry(9999, 1)]);
    expect(changed).toEqual([]);
    expect(s.services.api.port).toBe(3000);
  });

  it('does not report change when nothing changed', () => {
    const s = loadStore(file);
    bindService(s, 'api', { port: 3000, pid: 42, command: 'node server.js' });
    const changed = followBindings(s, [entry(3000, 42, 'node server.js')]);
    expect(changed).toEqual([]);
  });
});
