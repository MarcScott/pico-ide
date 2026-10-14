/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// A byte channel is the minimal interface the MicroPython protocol needs.
// The browser uses Web Serial; tests use a Node serial port or a simulator.

export interface ByteChannel {
  /** Write bytes to the device. Resolves once the bytes are queued. */
  write(data: Uint8Array): Promise<void>;
  /** Close the channel. Safe to call more than once. */
  close(): Promise<void>;
  /** Called for every chunk of bytes received. */
  onData: ((chunk: Uint8Array) => void) | null;
  /** Called once when the channel closes; `error` is set if it was lost. */
  onClose: ((error: Error | null) => void) | null;
  readonly isOpen: boolean;
}
