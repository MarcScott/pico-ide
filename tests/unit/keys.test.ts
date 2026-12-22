/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// The computer's keys travel to the Pico as one byte each; the IDE, the blocks
// and the generated program must agree on the key numbers. The keyboard blocks
// name keys in micropython-lib's KeyCode, which must have every one.

import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly/core';
import { COMPUTER_KEYS, keyByte, keyName } from '../../src/app/keys';
import { COMPUTER_KEY_OPTIONS, KEYBOARD_KEY_OPTIONS, MODIFIER_KEY_OPTIONS } from '../../src/blocks/definitions';
import { generateProgram, keyCode } from '../../src/blocks/generator';
import { registerBlocks } from '../../src/blocks/register';
import msgs from '../../src/i18n/blocks/en.json';

beforeAll(() => registerBlocks(msgs as Record<string, string>));

describe('keys from the computer', () => {
  test('the blocks offer exactly the keys the IDE sends, plus any', () => {
    expect(COMPUTER_KEY_OPTIONS.map(([, v]) => v).filter((v) => v !== 'any').sort()).toEqual([...COMPUTER_KEYS].sort());
  });

  test('the generated program numbers the keys as the IDE does', () => {
    const ws = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(
      { blocks: { languageVersion: 0, blocks: [{ type: 'pico_start', x: 0, y: 0 }, { type: 'pico_event_key', fields: { KEY: 'a' }, x: 0, y: 100 }] } } as never,
      ws,
    );
    const m = /NAMES = \('space', 'up', 'down', 'left', 'right'\) \+ tuple\('([a-z0-9]+)'\)/.exec(generateProgram(ws).code);
    expect(m).not.toBeNull();
    expect(['space', 'up', 'down', 'left', 'right', ...m![1]]).toEqual(COMPUTER_KEYS);
  });

  test('presses and releases are single bytes that are never text or REPL control characters', () => {
    const bytes = COMPUTER_KEYS.flatMap((k) => [keyByte(k, true)!, keyByte(k, false)!]);
    expect(new Set(bytes).size).toBe(bytes.length);
    for (const b of bytes) expect(b >= 128 && b <= 255).toBe(true);
    expect(COMPUTER_KEYS.length).toBeLessThanOrEqual(64);
    expect(keyByte('space', true)).toBe(128);
    expect(keyByte('space', false)).toBe(192);
    expect(keyByte('enter', true)).toBeNull();
  });

  test('keyboard events are named like Scratch: by the character, with Shift ignored', () => {
    expect(keyName({ key: ' ' })).toBe('space');
    expect(keyName({ key: 'ArrowLeft' })).toBe('left');
    expect(keyName({ key: 'A' })).toBe('a');
    expect(keyName({ key: '7' })).toBe('7');
    expect(keyName({ key: 'Enter' })).toBeNull();
    expect(keyName({ key: 'é' })).toBeNull();
  });
});

describe('keys the Pico presses as a USB keyboard', () => {
  const driver = 'public/libraries/usb-device-keyboard-0.1.1/lib/usb/device/keyboard.py';

  test('every key in the blocks is a KeyCode in micropython-lib', () => {
    expect(existsSync(driver)).toBe(true);
    const source = readFileSync(driver, 'utf8');
    const names = new Set([...source.matchAll(/^\s{4}([A-Z0-9_]+) = -?(?:0x)?[0-9A-F]+/gm)].map((m) => m[1]));
    for (const [, value] of [...KEYBOARD_KEY_OPTIONS, ...MODIFIER_KEY_OPTIONS]) {
      const name = keyCode(value).replace('KeyCode.', '');
      expect(names.has(name), `${value} → ${name}`).toBe(true);
    }
  });

  test('digits become KeyCode.N0 to N9', () => {
    expect(keyCode('0')).toBe('KeyCode.N0');
    expect(keyCode('pageup')).toBe('KeyCode.PAGEUP');
    expect(keyCode('left_ui')).toBe('KeyCode.LEFT_UI');
    expect(keyCode('bad name!')).toBe('KeyCode.SPACE');
  });
});
