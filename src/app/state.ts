/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Application state, shared by the UI components. Kept in signals so the
// interface updates when it changes.

import { signal, computed } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { ConsoleModel } from './console';
import { ConnectionManager } from '../transport/connection';
import type { Project } from '../project/model';
import type { LocalStore } from '../project/storage';
import type { Catalogue } from '../packages/catalogue';
import type { BoardManifest, PackageState } from '../packages/installer';
import type { GeneratedProgram } from '../blocks/generator';
import type { Problem } from '../blocks/validate';
import type { BoardProfileId } from '../board/profiles';
import type { PicoProjectsScan } from '../board/pico-projects';

export const consoleModel = new ConsoleModel();
export const connection = new ConnectionManager(consoleModel);

export let localStore: LocalStore;
export function setLocalStore(store: LocalStore): void {
  localStore = store;
}

export interface Settings {
  language: string;
  /** 'auto' follows the language; the others are for RTL readiness testing. */
  uiDirection: 'auto' | 'ltr' | 'rtl';
  blocksDirection: 'auto' | 'ltr' | 'rtl';
  textSize: 'small' | 'medium' | 'large' | 'larger';
  developer: boolean;
  showHiddenFiles: boolean;
  showAllPorts: boolean;
  lastProjectId?: string;
  consoleHeight: number;
  previewOpen: boolean;
  offlineHintDismissed?: boolean;
  /** Ellie-Dee beside the console, and whether she moves (UX 05). */
  ellie: boolean;
  ellieMotion: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  uiDirection: 'auto',
  blocksDirection: 'auto',
  textSize: 'medium',
  developer: false,
  showHiddenFiles: false,
  showAllPorts: false,
  consoleHeight: 220,
  previewOpen: true,
  ellie: true,
  ellieMotion: true,
};

export const settings = signal<Settings>(DEFAULT_SETTINGS);

export const project = signal<Project | null>(null);
export const projectList = signal<Project[]>([]);

export type SaveState =
  | { state: 'saved'; at: string }
  | { state: 'saving' }
  | { state: 'pending' }
  | { state: 'error'; kind: 'quota' | 'unavailable' | 'failed' }
  | { state: 'memory' };
export const saveState = signal<SaveState>({ state: 'saved', at: new Date().toISOString() });

export const catalogue = signal<Catalogue | null>(null);
export const boardLibraries = signal<{ manifest: BoardManifest; states: PackageState[] } | null>(null);
/** Libraries downloaded or imported into this browser, by id@version. */
export const storedLibraries = signal<Set<string>>(new Set());

export const activeFile = signal<string>('main.py');
export const sidebarTab = signal<'project' | 'pico' | 'libraries'>('project');
export const sidebarOpen = signal<boolean>(true);

/** Latest program generated from blocks, and its problems. */
export const generated = signal<GeneratedProgram | null>(null);
export const problems = signal<Problem[]>([]);

/** Where the user should look after an error (file and line, or a block). */
export const reveal = signal<{ file: string; line: number } | { blockId: string } | null>(null);

/** The board profile the user confirmed or the IDE inferred for this board. */
export const boardProfile = signal<{ id: BoardProfileId; certainty: 'certain' | 'likely' | 'unknown' } | null>(null);

export type OfflineStatus =
  | { state: 'unsupported' }
  | { state: 'not-prepared' }
  | { state: 'preparing'; done: number; total: number }
  | { state: 'ready'; version: string; preparedAt: string }
  | { state: 'incomplete'; missing: number }
  | { state: 'error'; message: string };
export const offlineStatus = signal<OfflineStatus>({ state: 'not-prepared' });
export const updateAvailable = signal<string | null>(null);
export const online = signal<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);

/** Set when an earlier board transfer did not finish (AT 09). */
export interface JournalRecord {
  id: string;
  kind: 'install' | 'startup' | 'save' | 'upload' | 'run';
  detail: string;
  files: { path: string; done: boolean }[];
  startedAt: string;
}
export const unfinishedTransfer = signal<JournalRecord | null>(null);

/**
 * The projects saved on the connected Pico and what /main.py runs (FILE 03, RUN 03),
 * read after connecting and after anything changes them. Null when not known.
 */
export const picoProjects = signal<(PicoProjectsScan & { boardId: string }) | null>(null);

export const isRunning = computed(() => connection.state.value === 'running');
export const canUseBoard = computed(() => connection.state.value === 'ready');

// ---------------------------------------------------------------- dialogs

export interface OpenDialog {
  id: number;
  render: () => ComponentChildren;
}
export const dialogs = signal<OpenDialog[]>([]);
let dialogId = 1;

/**
 * Show a dialog. `render` receives a `close` function; the returned promise
 * resolves with the value passed to it.
 */
export function showDialog<T>(render: (close: (value: T) => void) => ComponentChildren): Promise<T> {
  return new Promise<T>((resolve) => {
    const id = dialogId++;
    const close = (value: T) => {
      dialogs.value = dialogs.value.filter((d) => d.id !== id);
      resolve(value);
    };
    dialogs.value = [...dialogs.value, { id, render: () => render(close) }];
  });
}
