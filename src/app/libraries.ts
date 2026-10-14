/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Library catalogue, offline availability and library packs (OFF 03,
// PKG 01, PKG 05, PKG 09). Files for a package come from the bundled offline
// set, from this browser's storage (downloaded earlier or imported from a
// pack), or from PyPI when online. Every file is checked against the hash
// recorded in the catalogue before it is used.

import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import {
  boardLibraries,
  catalogue,
  connection,
  consoleModel,
  localStore,
  offlineStatus,
  storedLibraries,
} from './state';
import { entryKey, validateCatalogue, type Catalogue, type CatalogueEntry } from '../packages/catalogue';
import { applyRecipe } from '../packages/extract';
import { sha256Hex } from '../transport/bytes';
import { readManifest, scanPackages } from '../packages/installer';
import { isSafeArchivePath } from '../project/archive';
import { t } from '../i18n';

export interface StoredLibrary {
  id: string;
  version: string;
  files: Record<string, Uint8Array>;
  source: 'download' | 'pack';
  storedAt: string;
}

export class LibraryUnavailable extends Error {
  constructor(
    public readonly reason: 'offline' | 'download-failed' | 'hash-mismatch' | 'not-found',
    message: string,
  ) {
    super(message);
    this.name = 'LibraryUnavailable';
  }
}

export async function loadCatalogue(): Promise<Catalogue | null> {
  try {
    const res = await fetch('libraries/catalogue.json');
    if (!res.ok) throw new Error(String(res.status));
    const c = validateCatalogue(await res.json());
    catalogue.value = c;
    await refreshStoredLibraries();
    return c;
  } catch {
    catalogue.value = null;
    return null;
  }
}

export async function refreshStoredLibraries(): Promise<void> {
  const list = await localStore.listLibraries<StoredLibrary>().catch(() => [] as StoredLibrary[]);
  storedLibraries.value = new Set(list.map((l) => `${l.id}@${l.version}`));
}

export type Availability = 'offline' | 'bundled' | 'stored' | 'online';

/** Where a package can come from right now (OFF 03). */
export function availability(entry: CatalogueEntry): Availability {
  if (entry.bundled) return offlineStatus.value.state === 'ready' ? 'offline' : 'bundled';
  if (storedLibraries.value.has(entryKey(entry))) return 'stored';
  return 'online';
}

async function verify(entry: CatalogueEntry, files: Map<string, Uint8Array>): Promise<void> {
  for (const f of entry.files) {
    const bytes = files.get(f.to);
    if (!bytes || (await sha256Hex(bytes)) !== f.sha256) {
      throw new LibraryUnavailable('hash-mismatch', `${entry.name}: ${f.to} does not match the catalogue`);
    }
  }
}

/** Get the verified runtime files for a package. */
export async function packageFiles(entry: CatalogueEntry): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  if (entry.bundled && entry.assetBase) {
    for (const f of entry.files) {
      const res = await fetch(entry.assetBase + f.to.replace(/^\//, ''));
      if (!res.ok) throw new LibraryUnavailable('not-found', `${entry.name}: ${f.to} is missing`);
      files.set(f.to, new Uint8Array(await res.arrayBuffer()));
    }
    await verify(entry, files);
    return files;
  }
  const stored = await localStore.getLibrary<StoredLibrary>(entryKey(entry));
  if (stored) {
    for (const [to, bytes] of Object.entries(stored.files)) files.set(to, bytes);
    await verify(entry, files);
    return files;
  }
  return downloadPackage(entry);
}

/** Download from PyPI, check the distribution hash, extract with the recipe. */
export async function downloadPackage(entry: CatalogueEntry): Promise<Map<string, Uint8Array>> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new LibraryUnavailable('offline', `${entry.name} is not available offline`);
  }
  let data: Uint8Array;
  try {
    const res = await fetch(entry.source.url, { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    data = new Uint8Array(await res.arrayBuffer());
  } catch (err) {
    throw new LibraryUnavailable('download-failed', `${entry.name}: ${String((err as Error)?.message ?? err)}`);
  }
  if ((await sha256Hex(data)) !== entry.source.sha256) {
    throw new LibraryUnavailable('hash-mismatch', `${entry.name}: the download does not match the catalogue`);
  }
  const files = applyRecipe(entry.source.filename, data, entry.files);
  await verify(entry, files);
  await storeLibrary(entry, files, 'download');
  return files;
}

async function storeLibrary(entry: CatalogueEntry, files: Map<string, Uint8Array>, source: StoredLibrary['source']): Promise<void> {
  const record: StoredLibrary = {
    id: entry.id,
    version: entry.version,
    files: Object.fromEntries(files),
    source,
    storedAt: new Date().toISOString(),
  };
  await localStore.putLibrary(entryKey(entry), record);
  await refreshStoredLibraries();
}

export async function forgetStoredLibrary(entry: CatalogueEntry): Promise<void> {
  await localStore.deleteLibrary(entryKey(entry));
  await refreshStoredLibraries();
}

// ---------------------------------------------------------------- library packs

const PACK_FORMAT = 1;

/** A zip of approved packages that can be carried to another computer. */
export async function exportPack(entries: CatalogueEntry[]): Promise<Uint8Array> {
  const zip: Record<string, Uint8Array> = {};
  const meta = { format: PACK_FORMAT, created: new Date().toISOString(), packages: [] as unknown[] };
  for (const entry of entries) {
    const files = await packageFiles(entry);
    meta.packages.push({ id: entry.id, version: entry.version, files: entry.files.map((f) => ({ to: f.to, sha256: f.sha256, size: f.size })) });
    for (const [to, bytes] of files) zip[`files/${entry.id}-${entry.version}${to}`] = bytes;
  }
  zip['pack.json'] = strToU8(JSON.stringify(meta, null, 2));
  return zipSync(zip, { level: 6 });
}

export interface PackImportResult {
  imported: string[];
  /** Packages left out, each with the key of a whole sentence that says why. */
  skipped: { name: string; key: string }[];
}

/**
 * Import a library pack. Only packages that exactly match an approved
 * catalogue entry (id, version and every file hash) are accepted.
 */
export async function importPack(data: Uint8Array): Promise<PackImportResult> {
  const cat = catalogue.value;
  if (!cat) throw new Error(t('lib.pack.noCatalogue'));
  if (data.length > 8 * 1024 * 1024) throw new Error(t('lib.pack.tooLarge'));
  let files: Record<string, Uint8Array>;
  let total = 0;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        if (!isSafeArchivePath(f.name)) throw new Error(t('lib.pack.unsafe', { name: f.name }));
        total += f.originalSize;
        if (total > 16 * 1024 * 1024) throw new Error(t('lib.pack.tooLarge'));
        return !f.name.endsWith('/');
      },
    });
  } catch (err) {
    throw new Error((err as Error).message || t('lib.pack.invalid'));
  }
  const metaBytes = files['pack.json'];
  if (!metaBytes) throw new Error(t('lib.pack.invalid'));
  const meta = JSON.parse(strFromU8(metaBytes)) as { format: number; packages: { id: string; version: string }[] };
  if (meta.format !== PACK_FORMAT || !Array.isArray(meta.packages)) throw new Error(t('lib.pack.invalid'));
  const result: PackImportResult = { imported: [], skipped: [] };
  for (const p of meta.packages) {
    const entry = cat.packages.find((e) => e.id === p.id && e.version === p.version);
    const label = `${p.id} ${p.version}`;
    if (!entry) {
      result.skipped.push({ name: label, key: 'lib.pack.skipped.notApproved' });
      continue;
    }
    const map = new Map<string, Uint8Array>();
    for (const f of entry.files) {
      const bytes = files[`files/${entry.id}-${entry.version}${f.to}`];
      if (bytes) map.set(f.to, bytes);
    }
    try {
      await verify(entry, map);
    } catch {
      result.skipped.push({ name: label, key: 'lib.pack.skipped.hashMismatch' });
      continue;
    }
    if (!entry.bundled) await storeLibrary(entry, map, 'pack');
    result.imported.push(label);
  }
  return result;
}

// ---------------------------------------------------------------- board state

/** Scan the board for catalogue packages. Requires a connection. */
export async function refreshBoardLibraries(): Promise<void> {
  const cat = catalogue.value;
  if (!cat || !connection.isConnected.value || connection.state.value === 'running') return;
  try {
    const result = await connection.exclusive('op.lib.scan', async (ctx) => {
      const manifest = await readManifest(ctx.fs);
      const states = await scanPackages(ctx.fs, cat, manifest);
      return { manifest, states };
    });
    boardLibraries.value = result;
  } catch (err) {
    consoleModel.notice(t('lib.scanFailed', { message: (err as Error).message }), 'warning');
  }
}
