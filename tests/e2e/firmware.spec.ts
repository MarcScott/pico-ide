/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Installing MicroPython from the IDE (D 09) on a real Pico: restart into the
// boot ROM over serial, write the bundled firmware over WebUSB, connect again.
// This rewrites the Pico's firmware (with the same version it already has),
// so it only runs when PICO_FLASH=1 is set as well as PICO_PORT.
import { test, expect } from '@playwright/test';
import { installSerialBridge } from './serial-bridge';
import { installUsbBridge } from './usb-bridge';
import { PORT, connect, consoleOut, protectBoard, restoreBoard, status, withBoard } from './helpers';
import { sha256Hex } from '../../src/transport/bytes';

test.skip(!PORT || !process.env.PICO_FLASH, 'Set PICO_PORT and PICO_FLASH=1 to reinstall MicroPython on the Pico');

const OWN_FILES = ['/main.py', '/hello.py'];

test.beforeAll(async () => {
  await protectBoard(OWN_FILES, []);
});

test.afterAll(async () => {
  await restoreBoard();
});

async function fileHashes(): Promise<Record<string, string | null>> {
  return withBoard(async (fs) => {
    const out: Record<string, string | null> = {};
    for (const path of OWN_FILES) out[path] = (await fs.stat(path)) ? await sha256Hex(await fs.read(path)) : null;
    return out;
  });
}

test('installs MicroPython on a connected Pico without BOOTSEL and keeps its files', async ({ context, page }) => {
  test.setTimeout(180_000);
  const before = await fileHashes();
  const bridge = await installSerialBridge(context, PORT!);
  const usb = await installUsbBridge(context);
  try {
    await page.goto('/');
    await connect(page);
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('menuitem', { name: 'Install MicroPython' }).click();
    const dialog = page.getByRole('dialog', { name: 'Install MicroPython on your Pico' });
    await expect(dialog).toContainText('You do not need to press any buttons');
    await dialog.getByRole('button', { name: 'Install MicroPython 1.29.0 on Raspberry Pi Pico' }).click();

    // The first time, the browser has to ask which USB device to use.
    await dialog.getByRole('button', { name: 'Choose your Pico' }).click({ timeout: 20_000 });
    await expect(dialog.getByRole('progressbar')).toBeVisible();
    await expect(dialog).toContainText('installed and the IDE is connected to your Pico', { timeout: 90_000 });
    expect(usb.requests()).toBe(1);
    await expect(status(page)).toHaveText(/Pico ready/);
    await expect(consoleOut(page)).toContainText('MicroPython 1.29.0 was installed on Raspberry Pi Pico.');
    await expect(consoleOut(page)).toContainText('Connected to Raspberry Pi Pico');
    await dialog.getByRole('button', { name: 'Done' }).click();

    // A second install uses the Pico the browser already knows: no chooser.
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('menuitem', { name: 'Install MicroPython' }).click();
    await dialog.getByRole('button', { name: /Install MicroPython 1\.29\.0/ }).click();
    await expect(dialog).toContainText('installed and the IDE is connected to your Pico', { timeout: 90_000 });
    expect(usb.requests()).toBe(1);
    await dialog.getByRole('button', { name: 'Done' }).click();
  } finally {
    await page.close();
    await bridge.close();
  }
  expect(await fileHashes()).toEqual(before);
});
