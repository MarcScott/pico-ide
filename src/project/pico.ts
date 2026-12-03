/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Projects saved on the Pico (FILE 03, FILE 04) and the program that runs
// one of them on power up (RUN 03).
//
// Each project is a folder in /projects named by the user, holding the same
// files as an export: project.json, blocks.json for a Blocks project, and the
// Python files. project.json carries the project's id, so the IDE can tell
// "this project, saved before" from "a different project with that name",
// and keeps each project in at most one folder on a Pico.
//
// /main.py is then a short launcher that changes into the chosen folder and
// runs its entry file, as Run does with /.pico-ide/run.

import { isAllowedProjectFile, isValidProjectPath, type Dependency, type EditorMode, type Project } from './model';
import { pyStr } from '../transport/bytes';

export const PICO_PROJECTS_DIR = '/projects';
export const STARTUP_PATH = '/main.py';
/** Longest name, in characters. littlefs allows 255 bytes, and a name can be up to 4 bytes a character. */
export const PICO_NAME_MAX = 40;

const NAME_CHARS = /^[\p{L}\p{M}\p{N} _-]+$/u;
const NOT_NAME_CHARS = /[^\p{L}\p{M}\p{N} _-]+/gu;

export type PicoNameError = 'required' | 'too-long' | 'chars';

/** The name as it will be used: NFC, trimmed, single spaces. */
export function cleanPicoName(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** Why a name cannot be used for a folder in /projects, or null if it can. */
export function checkPicoName(name: string): PicoNameError | null {
  const n = cleanPicoName(name);
  if (!n) return 'required';
  if ([...n].length > PICO_NAME_MAX) return 'too-long';
  if (!NAME_CHARS.test(n)) return 'chars';
  return null;
}

/** A name to suggest for a project that has not been saved on this Pico. May be empty. */
export function suggestPicoName(projectName: string): string {
  const n = cleanPicoName(projectName.normalize('NFC').replace(NOT_NAME_CHARS, ' '));
  return cleanPicoName([...n].slice(0, PICO_NAME_MAX).join(''));
}

/** Names that differ only in capital letters count as the same, so two folders never look alike. */
export function samePicoName(a: string, b: string): boolean {
  return cleanPicoName(a).toLocaleLowerCase() === cleanPicoName(b).toLocaleLowerCase();
}

export function picoProjectPath(name: string): string {
  return `${PICO_PROJECTS_DIR}/${cleanPicoName(name)}`;
}

// ---------------------------------------------------------------- what is on the Pico

/** What the IDE needs from a saved project's project.json. */
export interface PicoProjectMeta {
  /** Older exports have no id; such a project is never taken for another one. */
  id: string | null;
  name: string;
  mode: EditorMode;
  entry: string;
  updatedAt: string | null;
  /** Project files and files made from blocks, as listed in project.json. */
  files: string[];
  generated: string[];
  /** Libraries it needs, to check before it runs on power up. */
  dependencies: Dependency[];
}

/** An entry in /projects. `meta` is null for a file, or a folder without a project.json the IDE can read. */
export interface PicoEntry {
  name: string;
  path: string;
  isDir: boolean;
  meta: PicoProjectMeta | null;
}

/** Read project.json. Returns null if it is not one the IDE wrote. */
export function parsePicoMeta(text: string | null): PicoProjectMeta | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.format !== 'number' || (m.mode !== 'blocks' && m.mode !== 'python')) return null;
  const paths = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string' && isValidProjectPath(p)) : []);
  return {
    id: typeof m.id === 'string' && m.id ? m.id : null,
    name: typeof m.name === 'string' ? m.name : '',
    mode: m.mode,
    entry: typeof m.entry === 'string' && isValidProjectPath(m.entry) ? m.entry : 'main.py',
    updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : null,
    files: paths(m.files),
    generated: paths(m.generated),
    dependencies: Array.isArray(m.dependencies)
      ? m.dependencies.filter((d): d is Dependency => typeof d?.name === 'string' && typeof d?.version === 'string')
      : [],
  };
}

/** Files to read from a saved project's folder to open it. Files a program saved there are left out. */
export function filesToOpen(meta: PicoProjectMeta): string[] {
  const out = meta.files.filter(isAllowedProjectFile);
  if (meta.mode === 'blocks') out.push('blocks.json');
  return out;
}

/** Files from the last save that this save no longer has, to remove. Other files in the folder stay. */
export function staleFiles(previous: PicoProjectMeta | null, next: Iterable<string>): string[] {
  if (!previous) return [];
  const keep = new Set(next);
  const old = new Set([...previous.files, ...previous.generated]);
  if (previous.mode === 'blocks') old.add('blocks.json');
  return [...old].filter((p) => p !== 'project.json' && !keep.has(p)).sort();
}

// ---------------------------------------------------------------- saving

export type SavePlan =
  | { kind: 'invalid'; error: PicoNameError }
  /** Nothing has this name; the project is not on this Pico yet. */
  | { kind: 'new'; name: string; path: string }
  /** The project is already saved under this name (perhaps with other capital letters). */
  | { kind: 'update'; name: string; path: string; existing: PicoEntry }
  /** The project is saved under another name, which will change to this one. */
  | { kind: 'move'; name: string; path: string; mine: PicoEntry }
  /** A different project has this name. It is replaced only if the user says so. */
  | { kind: 'replace'; name: string; path: string; existing: PicoEntry; mine: PicoEntry | null }
  /** A folder or file the IDE did not make has this name. It is never written to. */
  | { kind: 'not-ide'; name: string; path: string; existing: PicoEntry };

/** Decide what saving a project under `name` would do (FILE 03). */
export function planSave(name: string, projectId: string, onPico: PicoEntry[]): SavePlan {
  const error = checkPicoName(name);
  if (error) return { kind: 'invalid', error };
  const clean = cleanPicoName(name);
  const path = picoProjectPath(clean);
  const mine = onPico.find((e) => e.meta?.id === projectId) ?? null;
  const there = onPico.find((e) => samePicoName(e.name, clean)) ?? null;
  if (there && there === mine) return { kind: 'update', name: clean, path, existing: there };
  if (there && !there.meta) return { kind: 'not-ide', name: clean, path, existing: there };
  if (there) return { kind: 'replace', name: clean, path, existing: there, mine };
  if (mine) return { kind: 'move', name: clean, path, mine };
  return { kind: 'new', name: clean, path };
}

/** The name to offer: the project's folder on this Pico if it has one, otherwise one made from its name. */
export function defaultPicoName(projectId: string, projectName: string, onPico: PicoEntry[]): string {
  return onPico.find((e) => e.meta?.id === projectId)?.name ?? suggestPicoName(projectName);
}

/** Folder for a replaced project's backup, such as /backup/20261203-1042. */
export function backupFolder(date = new Date()): string {
  const stamp = date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
  return `/backup/${stamp}`;
}

// ---------------------------------------------------------------- run on power up

const LAUNCHER_TAG = '# pico-ide-launcher ';

export interface Launcher {
  /** The project's folder, such as /projects/Traffic lights. */
  folder: string;
  /** Its entry file, inside the folder. */
  entry: string;
}

/**
 * The /main.py that runs a saved project on power up. It changes into the
 * project's folder and runs its entry file, as Run does, so modules and data
 * files are found the same way and files the program writes stay in its folder.
 * The program runs with its own globals and __name__ == '__main__'.
 */
export function makeLauncher(target: Launcher): string {
  const { folder, entry } = target;
  return [
    '# Made by Pico Web IDE. When the Pico has power, this runs the project',
    `# saved in ${folder}. To change it, choose Run on power up in the IDE.`,
    LAUNCHER_TAG + JSON.stringify({ folder, entry }),
    'import os',
    'try:',
    `    os.chdir(${pyStr(folder)})`,
    `    _code = compile(open(${pyStr(entry)}).read(), ${pyStr(entry)}, 'exec')`,
    'except OSError:',
    `    print(${pyStr(`Run on power up: ${folder}/${entry} is not on this Pico.`)})`,
    'else:',
    "    exec(_code, {'__name__': '__main__'})",
    '',
  ].join('\n');
}

/** The project a launcher runs, or null if the text is not a launcher the IDE made. */
export function readLauncher(text: string | null): Launcher | null {
  if (text === null) return null;
  const line = text.split(/\r?\n/, 6).find((l) => l.startsWith(LAUNCHER_TAG));
  if (!line) return null;
  try {
    const v = JSON.parse(line.slice(LAUNCHER_TAG.length)) as Partial<Launcher>;
    if (typeof v.folder !== 'string' || typeof v.entry !== 'string') return null;
    if (!v.folder.startsWith(PICO_PROJECTS_DIR + '/') || !isValidProjectPath(v.folder.slice(PICO_PROJECTS_DIR.length + 1))) return null;
    if (!isValidProjectPath(v.entry)) return null;
    return { folder: v.folder, entry: v.entry };
  } catch {
    return null;
  }
}

/** What /main.py is: missing, a launcher for a saved project, or a program the IDE did not write. */
export type StartupState = { kind: 'none' } | { kind: 'launcher'; launcher: Launcher } | { kind: 'other'; size: number };

export function startupState(text: string | null, size: number): StartupState {
  if (text === null) return { kind: 'none' };
  const launcher = readLauncher(text);
  return launcher ? { kind: 'launcher', launcher } : { kind: 'other', size };
}

// ---------------------------------------------------------------- status

/** What the connected Pico holds: its saved projects and what /main.py runs. */
export interface PicoProjectsScan {
  entries: PicoEntry[];
  startup: StartupState;
}

export type PicoStatus =
  /** Not connected, and not saved on a Pico from this browser. */
  | { kind: 'unknown' }
  /** Connected, and the project is not on this Pico. */
  | { kind: 'not-saved' }
  /** On the connected Pico: the same as here, changed here since, or newer on the Pico. */
  | { kind: 'saved' | 'changed' | 'pico-newer'; here: true; name: string; folder: string; powerUp: boolean }
  /** Not connected: what this browser last did with a Pico. */
  | { kind: 'saved' | 'changed'; here: false; name: string; folder: string; at: string };

/**
 * Whether the project is saved on the Pico. When connected, the Pico itself
 * says: project.json keeps the time the project was last changed when it was
 * saved. Otherwise, the browser remembers its last save.
 */
export function picoStatusOf(p: Pick<Project, 'id' | 'updatedAt' | 'savedOnPico'>, scan: PicoProjectsScan | null): PicoStatus {
  if (scan) {
    const entry = scan.entries.find((e) => e.meta?.id === p.id);
    if (!entry?.meta) return { kind: 'not-saved' };
    const saved = entry.meta.updatedAt ?? '';
    const kind = p.updatedAt === saved ? 'saved' : p.updatedAt > saved ? 'changed' : 'pico-newer';
    const powerUp = scan.startup.kind === 'launcher' && scan.startup.launcher.folder === entry.path;
    return { kind, here: true, name: entry.name, folder: entry.path, powerUp };
  }
  const last = Object.values(p.savedOnPico ?? {}).sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!last) return { kind: 'unknown' };
  const name = last.folder.slice(last.folder.lastIndexOf('/') + 1);
  return { kind: p.updatedAt > last.at ? 'changed' : 'saved', here: false, name, folder: last.folder, at: last.at };
}
