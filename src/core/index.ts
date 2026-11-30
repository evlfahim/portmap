export const CORE_VERSION = '0.1.0';

export interface PortEntry {
  port: number;
  pid?: number;
  command?: string;
  cwd?: string;
  protocol: 'tcp' | 'tcp6';
  address?: string;
}

export { scanPorts } from './scanner.js';
export type { ScannerOptions } from './scanner.js';

export function placeholder(): string {
  return 'portmap core';
}
