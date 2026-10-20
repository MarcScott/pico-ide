/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// A stand-in for navigator.serial that forwards bytes to a real Pico through
// Node's serialport. It lets Playwright drive the whole IDE against real
// hardware without the browser's port chooser, which automation cannot
// click. Everything above the SerialPort object is the real IDE code.

import type { BrowserContext, Page } from '@playwright/test';
import { SerialPort } from 'serialport';

export interface Bridge {
  /** Close the Node side as if the cable was pulled out. */
  unplug(): Promise<void>;
  /** Release the port at the end of a test. */
  close(): Promise<void>;
  /** Bytes written by the page so far. */
  bytesWritten(): number;
}

export async function installSerialBridge(context: BrowserContext, path: string): Promise<Bridge> {
  let port: SerialPort | null = null;
  let queue = Promise.resolve();
  let written = 0;
  let page: Page | null = null;
  const push = (fn: () => Promise<unknown>) => (queue = queue.then(() => fn().then(() => undefined, () => undefined)));

  await context.exposeBinding('__picoSerial', async ({ page: p }, op: string, arg?: string) => {
    page = p;
    if (op === 'present') {
      // macOS lists /dev/tty.* for the /dev/cu.* device the tests open.
      const names = new Set([path, path.replace('/dev/cu.', '/dev/tty.')]);
      return (await SerialPort.list()).some((x) => names.has(x.path));
    }
    if (op === 'open') {
      if (port?.isOpen) throw new Error('Failed to open serial port.');
      port = await new Promise<SerialPort>((resolve, reject) => {
        const sp = new SerialPort({ path, baudRate: 115200, autoOpen: false });
        sp.open((err) => (err ? reject(err) : resolve(sp)));
      });
      port.on('data', (d: Buffer) => {
        const b64 = d.toString('base64');
        push(() => p.evaluate((x) => (window as unknown as { __picoSerialPush(x: string): void }).__picoSerialPush(x), b64));
      });
      port.on('close', () => {
        push(() => p.evaluate(() => (window as unknown as { __picoSerialLost(): void }).__picoSerialLost()));
      });
      return true;
    }
    if (op === 'write' && port && arg) {
      const data = Buffer.from(arg, 'base64');
      written += data.length;
      await new Promise<void>((resolve, reject) => port!.write(data, (e) => (e ? reject(e) : port!.drain((e2) => (e2 ? reject(e2) : resolve())))));
      return true;
    }
    if (op === 'close' && port) {
      const p0 = port;
      port = null;
      p0.removeAllListeners('close');
      await new Promise<void>((resolve) => p0.close(() => resolve()));
      return true;
    }
    return true;
  });

  await context.addInitScript(() => {
    type Listener = (e: { target: unknown; type: string }) => void;
    const listeners: Record<string, Listener[]> = {};
    const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bytesToB64 = (bytes: Uint8Array) => {
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const call = (window as unknown as { __picoSerial(op: string, arg?: string): Promise<boolean> }).__picoSerial;
    class FakePort {
      readable: ReadableStream<Uint8Array> | null = null;
      writable: WritableStream<Uint8Array> | null = null;
      getInfo() {
        return { usbVendorId: 0x2e8a, usbProductId: 0x0005 };
      }
      async open() {
        try {
          await (window as unknown as { __picoSerial(op: string): Promise<boolean> }).__picoSerial('open');
        } catch {
          throw new DOMException('Failed to open serial port.', 'NetworkError');
        }
        this.readable = new ReadableStream<Uint8Array>({
          start: (c) => {
            (window as unknown as Record<string, unknown>).__picoSerialPush = (b64: string) => c.enqueue(b64ToBytes(b64));
            (window as unknown as Record<string, unknown>).__picoSerialLost = () => {
              try {
                c.error(new DOMException('The device has been lost.', 'NetworkError'));
              } catch {
                /* already closed */
              }
              this.readable = null;
              for (const l of listeners.disconnect ?? []) l({ target: this, type: 'disconnect' });
            };
          },
        });
        this.writable = new WritableStream<Uint8Array>({
          write: async (chunk) => {
            await (window as unknown as { __picoSerial(op: string, arg?: string): Promise<boolean> }).__picoSerial('write', bytesToB64(chunk));
          },
        });
      }
      async setSignals() {}
      async close() {
        this.readable = null;
        this.writable = null;
        await (window as unknown as { __picoSerial(op: string): Promise<boolean> }).__picoSerial('close');
      }
    }
    const port = new FakePort();
    let granted = false;
    const serial = {
      async requestPort() {
        // Tests set this to simulate closing the browser's port chooser.
        if ((window as unknown as { __picoChooserCancel?: boolean }).__picoChooserCancel) {
          throw new DOMException('No port selected by the user.', 'NotFoundError');
        }
        granted = true;
        return port;
      },
      async getPorts() {
        // Like Chrome, only ports that are plugged in are listed.
        return granted && (await call('present')) ? [port] : [];
      },
      addEventListener(type: string, fn: Listener) {
        (listeners[type] ??= []).push(fn);
      },
      removeEventListener(type: string, fn: Listener) {
        listeners[type] = (listeners[type] ?? []).filter((x) => x !== fn);
      },
    };
    Object.defineProperty(Navigator.prototype, 'serial', { configurable: true, get: () => serial });
  });

  // Release the port when the test's browser context closes, so the next
  // test (or the next spec file) can open it.
  context.on('close', () => {
    const p0 = port;
    port = null;
    if (p0?.isOpen) {
      p0.removeAllListeners('close');
      p0.close();
    }
  });

  return {
    async unplug() {
      const p0 = port;
      port = null;
      if (p0) await new Promise<void>((resolve) => p0.close(() => resolve()));
      if (page) await queue;
    },
    async close() {
      const p0 = port;
      port = null;
      if (p0?.isOpen) {
        p0.removeAllListeners('close');
        await new Promise<void>((resolve) => p0.close(() => resolve()));
      }
    },
    bytesWritten: () => written,
  };
}
