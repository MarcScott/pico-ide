/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import * as Blockly from 'blockly/core';
import { registerBlocks } from '../../src/blocks/register';
import { generateProgram } from '../../src/blocks/generator';
import msgs from '../../src/i18n/blocks/en.json';

registerBlocks(msgs as Record<string, string>);
const ws = new Blockly.Workspace();
const state = {
  variables: [
    { name: 'led1', id: 'v_led', type: 'pico_led' },
    { name: 'button1', id: 'v_btn', type: 'pico_button' },
    { name: 'count', id: 'v_count', type: '' },
  ],
  blocks: { blocks: [
    { type: 'pico_setup_led', id: 'setup_led', x: 0, y: 0, fields: { COMPONENT: { id: 'v_led' }, PIN: '15' } },
    { type: 'pico_setup_button', id: 'setup_btn', x: 0, y: 50, fields: { COMPONENT: { id: 'v_btn' }, PIN: '14' } },
    { type: 'pico_event_button', id: 'ev', x: 0, y: 100, fields: { COMPONENT: { id: 'v_btn' }, EVENT: 'pressed' },
      inputs: { DO: { block: { type: 'pico_output_toggle', id: 'tog', fields: { COMPONENT: { id: 'v_led' } },
        next: { block: { type: 'math_change', id: 'chg', fields: { VAR: { id: 'v_count' } }, inputs: { DELTA: { shadow: { type: 'math_number', fields: { NUM: 1 } } } } } } } } } },
    { type: 'pico_start', id: 'start', x: 0, y: 200, inputs: { DO: { block: {
      type: 'variables_set', id: 'set', fields: { VAR: { id: 'v_count' } }, inputs: { VALUE: { block: { type: 'math_number', fields: { NUM: 0 } } } },
      next: { block: { type: 'pico_onboard_led_blink', id: 'blink', inputs: {
        TIMES: { shadow: { type: 'math_number', fields: { NUM: 3 } } },
        ON: { shadow: { type: 'math_number', fields: { NUM: 0.2 } } },
        OFF: { shadow: { type: 'math_number', fields: { NUM: 0.2 } } } },
        next: { block: { type: 'text_print', id: 'pr', inputs: { TEXT: { block: { type: 'text_changeCase', fields: { CASE: 'TITLECASE' }, inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'hello pico' } } } } } } } } } } } } } } },
  ] },
};
Blockly.serialization.workspaces.load(state, ws);
const p = generateProgram(ws);
console.log(p.code);
p.code.split('\n').forEach((l, i) => console.log(String(i + 1).padStart(3), (p.lineBlocks[i] ?? '-').padEnd(10), l));
console.log(JSON.stringify({ usesPicozero: p.usesPicozero, components: p.components, hasEvents: p.hasEvents, keepsRunning: p.keepsRunning }));
