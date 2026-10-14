/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// ByteChannel over Node's serialport, so the transport, board and package
// modules can be tested against a real Pico without the browser UI.

import { SerialPort } from 'serialport';
import type { ByteChannel } from '../../src/transport/channel';

export class NodeSerialChannel implements ByteChannel {
  onData: ((chunk: Uint8Array) => void) | null = null;
  onClose: ((error: Error | null) => void) | null = null;
  private port: SerialPort;
  private closed = false;

  private constructor(port: SerialPort) {
    this.port = port;
    port.on('data', (data: Buffer) => this.onData?.(new Uint8Array(data)));
    port.on('close', (err?: Error) => this.finish(err ?? null));
    port.on('error', (err: Error) => this.finish(err));
  }

  static open(path: string): Promise<NodeSerialChannel> {
    return new Promise((resolve, reject) => {
      const port = new SerialPort({ path, baudRate: 115200, autoOpen: false });
      port.open((err) => (err ? reject(err) : resolve(new NodeSerialChannel(port))));
    });
  }

  get isOpen(): boolean {
    return !this.closed && this.port.isOpen;
  }

  write(data: Uint8Array): Promise<void> {
    return new Promise((resolve, reject) => {
      this.port.write(Buffer.from(data), (err) => {
        if (err) return reject(err);
        this.port.drain((e) => (e ? reject(e) : resolve()));
      });
    });
  }

  close(): Promise<void> {
    if (this.closed) return Promise.resolve();
    return new Promise((resolve) => this.port.close(() => resolve()));
  }

  private finish(error: Error | null): void {
    if (this.closed) return;
    this.closed = true;
    this.onClose?.(error);
  }
}

export function picoPortPath(): string | undefined {
  return process.env.PICO_PORT;
}
