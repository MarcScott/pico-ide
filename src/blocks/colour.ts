/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Colour category. Uses the colour field from @blockly/field-colour (pinned
// with Blockly) and defines the four familiar colour blocks with their
// Python generators. The block JSON and generator logic follow the plugin
// (Apache-2.0); defining them here avoids bundling every other language
// generator that the plugin's entry point imports.

import * as Blockly from 'blockly/core';
import { registerFieldColour } from '@blockly/field-colour/src/field_colour';
import { Order } from 'blockly/python';
import type { MicroPythonGenerator } from './generator';

const DEFINITIONS = [
  {
    type: 'colour_picker',
    message0: '%1',
    args0: [{ type: 'field_colour', name: 'COLOUR', colour: '#ff0000' }],
    output: 'Colour',
    style: 'colour_blocks',
    tooltip: '%{BKY_COLOUR_PICKER_TOOLTIP}',
    extensions: ['parent_tooltip_when_inline'],
  },
  {
    type: 'colour_random',
    message0: '%{BKY_COLOUR_RANDOM_TITLE}',
    output: 'Colour',
    style: 'colour_blocks',
    tooltip: '%{BKY_COLOUR_RANDOM_TOOLTIP}',
  },
  {
    type: 'colour_rgb',
    message0: '%{BKY_COLOUR_RGB_TITLE} %{BKY_COLOUR_RGB_RED} %1 %{BKY_COLOUR_RGB_GREEN} %2 %{BKY_COLOUR_RGB_BLUE} %3',
    args0: [
      { type: 'input_value', name: 'RED', check: 'Number', align: 'RIGHT' },
      { type: 'input_value', name: 'GREEN', check: 'Number', align: 'RIGHT' },
      { type: 'input_value', name: 'BLUE', check: 'Number', align: 'RIGHT' },
    ],
    output: 'Colour',
    style: 'colour_blocks',
    tooltip: '%{BKY_COLOUR_RGB_TOOLTIP}',
  },
  {
    type: 'colour_blend',
    message0: '%{BKY_COLOUR_BLEND_TITLE} %{BKY_COLOUR_BLEND_COLOUR1} %1 %{BKY_COLOUR_BLEND_COLOUR2} %2 %{BKY_COLOUR_BLEND_RATIO} %3',
    args0: [
      { type: 'input_value', name: 'COLOUR1', check: 'Colour', align: 'RIGHT' },
      { type: 'input_value', name: 'COLOUR2', check: 'Colour', align: 'RIGHT' },
      { type: 'input_value', name: 'RATIO', check: 'Number', align: 'RIGHT' },
    ],
    output: 'Colour',
    style: 'colour_blocks',
    tooltip: '%{BKY_COLOUR_BLEND_TOOLTIP}',
  },
];

export function defineColourBlocks(gen: MicroPythonGenerator): void {
  registerFieldColour();
  Blockly.common.defineBlocks(Blockly.common.createBlockDefinitionsFromJsonArray(DEFINITIONS));
  type Gen = (block: Blockly.Block, g: MicroPythonGenerator) => [string, Order];
  const forBlock = gen.forBlock as unknown as Record<string, Gen>;

  forBlock['colour_picker'] = (b, g) => [g.quote_(b.getFieldValue('COLOUR')), Order.ATOMIC];
  forBlock['colour_random'] = (_b, g) => {
    g.useImport('import random');
    return ["'#%06x' % random.randint(0, 2**24 - 1)", Order.MULTIPLICATIVE];
  };
  forBlock['colour_rgb'] = (b, g) => {
    const fn = g.provideFunction_(
    'colour_rgb',
    `def ${g.FUNCTION_NAME_PLACEHOLDER_}(r, g, b):
  # Make a colour from red, green and blue percentages (0 to 100).
  r = round(min(100, max(0, r)) * 2.55)
  g = round(min(100, max(0, g)) * 2.55)
  b = round(min(100, max(0, b)) * 2.55)
  return '#%02x%02x%02x' % (r, g, b)
`,
    );
    const r = g.valueToCode(b, 'RED', Order.NONE) || '0';
    const gr = g.valueToCode(b, 'GREEN', Order.NONE) || '0';
    const bl = g.valueToCode(b, 'BLUE', Order.NONE) || '0';
    return [`${fn}(${r}, ${gr}, ${bl})`, Order.FUNCTION_CALL];
  };
  forBlock['colour_blend'] = (b, g) => {
    const fn = g.provideFunction_(
    'colour_blend',
    `def ${g.FUNCTION_NAME_PLACEHOLDER_}(colour1, colour2, ratio):
  # Mix two colours. A ratio of 0 gives colour1 and 1 gives colour2.
  r1, r2 = int(colour1[1:3], 16), int(colour2[1:3], 16)
  g1, g2 = int(colour1[3:5], 16), int(colour2[3:5], 16)
  b1, b2 = int(colour1[5:7], 16), int(colour2[5:7], 16)
  ratio = min(1, max(0, ratio))
  r = round(r1 * (1 - ratio) + r2 * ratio)
  g = round(g1 * (1 - ratio) + g2 * ratio)
  b = round(b1 * (1 - ratio) + b2 * ratio)
  return '#%02x%02x%02x' % (r, g, b)
`,
    );
    const c1 = g.valueToCode(b, 'COLOUR1', Order.NONE) || "'#000000'";
    const c2 = g.valueToCode(b, 'COLOUR2', Order.NONE) || "'#000000'";
    const ratio = g.valueToCode(b, 'RATIO', Order.NONE) || '0';
    return [`${fn}(${c1}, ${c2}, ${ratio})`, Order.FUNCTION_CALL];
  };
}
