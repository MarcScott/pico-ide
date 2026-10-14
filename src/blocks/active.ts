/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// The Blockly workspace currently on screen, for panels and dialogs that
// add components or select blocks.

import type * as Blockly from 'blockly/core';
import { signal } from '@preact/signals';

export const activeWorkspace = signal<Blockly.WorkspaceSvg | null>(null);
