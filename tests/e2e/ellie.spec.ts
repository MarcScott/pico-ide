/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Ellie-Dee beside the console (UX 05), against a real Pico.
import { test, expect, type Page } from '@playwright/test';
import { installSerialBridge, type Bridge } from './serial-bridge';
import { PORT, connect, newPythonProject, run } from './helpers';

test.skip(!PORT, 'Set PICO_PORT to run the Ellie-Dee tests');
test.describe.configure({ mode: 'serial' });

let bridge: Bridge | null = null;
test.afterEach(async ({ page }) => {
  await page.close();
  await bridge?.close();
  bridge = null;
});

const pose = (page: Page, mood: string) => page.locator(`.ellie svg.ld.${mood}`);
const bubble = (page: Page) => page.locator('.ellie-bubble');

test('she sleeps until the Pico connects, says what the program prints, listens for input() and cheers at the end', async ({ page, context }) => {
  bridge = await installSerialBridge(context, PORT!);
  await page.goto('/');
  // Decoration for sighted children: the console is what screen readers hear.
  await expect(page.locator('.ellie')).toHaveAttribute('aria-hidden', 'true');
  await expect(pose(page, 'asleep')).toBeVisible();
  expect(await page.locator('.ellie .ld-bod').evaluate((el) => getComputedStyle(el).animationName)).toBe('ld-breathe');

  await connect(page);
  await expect(pose(page, 'ready')).toBeVisible();
  await newPythonProject(page, 'Ellie-Dee test', {
    'main.py': "print('Hello from the Pico')\nname = input('What is your name? ')\nprint('Hi', name)\n",
  });
  await run(page);
  await expect(bubble(page)).toContainText('What is your name?');
  await expect(pose(page, 'listening')).toBeVisible();
  await expect(page.locator('.console-input')).toHaveClass(/asking/);

  const answer = page.getByLabel('Type your answer and press Enter');
  await answer.fill('Sam');
  await answer.press('Enter');
  await expect(bubble(page)).toContainText('Hi Sam');
  await expect(pose(page, 'happy')).toBeVisible();
  await expect(bubble(page)).toHaveClass(/stale/);
  // The console still has everything, including the echoed answer.
  await expect(page.locator('.console-output')).toContainText('What is your name? Sam');
});

test('a program that never asks a question does not ask for an answer', async ({ page, context }) => {
  bridge = await installSerialBridge(context, PORT!);
  await page.goto('/');
  await connect(page);
  await newPythonProject(page, 'Blink quietly', {
    'main.py': "from machine import Pin\nfrom time import sleep\nled = Pin('LED', Pin.OUT)\nwhile True:\n    led.toggle()\n    sleep(0.2)\n",
  });
  await run(page);
  await expect(page.locator('.conn-status')).toHaveText(/Program running/);
  // A program that keeps running makes her happy once it is under way.
  await expect(pose(page, 'happy')).toBeVisible();
  const line = page.locator('#console-input');
  await expect(line).toHaveAttribute('placeholder', 'Your program is running');
  await expect(page.locator('.console-input')).not.toHaveClass(/asking/);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('.conn-status')).toHaveText(/Pico ready/);
});

test('an error makes her say oops in a dashed hint bubble that names the line', async ({ page, context }) => {
  bridge = await installSerialBridge(context, PORT!);
  await page.goto('/');
  await connect(page);
  await newPythonProject(page, 'Ellie-Dee oops', { 'main.py': "print('about to fail')\nprint(undefined_name)\n" });
  await run(page);
  await expect(pose(page, 'oops')).toBeVisible();
  await expect(page.locator('.ellie-bubble.ellie-hint')).toContainText('Line 2 of main.py has a problem.');
});

test('she can be hidden, and keeps still when the computer asks for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(pose(page, 'asleep')).toBeVisible();
  expect(await page.locator('.ellie .ld-bod').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');

  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Settings…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Show Ellie-Dee beside the console. She says what your program prints.').uncheck();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.ellie')).toHaveCount(0);
});
