/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// End-to-end checks against a real Pico (AT 01, AT 03, AT 10 and more).
// Run with: PICO_PORT=/dev/cu.usbmodemXXXX npx playwright test
import { test, expect, type Page } from '@playwright/test';
import { installSerialBridge } from './serial-bridge';
import { newStarterProject, useDetectedBoard } from './helpers';

const PORT = process.env.PICO_PORT;
test.skip(!PORT, 'Set PICO_PORT to the Pico serial port to run hardware tests');

const consoleOut = (page: Page) => page.locator('.console-output');

async function connect(page: Page) {
  await useDetectedBoard(page);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.locator('.conn-status')).toHaveText(/Pico ready/);
  await expect(page.getByRole('dialog', { name: 'Which Pico is this?' })).toBeHidden();
}

test('connect, run the blink blocks program, stop', async ({ context, page }) => {
  await installSerialBridge(context, PORT!);
  await page.goto('/');
  await newStarterProject(page, 'Blink an LED', 'Blink an LED');
  await connect(page);
  await expect(consoleOut(page)).toContainText('Connected to Raspberry Pi Pico');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.locator('.conn-status')).toHaveText(/Program running/);
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(consoleOut(page)).toContainText('Program stopped. Components were switched off.');
  await expect(page.locator('.conn-status')).toHaveText(/Pico ready/);
});
