/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Registers fields, custom blocks, colour blocks and block messages.
// Safe to call more than once.

import * as Blockly from 'blockly/core';
import 'blockly/blocks';
import * as En from 'blockly/msg/en';
import { registerFields } from './fields';
import { defineBlocks } from './definitions';
import { defineColourBlocks } from './colour';
import { microPythonGenerator } from './generator';

let done = false;

export function registerBlocks(messages: Record<string, string>): void {
  setBlockMessages(messages);
  if (done) return;
  done = true;
  registerFields();
  defineColourBlocks(microPythonGenerator);
  defineBlocks();
}

/** Apply Blockly's own messages plus ours. Called again when the language changes. */
export function setBlockMessages(messages: Record<string, string>, blocklyMessages?: Record<string, string>): void {
  Blockly.setLocale((blocklyMessages ?? (En as unknown as Record<string, string>)) as never);
  Object.assign(Blockly.Msg, messages);
}
