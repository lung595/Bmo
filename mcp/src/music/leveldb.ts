// Reading an Electron app's localStorage (Chromium keeps it in a LevelDB folder): the newest value of a key, from
// the tables (.ldb, Snappy blocks) and the write-ahead log (.log). Read-only, and only what Feishin needs: its
// remote control's port and login, which it keeps there. A file that does not parse is skipped.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function varint(b: Buffer, p: number): [number, number] {
  let v = 0,
    m = 1;
  for (;;) {
    if (p >= b.length) throw new Error('truncated');
    const x = b[p++];
    v += (x & 0x7f) * m;
    if (x < 0x80) return [v, p];
    m *= 128;
  }
}

// Snappy's raw format: the length, then literals and copies of what came before
export function unsnappy(b: Buffer): Buffer {
  let [n, p] = varint(b, 0);
  const out = Buffer.alloc(n);
  let o = 0;
  while (p < b.length) {
    const t = b[p++];
    let len: number, off: number;
    if ((t & 3) === 0) {
      len = t >> 2;
      if (len >= 60) {
        const k = len - 59;
        len = b.readUIntLE(p, k);
        p += k;
      }
      len++;
      b.copy(out, o, p, p + len);
      p += len;
      o += len;
      continue;
    }
    if ((t & 3) === 1) {
      len = ((t >> 2) & 7) + 4;
      off = ((t >> 5) << 8) | b[p++];
    } else if ((t & 3) === 2) {
      len = (t >> 2) + 1;
      off = b.readUInt16LE(p);
      p += 2;
    } else {
      len = (t >> 2) + 1;
      off = b.readUInt32LE(p);
      p += 4;
    }
    if (!off || off > o) throw new Error('bad snappy copy');
    for (let i = 0; i < len; i++, o++) out[o] = out[o - off];
  }
  if (o !== n) throw new Error('bad snappy length');
  n = o;
  return out;
}

type Entry = { key: Buffer; seq: number; value: Buffer | null };

// One block of a table: its entries, keys rebuilt from their shared prefixes
function blockEntries(raw: Buffer, type: number): [Buffer, Buffer][] {
  const b = type === 1 ? unsnappy(raw) : raw;
  const restarts = b.readUInt32LE(b.length - 4);
  const end = b.length - 4 - 4 * restarts;
  const out: [Buffer, Buffer][] = [];
  let p = 0,
    last = Buffer.alloc(0);
  while (p < end) {
    let shared: number, rest: number, vlen: number;
    [shared, p] = varint(b, p);
    [rest, p] = varint(b, p);
    [vlen, p] = varint(b, p);
    const key = Buffer.concat([last.subarray(0, shared), b.subarray(p, p + rest)]);
    p += rest;
    out.push([key, b.subarray(p, p + vlen)]);
    p += vlen;
    last = key;
  }
  return out;
}

function tableEntries(f: Buffer): Entry[] {
  const foot = f.length - 48;
  let [, p] = varint(f, foot); // the metaindex handle
  [, p] = varint(f, p);
  let io: number, is: number;
  [io, p] = varint(f, p);
  [is, p] = varint(f, p);
  const out: Entry[] = [];
  for (const [, h] of blockEntries(f.subarray(io, io + is), f[io + is])) {
    const [o, q] = varint(h, 0);
    const [s] = varint(h, q);
    for (const [ik, v] of blockEntries(f.subarray(o, o + s), f[o + s])) {
      const tag = ik.readBigUInt64LE(ik.length - 8);
      out.push({ key: ik.subarray(0, ik.length - 8), seq: Number(tag >> 8n), value: (tag & 0xffn) === 1n ? v : null });
    }
  }
  return out;
}

// The log: 32 KiB blocks of records (full, or first, middle and last pieces), each a write batch
function logEntries(f: Buffer): Entry[] {
  const out: Entry[] = [];
  let p = 0,
    batch: Buffer[] = [];
  while (p + 7 <= f.length) {
    const left = 32768 - (p % 32768);
    if (left < 7) {
      p += left;
      continue;
    }
    const len = f.readUInt16LE(p + 4),
      type = f[p + 6];
    if (p + 7 + len > f.length) break; // a record still being written, or torn by a crash
    const data = f.subarray(p + 7, p + 7 + len);
    p += 7 + len;
    if (type === 0) continue;
    if (type === 1 || type === 2) batch = [data];
    else batch.push(data);
    if (type !== 1 && type !== 4) continue;
    const b = Buffer.concat(batch);
    let seq = Number(b.readBigUInt64LE(0));
    const count = b.readUInt32LE(8);
    let q = 12;
    for (let i = 0; i < count && q < b.length; i++, seq++) {
      const kind = b[q++];
      let kl: number, vl: number;
      [kl, q] = varint(b, q);
      const key = b.subarray(q, q + kl);
      q += kl;
      if (kind === 1) {
        [vl, q] = varint(b, q);
        out.push({ key, seq, value: b.subarray(q, q + vl) });
        q += vl;
      } else out.push({ key, seq, value: null });
    }
  }
  return out;
}

// The newest value of a localStorage key (any origin), as text; null when absent or deleted
export function localStorageItem(dir: string, name: string): string | null {
  const want = Buffer.from('\x00\x01' + name, 'latin1');
  let best: Entry | null = null;
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return null;
  }
  for (const f of files) {
    if (!/\.(ldb|log)$/.test(f)) continue;
    let es: Entry[];
    try {
      const b = readFileSync(join(dir, f));
      es = f.endsWith('.log') ? logEntries(b) : tableEntries(b);
    } catch {
      continue;
    }
    for (const e of es)
      if (e.key[0] === 0x5f && e.key.subarray(-want.length).equals(want) && (!best || e.seq > best.seq)) best = e;
  }
  const v = best?.value;
  if (!v?.length) return null;
  // Chromium's first byte: 1 Latin-1, 0 UTF-16
  return v[0] === 1 ? v.subarray(1).toString('latin1') : v.subarray(1).toString('utf16le');
}
