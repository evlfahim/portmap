import { readFileSync, readdirSync, readlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';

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

export interface ScannerOptions {
  procRoot?: string; // default '/proc'
}

function hexToPort(hex: string): number {
  return parseInt(hex, 16);
}

function hexToAddress(hex: string, tcp6: boolean): string {
  if (!tcp6) {
    const h = hex.padStart(8, '0');
    const bytes = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2), 16));
    // little-endian: first byte is least significant
    return bytes.reverse().join('.');
  }
  const h = hex.padStart(32, '0');
  const raw: number[] = [];
  for (let i = 0; i < 32; i += 2) raw.push(parseInt(h.slice(i, i + 2), 16));
  // tcp6 local_address is 4 little-endian 32-bit words
  const net: number[] = [];
  for (let w = 0; w < 4; w++) {
    const b0 = raw[w * 4], b1 = raw[w * 4 + 1], b2 = raw[w * 4 + 2], b3 = raw[w * 4 + 3];
    const word = b0 | (b1 << 8) | (b2 << 16) | (b3 << 24);
    net.push(word & 0xff, (word >> 8) & 0xff, (word >> 16) & 0xff, (word >> 24) & 0xff);
  }
  // reverse each 4-byte group to get network order
  const netOrder: number[] = [];
  for (let w = 0; w < 4; w++) {
    netOrder.push(net[w * 4 + 3], net[w * 4 + 2], net[w * 4 + 1], net[w * 4 + 0]);
  }
  // compress IPv4-mapped
  const isV4Mapped = netOrder.slice(0, 10).every((b) => b === 0) && netOrder[10] === 0xff && netOrder[11] === 0xff;
  if (isV4Mapped) {
    return `::ffff:${netOrder[12]}.${netOrder[13]}.${netOrder[14]}.${netOrder[15]}`;
  }
  const groups: string[] = [];
  for (let i = 0; i < 16; i += 2) groups.push(((netOrder[i] << 8) | netOrder[i + 1]).toString(16));
  return groups.join(':');
}

interface TcpRow {
  localHex: string;
  localPortHex: string;
  st: string;
  inode: number;
}

function parseTcpTable(text: string): TcpRow[] {
  const rows: TcpRow[] = [];
  const lines = text.split('\n').slice(1);
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 10) continue;
    const local = parts[1];
    const rem = parts[2];
    const st = parts[3];
    const inode = parseInt(parts[9], 10);
    if (!local || !st) continue;
    const [localHex, localPortHex] = local.split(':');
    if (!localPortHex) continue;
    rows.push({ localHex, localPortHex, st, inode: isNaN(inode) ? 0 : inode });
  }
  return rows;
}

function parseListening(text: string, tcp6: boolean): Array<{ port: number; address: string; inode: number }> {
  const out: Array<{ port: number; address: string; inode: number }> = [];
  for (const row of parseTcpTable(text)) {
    if (row.st !== '0A') continue; // LISTEN
    const port = hexToPort(row.localPortHex);
    if (!port) continue;
    out.push({ port, address: hexToAddress(row.localHex, tcp6), inode: row.inode });
  }
  return out;
}

function pidForInode(procRoot: string, inode: number): number | undefined {
  if (!inode) return undefined;
  let pids: string[];
  try {
    pids = readdirSync(procRoot).filter((d) => /^\d+$/.test(d));
  } catch {
    return undefined;
  }
  for (const pid of pids) {
    const fdDir = join(procRoot, pid, 'fd');
    let fds: string[];
    try {
      fds = readdirSync(fdDir);
    } catch {
      continue;
    }
    for (const fd of fds) {
      let link: string;
      try {
        link = readlinkSync(join(fdDir, fd));
      } catch {
        continue;
      }
      const m = /^socket:\[(\d+)\]$/.exec(link);
      if (m && parseInt(m[1], 10) === inode) return parseInt(pid, 10);
    }
  }
  return undefined;
}

function readCmdline(procRoot: string, pid: number): string | undefined {
  try {
    const raw = readFileSync(join(procRoot, String(pid), 'cmdline'), 'utf8');
    const parts = raw.split('\0').filter(Boolean);
    return parts.length ? parts.join(' ') : undefined;
  } catch {
    return undefined;
  }
}

function readParent(procRoot: string, pid: number): { parentPid?: number; parentCommand?: string } {
  try {
    const raw = readFileSync(join(procRoot, String(pid), 'stat'), 'utf8');
    const close = raw.lastIndexOf(')');
    if (close < 0) return {};
    const rest = raw.slice(close + 2).split(' ');
    // rest[0]=state, rest[1]=ppid
    const parentPid = parseInt(rest[1], 10);
    if (isNaN(parentPid)) return {};
    return { parentPid, parentCommand: readCmdline(procRoot, parentPid) };
  } catch {
    return {};
  }
}

function readCwd(procRoot: string, pid: number): string | undefined {
  try {
    return readlinkSync(join(procRoot, String(pid), 'cwd'));
  } catch {
    return undefined;
  }
}

export function scanPorts(opts: ScannerOptions = {}): PortEntry[] {
  const procRoot = opts.procRoot ?? '/proc';
  const entries: PortEntry[] = [];
  const seen = new Set<string>();

  const tcpPath = join(procRoot, 'net', 'tcp');
  const tcp6Path = join(procRoot, 'net', 'tcp6');

  let tcpText = '';
  let tcp6Text = '';
  try { tcpText = readFileSync(tcpPath, 'utf8'); } catch { /* ignore */ }
  try { tcp6Text = readFileSync(tcp6Path, 'utf8'); } catch { /* ignore */ }

  const rows = [
    ...parseListening(tcpText, false).map((r) => ({ ...r, protocol: 'tcp' as const })),
    ...parseListening(tcp6Text, true).map((r) => ({ ...r, protocol: 'tcp6' as const })),
  ];

  for (const row of rows) {
    const key = `${row.protocol}:${row.port}:${row.address}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const pid = pidForInode(procRoot, row.inode);
    const parent = pid ? readParent(procRoot, pid) : {};
    entries.push({
      port: row.port,
      protocol: row.protocol,
      address: row.address,
      pid,
      command: pid ? readCmdline(procRoot, pid) : undefined,
      cwd: pid ? readCwd(procRoot, pid) : undefined,
      parentPid: parent.parentPid,
      parentCommand: parent.parentCommand,
    });
  }

  entries.sort((a, b) => a.port - b.port);
  return entries;
}
