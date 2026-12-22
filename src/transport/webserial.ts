/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Web Serial implementation of ByteChannel, plus feature detection and
// port selection. See https://developer.chrome.com/docs/capabilities/serial

import type { ByteChannel } from './channel';
import { TransportError } from './errors';

/** Raspberry Pi USB vendor ID used by MicroPython on RP2040 and RP2350. */
export const RPI_USB_VENDOR_ID = 0x2e8a;

export type SerialSupport = 'supported' | 'insecure-context' | 'unsupported-browser';

export function serialSupport(): SerialSupport {
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'insecure-context';
  if (typeof navigator === 'undefined' || !('serial' in navigator)) return 'unsupported-browser';
  return 'supported';
}

/** Ask the user to choose a port. Shows Raspberry Pi devices unless `showAll`. */
export async function requestPort(showAll = false): Promise<SerialPort> {
  const support = serialSupport();
  if (support !== 'supported') throw new TransportError(support, 'Web Serial is not available');
  try {
    return await navigator.serial.requestPort(showAll ? {} : { filters: [{ usbVendorId: RPI_USB_VENDOR_ID }] });
  } catch (err) {
    throw classifyOpenError(err, 'request');
  }
}

/** Ports this site was allowed to use before; no chooser needed. */
export async function grantedPorts(): Promise<SerialPort[]> {
  if (serialSupport() !== 'supported') return [];
  try {
    return await navigator.serial.getPorts();
  } catch {
    return [];
  }
}

export function classifyOpenError(err: unknown, phase: 'request' | 'open'): TransportError {
  if (err instanceof TransportError) return err;
  const e = err as DOMException;
  const name = e?.name ?? '';
  const message = e?.message ?? String(err);
  if (phase === 'request' && name === 'NotFoundError') {
    return new TransportError('no-port-selected', message);
  }
  if (name === 'SecurityError' || name === 'NotAllowedError') {
    return new TransportError('blocked-by-policy', message);
  }
  if (name === 'InvalidStateError') {
    // Already open in this page; treat as busy.
    return new TransportError('port-busy', message);
  }
  if (name === 'NetworkError') {
    // Chrome reports "Failed to open serial port." when another program
    // (such as Thonny or a terminal) has the port open.
    return new TransportError('port-busy', message);
  }
  return new TransportError('open-failed', message);
}

/**
 * Find a board's serial port again after it dropped because the board
 * changed its USB setup (re-enumeration), and open it. Chrome gives the port
 * that comes back a new SerialPort object, with the same USB vendor and
 * product IDs; this site may already use it, so no chooser is needed.
 *
 * Only a port that appears after the drop is taken (or the same object, if
 * the browser reuses it), so another Pico that was already plugged in is
 * never picked by mistake. Gives null if none appears within `timeoutMs`.
 */
export async function reopenPort(lost: SerialPort, timeoutMs: number): Promise<WebSerialChannel | null> {
  const info = lost.getInfo();
  if (info.usbVendorId === undefined) return null;
  const matches = (p: SerialPort) => {
    const i = p.getInfo();
    return i.usbVendorId === info.usbVendorId && i.usbProductId === info.usbProductId;
  };
  const before = new Set((await grantedPorts()).filter((p) => p !== lost));
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const candidates = (await grantedPorts()).filter((p) => matches(p) && !before.has(p) && !p.readable);
    for (const port of candidates) {
      try {
        return await WebSerialChannel.open(port);
      } catch {
        // Not ready yet (the operating system may still be setting it up).
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

export class WebSerialChannel implements ByteChannel {
  onData: ((chunk: Uint8Array) => void) | null = null;
  onClose: ((error: Error | null) => void) | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private closing = false;
  private closed = false;
  private readonly onDisconnect = (event: Event) => {
    if (event.target === this.port) this.finish(new TransportError('device-lost', 'The Pico was disconnected'));
  };

  private constructor(readonly port: SerialPort) {}

  static async open(port: SerialPort): Promise<WebSerialChannel> {
    try {
      await port.open({ baudRate: 115200, bufferSize: 16384 });
    } catch (err) {
      throw classifyOpenError(err, 'open');
    }
    const channel = new WebSerialChannel(port);
    try {
      // MicroPython only sends REPL output once the host asserts DTR.
      await port.setSignals({ dataTerminalReady: true, requestToSend: false });
    } catch {
      // Not all platforms support setting signals; carry on.
    }
    channel.writer = port.writable!.getWriter();
    navigator.serial.addEventListener('disconnect', channel.onDisconnect);
    void channel.readLoop();
    return channel;
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  private async readLoop(): Promise<void> {
    while (!this.closing && this.port.readable) {
      const reader = this.port.readable.getReader();
      this.reader = reader;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length) this.onData?.(value);
        }
      } catch (err) {
        // Framing, parity or buffer overrun errors are recoverable: the
        // readable stream is replaced and the loop continues. Anything else
        // (NetworkError: device lost) ends the loop below.
        const name = (err as DOMException)?.name;
        if (!['BufferOverrunError', 'BreakError', 'FramingError', 'ParityError'].includes(name)) {
          if (!this.closing) this.finish(new TransportError('device-lost', String((err as Error)?.message ?? err)));
          return;
        }
      } finally {
        reader.releaseLock();
        this.reader = null;
      }
    }
    if (!this.closing) this.finish(new TransportError('device-lost', 'The serial port closed'));
  }

  async write(data: Uint8Array): Promise<void> {
    if (this.closed || !this.writer) throw new TransportError('device-lost', 'The serial port is closed');
    try {
      await this.writer.write(data);
    } catch (err) {
      const e = new TransportError('device-lost', String((err as Error)?.message ?? err));
      this.finish(e);
      throw e;
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closing = true;
    try {
      await this.reader?.cancel();
    } catch {
      /* ignore */
    }
    try {
      this.writer?.releaseLock();
    } catch {
      /* ignore */
    }
    try {
      await this.port.close();
    } catch {
      /* ignore: already closed or lost */
    }
    this.finish(null);
  }

  private finish(error: Error | null): void {
    if (this.closed) return;
    this.closed = true;
    navigator.serial.removeEventListener('disconnect', this.onDisconnect);
    if (error && !this.closing) {
      // Release the port so it can be opened again after it is plugged back in.
      this.closing = true;
      void (async () => {
        try {
          await this.reader?.cancel();
        } catch {
          /* ignore */
        }
        try {
          this.writer?.releaseLock();
        } catch {
          /* ignore */
        }
        await this.port.close().catch(() => undefined);
      })();
    }
    this.onClose?.(error);
  }
}
