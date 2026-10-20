/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Read a UF2 firmware file into the flash sectors it covers, so the IDE can
// write it through the boot ROM instead of the BOOTSEL drive.
// Format: https://github.com/microsoft/uf2

export type Chip = 'RP2040' | 'RP2350';

const BLOCK_SIZE = 512;
const MAGIC_START0 = 0x0a324655;
const MAGIC_START1 = 0x9e5d5157;
const MAGIC_END = 0x0ab16f30;
const FLAG_NOT_MAIN_FLASH = 0x00000001;
const FLAG_FAMILY_ID = 0x00002000;

/** UF2 family IDs for the chips the IDE flashes (Arm code on RP2350). */
export const FAMILY: Record<Chip, number> = {
  RP2040: 0xe48bff56,
  RP2350: 0xe48bff59,
};

export const FLASH_BASE = 0x10000000;
export const SECTOR_SIZE = 4096;
export const PAGE_SIZE = 256;
/** Largest flash on a supported board (Pico 2 has 4 MB). */
const FLASH_LIMIT = FLASH_BASE + 16 * 1024 * 1024;

export interface FlashImage {
  chip: Chip;
  /** Whole 4 KB sectors to erase and write, in address order. */
  sectors: { address: number; data: Uint8Array<ArrayBuffer> }[];
  /** Bytes of firmware, before padding to whole sectors. */
  bytes: number;
}

export class Uf2Error extends Error {
  constructor(
    public readonly reason: 'not-uf2' | 'wrong-chip' | 'bad-address' | 'incomplete',
    message: string,
  ) {
    super(message);
    this.name = 'Uf2Error';
  }
}

/**
 * Collect the blocks meant for `chip`. Blocks for other families are skipped:
 * RP2350 files start with an extra block for the boot ROM's drag-and-drop
 * workaround (RP2350-E10) that must not be written to flash.
 */
export function parseUf2(file: Uint8Array, chip: Chip): FlashImage {
  if (file.length === 0 || file.length % BLOCK_SIZE !== 0) throw new Uf2Error('not-uf2', 'Not a whole number of UF2 blocks');
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const pages = new Map<number, Uint8Array>();
  const families = new Set<number>();
  let expected = -1;
  const seen = new Set<number>();
  for (let at = 0; at < file.length; at += BLOCK_SIZE) {
    const word = (i: number) => view.getUint32(at + i * 4, true);
    if (word(0) !== MAGIC_START0 || word(1) !== MAGIC_START1 || view.getUint32(at + BLOCK_SIZE - 4, true) !== MAGIC_END) {
      throw new Uf2Error('not-uf2', `Block at ${at} has no UF2 magic`);
    }
    const flags = word(2);
    const address = word(3);
    const size = word(4);
    const blockNo = word(5);
    const blockCount = word(6);
    const family = flags & FLAG_FAMILY_ID ? word(7) : 0;
    if (flags & FLAG_NOT_MAIN_FLASH) continue;
    families.add(family);
    if (family !== FAMILY[chip]) continue;
    if (size !== PAGE_SIZE || address % PAGE_SIZE !== 0) throw new Uf2Error('bad-address', `Block ${blockNo} is not a whole page`);
    if (address < FLASH_BASE || address + size > FLASH_LIMIT) throw new Uf2Error('bad-address', `Block ${blockNo} is outside flash`);
    if (expected < 0) expected = blockCount;
    seen.add(blockNo);
    pages.set(address, file.slice(at + 32, at + 32 + size));
  }
  if (!pages.size) {
    throw new Uf2Error(families.size ? 'wrong-chip' : 'not-uf2', `No blocks for ${chip}`);
  }
  if (seen.size !== expected) throw new Uf2Error('incomplete', `Expected ${expected} blocks, found ${seen.size}`);

  // Group pages into sectors. Gaps inside a sector are erased flash (0xff),
  // as when the boot ROM writes a UF2 copied to its drive.
  const sectors = new Map<number, Uint8Array<ArrayBuffer>>();
  for (const [address, data] of pages) {
    const base = address - (address % SECTOR_SIZE);
    let sector = sectors.get(base);
    if (!sector) {
      sector = new Uint8Array(SECTOR_SIZE).fill(0xff);
      sectors.set(base, sector);
    }
    sector.set(data, address - base);
  }
  return {
    chip,
    sectors: [...sectors.entries()].sort((a, b) => a[0] - b[0]).map(([address, data]) => ({ address, data })),
    bytes: pages.size * PAGE_SIZE,
  };
}
