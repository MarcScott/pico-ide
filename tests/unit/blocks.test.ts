/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly/core';
import { registerBlocks } from '../../src/blocks/register';
import { generateProgram } from '../../src/blocks/generator';
import { validateWorkspace } from '../../src/blocks/validate';
import { getProfile } from '../../src/board/profiles';
import { STARTERS } from '../../src/project/starters';
import { unknownBlockTypes } from '../../src/blocks/compat';
import msgs from '../../src/i18n/blocks/en.json';

beforeAll(() => registerBlocks(msgs as Record<string, string>));

const num = (n: number) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
type J = Record<string, unknown>;

function load(state: J): Blockly.Workspace {
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(state as never, ws);
  return ws;
}

function program(variables: J[], blocks: J[], start: J[] = []): J {
  let next: J | undefined;
  for (let i = start.length - 1; i >= 0; i--) next = { block: { ...start[i], ...(next ? { next } : {}) } };
  return { variables, blocks: { languageVersion: 0, blocks: [{ type: 'pico_start', x: 0, y: 0, inputs: next ? { DO: next } : {} }, ...blocks] } };
}

const led = (id = 'led', pin = '15', extra: J = {}) => ({ type: 'pico_setup_led', fields: { COMPONENT: { id }, PIN: pin }, x: 0, y: 200, ...extra });
const vars = (...list: [string, string, string][]) => list.map(([name, id, type]) => ({ name, id, type }));

describe('MicroPython generator (BLK 06, BLK 08, BLK 09, RUN 05)', () => {
  test('starter projects generate the expected programs', () => {
    const blink = generateProgram(load(STARTERS[0].blocks as J));
    expect(blink.code).toContain('from picozero import pico_led');
    expect(blink.code).toContain('    while True:\n        pico_led.on()\n        sleep(0.5)');
    expect(blink.code).toContain('finally:\n    # Switch components off when the program ends or is stopped.\n    pico_led.off()');
    expect(blink.keepsRunning).toBe(false); // ends in "repeat forever"

    const buttonLed = generateProgram(load(STARTERS[1].blocks as J));
    expect(buttonLed.code).toContain('led = LED(15)\nbutton = Button(14)');
    expect(buttonLed.code).toContain('if button.is_pressed:\n            led.on()\n        else:\n            led.off()');
    expect(buttonLed.components).toEqual([
      { name: 'led', type: 'led', pins: { pin: 15 } },
      { name: 'button', type: 'button', pins: { pin: 14 } },
    ]);
  });

  test('components are set up once, before use, and closed in reverse order', () => {
    const ws = load(program(vars(['led1', 'l1', 'pico_led'], ['btn', 'b1', 'pico_button']), [led('l1'), { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b1' }, PIN: '14' }, x: 0, y: 300 }], [{ type: 'pico_output_onoff', fields: { COMPONENT: { id: 'l1' }, STATE: 'on' } }]));
    const code = generateProgram(ws).code;
    expect(code.indexOf('led1 = LED(15)')).toBeLessThan(code.indexOf('led1.on()'));
    expect(code.match(/LED\(15\)/g)).toHaveLength(1);
    expect(code).toMatch(/btn\.close\(\)\n\s+led1\.close\(\)/);
  });

  test('event programs keep running and handlers declare globals', () => {
    const ws = load(
      program(vars(['btn', 'b1', 'pico_button'], ['count', 'c', '']), [
        { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b1' }, PIN: '14' }, x: 0, y: 300 },
        {
          type: 'pico_event_button',
          fields: { COMPONENT: { id: 'b1' }, EVENT: 'released' },
          x: 0,
          y: 400,
          inputs: { DO: { block: { type: 'math_change', fields: { VAR: { id: 'c' } }, inputs: { DELTA: num(1) } } } },
        },
      ]),
    );
    const p = generateProgram(ws);
    expect(p.hasEvents).toBe(true);
    expect(p.keepsRunning).toBe(true);
    expect(p.code).toContain('def btn_released():\n    global count\n');
    expect(p.code).toContain('btn.when_released = btn_released');
    expect(p.code).toContain('while True:\n        sleep(1)');
    // MicroPython has no numbers module.
    expect(p.code).not.toContain('from numbers import');
    expect(p.code).toContain('Number = (int, float)');
  });

  test('an event with one simple action links to it directly, as in picozero examples', () => {
    const hat = (event: string, action: J, y: number) => ({ type: 'pico_event_button', fields: { COMPONENT: { id: 'b1' }, EVENT: event }, x: 0, y, inputs: { DO: { block: action } } });
    const ws = load(
      program(vars(['led1', 'l1', 'pico_led'], ['btn', 'b1', 'pico_button']), [
        led('l1'),
        { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b1' }, PIN: '14' }, x: 0, y: 300 },
        hat('pressed', { type: 'pico_output_onoff', id: 'on', fields: { COMPONENT: { id: 'l1' }, STATE: 'on' } }, 400),
        hat('released', { type: 'pico_output_onoff', fields: { COMPONENT: { id: 'l1' }, STATE: 'off' }, icons: { comment: { text: 'lights out', pinned: false, height: 80, width: 160 } } }, 500),
      ]),
    );
    const p = generateProgram(ws);
    expect(p.code).toContain('btn.when_pressed = led1.on\n');
    expect(p.code).toContain('# lights out\nbtn.when_released = led1.off\n');
    expect(p.code).not.toContain('def btn_');
    expect(p.keepsRunning).toBe(true);
    // The line belongs to the action, so selecting the action or its event highlights it.
    expect(p.lineBlocks[p.code.split('\n').indexOf('btn.when_pressed = led1.on')]).toBe('on');
  });

  test('the onboard LED and your own functions link directly too', () => {
    const ws = load(
      program(vars(['btn', 'b1', 'pico_button']), [
        { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b1' }, PIN: '14' }, x: 0, y: 300 },
        { type: 'procedures_defnoreturn', fields: { NAME: 'celebrate' }, x: 0, y: 400, inputs: { STACK: { block: { type: 'text_print', inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'yay' } } } } } } } },
        { type: 'pico_event_button', fields: { COMPONENT: { id: 'b1' }, EVENT: 'pressed' }, x: 0, y: 500, inputs: { DO: { block: { type: 'procedures_callnoreturn', extraState: { name: 'celebrate' } } } } },
        { type: 'pico_event_button', fields: { COMPONENT: { id: 'b1' }, EVENT: 'released' }, x: 0, y: 600, inputs: { DO: { block: { type: 'pico_onboard_led_toggle' } } } },
      ]),
    );
    const code = generateProgram(ws).code;
    expect(code).toContain('btn.when_pressed = celebrate\n');
    expect(code).toContain('btn.when_released = pico_led.toggle\n');
    expect(code).toMatch(/from picozero import .*pico_led/);
    expect(code.indexOf('def celebrate')).toBeLessThan(code.indexOf('btn.when_pressed = celebrate'));
  });

  test('events with several blocks, or a block with inputs, keep a function', () => {
    const ws = load(
      program(vars(['led1', 'l1', 'pico_led'], ['btn', 'b1', 'pico_button']), [
        led('l1'),
        { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b1' }, PIN: '14' }, x: 0, y: 300 },
        {
          type: 'pico_event_button',
          fields: { COMPONENT: { id: 'b1' }, EVENT: 'pressed' },
          x: 0,
          y: 400,
          inputs: { DO: { block: { type: 'pico_output_toggle', fields: { COMPONENT: { id: 'l1' } }, next: { block: { type: 'text_print', inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'pressed' } } } } } } } } },
        },
        {
          type: 'pico_event_button',
          fields: { COMPONENT: { id: 'b1' }, EVENT: 'released' },
          x: 0,
          y: 500,
          inputs: { DO: { block: { type: 'pico_output_blink', fields: { COMPONENT: { id: 'l1' } }, inputs: { TIMES: num(2), ON: num(0.5), OFF: num(0.5) } } } },
        },
      ]),
    );
    const code = generateProgram(ws).code;
    expect(code).toContain("def btn_pressed():\n    led1.toggle()\n    print('pressed')\n");
    expect(code).toContain('btn.when_pressed = btn_pressed\n');
    expect(code).toContain('def btn_released():\n    led1.blink(');
    expect(code).toContain('btn.when_released = btn_released\n');
  });

  test('percentages, times and counts convert to picozero values (DEV 01)', () => {
    const ws = load(
      program(vars(['led1', 'l1', 'pico_led'], ['spk', 's1', 'pico_speaker'], ['n', 'n', '']), [led('l1'), { type: 'pico_setup_speaker', fields: { COMPONENT: { id: 's1' }, PIN: '5' }, x: 0, y: 300 }], [
        { type: 'pico_led_brightness', fields: { COMPONENT: { id: 'l1' } }, inputs: { LEVEL: num(25) } },
        { type: 'pico_led_brightness', fields: { COMPONENT: { id: 'l1' } }, inputs: { LEVEL: { block: { type: 'variables_get', fields: { VAR: { id: 'n' } } } } } },
        { type: 'pico_output_blink', fields: { COMPONENT: { id: 'l1' } }, inputs: { TIMES: num(0), ON: num(-1), OFF: num(0.25) } },
        { type: 'pico_speaker_freq', fields: { COMPONENT: { id: 's1' } }, inputs: { FREQ: num(60), SECONDS: num(0.5), VOLUME: num(150) } },
      ]),
    );
    const code = generateProgram(ws).code;
    expect(code).toContain('led1.brightness = 0.25');
    expect(code).toContain('led1.brightness = max(0, min(100, n)) / 100');
    expect(code).toContain('led1.blink(on_time=0, off_time=0.25, n=1, wait=True)');
    expect(code).toContain('spk.play(131, 0.5, volume=1)');
  });

  test('standard blocks use MicroPython-compatible code (BLK 09)', () => {
    const ws = load(
      program([], [], [
        { type: 'text_print', inputs: { TEXT: { block: { type: 'text_reverse', inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'abc' } } } } } } } },
        { type: 'text_print', inputs: { TEXT: { block: { type: 'text_changeCase', fields: { CASE: 'TITLECASE' }, inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'a b' } } } } } } } },
        { type: 'text_print', inputs: { TEXT: { block: { type: 'text_prompt_ext', fields: { TYPE: 'TEXT' }, inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'Name?' } } } } } } } },
        { type: 'text_print', inputs: { TEXT: { block: { type: 'text_prompt_ext', fields: { TYPE: 'NUMBER' }, inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'Age?' } } } } } } } },
        { type: 'text_print', inputs: { TEXT: { block: { type: 'text_prompt', fields: { TYPE: 'TEXT', TEXT: 'Colour?' } } } } },
      ]),
    );
    const code = generateProgram(ws).code;
    expect(code).toContain("''.join(reversed('abc'))");
    expect(code).not.toContain('[::-1]');
    expect(code).not.toContain('.title()');
    expect(code).toContain("def title_case(text):");
    expect(code).toContain("print(input('Name?'))");
    expect(code).toContain("print(float(input('Age?')))");
    expect(code).toContain("print(input('Colour?'))");
    expect(code).not.toContain('raw_input');
    expect(code).not.toContain('text_prompt');
  });

  test('each generated line maps back to its block (BLK 10)', () => {
    const ws = load(program([], [], [{ type: 'text_print', id: 'p1', inputs: { TEXT: { block: { type: 'text', fields: { TEXT: 'x' } } } } }, { type: 'pico_wait', id: 'w1', inputs: { SECONDS: num(1) } }]));
    const p = generateProgram(ws);
    const lines = p.code.split('\n');
    expect(p.lineBlocks[lines.indexOf("print('x')")]).toBe('p1');
    expect(p.lineBlocks[lines.indexOf('sleep(1)')]).toBe('w1');
    expect(p.lineBlocks[0]).toBeNull();
    expect(p.lineBlocks.length).toBe(lines.length);
  });

  test('changing language does not change the generated program (L10N 02)', () => {
    for (const state of [STARTERS[1].blocks as J, displayProgram()]) {
      const before = generateProgram(load(state)).code;
      const translated: Record<string, string> = {};
      for (const [k, v] of Object.entries(msgs)) translated[k] = `[${v}]`;
      registerBlocks(translated);
      const after = generateProgram(load(state)).code;
      registerBlocks(msgs as Record<string, string>);
      expect(after).toBe(before);
    }
  });
});

// ---------------------------------------------------------------- OLED display

const D = { COMPONENT: { id: 'd' } };
const display = (fields: J = {}, id = 'd', y = 200): J => ({
  type: 'pico_setup_display',
  fields: { COMPONENT: { id }, SDA: '4', SCL: '5', SIZE: '128x64', ADDRESS: '0x3C', ...fields },
  x: 0,
  y,
});
const text = (s: string) => ({ block: { type: 'text', fields: { TEXT: s } } });
const getVar = (id: string) => ({ block: { type: 'variables_get', fields: { VAR: { id } } } });

/** A program that uses every display block. */
function displayProgram(): J {
  return program(vars(['display1', 'd', 'pico_display'], ['n', 'n', '']), [{ ...display(), id: 'setup' }], [
    { type: 'pico_display_text', id: 'text', fields: D, inputs: { TEXT: text('Hi'), LINE: num(2) } },
    { type: 'pico_display_number', id: 'number', fields: D, inputs: { NUMBER: num(42) } },
    { type: 'pico_display_clear', id: 'clear', fields: D },
    { type: 'pico_display_pixel', id: 'pixel', fields: D, inputs: { X: num(10.7), Y: getVar('n') } },
    { type: 'pico_display_line', id: 'line', fields: D, inputs: { X1: num(0), Y1: num(0), X2: num(127), Y2: num(63) } },
    { type: 'pico_display_rect', id: 'rect', fields: { ...D, FILL: 'outline' }, inputs: { X: num(5), Y: num(5), WIDTH: num(10), HEIGHT: num(6) } },
    { type: 'pico_display_rect', id: 'box', fields: { ...D, FILL: 'filled' }, inputs: { X: num(5), Y: num(5), WIDTH: num(10), HEIGHT: num(6) } },
    { type: 'pico_display_circle', id: 'circle', fields: { ...D, FILL: 'outline' }, inputs: { X: num(64), Y: num(32), RADIUS: num(10) } },
    { type: 'pico_display_circle', id: 'disc', fields: { ...D, FILL: 'filled' }, inputs: { X: num(64), Y: num(32), RADIUS: getVar('n') } },
  ]);
}

describe('motion and light sensor blocks (DEV 01)', () => {
  const print = (block: J) => ({ type: 'text_print', inputs: { TEXT: { block } } });

  test('a motion sensor reads and reacts to motion, as on the AM312 card', () => {
    const hat = (event: string, state: string, y: number) => ({
      type: 'pico_event_motion',
      fields: { COMPONENT: { id: 'm' }, EVENT: event },
      x: 0,
      y,
      inputs: { DO: { block: { type: 'pico_output_onoff', fields: { COMPONENT: { id: 'l' }, STATE: state } } } },
    });
    const ws = load(
      program(
        vars(['pir', 'm', 'pico_motion'], ['led', 'l', 'pico_led']),
        [{ type: 'pico_setup_motion', fields: { COMPONENT: { id: 'm' }, PIN: '16' }, x: 0, y: 200 }, led('l', '11', { y: 260 }), hat('motion', 'on', 400), hat('no_motion', 'off', 500)],
        [
          print({ type: 'pico_motion_is', fields: { COMPONENT: { id: 'm' }, STATE: 'motion' } }),
          print({ type: 'pico_motion_is', fields: { COMPONENT: { id: 'm' }, STATE: 'no_motion' } }),
        ],
      ),
    );
    const p = generateProgram(ws);
    expect(p.code).toContain('from picozero import LED, MotionSensor\n');
    expect(p.code).toContain('pir = MotionSensor(16)\n');
    expect(p.code).toContain('print(pir.motion_detected)\n');
    expect(p.code).toContain('print(pir.motion_not_detected)\n');
    expect(p.code).toContain('pir.when_motion = led.on\n');
    expect(p.code).toContain('pir.when_no_motion = led.off\n');
    expect(p.keepsRunning).toBe(true);
    // A sensor is released when the program stops; there is nothing to switch off.
    expect(p.code).toMatch(/led\.off\(\)\n(.*\n)*\s+pir\.close\(\)/);
    expect(p.code).not.toContain('pir.off()');
    expect(p.components).toContainEqual({ name: 'pir', type: 'motion', pins: { pin: 16 } });
    expect(validateWorkspace(ws, getProfile('pico'))).toEqual([]);
    expect(ws.getTopBlocks(false).find((b) => b.type === 'pico_setup_motion')!.getStyleName()).toBe('detect_blocks');
  });

  test('a light sensor reads 0 to 100 on an analogue pin, as on the LDR card', () => {
    const ws = load(
      program(vars(['ldr', 'd', 'pico_light']), [{ type: 'pico_setup_light', fields: { COMPONENT: { id: 'd' }, PIN: '27' }, x: 0, y: 200 }], [
        print({ type: 'pico_light_level', fields: { COMPONENT: { id: 'd' } } }),
      ]),
    );
    const p = generateProgram(ws);
    expect(p.code).toContain('from picozero import AnalogInputDevice\n');
    expect(p.code).toContain('ldr = AnalogInputDevice(27)\n');
    expect(p.code).toContain('print(round(ldr.value * 100))\n');
    expect(p.code).toContain('ldr.close()');
    expect(p.keepsRunning).toBe(false);
    expect(p.components).toEqual([{ name: 'ldr', type: 'light', pins: { pin: 27 } }]);
    expect(validateWorkspace(ws, getProfile('pico'))).toEqual([]);
    expect(ws.getTopBlocks(false).find((b) => b.type === 'pico_setup_light')!.getStyleName()).toBe('detect_blocks');
  });
});

describe('OLED display blocks (PKG 02, DEV 01)', () => {
  test('the display is set up on the I2C bus of its pins, with the ssd1306 library', () => {
    const p = generateProgram(load(displayProgram()));
    expect(p.code).toContain('from machine import I2C, Pin\nfrom ssd1306 import SSD1306_I2C');
    expect(p.code).toContain('display1 = SSD1306_I2C(128, 64, I2C(0, sda=Pin(4), scl=Pin(5)), addr=0x3C)');
    expect(p.libraries).toEqual(['ssd1306']);
    expect(p.usesPicozero).toBe(false);
    expect(p.components).toEqual([{ name: 'display1', type: 'display', pins: { sda: 4, scl: 5 } }]);

    const small = generateProgram(load(program(vars(['oled', 'd', 'pico_display']), [display({ SDA: '26', SCL: '27', SIZE: '128x32', ADDRESS: '0x3D' })])));
    expect(small.code).toContain('oled = SSD1306_I2C(128, 32, I2C(1, sda=Pin(26), scl=Pin(27)), addr=0x3D)');
  });

  test('every block that changes the picture sends it to the display', () => {
    const code = generateProgram(load(displayProgram())).code;
    expect(code).toContain("show_text(display1, 'Hi', 2)");
    expect(code).toContain('show_big_number(display1, 42)');
    expect(code).toContain('    display1.fill(0)\n    display1.show()');
    // framebuf needs whole numbers: typed decimals are dropped, worked-out values use int().
    expect(code).toContain('    display1.pixel(10, int(n), 1)\n    display1.show()');
    expect(code).toContain('    display1.line(0, 0, 127, 63, 1)\n    display1.show()');
    expect(code).toContain('    display1.rect(5, 5, 10, 6, 1)\n    display1.show()');
    expect(code).toContain('    display1.fill_rect(5, 5, 10, 6, 1)\n    display1.show()');
    expect(code).toContain('    display1.ellipse(64, 32, 10, 10, 1)\n    display1.show()');
    // A worked-out radius is only worked out once, so a random radius still makes a circle.
    expect(code).toContain('    radius = int(n)\n    display1.ellipse(64, 32, radius, radius, 1, True)\n    display1.show()');
    // The helpers show the text in place of the old line, and the number as big as it fits.
    expect(code).toContain('def show_text(display, text, line):');
    expect(code).toContain('    display.fill_rect(0, y, display.width, 8, 0)\n    display.text(str(text), 0, y, 1)\n    display.show()');
    expect(code).toContain('def show_big_number(display, number):');
    expect(code).toContain('import framebuf');
  });

  test('display programs keep running until Stop, then clear the display', () => {
    const p = generateProgram(load(displayProgram()));
    expect(p.keepsRunning).toBe(true);
    expect(p.code).toContain('finally:\n    # Switch components off when the program ends or is stopped.\n    clear_display(display1)');
    // Clearing ignores a display that does not answer, so cleanup carries on.
    expect(p.code).toContain('    try:\n        display.fill(0)\n        display.show()\n    except OSError:\n        pass');
  });

  test('helpers are only added when used, and user names do not clash with them', () => {
    const ws = load(program(vars(['display1', 'd', 'pico_display'], ['radius', 'r', ''], ['show_text', 's', '']), [display()], [
      { type: 'pico_display_circle', fields: { ...D, FILL: 'outline' }, inputs: { X: num(1), Y: num(1), RADIUS: getVar('r') } },
    ]));
    const code = generateProgram(ws).code;
    expect(code).not.toContain('def show_text');
    expect(code).not.toContain('import framebuf');
    expect(code).toContain('radius2 = int(radius)\n    display1.ellipse(1, 1, radius2, radius2, 1)');
  });

  test('each display line maps back to its block (BLK 10)', () => {
    const p = generateProgram(load(displayProgram()));
    const lines = p.code.split('\n');
    expect(p.lineBlocks[lines.indexOf('display1 = SSD1306_I2C(128, 64, I2C(0, sda=Pin(4), scl=Pin(5)), addr=0x3C)')]).toBe('setup');
    const rect = lines.indexOf('    display1.rect(5, 5, 10, 6, 1)');
    expect(p.lineBlocks[rect]).toBe('rect');
    expect(p.lineBlocks[rect + 1]).toBe('rect'); // its show()
    expect(p.lineBlocks[lines.indexOf("    show_text(display1, 'Hi', 2)")]).toBe('text');
  });
});

describe('keyboard and computer key blocks', () => {
  const kb = (type: string, fields: J = {}, inputs: J = {}) => ({ type, fields, inputs });
  const txt = (t: string) => ({ shadow: { type: 'text', fields: { TEXT: t } } });

  test('keyboard blocks make the Pico a USB keyboard, with the usb-device-keyboard library', () => {
    const p = generateProgram(
      load(
        program([], [], [
          kb('pico_keyboard_type', {}, { TEXT: txt('Hi!') }),
          kb('pico_keyboard_press', { KEY: '7' }),
          kb('pico_keyboard_shortcut', { MODIFIER: 'left_ctrl', KEY: 'v' }),
          kb('pico_keyboard_hold', { KEY: 'left_shift' }),
          kb('pico_keyboard_release', { KEY: 'left_shift' }),
          kb('pico_keyboard_release_all'),
        ]),
      ),
    );
    expect(p.usesKeyboard).toBe(true);
    expect(p.listensForKeys).toBe(false);
    expect(p.libraries).toEqual(['usb']);
    expect(p.code).toContain('import usb.device\n');
    expect(p.code).toContain('from usb.device.keyboard import KeyboardInterface, KeyCode\n');
    expect(p.code).toContain('usb.device.get().init(self.usb, builtin_driver=True)');
    // Made once, after the helper class and before the program.
    expect(p.code).toContain('# The computer\nkeyboard = Keyboard()\n');
    expect(p.code.indexOf('class Keyboard:')).toBeLessThan(p.code.indexOf('keyboard = Keyboard()'));
    expect(p.code).toContain(
      [
        "    keyboard.type('Hi!')",
        '    keyboard.press(KeyCode.N7)',
        '    keyboard.press(KeyCode.LEFT_CTRL, KeyCode.V)',
        '    keyboard.hold(KeyCode.LEFT_SHIFT)',
        '    keyboard.let_go(KeyCode.LEFT_SHIFT)',
        '    keyboard.let_go_all()',
      ].join('\n'),
    );
    // No key is ever left held down on the computer.
    expect(p.code).toMatch(/finally:\n    # Switch components off[^\n]*\n    keyboard\.let_go_all\(\)\n/);
    // Typing alone has nothing to keep running for.
    expect(p.keepsRunning).toBe(false);
  });

  test('a user variable called keyboard does not clash with the keyboard', () => {
    const p = generateProgram(load(program(vars(['keyboard', 'k', '']), [], [kb('variables_set', { VAR: { id: 'k' } }, { VALUE: num(1) }), kb('pico_keyboard_press', { KEY: 'a' })])));
    expect(p.code).toContain('keyboard = 1');
    expect(p.code).toContain('keyboard2 = Keyboard()');
    expect(p.code).toContain('keyboard2.press(KeyCode.A)');
  });

  test('key events and "key pressed?" read keys sent by the IDE, and keep the program running', () => {
    const ws = load(
      program(vars(['led', 'l', 'pico_led']), [
        led('l'),
        { type: 'pico_event_key', fields: { KEY: 'space' }, x: 0, y: 300, inputs: { DO: { block: { type: 'pico_output_toggle', fields: { COMPONENT: { id: 'l' } } } } } },
        {
          type: 'pico_event_key',
          fields: { KEY: 'any' },
          x: 0,
          y: 400,
          inputs: { DO: { block: { type: 'pico_output_onoff', fields: { COMPONENT: { id: 'l' }, STATE: 'on' }, next: { block: { type: 'pico_output_onoff', fields: { COMPONENT: { id: 'l' }, STATE: 'off' } } } } } },
        },
      ], [{ type: 'text_print', inputs: { TEXT: { block: { type: 'pico_key_pressed', fields: { KEY: 'up' } } } } }]),
    );
    const p = generateProgram(ws);
    expect(p.listensForKeys).toBe(true);
    expect(p.usesKeyboard).toBe(false);
    expect(p.hasEvents).toBe(true);
    expect(p.keepsRunning).toBe(true);
    expect(p.libraries).toEqual(['picozero']);
    expect(p.code).toContain('import select\n');
    expect(p.code).toContain('from machine import Timer\n');
    expect(p.code).toContain('computer_keys = ComputerKeys()');
    expect(p.code).toContain("computer_keys.when_pressed('space', led.toggle)");
    expect(p.code).toContain("def key_any_pressed():\n    led.on()\n    led.off()\n\ncomputer_keys.when_pressed('any', key_any_pressed)");
    expect(p.code).toContain("print(computer_keys.is_pressed('up'))");
    // The keys are made before the events that use them, and stop being read at the end.
    expect(p.code.indexOf('computer_keys = ComputerKeys()')).toBeLessThan(p.code.indexOf('computer_keys.when_pressed'));
    expect(p.code).toMatch(/led\.close\(\)\n    computer_keys\.close\(\)\n/);
  });

  test('several "when key pressed" blocks for one key are fine, but asking in the console is warned about', () => {
    const ws = load({
      blocks: {
        languageVersion: 0,
        blocks: [
          { type: 'pico_start', x: 0, y: 0, inputs: { DO: { block: { type: 'text_print', inputs: { TEXT: { block: { type: 'text_prompt_ext', fields: { TYPE: 'TEXT' }, inputs: { TEXT: txt('Name?') } } } } } } } },
          { type: 'pico_event_key', fields: { KEY: 'a' }, x: 0, y: 300 },
          { type: 'pico_event_key', fields: { KEY: 'a' }, x: 0, y: 400 },
        ],
      },
    });
    const found = validateWorkspace(ws, getProfile('pico')).map((p) => p.key);
    expect(found).not.toContain('problem.duplicateEvent');
    expect(found).toContain('problem.askWithKeys');
  });

  test('typing needs something to type', () => {
    const ws = load(program([], [], [{ type: 'pico_keyboard_type' }]));
    expect(validateWorkspace(ws, getProfile('pico')).map((p) => p.key)).toContain('problem.emptyInput');
  });
});

describe('block validation (BLK 05, BLK 07, AT 11)', () => {
  const profile = getProfile('pico');
  const keys = (ws: Blockly.Workspace) => validateWorkspace(ws, profile).map((p) => `${p.severity}:${p.key}`);

  test('two components on one pin are errors', () => {
    const ws = load(program(vars(['a', 'a', 'pico_led'], ['b', 'b', 'pico_button']), [led('a', '15'), { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b' }, PIN: '15' }, x: 0, y: 300 }]));
    expect(keys(ws).filter((k) => k === 'error:problem.pinShared')).toHaveLength(2);
  });

  test('pins sharing a PWM channel are errors', () => {
    const ws = load(program(vars(['a', 'a', 'pico_led'], ['b', 'b', 'pico_led']), [led('a', '0'), led('b', '16', { y: 300 })]));
    expect(keys(ws)).toContain('error:problem.pwmShared');
  });

  test('a dial on a non-analogue pin or a pin off the header is an error', () => {
    const ws = load(program(vars(['d', 'd', 'pico_pot'], ['x', 'x', 'pico_led']), [{ type: 'pico_setup_pot', fields: { COMPONENT: { id: 'd' }, PIN: '5' }, x: 0, y: 200 }, led('x', '25', { y: 300 })]));
    expect(keys(ws)).toEqual(expect.arrayContaining(['error:problem.pinNotAnalogue', 'error:problem.pinUnavailable']));
  });

  test('a light sensor on a non-analogue pin is an error', () => {
    const ws = load(program(vars(['l', 'l', 'pico_light']), [{ type: 'pico_setup_light', fields: { COMPONENT: { id: 'l' }, PIN: '16' }, x: 0, y: 200 }]));
    expect(keys(ws)).toContain('error:problem.pinNotAnalogue');
  });

  test('using a component without a setup block is an error', () => {
    const ws = load(program(vars(['a', 'a', 'pico_led']), [], [{ type: 'pico_output_toggle', fields: { COMPONENT: { id: 'a' } } }]));
    expect(keys(ws)).toContain('error:problem.noSetup');
  });

  test('loose stacks, empty inputs and duplicate events are warnings', () => {
    const ws = load({
      variables: vars(['b', 'b', 'pico_button']),
      blocks: {
        languageVersion: 0,
        blocks: [
          { type: 'pico_start', x: 0, y: 0, inputs: { DO: { block: { type: 'controls_if' } } } },
          { type: 'text_print', x: 300, y: 0 },
          { type: 'pico_setup_button', fields: { COMPONENT: { id: 'b' }, PIN: '14' }, x: 0, y: 300 },
          { type: 'pico_event_button', fields: { COMPONENT: { id: 'b' }, EVENT: 'pressed' }, x: 0, y: 400 },
          { type: 'pico_event_button', fields: { COMPONENT: { id: 'b' }, EVENT: 'pressed' }, x: 0, y: 500 },
        ],
      },
    });
    // Blockly disables the loose print block (it has no start block above it).
    ws.getAllBlocks(false).find((b) => b.type === 'text_print')!.setDisabledReason(true, 'ORPHANED_BLOCK');
    expect(keys(ws)).toEqual(expect.arrayContaining(['warning:problem.unattached', 'warning:problem.emptyInput', 'warning:problem.duplicateEvent']));
  });

  test('volume on an active buzzer is an error', () => {
    const ws = load(program(vars(['bz', 'bz', 'pico_buzzer']), [{ type: 'pico_setup_buzzer', fields: { COMPONENT: { id: 'bz' }, PIN: '20', KIND: 'active' }, x: 0, y: 200 }], [{ type: 'pico_buzzer_volume', fields: { COMPONENT: { id: 'bz' } }, inputs: { LEVEL: num(50) } }]));
    expect(keys(ws)).toContain('error:problem.activeBuzzerVolume');
  });

  test('colours outside 0 to 255, and blends outside 0 to 100, are warnings', () => {
    const rgb = (id: string, red: number) => ({ block: { type: 'colour_rgb', id, inputs: { RED: num(red), GREEN: num(128), BLUE: num(0) } } });
    const blend = (id: string, ratio: number) => ({
      block: { type: 'colour_blend', id, inputs: { COLOUR1: rgb(`${id}1`, 0), COLOUR2: rgb(`${id}2`, 255), RATIO: num(ratio) } },
    });
    const ws = load(program([], [], [
      { type: 'text_print', inputs: { TEXT: rgb('over', 256) } },
      { type: 'text_print', inputs: { TEXT: rgb('under', -1) } },
      { type: 'text_print', inputs: { TEXT: blend('half', 50) } },
      { type: 'text_print', inputs: { TEXT: blend('more', 101) } },
    ]));
    const found = validateWorkspace(ws, profile).map((p) => `${p.blockId}:${p.key}`);
    expect(found.sort()).toEqual(['more:problem.percentRange', 'over:problem.colourRange', 'under:problem.colourRange']);
  });

  test('unknown block types in a saved project are detected before loading', () => {
    expect(unknownBlockTypes({ blocks: { blocks: [{ type: 'pico_start', inputs: { DO: { block: { type: 'future_block' } } } }] } })).toEqual(['future_block']);
  });

  test('a display needs an SDA pin and an SCL pin on the same I2C bus', () => {
    const oled = (sda: string, scl: string) => keys(load(program(vars(['d', 'd', 'pico_display']), [display({ SDA: sda, SCL: scl })]))).filter((k) => k.startsWith('error'));
    expect(oled('0', '1')).toEqual([]);
    expect(oled('8', '1')).toEqual([]); // any I2C0 SDA pin works with any I2C0 SCL pin
    expect(oled('26', '27')).toEqual([]); // I2C1
    expect(oled('1', '0')).toEqual(['error:problem.pinNotSda', 'error:problem.pinNotScl']);
    expect(oled('0', '3')).toEqual(['error:problem.i2cMismatch']);
    const ws = load(program(vars(['d', 'd', 'pico_display']), [display({ SDA: '0', SCL: '3' })]));
    expect(validateWorkspace(ws, profile)[0].params).toEqual({ sda: 'GP0', scl: 'GP3', sdaBus: 'I2C0', sclBus: 'I2C1' });
  });

  test('display pins clash with other components, and two displays cannot share a bus on different pins', () => {
    const shared = load(program(vars(['d', 'd', 'pico_display'], ['l', 'l', 'pico_led']), [display({ SDA: '0', SCL: '1' }), led('l', '1', { y: 300 })]));
    expect(keys(shared).filter((k) => k === 'error:problem.pinShared')).toHaveLength(2);
    const sameBus = load(program(vars(['a', 'a', 'pico_display'], ['b', 'b', 'pico_display']), [display({ SDA: '0', SCL: '1' }, 'a'), display({ SDA: '4', SCL: '5' }, 'b', 300)]));
    expect(keys(sameBus).filter((k) => k === 'error:problem.i2cShared')).toHaveLength(2);
    const twoBuses = load(program(vars(['a', 'a', 'pico_display'], ['b', 'b', 'pico_display']), [display({ SDA: '0', SCL: '1' }, 'a'), display({ SDA: '2', SCL: '3' }, 'b', 300)]));
    expect(keys(twoBuses).filter((k) => k.startsWith('error'))).toEqual([]);
  });

  test('display text, lines, positions and sizes that would not show as meant are warnings', () => {
    const ws = load(program(vars(['d', 'd', 'pico_display']), [display({ SIZE: '128x32' })], [
      { type: 'pico_display_text', id: 'accent', fields: D, inputs: { TEXT: text('Héllo'), LINE: num(1) } },
      { type: 'pico_display_text', id: 'joined', fields: D, inputs: { TEXT: { block: { type: 'text_join', extraState: { itemCount: 2 }, inputs: { ADD0: text('ok '), ADD1: text('🙂') } } }, LINE: num(1) } },
      { type: 'pico_display_text', id: 'long', fields: D, inputs: { TEXT: text('This is far too long'), LINE: num(4) } },
      { type: 'pico_display_text', id: 'line5', fields: D, inputs: { TEXT: text('Hi'), LINE: num(5) } },
      { type: 'pico_display_pixel', id: 'below', fields: D, inputs: { X: num(0), Y: num(40) } },
      { type: 'pico_display_line', id: 'edge', fields: D, inputs: { X1: num(0), Y1: num(0), X2: num(127.9), Y2: num(31) } },
      { type: 'pico_display_rect', id: 'flat', fields: { ...D, FILL: 'filled' }, inputs: { X: num(0), Y: num(0), WIDTH: num(10), HEIGHT: num(0) } },
      { type: 'pico_display_circle', id: 'inside', fields: { ...D, FILL: 'outline' }, inputs: { X: num(64), Y: num(16), RADIUS: num(-1) } },
    ]));
    const found = validateWorkspace(ws, profile).map((p) => `${p.blockId}:${p.key}`);
    expect(found).toEqual([
      'accent:problem.displayNotAscii',
      'joined:problem.displayNotAscii',
      'long:problem.displayTextLong',
      'line5:problem.displayLine',
      'below:problem.displayOffScreen',
      'flat:problem.displayRectSize',
      'inside:problem.displayRadius',
    ]);
    expect(validateWorkspace(ws, profile).find((p) => p.blockId === 'line5')?.params).toEqual({ lines: 4 });
    expect(validateWorkspace(ws, profile).find((p) => p.blockId === 'below')?.params).toEqual({ maxX: 127, maxY: 31 });
  });

  test('display blocks need a display that is set up', () => {
    const ws = load(program(vars(['d', 'd', 'pico_display']), [], [{ type: 'pico_display_clear', fields: D }]));
    expect(keys(ws)).toContain('error:problem.noSetup');
  });
});
