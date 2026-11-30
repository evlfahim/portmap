export const CORE_VERSION = '0.1.0';

export interface PortEntry {
  port: number;
  pid?: number;
  command?: string;
  cwd?: string;
  parentPid?: number;
  parentCommand?: string;
  protocol: 'tcp' | 'tcp6';
  address?: string;
}

export { scanPorts } from './scanner.js';
export { checkHealth, checkHealthAll, probeTcp, probeHttp } from './health.js';
export type { HealthResult, HealthStatus, HealthOptions } from './health.js';
export type { ScannerOptions } from './scanner.js';

export { openService, serviceUrl } from './open.js';
export type { OpenOptions } from './open.js';

export { loadStore, saveStore, bindService, unbindService, getService, followBindings, listServices, defaultStorePath } from './store.js';
export type { Store, ServiceBinding } from './store.js';

export function placeholder(): string {
  return 'portmap core';
}
