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
import { exportFileName, exportProject, importProject, ImportError } from '../project/archive';
import { StorageError } from '../project/storage';
import { STARTERS, type Starter } from '../project/starters';
import { t } from '../i18n';
import { downloadBytes } from '../ui/kit';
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
  return { blocks: { languageVersion: 0, blocks: [{ type: 'pico_start', x: 260, y: 40 }] } };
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
    else await newProject({ name: t('project.defaultName'), mode: 'blocks', starter: STARTERS[0] });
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

export async function importFromFile(file: File): Promise<{ ok: true; warnings: string[] } | { ok: false; message: string }> {
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    const result = importProject(file.name, data);
    await saveNow();
    await localStore.putProject(result.project);
    await loadProjectList();
    setOpenProject(result.project);
    const warnings = result.warnings.map((w) => t(w.key, w.params));
    consoleModel.notice(t('import.done', { name: result.project.name }), 'success');
    return { ok: true, warnings };
  } catch (err) {
    if (err instanceof ImportError) {
      return { ok: false, message: t(`import.error.${err.code}`, { ...err.params, file: file.name }) };
    }
    return { ok: false, message: t('import.error.bad-archive', { file: file.name }) };
  }
}

/**
 * Make an editable Python copy of a Blocks project (MODE 02). The original
 * stays unchanged and can be reopened at any time.
 */
export async function createPythonCopy(): Promise<void> {
  const p = project.value;
  const code = generated.value?.code;
  if (!p || p.mode !== 'blocks' || !code) return;
  await saveNow();
  const now = new Date().toISOString();
  const copy = createProject({
    name: t('project.pythonCopyName', { name: p.name }),
    mode: 'python',
    files: [{ path: 'main.py', content: code }],
    dependencies: p.dependencies,
    board: p.board,
  });
  copy.origin = { kind: 'python-copy', sourceId: p.id, sourceName: p.name, createdAt: now };
  await localStore.putProject(copy);
  await loadProjectList();
  setOpenProject(copy);
  consoleModel.notice(t('mode.copyCreated', { name: p.name }), 'info');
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
