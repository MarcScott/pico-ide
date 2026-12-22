/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Blockly workspace: theme, toolbox, Detect and Do flyouts, injection.
//
// The toolbox follows the Detect → Decide → Do model (BLK 01, D 11). Detect
// holds inputs, Do holds outputs, and Decide, which means process, holds
// Logic's blocks with the familiar Blockly categories inside it. Functions
// comes after the three steps. Categories use stable toolboxitemid values;
// labels come from translation resources. Delays live in Loops (BLK 08).

import * as Blockly from 'blockly/core';
import { COMPONENT_TYPES, defaultPin, displaySize, type ComponentType } from './components';
import { RENDERER, registerRenderer } from './renderer';
import { registerCategories } from './categories';

// ---------------------------------------------------------------- theme

// Scratch's high-contrast colours: light blocks with black text (UX 03).
// Each is [block, dropdown menu block, edge]. Values from scratch-gui's
// src/lib/themes/high-contrast/index.js, named by Scratch category.
type Colours = [primary: string, secondary: string, tertiary: string];
const LOOKS: Colours = ['#CCB3FF', '#DDCCFF', '#774DCB'];
const SOUND: Colours = ['#E19DE1', '#FFB3FF', '#BD42BD'];
const EVENTS: Colours = ['#FFD966', '#FFECB3', '#CC9900'];
const CONTROL: Colours = ['#FFBE4C', '#FFDA99', '#CF8B17'];
const SENSING: Colours = ['#85C4E0', '#AED8EA', '#2E8EB8'];
const OPERATORS: Colours = ['#7ECE7E', '#B5E3B5', '#389438'];
const VARIABLES: Colours = ['#FFA54C', '#FFCC99', '#DB6E00'];
const LISTS: Colours = ['#FF9966', '#FFCAB0', '#E64D00'];
const MY_BLOCKS: Colours = ['#FF99AA', '#FFCCD5', '#FF3355'];
const EXTENSION: Colours = ['#13ECAF', '#75F0CD', '#0B8E69'];

const STYLES: Record<string, Colours> = {
  // Decide's own blocks and Loops share Control, as "if" and "repeat" do in
  // Scratch.
  logic: CONTROL,
  loop: CONTROL,
  math: OPERATORS,
  text: EXTENSION,
  list: LISTS,
  variable: VARIABLES,
  variable_dynamic: VARIABLES,
  procedure: MY_BLOCKS,
  colour: SOUND,
  detect: SENSING,
  do: LOOKS,
  // Hats are yellow as in Scratch: the start block is "when green flag
  // clicked", and event hats are like "when key pressed".
  pico_program: EVENTS,
  event: EVENTS,
};

let theme: Blockly.Theme | null = null;
export function picoTheme(): Blockly.Theme {
  if (theme) return theme;
  const blockStyles: Record<string, Partial<Blockly.Theme.BlockStyle>> = {};
  const categoryStyles: Record<string, Blockly.Theme.CategoryStyle> = {};
  for (const [name, [colourPrimary, colourSecondary, colourTertiary]] of Object.entries(STYLES)) {
    // Hats come from the start and event block definitions, not the style.
    blockStyles[`${name}_blocks`] = { colourPrimary, colourSecondary, colourTertiary };
    categoryStyles[`${name}_category`] = { colour: colourPrimary };
  }
  theme = Blockly.Theme.defineTheme('pico', {
    name: 'pico',
    base: Blockly.Themes.Classic,
    blockStyles: blockStyles as never,
    categoryStyles,
    componentStyles: {
      workspaceBackgroundColour: '#f7f8fb',
      toolboxBackgroundColour: '#eef0f6',
      toolboxForegroundColour: '#1b1f2a',
      flyoutBackgroundColour: '#e3e6ef',
      flyoutForegroundColour: '#1b1f2a',
      flyoutOpacity: 1,
      scrollbarColour: '#9aa3b5',
      insertionMarkerColour: '#000000',
      insertionMarkerOpacity: 0.3,
    },
    fontStyle: { family: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', size: 12 },
  });
  return theme;
}

// ---------------------------------------------------------------- toolbox

const shadowNum = (n: number) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
const shadowText = (s: string) => ({ shadow: { type: 'text', fields: { TEXT: s } } });

export function buildToolbox(): Blockly.utils.toolbox.ToolboxDefinition {
  const cat = (id: string, style: string, contents: unknown[] | undefined, custom?: string) => ({
    kind: 'category',
    toolboxitemid: id,
    name: `%{BKY_PICO_CAT_${id.toUpperCase()}}`,
    categorystyle: style,
    ...(custom ? { custom } : { contents }),
  });
  const b = (type: string, extra: Record<string, unknown> = {}) => ({ kind: 'block', type, ...extra });
  return {
    kind: 'categoryToolbox',
    contents: [
      cat('detect', 'detect_category', undefined, 'PICO_DETECT'),
      {
        // Decide shows Logic's blocks itself, then the other categories. It
        // starts open, so they are one click away.
        ...cat('decide', 'logic_category', [
          b('controls_if'),
          b('controls_if', { extraState: { hasElse: true } }),
          b('logic_compare'),
          b('logic_operation'),
          b('logic_negate'),
          b('logic_boolean'),
          b('logic_ternary'),
          b('logic_null'),
          cat('loops', 'loop_category', [
            b('pico_forever'),
            b('controls_repeat_ext', { inputs: { TIMES: shadowNum(10) } }),
            b('pico_wait', { inputs: { SECONDS: shadowNum(1) } }),
            b('pico_wait_until'),
            b('controls_whileUntil'),
            b('controls_for', { inputs: { FROM: shadowNum(1), TO: shadowNum(10), BY: shadowNum(1) } }),
            b('controls_forEach'),
            b('controls_flow_statements'),
          ]),
          cat('variables', 'variable_category', undefined, 'VARIABLE'),
          cat('math', 'math_category', [
            b('math_number', { fields: { NUM: 0 } }),
            b('math_arithmetic', { inputs: { A: shadowNum(1), B: shadowNum(1) } }),
            b('math_single', { inputs: { NUM: shadowNum(9) } }),
            b('math_trig', { inputs: { NUM: shadowNum(45) } }),
            b('math_constant'),
            b('math_number_property', { inputs: { NUMBER_TO_CHECK: shadowNum(0) } }),
            b('math_round', { inputs: { NUM: shadowNum(3.1) } }),
            b('math_on_list'),
            b('math_modulo', { inputs: { DIVIDEND: shadowNum(64), DIVISOR: shadowNum(10) } }),
            b('math_constrain', { inputs: { VALUE: shadowNum(50), LOW: shadowNum(1), HIGH: shadowNum(100) } }),
            b('math_random_int', { inputs: { FROM: shadowNum(1), TO: shadowNum(100) } }),
            b('math_random_float'),
            b('math_atan2', { inputs: { X: shadowNum(1), Y: shadowNum(1) } }),
          ]),
          // Printing is in Do and asking is in Detect: each block is in one
          // category only.
          cat('text', 'text_category', [
            b('text'),
            b('text_join'),
            b('text_append', { inputs: { TEXT: shadowText('') } }),
            b('text_length', { inputs: { VALUE: shadowText('abc') } }),
            b('text_isEmpty', { inputs: { VALUE: shadowText('') } }),
            b('text_indexOf', { inputs: { FIND: shadowText('a') } }),
            b('text_charAt'),
            b('text_getSubstring'),
            b('text_changeCase', { inputs: { TEXT: shadowText('abc') } }),
            b('text_trim', { inputs: { TEXT: shadowText('abc') } }),
            b('text_count', { inputs: { SUB: shadowText('a'), TEXT: shadowText('banana') } }),
            b('text_replace', { inputs: { FROM: shadowText('a'), TO: shadowText('o'), TEXT: shadowText('banana') } }),
            b('text_reverse', { inputs: { TEXT: shadowText('abc') } }),
          ]),
          cat('lists', 'list_category', [
            b('lists_create_with', { extraState: { itemCount: 0 } }),
            b('lists_create_with'),
            b('lists_repeat', { inputs: { NUM: shadowNum(5) } }),
            b('lists_length'),
            b('lists_isEmpty'),
            b('lists_indexOf'),
            b('lists_getIndex'),
            b('lists_setIndex'),
            b('lists_getSublist'),
            b('lists_split', { inputs: { DELIM: shadowText(',') } }),
            b('lists_sort'),
            b('lists_reverse'),
          ]),
          cat('colour', 'colour_category', [
            b('colour_picker'),
            b('colour_random'),
            b('colour_rgb', { inputs: { RED: shadowNum(255), GREEN: shadowNum(128), BLUE: shadowNum(0) } }),
            b('colour_blend', {
              inputs: {
                COLOUR1: { shadow: { type: 'colour_picker', fields: { COLOUR: '#ff0000' } } },
                COLOUR2: { shadow: { type: 'colour_picker', fields: { COLOUR: '#3333ff' } } },
                RATIO: shadowNum(50),
              },
            }),
          ]),
        ]),
        expanded: true,
      },
      cat('do', 'do_category', undefined, 'PICO_DO'),
      // Functions package blocks from any step, so they come after all three.
      { kind: 'sep' },
      cat('functions', 'procedure_category', undefined, 'PROCEDURE'),
    ],
  } as Blockly.utils.toolbox.ToolboxDefinition;
}

// ---------------------------------------------------------------- Detect / Do flyouts

export type FlyoutItem = Record<string, unknown>;

const blockItem = (type: string, componentId?: string, extra: Record<string, unknown> = {}): FlyoutItem => ({
  kind: 'block',
  type,
  ...(componentId
    ? { fields: { COMPONENT: { id: componentId }, ...((extra.fields as object) ?? {}) } }
    : extra.fields
      ? { fields: extra.fields }
      : {}),
  ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'fields')),
});

/**
 * Use-blocks offered for each component type, with sensible defaults (BLK 03).
 * `setup` is the component's setup block, if it has one.
 */
const USE_BLOCKS: Record<string, (id: string, setup?: Blockly.Block) => FlyoutItem[]> = {
  button: (id) => [
    blockItem('pico_event_button', id, { fields: { EVENT: 'pressed' } }),
    blockItem('pico_button_is', id),
  ],
  switch: (id) => [blockItem('pico_event_switch', id), blockItem('pico_switch_is', id)],
  motion: (id) => [blockItem('pico_event_motion', id, { fields: { EVENT: 'motion' } }), blockItem('pico_motion_is', id)],
  din: (id) => [blockItem('pico_event_din', id), blockItem('pico_din_is', id)],
  pot: (id) => [blockItem('pico_pot_read', id)],
  light: (id) => [blockItem('pico_light_level', id)],
  distance: (id) => [blockItem('pico_distance_cm', id), blockItem('pico_distance_valid', id)],
  led: (id) => [
    blockItem('pico_output_onoff', id),
    blockItem('pico_output_toggle', id),
    blockItem('pico_output_blink', id, { inputs: { TIMES: shadowNum(3), ON: shadowNum(0.5), OFF: shadowNum(0.5) } }),
    blockItem('pico_output_keep_blinking', id, { inputs: { ON: shadowNum(0.5), OFF: shadowNum(0.5) } }),
    blockItem('pico_led_brightness', id, { inputs: { LEVEL: shadowNum(50) } }),
    blockItem('pico_led_pulse', id, { inputs: { IN: shadowNum(1), OUT: shadowNum(1) } }),
    blockItem('pico_output_is_on', id),
  ],
  rgbled: (id) => [
    blockItem('pico_rgb_colour', id, {
      inputs: { COLOUR: { shadow: { type: 'colour_picker', fields: { COLOUR: '#ff0000' } } }, LEVEL: shadowNum(100) },
    }),
    blockItem('pico_output_onoff', id),
    blockItem('pico_output_toggle', id),
    blockItem('pico_output_is_on', id),
  ],
  buzzer: (id) => [
    blockItem('pico_output_onoff', id),
    blockItem('pico_buzzer_beep', id, { inputs: { TIMES: shadowNum(3), ON: shadowNum(0.2), OFF: shadowNum(0.2) } }),
    blockItem('pico_buzzer_volume', id, { inputs: { LEVEL: shadowNum(50) } }),
    blockItem('pico_output_toggle', id),
  ],
  speaker: (id) => [
    blockItem('pico_speaker_note', id, { inputs: { SECONDS: shadowNum(0.5), VOLUME: shadowNum(50) } }),
    blockItem('pico_speaker_freq', id, { inputs: { FREQ: shadowNum(440), SECONDS: shadowNum(0.5), VOLUME: shadowNum(50) } }),
    blockItem('pico_speaker_stop', id),
  ],
  servo: (id) => [
    blockItem('pico_servo_preset', id),
    blockItem('pico_servo_position', id, { inputs: { LEVEL: shadowNum(50) } }),
    blockItem('pico_servo_release', id),
  ],
  dout: (id) => [
    blockItem('pico_output_onoff', id),
    blockItem('pico_output_toggle', id),
    blockItem('pico_output_blink', id, { inputs: { TIMES: shadowNum(3), ON: shadowNum(0.5), OFF: shadowNum(0.5) } }),
    blockItem('pico_output_is_on', id),
  ],
  pwmout: (id) => [
    blockItem('pico_pwm_value', id, { inputs: { LEVEL: shadowNum(50) } }),
    blockItem('pico_output_onoff', id),
    blockItem('pico_led_pulse', id, { inputs: { IN: shadowNum(1), OUT: shadowNum(1) } }),
  ],
  display: (id, setup) => {
    // Shapes start in the middle of this display (32 or 64 pixels high).
    const { width, height } = displaySize(setup?.getFieldValue('SIZE'));
    const [cx, cy] = [width / 2, height / 2];
    return [
      blockItem('pico_display_text', id, { inputs: { TEXT: shadowText('Hello!'), LINE: shadowNum(1) } }),
      blockItem('pico_display_number', id, { inputs: { NUMBER: shadowNum(42) } }),
      blockItem('pico_display_clear', id),
      blockItem('pico_display_pixel', id, { inputs: { X: shadowNum(cx), Y: shadowNum(cy) } }),
      blockItem('pico_display_line', id, { inputs: { X1: shadowNum(0), Y1: shadowNum(0), X2: shadowNum(width - 1), Y2: shadowNum(height - 1) } }),
      blockItem('pico_display_rect', id, {
        fields: { FILL: 'outline' },
        inputs: { X: shadowNum(cx / 2), Y: shadowNum(cy / 2), WIDTH: shadowNum(cx), HEIGHT: shadowNum(cy) },
      }),
      blockItem('pico_display_circle', id, { fields: { FILL: 'outline' }, inputs: { X: shadowNum(cx), Y: shadowNum(cy), RADIUS: shadowNum(height / 4) } }),
    ];
  },
};

function setupBlocks(ws: Blockly.Workspace): Map<string, Blockly.Block> {
  const out = new Map<string, Blockly.Block>();
  for (const b of ws.getTopBlocks(false)) {
    const id = b.getField('COMPONENT') && COMPONENT_TYPES.some((c) => c.setupBlock === b.type) ? b.getFieldValue('COMPONENT') : null;
    if (id) out.set(id, b);
  }
  return out;
}

function componentSection(ws: Blockly.Workspace, type: ComponentType, setups: Map<string, Blockly.Block>): FlyoutItem[] {
  const vars = ws.getVariableMap().getVariablesOfType(type.varType);
  if (!vars.length) return [];
  vars.sort((a, b) => a.getName().localeCompare(b.getName()));
  const items: FlyoutItem[] = [{ kind: 'sep', gap: 16 }];
  for (const v of vars) {
    if (!setups.has(v.getId())) {
      items.push({ kind: 'label', text: Blockly.Msg['PICO_LABEL_NEEDS_SETUP'].replace('%1', v.getName()) });
      const fields: Record<string, unknown> = { COMPONENT: { id: v.getId() } };
      for (const p of type.pins) fields[p.field] = String(defaultPin(p));
      items.push({ kind: 'block', type: type.setupBlock, fields });
    }
  }
  items.push(...USE_BLOCKS[type.id](vars[0].getId(), setups.get(vars[0].getId())));
  return items;
}

export type AddComponentHandler = (typeId: string) => void;

/**
 * What the Detect or Do category shows: the Pico's own parts, typing in or
 * printing to the console on the computer, then buttons to add components
 * and the blocks for each component added.
 */
export function flyoutContents(workspace: Blockly.Workspace, category: 'detect' | 'do'): FlyoutItem[] {
  const setups = setupBlocks(workspace);
  const items: FlyoutItem[] = [{ kind: 'label', text: Blockly.Msg['PICO_LABEL_ONBOARD'] }];
  if (category === 'detect') {
    items.push(
      blockItem('pico_chip_temp'),
      { kind: 'label', text: Blockly.Msg['PICO_LABEL_COMPUTER'] },
      blockItem('text_prompt_ext', undefined, { inputs: { TEXT: shadowText('What is your name?') } }),
      blockItem('pico_event_key', undefined, { fields: { KEY: 'space' } }),
      blockItem('pico_key_pressed', undefined, { fields: { KEY: 'space' } }),
    );
  } else {
    items.push(
      blockItem('pico_onboard_led', undefined, { fields: { STATE: 'on' } }),
      blockItem('pico_onboard_led_toggle'),
      blockItem('pico_onboard_led_blink', undefined, { inputs: { TIMES: shadowNum(3), ON: shadowNum(0.5), OFF: shadowNum(0.5) } }),
      blockItem('pico_onboard_led_is_on'),
      { kind: 'label', text: Blockly.Msg['PICO_LABEL_COMPUTER'] },
      blockItem('text_print', undefined, { inputs: { TEXT: shadowText('Hello, Pico!') } }),
      { kind: 'label', text: Blockly.Msg['PICO_LABEL_KEYBOARD'] },
      blockItem('pico_keyboard_type', undefined, { inputs: { TEXT: shadowText('Hello!') } }),
      blockItem('pico_keyboard_press', undefined, { fields: { KEY: 'space' } }),
      blockItem('pico_keyboard_shortcut', undefined, { fields: { MODIFIER: 'left_ctrl', KEY: 'c' } }),
      blockItem('pico_keyboard_hold', undefined, { fields: { KEY: 'up' } }),
      blockItem('pico_keyboard_release', undefined, { fields: { KEY: 'up' } }),
      blockItem('pico_keyboard_release_all'),
    );
  }
  items.push({ kind: 'sep', gap: 24 });
  const types = COMPONENT_TYPES.filter((c) => c.category === category);
  for (const type of types) {
    items.push({ kind: 'button', text: Blockly.Msg[`PICO_ADD_${type.id.toUpperCase()}`] ?? type.id, callbackkey: `PICO_ADD_${type.id}` });
  }
  for (const type of types) items.push(...componentSection(workspace, type, setups));
  return items;
}

export function registerFlyouts(ws: Blockly.WorkspaceSvg, onAdd: AddComponentHandler): void {
  const flyout = (category: 'detect' | 'do') => (workspace: Blockly.WorkspaceSvg) =>
    flyoutContents(workspace, category) as unknown as Blockly.utils.toolbox.FlyoutItemInfoArray;
  ws.registerToolboxCategoryCallback('PICO_DETECT', flyout('detect'));
  ws.registerToolboxCategoryCallback('PICO_DO', flyout('do'));
  for (const type of COMPONENT_TYPES) {
    ws.registerButtonCallback(`PICO_ADD_${type.id}`, () => onAdd(type.id));
  }
}

/** Create a component variable and its setup block (BLK 04). */
export function addComponent(
  ws: Blockly.WorkspaceSvg,
  typeId: string,
  name: string,
  pins: Record<string, number>,
  options: Record<string, string> = {},
): Blockly.Block {
  const type = COMPONENT_TYPES.find((c) => c.id === typeId)!;
  Blockly.Events.setGroup(true);
  // One group, so a single Undo removes the component and restores the layout.
  const group = Blockly.Events.getGroup();
  let block: Blockly.BlockSvg;
  try {
    const variable = ws.getVariableMap().createVariable(name, type.varType);
    const fields: Record<string, unknown> = { COMPONENT: { id: variable.getId() }, ...options };
    for (const role of type.pins) fields[role.field] = String(pins[role.field]);
    const { x, y } = setupSpot(ws);
    block = Blockly.serialization.blocks.append({ type: type.setupBlock, fields, x, y } as never, ws) as Blockly.BlockSvg;
  } finally {
    Blockly.Events.setGroup(false);
  }
  // Once drawn, move any blocks underneath down so nothing overlaps.
  void Blockly.renderManagement.finishQueuedRenders().then(() => {
    makeRoom(ws, block, group);
    ws.scrollBoundsIntoView(block.getBoundingRectangle());
    Blockly.getFocusManager().focusNode(block);
    ws.getToolbox()?.refreshSelection();
  });
  return block;
}

const isSetup = (b: Blockly.Block) => COMPONENT_TYPES.some((c) => c.setupBlock === b.type);

/** Setup blocks go in a column at the top left, below earlier ones. */
function setupSpot(ws: Blockly.WorkspaceSvg): { x: number; y: number } {
  const blocks = ws.getTopBlocks(true) as Blockly.BlockSvg[];
  const setups = blocks.filter(isSetup);
  if (setups.length) {
    const last = setups.reduce((a, b) => (b.getBoundingRectangle().bottom > a.getBoundingRectangle().bottom ? b : a));
    const r = last.getBoundingRectangle();
    return { x: r.left, y: r.bottom + 10 };
  }
  if (!blocks.length) return { x: 20, y: 20 };
  const top = Math.min(...blocks.map((b) => b.getBoundingRectangle().top));
  const left = Math.min(...blocks.map((b) => b.getBoundingRectangle().left));
  return { x: left, y: top };
}

/** Push blocks that overlap `placed` down, keeping their order. */
function makeRoom(ws: Blockly.WorkspaceSvg, placed: Blockly.BlockSvg, group: string): void {
  const r = placed.getBoundingRectangle();
  const others = (ws.getTopBlocks(true) as Blockly.BlockSvg[]).filter((b) => b !== placed && !isSetup(b));
  const overlapping = others.filter((b) => {
    const o = b.getBoundingRectangle();
    return o.left < r.right && o.right > r.left && o.top < r.bottom + 10 && o.bottom > r.top;
  });
  if (!overlapping.length) return;
  const shift = r.bottom + 16 - Math.min(...overlapping.map((b) => b.getBoundingRectangle().top));
  Blockly.Events.setGroup(group);
  try {
    for (const b of others) if (b.getBoundingRectangle().top >= r.top - 4 || overlapping.includes(b)) b.moveBy(0, shift);
  } finally {
    Blockly.Events.setGroup(false);
  }
}

/** Is `name` free to use for a new component? */
export function isNameTaken(ws: Blockly.Workspace, name: string): boolean {
  const lower = name.trim().toLowerCase();
  return ws
    .getVariableMap()
    .getAllVariables()
    .some((v) => v.getName().toLowerCase() === lower);
}

export function suggestName(ws: Blockly.Workspace, typeId: string): string {
  const type = COMPONENT_TYPES.find((c) => c.id === typeId)!;
  for (let i = 1; ; i++) {
    const name = `${type.defaultName}${i}`;
    if (!isNameTaken(ws, name)) return name;
  }
}

/** Pins already used by setup blocks, mapped to component names. */
export function usedPins(ws: Blockly.Workspace): Map<number, string> {
  const used = new Map<number, string>();
  for (const b of ws.getTopBlocks(false)) {
    const type = COMPONENT_TYPES.find((c) => c.setupBlock === b.type);
    if (!type || !b.isEnabled()) continue;
    const name = ws.getVariableMap().getVariableById(b.getFieldValue('COMPONENT'))?.getName() ?? '?';
    for (const role of type.pins) used.set(Number(b.getFieldValue(role.field)), name);
  }
  return used;
}

/** Make sure the workspace has exactly one start block. */
export function ensureStartBlock(ws: Blockly.WorkspaceSvg): void {
  if (ws.getTopBlocks(false).some((b) => b.type === 'pico_start')) return;
  Blockly.Events.disable();
  try {
    Blockly.serialization.blocks.append({ type: 'pico_start', x: 260, y: 40 } as never, ws);
  } finally {
    Blockly.Events.enable();
  }
}

export interface InjectOptions {
  rtl: boolean;
  media: string;
  onAddComponent: AddComponentHandler;
}

export function injectWorkspace(container: HTMLElement, opts: InjectOptions): Blockly.WorkspaceSvg {
  registerRenderer();
  registerCategories();
  // Roomier "Add an LED…" buttons with the IDE's corner radius; styles.css
  // colours them like the IDE's own buttons.
  Blockly.FlyoutButton.TEXT_MARGIN_X = 12;
  Blockly.FlyoutButton.TEXT_MARGIN_Y = 8;
  Blockly.FlyoutButton.BORDER_RADIUS = 8;
  const ws = Blockly.inject(container, {
    toolbox: buildToolbox(),
    theme: picoTheme(),
    // Scratch-like shapes: round number slots, pointed true/false blocks.
    renderer: RENDERER,
    rtl: opts.rtl,
    media: opts.media,
    sounds: false,
    trashcan: true,
    comments: true,
    disable: true,
    collapse: true,
    maxInstances: { pico_start: 1 },
    // Zelos blocks are larger, so start a little further out.
    zoom: { controls: true, wheel: false, pinch: true, startScale: 0.8, maxScale: 2.5, minScale: 0.4, scaleSpeed: 1.15 },
    move: { scrollbars: true, drag: true, wheel: true },
    grid: { spacing: 24, length: 2, colour: '#d8dce6', snap: false },
  });
  registerFlyouts(ws, opts.onAddComponent);
  ws.addChangeListener(Blockly.Events.disableOrphans);
  return ws;
}
