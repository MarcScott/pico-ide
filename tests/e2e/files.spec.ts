/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Pico file manager (FILE 01, FILE 02), program input (RUN 06), console
// safety (QUAL 04) and clearing local data (QUAL 03).
import { test, expect } from '@playwright/test';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installSerialBridge, type Bridge } from './serial-bridge';
import { PORT, connect, consoleOut, newPythonProject, protectBoard, putTestMainPy, restoreBoard, run, status, withBoard } from './helpers';

let bridge: Bridge | null = null;
test.afterEach(async ({ page }) => {
  await page.close();
  await bridge?.close();
  bridge = null;
});

test.describe('with a Pico', () => {
  test.skip(!PORT, 'Set PICO_PORT');
  test.describe.configure({ mode: 'serial' });

  // The file manager test looks for main.py, so put the tests' own there.
  test.beforeAll(async () => {
    await protectBoard(['/main.py'], []);
    await putTestMainPy();
  });

  test.afterAll(async () => {
    await withBoard(async (fs) => {
      if (await fs.stat('/ide-files-test')) await fs.removeTree('/ide-files-test');
    });
    await restoreBoard();
  });

  test('upload, view, rename, download and delete files on the Pico', async ({ page, context }) => {
    bridge = await installSerialBridge(context, PORT!);
    await page.goto('/');
    await connect(page);
    await page.getByRole('tab', { name: 'On the Pico' }).click();
    const tree = page.locator('.tab-panel .file-tree');
    await expect(tree).toContainText('main.py');
    // New folder
    await page.getByRole('button', { name: 'New folder' }).click();
    let d = page.getByRole('dialog', { name: 'New folder' });
    await d.getByLabel('Folder name').fill('ide-files-test');
    await d.getByRole('button', { name: 'OK' }).click();
    await tree.getByRole('button', { name: 'ide-files-test', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Folder on the Pico' })).toContainText('ide-files-test');
    // New (empty) file
    await page.getByRole('button', { name: 'New file' }).click();
    d = page.getByRole('dialog', { name: 'New file' });
    await d.getByLabel('File name').fill('empty.txt');
    await d.getByRole('button', { name: 'OK' }).click();
    await expect(tree).toContainText('empty.txt');
    // Upload
    const local = join(tmpdir(), 'notes é.txt');
    writeFileSync(local, 'hello from the computer ✓\n');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Upload' }).click();
    await (await chooser).setFiles(local);
    await expect(consoleOut(page)).toContainText('Uploaded and checked: notes é.txt');
    await expect(tree).toContainText('notes é.txt');
    // View
    await tree.getByRole('button', { name: /^notes é\.txt/ }).click();
    await expect(page.getByRole('dialog', { name: '/ide-files-test/notes é.txt' })).toContainText('hello from the computer ✓');
    await page.keyboard.press('Escape');
    // Rename
    await page.getByRole('button', { name: 'Actions for notes é.txt' }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    d = page.getByRole('dialog', { name: 'Rename' });
    await d.getByLabel('File name').fill('renamed.txt');
    await d.getByRole('button', { name: 'OK' }).click();
    await expect(tree).toContainText('renamed.txt');
    // Download
    await page.getByRole('button', { name: 'Actions for renamed.txt' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Download' }).click();
    expect(readFileSync((await (await download).path())!, 'utf8')).toBe('hello from the computer ✓\n');
    // Overwrite needs confirmation
    writeFileSync(join(tmpdir(), 'renamed.txt'), 'second version\n');
    const chooser2 = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Upload' }).click();
    await (await chooser2).setFiles(join(tmpdir(), 'renamed.txt'));
    const confirm = page.getByRole('alertdialog', { name: 'Replace the file on the Pico?' });
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    // Delete
    await page.getByRole('button', { name: 'Actions for renamed.txt' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    const del = page.getByRole('alertdialog', { name: 'Delete this file from the Pico?' });
    await expect(del).toContainText('cannot be undone');
    await del.getByRole('button', { name: 'Delete' }).click();
    await expect(tree).not.toContainText('renamed.txt');
    expect(await withBoardAfterDisconnect(page, (fs) => fs.stat('/ide-files-test/renamed.txt'))).toBeNull();
  });

  test('programs can ask for input, and console output is never treated as markup', async ({ page, context }) => {
    bridge = await installSerialBridge(context, PORT!);
    await page.goto('/');
    await newPythonProject(page, 'Input test', {
      'main.py': "name = input('What is your name? ')\nprint('Hello, ' + name + '!')\nprint('<img src=x onerror=\"window.__hacked=1\"><b>not bold</b>')\n",
    });
    await connect(page);
    await run(page);
    await expect(consoleOut(page)).toContainText('What is your name?');
    const input = page.getByLabel('Type your answer and press Enter');
    await input.fill('Ada');
    await input.press('Enter');
    await expect(consoleOut(page)).toContainText('Hello, Ada!');
    await expect(consoleOut(page)).toContainText('<b>not bold</b>');
    expect(await consoleOut(page).locator('b, img').count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __hacked?: number }).__hacked)).toBeUndefined();
    await expect(status(page)).toHaveText(/Pico ready/);
  });
});

async function withBoardAfterDisconnect<T>(page: import('@playwright/test').Page, fn: Parameters<typeof withBoard<T>>[0]): Promise<T> {
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(status(page)).toHaveText(/Not connected/);
  await bridge?.close();
  return withBoard(fn);
}

test('QUAL 03: local data can be cleared after offering an export', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Delete my data from this browser…' }).click();
  const d = page.getByRole('alertdialog', { name: 'Delete everything saved in this browser' });
  await expect(d.getByRole('button', { name: 'Export all projects' })).toBeVisible();
  await expect(d.getByRole('button', { name: 'Delete everything' })).toBeDisabled();
  await d.getByLabel('Type “delete” to confirm').fill('delete');
  await d.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.locator('.toolbar')).toBeVisible();
  await expect(page.locator('.project-button')).toContainText('My project');
});
