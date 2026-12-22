/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Board actions: connect, run, stop, restart, library installs, and repair
// after an interrupted transfer. Saving projects on the Pico and choosing what
// runs on power up are in pico.ts.

import {
  boardLibraries,
  boardProfile,
  catalogue,
  connection,
  consoleModel,
  generated,
  localStore,
  problems,
  project,
  reveal,
  settings,
  picoProjects,
  unfinishedTransfer,
  type JournalRecord,
} from './state';
import { t } from '../i18n';
import { REJOIN_TIMEOUT_MS, RUN_DIR, type Context } from '../transport/connection';
import type { Rejoin } from '../transport/repl';
import { TransportError, isTransportError } from '../transport/errors';
import { WebSerialChannel, grantedPorts, reopenPort, requestPort, serialSupport } from '../transport/webserial';
import { forwardingKeys } from './keys';
import { guessProfile } from '../board/identify';
import { getProfile, type BoardProfileId } from '../board/profiles';
import { joinPath, TEMP_SUFFIX } from '../board/fs';
import { sha256Hex, utf8 } from '../transport/bytes';
import { connectionErrorKey, explain, parseTraceback, projectFrame } from './errors';
import { importedModules, type Dependency, type Project, type ProjectFile } from '../project/model';
import { entryKey, providerOf, type CatalogueEntry } from '../packages/catalogue';
import {
  executeInstall,
  executeRemove,
  isRejection,
  planContext,
  planInstall,
  planRemove,
  unfinished,
  type InstallJournal,
} from '../packages/installer';
import { packageFiles, refreshBoardLibraries, LibraryUnavailable } from './libraries';
import { updateProject, saveNow } from './projects';
import {
  showConnectionProblem,
  showUnfinishedTransfer,
  confirmBoardProfile,
} from '../ui/dialogs/connection';
import { showRunProblems, askAboutLibraries, showStopFailed, type LibraryNeed } from '../ui/dialogs/run';
import { confirmLibraryInstall, showLibraryRejection, confirmLibraryRemove } from '../ui/dialogs/libraries';
import { alertDialog } from '../ui/dialogs/basic';
import { ellie } from './ellie';
import { refreshPicoProjects } from './pico';

let lastPort: SerialPort | null = null;

/** Find the Pico's port again after its USB setup changes, such as when it starts acting as a keyboard. */
const rejoinPort: Rejoin = async (lost) => {
  if (!(lost instanceof WebSerialChannel)) return null;
  const next = await reopenPort(lost.port, REJOIN_TIMEOUT_MS);
  if (next) lastPort = next.port;
  return next;
};

// ---------------------------------------------------------------- connection

export async function connect(port?: SerialPort): Promise<boolean> {
  const support = serialSupport();
  if (support !== 'supported') {
    await showConnectionProblem(new TransportError(support, 'Web Serial unavailable'));
    return false;
  }
  try {
    const chosen = port ?? (await requestPort(settings.value.showAllPorts));
    const board = await connection.connect(() => WebSerialChannel.open(chosen), rejoinPort);
    lastPort = chosen;
    const guess = guessProfile(board);
    boardProfile.value = guess.profile ? { id: guess.profile, certainty: guess.certainty } : null;
    consoleModel.notice(
      t('conn.connected', { board: board.machine, version: board.version }),
      'success',
    );
    await afterConnect(guess.profile, guess.certainty);
    return true;
  } catch (err) {
    const e = isTransportError(err) ? err : new TransportError('open-failed', String((err as Error)?.message ?? err));
    if (e.code === 'no-port-selected') {
      consoleModel.notice(t('conn.err.noPort'), 'info');
      return false;
    }
    consoleModel.notice(t(connectionErrorKey(e)), 'error');
    await showConnectionProblem(e);
    return false;
  }
}

/** Reconnect to a port this site was allowed to use before, without the chooser. */
export async function reconnect(): Promise<boolean> {
  const ports = await grantedPorts();
  const match =
    ports.find((p) => p === lastPort) ??
    ports.find((p) => {
      const a = p.getInfo();
      const b = lastPort?.getInfo();
      return b && a.usbVendorId === b.usbVendorId && a.usbProductId === b.usbProductId;
    }) ??
    (ports.length === 1 ? ports[0] : undefined);
  if (!match) return connect();
  return connect(match);
}

async function afterConnect(guess: BoardProfileId | null, certainty: 'certain' | 'likely' | 'unknown'): Promise<void> {
  const p = project.value;
  // Board profile (CON 02): offer a correction when it differs or is uncertain.
  if (p && guess && guess !== p.board) {
    const choice = await confirmBoardProfile(guess, p.board, certainty);
    if (choice) updateProject((x) => ({ ...x, board: choice }));
  } else if (p && certainty === 'unknown') {
    const choice = await confirmBoardProfile(guess ?? p.board, p.board, certainty);
    if (choice && choice !== p.board) updateProject((x) => ({ ...x, board: choice }));
  }
  if (guess && !getProfile(guess).validated) {
    consoleModel.notice(t('conn.unvalidatedBoard', { board: t(getProfile(guess).nameKey) }), 'warning');
  }
  await refreshBoardLibraries();
  await checkUnfinished();
  // What is saved on this Pico, for the status bar and the Pico files (FILE 03).
  await refreshPicoProjects().catch(() => undefined);
}

export async function disconnect(): Promise<void> {
  const wasRunning = connection.state.value === 'running';
  await connection.disconnect();
  boardLibraries.value = null;
  picoProjects.value = null;
  consoleModel.notice(t(wasRunning ? 'conn.disconnectedRunning' : 'conn.disconnected'), wasRunning ? 'warning' : 'info');
}

// The board can disappear at any time; report it once.
connection.state.subscribe((state) => {
  if (state === 'disconnected' && connection.error.value?.code === 'device-lost') {
    consoleModel.notice(t('conn.err.lost'), 'error');
    boardLibraries.value = null;
    picoProjects.value = null;
    connection.error.value = null;
  }
});

// The port drops for a moment when the Pico's USB setup changes (it starts or
// stops acting as a keyboard). Say so, so a pause in the output is explained.
let rejoinNoticeShown = false;
connection.rejoining.subscribe((on) => {
  if (on) {
    rejoinNoticeShown = true;
    consoleModel.notice(t('conn.rejoining'), 'info', false);
  } else if (rejoinNoticeShown) {
    rejoinNoticeShown = false;
    if (connection.isConnected.value) consoleModel.notice(t('conn.rejoined'), 'info', false);
  }
});

/** True if Python files use MicroPython's runtime USB, which makes the serial port drop and come back. */
export function usesRuntimeUsb(files: ProjectFile[]): boolean {
  return files.some((f) => f.path.endsWith('.py') && /\busb\.device\b|\bUSBDevice\b/.test(f.content));
}

// ---------------------------------------------------------------- journal (AT 09)

const JOURNAL_KEY = 'current';

export class TransferJournal implements InstallJournal {
  private record: JournalRecord | null = null;
  constructor(private readonly kind: JournalRecord['kind']) {}
  async begin(_kind: string, files: string[], detail: string): Promise<void> {
    this.record = {
      id: JOURNAL_KEY,
      kind: this.kind,
      detail,
      files: files.map((path) => ({ path, done: false })),
      startedAt: new Date().toISOString(),
    };
    await localStore.putJournal(JOURNAL_KEY, this.record).catch(() => undefined);
  }
  async fileDone(path: string): Promise<void> {
    if (!this.record) return;
    this.record.files = this.record.files.map((f) => (f.path === path ? { ...f, done: true } : f));
    await localStore.putJournal(JOURNAL_KEY, this.record).catch(() => undefined);
  }
  async end(): Promise<void> {
    this.record = null;
    await localStore.deleteJournal(JOURNAL_KEY).catch(() => undefined);
  }
}

/** After connecting, report work that did not finish last time (FILE 02, PKG 07). */
async function checkUnfinished(): Promise<void> {
  const record = await localStore.getJournal<JournalRecord>(JOURNAL_KEY).catch(() => undefined);
  const manifestUnfinished = boardLibraries.value ? unfinished(boardLibraries.value.manifest) : [];
  let temps: string[] = [];
  try {
    temps = await connection.exclusive('op.files.check', (ctx) => ctx.fs.findTempFiles('/'));
  } catch {
    temps = [];
  }
  if (!record && !manifestUnfinished.length && !temps.length) return;
  const rec: JournalRecord =
    record ?? {
      id: JOURNAL_KEY,
      kind: 'install',
      detail: manifestUnfinished.join(', '),
      files: [],
      startedAt: '',
    };
  unfinishedTransfer.value = rec;
  const repair = await showUnfinishedTransfer(rec, manifestUnfinished, temps);
  if (repair) await repairBoard(manifestUnfinished, temps);
  else if (repair === false) {
    await localStore.deleteJournal(JOURNAL_KEY).catch(() => undefined);
    unfinishedTransfer.value = null;
  }
}

/** Remove partial files and finish interrupted library installs. */
async function repairBoard(packages: string[], temps: string[]): Promise<void> {
  try {
    await connection.exclusive('op.repair', async (ctx) => {
      for (const path of temps) await ctx.fs.removeIfExists(path);
    });
    const cat = catalogue.value;
    for (const id of packages) {
      const entry = cat?.packages.find((p) => p.id === id);
      if (entry) await installLibrary(entry, { repair: true });
    }
    const record = unfinishedTransfer.value;
    await localStore.deleteJournal(JOURNAL_KEY).catch(() => undefined);
    unfinishedTransfer.value = null;
    if (record?.kind === 'startup') consoleModel.notice(t('repair.startupAgain'), 'warning');
    if (record?.kind === 'save') consoleModel.notice(t('repair.saveAgain', { name: record.detail }), 'warning');
    consoleModel.notice(t('repair.done'), 'success');
  } catch (err) {
    reportBoardError(err, 'repair');
  }
}

// ---------------------------------------------------------------- running

/** Libraries a program needs, from its imports (Python) or blocks. */
export function requiredLibraries(p: Project): CatalogueEntry[] {
  const cat = catalogue.value;
  if (!cat) return [];
  const projectModules = new Set(p.files.filter((f) => f.path.endsWith('.py')).map((f) => f.path.replace(/\.py$/, '').split('/')[0]));
  const modules = new Set<string>();
  if (p.mode === 'blocks') {
    for (const m of generated.value?.libraries ?? []) modules.add(m);
  } else {
    for (const f of p.files) if (f.path.endsWith('.py')) for (const m of importedModules(f.content)) modules.add(m);
  }
  const out: CatalogueEntry[] = [];
  for (const m of modules) {
    if (projectModules.has(m)) continue;
    const entry = providerOf(cat, m);
    if (entry && !out.includes(entry)) out.push(entry);
  }
  return out;
}

/** Keep the project's dependency list in step with what it uses (PKG 05). */
export function recordDependencies(p: Project, needed: CatalogueEntry[]): void {
  const deps: Dependency[] = [...p.dependencies];
  let changed = false;
  for (const e of needed) {
    if (!deps.some((d) => d.name === e.id)) {
      deps.push({ name: e.id, version: e.version });
      changed = true;
    }
  }
  if (changed) updateProject((x) => ({ ...x, dependencies: deps }), { touch: false });
}

/** Check libraries on the board before running (PKG 06, AT 05). */
export async function checkLibrariesBeforeRun(p: Project, needed: CatalogueEntry[]): Promise<'ok' | 'cancel'> {
  if (!needed.length) return 'ok';
  await refreshBoardLibraries();
  const states = boardLibraries.value?.states ?? [];
  const needs: LibraryNeed[] = [];
  for (const entry of needed) {
    const state = states.find((s) => s.id === entry.id);
    const wanted = p.dependencies.find((d) => d.name === entry.id)?.version ?? entry.version;
    const versionConflict = wanted !== entry.version;
    if (state?.status === 'installed' && state.shadows.length === 0 && !versionConflict) continue;
    needs.push({ entry, state: state ?? null, wantedVersion: wanted });
  }
  if (!needs.length) return 'ok';
  const choice = await askAboutLibraries(needs);
  if (choice === 'cancel') return 'cancel';
  if (choice === 'install') {
    for (const need of needs) {
      if (need.state?.status !== 'installed') {
        const ok = await installLibrary(need.entry);
        if (!ok) return 'cancel';
      }
    }
    if (needs.some((n) => n.wantedVersion !== n.entry.version)) {
      updateProject((x) => ({
        ...x,
        dependencies: x.dependencies.map((d) => {
          const n = needs.find((nn) => nn.entry.id === d.name);
          return n ? { name: d.name, version: n.entry.version } : d;
        }),
      }));
    }
  }
  return 'ok';
}

/**
 * Check the libraries a saved project needs before it runs on power up. Only
 * missing ones are offered: that project is not open, so its versions stay as they are.
 */
export async function checkLibrariesFor(deps: Dependency[]): Promise<'ok' | 'cancel'> {
  const cat = catalogue.value;
  if (!cat || !deps.length) return 'ok';
  await refreshBoardLibraries();
  const states = boardLibraries.value?.states ?? [];
  const needs: LibraryNeed[] = [];
  for (const dep of deps) {
    const entry = cat.packages.find((e) => e.id === dep.name);
    const state = states.find((s) => s.id === dep.name) ?? null;
    if (entry && state?.status !== 'installed') needs.push({ entry, state, wantedVersion: entry.version });
  }
  if (!needs.length) return 'ok';
  const choice = await askAboutLibraries(needs);
  if (choice === 'cancel') return 'cancel';
  if (choice === 'install') for (const need of needs) if (!(await installLibrary(need.entry))) return 'cancel';
  return 'ok';
}

/** Connect first if needed. Busy is fine: board operations queue behind each other. */
export async function ensureConnected(): Promise<boolean> {
  if (connection.isConnected.value) return true;
  if (connection.state.value === 'connecting') return false;
  return connect();
}

export async function run(): Promise<void> {
  if (connection.state.value === 'running') return;
  if (!(await ensureConnected())) return;
  const p = project.value;
  if (!p) return;
  await saveNow();
  let source: string;
  let files: ProjectFile[] = [];
  const fromBlocks = p.mode === 'blocks';
  if (fromBlocks) {
    const gen = generated.value;
    if (!gen) return;
    const errors = problems.value.filter((x) => x.severity === 'error');
    if (errors.length) {
      await showRunProblems(problems.value);
      if (errors[0].blockId) reveal.value = { blockId: errors[0].blockId };
      return;
    }
    source = gen.code;
  } else {
    const entry = p.files.find((f) => f.path === p.entry);
    if (!entry) {
      await alertDialog({ title: t('run.noEntry.title'), message: t('run.noEntry.message', { name: p.entry }), kind: 'error' });
      return;
    }
    source = entry.content;
    files = p.files.filter((f) => f.path !== p.entry);
  }
  const needed = requiredLibraries(p);
  recordDependencies(p, needed);
  if ((await checkLibrariesBeforeRun(p, needed)) === 'cancel') return;

  const changesUsb = fromBlocks ? !!generated.value?.usesKeyboard : usesRuntimeUsb(p.files);
  const listensForKeys = fromBlocks && !!generated.value?.listensForKeys;

  consoleModel.notice(fromBlocks ? t('run.startingBlocks') : t('run.starting', { name: p.entry }), 'info');
  if (listensForKeys) consoleModel.notice(t('run.keysToPico'), 'info');
  reveal.value = null;
  ellie.programStarted();
  forwardingKeys.value = listensForKeys;
  try {
    const outcome = await connection.runProgram(source, (ctx) => syncRunFiles(ctx, files), { workingDir: RUN_DIR, changesUsb });
    if (outcome.ending === 'finished') {
      consoleModel.notice(t('run.finished'), 'success');
      ellie.programEnded('finished');
    } else if (outcome.ending === 'stopped') {
      consoleModel.notice(t(stoppedMessage(outcome.traceback, fromBlocks)), 'info');
      ellie.programEnded('stopped');
    } else {
      ellie.programEnded('error', reportProgramError(outcome.traceback, p, fromBlocks));
    }
  } catch (err) {
    reportBoardError(err, 'run');
    ellie.programEnded('stopped');
  } finally {
    forwardingKeys.value = false;
  }
}

/** Say whether the blocks program's cleanup ran (RUN 05). */
function stoppedMessage(traceback: string, fromBlocks: boolean): string {
  if (!fromBlocks) return 'run.stoppedPython';
  const tryLine = generated.value?.tryLine ?? 0;
  const first = parseTraceback(traceback, 'main.py').frames.find((f) => f.raw === '<stdin>');
  if (tryLine && first && first.line < tryLine) return 'run.stoppedEarly';
  return 'run.stoppedBlocks';
}

/** Show the error in the console and go to its line; returns Ellie-Dee's short hint. */
function reportProgramError(traceback: string, p: Project, fromBlocks: boolean): string {
  const entryName = fromBlocks ? 'main.py' : p.entry;
  const tb = parseTraceback(traceback, entryName);
  const cat = catalogue.value;
  const explanation = explain(
    tb,
    (module) => (cat ? providerOf(cat, module)?.id ?? null : null),
    p.files.map((f) => f.path),
  );
  consoleModel.error({ traceback, frames: tb.frames, explanation, fromBlocks });
  consoleModel.announce(t('run.error', { message: tb.message }));
  const frame = projectFrame(tb);
  if (frame) {
    if (fromBlocks) {
      const blockId = generated.value?.lineBlocks[frame.line - 1];
      if (blockId) {
        reveal.value = { blockId };
        return t('ellie.hint.block');
      }
    } else if (frame.file) {
      reveal.value = { file: frame.file, line: frame.line };
      return t('ellie.hint.line', { line: frame.line, file: frame.file });
    }
  }
  return t('ellie.hint.general');
}

/** Copy project modules and data files into the run folder (RUN 01). */
async function syncRunFiles(ctx: Context, files: ProjectFile[]): Promise<void> {
  await ctx.fs.mkdirs(RUN_DIR);
  const existing = await listTree(ctx, RUN_DIR);
  const targets = files.map((f) => ({ path: joinPath(RUN_DIR, f.path), data: utf8(f.content) }));
  const hashes = await ctx.fs.hashMany(targets.map((f) => f.path));
  const changed: typeof targets = [];
  for (const f of targets) if (hashes[f.path] !== (await sha256Hex(f.data))) changed.push(f);
  for (const [i, f] of changed.entries()) {
    ctx.progress({ done: i, total: changed.length }, 'op.run.copying', { name: f.path.slice(RUN_DIR.length + 1), n: i + 1, total: changed.length });
    await ctx.fs.write(f.path, f.data);
  }
  // Remove modules that are no longer in the project so they cannot be
  // imported by mistake. Other files (such as data a program saved) stay.
  const wanted = new Set(targets.map((f) => f.path));
  for (const path of existing) {
    if (!wanted.has(path) && (/\.(py|mpy)$/.test(path) || path.endsWith(TEMP_SUFFIX))) await ctx.fs.removeIfExists(path);
  }
}

async function listTree(ctx: Context, dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await ctx.fs.list(dir)) {
    if (e.isDir) out.push(...(await listTree(ctx, e.path)));
    else out.push(e.path);
  }
  return out;
}

export async function stop(): Promise<void> {
  if (connection.state.value !== 'running') return;
  consoleModel.notice(t('run.stopping'), 'info', false);
  const result = await connection.stop();
  if (!result.acknowledged) {
    consoleModel.notice(t('run.stopFailed'), 'error');
    const choice = await showStopFailed();
    if (choice === 'retry') await stop();
    else if (choice === 'disconnect') await disconnect();
  }
}

export async function restartRuntime(): Promise<void> {
  try {
    const r = await connection.restartRuntime();
    if (r.acknowledged) consoleModel.notice(t('run.restarted'), 'success');
    else {
      const choice = await showStopFailed();
      if (choice === 'retry') await restartRuntime();
      else if (choice === 'disconnect') await disconnect();
    }
  } catch (err) {
    reportBoardError(err, 'restart');
  }
}

/** Send a console line: REPL command when idle, input() text when running. */
export async function consoleInput(line: string): Promise<void> {
  if (connection.state.value === 'running') {
    ellie.inputSent(line);
    await connection.sendInput(line + '\r');
    return;
  }
  if (connection.state.value !== 'ready') {
    consoleModel.notice(t('console.connectFirst'), 'info');
    return;
  }
  consoleModel.write(`>>> ${line.replace(/\n/g, '\n... ')}\n`, 'input');
  try {
    const outcome = await connection.runReplCommand(line);
    if (outcome.ending === 'error') {
      // Drop the extra frame added by the console's exec() wrapper.
      const tb = outcome.traceback.replace(/(\s*File "<stdin>", line \d+, in <module>\r?\n)(?=\s*File "<stdin>")/, '');
      const parsed = parseTraceback(tb, '<console>');
      const cat = catalogue.value;
      consoleModel.error({
        traceback: tb,
        frames: parsed.frames.filter((f) => f.raw !== '<stdin>'),
        explanation: explain(parsed, (m) => (cat ? providerOf(cat, m)?.id ?? null : null), []),
        fromBlocks: false,
      });
    }
  } catch (err) {
    reportBoardError(err, 'repl');
  }
}

/** One whole message per operation, so each translates as a full sentence (L10N 01). */
const FAILED_KEYS = {
  run: 'op.failed.run',
  repair: 'op.failed.repair',
  restart: 'op.failed.restart',
  repl: 'op.failed.repl',
  startup: 'op.failed.startup',
  libraryInstall: 'op.failed.libraryInstall',
  libraryRemove: 'op.failed.libraryRemove',
  save: 'op.failed.save',
  open: 'op.failed.open',
  upload: 'op.failed.upload',
  read: 'op.failed.read',
  rename: 'op.failed.rename',
  delete: 'op.failed.delete',
  mkdir: 'op.failed.mkdir',
  create: 'op.failed.create',
};

export function reportBoardError(err: unknown, operation: keyof typeof FAILED_KEYS): void {
  const e = isTransportError(err) ? err : new TransportError('protocol', String((err as Error)?.message ?? err));
  consoleModel.notice(t(FAILED_KEYS[operation], { reason: t(connectionErrorKey(e)) }), 'error');
  if (e.detail && e.code === 'device-error') consoleModel.write(e.detail + '\n', 'error');
}

// ---------------------------------------------------------------- libraries

export async function installLibrary(entry: CatalogueEntry, opts: { repair?: boolean } = {}): Promise<boolean> {
  const cat = catalogue.value;
  if (!cat) return false;
  if (!(await ensureConnected())) return false;
  const profile = project.value?.board ?? boardProfile.value?.id ?? 'pico';
  try {
    // For a repair, files that already match are kept and the rest are
    // rewritten; running the plan also marks the package installed again.
    const ctx = await connection.exclusive('op.lib.checking', (c) => planContext(c.fs, cat, c.board, profile));
    const plan = planInstall(entry, ctx);
    if (isRejection(plan)) {
      await showLibraryRejection(plan);
      return false;
    }
    // Make sure every file is available before changing the board.
    const sources = new Map<string, Map<string, Uint8Array>>();
    for (const pkg of plan.packages) {
      if (pkg.files.every((f) => f.action === 'unchanged')) continue;
      sources.set(entryKey(pkg.entry), await packageFiles(pkg.entry));
    }
    if (plan.bytesToWrite === 0 && !opts.repair) {
      consoleModel.notice(t('lib.alreadyInstalled', { name: entry.name, version: entry.version }), 'info');
      await refreshBoardLibraries();
      return true;
    }
    if (!opts.repair) {
      const ok = await confirmLibraryInstall(plan);
      if (!ok) return false;
    }
    const journal = new TransferJournal('install');
    await connection.exclusive('op.lib.installing', async (c) => {
      await executeInstall(c.fs, plan, async (e) => sources.get(entryKey(e)) ?? (await packageFiles(e)), {
        journal,
        onProgress: (pr) =>
          c.progress({ done: pr.done, total: pr.total }, 'op.lib.writing', {
            name: pr.packageName,
            file: pr.file,
            n: pr.fileIndex + 1,
            total: pr.fileCount,
          }),
      });
    }, { name: entry.name });
    consoleModel.notice(t('lib.installed', { name: entry.name, version: entry.version }), 'success');
    await refreshBoardLibraries();
    return true;
  } catch (err) {
    if (err instanceof LibraryUnavailable) {
      await alertDialog({
        title: t('lib.unavailable.title'),
        message: t(`lib.unavailable.${err.reason}`, { name: entry.name }),
        kind: 'error',
      });
      return false;
    }
    reportBoardError(err, 'libraryInstall');
    await refreshBoardLibraries();
    return false;
  }
}

export async function removeLibrary(entry: CatalogueEntry): Promise<void> {
  const cat = catalogue.value;
  if (!cat || !connection.isConnected.value) return;
  try {
    const plan = await connection.exclusive('op.lib.checking', (c) => planRemove(c.fs, cat, entry.id));
    if (!plan) {
      consoleModel.notice(t('lib.notManaged', { name: entry.name }), 'info');
      return;
    }
    const choice = await confirmLibraryRemove(entry, plan);
    if (!choice) return;
    await connection.exclusive('op.lib.removing', (c) => executeRemove(c.fs, plan, choice === 'all'), { name: entry.name });
    consoleModel.notice(t('lib.removed', { name: entry.name }), 'success');
  } catch (err) {
    reportBoardError(err, 'libraryRemove');
  }
  await refreshBoardLibraries();
}

