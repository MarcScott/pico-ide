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

import { unzipSync, zipSync, strToU8, strFromU8, type Unzipped } from 'fflate';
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

export type ImportErrorCode =
  | 'too-large'
  | 'not-a-project'
  | 'bad-archive'
  | 'unsafe-path'
  | 'newer-format'
  | 'newer-blocks'
  | 'bad-metadata';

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
  /** Translation keys with parameters for things the user should know. */
  warnings: { key: string; params?: Record<string, string | number> }[];
}

interface ProjectJson {
  format: number;
  app?: { name: string; version: string };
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
 * Build the export archive. `generated` holds files produced from blocks
 * (normally main.py) so the export runs without the IDE (MODE 04).
 */
export function exportProject(project: Project, generated: ProjectFile[] = []): Uint8Array {
  const meta: ProjectJson = {
    format: PROJECT_FORMAT_VERSION,
    app: { name: APP_NAME, version: APP_VERSION },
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
    entries['blocks.json'] = strToU8(JSON.stringify(project.blocks ?? {}, null, 1) + '\n');
  }
  for (const f of [...project.files, ...generated]) entries[f.path] = strToU8(f.content);
  entries['README.txt'] = strToU8(readme(project));
  return zipSync(entries, { level: 6, mtime: new Date(project.updatedAt) });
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
  const safe = project.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'project';
  return `${safe}.pico.zip`;
}

/** Import a project archive or a single Python file. */
export function importProject(fileName: string, data: Uint8Array): ImportResult {
  if (data.length > LIMITS.archiveBytes) {
    throw new ImportError('too-large', 'File is too large', { limit: LIMITS.archiveBytes });
  }
  if (/\.py$/i.test(fileName)) return importPythonFile(fileName, data);
  if (!(data[0] === 0x50 && data[1] === 0x4b)) {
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
  return buildProject(meta, files, prefix);
}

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

function safeUnzip(data: Uint8Array): Unzipped {
  let count = 0;
  let declared = 0;
  let problem: ImportError | null = null;
  let files: Unzipped;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        count++;
        if (count > LIMITS.entries) {
          problem ??= new ImportError('too-large', 'Too many files', { limit: LIMITS.entries });
          return false;
        }
        if (f.name.endsWith('/')) return false;
        if (/(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(f.name)) return false;
        if (!isSafeArchivePath(f.name)) {
          problem ??= new ImportError('unsafe-path', 'Unsafe file name in archive', { name: f.name });
          return false;
        }
        declared += f.originalSize;
        if (f.originalSize > LIMITS.fileBytes || declared > LIMITS.totalBytes) {
          problem ??= new ImportError('too-large', 'Archive expands too much', { limit: LIMITS.totalBytes });
          return false;
        }
        if (f.size > 0 && f.originalSize / f.size > LIMITS.ratio && f.originalSize > 64 * 1024) {
          problem ??= new ImportError('too-large', 'Archive expands too much', { limit: LIMITS.totalBytes });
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
  if (total > LIMITS.totalBytes) {
    throw new ImportError('too-large', 'Archive expands too much', { limit: LIMITS.totalBytes });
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

function buildProject(meta: ProjectJson, files: Unzipped, prefix: string): ImportResult {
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
  const name = typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim().slice(0, 80) : 'Imported project';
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
      updatedAt: now,
      origin: meta.origin,
    },
    warnings,
  };
}

/** Upgrade older project metadata in place. Format 1 is the first. */
function migrate(meta: ProjectJson): void {
  switch (meta.format) {
    case 1:
      break;
  }
  meta.format = PROJECT_FORMAT_VERSION;
}
