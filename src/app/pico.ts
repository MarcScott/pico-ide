/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Projects saved on the Pico: save the open project under a chosen name
// (FILE 03), open one from the Pico (FILE 04), and choose which one runs on
// power up (RUN 03). The rules for names and folders are in project/pico.ts.

import { connection, consoleModel, localStore, picoProjects, problems, project, projectList } from './state';
import { t, formatDateTime } from '../i18n';
import { scanPicoProjects } from '../board/pico-projects';
import { dirname, joinPath, type BoardFS } from '../board/fs';
import { sha256Hex, utf8 } from '../transport/bytes';
import type { Context } from '../transport/connection';
import { ImportError, importFolder, projectEntries } from '../project/archive';
import { newId, type Project } from '../project/model';
import { StorageError } from '../project/storage';
import {
  STARTUP_PATH,
  backupFolder,
  filesToOpen,
  makeLauncher,
  staleFiles,
  type Launcher,
  type PicoEntry,
  type PicoProjectsScan,
  type StartupState,
} from '../project/pico';
import {
  TransferJournal,
  checkLibrariesBeforeRun,
  checkLibrariesFor,
  ensureConnected,
  recordDependencies,
  reportBoardError,
  requiredLibraries,
} from './board';
import { generatedFiles, loadProjectList, openProject, saveNow, setOpenProject, updateProject } from './projects';
import { askOpenFromPico, askRunOnPowerUp, askSaveToPico } from '../ui/dialogs/pico';
import { showRunProblems } from '../ui/dialogs/run';
import { alertDialog, choose } from '../ui/dialogs/basic';

/** Read what is saved on the connected Pico again. */
export async function refreshPicoProjects(): Promise<PicoProjectsScan | null> {
  const board = connection.board.value;
  if (!board || !connection.isConnected.value) {
    picoProjects.value = null;
    return null;
  }
  try {
    const scan = await connection.exclusive('op.pico.checking', (ctx) => scanPicoProjects(ctx.repl));
    picoProjects.value = { ...scan, boardId: board.uniqueId };
    return scan;
  } catch (err) {
    picoProjects.value = null;
    throw err;
  }
}

/** The file a saved project starts from: main.py made from blocks, or a Python project's entry. */
function entryOf(p: Pick<Project, 'mode' | 'entry'>): string {
  return p.mode === 'blocks' ? 'main.py' : p.entry;
}

/**
 * Make /main.py run `target`, or remove it when `target` is null. A main.py
 * the IDE did not make is copied to `backupDir` first if the user asked.
 * Returns true if it was copied.
 */
async function writeStartup(fs: BoardFS, target: Launcher | null, current: StartupState, backup: boolean, backupDir: string): Promise<boolean> {
  let backedUp = false;
  if (current.kind === 'other' && backup) {
    await fs.write(backupDir + STARTUP_PATH, await fs.read(STARTUP_PATH));
    backedUp = true;
  }
  if (target) await fs.write(STARTUP_PATH, utf8(makeLauncher(target)));
  else if (current.kind !== 'none') await fs.removeIfExists(STARTUP_PATH);
  return backedUp;
}

// ---------------------------------------------------------------- save (FILE 03)

/** Save the open project on the Pico under a name the user chooses, and optionally run it on power up. */
export async function saveToPico(opts: { runOnPowerUp?: boolean } = {}): Promise<boolean> {
  if (!project.value) return false;
  if (!(await ensureConnected())) return false;
  await saveNow();
  const board = connection.board.value;
  const p = project.value;
  if (!board || !p) return false;
  // The project.json saved on the Pico lists the libraries it needs, for Run on power up.
  recordDependencies(p, requiredLibraries(p));
  if (p.mode === 'blocks' && !generatedFiles(p).length) return false;

  let scan: PicoProjectsScan;
  let free: number;
  try {
    [scan, free] = await connection.exclusive('op.pico.checking', async (ctx) => [await scanPicoProjects(ctx.repl), (await ctx.fs.space()).free] as const);
    picoProjects.value = { ...scan, boardId: board.uniqueId };
  } catch (err) {
    reportBoardError(err, 'save');
    return false;
  }
  const size = Object.values(projectEntries(project.value!, generatedFiles(project.value!), { compact: true })).reduce((n, b) => n + b.length, 0);
  const choice = await askSaveToPico({ project: project.value!, scan, size, free, runOnPowerUp: !!opts.runOnPowerUp });
  if (!choice) return false;

  if (choice.runOnPowerUp) {
    if (p.mode === 'blocks' && problems.value.some((x) => x.severity === 'error')) {
      await showRunProblems(problems.value);
      return false;
    }
    if ((await checkLibrariesBeforeRun(project.value!, requiredLibraries(project.value!))) === 'cancel') return false;
  }

  // Build the files now, from the project as it is after any library changes.
  const final = project.value!;
  const entries = projectEntries(final, generatedFiles(final), { compact: true });
  // project.json first: if saving stops part way, the folder is still recognised as this
  // project's, and saving again finishes it.
  const order = ['project.json', ...Object.keys(entries).filter((f) => f !== 'project.json').sort()];
  const plan = choice.plan;
  const previous = plan.kind === 'update' ? plan.existing.meta : plan.kind === 'move' ? plan.mine.meta : plan.kind === 'replace' ? (plan.mine?.meta ?? null) : null;
  // The project's own folder, when it moves to the new name (or only its capital letters change).
  const moveFrom =
    plan.kind === 'move' ? plan.mine.path : plan.kind === 'replace' && plan.mine ? plan.mine.path : plan.kind === 'update' && plan.existing.path !== plan.path ? plan.existing.path : null;
  const backupDir = backupFolder();
  const journal = new TransferJournal('save');
  let startupBackedUp = false;
  try {
    startupBackedUp = await connection.exclusive(
      'op.pico.saving',
      async (ctx) => {
        await journal.begin('save', order.map((f) => joinPath(plan.path, f)), plan.name);
        if (plan.kind === 'replace') {
          if (choice.backupProject) {
            await ctx.fs.mkdirs(dirname(backupDir + plan.existing.path));
            await ctx.fs.rename(plan.existing.path, backupDir + plan.existing.path);
          } else {
            await ctx.fs.removeTree(plan.existing.path);
          }
        }
        if (moveFrom) await ctx.fs.rename(moveFrom, plan.path);
        await ctx.fs.mkdirs(plan.path);
        await writeFolder(ctx, plan.path, order, entries, journal);
        const stale = staleFiles(previous, order);
        for (const f of stale) await ctx.fs.removeIfExists(joinPath(plan.path, f));
        const folders = [...new Set(stale.filter((f) => f.includes('/')).map((f) => dirname(joinPath(plan.path, f))))];
        await ctx.fs.removeEmptyDirs(folders.sort((a, b) => b.length - a.length));
        let backedUp = false;
        if (choice.runOnPowerUp) {
          backedUp = await writeStartup(ctx.fs, { folder: plan.path, entry: entryOf(final) }, scan.startup, choice.backupStartup, backupDir);
        }
        await journal.end();
        return backedUp;
      },
      { name: plan.name },
    );
  } catch (err) {
    reportBoardError(err, 'save');
    await refreshPicoProjects().catch(() => undefined);
    return false;
  }
  const at = new Date().toISOString();
  updateProject((x) => ({ ...x, savedOnPico: { ...x.savedOnPico, [board.uniqueId]: { folder: plan.path, at } } }), { touch: false });
  await refreshPicoProjects().catch(() => undefined);
  consoleModel.notice(t('picoSave.done', { name: plan.name, folder: plan.path }), 'success');
  if (plan.kind === 'replace' && choice.backupProject) {
    consoleModel.notice(t('picoSave.backedUp', { name: plan.existing.name, folder: backupDir + plan.existing.path }), 'info');
  }
  if (choice.runOnPowerUp) {
    if (startupBackedUp) consoleModel.notice(t('powerUp.backedUp', { folder: backupDir }), 'info');
    consoleModel.notice(t('powerUp.done', { name: plan.name }), 'success');
  }
  return true;
}

/** Write the files that differ from what is in the folder. Each write is checked (FILE 02). */
async function writeFolder(ctx: Context, folder: string, order: string[], entries: Record<string, Uint8Array>, journal: TransferJournal): Promise<void> {
  const targets = order.map((f) => ({ path: joinPath(folder, f), data: entries[f] }));
  const hashes = await ctx.fs.hashMany(targets.map((f) => f.path));
  const changed: typeof targets = [];
  for (const f of targets) {
    if (hashes[f.path] === (await sha256Hex(f.data))) await journal.fileDone(f.path);
    else changed.push(f);
  }
  for (const [i, f] of changed.entries()) {
    ctx.progress({ done: i, total: changed.length }, 'op.pico.writing', { name: f.path, n: i + 1, total: changed.length });
    if (dirname(f.path) !== folder) await ctx.fs.mkdirs(dirname(f.path));
    await ctx.fs.write(f.path, f.data);
    await journal.fileDone(f.path);
  }
}

// ---------------------------------------------------------------- run on power up (RUN 03)

/** Choose which project saved on the Pico runs on power up, or that none does. */
export async function chooseRunOnPowerUp(): Promise<void> {
  if (!(await ensureConnected())) return;
  await saveNow();
  let scan: PicoProjectsScan | null;
  try {
    scan = await refreshPicoProjects();
  } catch (err) {
    reportBoardError(err, 'startup');
    return;
  }
  if (!scan) return;
  const answer = await askRunOnPowerUp({ project: project.value, scan });
  if (!answer) return;
  const { choice } = answer;
  if (choice.kind === 'save-this') {
    await saveToPico({ runOnPowerUp: true });
    return;
  }
  let target: Launcher | null = null;
  let name = '';
  if (choice.kind === 'project') {
    const meta = choice.entry.meta!;
    target = { folder: choice.entry.path, entry: entryOf(meta) };
    name = choice.entry.name;
    if ((await checkLibrariesFor(meta.dependencies)) === 'cancel') return;
  }
  const current = scan.startup;
  const backupDir = backupFolder();
  const journal = new TransferJournal('startup');
  try {
    const backedUp = await connection.exclusive('op.powerUp.writing', async (ctx) => {
      await journal.begin('startup', [STARTUP_PATH], name);
      const b = await writeStartup(ctx.fs, target, current, answer.backup, backupDir);
      await journal.fileDone(STARTUP_PATH);
      await journal.end();
      return b;
    });
    if (backedUp) consoleModel.notice(t('powerUp.backedUp', { folder: backupDir }), 'info');
    consoleModel.notice(target ? t('powerUp.done', { name }) : t('powerUp.cleared'), 'success');
  } catch (err) {
    reportBoardError(err, 'startup');
  }
  await refreshPicoProjects().catch(() => undefined);
}

// ---------------------------------------------------------------- open (FILE 04)

/** Open a project saved on the Pico. Nothing on the Pico changes and nothing runs. */
export async function openFromPico(chosen?: PicoEntry): Promise<void> {
  if (!(await ensureConnected())) return;
  await saveNow();
  const board = connection.board.value;
  if (!board) return;
  if (!chosen) {
    let scan: PicoProjectsScan | null;
    try {
      scan = await refreshPicoProjects();
    } catch (err) {
      reportBoardError(err, 'open');
      return;
    }
    if (!scan) return;
    chosen = (await askOpenFromPico(scan)) ?? undefined;
  }
  const meta = chosen?.meta;
  if (!chosen || !meta) return;
  const folder = chosen.path;
  const wanted = ['project.json', ...filesToOpen(meta)];
  let files: Record<string, Uint8Array>;
  try {
    files = await connection.exclusive(
      'op.pico.reading',
      async (ctx) => {
        const paths = wanted.map((f) => joinPath(folder, f));
        const stats = await ctx.fs.statMany(paths);
        const out: Record<string, Uint8Array> = {};
        for (const [i, f] of wanted.entries()) {
          if (!stats[paths[i]] || stats[paths[i]]!.isDir) continue;
          ctx.progress({ done: i, total: wanted.length });
          out[f] = await ctx.fs.read(paths[i]);
        }
        return out;
      },
      { name: chosen.name },
    );
  } catch (err) {
    reportBoardError(err, 'open');
    return;
  }

  let opened: ReturnType<typeof importFolder>;
  try {
    opened = importFolder(files);
  } catch (err) {
    if (!(err instanceof ImportError)) throw err;
    await alertDialog({ title: t('picoOpen.failed'), message: t(`import.error.${err.code}`, { name: chosen.name, ...err.params }), kind: 'error' });
    return;
  }
  const fromPico = opened.project;
  const id = opened.sourceId;
  const record = { [board.uniqueId]: { folder, at: new Date().toISOString() } };
  const existing = id ? (project.value?.id === id ? project.value : projectList.value.find((x) => x.id === id)) : undefined;
  let toOpen: Project;
  if (existing) {
    const keep = await choose({
      title: t('picoOpen.conflict.title'),
      message: t('picoOpen.conflict.message', {
        name: existing.name,
        browser: formatDateTime(existing.updatedAt),
        pico: formatDateTime(fromPico.updatedAt),
      }),
      options: [
        { value: 'browser', label: t('picoOpen.conflict.browser') },
        { value: 'copy', label: t('picoOpen.conflict.copy') },
        { value: 'replace', label: t('picoOpen.conflict.replace'), variant: 'danger' },
      ],
    });
    if (!keep) return;
    if (keep === 'browser') return openProject(existing.id);
    toOpen =
      keep === 'replace'
        ? { ...fromPico, id: existing.id, createdAt: existing.createdAt, exportedAt: existing.exportedAt, savedOnPico: { ...existing.savedOnPico, ...record } }
        : // A copy is a new project, so it is not saved on the Pico yet.
          { ...fromPico, id: newId(), name: t('project.copyName', { name: fromPico.name }) };
  } else {
    // Keep the id, so saving it again updates the same folder.
    toOpen = id ? { ...fromPico, id, savedOnPico: record } : fromPico;
  }
  try {
    await localStore.putProject(toOpen);
  } catch (err) {
    const kind = err instanceof StorageError ? err.kind : 'failed';
    consoleModel.notice(t(`save.error.${kind}`), 'error');
  }
  await loadProjectList();
  setOpenProject(toOpen);
  consoleModel.notice(t('picoOpen.done', { name: chosen.name }), 'success');
  for (const w of opened.warnings) consoleModel.notice(t(w.key, w.params), 'warning');
  const missing = filesToOpen(meta).filter((f) => !(f in files));
  if (missing.length) consoleModel.notice(t('picoOpen.missing', { files: missing.join(', ') }), 'warning');
}
