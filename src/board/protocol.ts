/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Helpers for running small pieces of IDE code on the board and reading a
// structured reply. Replies are one JSON line prefixed with \x1e so they can
// be separated from anything else the board prints (for example a timer left
// running by the last program).

import type { RawRepl } from '../transport/repl';
import { TransportError } from '../transport/errors';

export const REPLY_MARK = '\x1e';

/** Receives board output that was not part of a protocol reply. */
let strayOutputSink: ((text: string) => void) | null = null;
export function setStrayOutputSink(fn: ((text: string) => void) | null): void {
  strayOutputSink = fn;
}

export function splitReply(stdout: string): { reply: string | null; other: string } {
  const at = stdout.lastIndexOf(REPLY_MARK);
  if (at < 0) return { reply: null, other: stdout };
  const end = stdout.indexOf('\n', at);
  const reply = stdout.slice(at + 1, end < 0 ? undefined : end).replace(/\r$/, '');
  const other = stdout.slice(0, at) + (end < 0 ? '' : stdout.slice(end + 1));
  return { reply, other };
}

/**
 * Wrap helper code in a function so its names stay local and never touch
 * the user's Python session (for example after a program ran in the REPL).
 */
export function wrap(body: string): string {
  const indented = body
    .trim()
    .split('\n')
    .map((line) => '    ' + line)
    .join('\n');
  return `def _ide_op():\n${indented}\n_ide_op()\ndel _ide_op`;
}

export async function execJson<T>(repl: RawRepl, code: string, timeoutMs = 10000): Promise<T> {
  const { stdout } = await repl.exec(code, timeoutMs);
  const { reply, other } = splitReply(stdout);
  if (other.trim() && strayOutputSink) strayOutputSink(other);
  if (reply === null) throw new TransportError('protocol', 'The board did not send a reply', stdout);
  try {
    return JSON.parse(reply) as T;
  } catch {
    throw new TransportError('protocol', 'The board sent an unreadable reply', reply);
  }
}

/** Run code for its side effects, passing any stray output to the sink. */
export async function execQuiet(repl: RawRepl, code: string, timeoutMs = 10000): Promise<void> {
  const { stdout } = await repl.exec(code, timeoutMs);
  if (stdout.trim() && strayOutputSink) strayOutputSink(stdout);
}
