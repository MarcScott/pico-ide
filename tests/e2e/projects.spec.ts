/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Moving all projects to another web address or computer: export them all to
// one file, then import that file (PROJ 01, QUAL 03). Needs no Pico.
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { consoleOut, newPythonProject, status } from './helpers';

const projectMenu = (page: Page, item: string) =>
  page.locator('.project-button').click().then(() => page.getByRole('menuitem', { name: item }).click());

/** Open a project from the list, unless it is open already. */
async function openFromList(page: Page, name: string): Promise<void> {
  await projectMenu(page, 'Open a project…');
  const row = page.getByRole('dialog', { name: 'Your projects' }).locator('.project-list li').filter({ hasText: name });
  await expect(row).toBeVisible();
  const open = row.getByRole('button', { name: 'Open', exact: true });
  if (await open.count()) await open.click();
  else await page.keyboard.press('Escape');
  await expect(page.locator('.project-button')).toContainText(name);
}

test('PROJ 01: export all projects to one file, delete local data, import it, and both projects come back', async ({ page }) => {
  // Count requests for a serial port: importing must never use the Pico.
  await page.addInitScript(() => {
    const w = window as unknown as { portRequests: number };
    w.portRequests = 0;
    const serial = navigator.serial;
    if (!serial) return;
    const request = serial.requestPort.bind(serial);
    serial.requestPort = (options) => {
      w.portRequests++;
      return request(options);
    };
  });
  await page.goto('/');
  await expect(page.locator('.project-button')).toContainText('Blink an LED');

  // Two projects: Python with two files, and Blocks from a starter.
  await newPythonProject(page, 'Weather station', { 'main.py': 'import helper\nprint(helper.WEATHER)\n', 'helper.py': 'WEATHER = "sunny"\n' });
  await projectMenu(page, 'New project');
  const np = page.getByRole('dialog', { name: 'New project' });
  await np.getByLabel('Project name').fill('Doorbell');
  await np.getByText('Button and LED').click();
  await np.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.preview .cm-content')).toContainText('button = Button(14)');
  const blocksCode = await page.locator('.preview .cm-content').innerText();

  // Export all: one file with every project in it.
  const download = page.waitForEvent('download');
  await projectMenu(page, 'Export all projects');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^pico-projects-\d{4}-\d{2}-\d{2}\.zip$/);
  const path = (await file.path())!;
  const manifest = JSON.parse(strFromU8(unzipSync(readFileSync(path))['pico-projects.json']));
  expect(manifest.format).toBe(1);
  expect(manifest.projects.map((p: { name: string }) => p.name).sort()).toEqual(['Blink an LED', 'Doorbell', 'Weather station']);
  await expect(consoleOut(page)).toContainText('Exported 3 projects to pico-projects-');

  // Delete everything saved in this browser. The export there makes one file now, too.
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Delete my data from this browser…' }).click();
  const reset = page.getByRole('alertdialog', { name: 'Delete everything saved in this browser' });
  const resetDownload = page.waitForEvent('download');
  await reset.getByRole('button', { name: 'Export all projects' }).click();
  expect((await resetDownload).suggestedFilename()).toMatch(/^pico-projects-\d{4}-\d{2}-\d{2}\.zip$/);
  await reset.getByLabel('Type “delete” to confirm').fill('delete');
  await reset.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.locator('.project-button')).toContainText('Blink an LED');
  await projectMenu(page, 'Open a project…');
  await expect(page.getByRole('dialog', { name: 'Your projects' }).locator('.project-list li')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // Import the file.
  const chooser = page.waitForEvent('filechooser');
  await projectMenu(page, 'Import from a file…');
  await (await chooser).setFiles(path);
  const summary = page.getByRole('alertdialog', { name: 'Projects imported' });
  await expect(summary).toContainText('Imported 3 projects. To see them all, choose Open a project.');
  await summary.getByRole('button', { name: 'OK' }).click();

  // Both projects are back. Nothing was replaced: the new Blink an LED is still here too.
  await projectMenu(page, 'Open a project…');
  const rows = page.getByRole('dialog', { name: 'Your projects' }).locator('.project-list li');
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: 'Blink an LED' })).toHaveCount(2);
  await page.keyboard.press('Escape');

  await openFromList(page, 'Weather station');
  await expect(page.locator('.code-host .cm-content')).toContainText('print(helper.WEATHER)');
  await page.getByRole('tab', { name: 'helper.py' }).click();
  await expect(page.locator('.code-host .cm-content')).toContainText('WEATHER = "sunny"');

  await openFromList(page, 'Doorbell');
  await expect(page.locator('.mode-badge').first()).toContainText('Blocks');
  await expect(page.locator('.preview .cm-content')).toContainText('button = Button(14)');
  expect(await page.locator('.preview .cm-content').innerText()).toBe(blocksCode);

  // The Pico was never asked for.
  expect(await page.evaluate(() => (window as unknown as { portRequests: number }).portRequests)).toBe(0);
  await expect(status(page)).toHaveText(/Not connected/);
});
