export const CORE_VERSION = '0.1.0';

export interface PortEntry {
  port: number;
  pid?: number;
  command?: string;
  cwd?: string;
}

export function placeholder(): string {
  return 'portmap core';
}
