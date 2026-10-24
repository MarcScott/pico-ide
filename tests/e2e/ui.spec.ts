/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Interface acceptance checks: connection errors (AT 01), keyboard use
// (AT 12), a test locale (AT 15), independent directions (AT 18), the
// Detect, Decide and Do toolbox (BLK 01) and the pinout guide (DEV 03).
import { test, expect, type Page } from '@playwright/test';
import { SerialPort } from 'serialport';
import { installSerialBridge, type Bridge } from './serial-bridge';
import { PORT, connect, consoleOut, newPythonProject, status, useDetectedBoard } from './helpers';

let bridge: Bridge | null = null;
test.afterEach(async ({ page }) => {
  await page.close();
  await bridge?.close();
  bridge = null;
});

async function settings(page: Page) {
  await page.getByRole('button', { name: /More options|Móŕé óþţíóñš/ }).click();
  await page.getByRole('menuitem').filter({ hasText: /Settings|Šéţţíñĝš/ }).click();
  return page.getByRole('dialog').last();
}

test.describe('AT 01: connection problems give useful messages', () => {
  test.skip(!PORT, 'Set PICO_PORT');
  test('closing the chooser is not an error', async ({ page, context }) => {
    bridge = await installSerialBridge(context, PORT!);
    await page.goto('/');
    await page.evaluate(() => ((window as unknown as { __picoChooserCancel: boolean }).__picoChooserCancel = true));
    await page.locator('header.toolbar').getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(consoleOut(page)).toContainText('No Pico was chosen.');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(status(page)).toHaveText(/Connection problem|Not connected/);
  });

  test('a port used by another program explains what to do', async ({ page, context }) => {
    bridge = await installSerialBridge(context, PORT!);
    const other = await new Promise<SerialPort>((resolve, reject) => {
      const sp = new SerialPort({ path: PORT!, baudRate: 115200, autoOpen: false, lock: true });
      sp.open((e) => (e ? reject(e) : resolve(sp)));
    });
    try {
      await page.goto('/');
      await page.locator('header.toolbar').getByRole('button', { name: 'Connect', exact: true }).click();
      const dialog = page.getByRole('alertdialog', { name: 'Could not connect' });
      await expect(dialog).toContainText('being used by another program');
      await expect(dialog).toContainText('Close other programs that might use the Pico, such as Thonny.');
      await expect(dialog).toContainText('Your project is safe.');
      await dialog.getByRole('button', { name: 'OK' }).click();
    } finally {
      await new Promise<void>((r) => other.close(() => r()));
    }
  });
});

test('AT 12: the core workflow works from the keyboard', async ({ page, context }) => {
  test.skip(!PORT, 'Set PICO_PORT');
  bridge = await installSerialBridge(context, PORT!);
  await page.goto('/');
  // A program that is still running when Stop is pressed.
  await newPythonProject(page, 'Keyboard test', { 'main.py': 'from time import sleep\nwhile True:\n    sleep(0.1)\n' });
  // Tab to Connect from the project menu, where focus goes when the New project dialog closes.
  await page.locator('.project-button').focus();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    if ((await page.evaluate(() => document.activeElement?.textContent?.trim())) === 'Connect') break;
  }
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe('none'); // visible focus
  await useDetectedBoard(page);
  await page.keyboard.press('Enter');
  await expect(status(page)).toHaveText(/Pico ready/);
  await expect(page.getByRole('dialog', { name: 'Which Pico is this?' })).toBeHidden();
  // Run with F5 and stop with Shift+F5.
  await page.keyboard.press('F5');
  await expect(status(page)).toHaveText(/Program running/);
  await page.keyboard.press('Shift+F5');
  await expect(consoleOut(page)).toContainText('Program stopped');
  // Menus and dialogs: open with Enter, move with arrows, close with Escape.
  await page.getByRole('button', { name: 'More options' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'About Pico IDE' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More options' })).toBeFocused();
  // Errors are announced to screen readers.
  await expect(page.locator('[role="status"][aria-live="polite"].sr-only')).toContainText(/Program stopped|Connected/);
});

test('AT 15: a test locale loads from translation files; programs do not change', async ({ page }) => {
  await page.goto('/');
  const before = await page.locator('.preview .cm-content').innerText();
  const dialog = await settings(page);
  await dialog.getByLabel('Show options for testing translations and layout').check();
  await dialog.getByRole('combobox', { name: 'Language', exact: true }).selectOption('en-XA');
  await dialog.getByRole('button').filter({ hasText: /Ðóñé|Done/ }).click();
  // Interface and custom blocks are translated, including Detect, Decide and Do.
  await expect(page.locator('header.toolbar')).toContainText('[Çóññéçţ');
  await expect(page.locator('.blocklyToolbox')).toContainText('[Ðéţéçţ');
  await expect(page.locator('.blocklyToolbox')).toContainText('[Ðéçíðé');
  await expect(page.locator('.blocklyToolbox')).toContainText('[Ðó');
  await expect(page.locator('.blockly-host')).toContainText('[ŵĥéñ ţĥé þŕóĝŕáɱ šţáŕţš');
  // Longer text still fits: no horizontal scrolling of the toolbar.
  const overflow = await page.locator('header.toolbar').evaluate((el) => el.scrollWidth > el.clientWidth + 1);
  expect(overflow).toBe(false);
  // Missing translations fall back to English.
  await page.getByRole('button', { name: /More options|Móŕé óþţíóñš/ }).click();
  await page.getByRole('menuitem').filter({ hasText: /Ĥéļþ|Help/ }).click();
  await expect(page.getByRole('dialog').last()).toContainText('Getting started');
  await page.keyboard.press('Escape');
  // The generated Python is identical.
  expect(await page.locator('.preview .cm-content').innerText()).toBe(before);
  // Back to English.
  const d2 = await settings(page);
  await d2.getByRole('combobox').first().selectOption('en');
  await d2.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('header.toolbar')).toContainText('Connect');
});

test('BLK 01: blocks are arranged as Detect, Decide and Do, then Functions', async ({ page }) => {
  await page.goto('/');
  const toolbox = page.locator('.blocklyToolbox');
  const flyout = page.locator('.blocklyFlyout').first();
  // Blockly gives a category's row the category's id too.
  const row = (id: string) => toolbox.locator(`.blocklyToolboxCategory#${id}`);
  const item = (id: string) => toolbox.locator(`[role="treeitem"]#${id}`);
  // Detect, Decide and Do in order, the familiar categories inside Decide,
  // then Functions after a divider.
  const order = await toolbox.evaluate((el) => [...el.querySelectorAll('[role="treeitem"]')].map((e) => e.id));
  expect(order).toEqual(['detect', 'decide', 'loops', 'variables', 'math', 'text', 'lists', 'colour', 'do', 'functions']);
  const inDecide = await toolbox.evaluate((el) => [...el.querySelectorAll('.categoryStep-decide [role="group"] [role="treeitem"]')].map((e) => e.id));
  expect(inDecide).toEqual(['loops', 'variables', 'math', 'text', 'lists', 'colour']);
  await expect(toolbox.locator('.blocklyTreeSeparator')).toHaveCount(1);
  // Decide starts open and shows Logic's blocks itself.
  await expect(toolbox.locator('.categoryStep-decide')).toHaveAttribute('aria-expanded', 'true');
  await row('decide').click();
  await expect(flyout).toContainText('else');
  // Asking is in Detect and printing in Do.
  await row('detect').click();
  await expect(flyout).toContainText('On the computer');
  await expect(flyout).toContainText('and wait for');
  await row('do').click();
  await expect(flyout).toContainText('print');
  // From the keyboard: arrows move between categories and open and close Decide.
  await page.keyboard.press('Escape');
  await item('detect').focus();
  await page.keyboard.press('ArrowDown');
  await expect(item('decide')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(toolbox.locator('.categoryStep-decide')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await expect(toolbox.locator('.categoryStep-decide')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(item('loops')).toBeFocused();
});

test('DEV 03: the pinout opens from the toolbar and shows the pins the project uses', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add a component' }).click();
  await page.getByRole('menuitem', { name: 'RGB LED', exact: true }).click();
  let d = page.getByRole('dialog', { name: 'Add an RGB LED' });
  await d.getByRole('textbox', { name: 'Name' }).fill('mood light');
  await d.getByRole('button', { name: 'Add' }).click();
  // Adding the next part shows the pins already used, with their roles, next to the new ones.
  await page.getByRole('button', { name: 'Add a component' }).click();
  await page.getByRole('menuitem', { name: 'Distance sensor', exact: true }).click();
  d = page.getByRole('dialog', { name: 'Add a distance sensor' });
  await expect(d.getByRole('img', { name: 'Pins for distance1' })).toContainText('mood light Red');
  await expect(d.locator('.pin-summary')).toContainText(/distance1 Trigger: GP\d+, which is pin \d+ on the diagram/);
  await d.getByRole('button', { name: 'Cancel' }).click();
  // The pinout guide is one click away and marks the project's pins.
  await page.locator('header.toolbar').getByRole('button', { name: 'Pinout' }).click();
  d = page.getByRole('dialog', { name: 'Raspberry Pi Pico pinout' });
  const board = d.getByRole('img', { name: 'Raspberry Pi Pico pinout' });
  await expect(board).toContainText('VBUS');
  await expect(board).toContainText('RP2040');
  await expect(d.locator('.pin-summary')).toContainText(/mood light Blue: GP\d+, which is pin \d+ on the diagram/);
  await d.getByText('All the pins as a list').click();
  await expect(d.getByRole('row', { name: '31 GP26 ADC0, I2C1 SDA' })).toBeVisible();
  await expect(d.getByRole('row', { name: '40 VBUS' })).toBeVisible();
  await d.getByRole('button', { name: 'Close' }).last().click();
  await expect(d).toHaveCount(0);
});

test('AT 18: interface and blocks directions are set independently; code stays left to right', async ({ page }) => {
  await page.goto('/');
  const dialog = await settings(page);
  await dialog.getByLabel('Show options for testing translations and layout').check();
  await dialog.getByLabel('Interface direction').selectOption('rtl');
  await dialog.getByLabel('Blocks direction').selectOption('ltr');
  await dialog.getByRole('button', { name: 'Done' }).click();
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
  expect(await page.locator('.preview-code').getAttribute('dir')).toBe('ltr');
  expect(await page.locator('.preview .cm-editor').evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
  expect(await page.locator('.console-output').getAttribute('dir')).toBe('ltr');
  // Sidebar is on the right in an RTL interface.
  const side = await page.locator('aside.sidebar').boundingBox();
  const main = await page.locator('.editor-area').boundingBox();
  expect(side!.x).toBeGreaterThan(main!.x);
  // Blocks left to right: toolbox on the left of the blocks area.
  let toolbox = await page.locator('.blocklyToolbox').boundingBox();
  let ws = await page.locator('.blocklyMainBackground').boundingBox();
  expect(toolbox!.x).toBeLessThan(ws!.x + ws!.width / 2);
  // Now blocks right to left while the interface is left to right.
  const d2 = await settings(page);
  await d2.getByLabel('Interface direction').selectOption('ltr');
  await d2.getByLabel('Blocks direction').selectOption('rtl');
  await d2.getByRole('button', { name: 'Done' }).click();
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('ltr');
  toolbox = await page.locator('.blocklyToolbox').boundingBox();
  ws = await page.locator('.blockly-host').boundingBox();
  expect(toolbox!.x).toBeGreaterThan(ws!.x + ws!.width / 2);
  const d3 = await settings(page);
  await d3.getByLabel('Blocks direction').selectOption('auto');
  await d3.getByRole('button', { name: 'Done' }).click();
});
