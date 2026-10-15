/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Console model: program output, errors with explanations, and IDE notices.
// Output is stored as plain text and rendered as text nodes, never as HTML,
// so a program cannot inject markup into the page (QUAL 04).

import { signal } from '@preact/signals';
import type { ConsoleKind, ConsoleSink } from '../transport/connection';
import type { Explanation, Frame } from './errors';

export interface TextEntry {
  id: number;
  type: 'text';
  kind: ConsoleKind;
  text: string;
}

export interface ErrorEntry {
  id: number;
  type: 'error';
  traceback: string;
  frames: Frame[];
  explanation: Explanation | null;
  /** True for programs generated from blocks (line numbers map to blocks). */
  fromBlocks: boolean;
}

export type ConsoleEntry = TextEntry | ErrorEntry;

const MAX_CHARS = 200_000;
let nextId = 1;

export class ConsoleModel implements ConsoleSink {
  readonly entries = signal<ConsoleEntry[]>([]);
  /** Short messages for screen readers (UX 02, AT 12). */
  readonly announcement = signal<string>('');
  /** Hears program output as it arrives (Ellie-Dee). */
  onOutput: ((text: string) => void) | null = null;
  private size = 0;

  write(text: string, kind: ConsoleKind): void {
    const clean = sanitize(text);
    if (!clean) return;
    if (kind === 'output') this.onOutput?.(clean);
    const list = this.entries.value;
    const last = list[list.length - 1];
    let next: ConsoleEntry[];
    if (last && last.type === 'text' && last.kind === kind && kind === 'output') {
      next = [...list.slice(0, -1), { ...last, text: last.text + clean }];
    } else {
      next = [...list, { id: nextId++, type: 'text', kind, text: clean }];
    }
    this.size += clean.length;
    this.entries.value = this.trim(next);
  }

  /** An IDE message on its own line. */
  notice(text: string, kind: Exclude<ConsoleKind, 'output'>, announce = true): void {
    const list = this.entries.value;
    const last = list[list.length - 1];
    const needsBreak = last && last.type === 'text' && !last.text.endsWith('\n');
    if (needsBreak) this.write('\n', 'output');
    this.write(text.endsWith('\n') ? text : text + '\n', kind);
    if (announce) this.announce(text);
  }

  error(entry: Omit<ErrorEntry, 'id' | 'type'>): void {
    const list = this.entries.value;
    const last = list[list.length - 1];
    if (last && last.type === 'text' && !last.text.endsWith('\n')) this.write('\n', 'output');
    this.entries.value = this.trim([...this.entries.value, { ...entry, id: nextId++, type: 'error' }]);
    this.size += entry.traceback.length;
  }

  announce(text: string): void {
    // Re-setting the same text would not be read again, so add a marker.
    this.announcement.value = this.announcement.value === text ? text + '​' : text;
  }

  clear(): void {
    this.entries.value = [];
    this.size = 0;
  }

  /** Plain text of the whole console, for copying. */
  text(): string {
    return this.entries.value.map((e) => (e.type === 'text' ? e.text : e.traceback)).join('');
  }

  private trim(list: ConsoleEntry[]): ConsoleEntry[] {
    while (this.size > MAX_CHARS && list.length > 1) {
      const first = list[0];
      this.size -= first.type === 'text' ? first.text.length : first.traceback.length;
      list = list.slice(1);
    }
    return list;
  }
}

/** Normalise line endings and drop control characters other than tab and newline. */
export function sanitize(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
}
