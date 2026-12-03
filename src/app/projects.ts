/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Project actions: autosave, create, open, rename, duplicate, delete,
// export, import and "Create Python copy" (PROJ 01-04, MODE 01-03).

import { batch } from '@preact/signals';
import {
  activeFile,
  consoleModel,
  generated,
  localStore,
  project,
  projectList,
  saveState,
  settings,
} from './state';
import { createProject, newId, type Project, type ProjectFile } from '../project/model';
import {
  BUNDLE_LIMITS,
  allProjectsFileName,
  exportFileName,
  exportProject,
  exportProjects,
  importFile,
  ImportError,
  type FileImport,
} from '../project/archive';
import { StorageError } from '../project/storage';
import type { Starter } from '../project/starters';
import { t } from '../i18n';
import { downloadBytes } from '../ui/kit';
import { choose } from '../ui/dialogs/basic';
import { sha256Hex } from '../transport/bytes';
import { saveSettings } from './settings';

const SAVE_DELAY_MS = 400;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

/** Change the open project. Saving happens shortly after (PROJ 02, QUAL 01). */
export function updateProject(change: (p: Project) => Project, opts: { touch?: boolean } = {}): void {
  const current = project.value;
  if (!current) return;
  const next = change(current);
  if (next === current) return;
  project.value = opts.touch === false ? next : { ...next, updatedAt: new Date().toISOString() };
  scheduleSave();
}

export function scheduleSave(): void {
  if (!localStore.persistent) {
    saveState.value = { state: 'memory' };
    return;
  }
  saveState.value = { state: 'pending' };
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void saveNow(), SAVE_DELAY_MS);
}

export async function saveNow(): Promise<void> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const p = project.value;
  if (!p) return;
  if (!localStore.persistent) {
    saveState.value = { state: 'memory' };
    return;
  }
  saveState.value = { state: 'saving' };
  try {
    await localStore.putProject(p);
    saveState.value = { state: 'saved', at: new Date().toISOString() };
    projectList.value = [...projectList.value.filter((x) => x.id !== p.id), p];
  } catch (err) {
    const kind = err instanceof StorageError ? err.kind : 'failed';
    saveState.value = { state: 'error', kind };
    consoleModel.notice(t(`save.error.${kind}`), 'error');
  }
}

export async function loadProjectList(): Promise<void> {
  projectList.value = await localStore.listProjects();
}

export async function openProject(id: string): Promise<void> {
  await saveNow();
  const p = projectList.value.find((x) => x.id === id) ?? (await localStore.getProject(id));
  if (!p) return;
  setOpenProject(p);
}

export function setOpenProject(p: Project): void {
  batch(() => {
    project.value = p;
    generated.value = null;
    activeFile.value = p.mode === 'python' ? p.entry : 'main.py';
  });
  void saveSettings({ ...settings.value, lastProjectId: p.id });
}

export async function newProject(opts: { name: string; mode: 'blocks' | 'python'; starter?: Starter }): Promise<void> {
  await saveNow();
  const s = opts.starter;
  const p = s
    ? createProject({
        name: opts.name,
        mode: s.mode,
        files: s.files?.map((f) => ({ ...f })),
        blocks: s.blocks ? structuredClone(s.blocks) : undefined,
        dependencies: s.dependencies,
        starter: s.id,
      })
    : createProject({ name: opts.name, mode: opts.mode, blocks: opts.mode === 'blocks' ? emptyBlocks() : undefined });
  setOpenProject(p);
  scheduleSave();
}

export function emptyBlocks(): unknown {
  return { blocks: { languageVersion: 0, blocks: [{ type: 'pico_start', x: 40, y: 40 }] } };
}

export async function renameProject(id: string, name: string): Promise<void> {
  if (project.value?.id === id) {
    updateProject((p) => ({ ...p, name }));
    return;
  }
  const p = await localStore.getProject(id);
  if (!p) return;
  const next = { ...p, name, updatedAt: new Date().toISOString() };
  await localStore.putProject(next);
  await loadProjectList();
}

export async function duplicateProject(id: string): Promise<void> {
  await saveNow();
  const p = project.value?.id === id ? project.value : await localStore.getProject(id);
  if (!p) return;
  const now = new Date().toISOString();
  const copy: Project = {
    ...structuredClone(p),
    id: newId(),
    name: t('project.copyName', { name: p.name }),
    createdAt: now,
    updatedAt: now,
    exportedAt: undefined,
    installedAt: undefined,
    installedFingerprint: undefined,
    // A copy is a different project: it is not saved on any Pico yet (FILE 03).
    savedOnPico: undefined,
  };
  await localStore.putProject(copy);
  await loadProjectList();
}

export async function deleteProject(id: string): Promise<void> {
  await localStore.deleteProject(id);
  await loadProjectList();
  if (project.value?.id === id) {
    const next = projectList.value.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (next) setOpenProject(next);
    else await newProject({ name: t('project.defaultName'), mode: 'blocks' });
  }
}

/** Files generated from blocks, included in exports so they run without the IDE. */
export function generatedFiles(p: Project): ProjectFile[] {
  if (p.mode !== 'blocks') return [];
  const code = generated.value?.code;
  return code ? [{ path: 'main.py', content: code }] : [];
}

export async function exportCurrentProject(): Promise<void> {
  const p = project.value;
  if (!p) return;
  await saveNow();
  const data = exportProject(p, generatedFiles(p));
  downloadBytes(exportFileName(p), data, 'application/zip');
  updateProject((x) => ({ ...x, exportedAt: new Date().toISOString() }), { touch: false });
  consoleModel.notice(t('export.done', { name: exportFileName(p) }), 'success');
}

/**
 * Export every project in this browser to one file, to move them to another
 * web address or computer, or to keep them before clearing data (PROJ 01, QUAL 03).
 */
export async function exportAllProjects(): Promise<void> {
  await saveNow();
  const current = project.value;
  // The open project is not in the list when the browser cannot save.
  const list = [...projectList.value.filter((p) => p.id !== current?.id), ...(current ? [current] : [])].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  if (!list.length) return;
  const name = allProjectsFileName();
  const data = exportProjects(
    list.map((p) => ({ project: p, generated: p.id === current?.id ? generatedFiles(p) : [] })),
    t('export.allReadme', { count: list.length, app: t('app.shortName') }),
  );
  downloadBytes(name, data, 'application/zip');
  consoleModel.notice(t('export.allDone', { count: list.length, name }), 'success');
  const at = new Date().toISOString();
  if (current) updateProject((x) => ({ ...x, exportedAt: at }), { touch: false });
  try {
    for (const p of list) if (p.id !== current?.id) await localStore.putProject({ ...p, exportedAt: at });
    await loadProjectList();
  } catch {
    // The file is already saved. Only the "Exported to a file" status of those projects is missing.
  }
}

export interface ImportedItem {
  /** The chosen file's name, or the project's name inside an all-projects file. */
  name: string;
  project?: Project;
  /** Things the user should know about the imported project, ready to show. */
  notes: string[];
  /** Why it was not imported. */
  error?: ImportError | StorageError;
}

export interface ImportReport {
  /** True when one of the chosen files held all projects. */
  bundle: boolean;
  items: ImportedItem[];
}

/**
 * Import chosen files: single projects, Python files and all-projects files
 * (PROJ 01, PROJ 03). Each project is checked on its own and added as a new
 * project, so nothing is replaced, even when names are the same. Nothing runs
 * and the Pico is not used.
 */
export async function importFiles(files: File[]): Promise<ImportReport> {
  const several = files.length > 1;
  let bundle = false;
  const items: ImportedItem[] = [];
  for (const file of files) {
    const read = await readChosenFile(file, several);
    bundle ||= read.bundle;
    for (const item of read.items) {
      items.push({
        name: item.name,
        project: item.result?.project,
        notes: item.result?.warnings.map((w) => t(w.key, w.params)) ?? [],
        error: item.error,
      });
    }
  }
  await saveNow();
  let storageError: StorageError | null = null;
  for (const item of items) {
    if (!item.project) continue;
    try {
      if (storageError) throw storageError; // the browser is full: the rest will not fit either
      await localStore.putProject(item.project);
    } catch (err) {
      storageError = err instanceof StorageError ? err : new StorageError('failed', String(err));
      item.error = storageError;
      item.project = undefined;
    }
  }
  await loadProjectList();
  const imported = items.flatMap((i) => (i.project ? [i.project] : []));
  if (imported.length) {
    // One project opens, as before. When several arrive together, open the one changed most recently.
    const open = imported.length === 1 ? imported[0] : [...imported].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    setOpenProject(open);
    const single = !several && !bundle;
    consoleModel.notice(single ? t('import.done', { name: open.name }) : t('import.doneMany', { count: imported.length }), 'success');
  }
  return { bundle, items };
}

async function readChosenFile(file: File, keepTimes: boolean): Promise<FileImport> {
  const refuse = (error: ImportError): FileImport => ({ bundle: false, items: [{ name: file.name, error }] });
  // Very large files are refused before they are read into memory.
  if (file.size > BUNDLE_LIMITS.archiveBytes) {
    return refuse(new ImportError('too-large', 'File is too large', { limit: BUNDLE_LIMITS.archiveBytes }));
  }
  let data: Uint8Array;
  try {
    data = new Uint8Array(await file.arrayBuffer());
  } catch (err) {
    return refuse(new ImportError('bad-archive', `Could not read the file: ${String((err as Error)?.message ?? err)}`));
  }
  return importFile(file.name, data, { keepTimes });
}

/** The Python copy of a Blocks project that changed most recently, if there is one. */
export function pythonCopyOf(blocksId: string): Project | undefined {
  return projectList.value
    .filter((x) => x.origin?.kind === 'python-copy' && x.origin.sourceId === blocksId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

/** The Blocks project a Python copy was made from, if it is still in this browser. */
export function blocksSourceOf(p: Project): Project | undefined {
  const id = p.origin?.sourceId;
  return id ? projectList.value.find((x) => x.id === id && x.mode === 'blocks') : undefined;
}

/**
 * Open the Python copy of the open Blocks project, or make one if there is
 * none (MODE 02). When the blocks have changed since the copy was made, the
 * copy is updated to match them. If its code was changed too, ask first, as
 * updating loses those changes (MODE 03).
 */
export async function openPythonCopy(): Promise<void> {
  const p = project.value;
  const code = generated.value?.code;
  if (!p || p.mode !== 'blocks' || !code) return;
  const found = pythonCopyOf(p.id);
  if (!found) return createPythonCopy(p, code);
  await saveNow();
  const copy = (await localStore.getProject(found.id)) ?? found;
  const now = await sha256Hex(code);
  const made = copy.origin?.fingerprint;
  const main = copy.files.find((f) => f.path === 'main.py');
  const current = main && copy.files.length === 1 ? await sha256Hex(main.content) : undefined;
  // Unchanged blocks, or a copy that already has their code: open it as it is.
  if (made === now || current === now) return openProject(copy.id);
  // Copies made before fingerprints were kept might have been changed.
  const edited = made === undefined || current !== made;
  const choice = edited
    ? await choose({
        title: t('mode.update.title'),
        message: t('mode.update.message', { name: copy.name }),
        options: [
          { value: 'open', label: t('mode.update.open') },
          { value: 'update', label: t('mode.update.update'), variant: 'danger' },
        ],
      })
    : 'update';
  if (choice === 'open') return openProject(copy.id);
  if (choice !== 'update') return;
  const updated: Project = {
    ...copy,
    entry: 'main.py',
    // Other files the user added stay. The blocks only make main.py.
    files: [{ path: 'main.py', content: code }, ...copy.files.filter((f) => f.path !== 'main.py')],
    dependencies: p.dependencies,
    board: p.board,
    origin: { kind: 'python-copy', sourceId: p.id, sourceName: p.name, createdAt: copy.origin?.createdAt ?? new Date().toISOString(), fingerprint: now },
    updatedAt: new Date().toISOString(),
  };
  await localStore.putProject(updated);
  await loadProjectList();
  setOpenProject(updated);
  consoleModel.notice(t('mode.copyUpdated', { name: copy.name }), 'info');
}

/** Make an editable Python copy of a Blocks project. The original stays unchanged. */
async function createPythonCopy(p: Project, code: string): Promise<void> {
  await saveNow();
  const now = new Date().toISOString();
  const copy = createProject({
    name: pythonCopyName(p.name),
    mode: 'python',
    files: [{ path: 'main.py', content: code }],
    dependencies: p.dependencies,
    board: p.board,
  });
  copy.origin = { kind: 'python-copy', sourceId: p.id, sourceName: p.name, createdAt: now, fingerprint: await sha256Hex(code) };
  await localStore.putProject(copy);
  await loadProjectList();
  setOpenProject(copy);
  consoleModel.notice(t('mode.copyCreated', { name: p.name }), 'info');
}

/** "Blink (Python)", or "Blink (Python 2)" and so on when that name is taken. */
function pythonCopyName(name: string): string {
  const taken = new Set(projectList.value.map((x) => x.name));
  let copyName = t('project.pythonCopyName', { name });
  for (let n = 2; taken.has(copyName); n++) copyName = t('project.pythonCopyNameNumbered', { name, number: n });
  return copyName;
}

// ---------------------------------------------------------------- files in a Python project

export function setFileContent(path: string, content: string): void {
  updateProject((p) => {
    const file = p.files.find((f) => f.path === path);
    if (!file || file.content === content) return p;
    return { ...p, files: p.files.map((f) => (f.path === path ? { ...f, content } : f)) };
  });
}

export function addFile(path: string, content = ''): void {
  updateProject((p) => ({ ...p, files: [...p.files, { path, content }].sort((a, b) => a.path.localeCompare(b.path)) }));
  activeFile.value = path;
}

export function renameFile(from: string, to: string): void {
  updateProject((p) => ({
    ...p,
    entry: p.entry === from ? to : p.entry,
    files: p.files.map((f) => (f.path === from ? { ...f, path: to } : f)).sort((a, b) => a.path.localeCompare(b.path)),
  }));
  if (activeFile.value === from) activeFile.value = to;
}

export function deleteFile(path: string): void {
  updateProject((p) => ({ ...p, files: p.files.filter((f) => f.path !== path) }));
  if (activeFile.value === path) activeFile.value = project.value?.entry ?? 'main.py';
}

export function setEntry(path: string): void {
  updateProject((p) => ({ ...p, entry: path }));
}
