/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Shared helpers for end-to-end tests.
import { expect, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SerialPort } from 'serialport';
import { NodeSerialChannel } from '../hardware/node-channel';
import { RawRepl } from '../../src/transport/repl';
import { BoardFS } from '../../src/board/fs';

export const PORT = process.env.PICO_PORT;

/**
 * The Pico's own files are copied here before tests change them. It is outside test-results,
 * which Playwright empties, so the copies survive a crash or a Pico that drops off USB; the next
 * run puts them back before doing anything else (see global-setup.ts).
 */
export const BOARD_BACKUP_DIR = fileURLToPath(new URL('../.board-backup/', import.meta.url));
const MANIFEST = join(BOARD_BACKUP_DIR, 'manifest.json');

interface BoardBackup {
  /** File path → name of its copy, or null if the file did not exist. */
  files: Record<string, string | null>;
  /** Folder path → names inside it, or null if the folder did not exist. */
  folders: Record<string, string[] | null>;
}

/** Wait until the Pico's serial port is listed, e.g. after machine.reset(). */
export async function waitForPort(timeoutMs = 30_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  // macOS lists /dev/tty.* for the /dev/cu.* device the tests open.
  const names = new Set([PORT, PORT?.replace('/dev/cu.', '/dev/tty.')]);
  while (!(await SerialPort.list()).some((p) => names.has(p.path))) {
    if (Date.now() > until) throw new Error(`${PORT} did not come back within ${timeoutMs / 1000} s. Unplug the Pico and plug it in again.`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** Copy files and record folder contents before tests change them. */
export async function protectBoard(files: string[], folders: string[]): Promise<void> {
  await restoreBoard(); // an earlier run that never put its copies back
  rmSync(BOARD_BACKUP_DIR, { recursive: true, force: true });
  mkdirSync(BOARD_BACKUP_DIR, { recursive: true });
  const backup: BoardBackup = { files: {}, folders: {} };
  await withBoard(async (fs) => {
    for (const path of files) {
      if (!(await fs.stat(path))) {
        backup.files[path] = null;
        continue;
      }
      backup.files[path] = encodeURIComponent(path);
      writeFileSync(join(BOARD_BACKUP_DIR, backup.files[path]), await fs.read(path));
    }
    for (const path of folders) {
      backup.folders[path] = (await fs.stat(path)) ? (await fs.list(path)).map((e) => e.name) : null;
    }
  });
  // Written last, so only a complete backup is ever restored.
  writeFileSync(MANIFEST, JSON.stringify(backup, null, 1));
}

/** Put protected files back and remove whatever tests added to protected folders. */
export async function restoreBoard(): Promise<void> {
  if (!existsSync(MANIFEST)) return;
  const backup = JSON.parse(readFileSync(MANIFEST, 'utf8')) as BoardBackup;
  try {
    await waitForPort(60_000);
  } catch (e) {
    throw new Error(`${(e as Error).message} The Pico's own files are kept in ${BOARD_BACKUP_DIR} and go back on the next test run.`);
  }
  await withBoard(async (fs) => {
    for (const [path, name] of Object.entries(backup.files)) {
      if (name) await fs.write(path, readFileSync(join(BOARD_BACKUP_DIR, name)));
      else await fs.removeIfExists(path);
    }
    for (const [path, before] of Object.entries(backup.folders)) {
      if (!(await fs.stat(path))) continue;
      if (!before) {
        await fs.removeTree(path);
        continue;
      }
      for (const e of await fs.list(path)) {
        if (before.includes(e.name)) continue;
        if (e.isDir) await fs.removeTree(e.path);
        else await fs.remove(e.path);
      }
    }
  });
  rmSync(BOARD_BACKUP_DIR, { recursive: true, force: true });
}

export const consoleOut = (page: Page) => page.locator('.console-output');
export const status = (page: Page) => page.locator('.conn-status');

const answering = new WeakSet<Page>();

/**
 * A new project is set up for an original Pico, so on any other board the IDE
 * asks which Pico it is (CON 02), after connecting and again after a restart.
 * Whenever that question is showing, answer with the board it detected.
 */
export async function useDetectedBoard(page: Page): Promise<void> {
  if (answering.has(page)) return;
  answering.add(page);
  const dialog = page.getByRole('dialog', { name: 'Which Pico is this?' });
  await page.addLocatorHandler(dialog, () => dialog.getByRole('button', { name: 'Use this board' }).click());
}

export async function connect(page: Page): Promise<void> {
  await useDetectedBoard(page);
  await page.locator('header.toolbar').getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(status(page)).toHaveText(/Pico ready/);
  await expect(page.getByRole('dialog', { name: 'Which Pico is this?' })).toBeHidden();
}

export async function run(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Run', exact: true }).click();
}

/** Open the board directly from Node (not through the page) for setup and checks. */
export async function withBoard<T>(fn: (fs: BoardFS, repl: RawRepl) => Promise<T>): Promise<T> {
  const ch = await NodeSerialChannel.open(PORT!);
  const repl = new RawRepl(ch);
  try {
    await repl.enterRawRepl();
    return await fn(new BoardFS(repl), repl);
  } finally {
    try {
      await repl.exitRawRepl();
    } catch {
      /* ignore */
    }
    await ch.close();
  }
}

/**
 * Put the tests' own startup program at /main.py, so a test that looks for one does not
 * depend on what the Pico already has. Call protectBoard with /main.py first, so that the
 * Pico's own main.py, or the lack of one, comes back afterwards.
 */
export async function putTestMainPy(): Promise<void> {
  const text = "# Put here by the Pico IDE end-to-end tests; the Pico's own main.py goes back afterwards.\n";
  await withBoard((fs) => fs.write('/main.py', new TextEncoder().encode(text)));
}

async function filesUnder(fs: BoardFS, dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const e of await fs.list(dir)) files.push(...(e.isDir ? await filesUnder(fs, e.path) : [e.path]));
  return files;
}

/**
 * Protect the given files and folders, all of /lib, and the named libraries however they were
 * installed (by the IDE, mip or Thonny), then remove the libraries, so a test can install them
 * on a clean Pico. restoreBoard puts the Pico's own copies back.
 */
export async function protectBoardWithoutLibraries(names: string[], files: string[], folders: string[]): Promise<void> {
  await restoreBoard(); // an earlier run that never put its copies back
  const isLibrary = (name: string) =>
    names.some((n) => [n, `${n}.py`, `${n}.mpy`].includes(name) || (name.startsWith(`${n}-`) && name.endsWith('.dist-info')));
  const found = await withBoard(async (fs) => {
    if (!(await fs.stat('/lib'))) return { entries: [], files: [] };
    const entries = (await fs.list('/lib')).filter((e) => isLibrary(e.name));
    const libFiles: string[] = [];
    for (const e of entries) libFiles.push(...(e.isDir ? await filesUnder(fs, e.path) : [e.path]));
    return { entries, files: libFiles };
  });
  await protectBoard([...files, '/lib/.pico-ide-packages.json', ...found.files], [...folders, '/lib']);
  await withBoard(async (fs) => {
    for (const e of found.entries) {
      if (e.isDir) await fs.removeTree(e.path);
      else await fs.remove(e.path);
    }
  });
}

/** Create a new Python project with the given files via the UI. */
export async function newPythonProject(page: Page, name: string, files: Record<string, string>): Promise<void> {
  await page.getByRole('button', { name: /Blink an LED|My project|\(Python\)|example|Two Python files|project/ }).first().click();
  await page.getByRole('menuitem', { name: 'New project' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await dialog.getByLabel('Project name').fill(name);
  await dialog.getByText('Python', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.mode-badge').first()).toContainText('Python');
  for (const [path, content] of Object.entries(files)) {
    if (path !== 'main.py') {
      await page.getByRole('button', { name: 'New file' }).click();
      const d = page.getByRole('dialog', { name: 'New file' });
      await d.getByLabel('File name').fill(path);
      await d.getByRole('button', { name: 'OK' }).click();
    }
    await page.getByRole('tab', { name: path }).click();
    await setEditorText(page, content);
  }
}

/** Create a new blocks project from a starter via the UI. */
export async function newStarterProject(page: Page, name: string, starter: string): Promise<void> {
  await page.locator('.project-button').click();
  await page.getByRole('menuitem', { name: 'New project' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await dialog.getByLabel('Project name').fill(name);
  await dialog.getByText(starter, { exact: true }).click();
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.project-button')).toContainText(name);
}

/** Replace the text in the visible code editor. */
export async function setEditorText(page: Page, text: string): Promise<void> {
  const editor = page.locator('.code-host .cm-content');
  await editor.click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await page.keyboard.press('Delete');
  // insertText avoids auto-indent and bracket closing changing the code.
  await page.evaluate((t) => {
    const view = (document.querySelector('.code-host .cm-content') as HTMLElement & { cmView?: { view: unknown } }).cmView;
    void view;
    document.execCommand('insertText', false, t);
  }, text);
}
