import { describe, it, expect } from 'vitest';
import { scanPorts } from '../src/core/scanner.js';

const PROC = new URL('./fixtures/proc', import.meta.url).pathname;

describe('scanPorts', () => {
  it('lists listening TCP ports from /proc/net/tcp', () => {
    const entries = scanPorts({ procRoot: PROC });
    const ports = entries.map((e) => e.port);
    expect(ports).toContain(3000);
    expect(ports).toContain(8080);
  });

  it('maps inode to pid, command and cwd', () => {
    const entries = scanPorts({ procRoot: PROC });
    const p3000 = entries.find((e) => e.port === 3000 && e.protocol === 'tcp');
    expect(p3000?.pid).toBe(1234);
    expect(p3000?.command).toBe('node server.js');
    expect(p3000?.cwd).toBe('/work/app');
  });

  it('maps tcp6 listeners too', () => {
    const entries = scanPorts({ procRoot: PROC });
    const tcp6 = entries.filter((e) => e.protocol === 'tcp6');
    expect(tcp6.length).toBeGreaterThan(0);
    expect(tcp6[0].port).toBe(8080);
    expect(tcp6[0].pid).toBe(9999);
    expect(tcp6[0].command).toBe('node vite');
  });

  it('skips non-listening rows', () => {
    const entries = scanPorts({ procRoot: PROC });
    // 8081 is in state 01 (ESTABLISHED), not 0A (LISTEN)
    expect(entries.find((e) => e.port === 8081)).toBeUndefined();
  });

  it('returns empty array when proc root is missing', () => {
    expect(scanPorts({ procRoot: '/nonexistent-proc-root' })).toEqual([]);
  });
});

describe('parent process', () => {
  it('shows parent pid and command', () => {
    const entries = scanPorts({ procRoot: PROC });
    const p3000 = entries.find((e) => e.port === 3000 && e.protocol === 'tcp');
    expect(p3000?.parentPid).toBe(100);
    expect(p3000?.parentCommand).toBe('parent-shell');
  });
});
