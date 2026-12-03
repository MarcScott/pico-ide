/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Offline use (AT 13, AT 16) against the production build served by
// `vite preview` on port 4173. Needs PICO_PORT for the hardware steps.
import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installSerialBridge } from './serial-bridge';
import { connect, newPythonProject, protectBoardWithoutLibraries, putTestMainPy, restoreBoard, run } from './helpers';

const PORT = process.env.PICO_PORT;
const BASE = 'http://localhost:4173';
test.use({ baseURL: BASE, serviceWorkers: 'allow' });
test.skip(!PORT, 'Set PICO_PORT to run the offline hardware test');

// AT 13 saves a project on the Pico to run on power up, which replaces the Pico's own main.py.
// Before that it looks for main.py in the file manager, so put the tests' own there. It also
// installs picozero and ssd1306, which needs a Pico without copies the IDE did not install.
test.beforeAll(async () => {
  await protectBoardWithoutLibraries(['picozero', 'ssd1306'], ['/main.py', '/hello.py'], ['/backup', '/projects']);
  await putTestMainPy();
});
test.afterAll(async () => {
  await restoreBoard();
});

const consoleOut = (page: Page) => page.locator('.console-output');
const card = (page: Page, name: string) => page.locator('.library-card').filter({ has: page.getByRole('heading', { name, exact: true }) });

/** A real browser profile on disk, so the browser can be closed and opened again. */
async function openBrowser(profile: string, offline: boolean): Promise<{ browser: BrowserContext; page: Page }> {
  const browser = await chromium.launchPersistentContext(profile, { channel: 'chrome', baseURL: BASE, viewport: { width: 1400, height: 900 }, serviceWorkers: 'allow' });
  await installSerialBridge(browser, PORT!);
  if (offline) await browser.setOffline(true);
  const page = browser.pages()[0] ?? (await browser.newPage());
  await page.goto('/');
  await expect(page.locator('.toolbar')).toBeVisible();
  return { browser, page };
}

async function prepareOffline(page: Page) {
  await page.locator('.statusbar').getByRole('button').click();
  const dialog = page.getByRole('dialog', { name: 'Use the IDE without the internet' });
  await dialog.getByRole('button', { name: /Prepare for offline use|Check for updates/ }).click();
  await expect(dialog).toContainText('Ready for offline use', { timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Close' }).last().click();
}

test('AT 13: prepare, close the browser, and do the whole workflow without a network', async () => {
  test.setTimeout(240_000);
  const profile = mkdtempSync(join(tmpdir(), 'pico-ide-offline-'));
  let browser: BrowserContext | undefined;
  let page: Page;
  try {
    // Online: prepare offline use, then close the browser.
    ({ browser, page } = await openBrowser(profile, false));
    await expect(page.locator('.statusbar')).toContainText('Not ready for offline use');
    await prepareOffline(page);
    await expect(page.locator('.statusbar')).toContainText('Ready for offline use');
    await browser.close();

    // Open the browser again with no network at all.
    ({ browser, page } = await openBrowser(profile, true));
    await expect(page.locator('.statusbar')).toContainText('Ready for offline use');
    await expect(page.locator('.statusbar')).toContainText('No internet connection');
    await connect(page);

    // Edit blocks, then run and stop.
    await page.getByRole('button', { name: 'Add a component' }).click();
    await page.getByRole('menuitem', { name: 'LED', exact: true }).click();
    await page.getByRole('dialog', { name: 'Add an LED' }).getByRole('button', { name: 'Add' }).click();
    await expect(page.locator('.preview .cm-content')).toContainText('= LED(11)');
    await run(page);
    // The Pico starts without picozero (see beforeAll), so install it from the offline copy first.
    await page.getByRole('button', { name: 'Install and run' }).click();
    await page.getByRole('dialog', { name: 'Install picozero?' }).getByRole('button', { name: /Install/ }).click();
    await expect(page.locator('.conn-status')).toHaveText(/Program running/, { timeout: 30_000 });
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(consoleOut(page)).toContainText('Program stopped');

    // Create and edit a Python project, and run it.
    await newPythonProject(page, 'Offline Python', { 'main.py': "print('edited offline')\n" });
    await run(page);
    await expect(consoleOut(page)).toContainText('edited offline');

    // The console and the file manager.
    const input = page.getByLabel('Type a MicroPython command and press Enter');
    await input.fill('2 ** 10');
    await input.press('Enter');
    await expect(consoleOut(page)).toContainText('>>> 2 ** 10\n1024');
    await page.getByRole('tab', { name: 'On the Pico' }).click();
    await expect(page.locator('.tab-panel .file-tree')).toContainText('main.py');

    // Install both bundled libraries from the offline copy.
    await page.getByRole('tab', { name: 'Libraries' }).click();
    for (const name of ['picozero', 'micropython-ssd1306']) {
      const c = card(page, name);
      await expect(c).toContainText('Works offline');
      if (await c.getByRole('button', { name: 'Remove' }).isVisible()) {
        await c.getByRole('button', { name: 'Remove' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
        await expect(c).toContainText('Not on your Pico');
      }
      await c.getByRole('button', { name: 'Install' }).click();
      await page.getByRole('dialog', { name: `Install ${name}?` }).getByRole('button', { name: /Install/ }).click();
      await expect(c).toContainText('On your Pico', { timeout: 30_000 });
    }

    // Library details (licence text) load from the offline copy.
    await card(page, 'picozero').getByRole('button', { name: 'Details' }).click();
    const details = page.getByRole('dialog', { name: 'picozero' });
    await details.getByText('Licence text').click();
    await expect(details).toContainText('Permission is hereby granted');
    await details.getByRole('button', { name: 'Close' }).last().click();

    // Save the Python project on the Pico and run it on power up.
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('menuitem', { name: 'Run on power up…' }).click();
    await page.getByRole('dialog', { name: 'Run on power up' }).getByRole('button', { name: 'Save…' }).click();
    await page.getByRole('dialog', { name: 'Save to Pico' }).getByRole('button', { name: 'Save', exact: true }).click();
    await expect(consoleOut(page)).toContainText('will run when the Pico has power');

    // Export, then import the file as a second copy.
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const file = await (await download).path();
    await page.locator('.project-button').click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: 'Import from a file…' }).click();
    await (await chooser).setFiles(file);
    await expect(page.locator('.project-button')).toContainText('Offline Python');
    await expect(page.locator('.code-host .cm-content')).toContainText("print('edited offline')");

    // Install MicroPython offers the bundled UF2 file offline.
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('menuitem', { name: 'Install MicroPython' }).click();
    await page.getByText('Install it by hand instead').click();
    await expect(page.getByRole('link', { name: /Save MicroPython 1\.29\.0 for Raspberry Pi Pico/ })).toBeVisible();
    const fw = await page.evaluate(async () => (await fetch('firmware/RPI_PICO-20260824-v1.29.0.uf2')).status);
    expect(fw).toBe(200);
    await page.keyboard.press('Escape');

    // Leave the Pico's libraries as other tests expect them (picozero only).
    await page.getByRole('tab', { name: 'Libraries' }).click();
    await card(page, 'micropython-ssd1306').getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(card(page, 'micropython-ssd1306')).toContainText('Not on your Pico');
  } finally {
    // Close the browser before removing its profile, and never hide the test's own error.
    await browser?.close().catch(() => undefined);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      /* a leftover temporary profile is harmless */
    }
  }
});

test('missing offline files are reported with recovery advice', async ({ context, page }) => {
  await page.goto('/');
  await prepareOffline(page);
  // Simulate part of the offline copy being cleared by the browser.
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      if (!name.startsWith('pico-ide-app-')) continue;
      const cache = await caches.open(name);
      for (const req of await cache.keys()) if (req.url.endsWith('.uf2')) await cache.delete(req);
    }
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.statusbar')).toContainText('Offline copy is incomplete');
  await page.locator('.statusbar').getByRole('button').click();
  await expect(page.getByRole('dialog')).toContainText('Prepare it again while online');
  await context.setOffline(false);
});

test('an interrupted update keeps the last complete version working (AT 16)', async ({ context, page }) => {
  const { readFileSync, writeFileSync } = await import('node:fs');
  const manifestPath = 'dist/offline-manifest.json';
  const original = readFileSync(manifestPath, 'utf8');
  await page.goto('/');
  await prepareOffline(page);
  const version = await page.locator('.statusbar').textContent();
  // Publish a "new version" whose download breaks part-way (a file is missing).
  const next = JSON.parse(original);
  next.version = 'broken-update';
  next.app = '9.9.9-broken';
  next.files.push({ path: 'assets/missing-in-update.js', size: 10, sha256: '0'.repeat(64) });
  writeFileSync(manifestPath, JSON.stringify(next));
  try {
    await page.reload();
    const banner = page.getByRole('status').filter({ hasText: 'A new version of the IDE (9.9.9-broken) is available.' });
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Update now' }).click();
    await page.locator('.statusbar').getByRole('button').click();
    await expect(page.getByRole('dialog')).toContainText('did not finish');
    await expect(page.getByRole('dialog')).toContainText('The previous offline copy (if any) is still used.');
  } finally {
    writeFileSync(manifestPath, original);
  }
  // Offline, the previous complete copy still opens and works.
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.toolbar')).toBeVisible();
  await expect(page.locator('.statusbar')).toContainText('Ready for offline use');
  expect(version).toContain('Ready for offline use');
  await context.setOffline(false);
});
