/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Checks a block program before Run (BLK 05, BLK 07, BLK 03, DEV 02, AT 11).
// Errors stop the program from running; warnings are shown but allow Run.
// Each problem carries a translation key so messages can be localised.

import * as Blockly from 'blockly/core';
import { BY_SETUP_BLOCK, BY_VAR_TYPE, COMPONENT_VAR_TYPES, displaySize } from './components';
import { COMPUTER_KEY_TYPES, EVENT_TYPES, REQUIRED_INPUTS, TOP_LEVEL_TYPES } from './definitions';
import { findPin, type BoardProfile } from '../board/profiles';

export interface Problem {
  severity: 'error' | 'warning';
  blockId?: string;
  key: string;
  params?: Record<string, string | number>;
}

const PWM_BLOCKS = new Set(['pico_setup_led', 'pico_setup_rgbled', 'pico_setup_speaker', 'pico_setup_servo', 'pico_setup_pwmout']);

function usesPwm(block: Blockly.Block): boolean {
  if (PWM_BLOCKS.has(block.type)) return true;
  return block.type === 'pico_setup_buzzer' && block.getFieldValue('KIND') === 'passive';
}

function componentName(ws: Blockly.Workspace, id: string | null): string {
  return (id && ws.getVariableMap().getVariableById(id)?.getName()) || '?';
}

export function validateWorkspace(ws: Blockly.Workspace, profile: BoardProfile): Problem[] {
  const problems: Problem[] = [];
  const all = ws.getAllBlocks(false).filter((b) => !b.isShadow());
  const top = ws.getTopBlocks(false);

  // Unattached stacks are disabled by Blockly and will not run (BLK 07).
  const orphanStacks = top.filter((b) => !b.isEnabled() && !TOP_LEVEL_TYPES.has(b.type) && !BY_SETUP_BLOCK.has(b.type));
  for (const b of orphanStacks) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.unattached' });

  // Component setup blocks: one per component, valid and unshared pins.
  const setupFor = new Map<string, Blockly.Block[]>();
  const pinUsers = new Map<number, { block: Blockly.Block; name: string }[]>();
  const pwmUsers = new Map<string, { block: Blockly.Block; name: string; gp: number }[]>();
  const i2cUsers = new Map<number, I2cUser[]>();
  for (const b of top) {
    const type = BY_SETUP_BLOCK.get(b.type);
    if (!type || !b.isEnabled()) continue;
    const id = b.getFieldValue('COMPONENT');
    const name = componentName(ws, id);
    if (id) setupFor.set(id, [...(setupFor.get(id) ?? []), b]);
    for (const role of type.pins) {
      const gp = Number(b.getFieldValue(role.field));
      const pin = findPin(profile, gp);
      if (!pin) {
        problems.push({ severity: 'error', blockId: b.id, key: 'problem.pinUnavailable', params: { pin: `GP${gp}` } });
        continue;
      }
      if (role.kind === 'adc' && pin.adc === undefined) {
        problems.push({ severity: 'error', blockId: b.id, key: 'problem.pinNotAnalogue', params: { pin: `GP${gp}` } });
      }
      if ((role.kind === 'sda' || role.kind === 'scl') && pin.i2c.role !== role.kind) {
        problems.push({ severity: 'error', blockId: b.id, key: role.kind === 'sda' ? 'problem.pinNotSda' : 'problem.pinNotScl', params: { pin: `GP${gp}` } });
      }
      pinUsers.set(gp, [...(pinUsers.get(gp) ?? []), { block: b, name }]);
      if (usesPwm(b)) pwmUsers.set(pin.pwm, [...(pwmUsers.get(pin.pwm) ?? []), { block: b, name, gp }]);
    }
    if (b.type === 'pico_setup_distance') {
      const max = Number(b.getFieldValue('MAX'));
      if (!(max >= 2 && max <= 400)) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.distanceRange' });
    }
    if (b.type === 'pico_setup_display') checkI2cPins(b, name, profile, problems, i2cUsers);
  }
  for (const [gp, users] of pinUsers) {
    // A component may not use one pin for two roles, and two components may not share a pin.
    if (users.length > 1) {
      for (const u of users) {
        const others = users.filter((o) => o !== u).map((o) => o.name);
        const sameComponent = others.every((n) => n === u.name);
        problems.push({
          severity: 'error',
          blockId: u.block.id,
          key: sameComponent ? 'problem.pinTwice' : 'problem.pinShared',
          params: { pin: `GP${gp}`, other: [...new Set(others)].join(', ') },
        });
      }
    }
  }
  for (const [channel, users] of pwmUsers) {
    const pins = new Set(users.map((u) => u.gp));
    if (pins.size > 1) {
      for (const u of users) {
        const other = users.find((o) => o.gp !== u.gp)!;
        problems.push({
          severity: 'error',
          blockId: u.block.id,
          key: 'problem.pwmShared',
          params: { pin: `GP${u.gp}`, otherPin: `GP${other.gp}`, other: other.name, channel },
        });
      }
    }
  }
  // An I2C bus drives one pair of pins at a time, so two displays on one bus
  // with different pins would both get the same signals.
  for (const [bus, users] of i2cUsers) {
    for (const u of users) {
      const other = users.find((o) => o.sda !== u.sda || o.scl !== u.scl);
      if (other) problems.push({ severity: 'error', blockId: u.block.id, key: 'problem.i2cShared', params: { bus: `I2C${bus}`, other: other.name } });
    }
  }
  for (const [id, blocks] of setupFor) {
    if (blocks.length > 1) {
      for (const b of blocks.slice(1)) {
        problems.push({ severity: 'error', blockId: b.id, key: 'problem.setupTwice', params: { name: componentName(ws, id) } });
      }
    }
  }

  // Blocks that use components must have a setup block.
  const reported = new Set<string>();
  const handlers = new Map<string, Blockly.Block[]>();
  for (const b of all) {
    if (!b.isEnabled() || BY_SETUP_BLOCK.has(b.type)) continue;
    for (const field of ['COMPONENT']) {
      const f = b.getField(field) as Blockly.FieldVariable | null;
      if (!f || !(f instanceof Blockly.FieldVariable)) continue;
      const id = f.getValue();
      const variable = id ? ws.getVariableMap().getVariableById(id) : null;
      if (!variable || !COMPONENT_VAR_TYPES.has(variable.getType())) continue;
      if (!setupFor.has(variable.getId())) {
        const type = BY_VAR_TYPE.get(variable.getType());
        problems.push({
          severity: 'error',
          blockId: b.id,
          key: 'problem.noSetup',
          params: { name: variable.getName(), typeKey: type?.nameKey ?? '' },
        });
        reported.add(variable.getId());
      }
      if (b.type === 'pico_buzzer_volume') {
        const setup = setupFor.get(variable.getId())?.[0];
        if (setup && setup.getFieldValue('KIND') !== 'passive') {
          problems.push({ severity: 'error', blockId: b.id, key: 'problem.activeBuzzerVolume', params: { name: variable.getName() } });
        }
      }
    }
    // Several "when key pressed" blocks for one key all run, as in Scratch.
    if (EVENT_TYPES.has(b.type) && b.type !== 'pico_event_key') {
      const key = `${b.type}:${b.getFieldValue('COMPONENT')}:${b.getFieldValue('EVENT')}`;
      handlers.set(key, [...(handlers.get(key) ?? []), b]);
    }
    // Empty inputs that would silently become 0 or False (BLK 03).
    for (const input of REQUIRED_INPUTS[b.type] ?? []) {
      const conn = b.getInput(input)?.connection;
      if (conn && !conn.targetBlock()) {
        problems.push({ severity: 'warning', blockId: b.id, key: 'problem.emptyInput' });
        break;
      }
    }
    checkLiterals(b, problems);
    if (b.type.startsWith('pico_display_')) {
      const setup = setupFor.get(b.getFieldValue('COMPONENT'))?.[0];
      checkDisplay(b, setup ? displaySize(setup.getFieldValue('SIZE')) : null, problems);
    }
  }
  for (const blocks of handlers.values()) {
    if (blocks.length > 1) {
      for (const b of blocks) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.duplicateEvent' });
    }
  }
  // Key presses and typed answers both come from the console's connection, and
  // the program reads key presses all the time, so a typed answer is lost.
  const running = all.filter((b) => b.isEnabled());
  if (running.some((b) => COMPUTER_KEY_TYPES.has(b.type))) {
    for (const b of running) {
      if (b.type === 'text_prompt_ext' || b.type === 'text_prompt') problems.push({ severity: 'warning', blockId: b.id, key: 'problem.askWithKeys' });
    }
  }
  return problems;
}

function literal(block: Blockly.Block, input: string): number | null {
  const target = block.getInputTargetBlock(input);
  if (!target || target.type !== 'math_number') return null;
  const n = Number(target.getFieldValue('NUM'));
  return Number.isFinite(n) ? n : null;
}

function checkLiterals(b: Blockly.Block, problems: Problem[]): void {
  const percent = ['pico_led_brightness', 'pico_rgb_colour', 'pico_buzzer_volume', 'pico_servo_position', 'pico_pwm_value'];
  if (percent.includes(b.type)) {
    const n = literal(b, 'LEVEL');
    if (n !== null && (n < 0 || n > 100)) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.percentRange' });
  }
  if (b.type === 'pico_speaker_note' || b.type === 'pico_speaker_freq') {
    const v = literal(b, 'VOLUME');
    if (v !== null && (v < 0 || v > 100)) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.percentRange' });
  }
  if (b.type === 'colour_blend') {
    const n = literal(b, 'RATIO');
    if (n !== null && (n < 0 || n > 100)) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.percentRange' });
  }
  if (b.type === 'colour_rgb') {
    const outside = ['RED', 'GREEN', 'BLUE'].some((input) => {
      const n = literal(b, input);
      return n !== null && (n < 0 || n > 255);
    });
    if (outside) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.colourRange' });
  }
  if (b.type === 'pico_speaker_freq') {
    const f = literal(b, 'FREQ');
    if (f !== null && f < 131) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.freqLow' });
  }
  for (const input of ['TIMES']) {
    const n = literal(b, input);
    if (n !== null && n < 1 && b.getInput(input)) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.timesLow' });
  }
  for (const input of ['SECONDS', 'ON', 'OFF', 'IN', 'OUT']) {
    const n = literal(b, input);
    if (n !== null && n < 0) problems.push({ severity: 'warning', blockId: b.id, key: 'problem.negativeTime' });
  }
}

interface I2cUser {
  block: Blockly.Block;
  name: string;
  sda: number;
  scl: number;
}

/** SDA and SCL must be on the same I2C bus (each pin's role is checked by the caller). */
function checkI2cPins(b: Blockly.Block, name: string, profile: BoardProfile, problems: Problem[], users: Map<number, I2cUser[]>): void {
  const sda = findPin(profile, Number(b.getFieldValue('SDA')));
  const scl = findPin(profile, Number(b.getFieldValue('SCL')));
  if (!sda || !scl || sda.i2c.role !== 'sda' || scl.i2c.role !== 'scl') return;
  if (sda.i2c.bus !== scl.i2c.bus) {
    problems.push({
      severity: 'error',
      blockId: b.id,
      key: 'problem.i2cMismatch',
      params: { sda: `GP${sda.gp}`, scl: `GP${scl.gp}`, sdaBus: `I2C${sda.i2c.bus}`, sclBus: `I2C${scl.i2c.bus}` },
    });
    return;
  }
  users.set(sda.i2c.bus, [...(users.get(sda.i2c.bus) ?? []), { block: b, name, sda: sda.gp, scl: scl.gp }]);
}

/** Points each display block draws at, as pairs of x and y inputs. */
const DISPLAY_POINTS: Record<string, [string, string][]> = {
  pico_display_pixel: [['X', 'Y']],
  pico_display_line: [
    ['X1', 'Y1'],
    ['X2', 'Y2'],
  ],
  pico_display_rect: [['X', 'Y']],
  pico_display_circle: [['X', 'Y']],
};

/** Numbers typed into display blocks that would show nothing, or not what was meant. */
function checkDisplay(b: Blockly.Block, size: { width: number; height: number } | null, problems: Problem[]): void {
  const warn = (key: string, params?: Record<string, string | number>) => problems.push({ severity: 'warning', blockId: b.id, key, params });
  if (b.type === 'pico_display_text') {
    const value = b.getInputTargetBlock('TEXT');
    const texts = (value?.getDescendants(false) ?? []).filter((d) => d.type === 'text').map((d) => String(d.getFieldValue('TEXT') ?? ''));
    // The display's font only has the printable ASCII characters.
    if (texts.some((s) => /[^\x20-\x7e]/.test(s))) warn('problem.displayNotAscii');
    if (value?.type === 'text' && texts[0].length > 16) warn('problem.displayTextLong');
    const line = literal(b, 'LINE');
    if (size && line !== null && !(Number.isInteger(line) && line >= 1 && line <= size.height / 8)) warn('problem.displayLine', { lines: size.height / 8 });
  }
  if (!size) return;
  for (const [xInput, yInput] of DISPLAY_POINTS[b.type] ?? []) {
    const x = literal(b, xInput);
    const y = literal(b, yInput);
    const off = (n: number | null, limit: number) => n !== null && (Math.trunc(n) < 0 || Math.trunc(n) >= limit);
    if (off(x, size.width) || off(y, size.height)) {
      warn('problem.displayOffScreen', { maxX: size.width - 1, maxY: size.height - 1 });
      break;
    }
  }
  if (b.type === 'pico_display_rect') {
    const w = literal(b, 'WIDTH');
    const h = literal(b, 'HEIGHT');
    if ((w !== null && w < 1) || (h !== null && h < 1)) warn('problem.displayRectSize');
  }
  if (b.type === 'pico_display_circle') {
    const r = literal(b, 'RADIUS');
    if (r !== null && r < 0) warn('problem.displayRadius');
  }
}

/** Show problems on the blocks as warning icons. */
export function showProblemsOnBlocks(
  ws: Blockly.WorkspaceSvg,
  problems: Problem[],
  translate: (key: string, params?: Record<string, string | number>) => string,
): void {
  const byBlock = new Map<string, string[]>();
  for (const p of problems) {
    if (!p.blockId) continue;
    const params = { ...(p.params ?? {}) };
    if (typeof params.typeKey === 'string' && params.typeKey) params.type = translate(params.typeKey);
    byBlock.set(p.blockId, [...(byBlock.get(p.blockId) ?? []), translate(p.key, params)]);
  }
  for (const block of ws.getAllBlocks(false)) {
    const messages = byBlock.get(block.id);
    block.setWarningText(messages ? [...new Set(messages)].join('\n') : null, 'pico');
  }
}
