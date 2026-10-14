/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Board profiles: which GP pins exist on the header, their physical pin
// numbers, analogue (ADC) capability, PWM channel and I2C bus.

export type BoardProfileId = 'pico' | 'pico_w' | 'pico2' | 'pico2_w';

export interface PinInfo {
  /** GPIO number, as used in MicroPython (GP15 -> 15). */
  gp: number;
  /** Physical header pin number, 1 to 40. */
  physical: number;
  /** ADC channel if the pin can read analogue voltages. */
  adc?: number;
  /** PWM slice and channel, for example "7B". Pins sharing one conflict. */
  pwm: string;
  /** The I2C bus this pin can join, and whether it carries SDA or SCL there. */
  i2c: { bus: 0 | 1; role: 'sda' | 'scl' };
}

export interface BoardProfile {
  id: BoardProfileId;
  /** Translation key for the display name. */
  nameKey: string;
  chip: 'RP2040' | 'RP2350';
  /** False until the profile has passed the hardware test checklist. */
  validated: boolean;
  wireless: boolean;
  /** MicroPython firmware build name, as in sys.implementation._build. */
  build: string;
  /** Firmware download page on micropython.org. */
  firmwarePage: string;
  pins: PinInfo[];
}

/** Physical header layout shared by Pico, Pico W, Pico 2 and Pico 2 W. */
export const HEADER: { physical: number; label: string; gp?: number }[] = [
  { physical: 1, label: 'GP0', gp: 0 },
  { physical: 2, label: 'GP1', gp: 1 },
  { physical: 3, label: 'GND' },
  { physical: 4, label: 'GP2', gp: 2 },
  { physical: 5, label: 'GP3', gp: 3 },
  { physical: 6, label: 'GP4', gp: 4 },
  { physical: 7, label: 'GP5', gp: 5 },
  { physical: 8, label: 'GND' },
  { physical: 9, label: 'GP6', gp: 6 },
  { physical: 10, label: 'GP7', gp: 7 },
  { physical: 11, label: 'GP8', gp: 8 },
  { physical: 12, label: 'GP9', gp: 9 },
  { physical: 13, label: 'GND' },
  { physical: 14, label: 'GP10', gp: 10 },
  { physical: 15, label: 'GP11', gp: 11 },
  { physical: 16, label: 'GP12', gp: 12 },
  { physical: 17, label: 'GP13', gp: 13 },
  { physical: 18, label: 'GND' },
  { physical: 19, label: 'GP14', gp: 14 },
  { physical: 20, label: 'GP15', gp: 15 },
  { physical: 21, label: 'GP16', gp: 16 },
  { physical: 22, label: 'GP17', gp: 17 },
  { physical: 23, label: 'GND' },
  { physical: 24, label: 'GP18', gp: 18 },
  { physical: 25, label: 'GP19', gp: 19 },
  { physical: 26, label: 'GP20', gp: 20 },
  { physical: 27, label: 'GP21', gp: 21 },
  { physical: 28, label: 'GND' },
  { physical: 29, label: 'GP22', gp: 22 },
  { physical: 30, label: 'RUN' },
  { physical: 31, label: 'GP26', gp: 26 },
  { physical: 32, label: 'GP27', gp: 27 },
  { physical: 33, label: 'AGND' },
  { physical: 34, label: 'GP28', gp: 28 },
  { physical: 35, label: 'ADC_VREF' },
  { physical: 36, label: '3V3(OUT)' },
  { physical: 37, label: '3V3_EN' },
  { physical: 38, label: 'GND' },
  { physical: 39, label: 'VSYS' },
  { physical: 40, label: 'VBUS' },
];

const ADC: Record<number, number> = { 26: 0, 27: 1, 28: 2 };

function pwmChannel(gp: number): string {
  const slice = (gp >> 1) & 7;
  return `${slice}${gp & 1 ? 'B' : 'A'}`;
}

/**
 * I2C function of a pin, the same on the RP2040 and RP2350: GP0 is I2C0 SDA,
 * GP1 I2C0 SCL, GP2 I2C1 SDA, GP3 I2C1 SCL, then the pattern repeats.
 * MicroPython's I2C(0) and I2C(1) refuse any other pins.
 */
export function i2cFunction(gp: number): PinInfo['i2c'] {
  return { bus: ((gp >> 1) & 1) as 0 | 1, role: gp & 1 ? 'scl' : 'sda' };
}

function headerPins(): PinInfo[] {
  return HEADER.filter((h) => h.gp !== undefined).map((h) => ({
    gp: h.gp!,
    physical: h.physical,
    adc: ADC[h.gp!],
    pwm: pwmChannel(h.gp!),
    i2c: i2cFunction(h.gp!),
  }));
}

export const PROFILES: Record<BoardProfileId, BoardProfile> = {
  pico: {
    id: 'pico',
    nameKey: 'board.pico',
    chip: 'RP2040',
    validated: true,
    wireless: false,
    build: 'RPI_PICO',
    firmwarePage: 'https://micropython.org/download/RPI_PICO/',
    pins: headerPins(),
  },
  pico_w: {
    id: 'pico_w',
    nameKey: 'board.pico_w',
    chip: 'RP2040',
    validated: false,
    wireless: true,
    build: 'RPI_PICO_W',
    firmwarePage: 'https://micropython.org/download/RPI_PICO_W/',
    pins: headerPins(),
  },
  pico2: {
    id: 'pico2',
    nameKey: 'board.pico2',
    chip: 'RP2350',
    validated: false,
    wireless: false,
    build: 'RPI_PICO2',
    firmwarePage: 'https://micropython.org/download/RPI_PICO2/',
    pins: headerPins(),
  },
  pico2_w: {
    id: 'pico2_w',
    nameKey: 'board.pico2_w',
    chip: 'RP2350',
    validated: false,
    wireless: true,
    build: 'RPI_PICO2_W',
    firmwarePage: 'https://micropython.org/download/RPI_PICO2_W/',
    pins: headerPins(),
  },
};

export const DEFAULT_PROFILE: BoardProfileId = 'pico';

export function getProfile(id: string | undefined): BoardProfile {
  return PROFILES[(id as BoardProfileId) ?? DEFAULT_PROFILE] ?? PROFILES[DEFAULT_PROFILE];
}

export function findPin(profile: BoardProfile, gp: number): PinInfo | undefined {
  return profile.pins.find((p) => p.gp === gp);
}

export function isProfileId(id: unknown): id is BoardProfileId {
  return typeof id === 'string' && id in PROFILES;
}
