/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Component types offered in Detect and Do. Each type maps to one library
// class, usually from picozero (DEV 01), and a setup block that names the
// component and its pins. Components are Blockly variables of a dedicated
// type, so renaming and deleting work through the normal variable dropdown,
// and names cannot clash with ordinary variables (BLK 04, AT 11).

import type { PinInfo } from '../board/profiles';
import type { Dependency } from '../project/model';

/** What a pin must be able to do: any digital pin, an analogue pin, or I2C SDA or SCL. */
export type PinKind = 'digital' | 'adc' | 'sda' | 'scl';

/** Can this pin take this role? */
export function pinSuits(kind: PinKind, pin: PinInfo): boolean {
  if (kind === 'adc') return pin.adc !== undefined;
  if (kind === 'sda' || kind === 'scl') return pin.i2c.role === kind;
  return true;
}

export interface PinRole {
  /** Field name on the setup block, for example PIN or RED. */
  field: string;
  /** Translation key for the role, for example "component.pin.trigger". */
  labelKey: string;
  kind: PinKind;
  /**
   * GP numbers the Add dialog suggests, best first. Where a Skill Bricks card
   * shows the component, the card's pin comes first: children copy the card's
   * picture exactly, so the IDE must offer the same pin.
   */
  preferred: number[];
}

export interface ComponentType {
  id: string;
  /** Blockly variable type used for components of this kind. */
  varType: string;
  category: 'detect' | 'do';
  setupBlock: string;
  /** Library class (for documentation and imports). */
  className: string;
  /** Catalogue library the class comes from, if not picozero. */
  library?: string;
  /**
   * True for a part that runs in the IDE on the computer, not on the Pico,
   * such as a Teachable Machine model. It has no pins and only works while
   * the IDE runs the program.
   */
  computer?: boolean;
  pins: PinRole[];
  /** True if the component uses a PWM channel (pins sharing a channel clash). */
  usesPwm: boolean;
  /** Base for default names: led -> led1, led2. */
  defaultName: string;
  /** Translation keys */
  nameKey: string;
  addKey: string;
  helpKey: string;
  wiringKey: string;
}

const pin = (preferred: number[]): PinRole[] => [
  { field: 'PIN', labelKey: 'component.pin', kind: 'digital', preferred },
];

export const COMPONENT_TYPES: ComponentType[] = [
  // ---------------------------------------------------------------- Detect
  {
    id: 'button',
    varType: 'pico_button',
    category: 'detect',
    setupBlock: 'pico_setup_button',
    className: 'Button',
    pins: pin([10, 14, 13, 12, 11]),
    usesPwm: false,
    defaultName: 'button',
    nameKey: 'component.button',
    addKey: 'component.add.button',
    helpKey: 'help.component.button',
    wiringKey: 'wiring.button',
  },
  {
    id: 'switch',
    varType: 'pico_switch',
    category: 'detect',
    setupBlock: 'pico_setup_switch',
    className: 'Switch',
    pins: pin([6, 8, 18, 19, 20, 21]),
    usesPwm: false,
    defaultName: 'switch',
    nameKey: 'component.switch',
    addKey: 'component.add.switch',
    helpKey: 'help.component.switch',
    wiringKey: 'wiring.switch',
  },
  {
    // A PIR sensor: the small AM312 runs from 3V3, the bigger HC-SR501 from
    // VBUS. Both give a 3.3 V output, so neither needs level shifting.
    id: 'motion',
    varType: 'pico_motion',
    category: 'detect',
    setupBlock: 'pico_setup_motion',
    className: 'MotionSensor',
    pins: pin([16, 17, 18, 19]),
    usesPwm: false,
    defaultName: 'pir',
    nameKey: 'component.motion',
    addKey: 'component.add.motion',
    helpKey: 'help.component.motion',
    wiringKey: 'wiring.motion',
  },
  {
    id: 'din',
    varType: 'pico_din',
    category: 'detect',
    setupBlock: 'pico_setup_din',
    className: 'DigitalInputDevice',
    pins: pin([18, 22, 21, 20, 19]),
    usesPwm: false,
    defaultName: 'input',
    nameKey: 'component.din',
    addKey: 'component.add.din',
    helpKey: 'help.component.din',
    wiringKey: 'wiring.din',
  },
  {
    id: 'pot',
    varType: 'pico_pot',
    category: 'detect',
    setupBlock: 'pico_setup_pot',
    className: 'Potentiometer',
    pins: [{ field: 'PIN', labelKey: 'component.pin', kind: 'adc', preferred: [26, 27, 28] }],
    usesPwm: false,
    defaultName: 'dial',
    nameKey: 'component.pot',
    addKey: 'component.add.pot',
    helpKey: 'help.component.pot',
    wiringKey: 'wiring.pot',
  },
  {
    // A light-dependent resistor (LDR) with a 10 kΩ resistor to GND, read as a
    // voltage. picozero has no light sensor class, so this is its generic
    // analogue input: 0 in the dark, 1 in bright light.
    id: 'light',
    varType: 'pico_light',
    category: 'detect',
    setupBlock: 'pico_setup_light',
    className: 'AnalogInputDevice',
    pins: [{ field: 'PIN', labelKey: 'component.pin', kind: 'adc', preferred: [27, 26, 28] }],
    usesPwm: false,
    defaultName: 'ldr',
    nameKey: 'component.light',
    addKey: 'component.add.light',
    helpKey: 'help.component.light',
    wiringKey: 'wiring.light',
  },
  {
    id: 'distance',
    varType: 'pico_distance',
    category: 'detect',
    setupBlock: 'pico_setup_distance',
    className: 'DistanceSensor',
    pins: [
      { field: 'TRIGGER', labelKey: 'component.pin.trigger', kind: 'digital', preferred: [20, 3, 5, 7] },
      { field: 'ECHO', labelKey: 'component.pin.echo', kind: 'digital', preferred: [21, 2, 4, 6] },
    ],
    usesPwm: false,
    defaultName: 'distance',
    nameKey: 'component.distance',
    addKey: 'component.add.distance',
    helpKey: 'help.component.distance',
    wiringKey: 'wiring.distance',
  },
  {
    // A Teachable Machine image model, run by the IDE with the computer's
    // camera. The program asks the IDE for its latest prediction
    // (src/teachable/protocol.ts), so nothing is wired to the Pico.
    id: 'teachable',
    varType: 'pico_teachable',
    category: 'detect',
    setupBlock: 'pico_setup_teachable',
    className: 'TeachableMachine',
    computer: true,
    pins: [],
    usesPwm: false,
    defaultName: 'model',
    nameKey: 'component.teachable',
    addKey: 'component.add.teachable',
    helpKey: 'help.component.teachable',
    wiringKey: 'wiring.teachable',
  },
  // ---------------------------------------------------------------- Do
  {
    id: 'led',
    varType: 'pico_led',
    category: 'do',
    setupBlock: 'pico_setup_led',
    className: 'LED',
    pins: pin([11, 15, 16, 17, 13, 12]),
    usesPwm: true,
    defaultName: 'led',
    nameKey: 'component.led',
    addKey: 'component.add.led',
    helpKey: 'help.component.led',
    wiringKey: 'wiring.led',
  },
  {
    id: 'rgbled',
    varType: 'pico_rgbled',
    category: 'do',
    setupBlock: 'pico_setup_rgbled',
    className: 'RGBLED',
    pins: [
      { field: 'RED', labelKey: 'component.pin.red', kind: 'digital', preferred: [3, 1, 4, 7] },
      { field: 'GREEN', labelKey: 'component.pin.green', kind: 'digital', preferred: [4, 2, 5, 8] },
      { field: 'BLUE', labelKey: 'component.pin.blue', kind: 'digital', preferred: [5, 3, 6, 9] },
    ],
    usesPwm: true,
    defaultName: 'rgb',
    nameKey: 'component.rgbled',
    addKey: 'component.add.rgbled',
    helpKey: 'help.component.rgbled',
    wiringKey: 'wiring.rgbled',
  },
  {
    id: 'buzzer',
    varType: 'pico_buzzer',
    category: 'do',
    setupBlock: 'pico_setup_buzzer',
    className: 'Buzzer',
    pins: pin([9, 20, 21, 22]),
    usesPwm: false,
    defaultName: 'buzzer',
    nameKey: 'component.buzzer',
    addKey: 'component.add.buzzer',
    helpKey: 'help.component.buzzer',
    wiringKey: 'wiring.buzzer',
  },
  {
    id: 'speaker',
    varType: 'pico_speaker',
    category: 'do',
    setupBlock: 'pico_setup_speaker',
    className: 'Speaker',
    pins: pin([9, 5, 6, 7, 8]),
    usesPwm: true,
    defaultName: 'speaker',
    nameKey: 'component.speaker',
    addKey: 'component.add.speaker',
    helpKey: 'help.component.speaker',
    wiringKey: 'wiring.speaker',
  },
  {
    id: 'servo',
    varType: 'pico_servo',
    category: 'do',
    setupBlock: 'pico_setup_servo',
    className: 'Servo',
    pins: pin([7, 0, 1, 9, 10]),
    usesPwm: true,
    defaultName: 'servo',
    nameKey: 'component.servo',
    addKey: 'component.add.servo',
    helpKey: 'help.component.servo',
    wiringKey: 'wiring.servo',
  },
  {
    id: 'dout',
    varType: 'pico_dout',
    category: 'do',
    setupBlock: 'pico_setup_dout',
    className: 'DigitalOutputDevice',
    pins: pin([11, 12, 13]),
    usesPwm: false,
    defaultName: 'output',
    nameKey: 'component.dout',
    addKey: 'component.add.dout',
    helpKey: 'help.component.dout',
    wiringKey: 'wiring.dout',
  },
  {
    id: 'pwmout',
    varType: 'pico_pwmout',
    category: 'do',
    setupBlock: 'pico_setup_pwmout',
    className: 'PWMOutputDevice',
    pins: pin([10, 11, 12]),
    usesPwm: true,
    defaultName: 'power',
    nameKey: 'component.pwmout',
    addKey: 'component.add.pwmout',
    helpKey: 'help.component.pwmout',
    wiringKey: 'wiring.pwmout',
  },
  {
    // SSD1306 OLED display on I2C, driven by the micropython-ssd1306 library.
    // The preferred lists are SDA/SCL pairs on neighbouring header pins.
    id: 'display',
    varType: 'pico_display',
    category: 'do',
    setupBlock: 'pico_setup_display',
    className: 'SSD1306_I2C',
    library: 'micropython-ssd1306',
    pins: [
      { field: 'SDA', labelKey: 'component.pin.sda', kind: 'sda', preferred: [0, 4, 8, 12, 16, 20, 2, 6, 10, 14, 18, 26] },
      { field: 'SCL', labelKey: 'component.pin.scl', kind: 'scl', preferred: [1, 5, 9, 13, 17, 21, 3, 7, 11, 15, 19, 27] },
    ],
    usesPwm: false,
    defaultName: 'display',
    nameKey: 'component.display',
    addKey: 'component.add.display',
    helpKey: 'help.component.display',
    wiringKey: 'wiring.display',
  },
];

export const BY_ID = new Map(COMPONENT_TYPES.map((c) => [c.id, c]));
export const BY_VAR_TYPE = new Map(COMPONENT_TYPES.map((c) => [c.varType, c]));
export const BY_SETUP_BLOCK = new Map(COMPONENT_TYPES.map((c) => [c.setupBlock, c]));
export const COMPONENT_VAR_TYPES = new Set(COMPONENT_TYPES.map((c) => c.varType));

export function componentType(id: string): ComponentType {
  const c = BY_ID.get(id);
  if (!c) throw new Error(`Unknown component type ${id}`);
  return c;
}

/**
 * Pin for a role when a setup block is made without the Add dialog: the
 * first preferred pin. The roles of one component never share a first pin,
 * and I2C preferences are listed as SDA/SCL pairs, so both take the first pair.
 */
export function defaultPin(role: PinRole): number {
  return role.preferred[0];
}

/**
 * Libraries that block programs import, by module name, with the version the
 * blocks were written and tested for. Projects record them as dependencies
 * (PKG 05) and Run offers to install them (PKG 06).
 */
export const BLOCK_LIBRARIES: Record<string, Dependency> = {
  picozero: { name: 'picozero', version: '0.6.1' },
  ssd1306: { name: 'micropython-ssd1306', version: '0.3' },
};

/** Display sizes offered by the setup block, by field value. */
export const DISPLAY_SIZES: Record<string, { width: number; height: number }> = {
  '128x64': { width: 128, height: 64 },
  '128x32': { width: 128, height: 32 },
};

export function displaySize(value: string | null | undefined): { width: number; height: number } {
  return DISPLAY_SIZES[value ?? ''] ?? DISPLAY_SIZES['128x64'];
}

/** Components that support on/off, toggle and "is on". */
export const SWITCHABLE = ['pico_led', 'pico_rgbled', 'pico_buzzer', 'pico_dout', 'pico_pwmout'];
/** Components that can blink. */
export const BLINKABLE = ['pico_led', 'pico_dout', 'pico_pwmout'];
/** Components that can fade (pulse). */
export const PULSABLE = ['pico_led', 'pico_pwmout'];
