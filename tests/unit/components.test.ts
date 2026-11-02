/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly/core';
import { registerBlocks } from '../../src/blocks/register';
import { COMPONENT_TYPES, componentType, defaultPin } from '../../src/blocks/components';
import { flyoutContents } from '../../src/blocks/workspace';
import { getProfile } from '../../src/board/profiles';
import { initialPins } from '../../src/ui/dialogs/components';
import msgs from '../../src/i18n/blocks/en.json';

beforeAll(() => registerBlocks(msgs as Record<string, string>));

/**
 * The pins on the Skill Bricks cards for the Pico
 * (https://raspberrypifoundation.github.io/skills-bricks/). Children copy a
 * card's picture exactly, so the IDE suggests the same pins.
 */
const CARD_PINS: Record<string, Record<string, number>> = {
  button: { PIN: 10 },
  switch: { PIN: 6 }, // toggle switch; the tilt switch card uses GP8
  din: { PIN: 18 }, // line sensor
  motion: { PIN: 16 }, // AM312 and HC-SR501 PIR
  pot: { PIN: 26 },
  light: { PIN: 27 },
  distance: { TRIGGER: 20, ECHO: 21 },
  led: { PIN: 11 },
  rgbled: { RED: 3, GREEN: 4, BLUE: 5 },
  buzzer: { PIN: 9 },
  speaker: { PIN: 9 },
  servo: { PIN: 7 },
};

describe('suggested pins (BLK 04)', () => {
  const profile = getProfile('pico');

  test("parts with a Skill Bricks card are offered the card's pins first", () => {
    for (const [id, pins] of Object.entries(CARD_PINS)) {
      const type = componentType(id);
      expect(Object.fromEntries(type.pins.map((role) => [role.field, defaultPin(role)])), id).toEqual(pins);
    }
  });

  test('the Add dialog suggests the card pins in a new project', () => {
    for (const [id, pins] of Object.entries(CARD_PINS)) {
      expect(initialPins(componentType(id), profile, new Map()), id).toEqual(pins);
    }
  });

  test('the Add dialog moves on to a free pin when the card pin is taken', () => {
    // A second switch goes on the tilt switch card's pin.
    expect(initialPins(componentType('switch'), profile, new Map([[6, 'switch1']]))).toEqual({ PIN: 8 });
    // The buzzer and speaker cards share GP9; a project can only use it once.
    expect(initialPins(componentType('speaker'), profile, new Map([[9, 'buzzer1']]))).toEqual({ PIN: 5 });
    expect(initialPins(componentType('rgbled'), profile, new Map([[3, 'led1']]))).toEqual({ RED: 1, GREEN: 4, BLUE: 5 });
  });

  test('no two roles of one component are given the same pin', () => {
    for (const type of COMPONENT_TYPES) {
      const pins = type.pins.map((role) => defaultPin(role));
      expect(new Set(pins).size, type.id).toBe(pins.length);
    }
  });

  test('a setup block offered for a component without one uses the card pins', () => {
    const ws = new Blockly.Workspace();
    ws.getVariableMap().createVariable('mood', 'pico_rgbled');
    ws.getVariableMap().createVariable('eyes', 'pico_distance');
    const setups = [...flyoutContents(ws, 'do'), ...flyoutContents(ws, 'detect')].filter((i) => /^pico_setup_/.test(String(i.type)));
    expect(setups.map((i) => i.fields)).toEqual([
      expect.objectContaining({ RED: '3', GREEN: '4', BLUE: '5' }),
      expect.objectContaining({ TRIGGER: '20', ECHO: '21' }),
    ]);
  });
});
