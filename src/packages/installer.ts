/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Installing IDE-managed libraries on the Pico (PKG 04, PKG 06, PKG 07).
//
// The board keeps a manifest of the packages and files the IDE installed, so
// the IDE only ever replaces or removes files it owns. Every check (board,
// firmware, dependencies, file conflicts, free space) happens before the
// first write, and each file is written atomically and verified.

import type { BoardFS } from '../board/fs';
import type { BoardInfo } from '../board/identify';
import { compareVersions } from '../board/identify';
import type { BoardProfileId } from '../board/profiles';
import { utf8, decodeUtf8 } from '../transport/bytes';
import { entryKey, type Catalogue, type CatalogueEntry } from './catalogue';

export const MANIFEST_PATH = '/lib/.pico-ide-packages.json';
const SPACE_MARGIN = 16 * 1024;

export interface ManifestPackage {
  version: string;
  /** Board path -> SHA-256 of the file the IDE wrote. */
  files: Record<string, string>;
  state: 'installing' | 'installed' | 'removing';
  updatedAt: string;
}

export interface BoardManifest {
  format: 1;
  packages: Record<string, ManifestPackage>;
}

export type PackageStatus =
  | 'installed' // all files present and match this version
  | 'not-installed'
  | 'partial' // an install did not finish
  | 'modified' // IDE-installed files were changed on the board
  | 'other-version' // a different version (IDE-managed or not) is present
  | 'foreign'; // files with these names exist but were not installed by the IDE

export interface PackageState {
  id: string;
  status: PackageStatus;
  /** Installed version according to the manifest or the files. */
  installedVersion?: string;
  managed: boolean;
  /** Files elsewhere that would be imported instead, e.g. /picozero.py. */
  shadows: string[];
}

export async function readManifest(fs: BoardFS): Promise<BoardManifest> {
  const info = await fs.stat(MANIFEST_PATH);
  if (!info) return { format: 1, packages: {} };
  try {
    const parsed = JSON.parse(decodeUtf8(await fs.read(MANIFEST_PATH))) as BoardManifest;
    if (parsed?.format === 1 && parsed.packages && typeof parsed.packages === 'object') return parsed;
  } catch {
    // A damaged manifest is treated as empty; files are then reported as foreign.
  }
  return { format: 1, packages: {} };
}

export async function writeManifest(fs: BoardFS, manifest: BoardManifest): Promise<void> {
  await fs.write(MANIFEST_PATH, utf8(JSON.stringify(manifest, null, 1) + '\n'));
}

/** Check which catalogue packages are on the board and in what state. */
export async function scanPackages(fs: BoardFS, catalogue: Catalogue, manifest: BoardManifest): Promise<PackageState[]> {
  const paths = new Set<string>();
  for (const p of catalogue.packages) for (const f of p.files) paths.add(f.to);
  for (const m of Object.values(manifest.packages)) for (const path of Object.keys(m.files)) paths.add(path);
  const hashes = await fs.hashMany([...paths]);
  const shadows = await findShadows(fs, catalogue);
  return catalogue.packages.map((entry) => {
    const managed = manifest.packages[entry.id];
    const present = entry.files.filter((f) => hashes[f.to] !== null);
    const matching = entry.files.filter((f) => hashes[f.to] === f.sha256);
    let status: PackageStatus;
    let installedVersion: string | undefined;
    if (managed?.state === 'installing' || managed?.state === 'removing') {
      status = 'partial';
      installedVersion = managed.version;
    } else if (matching.length === entry.files.length) {
      status = 'installed';
      installedVersion = entry.version;
    } else if (managed && managed.version !== entry.version) {
      status = 'other-version';
      installedVersion = managed.version;
    } else if (managed) {
      const missing = Object.keys(managed.files).some((p) => hashes[p] === null);
      status = missing ? 'partial' : 'modified';
      installedVersion = managed.version;
    } else if (present.length > 0) {
      status = 'foreign';
    } else {
      status = 'not-installed';
    }
    return { id: entry.id, status, installedVersion, managed: !!managed, shadows: shadows[entry.id] ?? [] };
  });
}

/** Modules at the root or as single files that would be imported first. */
async function findShadows(fs: BoardFS, catalogue: Catalogue): Promise<Record<string, string[]>> {
  const candidates: Record<string, string[]> = {};
  const all: string[] = [];
  for (const p of catalogue.packages) {
    const list: string[] = [];
    for (const mod of p.provides) {
      list.push(`/${mod}.py`, `/${mod}.mpy`, `/${mod}`);
      // A single-file copy in /lib when the package installs a folder, or vice versa.
      const installsFolder = p.files.some((f) => f.to.startsWith(`/lib/${mod}/`));
      list.push(installsFolder ? `/lib/${mod}.py` : `/lib/${mod}`, `/lib/${mod}.mpy`);
    }
    candidates[p.id] = list;
    all.push(...list);
  }
  const stats = await fs.statMany([...new Set(all)]);
  const out: Record<string, string[]> = {};
  for (const [id, list] of Object.entries(candidates)) {
    const found = list.filter((p) => stats[p] !== null);
    if (found.length) out[id] = found;
  }
  return out;
}

// ---------------------------------------------------------------- planning

export type RejectReason =
  | { key: 'lib.reject.board'; params: { name: string; board: string } }
  | { key: 'lib.reject.firmware'; params: { name: string; needs: string; has: string } }
  | { key: 'lib.reject.dependency'; params: { name: string; dependency: string } }
  | { key: 'lib.reject.space'; params: { name: string; needed: number; free: number } }
  | { key: 'lib.reject.unavailable'; params: { name: string } };

export interface PlannedFile {
  to: string;
  size: number;
  sha256: string;
  action: 'new' | 'replace' | 'unchanged';
  /** True if replacing a file the IDE did not install. */
  foreign: boolean;
}

export interface PlannedPackage {
  entry: CatalogueEntry;
  files: PlannedFile[];
  /** Files from a previous IDE-managed version that are no longer needed. */
  obsolete: string[];
  /** Version being replaced, if any. */
  replacing?: string;
}

export interface InstallPlan {
  packages: PlannedPackage[];
  bytesToWrite: number;
  freeBytes: number;
  /** Files the user must agree to replace because the IDE does not own them. */
  conflicts: string[];
  /** Import names that another file would shadow. */
  shadows: string[];
}

export interface PlanContext {
  catalogue: Catalogue;
  board: BoardInfo;
  profile: BoardProfileId;
  manifest: BoardManifest;
  hashes: Record<string, string | null>;
  freeBytes: number;
  shadows?: Record<string, string[]>;
}

/** Resolve dependencies in install order (dependencies first). */
export function resolveDependencies(catalogue: Catalogue, entry: CatalogueEntry): CatalogueEntry[] | RejectReason {
  const order: CatalogueEntry[] = [];
  const visiting = new Set<string>();
  const visit = (e: CatalogueEntry): RejectReason | null => {
    if (order.includes(e)) return null;
    if (visiting.has(e.id)) return null; // cycles are tolerated: each package installs once
    visiting.add(e.id);
    for (const dep of e.dependencies) {
      const found = catalogue.packages.find((p) => p.id === dep.id && p.version === dep.version);
      if (!found) return { key: 'lib.reject.dependency', params: { name: e.name, dependency: `${dep.id} ${dep.version}` } };
      const r = visit(found);
      if (r) return r;
    }
    order.push(e);
    return null;
  };
  const r = visit(entry);
  return r ?? order;
}

/** Check everything before writing anything (AT 05). */
export function planInstall(entry: CatalogueEntry, ctx: PlanContext): InstallPlan | RejectReason {
  const resolved = resolveDependencies(ctx.catalogue, entry);
  if (!Array.isArray(resolved)) return resolved;
  const packages: PlannedPackage[] = [];
  const conflicts: string[] = [];
  let bytesToWrite = 0;
  let bytesFreed = 0;
  for (const e of resolved) {
    if (!e.boards.includes(ctx.profile)) {
      return { key: 'lib.reject.board', params: { name: e.name, board: ctx.profile } };
    }
    if (compareVersions(ctx.board.version, e.micropython) < 0) {
      return { key: 'lib.reject.firmware', params: { name: e.name, needs: e.micropython, has: ctx.board.version } };
    }
    const owned = new Set<string>();
    for (const m of Object.values(ctx.manifest.packages)) for (const p of Object.keys(m.files)) owned.add(p);
    const previous = ctx.manifest.packages[e.id];
    const files: PlannedFile[] = e.files.map((f) => {
      const current = ctx.hashes[f.to];
      const action: PlannedFile['action'] = current === null || current === undefined ? 'new' : current === f.sha256 ? 'unchanged' : 'replace';
      const foreign = action === 'replace' && !owned.has(f.to);
      if (foreign) conflicts.push(f.to);
      if (action !== 'unchanged') bytesToWrite += f.size;
      return { to: f.to, size: f.size, sha256: f.sha256, action, foreign };
    });
    const obsolete = previous
      ? Object.keys(previous.files).filter((p) => !e.files.some((f) => f.to === p) && ctx.hashes[p] !== null)
      : [];
    bytesFreed += 0; // obsolete files are removed after the new files are verified
    packages.push({ entry: e, files, obsolete, replacing: previous && previous.version !== e.version ? previous.version : undefined });
  }
  // Writing goes through a temporary copy, so room is needed for the largest file twice.
  const largest = Math.max(0, ...packages.flatMap((p) => p.files.filter((f) => f.action !== 'unchanged').map((f) => f.size)));
  const needed = bytesToWrite + largest + SPACE_MARGIN - bytesFreed;
  if (bytesToWrite > 0 && needed > ctx.freeBytes) {
    return { key: 'lib.reject.space', params: { name: entry.name, needed, free: ctx.freeBytes } };
  }
  const shadows = resolved.flatMap((e) => ctx.shadows?.[e.id] ?? []);
  return { packages, bytesToWrite, freeBytes: ctx.freeBytes, conflicts, shadows };
}

export function isRejection(x: InstallPlan | RejectReason | CatalogueEntry[]): x is RejectReason {
  return !Array.isArray(x) && 'key' in x;
}

/** Gather what planInstall needs from the board in two round trips. */
export async function planContext(
  fs: BoardFS,
  catalogue: Catalogue,
  board: BoardInfo,
  profile: BoardProfileId,
): Promise<PlanContext> {
  const manifest = await readManifest(fs);
  const paths = new Set<string>();
  for (const p of catalogue.packages) for (const f of p.files) paths.add(f.to);
  for (const m of Object.values(manifest.packages)) for (const path of Object.keys(m.files)) paths.add(path);
  const hashes = await fs.hashMany([...paths]);
  const { free } = await fs.space();
  return { catalogue, board, profile, manifest, hashes, freeBytes: free };
}

// ---------------------------------------------------------------- doing

export type FileSource = (entry: CatalogueEntry) => Promise<Map<string, Uint8Array>>;

export interface InstallProgress {
  packageName: string;
  file: string;
  fileIndex: number;
  fileCount: number;
  done: number;
  total: number;
}

export interface InstallJournal {
  begin(kind: string, files: string[], detail: string): Promise<void>;
  fileDone(path: string): Promise<void>;
  end(): Promise<void>;
}

/** Carry out an install plan. Files the plan marks unchanged are not rewritten. */
export async function executeInstall(
  fs: BoardFS,
  plan: InstallPlan,
  source: FileSource,
  opts: { journal?: InstallJournal; onProgress?: (p: InstallProgress) => void } = {},
): Promise<void> {
  const manifest = await readManifest(fs);
  for (const pkg of plan.packages) {
    const data = await source(pkg.entry);
    const toWrite = pkg.files.filter((f) => f.action !== 'unchanged');
    const total = toWrite.reduce((n, f) => n + f.size, 0);
    manifest.packages[pkg.entry.id] = {
      version: pkg.entry.version,
      files: Object.fromEntries(pkg.files.map((f) => [f.to, f.sha256])),
      state: 'installing',
      updatedAt: new Date().toISOString(),
    };
    await writeManifest(fs, manifest);
    await opts.journal?.begin('install', toWrite.map((f) => f.to), entryKey(pkg.entry));
    let done = 0;
    for (const [i, f] of toWrite.entries()) {
      const bytes = data.get(f.to);
      if (!bytes) throw new Error(`Missing file ${f.to}`);
      await fs.write(f.to, bytes, (p) =>
        opts.onProgress?.({
          packageName: pkg.entry.name,
          file: f.to,
          fileIndex: i,
          fileCount: toWrite.length,
          done: done + p.done,
          total,
        }),
      );
      done += f.size;
      await opts.journal?.fileDone(f.to);
    }
    for (const path of pkg.obsolete) await fs.removeIfExists(path);
    await removeEmptyFolders(fs, pkg.obsolete);
    manifest.packages[pkg.entry.id].state = 'installed';
    manifest.packages[pkg.entry.id].updatedAt = new Date().toISOString();
    await writeManifest(fs, manifest);
    await opts.journal?.end();
  }
}

export interface RemovePlan {
  id: string;
  /** Files owned by the IDE that still match what it wrote. */
  remove: string[];
  /** Files the IDE installed but that were changed on the board. */
  modified: string[];
  /** Installed packages that still need this one. */
  neededBy: string[];
}

export async function planRemove(fs: BoardFS, catalogue: Catalogue, id: string): Promise<RemovePlan | null> {
  const manifest = await readManifest(fs);
  const pkg = manifest.packages[id];
  if (!pkg) return null;
  const hashes = await fs.hashMany(Object.keys(pkg.files));
  const remove: string[] = [];
  const modified: string[] = [];
  for (const [path, sha] of Object.entries(pkg.files)) {
    if (hashes[path] === null) continue;
    (hashes[path] === sha ? remove : modified).push(path);
  }
  const neededBy = Object.entries(manifest.packages)
    .filter(([other]) => other !== id)
    .filter(([other, m]) =>
      catalogue.packages.find((p) => p.id === other && p.version === m.version)?.dependencies.some((d) => d.id === id),
    )
    .map(([other]) => other);
  return { id, remove, modified, neededBy };
}

/** Remove an IDE-managed package. Modified files are kept unless `includeModified`. */
export async function executeRemove(fs: BoardFS, plan: RemovePlan, includeModified = false): Promise<void> {
  const manifest = await readManifest(fs);
  const pkg = manifest.packages[plan.id];
  if (!pkg) return;
  pkg.state = 'removing';
  await writeManifest(fs, manifest);
  const targets = includeModified ? [...plan.remove, ...plan.modified] : plan.remove;
  for (const path of targets) await fs.removeIfExists(path);
  await removeEmptyFolders(fs, targets);
  delete manifest.packages[plan.id];
  await writeManifest(fs, manifest);
}

/** Remove folders under /lib left empty by removed files. */
async function removeEmptyFolders(fs: BoardFS, paths: string[]): Promise<void> {
  const dirs = new Set<string>();
  for (const p of paths) {
    let d = p.slice(0, p.lastIndexOf('/'));
    while (d.startsWith('/lib/')) {
      dirs.add(d);
      d = d.slice(0, d.lastIndexOf('/'));
    }
  }
  if (dirs.size) await fs.removeEmptyDirs([...dirs].sort((a, b) => b.length - a.length));
}

/** Packages whose install or removal did not finish (PKG 07, AT 09). */
export function unfinished(manifest: BoardManifest): string[] {
  return Object.entries(manifest.packages)
    .filter(([, m]) => m.state !== 'installed')
    .map(([id]) => id);
}

