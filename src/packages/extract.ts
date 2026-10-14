/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Extract files from Python distributions (wheels are zip files, sdists are
// tar.gz files) without running anything (PKG 03). Used both by the build
// tool and by the browser for online downloads, so a recipe always produces
// the same files.

import { unzipSync, gunzipSync } from 'fflate';

export const DIST_LIMITS = {
  /** Largest distribution file accepted. */
  archiveBytes: 4 * 1024 * 1024,
  /** Largest total size of the files a recipe may extract. */
  extractedBytes: 2 * 1024 * 1024,
};

export class ExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExtractError';
  }
}

/** Native code cannot run on MicroPython and is always rejected. */
export const NATIVE_EXTENSIONS = /\.(so|pyd|dll|dylib|a|lib|o|exe)$/i;

/**
 * Read selected members of a distribution. `want` decides which member
 * names to keep. Throws on unsafe names or oversized content.
 */
export function readDistribution(
  filename: string,
  data: Uint8Array,
  want: (name: string) => boolean,
): Record<string, Uint8Array> {
  if (data.length > DIST_LIMITS.archiveBytes) throw new ExtractError(`${filename} is too large`);
  if (/\.(whl|zip)$/i.test(filename)) return readZip(data, want);
  if (/\.(tar\.gz|tgz)$/i.test(filename)) return readTar(gunzipSync(data), want);
  throw new ExtractError(`Unsupported distribution type: ${filename}`);
}

function safeMember(name: string): boolean {
  return !!name && !name.startsWith('/') && !name.includes('\\') && !name.split('/').includes('..');
}

function readZip(data: Uint8Array, want: (name: string) => boolean): Record<string, Uint8Array> {
  let total = 0;
  return unzipSync(data, {
    filter: (f) => {
      if (f.name.endsWith('/') || !safeMember(f.name) || !want(f.name)) return false;
      total += f.originalSize;
      if (total > DIST_LIMITS.extractedBytes) throw new ExtractError('Distribution expands too much');
      return true;
    },
  });
}

/** Minimal ustar reader: regular files only. */
function readTar(data: Uint8Array, want: (name: string) => boolean): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  const text = (a: number, b: number) => {
    let s = '';
    for (let i = a; i < b && data[i]; i++) s += String.fromCharCode(data[i]);
    return s;
  };
  let offset = 0;
  let total = 0;
  let longName: string | null = null;
  while (offset + 512 <= data.length) {
    if (data[offset] === 0) break;
    let name = text(offset, offset + 100);
    const size = parseInt(text(offset + 124, offset + 136).trim() || '0', 8);
    const type = String.fromCharCode(data[offset + 156] || 0x30);
    const prefix = text(offset + 345, offset + 500);
    if (prefix) name = `${prefix}/${name}`;
    if (longName) {
      name = longName;
      longName = null;
    }
    const start = offset + 512;
    if (!Number.isFinite(size) || size < 0 || start + size > data.length) throw new ExtractError('Damaged archive');
    if (type === 'L') {
      longName = new TextDecoder().decode(data.subarray(start, start + size)).replace(/\0+$/, '');
    } else if ((type === '0' || type === '\0') && safeMember(name) && want(name)) {
      total += size;
      if (total > DIST_LIMITS.extractedBytes) throw new ExtractError('Distribution expands too much');
      out[name] = data.slice(start, start + size);
    }
    offset = start + Math.ceil(size / 512) * 512;
  }
  return out;
}

export interface RecipeFile {
  /** Member name inside the distribution. */
  from: string;
  /** Destination on the board, for example /lib/picozero/__init__.py. */
  to: string;
  sha256?: string;
  size?: number;
}

/** Apply a recipe: pick only the listed runtime files. */
export function applyRecipe(filename: string, data: Uint8Array, files: RecipeFile[]): Map<string, Uint8Array> {
  for (const f of files) {
    if (NATIVE_EXTENSIONS.test(f.from) || NATIVE_EXTENSIONS.test(f.to)) {
      throw new ExtractError(`Native code is not supported on MicroPython: ${f.from}`);
    }
  }
  const wanted = new Set(files.map((f) => f.from));
  const members = readDistribution(filename, data, (name) => wanted.has(name));
  const out = new Map<string, Uint8Array>();
  for (const f of files) {
    const bytes = members[f.from];
    if (!bytes) throw new ExtractError(`${f.from} is missing from ${filename}`);
    out.set(f.to, bytes);
  }
  return out;
}
