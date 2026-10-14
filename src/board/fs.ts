/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Board filesystem operations over the raw REPL.
//
// Writes go to a temporary file first, are verified with SHA-256 on the
// board, and only then renamed over the destination. On littlefs a rename
// replaces the old file atomically, so an interrupted write leaves the old
// file intact plus a *.ide-tmp leftover that repair can clean up.

import type { RawRepl } from '../transport/repl';
import { fromBase64, pyStr, sha256Hex, toBase64 } from '../transport/bytes';
import { TransportError } from '../transport/errors';
import { execJson, execQuiet, wrap } from './protocol';

export const TEMP_SUFFIX = '.ide-tmp';

export interface BoardEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
}

export interface ProgressInfo {
  done: number;
  total: number;
}

export type ProgressFn = (p: ProgressInfo) => void;

// ---------------------------------------------------------------- paths

export function normalizePath(path: string): string {
  if (!path.startsWith('/')) path = '/' + path;
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') throw new TransportError('protocol', `Path may not contain "..": ${path}`);
    parts.push(part);
  }
  return '/' + parts.join('/');
}

export function isValidBoardPath(path: string): boolean {
  try {
    const p = normalizePath(path);
    // Printable characters only; littlefs names are limited to 255 bytes.
    return !/[\x00-\x1f\x7f\\]/.test(p) && p.split('/').every((s) => s.length <= 128) && p.length < 512;
  } catch {
    return false;
  }
}

export function joinPath(dir: string, name: string): string {
  return normalizePath(dir.replace(/\/+$/, '') + '/' + name);
}

export function dirname(path: string): string {
  const p = normalizePath(path);
  const i = p.lastIndexOf('/');
  return i <= 0 ? '/' : p.slice(0, i);
}

export function basename(path: string): string {
  const p = normalizePath(path);
  return p.slice(p.lastIndexOf('/') + 1);
}

function check(path: string): string {
  const p = normalizePath(path);
  if (!isValidBoardPath(p)) throw new TransportError('protocol', `Unsupported file name: ${path}`);
  return p;
}

// ---------------------------------------------------------------- operations

export class BoardFS {
  /** Raw bytes sent per write call. Base64 grows this by a third. */
  chunkSize = 3072;
  /** Write calls combined into one raw-paste transfer. */
  chunksPerExec = 4;

  constructor(
    private readonly repl: RawRepl,
    private readonly hasSha256 = true,
  ) {}

  async list(dir: string): Promise<BoardEntry[]> {
    const d = check(dir);
    const rows = await execJson<[string, number, number][]>(
      this.repl,
      wrap(`import os, json
r = []
for e in os.ilistdir(${pyStr(d)}):
    r.append((e[0], e[1], e[3] if len(e) > 3 else 0))
print('\\x1e' + json.dumps(r))`),
    );
    return rows
      .map(([name, type, size]) => ({ name, path: joinPath(d, name), isDir: (type & 0x4000) !== 0, size }))
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
  }

  /** Returns null if nothing exists at the path. */
  async stat(path: string): Promise<{ isDir: boolean; size: number } | null> {
    const p = check(path);
    const r = await execJson<[number, number] | null>(
      this.repl,
      wrap(`import os, json
try:
    s = os.stat(${pyStr(p)})
    print('\\x1e' + json.dumps([s[0], s[6]]))
except OSError:
    print('\\x1e' + 'null')`),
    );
    return r ? { isDir: (r[0] & 0x4000) !== 0, size: r[1] } : null;
  }

  /** Stat several paths at once. Missing paths map to null. */
  async statMany(paths: string[]): Promise<Record<string, { isDir: boolean; size: number } | null>> {
    if (paths.length === 0) return {};
    const list = paths.map(check);
    const r = await execJson<Record<string, [number, number] | null>>(
      this.repl,
      wrap(`import os, json
r = {}
for p in [${list.map(pyStr).join(', ')}]:
    try:
        s = os.stat(p)
        r[p] = [s[0], s[6]]
    except OSError:
        r[p] = None
print('\\x1e' + json.dumps(r))`),
    );
    const out: Record<string, { isDir: boolean; size: number } | null> = {};
    for (const p of list) out[p] = r[p] ? { isDir: (r[p]![0] & 0x4000) !== 0, size: r[p]![1] } : null;
    return out;
  }

  /** SHA-256 of a board file as hex, or null if it does not exist. */
  async hash(path: string): Promise<string | null> {
    const p = check(path);
    if (!this.hasSha256) {
      const data = await this.readOrNull(p);
      return data ? sha256Hex(data) : null;
    }
    const r = await execJson<string | null>(
      this.repl,
      wrap(`import hashlib, binascii, json
try:
    h = hashlib.sha256()
    b = bytearray(512)
    with open(${pyStr(p)}, 'rb') as f:
        while True:
            n = f.readinto(b)
            if not n:
                break
            h.update(b[:n] if n < 512 else b)
    print('\\x1e' + json.dumps(binascii.hexlify(h.digest()).decode()))
except OSError:
    print('\\x1e' + 'null')`),
      30000,
    );
    return r;
  }

  /** Hash several files in one round trip. Missing files map to null. */
  async hashMany(paths: string[]): Promise<Record<string, string | null>> {
    const out: Record<string, string | null> = {};
    if (!this.hasSha256) {
      for (const p of paths) out[normalizePath(p)] = await this.hash(p);
      return out;
    }
    if (paths.length === 0) return out;
    const list = paths.map(check);
    const r = await execJson<Record<string, string | null>>(
      this.repl,
      wrap(`import hashlib, binascii, json
r = {}
b = bytearray(512)
for p in [${list.map(pyStr).join(', ')}]:
    try:
        h = hashlib.sha256()
        with open(p, 'rb') as f:
            while True:
                n = f.readinto(b)
                if not n:
                    break
                h.update(b[:n] if n < 512 else b)
        r[p] = binascii.hexlify(h.digest()).decode()
    except OSError:
        r[p] = None
print('\\x1e' + json.dumps(r))`),
      60000,
    );
    for (const p of list) out[p] = r[p] ?? null;
    return out;
  }

  async read(path: string, onProgress?: ProgressFn): Promise<Uint8Array> {
    const data = await this.readOrNull(path, onProgress);
    if (!data) throw new TransportError('device-error', `File not found: ${path}`, 'ENOENT');
    return data;
  }

  private async readOrNull(path: string, onProgress?: ProgressFn): Promise<Uint8Array | null> {
    const p = check(path);
    const info = await this.stat(p);
    if (!info || info.isDir) return null;
    const { stdout } = await this.repl.exec(
      wrap(`import binascii
with open(${pyStr(p)}, 'rb') as f:
    while True:
        b = f.read(768)
        if not b:
            break
        print(binascii.b2a_base64(b).decode(), end='')`),
      30000,
      {
        onStdout: onProgress
          ? (() => {
              let received = 0;
              return (text: string) => {
                received += text.length;
                onProgress({ done: Math.min(info.size, Math.floor((received * 3) / 4)), total: info.size });
              };
            })()
          : undefined,
      },
    );
    const data = fromBase64(stdout);
    if (data.length !== info.size) {
      throw new TransportError('protocol', `Read ${data.length} of ${info.size} bytes from ${p}`);
    }
    return data;
  }

  /**
   * Write a file atomically and verify it. Parent folders are created.
   * Resolves only once the board copy matches `data`.
   */
  async write(path: string, data: Uint8Array, onProgress?: ProgressFn): Promise<void> {
    const p = check(path);
    const tmp = p + TEMP_SUFFIX;
    const expected = await sha256Hex(data);
    await this.mkdirs(dirname(p));
    await execQuiet(this.repl, `_ide_f = open(${pyStr(tmp)}, 'wb')\n_ide_w = _ide_f.write`);
    try {
      let offset = 0;
      onProgress?.({ done: 0, total: data.length });
      while (offset < data.length) {
        const lines: string[] = ['from binascii import a2b_base64 as _ide_a'];
        for (let i = 0; i < this.chunksPerExec && offset < data.length; i++) {
          const chunk = data.subarray(offset, offset + this.chunkSize);
          lines.push(`_ide_w(_ide_a('${toBase64(chunk)}'))`);
          offset += chunk.length;
        }
        await execQuiet(this.repl, lines.join('\n'), 20000);
        onProgress?.({ done: offset, total: data.length });
      }
      await execQuiet(this.repl, `_ide_f.close()\ndel _ide_f, _ide_w`);
    } catch (err) {
      // Best effort: close and remove the partial file if the board is still there.
      if (!this.repl.isLost) {
        await execQuiet(
          this.repl,
          `try:\n    _ide_f.close()\nexcept Exception:\n    pass\ntry:\n    import os\n    os.remove(${pyStr(tmp)})\nexcept Exception:\n    pass`,
        ).catch(() => undefined);
      }
      throw err;
    }
    const actual = await this.hash(tmp);
    if (actual !== expected) {
      await this.removeIfExists(tmp);
      throw new TransportError('protocol', `Verification failed for ${p}: the copy on the Pico does not match`);
    }
    await execQuiet(this.repl, `import os\nos.rename(${pyStr(tmp)}, ${pyStr(p)})`);
  }

  /** Create a folder and any missing parents. */
  async mkdirs(dir: string): Promise<void> {
    const d = check(dir);
    if (d === '/') return;
    await execQuiet(
      this.repl,
      wrap(`import os
p = ''
for s in ${pyStr(d)}.split('/')[1:]:
    p += '/' + s
    try:
        os.mkdir(p)
    except OSError as e:
        if e.args[0] != 17:
            raise`),
    );
  }

  async mkdir(dir: string): Promise<void> {
    const d = check(dir);
    await execQuiet(this.repl, `import os\nos.mkdir(${pyStr(d)})`);
  }

  async rename(from: string, to: string): Promise<void> {
    const a = check(from);
    const b = check(to);
    await execQuiet(this.repl, `import os\nos.rename(${pyStr(a)}, ${pyStr(b)})`);
  }

  async remove(path: string): Promise<void> {
    const p = check(path);
    await execQuiet(this.repl, `import os\nos.remove(${pyStr(p)})`);
  }

  async removeIfExists(path: string): Promise<boolean> {
    const p = check(path);
    return execJson<boolean>(
      this.repl,
      wrap(`import os
try:
    os.remove(${pyStr(p)})
    print('\\x1e' + 'true')
except OSError:
    print('\\x1e' + 'false')`),
    );
  }

  /** Remove a folder and everything inside it. */
  async removeTree(dir: string): Promise<void> {
    const d = check(dir);
    if (d === '/') throw new TransportError('protocol', 'Refusing to delete the whole Pico filesystem');
    await execQuiet(
      this.repl,
      wrap(`import os
def rm(p):
    for e in os.ilistdir(p):
        q = p + '/' + e[0]
        if e[1] & 0x4000:
            rm(q)
        else:
            os.remove(q)
    os.rmdir(p)
rm(${pyStr(d)})`),
      30000,
    );
  }

  /** Remove each folder in order if it is empty. Deepest folders should come first. */
  async removeEmptyDirs(dirs: string[]): Promise<void> {
    if (!dirs.length) return;
    await execQuiet(
      this.repl,
      wrap(`import os
for d in [${dirs.map(check).map(pyStr).join(', ')}]:
    try:
        if not list(os.ilistdir(d)):
            os.rmdir(d)
    except OSError:
        pass`),
    );
  }

  /** Total and free bytes on the board filesystem. */
  async space(): Promise<{ total: number; free: number }> {
    const r = await execJson<[number, number]>(
      this.repl,
      wrap(`import os\ns = os.statvfs('/')\nprint('\\x1e[%d, %d]' % (s[0] * s[2], s[0] * s[3]))`),
    );
    return { total: r[0], free: r[1] };
  }

  /** Find leftover temporary files from interrupted writes. */
  async findTempFiles(dir = '/'): Promise<string[]> {
    const d = check(dir);
    return execJson<string[]>(
      this.repl,
      wrap(`import os, json
r = []
def walk(p):
    for e in os.ilistdir(p):
        q = (p if p != '/' else '') + '/' + e[0]
        if e[1] & 0x4000:
            walk(q)
        elif e[0].endswith(${pyStr(TEMP_SUFFIX)}):
            r.append(q)
walk(${pyStr(d)})
print('\\x1e' + json.dumps(r))`),
      30000,
    );
  }
}
