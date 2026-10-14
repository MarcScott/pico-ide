/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Before any end-to-end run: if an earlier run was interrupted before it put
// the Pico's own files back, do that first.
import { PORT, restoreBoard } from './helpers';

export default async function globalSetup(): Promise<void> {
  if (PORT) await restoreBoard();
}
