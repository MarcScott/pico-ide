/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Project data model. Every version-sensitive part carries a version number
// so older projects can be migrated or rejected without loss (QUAL 05).

import type { BoardProfileId } from '../board/profiles';

/** Version of the project file format (project.json and the zip layout). */
export const PROJECT_FORMAT_VERSION = 1;
/** Version of the custom Detect/Do block definitions. */
export const BLOCKSET_VERSION = 1;
/** Version of the MicroPython generator. 2: an event with one simple action links to it directly. */
export const GENERATOR_VERSION = 2;

export type EditorMode = 'blocks' | 'python';

export interface ProjectFile {
  /** Relative path such as "main.py" or "data/levels.txt". */
  path: string;
  content: string;
}

export interface Dependency {
  /** Catalogue package id, for example "picozero". */
  name: string;
  version: string;
}

export interface ComponentSummary {
  name: string;
  type: string;
  pins: Record<string, number | string>;
}

export interface Project {
  format: number;
  id: string;
  name: string;
  /** The authoritative editing mode (MODE 01). */
  mode: EditorMode;
  /** Entry point file, normally main.py. */
  entry: string;
  /** Python and data files. In Blocks mode main.py is generated, not stored. */
  files: ProjectFile[];
  /** Blockly serialization state; authoritative in Blocks mode. */
  blocks: unknown | null;
  blockset: number;
  generator: number;
  board: BoardProfileId;
  dependencies: Dependency[];
  /** Component settings, derived from setup blocks, for export readability. */
  components: ComponentSummary[];
  createdAt: string;
  updatedAt: string;
  /**
   * Set when this project is an editable Python copy of a Blocks project.
   * `fingerprint` is of the Python the blocks made at that time, to tell
   * whether the blocks have changed since. Older copies do not have it.
   */
  origin?: { kind: 'python-copy'; sourceId: string; sourceName: string; createdAt: string; fingerprint?: string };
  /** When the project was last exported to a file. */
  exportedAt?: string;
  /** Where this project is saved on each Pico, by the Pico's unique id (FILE 03). */
  savedOnPico?: Record<string, PicoSave>;
  /** From "Install to run on power up", before projects were saved in folders. No longer written. */
  installedAt?: string;
  installedFingerprint?: string;
  starter?: string;
}

export interface PicoSave {
  /** The project's folder on that Pico, such as /projects/Traffic lights. */
  folder: string;
  /** When it was last saved there or opened from there. */
  at: string;
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'p-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createProject(opts: {
  name: string;
  mode: EditorMode;
  board?: BoardProfileId;
  files?: ProjectFile[];
  blocks?: unknown;
  dependencies?: Dependency[];
  starter?: string;
}): Project {
  const now = new Date().toISOString();
  return {
    format: PROJECT_FORMAT_VERSION,
    id: newId(),
    name: opts.name,
    mode: opts.mode,
    entry: 'main.py',
    files: opts.files ?? (opts.mode === 'python' ? [{ path: 'main.py', content: '' }] : []),
    blocks: opts.blocks ?? null,
    blockset: BLOCKSET_VERSION,
    generator: GENERATOR_VERSION,
    board: opts.board ?? 'pico',
    dependencies: opts.dependencies ?? [],
    components: [],
    createdAt: now,
    updatedAt: now,
    starter: opts.starter,
  };
}

/** Valid project file names: simple relative paths of printable characters. */
export function isValidProjectPath(path: string): boolean {
  if (!path || path.length > 120) return false;
  if (path.startsWith('/') || path.includes('\\') || path.includes(':')) return false;
  const parts = path.split('/');
  return parts.every((p) => p.length > 0 && p !== '.' && p !== '..' && !/[\x00-\x1f\x7f"*<>?|]/.test(p));
}

export const TEXT_EXTENSIONS = ['.py', '.txt', '.json', '.csv', '.md'];

export function isAllowedProjectFile(path: string): boolean {
  const lower = path.toLowerCase();
  return isValidProjectPath(path) && TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Python module names imported by a source file (top-level names only). */
export function importedModules(source: string): string[] {
  const found = new Set<string>();
  const lines = source.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '');
    let m = /^\s*import\s+(.+)$/.exec(line);
    if (m) {
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+/)[0].split('.')[0];
        if (/^[A-Za-z_]\w*$/.test(name)) found.add(name);
      }
      continue;
    }
    m = /^\s*from\s+([A-Za-z_][\w.]*)\s+import\b/.exec(line);
    if (m) found.add(m[1].split('.')[0]);
  }
  return [...found];
}
