/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Keys pressed on the computer's keyboard, for the "when key pressed" and
// "key pressed?" blocks. While a block program that uses them runs, the IDE
// sends each press and release to the Pico over the serial port, one byte
// each: 128 + n for a press and 192 + n for a release of key number n in
// COMPUTER_KEYS. Those bytes are never Ctrl-C or other REPL control
// characters, and are not text, so they cannot be taken for anything else.
// The program reads them in the background (see the generator's ComputerKeys).

import { signal } from '@preact/signals';
import type { ConnectionManager } from '../transport/connection';

/** Key names, in the order that gives each its number. The generated program has the same list. */
export const COMPUTER_KEYS: readonly string[] = ['space', 'up', 'down', 'left', 'right', ...'abcdefghijklmnopqrstuvwxyz0123456789'];

const PRESS = 128;
const RELEASE = 192;

/** True while a program that listens for keys is running. */
export const forwardingKeys = signal(false);

/** The key name for a keyboard event, or null if the blocks cannot use that key. */
export function keyName(e: Pick<KeyboardEvent, 'key'>): string | null {
  const arrows: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ' ': 'space' };
  if (arrows[e.key]) return arrows[e.key];
  // Use the character the key makes, so letters follow the computer's keyboard
  // layout, as in Scratch. Shift+A is still the A key.
  const k = e.key.length === 1 ? e.key.toLowerCase() : '';
  return /^[a-z0-9]$/.test(k) ? k : null;
}

export function keyByte(name: string, pressed: boolean): number | null {
  const n = COMPUTER_KEYS.indexOf(name);
  return n < 0 ? null : (pressed ? PRESS : RELEASE) + n;
}

/**
 * Where keys belong to the IDE, not the program: typing in a field (the
 * console, the code editor, a block's text), menus and dialogs.
 */
function ownKeys(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : null;
  if (!el) return false;
  if (el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], .cm-editor')) return true;
  return !!el.closest('[role="menu"], [role="dialog"], [role="alertdialog"], dialog');
}

/**
 * Listen for keys on the page and send them to the running program while
 * `forwardingKeys` is on. Returns a function that stops listening.
 */
export function startKeyForwarding(connection: Pick<ConnectionManager, 'sendKey'>, target: Window = window): () => void {
  // Keys that are down, by physical key, with the name sent for each, so the
  // release matches the press even if Shift changed in between.
  const down = new Map<string, string>();

  const releaseAll = () => {
    for (const name of down.values()) {
      const b = keyByte(name, false);
      if (b !== null) connection.sendKey(b);
    }
    down.clear();
  };

  const onDown = (e: KeyboardEvent) => {
    if (!forwardingKeys.value || ownKeys(e.target)) return;
    // Shortcuts such as Ctrl+S or Cmd+R stay with the browser and the IDE.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const name = keyName(e);
    if (!name) return;
    // Space and the arrows would otherwise press a focused button (such as
    // Stop), scroll, or move round the blocks. Enter and Tab still work for buttons.
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || down.has(e.code || name)) return;
    down.set(e.code || name, name);
    const b = keyByte(name, true);
    if (b !== null) connection.sendKey(b);
  };

  const onUp = (e: KeyboardEvent) => {
    const id = e.code || keyName(e) || '';
    const name = down.get(id);
    if (!name) return;
    down.delete(id);
    if (!forwardingKeys.value) return;
    const b = keyByte(name, false);
    if (b !== null) connection.sendKey(b);
  };

  // A key held while the window loses focus never sends keyup here.
  const onBlur = () => releaseAll();
  const onHidden = () => {
    if (document.visibilityState === 'hidden') releaseAll();
  };
  const stopWatching = forwardingKeys.subscribe((on) => {
    if (!on) down.clear();
  });

  target.addEventListener('keydown', onDown, true);
  target.addEventListener('keyup', onUp, true);
  target.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onHidden);
  return () => {
    target.removeEventListener('keydown', onDown, true);
    target.removeEventListener('keyup', onUp, true);
    target.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onHidden);
    stopWatching();
  };
}
