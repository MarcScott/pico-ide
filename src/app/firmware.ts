/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Installing MicroPython from the browser (D 09). The IDE writes the bundled
// UF2 through the boot ROM over WebUSB. A Pico that already runs MicroPython
// is restarted into the boot ROM over serial, so no button is needed. Where
// WebUSB cannot reach the boot ROM (an original Pico on Windows has no driver
// for it), the file can be saved straight onto the BOOTSEL drive instead.

import { connection, consoleModel } from './state';
import { connect } from './board';
import { t } from '../i18n';
import { sha256Hex } from '../transport/bytes';
import { grantedPorts } from '../transport/webserial';
import { delay } from '../transport/repl';
import { PROFILES, type BoardProfileId } from '../board/profiles';
import { BOOTROM_FILTERS, FlashError, Picoboot, chipOf, flashImage, type FlashProgress } from '../firmware/picoboot';
import { parseUf2, type Chip } from '../firmware/uf2';

export interface FirmwareInfo {
  micropython: string;
  released: string;
  boards: Record<string, { file: string; url: string; sha256: string; bundled: boolean; drive: string; size?: number; asset?: string }>;
}

export function loadFirmwareInfo(): Promise<FirmwareInfo> {
  return fetch('firmware/firmware.json').then((r) => {
    if (!r.ok) throw new Error(`firmware.json: ${r.status}`);
    return r.json() as Promise<FirmwareInfo>;
  });
}

export function webUsbAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator && window.isSecureContext;
}

export function driveSaveAvailable(): boolean {
  return typeof window !== 'undefined' && 'showSaveFilePicker' in window;
}

/** The bundled UF2 for a board, checked against its pinned SHA-256. */
export async function firmwareFile(info: FirmwareInfo, board: BoardProfileId): Promise<Uint8Array> {
  const fw = info.boards[board];
  if (!fw?.asset) throw new FlashError('failed', `No bundled firmware for ${board}`);
  const res = await fetch(fw.asset);
  if (!res.ok) throw new FlashError('failed', `${fw.file}: ${res.status}`);
  const data = new Uint8Array(await res.arrayBuffer());
  if ((await sha256Hex(data)) !== fw.sha256) throw new FlashError('failed', `${fw.file}: SHA-256 does not match`);
  return data;
}

/** The same kind of board with the other chip, when the Pico turns out to differ. */
export function boardForChip(board: BoardProfileId, chip: Chip): BoardProfileId {
  if (PROFILES[board].chip === chip) return board;
  const wireless = PROFILES[board].wireless;
  return chip === 'RP2040' ? (wireless ? 'pico_w' : 'pico') : wireless ? 'pico2_w' : 'pico2';
}

/** Restart the connected Pico into the boot ROM. */
export async function restartIntoBootloader(): Promise<void> {
  await connection.enterBootloader();
  consoleModel.notice(t('firmware.console.bootloader'), 'info');
}

/** A Pico in BOOTSEL mode this site may already use, without the chooser. */
export async function findBootrom(waitMs = 0): Promise<USBDevice | null> {
  if (!webUsbAvailable()) return null;
  const until = Date.now() + waitMs;
  for (;;) {
    const devices = await navigator.usb.getDevices().catch(() => [] as USBDevice[]);
    const found = devices.find((d) => chipOf(d));
    if (found || Date.now() >= until) return found ?? null;
    await delay(250);
  }
}

/** Show the browser's USB chooser, listing only Picos in BOOTSEL mode. Needs a click. */
export async function chooseBootrom(): Promise<USBDevice> {
  if (!webUsbAvailable()) throw new FlashError('unsupported', 'WebUSB is not available');
  try {
    return await navigator.usb.requestDevice({ filters: BOOTROM_FILTERS });
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name === 'NotFoundError') throw new FlashError('no-device', 'No Pico chosen');
    if (name === 'SecurityError' || name === 'NotAllowedError') throw new FlashError('blocked', String((err as Error).message));
    throw new FlashError('failed', String((err as Error)?.message ?? err));
  }
}

export async function installFirmware(device: USBDevice, uf2: Uint8Array, chip: Chip, onProgress: (p: FlashProgress) => void): Promise<void> {
  const image = parseUf2(uf2, chip);
  const boot = await Picoboot.open(device);
  try {
    await flashImage(boot, image, onProgress);
  } catch (err) {
    await boot.close();
    throw err;
  }
}

/**
 * After an install, wait for MicroPython's serial port to come back and
 * connect to it. Only ports this site was allowed before can be opened
 * without a click; returns false when the user needs to choose Connect.
 */
export async function reconnectAfterInstall(waitMs = 10_000): Promise<boolean> {
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await delay(500);
    const ports = (await grantedPorts()).filter((p) => p.getInfo().usbVendorId === 0x2e8a);
    if (ports.length === 1) {
      // The port can take a moment to accept being opened after it appears.
      await delay(500);
      return connect(ports[0]);
    }
  }
  return false;
}

/**
 * Save the UF2 with the browser's save dialog, for the user to put on the
 * BOOTSEL drive. The boot ROM installs the blocks as they are written and
 * restarts at the last one, so an error when closing the file is expected.
 */
export async function saveToDrive(file: string, data: Uint8Array): Promise<'saved' | 'cancelled'> {
  const picker = (window as unknown as { showSaveFilePicker: (o: object) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
  let handle: FileSystemFileHandle;
  try {
    handle = await picker({ suggestedName: file, types: [{ description: 'UF2', accept: { 'application/octet-stream': ['.uf2'] } }] });
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return 'cancelled';
    throw err;
  }
  const writable = await handle.createWritable();
  await writable.write(data as Uint8Array<ArrayBuffer>);
  await writable.close().catch(() => undefined);
  return 'saved';
}
