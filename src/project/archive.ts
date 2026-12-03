/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Project export and import (PROJ 01, PROJ 03, QUAL 04, QUAL 05).
//
// An exported project is a zip file containing project.json (metadata,
// versions, dependencies, component settings), blocks.json (Blockly state
// for Blocks projects) and the Python files. Import treats the archive as
// data: it is size-limited, paths are checked, nothing is executed, and the
// Pico is never touched.
//
// All projects can also be exported to one file, to move them to another web
// address or computer. That file holds each project's own export, unchanged,
// and a manifest with its own format version (see exportProjects).

import { unzipSync, zipSync, strToU8, strFromU8, type Unzipped, type Zippable } from 'fflate';
import {
  BLOCKSET_VERSION,
  GENERATOR_VERSION,
  PROJECT_FORMAT_VERSION,
  TEXT_EXTENSIONS,
  isAllowedProjectFile,
  newId,
  type Project,
  type ProjectFile,
} from './model';
import { isProfileId } from '../board/profiles';

export const APP_NAME = 'Pico Web IDE';
export const APP_VERSION = '0.1.0';

export const LIMITS = {
  archiveBytes: 5 * 1024 * 1024,
  totalBytes: 10 * 1024 * 1024,
  fileBytes: 2 * 1024 * 1024,
  entries: 200,
  ratio: 200,
};

/** Each code has a message for one file (import.error.*) and for several (import.skipped.*). */
export const IMPORT_ERROR_CODES = [
  'too-large',
  'not-a-project',
  'bad-archive',
  'unsafe-path',
  'newer-format',
  'newer-blocks',
  'bad-metadata',
] as const;

export type ImportErrorCode = (typeof IMPORT_ERROR_CODES)[number];

export class ImportError extends Error {
  constructor(
    public readonly code: ImportErrorCode,
    message: string,
    public readonly params: Record<string, string | number> = {},
  ) {
    super(message);
    this.name = 'ImportError';
  }
}

export interface ImportResult {
  project: Project;
  /** The id in project.json, if it has one. The imported project has a new id. */
  sourceId?: string;
  /** Translation keys with parameters for things the user should know. */
  warnings: { key: string; params?: Record<string, string | number> }[];
}

export interface ImportOptions {
  /**
   * Keep the time each project was last changed, so projects moved together
   * look as they did before. Otherwise an imported project counts as changed now.
   */
  keepTimes?: boolean;
}

interface ProjectJson {
  format: number;
  app?: { name: string; version: string };
  /** Lets a project saved on the Pico be matched with the one in the browser (FILE 03). */
  id?: string;
  name: string;
  mode: 'blocks' | 'python';
  entry: string;
  board: string;
  blockset?: number;
  generator?: number;
  dependencies?: { name: string; version: string }[];
  components?: { name: string; type: string; pins: Record<string, number | string> }[];
  files?: string[];
  generated?: string[];
  createdAt?: string;
  updatedAt?: string;
  origin?: Project['origin'];
}

/**
 * A project's files, by path: project.json, blocks.json for a Blocks project,
 * the Python files, and `generated`, the files produced from blocks (normally
 * main.py) so the project runs without the IDE (MODE 04). Export zips these;
 * saving on the Pico writes them to the project's folder (FILE 03).
 */
export function projectEntries(project: Project, generated: ProjectFile[] = [], opts: { compact?: boolean } = {}): Record<string, Uint8Array> {
  const meta: ProjectJson = {
    format: PROJECT_FORMAT_VERSION,
    app: { name: APP_NAME, version: APP_VERSION },
    id: project.id,
    name: project.name,
    mode: project.mode,
    entry: project.entry,
    board: project.board,
    blockset: project.blockset,
    generator: project.generator,
    dependencies: project.dependencies,
    components: project.components,
    files: project.files.map((f) => f.path),
    generated: generated.map((f) => f.path),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    origin: project.origin,
  };
  const entries: Record<string, Uint8Array> = {
    'project.json': strToU8(JSON.stringify(meta, null, 2) + '\n'),
  };
  if (project.mode === 'blocks') {
    // On the Pico, space matters more than being easy to read.
    entries['blocks.json'] = strToU8(JSON.stringify(project.blocks ?? {}, null, opts.compact ? undefined : 1) + '\n');
  }
  for (const f of [...project.files, ...generated]) entries[f.path] = strToU8(f.content);
  return entries;
}

/** Build the export archive (PROJ 01). */
export function exportProject(project: Project, generated: ProjectFile[] = []): Uint8Array {
  const entries = projectEntries(project, generated);
  entries['README.txt'] = strToU8(readme(project));
  return zipSync(entries, { level: 6, mtime: new Date(project.updatedAt) });
}

/**
 * Open a project from files read out of its folder on the Pico (FILE 04),
 * by path inside the folder. Checked like an import, and nothing runs. The
 * project keeps the times it was saved with.
 */
export function importFolder(files: Record<string, Uint8Array>): ImportResult {
  let total = 0;
  for (const [path, bytes] of Object.entries(files)) {
    if (!isSafeArchivePath(path)) throw new ImportError('unsafe-path', 'Unsafe file name', { name: path });
    total += bytes.length;
    if (bytes.length > LIMITS.fileBytes || total > LIMITS.totalBytes) {
      throw new ImportError('too-large', 'Project is too large', { limit: LIMITS.totalBytes });
    }
  }
  const metaBytes = files['project.json'];
  if (!metaBytes) throw new ImportError('not-a-project', 'No project.json found');
  let meta: ProjectJson;
  try {
    meta = JSON.parse(decodeText(metaBytes, 'project.json')) as ProjectJson;
  } catch (err) {
    if (err instanceof ImportError) throw err;
    throw new ImportError('bad-metadata', 'project.json is not valid JSON');
  }
  return buildProject(meta, files, '', { keepTimes: true });
}

function readme(project: Project): string {
  return [
    `${project.name}`,
    '',
    `This is a ${APP_NAME} project for the Raspberry Pi Pico.`,
    `Open the IDE and choose Import project to open it again.`,
    '',
    `The Python files can also be copied to a Pico running MicroPython.`,
    project.dependencies.length
      ? `Libraries needed: ${project.dependencies.map((d) => `${d.name} ${d.version}`).join(', ')}`
      : 'No extra libraries are needed.',
    '',
  ].join('\n');
}

export function exportFileName(project: Project): string {
  return `${fileStem(project.name)}.pico.zip`;
}

/** A project name made safe to use in a file name. */
function fileStem(name: string): string {
  return name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'project';
}

/** The first `count` characters, never splitting one that takes two UTF-16 units, such as 𝔸. */
function firstChars(text: string, count: number): string {
  return [...text].slice(0, count).join('');
}

/** Import a project archive or a single Python file. */
export function importProject(fileName: string, data: Uint8Array, opts: ImportOptions = {}): ImportResult {
  if (data.length > LIMITS.archiveBytes) {
    throw new ImportError('too-large', 'File is too large', { limit: LIMITS.archiveBytes });
  }
  if (/\.py$/i.test(fileName)) return importPythonFile(fileName, data);
  if (!isZip(data)) {
    throw new ImportError('not-a-project', 'Not a zip file');
  }
  const files = safeUnzip(data);
  const { prefix, metaBytes } = findProjectJson(files);
  let meta: ProjectJson;
  try {
    meta = JSON.parse(strFromU8(metaBytes)) as ProjectJson;
  } catch {
    throw new ImportError('bad-metadata', 'project.json is not valid JSON');
  }
  return buildProject(meta, files, prefix, opts);
}

const isZip = (data: Uint8Array) => data[0] === 0x50 && data[1] === 0x4b;

function importPythonFile(fileName: string, data: Uint8Array): ImportResult {
  const text = decodeText(data, fileName);
  const now = new Date().toISOString();
  const name = fileName.replace(/\.py$/i, '').replace(/^.*[\\/]/, '') || 'Imported';
  return {
    project: {
      format: PROJECT_FORMAT_VERSION,
      id: newId(),
      name,
      mode: 'python',
      entry: 'main.py',
      files: [{ path: 'main.py', content: text }],
      blocks: null,
      blockset: BLOCKSET_VERSION,
      generator: GENERATOR_VERSION,
      board: 'pico',
      dependencies: [],
      components: [],
      createdAt: now,
      updatedAt: now,
    },
    warnings: [],
  };
}

/**
 * Unzip within limits. Normally one file that is too big refuses the whole
 * archive. With `tooBig`, such files are left out and their names collected
 * instead, so an all-projects file can skip just that project.
 */
function safeUnzip(data: Uint8Array, limits: Omit<typeof LIMITS, 'archiveBytes'> = LIMITS, tooBig?: Set<string>): Unzipped {
  let count = 0;
  let declared = 0;
  let problem: ImportError | null = null;
  let files: Unzipped;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        count++;
        if (count > limits.entries) {
          problem ??= new ImportError('too-large', 'Too many files', { limit: limits.entries });
          return false;
        }
        if (f.name.endsWith('/')) return false;
        if (/(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(f.name)) return false;
        if (!isSafeArchivePath(f.name)) {
          problem ??= new ImportError('unsafe-path', 'Unsafe file name in archive', { name: f.name });
          return false;
        }
        if (tooBig && f.originalSize > limits.fileBytes) {
          tooBig.add(f.name);
          return false;
        }
        declared += f.originalSize;
        if (f.originalSize > limits.fileBytes || declared > limits.totalBytes) {
          problem ??= new ImportError('too-large', 'Archive expands too much', { limit: limits.totalBytes });
          return false;
        }
        if (f.size > 0 && f.originalSize / f.size > limits.ratio && f.originalSize > 64 * 1024) {
          problem ??= new ImportError('too-large', 'Archive expands too much', { limit: limits.totalBytes });
          return false;
        }
        return true;
      },
    });
  } catch (err) {
    throw new ImportError('bad-archive', String((err as Error)?.message ?? err));
  }
  if (problem) throw problem;
  let total = 0;
  for (const bytes of Object.values(files)) total += bytes.length;
  if (total > limits.totalBytes) {
    throw new ImportError('too-large', 'Archive expands too much', { limit: limits.totalBytes });
  }
  return files;
}

/** Archive entry names must be relative, without ".." or drive letters. */
export function isSafeArchivePath(name: string): boolean {
  if (!name || name.length > 240) return false;
  if (name.startsWith('/') || name.includes('\\') || /^[A-Za-z]:/.test(name)) return false;
  if (/[\x00-\x1f]/.test(name)) return false;
  return name.split('/').every((part) => part !== '..' && part !== '.');
}

function findProjectJson(files: Unzipped): { prefix: string; metaBytes: Uint8Array } {
  if (files['project.json']) return { prefix: '', metaBytes: files['project.json'] };
  // Accept a project re-zipped inside one top-level folder.
  const candidates = Object.keys(files).filter((n) => /^[^/]+\/project\.json$/.test(n));
  if (candidates.length === 1) {
    const prefix = candidates[0].slice(0, -'project.json'.length);
    return { prefix, metaBytes: files[candidates[0]] };
  }
  throw new ImportError('not-a-project', 'No project.json found');
}

function decodeText(bytes: Uint8Array, name: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    throw new ImportError('bad-archive', 'File is not UTF-8 text', { name });
  }
}

function buildProject(meta: ProjectJson, files: Record<string, Uint8Array>, prefix: string, opts: ImportOptions): ImportResult {
  const warnings: ImportResult['warnings'] = [];
  if (typeof meta.format !== 'number') throw new ImportError('bad-metadata', 'Missing format version');
  if (meta.format > PROJECT_FORMAT_VERSION) {
    throw new ImportError('newer-format', 'Project made by a newer IDE', {
      found: meta.format,
      supported: PROJECT_FORMAT_VERSION,
    });
  }
  migrate(meta);
  if (meta.mode !== 'blocks' && meta.mode !== 'python') throw new ImportError('bad-metadata', 'Unknown mode');
  if ((meta.blockset ?? 1) > BLOCKSET_VERSION && meta.mode === 'blocks') {
    throw new ImportError('newer-blocks', 'Blocks from a newer IDE', {
      found: meta.blockset ?? 0,
      supported: BLOCKSET_VERSION,
    });
  }
  const generated = new Set(meta.generated ?? []);
  const projectFiles: ProjectFile[] = [];
  for (const [fullName, bytes] of Object.entries(files)) {
    if (!fullName.startsWith(prefix)) continue;
    const path = fullName.slice(prefix.length);
    if (path === 'project.json' || path === 'blocks.json' || path === 'README.txt') continue;
    if (meta.mode === 'blocks' && generated.has(path)) continue;
    if (!isAllowedProjectFile(path)) {
      warnings.push({ key: 'import.warn.skippedFile', params: { name: path, types: TEXT_EXTENSIONS.join(' ') } });
      continue;
    }
    projectFiles.push({ path, content: decodeText(bytes, path) });
  }
  projectFiles.sort((a, b) => a.path.localeCompare(b.path));

  let blocks: unknown = null;
  if (meta.mode === 'blocks') {
    const raw = files[prefix + 'blocks.json'];
    if (!raw) throw new ImportError('bad-metadata', 'blocks.json is missing');
    try {
      blocks = JSON.parse(decodeText(raw, 'blocks.json'));
    } catch (err) {
      if (err instanceof ImportError) throw err;
      throw new ImportError('bad-metadata', 'blocks.json is not valid JSON');
    }
  } else if (!projectFiles.some((f) => f.path === meta.entry)) {
    if (projectFiles.length === 0) projectFiles.push({ path: 'main.py', content: '' });
    warnings.push({ key: 'import.warn.noEntry', params: { name: meta.entry } });
    meta.entry = projectFiles.find((f) => f.path.endsWith('.py'))?.path ?? 'main.py';
  }

  const board = isProfileId(meta.board) ? meta.board : 'pico';
  if (board !== meta.board) warnings.push({ key: 'import.warn.unknownBoard', params: { name: String(meta.board) } });

  const deps = Array.isArray(meta.dependencies)
    ? meta.dependencies.filter((d) => typeof d?.name === 'string' && typeof d?.version === 'string')
    : [];
  const now = new Date().toISOString();
  const name = typeof meta.name === 'string' && meta.name.trim() ? firstChars(meta.name.trim(), 80) : 'Imported project';
  return {
    project: {
      format: PROJECT_FORMAT_VERSION,
      id: newId(),
      name,
      mode: meta.mode,
      entry: typeof meta.entry === 'string' && meta.entry ? meta.entry : 'main.py',
      files: projectFiles,
      blocks,
      blockset: meta.blockset ?? BLOCKSET_VERSION,
      generator: meta.generator ?? GENERATOR_VERSION,
      board,
      dependencies: deps,
      components: Array.isArray(meta.components) ? meta.components : [],
      createdAt: meta.createdAt ?? now,
      updatedAt: opts.keepTimes ? pastTime(meta.updatedAt, now) : now,
      origin: meta.origin,
    },
    sourceId: typeof meta.id === 'string' && meta.id ? meta.id : undefined,
    warnings,
  };
}

/** A time from an imported file, if it is a real time that has already happened; otherwise `now`. */
function pastTime(value: unknown, now: string): string {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return ms >= Date.UTC(1980, 0, 1) && ms <= Date.parse(now) ? new Date(ms).toISOString() : now;
}

/** Upgrade older project metadata in place. Format 1 is the first. */
function migrate(meta: ProjectJson): void {
  switch (meta.format) {
    case 1:
      break;
  }
  meta.format = PROJECT_FORMAT_VERSION;
}

// ---------------------------------------------------------------- all projects in one file

/**
 * Version of the all-projects file: its manifest and layout. Each project
 * inside keeps its own PROJECT_FORMAT_VERSION (QUAL 05).
 */
export const BUNDLE_FORMAT_VERSION = 1;
export const BUNDLE_MANIFEST = 'pico-projects.json';

/** Limits for an all-projects file. Each project inside must also pass LIMITS. */
export const BUNDLE_LIMITS = {
  archiveBytes: 50 * 1024 * 1024,
  // The projects inside are zip files already, so unpacking them hardly adds to the file size.
  totalBytes: 100 * 1024 * 1024,
  fileBytes: LIMITS.archiveBytes,
  projects: 1000,
  // Room for the folder and __MACOSX entries added when the file is unzipped and zipped again.
  entries: 2010,
  ratio: LIMITS.ratio,
};

interface BundleJson {
  format: number;
  app?: { name: string; version: string };
  exportedAt?: string;
  projects: { file: string; name?: string; mode?: string; updatedAt?: string }[];
}

/**
 * Build one file that holds every project, to move them to another web
 * address or computer (PROJ 01):
 *
 *   pico-projects.json          format version and the list of projects
 *   projects/<name>.pico.zip    each project's export, exactly as Export makes it
 *   README.txt                  how to import the file
 */
export function exportProjects(items: { project: Project; generated?: ProjectFile[] }[], readme: string): Uint8Array {
  const manifest: BundleJson = {
    format: BUNDLE_FORMAT_VERSION,
    app: { name: APP_NAME, version: APP_VERSION },
    exportedAt: new Date().toISOString(),
    projects: [],
  };
  const projects: Zippable = {};
  const used = new Set<string>();
  for (const { project, generated } of items) {
    const file = uniquePath(`projects/${firstChars(fileStem(project.name), 80).trim()}`, '.pico.zip', used);
    // Compressing an export again saves little, but it hides the export's own end-of-zip record.
    // Otherwise a file cut short (an unfinished download) could be read as one of the projects in it.
    projects[file] = exportProject(project, generated);
    manifest.projects.push({ file, name: project.name, mode: project.mode, updatedAt: project.updatedAt });
  }
  return zipSync(
    { [BUNDLE_MANIFEST]: strToU8(JSON.stringify(manifest, null, 2) + '\n'), 'README.txt': strToU8(readme), ...projects },
    { level: 6 },
  );
}

/** Projects with the same name get different file names, ignoring case as Windows and macOS do. */
function uniquePath(stem: string, ext: string, used: Set<string>): string {
  let path = stem + ext;
  for (let n = 2; used.has(path.toLowerCase()); n++) path = `${stem} (${n})${ext}`;
  used.add(path.toLowerCase());
  return path;
}

/** Name for the all-projects file, with today's date. */
export function allProjectsFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `pico-projects-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.zip`;
}

export interface FileImportItem {
  /** The chosen file's name, or the project's name inside an all-projects file. */
  name: string;
  result?: ImportResult;
  error?: ImportError;
}

export interface FileImport {
  /** True when the file held all projects and its list of projects could be read. */
  bundle: boolean;
  items: FileImportItem[];
}

/**
 * Import one chosen file: a project, a Python file or an all-projects file.
 * Problems are returned, not thrown, so one bad project never stops the
 * others. Each project inside an all-projects file goes through the same
 * checks as a single project file and keeps the time it was last changed.
 */
export function importFile(fileName: string, data: Uint8Array, opts: ImportOptions = {}): FileImport {
  try {
    if (data.length > BUNDLE_LIMITS.archiveBytes) {
      throw new ImportError('too-large', 'File is too large', { limit: BUNDLE_LIMITS.archiveBytes });
    }
    const prefix = /\.py$/i.test(fileName) ? null : bundlePrefix(data);
    if (prefix === null) return { bundle: false, items: [{ name: fileName, result: importProject(fileName, data, opts) }] };
    return { bundle: true, items: importBundle(data, prefix) };
  } catch (err) {
    return { bundle: false, items: [{ name: fileName, error: asImportError(err) }] };
  }
}

/** Where the manifest is, if this is an all-projects file: at the top or inside one folder. */
function bundlePrefix(data: Uint8Array): string | null {
  if (!isZip(data)) return null;
  const names: string[] = [];
  try {
    // Only lists the names: nothing is unpacked.
    unzipSync(data, {
      filter: (f) => {
        if (names.push(f.name) > BUNDLE_LIMITS.entries) throw new Error('Too many files');
        return false;
      },
    });
  } catch {
    return null; // importProject reports the problem
  }
  if (names.includes(BUNDLE_MANIFEST)) return '';
  const nested = names.filter((n) => n.endsWith('/' + BUNDLE_MANIFEST) && n.indexOf('/') === n.length - BUNDLE_MANIFEST.length - 1);
  return nested.length === 1 ? nested[0].slice(0, -BUNDLE_MANIFEST.length) : null;
}

function importBundle(data: Uint8Array, prefix: string): FileImportItem[] {
  const tooBig = new Set<string>();
  const files = safeUnzip(data, BUNDLE_LIMITS, tooBig);
  const raw = files[prefix + BUNDLE_MANIFEST];
  if (!raw) {
    throw tooBig.has(prefix + BUNDLE_MANIFEST)
      ? new ImportError('too-large', 'The list of projects is too large', { limit: BUNDLE_LIMITS.fileBytes })
      : new ImportError('bad-metadata', 'The list of projects is missing');
  }
  let manifest: BundleJson;
  try {
    manifest = JSON.parse(decodeText(raw, BUNDLE_MANIFEST)) as BundleJson;
  } catch {
    throw new ImportError('bad-metadata', `${BUNDLE_MANIFEST} is not valid JSON`);
  }
  if (typeof manifest?.format !== 'number') throw new ImportError('bad-metadata', 'Missing format version');
  if (manifest.format > BUNDLE_FORMAT_VERSION) {
    throw new ImportError('newer-format', 'Projects file made by a newer IDE', {
      found: manifest.format,
      supported: BUNDLE_FORMAT_VERSION,
    });
  }
  migrateBundle(manifest);
  if (!Array.isArray(manifest.projects)) throw new ImportError('bad-metadata', 'Missing list of projects');
  if (manifest.projects.length > BUNDLE_LIMITS.projects) {
    throw new ImportError('too-large', 'Too many projects', { limit: BUNDLE_LIMITS.projects });
  }
  // Compare names in one Unicode form: zipping again on some computers changes how accented letters are stored.
  const nfc = (name: string) => name.normalize('NFC');
  const byName = new Map(Object.entries(files).map(([name, bytes]) => [nfc(name), bytes]));
  const big = new Set([...tooBig].map(nfc));
  const items: FileImportItem[] = [];
  const seen = new Set<string>();
  for (const entry of manifest.projects) {
    const file = typeof entry?.file === 'string' ? entry.file : '';
    if (seen.has(file)) continue;
    seen.add(file);
    const name = typeof entry?.name === 'string' && entry.name.trim() ? firstChars(entry.name.trim(), 80) : file.replace(/^.*\//, '') || '?';
    try {
      if (!isSafeArchivePath(file)) throw new ImportError('unsafe-path', 'Unsafe file name in the list of projects', { name: file });
      if (big.has(nfc(prefix + file))) throw new ImportError('too-large', 'File is too large', { limit: LIMITS.archiveBytes });
      const bytes = byName.get(nfc(prefix + file));
      if (!bytes) throw new ImportError('bad-archive', 'Project file is missing', { name: file });
      items.push({ name, result: importProject(file, bytes, { keepTimes: true }) });
    } catch (err) {
      items.push({ name, error: asImportError(err) });
    }
  }
  return items;
}

/** Upgrade an older all-projects manifest in place. Format 1 is the first. */
function migrateBundle(manifest: BundleJson): void {
  switch (manifest.format) {
    case 1:
      break;
  }
  manifest.format = BUNDLE_FORMAT_VERSION;
}

function asImportError(err: unknown): ImportError {
  return err instanceof ImportError ? err : new ImportError('bad-archive', String((err as Error)?.message ?? err));
}
