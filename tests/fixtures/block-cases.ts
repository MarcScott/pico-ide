/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Block programs used to check that generated MicroPython runs on a real
// Pico (BLK 09). Each case prints one or more values; `expect` is the
// printed output (or a RegExp for random results).

import type { RequestHandler } from '../../src/transport/requests';
import { teachableQuestion } from '../../src/teachable/protocol';

type J = Record<string, unknown>;

export const num = (n: number): J => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
export const txt = (s: string): J => ({ block: { type: 'text', fields: { TEXT: s } } });
export const blk = (type: string, fields: J = {}, inputs: J = {}, extra: J = {}): J => ({
  block: { type, fields, inputs, ...extra },
});
const listOf = (...items: J[]): J =>
  blk('lists_create_with', {}, Object.fromEntries(items.map((it, i) => [`ADD${i}`, it])), {
    extraState: { itemCount: items.length },
  });
const nums = (...ns: number[]) => listOf(...ns.map((n) => blk('math_number', { NUM: n })));
const v = (id: string): J => blk('variables_get', { VAR: { id } });

export interface BlockCase {
  name: string;
  /** Statement blocks under "when the program starts" (as a chain). */
  statements: J[];
  variables?: { name: string; id: string; type?: string }[];
  topBlocks?: J[];
  /** Python run on the Pico just before the program, such as a stand-in for hardware that is not attached. */
  prelude?: string;
  /** Answers the program's requests to the IDE, as the IDE would (src/transport/requests.ts). */
  answer?: RequestHandler;
  expect: string | RegExp;
}

const print = (value: J): J => ({ type: 'text_print', inputs: { TEXT: value } });
const p = (name: string, value: J, expect: string | RegExp): BlockCase => ({
  name,
  statements: [print(value)],
  expect,
});

export const BLOCK_CASES: BlockCase[] = [
  // Text
  p('title case', blk('text_changeCase', { CASE: 'TITLECASE' }, { TEXT: txt('hello pico world') }), 'Hello Pico World'),
  p('upper case', blk('text_changeCase', { CASE: 'UPPERCASE' }, { TEXT: txt('abc') }), 'ABC'),
  p('lower case', blk('text_changeCase', { CASE: 'LOWERCASE' }, { TEXT: txt('ABC') }), 'abc'),
  p('reverse text', blk('text_reverse', {}, { TEXT: txt('abc') }), 'cba'),
  p('count', blk('text_count', {}, { TEXT: txt('banana'), SUB: txt('a') }), '3'),
  p('replace', blk('text_replace', {}, { TEXT: txt('banana'), FROM: txt('a'), TO: txt('o') }), 'bonono'),
  p('index first', blk('text_indexOf', { END: 'FIRST' }, { VALUE: txt('banana'), FIND: txt('n') }), '3'),
  p('index last', blk('text_indexOf', { END: 'LAST' }, { VALUE: txt('banana'), FIND: txt('n') }), '5'),
  p('char from start', blk('text_charAt', { WHERE: 'FROM_START' }, { VALUE: txt('abc'), AT: num(2) }, { extraState: '<mutation at="true"></mutation>' }), 'b'),
  p('char last', blk('text_charAt', { WHERE: 'LAST' }, { VALUE: txt('abc') }, { extraState: '<mutation at="false"></mutation>' }), 'c'),
  p('char random', blk('text_charAt', { WHERE: 'RANDOM' }, { VALUE: txt('xxx') }, { extraState: '<mutation at="false"></mutation>' }), 'x'),
  p(
    'substring',
    blk(
      'text_getSubstring',
      { WHERE1: 'FROM_START', WHERE2: 'FROM_END' },
      { STRING: txt('abcdef'), AT1: num(2), AT2: num(2) },
      { extraState: '<mutation at1="true" at2="true"></mutation>' },
    ),
    'bcde',
  ),
  p('trim', blk('text_join', {}, { ADD0: txt('['), ADD1: blk('text_trim', { MODE: 'BOTH' }, { TEXT: txt('  x  ') }), ADD2: txt(']') }, { extraState: { itemCount: 3 } }), '[x]'),
  p('is empty', blk('text_isEmpty', {}, { VALUE: txt('') }), 'True'),
  p('length', blk('text_length', {}, { VALUE: txt('abc') }), '3'),
  p('join', blk('text_join', {}, { ADD0: txt('a'), ADD1: blk('math_number', { NUM: 1 }) }, { extraState: { itemCount: 2 } }), 'a1'),

  // Math
  p('sum', blk('math_on_list', { OP: 'SUM' }, { LIST: nums(1, 2, 2, 5) }, { extraState: '<mutation op="SUM"></mutation>' }), '10'),
  p('min', blk('math_on_list', { OP: 'MIN' }, { LIST: nums(1, 2, 2, 5) }, { extraState: '<mutation op="MIN"></mutation>' }), '1'),
  p('max', blk('math_on_list', { OP: 'MAX' }, { LIST: nums(1, 2, 2, 5) }, { extraState: '<mutation op="MAX"></mutation>' }), '5'),
  p('average', blk('math_on_list', { OP: 'AVERAGE' }, { LIST: nums(1, 2, 2, 5) }, { extraState: '<mutation op="AVERAGE"></mutation>' }), '2.5'),
  p('median', blk('math_on_list', { OP: 'MEDIAN' }, { LIST: nums(1, 2, 2, 5) }, { extraState: '<mutation op="MEDIAN"></mutation>' }), '2.0'),
  p('mode', blk('math_on_list', { OP: 'MODE' }, { LIST: nums(1, 2, 2, 5) }, { extraState: '<mutation op="MODE"></mutation>' }), '[2]'),
  p('std dev', blk('math_round', { OP: 'ROUND' }, { NUM: blk('math_on_list', { OP: 'STD_DEV' }, { LIST: nums(2, 4, 4, 4, 5, 5, 7, 9) }, { extraState: '<mutation op="STD_DEV"></mutation>' }) }), /^2(\.0)?$/),
  p('random item', blk('math_on_list', { OP: 'RANDOM' }, { LIST: nums(7, 7) }, { extraState: '<mutation op="RANDOM"></mutation>' }), '7'),
  p('prime', blk('math_number_property', { PROPERTY: 'PRIME' }, { NUMBER_TO_CHECK: num(7) }), 'True'),
  p('even', blk('math_number_property', { PROPERTY: 'EVEN' }, { NUMBER_TO_CHECK: num(7) }), 'False'),
  p('whole', blk('math_number_property', { PROPERTY: 'WHOLE' }, { NUMBER_TO_CHECK: num(7) }), 'True'),
  p(
    'divisible',
    blk('math_number_property', { PROPERTY: 'DIVISIBLE_BY' }, { NUMBER_TO_CHECK: num(9), DIVISOR: num(3) }, { extraState: '<mutation divisor_input="true"></mutation>' }),
    'True',
  ),
  p('sqrt', blk('math_single', { OP: 'ROOT' }, { NUM: num(16) }), '4.0'),
  p('abs', blk('math_single', { OP: 'ABS' }, { NUM: num(-3) }), /^3(\.0)?$/),
  p('ln', blk('math_round', { OP: 'ROUND' }, { NUM: blk('math_single', { OP: 'LN' }, { NUM: num(10) }) }), '2'),
  p('log10', blk('math_single', { OP: 'LOG10' }, { NUM: num(100) }), '2.0'),
  p('exp', blk('math_round', { OP: 'ROUND' }, { NUM: blk('math_single', { OP: 'EXP' }, { NUM: num(2) }) }), '7'),
  p('pow10', blk('math_single', { OP: 'POW10' }, { NUM: num(2) }), '100.0'),
  p('round up', blk('math_round', { OP: 'ROUNDUP' }, { NUM: num(2.1) }), '3'),
  p('round down', blk('math_round', { OP: 'ROUNDDOWN' }, { NUM: num(2.9) }), '2'),
  p('sin', blk('math_trig', { OP: 'SIN' }, { NUM: num(90) }), '1.0'),
  p('atan', blk('math_round', { OP: 'ROUND' }, { NUM: blk('math_trig', { OP: 'ATAN' }, { NUM: num(1) }) }), '45'),
  p('pi', blk('math_round', { OP: 'ROUND' }, { NUM: blk('math_arithmetic', { OP: 'MULTIPLY' }, { A: blk('math_constant', { CONSTANT: 'PI' }), B: num(100) }) }), '314'),
  p('golden', blk('math_round', { OP: 'ROUND' }, { NUM: blk('math_arithmetic', { OP: 'MULTIPLY' }, { A: blk('math_constant', { CONSTANT: 'GOLDEN_RATIO' }), B: num(100) }) }), '162'),
  p('infinity', blk('math_constant', { CONSTANT: 'INFINITY' }), 'inf'),
  p('power', blk('math_arithmetic', { OP: 'POWER' }, { A: num(2), B: num(10) }), '1024'),
  p('modulo', blk('math_modulo', {}, { DIVIDEND: num(7), DIVISOR: num(3) }), '1'),
  p('constrain', blk('math_constrain', {}, { VALUE: num(50), LOW: num(1), HIGH: num(10) }), '10'),
  p('random int', blk('math_random_int', {}, { FROM: num(4), TO: num(4) }), '4'),
  p('random float', blk('logic_compare', { OP: 'LT' }, { A: blk('math_random_float'), B: num(1) }), 'True'),
  p('atan2', blk('math_atan2', {}, { X: num(1), Y: num(1) }), /^45(\.0+)?$/),

  // Lists
  p('repeat', blk('lists_repeat', {}, { ITEM: txt('a'), NUM: num(3) }), "['a', 'a', 'a']"),
  p('list length', blk('lists_length', {}, { VALUE: nums(1, 2, 3) }), '3'),
  p('list empty', blk('lists_isEmpty', {}, { VALUE: listOf() }), 'True'),
  p('list index last', blk('lists_indexOf', { END: 'LAST' }, { VALUE: nums(1, 2, 1), FIND: blk('math_number', { NUM: 1 }) }), '3'),
  p('get from end', blk('lists_getIndex', { MODE: 'GET', WHERE: 'FROM_END' }, { VALUE: nums(1, 2, 3), AT: num(1) }, { extraState: '<mutation statement="false" at="true"></mutation>' }), '3'),
  p('get random', blk('lists_getIndex', { MODE: 'GET', WHERE: 'RANDOM' }, { VALUE: nums(5, 5) }, { extraState: '<mutation statement="false" at="false"></mutation>' }), '5'),
  p('remove first', blk('lists_getIndex', { MODE: 'GET_REMOVE', WHERE: 'FIRST' }, { VALUE: nums(9, 8) }, { extraState: '<mutation statement="false" at="false"></mutation>' }), '9'),
  p('sublist', blk('lists_getSublist', { WHERE1: 'FROM_START', WHERE2: 'LAST' }, { LIST: nums(1, 2, 3, 4), AT1: num(2) }, { extraState: '<mutation at1="true" at2="false"></mutation>' }), '[2, 3, 4]'),
  p('split', blk('lists_split', { MODE: 'SPLIT' }, { INPUT: txt('a,b,c'), DELIM: txt(',') }, { extraState: '<mutation mode="SPLIT"></mutation>' }), "['a', 'b', 'c']"),
  p('join list', blk('lists_split', { MODE: 'JOIN' }, { INPUT: listOf(txt('a'), txt('b')), DELIM: txt('-') }, { extraState: '<mutation mode="JOIN"></mutation>' }), 'a-b'),
  p('sort numeric', blk('lists_sort', { TYPE: 'NUMERIC', DIRECTION: '-1' }, { LIST: nums(3, 1, 2) }), '[3, 2, 1]'),
  p('sort ignore case', blk('lists_sort', { TYPE: 'IGNORE_CASE', DIRECTION: '1' }, { LIST: listOf(txt('b'), txt('A'), txt('c')) }), "['A', 'b', 'c']"),
  p('reverse list', blk('lists_reverse', {}, { LIST: nums(1, 2, 3) }), '[3, 2, 1]'),

  // Logic
  p('ternary', blk('logic_ternary', {}, { IF: blk('logic_boolean', { BOOL: 'TRUE' }), THEN: txt('yes'), ELSE: txt('no') }), 'yes'),
  p('null', blk('logic_null'), 'None'),
  p('and', blk('logic_operation', { OP: 'AND' }, { A: blk('logic_boolean', { BOOL: 'TRUE' }), B: blk('logic_negate', {}, { BOOL: blk('logic_boolean', { BOOL: 'FALSE' }) }) }), 'True'),

  // Colour
  p('colour rgb', blk('colour_rgb', {}, { RED: num(255), GREEN: num(128), BLUE: num(0) }), '#ff8000'),
  p('colour blend', blk('colour_blend', {}, { COLOUR1: blk('colour_picker', { COLOUR: '#000000' }), COLOUR2: blk('colour_picker', { COLOUR: '#ffffff' }), RATIO: num(50) }), '#808080'),
  p('colour random', blk('colour_random'), /^#[0-9a-f]{6}$/),

  // Detect
  p('chip temperature', blk('pico_chip_temp'), /^-?\d+(\.\d)?$/),

  // Variables, loops and functions
  {
    name: 'change and for with decimal step',
    variables: [{ name: 'total', id: 'vt' }, { name: 'i', id: 'vi' }],
    statements: [
      { type: 'variables_set', fields: { VAR: { id: 'vt' } }, inputs: { VALUE: blk('math_number', { NUM: 0 }) } },
      {
        type: 'controls_for',
        fields: { VAR: { id: 'vi' } },
        inputs: { FROM: num(0), TO: num(1), BY: num(0.5), DO: { block: { type: 'math_change', fields: { VAR: { id: 'vt' } }, inputs: { DELTA: num(1) } } } },
      },
      print(v('vt')),
    ],
    expect: '3',
  },
  {
    name: 'for each and break',
    variables: [{ name: 'x', id: 'vx' }],
    statements: [
      {
        type: 'controls_forEach',
        fields: { VAR: { id: 'vx' } },
        inputs: {
          LIST: nums(1, 2, 3),
          DO: {
            block: {
              type: 'controls_if',
              inputs: {
                IF0: blk('logic_compare', { OP: 'EQ' }, { A: v('vx'), B: blk('math_number', { NUM: 3 }) }),
                DO0: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } },
              },
              next: { block: print(v('vx')) },
            },
          },
        },
      },
    ],
    expect: '1\n2',
  },
  {
    name: 'until loop',
    variables: [{ name: 'n', id: 'vn' }],
    statements: [
      { type: 'variables_set', fields: { VAR: { id: 'vn' } }, inputs: { VALUE: blk('math_number', { NUM: 0 }) } },
      {
        type: 'controls_whileUntil',
        fields: { MODE: 'UNTIL' },
        inputs: {
          BOOL: blk('logic_compare', { OP: 'GTE' }, { A: v('vn'), B: blk('math_number', { NUM: 4 }) }),
          DO: { block: { type: 'math_change', fields: { VAR: { id: 'vn' } }, inputs: { DELTA: num(1) } } },
        },
      },
      { type: 'controls_repeat_ext', inputs: { TIMES: num(2), DO: { block: { type: 'math_change', fields: { VAR: { id: 'vn' } }, inputs: { DELTA: num(1) } } } } },
      print(v('vn')),
    ],
    expect: '6',
  },
  {
    name: 'function with return',
    variables: [{ name: 'a', id: 'va' }],
    topBlocks: [
      {
        type: 'procedures_defreturn',
        x: 400,
        y: 0,
        fields: { NAME: 'double' },
        extraState: { params: [{ name: 'a', id: 'va' }] },
        inputs: { RETURN: blk('math_arithmetic', { OP: 'MULTIPLY' }, { A: v('va'), B: blk('math_number', { NUM: 2 }) }) },
      },
    ],
    statements: [
      print(blk('procedures_callreturn', {}, { ARG0: blk('math_number', { NUM: 21 }) }, { extraState: { name: 'double', params: ['a'] } })),
    ],
    expect: '42',
  },
  {
    name: 'onboard LED and wait',
    statements: [
      { type: 'pico_onboard_led', fields: { STATE: 'on' } },
      { type: 'pico_wait', inputs: { SECONDS: num(0.1) } },
      { type: 'pico_onboard_led_blink', inputs: { TIMES: num(2), ON: num(0.05), OFF: num(0.05) } },
      { type: 'pico_onboard_led_toggle' },
      print(blk('pico_onboard_led_is_on')),
      { type: 'pico_forever', inputs: { DO: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } } } },
    ],
    expect: 'True',
  },
  {
    name: 'wait until',
    statements: [
      { type: 'pico_wait_until', inputs: { CONDITION: blk('logic_boolean', { BOOL: 'TRUE' }) } },
      print(txt('done')),
    ],
    expect: 'done',
  },
];

/** Chain statement blocks into one stack. */
export function chain(statements: J[]): J | undefined {
  let next: J | undefined;
  for (let i = statements.length - 1; i >= 0; i--) {
    next = { block: { ...statements[i], ...(next ? { next } : {}) } };
  }
  return next;
}

export function caseState(c: BlockCase): J {
  return {
    variables: (c.variables ?? []).map((v) => ({ type: '', ...v })),
    blocks: {
      languageVersion: 0,
      blocks: [
        { type: 'pico_start', id: 'start', x: 0, y: 0, inputs: c.statements.length ? { DO: chain(c.statements) } : {} },
        ...(c.topBlocks ?? []),
      ],
    },
  };
}

// ---------------------------------------------------------------- components
// Every Core component block, run on a Pico with nothing attached. Outputs
// drive their pins; inputs read idle values. This checks the generated
// picozero code against the real firmware (QUAL 02, AT 11).

const comp = (id: string) => ({ COMPONENT: { id } });
const setup = (type: string, id: string, fields: J, y: number): J => ({ type, fields: { COMPONENT: { id }, ...fields }, x: 0, y });
const colour = (hex: string): J => ({ shadow: { type: 'colour_picker', fields: { COLOUR: hex } } });

export const COMPONENT_CASES: BlockCase[] = [
  {
    name: 'LED blocks',
    variables: [{ name: 'led', id: 'c_led', type: 'pico_led' }],
    topBlocks: [setup('pico_setup_led', 'c_led', { PIN: '15' }, 300)],
    statements: [
      { type: 'pico_output_onoff', fields: { ...comp('c_led'), STATE: 'on' } },
      { type: 'pico_output_toggle', fields: comp('c_led') },
      { type: 'pico_led_brightness', fields: comp('c_led'), inputs: { LEVEL: num(50) } },
      { type: 'pico_output_blink', fields: comp('c_led'), inputs: { TIMES: num(2), ON: num(0.05), OFF: num(0.05) } },
      { type: 'pico_output_keep_blinking', fields: comp('c_led'), inputs: { ON: num(0.05), OFF: num(0.05) } },
      { type: 'pico_led_pulse', fields: comp('c_led'), inputs: { IN: num(0.2), OUT: num(0.2) } },
      { type: 'pico_output_onoff', fields: { ...comp('c_led'), STATE: 'on' } },
      print(blk('pico_output_is_on', comp('c_led'))),
      { type: 'pico_forever', inputs: { DO: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } } } },
    ],
    expect: 'True',
  },
  {
    name: 'RGB LED blocks',
    variables: [{ name: 'rgb', id: 'c_rgb', type: 'pico_rgbled' }],
    topBlocks: [setup('pico_setup_rgbled', 'c_rgb', { RED: '7', GREEN: '8', BLUE: '9' }, 300)],
    statements: [
      { type: 'pico_rgb_colour', fields: comp('c_rgb'), inputs: { COLOUR: colour('#ff8000'), LEVEL: num(50) } },
      print(blk('pico_output_is_on', comp('c_rgb'))),
      { type: 'pico_output_onoff', fields: { ...comp('c_rgb'), STATE: 'off' } },
      { type: 'pico_output_toggle', fields: comp('c_rgb') },
      { type: 'pico_forever', inputs: { DO: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } } } },
    ],
    expect: 'True',
  },
  {
    name: 'buzzer blocks (active and passive)',
    variables: [
      { name: 'beeper', id: 'c_bz', type: 'pico_buzzer' },
      { name: 'quiet', id: 'c_pbz', type: 'pico_buzzer' },
    ],
    topBlocks: [setup('pico_setup_buzzer', 'c_bz', { PIN: '20', KIND: 'active' }, 300), setup('pico_setup_buzzer', 'c_pbz', { PIN: '21', KIND: 'passive' }, 360)],
    statements: [
      { type: 'pico_output_onoff', fields: { ...comp('c_bz'), STATE: 'on' } },
      { type: 'pico_buzzer_beep', fields: comp('c_bz'), inputs: { TIMES: num(2), ON: num(0.05), OFF: num(0.05) } },
      { type: 'pico_buzzer_volume', fields: comp('c_pbz'), inputs: { LEVEL: num(10) } },
      { type: 'pico_output_onoff', fields: { ...comp('c_pbz'), STATE: 'off' } },
      print(blk('pico_output_is_on', comp('c_pbz'))),
      { type: 'pico_forever', inputs: { DO: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } } } },
    ],
    expect: 'False',
  },
  {
    name: 'speaker blocks',
    variables: [{ name: 'spk', id: 'c_spk', type: 'pico_speaker' }],
    topBlocks: [setup('pico_setup_speaker', 'c_spk', { PIN: '6' }, 300)],
    statements: [
      { type: 'pico_speaker_note', fields: { ...comp('c_spk'), NOTE: 'c#4' }, inputs: { SECONDS: num(0.1), VOLUME: num(10) } },
      { type: 'pico_speaker_freq', fields: comp('c_spk'), inputs: { FREQ: num(440), SECONDS: num(0.1), VOLUME: num(10) } },
      { type: 'pico_speaker_stop', fields: comp('c_spk') },
      print(txt('played')),
      { type: 'pico_forever', inputs: { DO: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } } } },
    ],
    expect: 'played',
  },
  {
    name: 'servo blocks',
    variables: [{ name: 'arm', id: 'c_servo', type: 'pico_servo' }],
    topBlocks: [setup('pico_setup_servo', 'c_servo', { PIN: '0' }, 300)],
    statements: [
      { type: 'pico_servo_preset', fields: { ...comp('c_servo'), POSITION: 'min' } },
      { type: 'pico_servo_preset', fields: { ...comp('c_servo'), POSITION: 'max' } },
      { type: 'pico_servo_position', fields: comp('c_servo'), inputs: { LEVEL: num(25) } },
      { type: 'pico_servo_release', fields: comp('c_servo') },
      print(txt('moved')),
      { type: 'pico_forever', inputs: { DO: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } } } },
    ],
    expect: 'moved',
  },
  {
    name: 'digital and PWM output blocks',
    variables: [
      { name: 'relay', id: 'c_dout', type: 'pico_dout' },
      { name: 'motor', id: 'c_pwm', type: 'pico_pwmout' },
    ],
    topBlocks: [setup('pico_setup_dout', 'c_dout', { PIN: '11' }, 300), setup('pico_setup_pwmout', 'c_pwm', { PIN: '10' }, 360)],
    statements: [
      { type: 'pico_output_onoff', fields: { ...comp('c_dout'), STATE: 'on' } },
      { type: 'pico_output_blink', fields: comp('c_dout'), inputs: { TIMES: num(1), ON: num(0.05), OFF: num(0.05) } },
      { type: 'pico_pwm_value', fields: comp('c_pwm'), inputs: { LEVEL: num(30) } },
      print(blk('pico_output_is_on', comp('c_pwm'))),
      { type: 'pico_output_onoff', fields: { ...comp('c_pwm'), STATE: 'off' } },
      { type: 'pico_forever', inputs: { DO: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } } } },
    ],
    expect: 'True',
  },
  {
    name: 'button, switch and digital input readings (nothing pressed)',
    variables: [
      { name: 'btn', id: 'c_btn', type: 'pico_button' },
      { name: 'sw', id: 'c_sw', type: 'pico_switch' },
      { name: 'tilt', id: 'c_din', type: 'pico_din' },
    ],
    topBlocks: [
      setup('pico_setup_button', 'c_btn', { PIN: '14' }, 300),
      setup('pico_setup_switch', 'c_sw', { PIN: '18' }, 360),
      setup('pico_setup_din', 'c_din', { PIN: '22', PULL: 'down' }, 420),
    ],
    statements: [
      print(blk('pico_button_is', { ...comp('c_btn'), STATE: 'pressed' })),
      print(blk('pico_switch_is', { ...comp('c_sw'), STATE: 'closed' })),
      print(blk('pico_din_is', { ...comp('c_din'), STATE: 'active' })),
    ],
    expect: 'False\nFalse\nFalse',
  },
  {
    name: 'motion sensor readings (nothing attached)',
    variables: [{ name: 'pir', id: 'c_pir', type: 'pico_motion' }],
    topBlocks: [setup('pico_setup_motion', 'c_pir', { PIN: '16' }, 300)],
    statements: [
      print(blk('pico_motion_is', { ...comp('c_pir'), STATE: 'motion' })),
      print(blk('pico_motion_is', { ...comp('c_pir'), STATE: 'no_motion' })),
    ],
    expect: 'False\nTrue',
  },
  {
    name: 'potentiometer readings are numbers in range',
    variables: [{ name: 'dial', id: 'c_pot', type: 'pico_pot' }],
    topBlocks: [setup('pico_setup_pot', 'c_pot', { PIN: '26' }, 300)],
    statements: [
      print(blk('logic_operation', { OP: 'AND' }, {
        A: blk('logic_compare', { OP: 'GTE' }, { A: blk('pico_pot_read', { ...comp('c_pot'), UNIT: 'percent' }), B: blk('math_number', { NUM: 0 }) }),
        B: blk('logic_compare', { OP: 'LTE' }, { A: blk('pico_pot_read', { ...comp('c_pot'), UNIT: 'voltage' }), B: blk('math_number', { NUM: 3.3 }) }),
      })),
    ],
    expect: 'True',
  },
  {
    name: 'light sensor reading is a whole number from 0 to 100',
    variables: [{ name: 'ldr', id: 'c_ldr', type: 'pico_light' }],
    topBlocks: [setup('pico_setup_light', 'c_ldr', { PIN: '27' }, 300)],
    statements: [
      print(blk('logic_operation', { OP: 'AND' }, {
        A: blk('logic_compare', { OP: 'GTE' }, { A: blk('pico_light_level', comp('c_ldr')), B: blk('math_number', { NUM: 0 }) }),
        B: blk('logic_compare', { OP: 'LTE' }, { A: blk('pico_light_level', comp('c_ldr')), B: blk('math_number', { NUM: 100 }) }),
      })),
      print(blk('math_number_property', { PROPERTY: 'WHOLE' }, { NUMBER_TO_CHECK: blk('pico_light_level', comp('c_ldr')) })),
    ],
    expect: 'True\nTrue',
  },
  {
    name: 'distance sensor with nothing attached gives no reading, not zero',
    variables: [{ name: 'eyes', id: 'c_dist', type: 'pico_distance' }],
    topBlocks: [setup('pico_setup_distance', 'c_dist', { TRIGGER: '4', ECHO: '5', MAX: 100 }, 300)],
    statements: [print(blk('pico_distance_cm', comp('c_dist'))), print(blk('pico_distance_valid', comp('c_dist')))],
    expect: 'None\nFalse',
  },
  {
    // The stand-in IDE answers question n with confidence 80 + n, so the
    // output shows which question each reading came from: a label and a
    // confidence read together share question 1, and after 0.2 s the next
    // reading asks question 2.
    name: 'Teachable Machine model readings come from the IDE, a label and a confidence from one answer',
    variables: [{ name: 'model', id: 'c_tm', type: 'pico_teachable' }],
    topBlocks: [setup('pico_setup_teachable', 'c_tm', { LINK: '' }, 300)],
    answer: (request) => {
      const n = teachableQuestion(request);
      return n === null ? null : `${n} ${80 + n} thumbs up`;
    },
    statements: [
      print(blk('pico_teachable_label', comp('c_tm'))),
      print(blk('pico_teachable_confidence', comp('c_tm'))),
      { type: 'pico_wait', inputs: { SECONDS: num(0.2) } },
      print(blk('pico_teachable_confidence', comp('c_tm'))),
      print(blk('pico_teachable_label', comp('c_tm'))),
    ],
    expect: 'thumbs up\n81\n82\nthumbs up',
  },
  {
    // Nothing answers, as after Install to run on power up: the program waits
    // a second, sees no label and keeps going. With no IDE listening, the
    // question itself is printed.
    name: 'Teachable Machine model with no IDE answering sees nothing and does not freeze',
    variables: [{ name: 'model', id: 'c_tm', type: 'pico_teachable' }],
    topBlocks: [setup('pico_setup_teachable', 'c_tm', { LINK: '' }, 300)],
    statements: [
      print(blk('logic_compare', { OP: 'EQ' }, { A: blk('pico_teachable_label', comp('c_tm')), B: txt('') })),
      print(blk('pico_teachable_confidence', comp('c_tm'))),
    ],
    expect: '\x1e?tm 1\nTrue\n0',
  },
];

// ---------------------------------------------------------------- OLED display
// No display is attached to the test Pico, so the prelude puts a stand-in for
// the ssd1306 library into sys.modules. It is a real framebuf.FrameBuffer, so
// every drawing call runs in the firmware, and it is given the real I2C
// object, so the bus and pins are checked by the firmware too. show() prints
// what it would send: how many pixels are lit and the box around them
// (left, top, right, bottom). The real library is checked without a display
// in tests/hardware/libraries-on-pico.test.ts.

export const DISPLAY_STUB = `import framebuf, sys

class SSD1306_I2C(framebuf.FrameBuffer):
    def __init__(self, width, height, i2c, addr=0x3C, external_vcc=False):
        self.width = width
        self.height = height
        self.buffer = bytearray(width * height // 8)
        super().__init__(self.buffer, width, height, framebuf.MONO_VLSB)
        print('display', width, height, hex(addr), i2c)

    def show(self):
        lit = 0
        box = None
        for i, byte in enumerate(self.buffer):
            if not byte:
                continue
            for bit in range(8):
                if byte >> bit & 1:
                    x, y = i % self.width, i // self.width * 8 + bit
                    lit += 1
                    box = (x, y, x, y) if box is None else (min(box[0], x), min(box[1], y), max(box[2], x), max(box[3], y))
        print('show', lit, box)

class ssd1306:
    SSD1306_I2C = SSD1306_I2C

sys.modules['ssd1306'] = ssd1306
`;

const D = comp('c_oled');
const blank = 'show 0 None';
const clear: J = { type: 'pico_display_clear', fields: D };
/** End with "repeat forever" and break, so the program finishes and its cleanup runs. */
const stop: J = { type: 'pico_forever', inputs: { DO: { block: { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } } } } };

/** Output lines, each exact or a pattern, as one pattern for the whole output. */
function output(...lines: (string | RegExp)[]): RegExp {
  const parts = lines.map((l) => (typeof l === 'string' ? l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : l.source));
  return new RegExp(`^${parts.join('\\n')}$`);
}
/** A show() line whose lit pixels lie in a box with each edge within [min, max]. */
function shownIn(left: [number, number], top: [number, number], right: [number, number], bottom: [number, number]): RegExp {
  const range = ([min, max]: [number, number]) => `(?:${Array.from({ length: max - min + 1 }, (_, i) => min + i).join('|')})`;
  return new RegExp(`show \\d+ \\(${[left, top, right, bottom].map(range).join(', ')}\\)`);
}

export const DISPLAY_CASES: BlockCase[] = [
  {
    // Pixel counts follow from framebuf's drawing rules: lines include both
    // ends, an outline rectangle is 2 × 10 + 2 × 4 pixels, and the circle
    // counts come from framebuf's ellipse algorithm for radius 10.
    name: 'OLED display shapes, on a stand-in display (128 × 64, I2C0)',
    variables: [{ name: 'oled', id: 'c_oled', type: 'pico_display' }],
    topBlocks: [setup('pico_setup_display', 'c_oled', { SDA: '0', SCL: '1', SIZE: '128x64', ADDRESS: '0x3C' }, 300)],
    prelude: DISPLAY_STUB,
    statements: [
      clear,
      { type: 'pico_display_pixel', fields: D, inputs: { X: num(10), Y: num(20) } },
      clear,
      { type: 'pico_display_line', fields: D, inputs: { X1: num(0), Y1: num(0), X2: num(9), Y2: num(9) } },
      clear,
      { type: 'pico_display_rect', fields: { ...D, FILL: 'outline' }, inputs: { X: num(5), Y: num(5), WIDTH: num(10), HEIGHT: num(6) } },
      clear,
      { type: 'pico_display_rect', fields: { ...D, FILL: 'filled' }, inputs: { X: num(5), Y: num(5), WIDTH: num(10), HEIGHT: num(6) } },
      clear,
      { type: 'pico_display_circle', fields: { ...D, FILL: 'outline' }, inputs: { X: num(64), Y: num(32), RADIUS: num(10) } },
      clear,
      // A worked-out radius, and a decimal position that framebuf could not take as it is.
      {
        type: 'pico_display_circle',
        fields: { ...D, FILL: 'filled' },
        inputs: { X: blk('math_arithmetic', { OP: 'DIVIDE' }, { A: num(128), B: num(2) }), Y: num(32.6), RADIUS: blk('math_arithmetic', { OP: 'ADD' }, { A: num(5), B: num(5) }) },
      },
      stop,
    ],
    expect: output(
      /display 128 64 0x3c I2C\(0, freq=\d+, scl=1, sda=0, timeout=\d+\)/,
      blank,
      'show 1 (10, 20, 10, 20)',
      blank,
      'show 10 (0, 0, 9, 9)',
      blank,
      'show 28 (5, 5, 14, 10)',
      blank,
      'show 60 (5, 5, 14, 10)',
      blank,
      'show 56 (54, 22, 74, 42)',
      blank,
      'show 349 (54, 22, 74, 42)',
      blank, // the program ended, so the display was cleared
    ),
  },
  {
    // Text lines are 8 pixels high, so line 2 is rows 8 to 15. Glyphs are
    // 8 pixels wide, so a character's pixels stay inside its 8-pixel cell.
    name: 'OLED display text and big numbers, on a stand-in display (128 × 32, I2C1)',
    variables: [{ name: 'oled', id: 'c_oled', type: 'pico_display' }],
    topBlocks: [setup('pico_setup_display', 'c_oled', { SDA: '26', SCL: '27', SIZE: '128x32', ADDRESS: '0x3D' }, 300)],
    prelude: DISPLAY_STUB,
    statements: [
      { type: 'pico_display_text', fields: D, inputs: { TEXT: txt('WWWWWWWW'), LINE: num(2) } },
      // The line is cleared first, so only one character cell is left lit.
      { type: 'pico_display_text', fields: D, inputs: { TEXT: txt('i'), LINE: num(2) } },
      // Numbers can be shown as text, and other lines are kept.
      { type: 'pico_display_text', fields: D, inputs: { TEXT: blk('math_number', { NUM: 3.5 }), LINE: num(4) } },
      { type: 'pico_display_text', fields: D, inputs: { TEXT: txt('x'), LINE: num(1) } },
      // One digit, 4 times bigger: 32 pixels high, in the middle (x 48 to 79).
      { type: 'pico_display_number', fields: D, inputs: { NUMBER: num(7) } },
      // 3.14159 is rounded to 3.14, and four characters at 4 times fill the width.
      // Unrounded, it would be drawn smaller and lower down.
      { type: 'pico_display_number', fields: D, inputs: { NUMBER: num(3.14159) } },
      stop,
    ],
    expect: output(
      /display 128 32 0x3d I2C\(1, freq=\d+, scl=27, sda=26, timeout=\d+\)/,
      shownIn([0, 7], [8, 15], [56, 63], [8, 15]),
      shownIn([0, 7], [8, 15], [0, 7], [8, 15]),
      shownIn([0, 7], [8, 15], [16, 23], [24, 31]),
      shownIn([0, 7], [0, 7], [16, 23], [24, 31]),
      shownIn([48, 79], [0, 7], [48, 79], [24, 31]),
      shownIn([0, 31], [0, 7], [96, 127], [24, 31]),
      blank,
    ),
  },
];
