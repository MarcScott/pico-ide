/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { defineConfig } from '@playwright/test';

// End-to-end tests drive the installed Google Chrome. Tests that need a
// Pico read PICO_PORT and bridge navigator.serial to it (see serial-bridge.ts).
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    channel: 'chrome',
    baseURL: process.env.IDE_URL ?? 'http://localhost:5173',
    viewport: { width: 1400, height: 900 },
    trace: 'retain-on-failure',
  },
});
