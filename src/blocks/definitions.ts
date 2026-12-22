/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Custom block definitions. All text comes from Blockly.Msg through
// %{BKY_...} references so it can be translated (L10N 01). Block types and
// field values are stable identifiers that never change with the language
// (L10N 02). Inputs are typed: Boolean, Number, String and Colour (BLK 03).

import * as Blockly from 'blockly/core';
import { BLINKABLE, PULSABLE, SWITCHABLE } from './components';

type Json = Record<string, unknown>;

const component = (types: string[], name = 'COMPONENT'): Json => ({
  type: 'field_variable',
  name,
  variable: null,
  variableTypes: types,
  defaultType: types[0],
});
const pinField = (name = 'PIN', pinKind = 'digital'): Json => ({ type: 'field_pin', name, pinKind });
const num = (name: string): Json => ({ type: 'input_value', name, check: 'Number' });
const bool = (name: string): Json => ({ type: 'input_value', name, check: 'Boolean' });
const statements = (name = 'DO'): Json => ({ type: 'input_statement', name });
const dropdown = (name: string, options: [string, string][]): Json => ({ type: 'field_dropdown', name, options });
const msg = (key: string) => `%{BKY_${key}}`;

function setup(type: string, key: string, varType: string, args: Json[]): Json {
  return {
    type,
    message0: msg(key),
    args0: [component([varType]), ...args],
    style: type.includes('button') || /switch|motion|din|pot|light|distance/.test(type) ? 'detect_blocks' : 'do_blocks',
    tooltip: msg(`${key}_TOOLTIP`),
    extensions: ['pico_setup_block'],
  };
}

function statement(type: string, key: string, args: Json[], style: string, inline = true): Json {
  return {
    type,
    message0: msg(key),
    args0: args,
    previousStatement: null,
    nextStatement: null,
    inputsInline: inline,
    style,
    tooltip: msg(`${key}_TOOLTIP`),
  };
}

function value(type: string, key: string, args: Json[], output: string, style: string): Json {
  return {
    type,
    message0: msg(key),
    args0: args,
    output,
    inputsInline: true,
    style,
    tooltip: msg(`${key}_TOOLTIP`),
  };
}

function eventHat(type: string, key: string, args: Json[]): Json {
  return {
    type,
    message0: msg(key),
    args0: args,
    message1: '%1',
    args1: [statements()],
    style: 'event_blocks',
    tooltip: msg(`${key}_TOOLTIP`),
    extensions: ['pico_event_hat'],
  };
}

const ON_OFF: [string, string][] = [
  [msg('PICO_ON'), 'on'],
  [msg('PICO_OFF'), 'off'],
];
const OUTLINE_FILLED: [string, string][] = [
  [msg('PICO_DISPLAY_OUTLINE'), 'outline'],
  [msg('PICO_DISPLAY_FILLED'), 'filled'],
];
const display = (): Json => component(['pico_display']);

// Letters and digits are what is printed on the keys, so they are not translated.
const LETTERS_AND_DIGITS: [string, string][] = [...'abcdefghijklmnopqrstuvwxyz0123456789'].map((c) => [c, c]);
const ARROWS: [string, string][] = [
  [msg('PICO_KEY_UP'), 'up'],
  [msg('PICO_KEY_DOWN'), 'down'],
  [msg('PICO_KEY_LEFT'), 'left'],
  [msg('PICO_KEY_RIGHT'), 'right'],
];

/** Keys pressed on the computer that a program can notice, as in Scratch. Values match COMPUTER_KEYS in app/keys.ts. */
export const COMPUTER_KEY_OPTIONS: [string, string][] = [[msg('PICO_KEY_SPACE'), 'space'], ...ARROWS, [msg('PICO_KEY_ANY'), 'any'], ...LETTERS_AND_DIGITS];

/** Keys the Pico can press when it acts as a USB keyboard. Values are names in micropython-lib's KeyCode, in lower case. */
export const KEYBOARD_KEY_OPTIONS: [string, string][] = [
  [msg('PICO_KEY_SPACE'), 'space'],
  [msg('PICO_KEY_ENTER'), 'enter'],
  ...ARROWS,
  ...LETTERS_AND_DIGITS,
  [msg('PICO_KEY_TAB'), 'tab'],
  [msg('PICO_KEY_BACKSPACE'), 'backspace'],
  [msg('PICO_KEY_DELETE'), 'delete'],
  [msg('PICO_KEY_ESCAPE'), 'escape'],
  [msg('PICO_KEY_HOME'), 'home'],
  [msg('PICO_KEY_END'), 'end'],
  [msg('PICO_KEY_PAGE_UP'), 'pageup'],
  [msg('PICO_KEY_PAGE_DOWN'), 'pagedown'],
  // Function keys are named as printed on the keyboard.
  ...Array.from({ length: 12 }, (_, i): [string, string] => [`F${i + 1}`, `f${i + 1}`]),
];

/** Keys held with another key, such as Ctrl in Ctrl + C. Values are KeyCode names, in lower case. */
export const MODIFIER_KEY_OPTIONS: [string, string][] = [
  [msg('PICO_KEY_CTRL'), 'left_ctrl'],
  [msg('PICO_KEY_SHIFT'), 'left_shift'],
  [msg('PICO_KEY_ALT'), 'left_alt'],
  [msg('PICO_KEY_GUI'), 'left_ui'],
];

export const BLOCK_DEFINITIONS: Json[] = [
  // ------------------------------------------------------------ program
  {
    type: 'pico_start',
    message0: msg('PICO_START'),
    message1: '%1',
    args1: [statements()],
    style: 'pico_program_blocks',
    tooltip: msg('PICO_START_TOOLTIP'),
    extensions: ['pico_start_block'],
  },

  // ------------------------------------------------------------ loops
  {
    type: 'pico_forever',
    message0: msg('PICO_FOREVER'),
    message1: '%1',
    args1: [statements()],
    previousStatement: null,
    style: 'loop_blocks',
    tooltip: msg('PICO_FOREVER_TOOLTIP'),
  },
  statement('pico_wait', 'PICO_WAIT', [num('SECONDS')], 'loop_blocks'),
  statement('pico_wait_until', 'PICO_WAIT_UNTIL', [bool('CONDITION')], 'loop_blocks'),

  // ------------------------------------------------------------ detect
  setup('pico_setup_button', 'PICO_SETUP_BUTTON', 'pico_button', [pinField()]),
  value(
    'pico_button_is',
    'PICO_BUTTON_IS',
    [
      component(['pico_button']),
      dropdown('STATE', [
        [msg('PICO_PRESSED'), 'pressed'],
        [msg('PICO_RELEASED'), 'released'],
      ]),
    ],
    'Boolean',
    'detect_blocks',
  ),
  eventHat('pico_event_button', 'PICO_EVENT_BUTTON', [
    component(['pico_button']),
    dropdown('EVENT', [
      [msg('PICO_PRESSED'), 'pressed'],
      [msg('PICO_RELEASED'), 'released'],
    ]),
  ]),

  setup('pico_setup_switch', 'PICO_SETUP_SWITCH', 'pico_switch', [pinField()]),
  value(
    'pico_switch_is',
    'PICO_SWITCH_IS',
    [
      component(['pico_switch']),
      dropdown('STATE', [
        [msg('PICO_CLOSED'), 'closed'],
        [msg('PICO_OPEN'), 'open'],
      ]),
    ],
    'Boolean',
    'detect_blocks',
  ),
  eventHat('pico_event_switch', 'PICO_EVENT_SWITCH', [
    component(['pico_switch']),
    dropdown('EVENT', [
      [msg('PICO_CLOSED'), 'closed'],
      [msg('PICO_OPENED'), 'opened'],
    ]),
  ]),

  setup('pico_setup_motion', 'PICO_SETUP_MOTION', 'pico_motion', [pinField()]),
  value(
    'pico_motion_is',
    'PICO_MOTION_IS',
    [
      component(['pico_motion']),
      dropdown('STATE', [
        [msg('PICO_MOTION'), 'motion'],
        [msg('PICO_NO_MOTION'), 'no_motion'],
      ]),
    ],
    'Boolean',
    'detect_blocks',
  ),
  eventHat('pico_event_motion', 'PICO_EVENT_MOTION', [
    component(['pico_motion']),
    dropdown('EVENT', [
      [msg('PICO_MOTION'), 'motion'],
      [msg('PICO_NO_MOTION'), 'no_motion'],
    ]),
  ]),

  setup('pico_setup_din', 'PICO_SETUP_DIN', 'pico_din', [
    pinField(),
    dropdown('PULL', [
      [msg('PICO_PULL_DOWN'), 'down'],
      [msg('PICO_PULL_UP'), 'up'],
    ]),
  ]),
  value(
    'pico_din_is',
    'PICO_DIN_IS',
    [
      component(['pico_din']),
      dropdown('STATE', [
        [msg('PICO_ACTIVE'), 'active'],
        [msg('PICO_INACTIVE'), 'inactive'],
      ]),
    ],
    'Boolean',
    'detect_blocks',
  ),
  eventHat('pico_event_din', 'PICO_EVENT_DIN', [
    component(['pico_din']),
    dropdown('EVENT', [
      [msg('PICO_ACTIVE'), 'active'],
      [msg('PICO_INACTIVE'), 'inactive'],
    ]),
  ]),

  setup('pico_setup_pot', 'PICO_SETUP_POT', 'pico_pot', [pinField('PIN', 'adc')]),
  value(
    'pico_pot_read',
    'PICO_POT_READ',
    [
      component(['pico_pot']),
      dropdown('UNIT', [
        [msg('PICO_POT_PERCENT'), 'percent'],
        [msg('PICO_POT_VALUE'), 'value'],
        [msg('PICO_POT_VOLTAGE'), 'voltage'],
      ]),
    ],
    'Number',
    'detect_blocks',
  ),

  setup('pico_setup_light', 'PICO_SETUP_LIGHT', 'pico_light', [pinField('PIN', 'adc')]),
  value('pico_light_level', 'PICO_LIGHT_LEVEL', [component(['pico_light'])], 'Number', 'detect_blocks'),

  value('pico_chip_temp', 'PICO_CHIP_TEMP', [], 'Number', 'detect_blocks'),

  // ------------------------------------------------------------ detect: keys on the computer
  eventHat('pico_event_key', 'PICO_EVENT_KEY', [dropdown('KEY', COMPUTER_KEY_OPTIONS)]),
  value('pico_key_pressed', 'PICO_KEY_PRESSED', [dropdown('KEY', COMPUTER_KEY_OPTIONS)], 'Boolean', 'detect_blocks'),

  setup('pico_setup_distance', 'PICO_SETUP_DISTANCE', 'pico_distance', [
    pinField('TRIGGER'),
    pinField('ECHO'),
    { type: 'field_number', name: 'MAX', value: 100, min: 2, max: 400, precision: 1 },
  ]),
  value('pico_distance_cm', 'PICO_DISTANCE_CM', [component(['pico_distance'])], 'Number', 'detect_blocks'),
  value('pico_distance_valid', 'PICO_DISTANCE_VALID', [component(['pico_distance'])], 'Boolean', 'detect_blocks'),

  // ------------------------------------------------------------ do: onboard LED
  statement('pico_onboard_led', 'PICO_ONBOARD_LED', [dropdown('STATE', ON_OFF)], 'do_blocks'),
  statement('pico_onboard_led_toggle', 'PICO_ONBOARD_LED_TOGGLE', [], 'do_blocks'),
  statement('pico_onboard_led_blink', 'PICO_ONBOARD_LED_BLINK', [num('TIMES'), num('ON'), num('OFF')], 'do_blocks'),
  value('pico_onboard_led_is_on', 'PICO_ONBOARD_LED_IS_ON', [], 'Boolean', 'do_blocks'),

  // ------------------------------------------------------------ do: act as a USB keyboard
  statement('pico_keyboard_type', 'PICO_KEYBOARD_TYPE', [{ type: 'input_value', name: 'TEXT' }], 'do_blocks'),
  statement('pico_keyboard_press', 'PICO_KEYBOARD_PRESS', [dropdown('KEY', KEYBOARD_KEY_OPTIONS)], 'do_blocks'),
  statement(
    'pico_keyboard_shortcut',
    'PICO_KEYBOARD_SHORTCUT',
    [dropdown('MODIFIER', MODIFIER_KEY_OPTIONS), dropdown('KEY', KEYBOARD_KEY_OPTIONS)],
    'do_blocks',
  ),
  statement('pico_keyboard_hold', 'PICO_KEYBOARD_HOLD', [dropdown('KEY', [...KEYBOARD_KEY_OPTIONS, ...MODIFIER_KEY_OPTIONS])], 'do_blocks'),
  statement('pico_keyboard_release', 'PICO_KEYBOARD_RELEASE', [dropdown('KEY', [...KEYBOARD_KEY_OPTIONS, ...MODIFIER_KEY_OPTIONS])], 'do_blocks'),
  statement('pico_keyboard_release_all', 'PICO_KEYBOARD_RELEASE_ALL', [], 'do_blocks'),

  // ------------------------------------------------------------ do: setup
  setup('pico_setup_led', 'PICO_SETUP_LED', 'pico_led', [pinField()]),
  setup('pico_setup_rgbled', 'PICO_SETUP_RGBLED', 'pico_rgbled', [pinField('RED'), pinField('GREEN'), pinField('BLUE')]),
  setup('pico_setup_buzzer', 'PICO_SETUP_BUZZER', 'pico_buzzer', [
    pinField(),
    dropdown('KIND', [
      [msg('PICO_BUZZER_ACTIVE'), 'active'],
      [msg('PICO_BUZZER_PASSIVE'), 'passive'],
    ]),
  ]),
  setup('pico_setup_speaker', 'PICO_SETUP_SPEAKER', 'pico_speaker', [pinField()]),
  setup('pico_setup_servo', 'PICO_SETUP_SERVO', 'pico_servo', [pinField()]),
  setup('pico_setup_dout', 'PICO_SETUP_DOUT', 'pico_dout', [pinField()]),
  setup('pico_setup_pwmout', 'PICO_SETUP_PWMOUT', 'pico_pwmout', [pinField()]),

  // ------------------------------------------------------------ do: actions
  statement('pico_output_onoff', 'PICO_OUTPUT_ONOFF', [component(SWITCHABLE), dropdown('STATE', ON_OFF)], 'do_blocks'),
  statement('pico_output_toggle', 'PICO_OUTPUT_TOGGLE', [component(SWITCHABLE)], 'do_blocks'),
  value('pico_output_is_on', 'PICO_OUTPUT_IS_ON', [component(SWITCHABLE)], 'Boolean', 'do_blocks'),
  statement(
    'pico_output_blink',
    'PICO_OUTPUT_BLINK',
    [component(BLINKABLE), num('TIMES'), num('ON'), num('OFF')],
    'do_blocks',
  ),
  statement(
    'pico_output_keep_blinking',
    'PICO_OUTPUT_KEEP_BLINKING',
    [component(BLINKABLE), num('ON'), num('OFF')],
    'do_blocks',
  ),
  statement('pico_led_brightness', 'PICO_LED_BRIGHTNESS', [component(['pico_led']), num('LEVEL')], 'do_blocks'),
  statement('pico_led_pulse', 'PICO_LED_PULSE', [component(PULSABLE), num('IN'), num('OUT')], 'do_blocks'),
  statement(
    'pico_rgb_colour',
    'PICO_RGB_COLOUR',
    [component(['pico_rgbled']), { type: 'input_value', name: 'COLOUR', check: 'Colour' }, num('LEVEL')],
    'do_blocks',
  ),
  statement(
    'pico_buzzer_beep',
    'PICO_BUZZER_BEEP',
    [component(['pico_buzzer']), num('TIMES'), num('ON'), num('OFF')],
    'do_blocks',
  ),
  statement('pico_buzzer_volume', 'PICO_BUZZER_VOLUME', [component(['pico_buzzer']), num('LEVEL')], 'do_blocks'),
  statement(
    'pico_speaker_note',
    'PICO_SPEAKER_NOTE',
    [
      { type: 'field_dropdown', name: 'NOTE', options: noteOptions() },
      component(['pico_speaker']),
      num('SECONDS'),
      num('VOLUME'),
    ],
    'do_blocks',
  ),
  statement(
    'pico_speaker_freq',
    'PICO_SPEAKER_FREQ',
    [num('FREQ'), component(['pico_speaker']), num('SECONDS'), num('VOLUME')],
    'do_blocks',
  ),
  statement('pico_speaker_stop', 'PICO_SPEAKER_STOP', [component(['pico_speaker'])], 'do_blocks'),
  statement(
    'pico_servo_preset',
    'PICO_SERVO_PRESET',
    [
      component(['pico_servo']),
      dropdown('POSITION', [
        [msg('PICO_SERVO_MIN'), 'min'],
        [msg('PICO_SERVO_MID'), 'mid'],
        [msg('PICO_SERVO_MAX'), 'max'],
      ]),
    ],
    'do_blocks',
  ),
  statement('pico_servo_position', 'PICO_SERVO_POSITION', [component(['pico_servo']), num('LEVEL')], 'do_blocks'),
  statement('pico_servo_release', 'PICO_SERVO_RELEASE', [component(['pico_servo'])], 'do_blocks'),
  statement('pico_pwm_value', 'PICO_PWM_VALUE', [component(['pico_pwmout']), num('LEVEL')], 'do_blocks'),

  // ------------------------------------------------------------ do: OLED display
  // Every block that changes the picture also sends it to the display.
  // The setup block has two rows so it is not too wide: pins, then size and address.
  {
    ...setup('pico_setup_display', 'PICO_SETUP_DISPLAY', 'pico_display', [pinField('SDA', 'sda'), pinField('SCL', 'scl')]),
    message1: msg('PICO_SETUP_DISPLAY_SIZE'),
    args1: [
      dropdown('SIZE', [
        [msg('PICO_DISPLAY_128X64'), '128x64'],
        [msg('PICO_DISPLAY_128X32'), '128x32'],
      ]),
      // I2C addresses are hexadecimal numbers, not words, so they are not translated.
      dropdown('ADDRESS', [
        ['0x3C', '0x3C'],
        ['0x3D', '0x3D'],
      ]),
    ],
  },
  // Text can be any value (a number, a reading, a word), shown like print() shows it.
  statement('pico_display_text', 'PICO_DISPLAY_TEXT', [{ type: 'input_value', name: 'TEXT' }, display(), num('LINE')], 'do_blocks'),
  statement('pico_display_number', 'PICO_DISPLAY_NUMBER', [num('NUMBER'), display()], 'do_blocks'),
  statement('pico_display_clear', 'PICO_DISPLAY_CLEAR', [display()], 'do_blocks'),
  statement('pico_display_pixel', 'PICO_DISPLAY_PIXEL', [num('X'), num('Y'), display()], 'do_blocks'),
  statement('pico_display_line', 'PICO_DISPLAY_LINE', [num('X1'), num('Y1'), num('X2'), num('Y2'), display()], 'do_blocks'),
  statement(
    'pico_display_rect',
    'PICO_DISPLAY_RECT',
    [dropdown('FILL', OUTLINE_FILLED), num('X'), num('Y'), num('WIDTH'), num('HEIGHT'), display()],
    'do_blocks',
  ),
  statement('pico_display_circle', 'PICO_DISPLAY_CIRCLE', [dropdown('FILL', OUTLINE_FILLED), num('X'), num('Y'), num('RADIUS'), display()], 'do_blocks'),
];

/** Notes from C4 to C6. Names are not translated; they are note names. */
function noteOptions(): [string, string][] {
  const names = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  const out: [string, string][] = [];
  for (const octave of [4, 5]) {
    for (const n of names) out.push([`${n.toUpperCase().replace('#', '♯')}${octave}`, `${n}${octave}`]);
  }
  out.push(['C6', 'c6']);
  return out;
}

/** Value inputs that must be filled before Run (BLK 03, AT 11). */
export const REQUIRED_INPUTS: Record<string, string[]> = {
  pico_wait: ['SECONDS'],
  pico_wait_until: ['CONDITION'],
  pico_onboard_led_blink: ['TIMES', 'ON', 'OFF'],
  pico_output_blink: ['TIMES', 'ON', 'OFF'],
  pico_output_keep_blinking: ['ON', 'OFF'],
  pico_led_brightness: ['LEVEL'],
  pico_led_pulse: ['IN', 'OUT'],
  pico_rgb_colour: ['COLOUR', 'LEVEL'],
  pico_buzzer_beep: ['TIMES', 'ON', 'OFF'],
  pico_buzzer_volume: ['LEVEL'],
  pico_speaker_note: ['SECONDS', 'VOLUME'],
  pico_speaker_freq: ['FREQ', 'SECONDS', 'VOLUME'],
  pico_servo_position: ['LEVEL'],
  pico_pwm_value: ['LEVEL'],
  pico_display_text: ['TEXT', 'LINE'],
  pico_display_number: ['NUMBER'],
  pico_display_pixel: ['X', 'Y'],
  pico_display_line: ['X1', 'Y1', 'X2', 'Y2'],
  pico_display_rect: ['X', 'Y', 'WIDTH', 'HEIGHT'],
  pico_display_circle: ['X', 'Y', 'RADIUS'],
  pico_keyboard_type: ['TEXT'],
  // Standard blocks whose empty inputs would silently become 0, False or None.
  controls_if: ['IF0'],
  controls_repeat_ext: ['TIMES'],
  controls_whileUntil: ['BOOL'],
  controls_for: ['FROM', 'TO', 'BY'],
  controls_forEach: ['LIST'],
  logic_compare: ['A', 'B'],
  logic_operation: ['A', 'B'],
  logic_negate: ['BOOL'],
  math_arithmetic: ['A', 'B'],
  math_single: ['NUM'],
  math_trig: ['NUM'],
  math_round: ['NUM'],
  math_modulo: ['DIVIDEND', 'DIVISOR'],
  math_number_property: ['NUMBER_TO_CHECK'],
  math_constrain: ['VALUE', 'LOW', 'HIGH'],
  math_random_int: ['FROM', 'TO'],
  variables_set: ['VALUE'],
  math_change: ['DELTA'],
  text_print: ['TEXT'],
  text_length: ['VALUE'],
  lists_length: ['VALUE'],
  lists_getIndex: ['VALUE'],
  lists_setIndex: ['LIST', 'TO'],
  lists_repeat: ['ITEM', 'NUM'],
};

/** Block types that may sit at the top level and run without a parent. */
export const TOP_LEVEL_TYPES = new Set([
  'pico_start',
  'pico_event_button',
  'pico_event_switch',
  'pico_event_motion',
  'pico_event_din',
  'pico_event_key',
  'procedures_defnoreturn',
  'procedures_defreturn',
]);

export const EVENT_TYPES = new Set(['pico_event_button', 'pico_event_switch', 'pico_event_motion', 'pico_event_din', 'pico_event_key']);

/** Blocks that make the Pico act as a USB keyboard. */
export const KEYBOARD_TYPES = new Set([
  'pico_keyboard_type',
  'pico_keyboard_press',
  'pico_keyboard_shortcut',
  'pico_keyboard_hold',
  'pico_keyboard_release',
  'pico_keyboard_release_all',
]);

/** Blocks that notice keys pressed on the computer. */
export const COMPUTER_KEY_TYPES = new Set(['pico_event_key', 'pico_key_pressed']);

let defined = false;
export function defineBlocks(): void {
  if (defined) return;
  defined = true;
  registerExtensions();
  Blockly.common.defineBlocks(Blockly.common.createBlockDefinitionsFromJsonArray(BLOCK_DEFINITIONS as never[]));
  // Asking is an input and printing an output, so they are in Detect and Do
  // and take their colours, as "ask" and "say" do in Scratch (D 11).
  restyle('text_prompt_ext', 'detect_blocks');
  restyle('text_print', 'do_blocks');
  askAndWait();
}

/** Give one of Blockly's own blocks another style. */
function restyle(type: string, style: string): void {
  const definition = Blockly.Blocks[type] as { init(this: Blockly.Block): void };
  const init = definition.init;
  definition.init = function (this: Blockly.Block) {
    init.call(this);
    this.setStyle(style);
  };
}

type PromptBlock = Blockly.Block & { updateType_(type: string): void };

/**
 * Word Blockly's "prompt for text with message" like Scratch's "ask and
 * wait": "ask [question] and wait for [text]". The TYPE field and TEXT input
 * keep their names, so saved projects and the generated Python are the same.
 */
function askAndWait(): void {
  const definition = Blockly.Blocks['text_prompt_ext'] as { init(this: PromptBlock): void };
  const init = definition.init;
  definition.init = function (this: PromptBlock) {
    init.call(this);
    // Remove Blockly's dropdown and the "prompt for" and "with message"
    // labels it adds round it.
    const question = this.getInput('TEXT')!;
    for (const field of question.fieldRow) field.dispose();
    question.fieldRow.length = 0;
    question.appendField(Blockly.Msg['PICO_ASK']);
    const type = new Blockly.FieldDropdown([
      [Blockly.Msg['PICO_ASK_TEXT'], 'TEXT'],
      [Blockly.Msg['PICO_ASK_NUMBER'], 'NUMBER'],
    ]);
    type.setValidator((value) => {
      this.updateType_(value);
      return undefined;
    });
    this.appendDummyInput().appendField(Blockly.Msg['PICO_ASK_WAIT']).appendField(type, 'TYPE');
    this.setInputsInline(true);
    this.setTooltip(() => Blockly.Msg[this.getFieldValue('TYPE') === 'NUMBER' ? 'PICO_ASK_TOOLTIP_NUMBER' : 'PICO_ASK_TOOLTIP_TEXT']);
  };
}

function registerExtensions(): void {
  // The start block is the program's single entry point (BLK 07).
  Blockly.Extensions.register('pico_start_block', function (this: Blockly.Block) {
    this.setDeletable(false);
    this.hat = 'cap';
  });
  Blockly.Extensions.register('pico_event_hat', function (this: Blockly.Block) {
    this.hat = 'cap';
  });
  // Setup blocks stand alone, like function definitions.
  Blockly.Extensions.register('pico_setup_block', function (this: Blockly.Block) {
    this.setPreviousStatement(false);
    this.setNextStatement(false);
  });
}
