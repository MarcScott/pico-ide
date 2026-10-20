/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// A stand-in for navigator.usb that forwards transfers to a real Pico in
// BOOTSEL mode through Node's usb package, as serial-bridge.ts does for
// serial. Automation cannot click the browser's USB chooser; everything above
// the USBDevice object is the real IDE code.

import type { BrowserContext } from '@playwright/test';
import { WebUSB } from 'usb';

const BOOTROM_PRODUCTS = [0x0003, 0x000f];

export async function installUsbBridge(context: BrowserContext): Promise<{ requests(): number }> {
  const usb = new WebUSB({ allowAllDevices: true });
  let requests = 0;
  // Keep one object per attached Pico: opening and claiming must use the same one.
  let current: Awaited<ReturnType<WebUSB['getDevices']>>[number] | undefined;
  const find = async () => {
    const found = (await usb.getDevices()).find((d) => d.vendorId === 0x2e8a && BOOTROM_PRODUCTS.includes(d.productId));
    const same = found && current && found.productId === current.productId && found.serialNumber === current.serialNumber;
    if (!same) current = found;
    return current;
  };
  const b64 = (v: DataView | undefined) => (v ? Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') : '');

  await context.exposeBinding('__picoUsb', async (_source, op: string, args: Record<string, unknown> = {}) => {
    if (op === 'find') {
      if (args.request) {
        requests++;
        // The chooser lists the Pico as soon as it appears.
        for (let i = 0; i < 40 && !(await find()); i++) await new Promise((r) => setTimeout(r, 250));
      }
      const d = await find();
      if (!d) return null;
      return {
        vendorId: d.vendorId,
        productId: d.productId,
        productName: d.productName,
        serialNumber: d.serialNumber,
        // Only the parts Picoboot.open reads.
        configuration: d.configuration && {
          configurationValue: d.configuration.configurationValue,
          interfaces: d.configuration.interfaces.map((i) => ({
            interfaceNumber: i.interfaceNumber,
            alternates: i.alternates.map((a) => ({
              interfaceClass: a.interfaceClass,
              endpoints: a.endpoints.map((e) => ({ endpointNumber: e.endpointNumber, direction: e.direction, type: e.type })),
            })),
          })),
        },
      };
    }
    const d = await find();
    if (!d) throw new Error('NotFoundError: The device was disconnected.');
    const data = typeof args.data === 'string' ? Buffer.from(args.data, 'base64') : undefined;
    switch (op) {
      case 'open':
        if (!d.opened) await d.open();
        return true;
      case 'close':
        await d.close().catch(() => undefined);
        return true;
      case 'selectConfiguration':
        await d.selectConfiguration(args.value as number);
        return true;
      case 'claimInterface':
        await d.claimInterface(args.value as number);
        return true;
      case 'releaseInterface':
        await d.releaseInterface(args.value as number);
        return true;
      case 'controlTransferOut':
        return (await d.controlTransferOut(args.setup as USBControlTransferParameters, data)).status;
      case 'controlTransferIn': {
        const r = await d.controlTransferIn(args.setup as USBControlTransferParameters, args.length as number);
        return { status: r.status, data: b64(r.data) };
      }
      case 'transferOut':
        return (await d.transferOut(args.endpoint as number, data!)).status;
      case 'transferIn': {
        const r = await d.transferIn(args.endpoint as number, args.length as number);
        return { status: r.status, data: b64(r.data) };
      }
    }
    throw new Error(`Unknown USB operation ${op}`);
  });

  await context.addInitScript(() => {
    type Call = (op: string, args?: Record<string, unknown>) => Promise<unknown>;
    const call: Call = (op, args) =>
      (window as unknown as { __picoUsb: Call }).__picoUsb(op, args).catch((e: Error) => {
        const m = /^(\w+Error): (.*)$/.exec(e.message.replace(/^Error: /, ''));
        throw m ? new DOMException(m[2], m[1]) : new DOMException(e.message, 'NetworkError');
      });
    const toB64 = (d?: BufferSource) => {
      if (!d) return undefined;
      const bytes = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const toView = (b64: string) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      return new DataView(bytes.buffer);
    };
    let granted = false;
    const device = (info: Record<string, unknown>) => ({
      ...info,
      opened: false,
      async open() {
        await call('open');
        this.opened = true;
      },
      async close() {
        await call('close');
        this.opened = false;
      },
      selectConfiguration: (value: number) => call('selectConfiguration', { value }),
      claimInterface: (value: number) => call('claimInterface', { value }),
      releaseInterface: (value: number) => call('releaseInterface', { value }),
      async controlTransferOut(setup: unknown, data?: BufferSource) {
        return { status: await call('controlTransferOut', { setup, data: toB64(data) }), bytesWritten: 0 };
      },
      async controlTransferIn(setup: unknown, length: number) {
        const r = (await call('controlTransferIn', { setup, length })) as { status: string; data: string };
        return { status: r.status, data: toView(r.data) };
      },
      async transferOut(endpoint: number, data: BufferSource) {
        return { status: await call('transferOut', { endpoint, data: toB64(data) }), bytesWritten: data.byteLength };
      },
      async transferIn(endpoint: number, length: number) {
        const r = (await call('transferIn', { endpoint, length })) as { status: string; data: string };
        return { status: r.status, data: toView(r.data) };
      },
    });
    const usb = {
      async requestDevice() {
        const info = (await call('find', { request: true })) as Record<string, unknown> | null;
        if (!info) throw new DOMException('No device selected.', 'NotFoundError');
        granted = true;
        return device(info);
      },
      async getDevices() {
        if (!granted) return [];
        const info = (await call('find')) as Record<string, unknown> | null;
        return info ? [device(info)] : [];
      },
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(Navigator.prototype, 'usb', { configurable: true, get: () => usb });
  });

  return { requests: () => requests };
}
