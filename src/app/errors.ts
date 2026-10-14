/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Tracebacks and plain-language explanations (PY 02, CON 03, UX 02, UX 05).
// Explanations are shown alongside the original message, never instead of it.

import type { TransportError, TransportErrorCode } from '../transport/errors';
import { RUN_DIR } from '../transport/connection';

export interface Frame {
  /** File as reported by MicroPython. */
  raw: string;
  /** Project file path if the frame is in the project, else null. */
  file: string | null;
  line: number;
  func: string;
  /** True for library code installed on the board. */
  library: boolean;
}

export interface Explanation {
  /** Translation key; the text explains what happened and what to try. */
  key: string;
  params?: Record<string, string | number>;
  action?: { kind: 'install-library'; id: string } | { kind: 'firmware-help' } | { kind: 'restart' };
}

export interface ParsedTraceback {
  frames: Frame[];
  /** Last line, for example "ZeroDivisionError: divide by zero". */
  message: string;
  type: string;
  detail: string;
}

/**
 * Parse a MicroPython traceback. `entry` is the project file sent as the
 * program, which MicroPython reports as "<stdin>".
 */
export function parseTraceback(text: string, entry: string): ParsedTraceback {
  const lines = text.replace(/\r\n/g, '\n').trim().split('\n');
  const frames: Frame[] = [];
  for (const line of lines) {
    const m = /^\s*File "([^"]+)", line (\d+)(?:, in (.+))?$/.exec(line);
    if (!m) continue;
    const raw = m[1];
    let file: string | null = null;
    let library = false;
    if (raw === '<stdin>') file = entry;
    else if (raw.startsWith(RUN_DIR + '/')) file = raw.slice(RUN_DIR.length + 1);
    else if (raw.startsWith('/lib/') || raw.startsWith('lib/')) library = true;
    else if (!raw.startsWith('/') && !raw.startsWith('<')) file = raw;
    frames.push({ raw, file, line: Number(m[2]), func: m[3] ?? '', library });
  }
  const message = lines[lines.length - 1] ?? '';
  const mm = /^([A-Za-z_][\w.]*)(?::\s*(.*))?$/.exec(message);
  return { frames, message, type: mm?.[1] ?? '', detail: mm?.[2] ?? '' };
}

/** The deepest frame in a project file: where to send the user first. */
export function projectFrame(tb: ParsedTraceback): Frame | null {
  for (let i = tb.frames.length - 1; i >= 0; i--) if (tb.frames[i].file) return tb.frames[i];
  return null;
}

export function explain(
  tb: ParsedTraceback,
  lookupLibrary: (module: string) => string | null,
  projectFiles: string[],
): Explanation | null {
  const { type, detail } = tb;
  const errno = /\[Errno (\d+)\]\s*(\w+)?/.exec(detail);
  switch (type) {
    case 'ImportError': {
      const m = /no module named '([^']+)'/.exec(detail);
      const module = m?.[1]?.split('.')[0] ?? '';
      const lib = module ? lookupLibrary(module) : null;
      if (lib) return { key: 'explain.missingLibrary', params: { module }, action: { kind: 'install-library', id: lib } };
      if (projectFiles.includes(`${module}.py`)) return { key: 'explain.missingProjectModule', params: { module } };
      return { key: 'explain.missingModule', params: { module } };
    }
    case 'MemoryError':
      return { key: 'explain.memory' };
    case 'NameError': {
      const m = /name '([^']+)'/.exec(detail);
      return { key: 'explain.name', params: { name: m?.[1] ?? '' } };
    }
    case 'SyntaxError':
      return { key: 'explain.syntax' };
    case 'IndentationError':
      return { key: 'explain.indentation' };
    case 'ZeroDivisionError':
      return { key: 'explain.zeroDivision' };
    case 'IndexError':
      return { key: 'explain.index' };
    case 'KeyError':
      return { key: 'explain.key' };
    case 'AttributeError':
      return { key: 'explain.attribute' };
    case 'TypeError':
      if (/NoneType/.test(detail)) return { key: 'explain.noneValue' };
      return { key: 'explain.type' };
    case 'ValueError':
      if (/pin/i.test(detail)) return { key: 'explain.badPin' };
      return { key: 'explain.value' };
    case 'PWMChannelAlreadyInUse':
    case 'picozero.picozero.PWMChannelAlreadyInUse':
      return { key: 'explain.pwmChannel' };
    case 'EventFailedScheduleQueueFull':
      return { key: 'explain.scheduleFull' };
    case 'RuntimeError':
      if (/recursion/.test(detail)) return { key: 'explain.recursion' };
      return null;
    case 'OSError':
      if (!errno) return null;
      // An I2C error inside the display library: the Pico got no answer from
      // the display (EIO), or the bus is stuck (ETIMEDOUT); ENODEV comes from SoftI2C.
      if ([5, 19, 110].includes(Number(errno[1])) && tb.frames.some((f) => /(^|\/)ssd1306\.py$/.test(f.raw))) {
        return { key: 'explain.displayWiring' };
      }
      switch (Number(errno[1])) {
        case 19:
          return { key: 'explain.noDevice' };
        case 5:
          return { key: 'explain.io' };
        case 2:
          return { key: 'explain.fileNotFound' };
        case 28:
          return { key: 'explain.noSpace' };
        case 110:
          return { key: 'explain.timeout' };
      }
      return null;
  }
  if (/memory allocation failed/.test(tb.message)) return { key: 'explain.memory' };
  return null;
}

/** Translation keys for connection problems: what happened and what to do next. */
export const CONNECTION_ERROR_KEYS: Record<TransportErrorCode, string> = {
  'unsupported-browser': 'conn.err.unsupported',
  'insecure-context': 'conn.err.insecure',
  'blocked-by-policy': 'conn.err.policy',
  'no-port-selected': 'conn.err.noPort',
  'port-busy': 'conn.err.portBusy',
  'open-failed': 'conn.err.open',
  'not-micropython': 'conn.err.notMicroPython',
  'program-wont-stop': 'conn.err.wontStop',
  timeout: 'conn.err.timeout',
  'device-lost': 'conn.err.lost',
  busy: 'conn.err.busy',
  'not-connected': 'conn.err.notConnected',
  protocol: 'conn.err.protocol',
  'device-error': 'conn.err.device',
  cancelled: 'conn.err.cancelled',
};

export function connectionErrorKey(err: TransportError): string {
  return CONNECTION_ERROR_KEYS[err.code] ?? 'conn.err.protocol';
}
