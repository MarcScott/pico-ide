/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Runs generated code for each standard and custom block on a real Pico
// and checks the printed output (BLK 09, QUAL 02).
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import * as Blockly from 'blockly/core';
import { registerBlocks } from '../../src/blocks/register';
import { generateProgram } from '../../src/blocks/generator';
import msgs from '../../src/i18n/blocks/en.json';
import { BLOCK_CASES, COMPONENT_CASES, DISPLAY_CASES, caseState } from '../fixtures/block-cases';
import { NodeSerialChannel, picoPortPath } from './node-channel';
import { ConnectionManager } from '../../src/transport/connection';

const port = picoPortPath();
let output = '';
const mgr = new ConnectionManager({ write: (t) => (output += t) });

describe.skipIf(!port)('generated MicroPython runs on the Pico', () => {
  beforeAll(async () => {
    registerBlocks(msgs as Record<string, string>);
    await mgr.connect(() => NodeSerialChannel.open(port!));
  });
  afterAll(async () => {
    await mgr.disconnect();
  });

  for (const c of [...BLOCK_CASES, ...COMPONENT_CASES, ...DISPLAY_CASES]) {
    test(c.name, async () => {
      const ws = new Blockly.Workspace();
      Blockly.serialization.workspaces.load(caseState(c) as never, ws);
      const program = generateProgram(ws);
      output = '';
      mgr.requestHandler = c.answer ?? null;
      // The prelude runs after the soft reset, so the program itself is sent unchanged.
      const outcome = await mgr.runProgram(program.code, async (ctx) => {
        if (c.prelude) await ctx.repl.exec(c.prelude);
      });
      const printed = output.replace(/\r\n/g, '\n').trim();
      if (outcome.ending !== 'finished') {
        throw new Error(`${outcome.traceback}\n--- code ---\n${program.code}`);
      }
      if (c.expect instanceof RegExp) expect(printed).toMatch(c.expect);
      else expect(printed, program.code).toBe(c.expect);
      ws.dispose();
    });
  }
});

describe.skipIf(!port)('event programs keep running until Stop, then switch components off', () => {
  test('button event program', async () => {
    registerBlocks(msgs as Record<string, string>);
    const ws = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(
      {
        variables: [
          { name: 'btn', id: 'b', type: 'pico_button' },
          { name: 'led', id: 'l', type: 'pico_led' },
        ],
        blocks: {
          languageVersion: 0,
          blocks: [
            { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b' }, PIN: '10' }, x: 0, y: 0 },
            { type: 'pico_setup_led', fields: { COMPONENT: { id: 'l' }, PIN: '11' }, x: 0, y: 60 },
            { type: 'pico_event_button', fields: { COMPONENT: { id: 'b' }, EVENT: 'pressed' }, x: 0, y: 120, inputs: { DO: { block: { type: 'pico_output_toggle', fields: { COMPONENT: { id: 'l' } } } } } },
            { type: 'pico_start', x: 0, y: 240, inputs: { DO: { block: { type: 'pico_output_onoff', fields: { COMPONENT: { id: 'l' }, STATE: 'on' }, next: { block: { type: 'text_print', inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'waiting for the button' } } } } } } } } } },
          ],
        },
      } as never,
      ws,
    );
    const program = generateProgram(ws);
    expect(program.keepsRunning).toBe(true);
    const mgr2 = new ConnectionManager({ write: (t) => (output += t) });
    output = '';
    await mgr2.connect(() => NodeSerialChannel.open(port!));
    try {
      const running = mgr2.runProgram(program.code, async () => undefined);
      await new Promise((r) => setTimeout(r, 2500));
      expect(mgr2.state.value).toBe('running');
      expect(output).toContain('waiting for the button');
      const stop = await mgr2.stop();
      expect(stop.acknowledged).toBe(true);
      expect((await running).ending).toBe('stopped');
      // The finally block switched the LED (GP11) off.
      output = '';
      await mgr2.runReplCommand("__import__('machine').Pin(11).value()");
      expect(output.trim()).toBe('0');
    } finally {
      await mgr2.disconnect();
    }
  });

  test('an event with one action links to it directly, and pressing the button runs it', async () => {
    registerBlocks(msgs as Record<string, string>);
    const ws = new Blockly.Workspace();
    Blockly.serialization.workspaces.load(
      {
        variables: [
          { name: 'btn', id: 'b', type: 'pico_button' },
          { name: 'led', id: 'l', type: 'pico_led' },
        ],
        blocks: {
          languageVersion: 0,
          blocks: [
            { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b' }, PIN: '10' }, x: 0, y: 0 },
            { type: 'pico_setup_led', fields: { COMPONENT: { id: 'l' }, PIN: '11' }, x: 0, y: 60 },
            { type: 'pico_event_button', fields: { COMPONENT: { id: 'b' }, EVENT: 'pressed' }, x: 0, y: 120, inputs: { DO: { block: { type: 'pico_output_toggle', fields: { COMPONENT: { id: 'l' } } } } } },
            { type: 'pico_start', x: 0, y: 240, inputs: { DO: { block: { type: 'text_print', inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'ready' } } } } } } } },
          ],
        },
      } as never,
      ws,
    );
    const program = generateProgram(ws);
    expect(program.code).toContain('btn.when_pressed = led.toggle\n');
    // No button is wired up. Pulling GP10 down makes it read 0, as pressing a button
    // wired to GND does; this replaces the loop that keeps the program running.
    const keepRunning = 'while True:\n        sleep(1)';
    expect(program.code).toContain(keepRunning);
    const presses = [
      "Pin = __import__('machine').Pin",
      "    for step in ('press', 'release', 'press', 'release'):",
      "        btn._pin.init(Pin.IN, Pin.PULL_DOWN if step == 'press' else Pin.PULL_UP)",
      '        sleep(0.3)',
      "        print('after', step, led.is_active)",
    ].join('\n');
    const mgr3 = new ConnectionManager({ write: (t) => (output += t) });
    output = '';
    await mgr3.connect(() => NodeSerialChannel.open(port!));
    try {
      const result = await mgr3.runProgram(program.code.replace(keepRunning, presses), async () => undefined);
      expect(result.ending).toBe('finished');
      expect(output).toContain('ready');
      expect(output.match(/after \w+ (True|False)/g)).toEqual(['after press True', 'after release True', 'after press False', 'after release False']);
    } finally {
      await mgr3.disconnect();
    }
  });
});
