import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import type { PortEntry } from './scanner.js';

export interface ServiceBinding {
  name: string;
  port: number;
  pid?: number;
  command?: string;
  updatedAt: string;
}

export interface Store {
  services: Record<string, ServiceBinding>;
}

export function defaultStorePath(): string {
  return process.env.PORTMAP_FILE || join(homedir(), '.portmap.json');
}

export function loadStore(file?: string): Store {
  const path = file ?? defaultStorePath();
  try {
    const raw = readFileSync(path, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.services && typeof parsed.services === 'object') {
      return { services: parsed.services as Record<string, ServiceBinding> };
    }
    return { services: {} };
  } catch {
    return { services: {} };
  }
}

export function saveStore(store: Store, file?: string): void {
  const path = file ?? defaultStorePath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(store, null, 2) + '\n', 'utf8');
}

export function bindService(store: Store, name: string, entry: { port: number; pid?: number; command?: string }): ServiceBinding {
  const binding: ServiceBinding = {
    name,
    port: entry.port,
    pid: entry.pid,
    command: entry.command,
    updatedAt: new Date().toISOString(),
  };
  store.services[name] = binding;
  return binding;
}

export function unbindService(store: Store, name: string): boolean {
  if (!(name in store.services)) return false;
  delete store.services[name];
  return true;
}

export function getService(store: Store, name: string): ServiceBinding | undefined {
  return store.services[name];
}

/**
 * Auto-follow: for each binding, find a live entry matching the recorded pid
 * (or, if no pid recorded, the recorded port) and update the port/command.
 * Returns the list of names whose port changed.
 */
export function followBindings(store: Store, entries: PortEntry[]): string[] {
  const changed: string[] = [];
  for (const binding of Object.values(store.services)) {
    let match: PortEntry | undefined;
    if (binding.pid !== undefined) {
      match = entries.find((e) => e.pid === binding.pid);
    }
    if (!match) {
      match = entries.find((e) => e.port === binding.port);
    }
    if (!match) continue;
    if (match.port !== binding.port || match.pid !== binding.pid || match.command !== binding.command) {
      binding.port = match.port;
      binding.pid = match.pid;
      binding.command = match.command;
      binding.updatedAt = new Date().toISOString();
      changed.push(binding.name);
    }
  }
  return changed;
}

export function listServices(store: Store): ServiceBinding[] {
  return Object.values(store.services).sort((a, b) => a.name.localeCompare(b.name));
}
