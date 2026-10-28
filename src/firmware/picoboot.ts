/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Install firmware through the Pico's boot ROM over WebUSB. In BOOTSEL mode
// the boot ROM offers a USB drive and a vendor interface, PICOBOOT, that
// erases, writes and reads flash directly. This is what picotool uses.
// Protocol: RP2040 datasheet section 2.8.5, RP2350 datasheet section 5.6.

import { FLASH_BASE, SECTOR_SIZE, type Chip, type FlashImage } from './uf2';

export const RPI_VENDOR_ID = 0x2e8a;
/** USB product IDs of the boot ROM in BOOTSEL mode. */
export const BOOTROM_PRODUCT: Record<Chip, number> = { RP2040: 0x0003, RP2350: 0x000f };
export const BOOTROM_FILTERS: USBDeviceFilter[] = Object.values(BOOTROM_PRODUCT).map((productId) => ({ vendorId: RPI_VENDOR_ID, productId }));

const MAGIC = 0x431fd10b;
const CMD = {
  exclusiveAccess: 0x01,
  reboot: 0x02,
  flashErase: 0x03,
  read: 0x84,
  write: 0x05,
  exitXip: 0x06,
  reboot2: 0x0a,
} as const;
const EXCLUSIVE_AND_EJECT = 2;
const IF_RESET = 0x41;
const IF_CMD_STATUS = 0x42;
/** Top of RP2040 SRAM, the stack pointer picotool gives a normal reboot. */
const RP2040_SRAM_END = 0x20042000;
const TIMEOUT_MS = 5000;

export type FlashErrorCode =
  | 'unsupported' // no WebUSB in this browser
  | 'blocked' // WebUSB is turned off by policy or the page is not secure
  | 'no-device' // the chooser was closed without picking a Pico
  | 'cannot-open' // the device could not be opened or claimed (often a missing driver on Windows)
  | 'wrong-chip' // the firmware is for the other chip
  | 'lost' // the Pico was unplugged during the install
  | 'timeout'
  | 'failed' // the boot ROM refused a command
  | 'verify'; // what was read back differs from what was written

export class FlashError extends Error {
  constructor(
    public readonly code: FlashErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FlashError';
  }
}

export function chipOf(device: USBDevice): Chip | null {
  if (device.vendorId !== RPI_VENDOR_ID) return null;
  if (device.productId === BOOTROM_PRODUCT.RP2040) return 'RP2040';
  if (device.productId === BOOTROM_PRODUCT.RP2350) return 'RP2350';
  return null;
}

export type FlashPhase = 'preparing' | 'writing' | 'checking' | 'restarting';

export interface FlashProgress {
  phase: FlashPhase;
  done: number;
  total: number;
}

export class Picoboot {
  private token = 1;

  private constructor(
    readonly device: USBDevice,
    readonly chip: Chip,
    private readonly iface: number,
    private readonly epOut: number,
    private readonly epIn: number,
  ) {}

  /**
   * Open a boot ROM device and claim its PICOBOOT interface. On Windows,
   * Chrome waits for ever, instead of failing, to open or claim an interface
   * with no driver (an original Pico without WinUSB), so each step has a limit.
   */
  static async open(device: USBDevice): Promise<Picoboot> {
    const chip = chipOf(device);
    if (!chip) throw new FlashError('cannot-open', 'Not a Pico in BOOTSEL mode');
    const stuck = () => new FlashError('cannot-open', 'The Pico did not answer when it was opened');
    try {
      if (!device.opened) await settle(device.open(), stuck);
      if (device.configuration === null) await settle(device.selectConfiguration(1), stuck);
    } catch (err) {
      throw err instanceof FlashError ? err : new FlashError('cannot-open', describe(err));
    }
    const found = device.configuration?.interfaces.find((i) => i.alternates.some((a) => a.interfaceClass === 0xff));
    const alt = found?.alternates.find((a) => a.interfaceClass === 0xff);
    const epOut = alt?.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
    const epIn = alt?.endpoints.find((e) => e.direction === 'in' && e.type === 'bulk');
    if (!found || !epOut || !epIn) {
      await device.close().catch(() => undefined);
      throw new FlashError('cannot-open', 'The boot ROM has no PICOBOOT interface');
    }
    try {
      await settle(device.claimInterface(found.interfaceNumber), stuck);
    } catch (err) {
      if (err instanceof FlashError) {
        // Closing can wait for ever too, so do not wait for it.
        void device.close().catch(() => undefined);
        throw err;
      }
      await device.close().catch(() => undefined);
      throw new FlashError('cannot-open', describe(err));
    }
    const boot = new Picoboot(device, chip, found.interfaceNumber, epOut.endpointNumber, epIn.endpointNumber);
    await boot.resetInterface();
    return boot;
  }

  async close(): Promise<void> {
    try {
      await this.device.releaseInterface(this.iface);
    } catch {
      /* already gone */
    }
    await this.device.close().catch(() => undefined);
  }

  /** Clear a stalled command so the next one starts cleanly. */
  private async resetInterface(): Promise<void> {
    await settle(
      this.device.controlTransferOut({ requestType: 'vendor', recipient: 'interface', request: IF_RESET, value: 0, index: this.iface }),
      () => new FlashError('timeout', 'The Pico stopped answering'),
    ).catch(() => undefined);
  }

  /** Status of the last command, for error messages. */
  private async status(): Promise<string> {
    try {
      const r = await settle(
        this.device.controlTransferIn({ requestType: 'vendor', recipient: 'interface', request: IF_CMD_STATUS, value: 0, index: this.iface }, 16),
        () => new FlashError('timeout', 'The Pico stopped answering'),
      );
      if (!r.data || r.data.byteLength < 9) return '';
      return `status ${r.data.getUint32(4, true)} for command 0x${r.data.getUint8(8).toString(16)}`;
    } catch {
      return '';
    }
  }

  private async command(id: number, args: Uint8Array, transferLength = 0, out?: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null> {
    const packet = new Uint8Array(32);
    const view = new DataView(packet.buffer);
    view.setUint32(0, MAGIC, true);
    view.setUint32(4, this.token++, true);
    view.setUint8(8, id);
    view.setUint8(9, args.length);
    view.setUint32(12, transferLength, true);
    packet.set(args, 16);
    const isIn = (id & 0x80) !== 0;
    try {
      await this.expect(this.device.transferOut(this.epOut, packet));
      let data: Uint8Array | null = null;
      if (isIn && transferLength) {
        data = new Uint8Array(transferLength);
        let got = 0;
        while (got < transferLength) {
          const r = await this.expect(this.device.transferIn(this.epIn, transferLength - got));
          const chunk = new Uint8Array(r.data!.buffer, r.data!.byteOffset, r.data!.byteLength);
          if (!chunk.length) break;
          data.set(chunk, got);
          got += chunk.length;
        }
        if (got !== transferLength) throw new FlashError('failed', `Short read: ${got} of ${transferLength} bytes`);
      } else if (out) {
        await this.expect(this.device.transferOut(this.epOut, out));
      }
      // The boot ROM finishes each command with an empty packet the other way.
      if (isIn) await this.expect(this.device.transferOut(this.epOut, new Uint8Array(0)));
      else await this.expect(this.device.transferIn(this.epIn, 64));
      return data;
    } catch (err) {
      const detail = await this.status();
      await this.resetInterface();
      if (err instanceof FlashError) throw detail ? new FlashError(err.code, `${err.message}; ${detail}`) : err;
      throw classifyUsbError(err, detail);
    }
  }

  /** Fail when a transfer stalls, and give up when the Pico stops answering. */
  private async expect<T extends USBOutTransferResult | USBInTransferResult>(transfer: Promise<T>): Promise<T> {
    const r = await settle(transfer, () => new FlashError('timeout', 'The Pico stopped answering'));
    if (r.status !== 'ok') throw new FlashError('failed', `USB transfer ${r.status}`);
    return r;
  }

  /** Stop the BOOTSEL drive taking writes while the IDE installs, and hide it. */
  async exclusiveAccess(): Promise<void> {
    await this.command(CMD.exclusiveAccess, Uint8Array.of(EXCLUSIVE_AND_EJECT));
  }

  /** Leave execute-in-place mode so flash can be erased and written. */
  async exitXip(): Promise<void> {
    await this.command(CMD.exitXip, words());
  }

  async erase(address: number, size: number): Promise<void> {
    await this.command(CMD.flashErase, words(address, size));
  }

  async write(address: number, data: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.command(CMD.write, words(address, data.length), data.length, data);
  }

  async read(address: number, size: number): Promise<Uint8Array> {
    return (await this.command(CMD.read, words(address, size), size))!;
  }

  /** Restart into the newly written firmware. The device disconnects. */
  async reboot(): Promise<void> {
    try {
      if (this.chip === 'RP2040') await this.command(CMD.reboot, words(0, RP2040_SRAM_END, 500));
      else await this.command(CMD.reboot2, words(0, 500, 0, 0));
    } catch (err) {
      // The Pico may restart before the acknowledgement arrives.
      if (!(err instanceof FlashError && (err.code === 'lost' || err.code === 'timeout'))) throw err;
    }
  }
}

/**
 * Erase, write and check each sector of the image, then restart the Pico.
 * Only the sectors the firmware covers are touched, so the files saved on
 * the Pico (stored after the firmware in flash) are kept.
 */
export async function flashImage(boot: Picoboot, image: FlashImage, onProgress: (p: FlashProgress) => void = () => {}): Promise<void> {
  if (image.chip !== boot.chip) throw new FlashError('wrong-chip', `Firmware is for ${image.chip}, the Pico has ${boot.chip}`);
  const total = image.sectors.length;
  onProgress({ phase: 'preparing', done: 0, total });
  await boot.exclusiveAccess();
  await boot.exitXip();
  for (const [i, s] of image.sectors.entries()) {
    onProgress({ phase: 'writing', done: i, total });
    if (s.address < FLASH_BASE || s.address % SECTOR_SIZE) throw new FlashError('failed', `Bad sector address 0x${s.address.toString(16)}`);
    await boot.erase(s.address, SECTOR_SIZE);
    await boot.write(s.address, s.data);
  }
  for (const [i, s] of image.sectors.entries()) {
    onProgress({ phase: 'checking', done: i, total });
    const back = await boot.read(s.address, SECTOR_SIZE);
    if (!sameBytes(back, s.data)) throw new FlashError('verify', `Sector 0x${s.address.toString(16)} did not read back the same`);
  }
  onProgress({ phase: 'restarting', done: total, total });
  await boot.reboot();
  await boot.close();
}

/** Command arguments as little-endian 32-bit words. */
function words(...values: number[]): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((v, i) => view.setUint32(i * 4, v >>> 0, true));
  return out;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Wait for a WebUSB call, but give up with `error` after TIMEOUT_MS. */
async function settle<T>(call: Promise<T>, error: () => FlashError): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(error()), TIMEOUT_MS);
  });
  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function describe(err: unknown): string {
  const e = err as { name?: string; message?: string };
  return `${e?.name ?? 'Error'}: ${e?.message ?? String(err)}`;
}

function classifyUsbError(err: unknown, detail: string): FlashError {
  const e = err as { name?: string; message?: string };
  const message = [describe(err), detail].filter(Boolean).join('; ');
  if (e?.name === 'NotFoundError' || /disconnect|no device|LIBUSB_ERROR_NO_DEVICE/i.test(e?.message ?? '')) return new FlashError('lost', message);
  return new FlashError('failed', message);
}
