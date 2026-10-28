/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// UF2 reading and PICOBOOT flashing against a simulated boot ROM. The real
// boot ROM is exercised by tests/scripts/picoboot-probe.ts.

import { describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FAMILY, FLASH_BASE, SECTOR_SIZE, Uf2Error, parseUf2, type Chip } from '../../src/firmware/uf2';
import { BOOTROM_PRODUCT, FlashError, Picoboot, flashImage, type FlashProgress } from '../../src/firmware/picoboot';

const firmware = JSON.parse(readFileSync(join(process.cwd(), 'libraries/firmware.json'), 'utf8')) as { boards: Record<string, { file: string }> };
const uf2 = (board: string) => new Uint8Array(readFileSync(join(process.cwd(), 'libraries/cache', firmware.boards[board].file)));

/** Build a UF2 file from 256-byte pages. */
function makeUf2(pages: { address: number; fill: number; family?: number }[]): Uint8Array {
  const out = new Uint8Array(pages.length * 512);
  const view = new DataView(out.buffer);
  pages.forEach((p, i) => {
    const at = i * 512;
    [0x0a324655, 0x9e5d5157, 0x2000, p.address, 256, i, pages.length, p.family ?? FAMILY.RP2040].forEach((w, k) => view.setUint32(at + k * 4, w, true));
    out.fill(p.fill, at + 32, at + 32 + 256);
    view.setUint32(at + 508, 0x0ab16f30, true);
  });
  return out;
}

describe('UF2 (D 09)', () => {
  test('reads the bundled Pico firmware into whole sectors from the start of flash', () => {
    const image = parseUf2(uf2('pico'), 'RP2040');
    expect(image.sectors[0].address).toBe(FLASH_BASE);
    expect(image.bytes).toBe(uf2('pico').length / 2);
    for (const s of image.sectors) {
      expect(s.address % SECTOR_SIZE).toBe(0);
      expect(s.data.length).toBe(SECTOR_SIZE);
    }
    // Firmware ends well before the filesystem (1.4 MB at the end of 2 MB).
    const last = image.sectors[image.sectors.length - 1];
    expect(last.address + SECTOR_SIZE).toBeLessThan(FLASH_BASE + 2 * 1024 * 1024 - 1408 * 1024);
  });

  test('skips the RP2350 drag-and-drop workaround block', () => {
    const image = parseUf2(uf2('pico2'), 'RP2350');
    expect(image.sectors.every((s) => s.address < FLASH_BASE + 4 * 1024 * 1024)).toBe(true);
    expect(image.sectors[0].address).toBe(FLASH_BASE);
  });

  test('refuses firmware for the other chip, damaged files and missing blocks', () => {
    expect(() => parseUf2(uf2('pico'), 'RP2350')).toThrow(expect.objectContaining({ reason: 'wrong-chip' }));
    expect(() => parseUf2(new Uint8Array(1000), 'RP2040')).toThrow(Uf2Error);
    const missing = makeUf2([{ address: FLASH_BASE, fill: 1 }, { address: FLASH_BASE + 256, fill: 2 }]).slice(0, 512);
    expect(() => parseUf2(missing, 'RP2040')).toThrow(expect.objectContaining({ reason: 'incomplete' }));
    expect(() => parseUf2(makeUf2([{ address: 0x20000000, fill: 1 }]), 'RP2040')).toThrow(expect.objectContaining({ reason: 'bad-address' }));
  });

  test('pads part-filled sectors with erased flash', () => {
    const image = parseUf2(makeUf2([{ address: FLASH_BASE + 256, fill: 7 }]), 'RP2040');
    expect(image.sectors).toHaveLength(1);
    expect(image.sectors[0].data[0]).toBe(0xff);
    expect(image.sectors[0].data[256]).toBe(7);
    expect(image.sectors[0].data[512]).toBe(0xff);
  });
});

/** Just enough of the boot ROM's PICOBOOT interface, over a 2 MB flash. */
class FakeBootrom {
  flash = new Uint8Array(2 * 1024 * 1024).fill(0xab);
  log: string[] = [];
  corruptWrites = false;
  unplugAfterWrites = Infinity;
  private pending: { id: number; addr: number; size: number } | null = null;
  private pendingIn: Uint8Array | null = null;
  private ack: 'in' | 'out' | null = null;
  private writes = 0;
  opened = false;
  configuration: unknown = {
    interfaces: [
      { interfaceNumber: 0, alternates: [{ interfaceClass: 8, endpoints: [] }] },
      {
        interfaceNumber: 1,
        alternates: [{ interfaceClass: 0xff, endpoints: [{ endpointNumber: 3, direction: 'out', type: 'bulk' }, { endpointNumber: 4, direction: 'in', type: 'bulk' }] }],
      },
    ],
  };
  constructor(
    readonly productId: number,
    readonly vendorId = 0x2e8a,
  ) {}
  async open() {
    this.opened = true;
  }
  async close() {
    this.opened = false;
  }
  async selectConfiguration() {}
  async claimInterface() {}
  async releaseInterface() {}
  async controlTransferOut() {
    return { status: 'ok' as const, bytesWritten: 0 };
  }
  async controlTransferIn() {
    return { status: 'ok' as const, data: new DataView(new ArrayBuffer(16)) };
  }
  async transferOut(_ep: number, data: Uint8Array) {
    if (this.writes >= this.unplugAfterWrites) throw new DOMException('The device was disconnected.', 'NotFoundError');
    if (this.pending && this.pending.id === 0x05) {
      const off = this.pending.addr - FLASH_BASE;
      const bytes = this.corruptWrites ? data.map((b) => b ^ 1) : data;
      for (let i = 0; i < bytes.length; i++) this.flash[off + i] &= bytes[i]; // flash can only clear bits
      this.writes++;
      this.pending = null;
      this.ack = 'in';
      return { status: 'ok' as const, bytesWritten: data.length };
    }
    if (data.length === 0 && this.ack === 'out') {
      this.ack = null;
      return { status: 'ok' as const, bytesWritten: 0 };
    }
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    expect(v.getUint32(0, true)).toBe(0x431fd10b);
    const id = v.getUint8(8);
    const addr = v.getUint32(16, true);
    const size = v.getUint32(20, true);
    const names: Record<number, string> = { 1: 'exclusive', 2: 'reboot', 3: 'erase', 0x84: 'read', 5: 'write', 6: 'exit-xip', 0x0a: 'reboot2' };
    this.log.push(id === 3 || id === 5 || id === 0x84 ? `${names[id]} ${(addr - FLASH_BASE).toString(16)}` : names[id]);
    if (id === 3) this.flash.fill(0xff, addr - FLASH_BASE, addr - FLASH_BASE + size);
    if (id === 5) {
      this.pending = { id, addr, size };
      return { status: 'ok' as const, bytesWritten: 32 };
    }
    if (id === 0x84) {
      this.pendingIn = this.flash.slice(addr - FLASH_BASE, addr - FLASH_BASE + size);
      this.ack = 'out';
      return { status: 'ok' as const, bytesWritten: 32 };
    }
    this.ack = 'in';
    return { status: 'ok' as const, bytesWritten: 32 };
  }
  async transferIn(_ep: number, length: number) {
    if (this.pendingIn) {
      const chunk = this.pendingIn.slice(0, Math.min(length, 1024));
      this.pendingIn = this.pendingIn.length > chunk.length ? this.pendingIn.slice(chunk.length) : null;
      return { status: 'ok' as const, data: new DataView(chunk.buffer) };
    }
    expect(this.ack).toBe('in');
    this.ack = null;
    return { status: 'ok' as const, data: new DataView(new ArrayBuffer(0)) };
  }
}

const open = (fake: FakeBootrom) => Picoboot.open(fake as unknown as USBDevice);

describe('PICOBOOT flashing (D 09)', () => {
  test('writes and checks only the sectors the firmware covers, then restarts', async () => {
    const fake = new FakeBootrom(BOOTROM_PRODUCT.RP2040);
    const image = parseUf2(uf2('pico'), 'RP2040');
    const phases = new Set<string>();
    await flashImage(await open(fake), image, (p: FlashProgress) => phases.add(p.phase));
    expect([...phases]).toEqual(['preparing', 'writing', 'checking', 'restarting']);
    for (const s of image.sectors) expect(fake.flash.slice(s.address - FLASH_BASE, s.address - FLASH_BASE + SECTOR_SIZE)).toEqual(s.data);
    // Everything after the firmware, where the Pico keeps its files, is untouched.
    const end = image.sectors[image.sectors.length - 1].address - FLASH_BASE + SECTOR_SIZE;
    expect(fake.flash.slice(end).every((b) => b === 0xab)).toBe(true);
    expect(fake.log.slice(0, 4)).toEqual(['exclusive', 'exit-xip', 'erase 0', 'write 0']);
    expect(fake.log.at(-1)).toBe('reboot');
    expect(fake.opened).toBe(false);
  });

  test('uses the RP2350 reboot command on a Pico 2', async () => {
    const fake = new FakeBootrom(BOOTROM_PRODUCT.RP2350);
    fake.flash = new Uint8Array(4 * 1024 * 1024).fill(0xab);
    await flashImage(await open(fake), parseUf2(uf2('pico2'), 'RP2350'));
    expect(fake.log.at(-1)).toBe('reboot2');
  });

  test('refuses firmware for the other chip before touching flash', async () => {
    const fake = new FakeBootrom(BOOTROM_PRODUCT.RP2350);
    const chip: Chip = 'RP2040';
    await expect(flashImage(await open(fake), parseUf2(uf2('pico'), chip))).rejects.toMatchObject({ code: 'wrong-chip' });
    expect(fake.log).toEqual([]);
  });

  test('reports flash that does not read back the same', async () => {
    const fake = new FakeBootrom(BOOTROM_PRODUCT.RP2040);
    fake.corruptWrites = true;
    await expect(flashImage(await open(fake), parseUf2(uf2('pico'), 'RP2040'))).rejects.toMatchObject({ code: 'verify' });
    expect(fake.log).not.toContain('reboot');
  });

  test('reports a Pico unplugged part way through', async () => {
    const fake = new FakeBootrom(BOOTROM_PRODUCT.RP2040);
    fake.unplugAfterWrites = 5;
    const err = await flashImage(await open(fake), parseUf2(uf2('pico'), 'RP2040')).catch((e) => e);
    expect(err).toBeInstanceOf(FlashError);
    expect(err.code).toBe('lost');
  });

  test('refuses a device that is not a Pico boot ROM', async () => {
    await expect(open(new FakeBootrom(0x0005))).rejects.toMatchObject({ code: 'cannot-open' });
  });

  // Chrome on Windows never settles these for an interface with no driver.
  test.each(['open', 'claimInterface'] as const)('gives up when %s never finishes', async (step) => {
    vi.useFakeTimers();
    try {
      const fake = new FakeBootrom(BOOTROM_PRODUCT.RP2040);
      fake[step] = () => new Promise<never>(() => {});
      const result = expect(open(fake)).rejects.toMatchObject({ code: 'cannot-open' });
      await vi.advanceTimersByTimeAsync(5000);
      await result;
    } finally {
      vi.useRealTimers();
    }
  });
});
