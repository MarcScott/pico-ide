/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Library acceptance scenarios through the interface (AT 04, AT 05, AT 09).
import { test, expect, type Page } from '@playwright/test';
import { zipSync, strToU8 } from 'fflate';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installSerialBridge, type Bridge } from './serial-bridge';
import { PORT, connect, consoleOut, protectBoardWithoutLibraries, restoreBoard, run, status, withBoard } from './helpers';
import { identifyBoard } from '../../src/board/identify';

test.skip(!PORT, 'Set PICO_PORT to run the library tests');
test.describe.configure({ mode: 'serial' });

// AT 04 installs picozero and ssd1306 on a clean Pico. The IDE only offers to remove the
// libraries it installed itself, so take away any other copies first and put them back after.
test.beforeAll(async () => {
  await protectBoardWithoutLibraries(['picozero', 'ssd1306'], [], []);
});

test.afterAll(async () => {
  await restoreBoard();
});

let bridge: Bridge | null = null;
test.afterEach(async ({ page }) => {
  await page.close();
  await bridge?.close();
  bridge = null;
});

async function start(page: Page, context: import('@playwright/test').BrowserContext) {
  bridge = await installSerialBridge(context, PORT!);
  await page.goto('/');
  await connect(page);
  await page.getByRole('tab', { name: 'Libraries' }).click();
}

const card = (page: Page, name: string) => page.locator('.library-card').filter({ has: page.getByRole('heading', { name, exact: true }) });

async function removeIfInstalled(page: Page, name: string) {
  const c = card(page, name);
  if (await c.getByRole('button', { name: 'Remove' }).isVisible()) {
    await c.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(c).toContainText('Not on your Pico');
  }
}

async function install(page: Page, name: string) {
  const c = card(page, name);
  await c.getByRole('button', { name: /^(Install|Replace|Repair)$/ }).click();
  const dialog = page.getByRole('dialog', { name: `Install ${name}?` });
  await expect(dialog).toContainText('/lib/');
  await expect(dialog).toContainText('free');
  await dialog.getByRole('button', { name: /Install/ }).click();
}

test('AT 04: install picozero and ssd1306 on a clean Pico and run their examples', async ({ page, context }) => {
  await start(page, context);
  await removeIfInstalled(page, 'picozero');
  await removeIfInstalled(page, 'micropython-ssd1306');
  await install(page, 'picozero');
  await expect(consoleOut(page)).toContainText('Installed picozero 0.6.1 on your Pico and checked every file.', { timeout: 30_000 });
  await expect(card(page, 'picozero')).toContainText('On your Pico');
  await install(page, 'micropython-ssd1306');
  await expect(card(page, 'micropython-ssd1306')).toContainText('On your Pico', { timeout: 30_000 });

  // picozero example
  await card(page, 'picozero').getByRole('button', { name: 'Try the example' }).click();
  await expect(page.locator('.mode-badge').first()).toContainText('Python');
  await run(page);
  await expect(consoleOut(page)).toContainText(/Chip temperature: \d+(\.\d)? C/, { timeout: 20_000 });

  // ssd1306 example: no display is attached here, so the I2C error is explained.
  await page.getByRole('tab', { name: 'Libraries' }).click();
  await card(page, 'micropython-ssd1306').getByRole('button', { name: 'Try the example' }).click();
  await run(page);
  await expect(page.locator('.console-error').last()).toContainText('OSError', { timeout: 20_000 });
});

test('AT 05: an incompatible package is rejected before anything changes', async ({ page, context }) => {
  const { version } = await withBoard((_fs, repl) => identifyBoard(repl));
  await start(page, context);
  // The test package is only listed with developer options on.
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  await page.getByLabel('Show options for testing translations and layout').check();
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Done' }).click();
  await page.getByRole('tab', { name: 'Libraries' }).click();
  await card(page, 'ide-test-incompatible').getByRole('button', { name: 'Install' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'This library cannot be installed' });
  await expect(dialog).toContainText(`needs MicroPython 99.0.0 or newer, and this Pico has ${version}`);
  await expect(dialog).toContainText('Nothing on your Pico was changed.');
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(card(page, 'ide-test-incompatible')).toContainText('Not on your Pico');
});

test('AT 05: a version conflict explains the choices', async ({ page, context }) => {
  // A Python project made with an older picozero.
  const meta = {
    format: 1,
    name: 'Old picozero project',
    mode: 'python',
    entry: 'main.py',
    board: 'pico',
    dependencies: [{ name: 'picozero', version: '0.4.2' }],
    files: ['main.py'],
  };
  const zip = zipSync({ 'project.json': strToU8(JSON.stringify(meta)), 'main.py': strToU8("from picozero import pico_led\npico_led.on()\nprint('old project ok')\n") });
  const file = join(tmpdir(), 'old-picozero.pico.zip');
  writeFileSync(file, zip);
  await start(page, context);
  await page.locator('.project-button').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Import from a file…' }).click();
  await (await chooser).setFiles(file);
  await expect(page.locator('.project-button')).toContainText('Old picozero project');
  await run(page);
  const dialog = page.getByRole('dialog', { name: 'Libraries for this program' });
  await expect(dialog).toContainText('This project was made with version 0.4.2, but this IDE has version 0.6.1');
  await expect(dialog.getByRole('button', { name: 'Run anyway' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Use what is on the Pico' }).click();
  await expect(consoleOut(page)).toContainText('old project ok');
});

test('AT 09: unplugging during a library install keeps the project and offers repair', async ({ page, context }) => {
  await start(page, context);
  await removeIfInstalled(page, 'picozero');
  await install(page, 'picozero');
  await expect(status(page)).toHaveText(/Installing picozero/);
  await page.waitForTimeout(900);
  await bridge!.unplug();
  await expect(consoleOut(page)).toContainText('The Pico was disconnected. Your project is safe.');
  await expect(status(page)).toHaveText(/Not connected/);
  await expect(page.locator('.project-button')).toBeVisible();

  // Plug back in: the IDE reports what did not finish and repairs it.
  await connect(page);
  const repair = page.getByRole('alertdialog', { name: 'Something did not finish last time' });
  await expect(repair).toBeVisible({ timeout: 20_000 });
  await expect(repair).toContainText('Installing the library picozero@0.6.1 stopped before it finished');
  await repair.getByRole('button', { name: 'Repair now' }).click();
  await expect(consoleOut(page)).toContainText('Repair finished.', { timeout: 30_000 });
  await page.getByRole('tab', { name: 'Libraries' }).click();
  await expect(card(page, 'picozero')).toContainText('On your Pico');
});

test('PKG 09: library packs carry downloaded libraries to another browser', async ({ page, context, browser }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Libraries' }).click();
  const mcp = card(page, 'micropython-mcp9808');
  await expect(mcp).toContainText('Needs internet to download');
  await mcp.getByRole('button', { name: 'Save for offline use' }).click();
  await expect(mcp).toContainText('Saved for offline use');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export library pack' }).click();
  const pack = await (await download).path();
  void context;
  // A different browser profile with no internet.
  const other = await browser.newContext();
  const page2 = await other.newPage();
  await page2.goto('/');
  await expect(page2.locator('.toolbar')).toBeVisible();
  await other.setOffline(true);
  await page2.getByRole('tab', { name: 'Libraries' }).click();
  await expect(card(page2, 'micropython-mcp9808')).toContainText('Needs internet to download');
  const chooser = page2.waitForEvent('filechooser');
  await page2.getByRole('button', { name: 'Import library pack' }).click();
  await (await chooser).setFiles(pack!);
  const result = page2.getByRole('alertdialog', { name: 'Import library pack' });
  await expect(result).toContainText('Imported 3 libraries');
  await result.getByRole('button', { name: 'OK' }).click();
  await expect(card(page2, 'micropython-mcp9808')).toContainText('Saved for offline use');
  await other.setOffline(false);
  await other.close();
});
