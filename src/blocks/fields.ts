/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// FieldPin: a dropdown of GP pins valid for the selected board profile.
// It accepts any GP number when loading so saved projects are never
// silently changed; invalid pins are reported by validation instead (BLK 05).

import * as Blockly from 'blockly/core';
import { getProfile, type BoardProfile, type BoardProfileId } from '../board/profiles';
import { pinSuits, type PinKind } from './components';

let activeProfile: BoardProfileId = 'pico';
export function setActiveProfile(id: BoardProfileId): void {
  activeProfile = id;
}
export function getActiveProfile(): BoardProfile {
  return getProfile(activeProfile);
}

/**
 * Label for a pin, distinguishing GP number and physical header pin. I2C
 * pins also show their bus, so SDA and SCL can be matched.
 */
let pinLabel = (gp: number, physical: number | undefined, bus?: number): string =>
  (physical ? `GP${gp} · pin ${physical}` : `GP${gp}`) + (bus === undefined ? '' : ` · I2C${bus}`);
let pinAria = (gp: number, physical: number | undefined, bus?: number): string =>
  (physical ? `GP${gp}, header pin ${physical}` : `GP${gp}`) + (bus === undefined ? '' : `, I2C${bus}`);
let unavailableLabel = (gp: number): string => `GP${gp} (not on this board)`;

export function setPinLabelFormatters(
  label: typeof pinLabel,
  aria: typeof pinAria,
  unavailable: typeof unavailableLabel,
): void {
  pinLabel = label;
  pinAria = aria;
  unavailableLabel = unavailable;
}

export interface FieldPinConfig extends Blockly.FieldDropdownConfig {
  pinKind?: PinKind;
  value?: string;
}

export class FieldPin extends Blockly.FieldDropdown {
  pinKind: PinKind = 'digital';

  constructor(pinKind: PinKind = 'digital', value?: string, config?: Blockly.FieldDropdownConfig) {
    // Defer setup: the option generator needs pinKind, which is assigned below.
    super(Blockly.Field.SKIP_SETUP);
    this.pinKind = pinKind;
    this.setOptions(function (this: Blockly.FieldDropdown) {
      return (this as FieldPin).pinOptions();
    });
    if (config) this.configure_(config);
    if (value !== undefined) this.setValue(value);
  }

  static override fromJson(options: FieldPinConfig): FieldPin {
    return new FieldPin(options.pinKind ?? 'digital', options.value, options);
  }

  pinOptions(): Blockly.MenuOption[] {
    const profile = getActiveProfile();
    const i2c = this.pinKind === 'sda' || this.pinKind === 'scl';
    const options: Blockly.MenuOption[] = profile.pins
      .filter((p) => pinSuits(this.pinKind, p))
      .map((p) => {
        const bus = i2c ? p.i2c.bus : undefined;
        return [pinLabel(p.gp, p.physical, bus), String(p.gp), pinAria(p.gp, p.physical, bus)];
      });
    const current = this.getValue();
    if (current && !options.some((o) => o !== 'separator' && o[1] === current)) {
      // A pin on the header that cannot do this job keeps its usual label;
      // validation explains the problem.
      const pin = profile.pins.find((p) => String(p.gp) === current);
      options.push(pin ? [pinLabel(pin.gp, pin.physical), current] : [unavailableLabel(Number(current)), current]);
    }
    return options;
  }

  /** Accept any GP number so loading never drops data. */
  protected override doClassValidation_(newValue?: string): string | null;
  protected override doClassValidation_(newValue: string): string | null | undefined {
    if (newValue === undefined || newValue === null) return null;
    const text = String(newValue);
    return /^\d{1,2}$/.test(text) ? text : null;
  }

  /** The pin as a GP number. */
  get gp(): number {
    return Number(this.getValue());
  }
}

let registered = false;
export function registerFields(): void {
  if (registered) return;
  registered = true;
  Blockly.fieldRegistry.register('field_pin', FieldPin);
}
