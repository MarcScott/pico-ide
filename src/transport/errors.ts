/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Typed transport errors. The UI maps each code to a translated explanation
// and a next action, so messages here are developer-facing detail only.

export type TransportErrorCode =
  | 'unsupported-browser' // navigator.serial is missing
  | 'insecure-context' // page is not served from HTTPS or localhost
  | 'blocked-by-policy' // browser or administrator policy blocks serial access
  | 'no-port-selected' // user closed the chooser without picking a port
  | 'port-busy' // another program has the port open
  | 'open-failed' // the port could not be opened for another reason
  | 'not-micropython' // the device did not answer like MicroPython
  | 'program-wont-stop' // a running program ignored Ctrl-C
  | 'timeout' // the device stopped answering during an operation
  | 'device-lost' // the USB cable was unplugged or the board reset
  | 'busy' // another operation owns the connection
  | 'not-connected'
  | 'protocol' // unexpected bytes from the device
  | 'device-error' // a helper running on the board raised an exception
  | 'cancelled';

export class TransportError extends Error {
  constructor(
    public readonly code: TransportErrorCode,
    message: string,
    public readonly detail?: string,
  ) {
    super(message);
    this.name = 'TransportError';
  }
}

export function isTransportError(err: unknown, code?: TransportErrorCode): err is TransportError {
  return err instanceof TransportError && (code === undefined || err.code === code);
}

/** Raised when code executed on the board reports a Python exception. */
export class DeviceExecError extends TransportError {
  constructor(public readonly traceback: string) {
    super('device-error', lastLine(traceback) || 'Python error on the board', traceback);
    this.name = 'DeviceExecError';
  }

  /** The exception type, for example `OSError`. */
  get exceptionType(): string {
    const m = /^(\w+(?:\.\w+)*)(?::|$)/m.exec(lastLine(this.traceback));
    return m ? m[1] : '';
  }

  /** True for MicroPython `OSError: [Errno 2] ENOENT` style errors. */
  hasErrno(name: string): boolean {
    return this.traceback.includes(name);
  }
}

function lastLine(text: string): string {
  const lines = text.trim().split(/\r?\n/);
  return lines[lines.length - 1] ?? '';
}
