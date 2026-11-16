/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// MicroPython generator for block programs (BLK 06, BLK 08, BLK 09, RUN 05).
//
// Program layout:
//   imports, component setup (once per component, before use), variables,
//   helpers, functions, event handlers, then the start stack inside
//   try/finally so components are switched off when the program ends or is
//   stopped. Programs with events or outputs keep running after the start
//   stack until Stop, so handlers can respond and lights stay as set.
//
// Comments in generated code are always English: changing the interface
// language must not change the generated program (L10N 02, AT 15).

import * as Blockly from 'blockly/core';
import { PythonGenerator, pythonGenerator, Order } from 'blockly/python';
import { BY_SETUP_BLOCK, COMPONENT_VAR_TYPES, displaySize } from './components';
import { EVENT_TYPES } from './definitions';
import { i2cFunction } from '../board/profiles';
import type { ComponentSummary } from '../project/model';

export interface GeneratedProgram {
  code: string;
  /** Block id for each line of `code` (0-based), or null. */
  lineBlocks: (string | null)[];
  usesPicozero: boolean;
  /** Library modules the program imports, such as picozero and ssd1306 (see BLOCK_LIBRARIES). */
  libraries: string[];
  components: ComponentSummary[];
  hasEvents: boolean;
  keepsRunning: boolean;
  /** 1-based line of `try:`, or 0. An interrupt before it skips the cleanup. */
  tryLine: number;
}

const PICOZERO_NAMES = [
  'LED',
  'RGBLED',
  'Buzzer',
  'PWMBuzzer',
  'Speaker',
  'Servo',
  'DigitalOutputDevice',
  'PWMOutputDevice',
  'Button',
  'Switch',
  'DigitalInputDevice',
  'MotionSensor',
  'Potentiometer',
  'AnalogInputDevice',
  'DistanceSensor',
  'pico_led',
  'pico_temp_sensor',
  'picozero',
  'sleep',
  'time',
  'machine',
  'micropython',
  // OLED display
  'I2C',
  'Pin',
  'SSD1306_I2C',
  'ssd1306',
  'framebuf',
  // Teachable Machine model
  'sys',
  'select',
  'ticks_ms',
  'ticks_diff',
];

const MARK = '#@@';
/** Marker line that ends the current block mapping. */
const RESET = '#@@r';
const LITERAL = /^-?\d+(\.\d+)?$/;

function isLiteral(code: string): boolean {
  return LITERAL.test(code.trim());
}

/** Format a JavaScript number as a short Python literal. */
export function pyNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 1e6) / 1e6);
}

export class MicroPythonGenerator extends PythonGenerator {
  imports = new Set<string>();
  picozero = new Set<string>();
  /** Library modules other than picozero that the program imports. */
  libraries = new Set<string>();
  /** Helpers that component setup uses, such as a class: they go before the components. */
  setupHelpers = new Set<string>();
  private marks: string[] = [];
  private radiusName: string | null = null;

  constructor() {
    super('MicroPython');
    this.INDENT = '    ';
    for (const [type, fn] of Object.entries(pythonGenerator.forBlock)) (this.forBlock as Record<string, unknown>)[type] = fn;
    this.addReservedWords(PICOZERO_NAMES.join(','));
    installGenerators(this);
  }

  override init(workspace: Blockly.Workspace): void {
    super.init(workspace);
    this.imports = new Set();
    this.picozero = new Set();
    this.libraries = new Set();
    this.setupHelpers = new Set();
    this.marks = [];
    this.radiusName = null;
    // Component variables are created by setup blocks, not declared as None.
    const declared: string[] = [];
    for (const v of Blockly.Variables.allUsedVarModels(workspace)) {
      if (!COMPONENT_VAR_TYPES.has(v.getType())) declared.push(this.getVariableName(v.getId()) + ' = None');
    }
    this.definitions_['variables'] = declared.join('\n');
  }

  /** Record which block produced each statement, for highlighting (BLK 10). */
  override scrub_(block: Blockly.Block, code: string, thisOnly = false): string {
    let commentCode = '';
    if (!block.outputConnection || !block.outputConnection.targetConnection) {
      const comment = block.getCommentText();
      if (comment) commentCode += this.prefixLines(Blockly.utils.string.wrap(comment, this.COMMENT_WRAP - 3) + '\n', '# ');
    }
    let marked = code;
    if (!block.outputConnection && code) {
      this.marks.push(block.id);
      marked = `${MARK}${this.marks.length - 1}\n${code}`;
    }
    const next = block.nextConnection?.targetBlock();
    const nextCode = thisOnly ? '' : this.blockToCode(next ?? null);
    return commentCode + marked + (typeof nextCode === 'string' ? nextCode : '');
  }

  /** A marker line attributing the following code to `block`. */
  markBlock(block: Blockly.Block): string {
    this.marks.push(block.id);
    return `${MARK}${this.marks.length - 1}\n`;
  }

  useImport(line: string): void {
    this.imports.add(line);
  }

  usePicozero(name: string): void {
    this.picozero.add(name);
  }

  /** Python name of the component selected in a block's COMPONENT field. */
  componentName(block: Blockly.Block, field = 'COMPONENT'): string {
    const id = block.getFieldValue(field);
    return id ? this.getVariableName(id) : 'None';
  }

  number(block: Blockly.Block, input: string, fallback: string, order = Order.NONE): string {
    return this.valueToCode(block, input, order) || fallback;
  }

  /** A percentage input (0 to 100) as a 0 to 1 value. */
  fraction(block: Blockly.Block, input: string, fallback = '100'): string {
    const code = this.number(block, input, fallback);
    if (isLiteral(code)) return pyNumber(Math.max(0, Math.min(100, Number(code))) / 100);
    return `max(0, min(100, ${code})) / 100`;
  }

  /** A non-negative duration in seconds. */
  seconds(block: Blockly.Block, input: string, fallback = '1'): string {
    const code = this.number(block, input, fallback);
    if (isLiteral(code)) return pyNumber(Math.max(0, Number(code)));
    return `max(0, ${code})`;
  }

  /** A repeat count of at least 1 (picozero blinks forever for 0). */
  count(block: Blockly.Block, input: string): string {
    const code = this.number(block, input, '1');
    if (isLiteral(code)) return String(Math.max(1, Math.round(Number(code))));
    return `max(1, int(${code}))`;
  }

  /** A position or size on a display, in whole pixels (framebuf refuses decimals). */
  pixels(block: Blockly.Block, input: string, fallback = '0'): string {
    const code = this.number(block, input, fallback);
    if (isLiteral(code)) return String(Math.trunc(Number(code)));
    return `int(${code})`;
  }

  /** Name for a circle's radius when it is worked out first, so it is only worked out once. */
  radiusVariable(): string {
    this.radiusName ??= this.nameDB_!.getDistinctName('radius', Blockly.Names.NameType.VARIABLE);
    return this.radiusName;
  }

  /** Generate the whole program. */
  generate(workspace: Blockly.Workspace): GeneratedProgram {
    this.init(workspace);
    const top = workspace.getTopBlocks(true).filter((b) => b.isEnabled());

    // Components: one setup per component, generated before any use.
    const setupLines: string[] = [];
    // Outputs are switched off first, then all components are released. PWM
    // outputs need a short wait in between: the RP2040 applies a new duty
    // cycle at the end of the current PWM period, so releasing the pin
    // straight away can leave it stuck high (an LED stays lit).
    const offs: string[] = [];
    const releases: string[] = [];
    let pwmOutputs = false;
    const components: ComponentSummary[] = [];
    const seen = new Set<string>();
    let outputs = false;
    for (const block of top) {
      const type = BY_SETUP_BLOCK.get(block.type);
      if (!type) continue;
      const id = block.getFieldValue('COMPONENT');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const name = this.getVariableName(id);
      this.marks.push(block.id);
      setupLines.push(`${MARK}${this.marks.length - 1}\n${name} = ${setupExpression(this, block)}`);
      const pins: Record<string, number> = {};
      for (const role of type.pins) pins[role.field.toLowerCase()] = Number(block.getFieldValue(role.field));
      const summary: ComponentSummary = { name: workspace.getVariableMap().getVariableById(id)?.getName() ?? name, type: type.id, pins };
      // The IDE needs the link to load the model; the Pico never sees it.
      if (type.id === 'teachable') summary.link = String(block.getFieldValue('LINK') ?? '').trim();
      components.push(summary);
      if (type.category === 'do') outputs = true;
      if (type.id === 'servo') {
        offs.unshift(`${name}.off()`);
      } else if (type.id === 'display') {
        // A display has nothing to release; clearing it is its "off".
        offs.unshift(`${clearDisplayHelper(this)}(${name})`);
      } else if (type.id !== 'distance' && !type.computer) {
        if (type.category === 'do') offs.unshift(`${name}.off()`);
        releases.unshift(`${name}.close()`);
      }
      if (type.usesPwm || (type.id === 'buzzer' && block.getFieldValue('KIND') === 'passive')) pwmOutputs = true;
    }

    // Event handlers.
    const events: string[] = [];
    for (const block of top) {
      if (!EVENT_TYPES.has(block.type)) continue;
      const code = eventHandler(this, block);
      if (code) events.push(code);
    }

    // Functions defined with procedure blocks are generated into definitions_.
    for (const block of top) {
      if (block.type === 'procedures_defnoreturn' || block.type === 'procedures_defreturn') this.blockToCode(block);
    }

    // The start stack.
    const start = top.find((b) => b.type === 'pico_start');
    const first = start?.getInputTargetBlock('DO') ?? null;
    let body = first ? (this.blockToCode(first) as string) : '';
    if (this.usesOnboardLed) {
      outputs = true;
      offs.push('pico_led.off()');
    }
    const cleanup = [...offs];
    if (pwmOutputs) {
      this.useImport('from time import sleep');
      cleanup.push('sleep(0.05)  # let PWM outputs reach zero before releasing them');
    }
    cleanup.push(...releases);
    let last = first;
    while (last?.getNextBlock()) last = last.getNextBlock();
    const endsForever = last?.type === 'pico_forever';
    const keepsRunning = !endsForever && (events.length > 0 || outputs);
    if (keepsRunning) {
      this.useImport('from time import sleep');
      body += RESET + '\n# Keep running so events and components keep working until Stop.\nwhile True:\n    sleep(1)\n';
    }

    // Assemble.
    const definitions = this.collectDefinitions();
    const out: string[] = [];
    out.push('# Program made with blocks in Pico Web IDE.', '# Edit the blocks to change it: this code is rebuilt from them.', '');
    const imports = [...this.imports];
    if (this.picozero.size) imports.unshift(`from picozero import ${[...this.picozero].sort().join(', ')}`);
    for (const line of definitions.imports) if (!imports.includes(line)) imports.push(line);
    if (imports.length) out.push(...mergeImports(imports).sort(importOrder), '');
    if (definitions.setupHelpers.length) out.push(...definitions.setupHelpers.flatMap((h) => [h.trimEnd(), '']), '');
    if (setupLines.length) out.push('# Components', ...setupLines, RESET, '');
    if (definitions.variables) out.push('# Variables', definitions.variables, '');
    if (definitions.helpers.length) out.push(...definitions.helpers.flatMap((h) => [h.trimEnd(), '']), '');
    if (definitions.functions.length) out.push(...definitions.functions.flatMap((f) => [f.trimEnd(), RESET, '']), '');
    if (events.length) out.push('# Events', ...events.flatMap((e) => [e.trimEnd(), RESET, '']));
    out.push('# Program');
    if (cleanup.length) {
      out.push('try:');
      out.push(this.prefixLines(body || 'pass\n', this.INDENT).trimEnd());
      out.push(RESET, 'finally:', `${this.INDENT}# Switch components off when the program ends or is stopped.`);
      for (const c of cleanup) out.push(this.INDENT + c);
    } else if (body) {
      out.push(body.trimEnd());
    } else {
      out.push('pass');
    }
    const { code, lineBlocks } = this.extractMarks(out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n');
    this.isInitialized = false;
    this.nameDB_?.reset();
    return {
      code,
      lineBlocks,
      usesPicozero: this.picozero.size > 0,
      libraries: [...(this.picozero.size ? ['picozero'] : []), ...[...this.libraries].sort()],
      components,
      hasEvents: events.length > 0,
      keepsRunning,
      tryLine: cleanup.length ? code.split('\n').indexOf('try:') + 1 : 0,
    };
  }

  usesOnboardLed = false;

  private collectDefinitions(): { imports: string[]; variables: string; setupHelpers: string[]; helpers: string[]; functions: string[] } {
    const imports: string[] = [];
    const setupHelpers: string[] = [];
    const helpers: string[] = [];
    const functions: string[] = [];
    let variables = '';
    const componentNames = new Set(
      Object.keys(this.definitions_).length ? this.componentPythonNames() : [],
    );
    for (const [name, def] of Object.entries(this.definitions_)) {
      if (name === 'variables') {
        variables = def;
      } else if (name === 'from_numbers_import_Number') {
        // MicroPython has no numbers module; a tuple works with isinstance().
        helpers.unshift('# MicroPython has no numbers module, so list the number types here.\nNumber = (int, float)');
      } else if (/^(from\s+\S+\s+)?import\s+\S+/.test(def)) {
        imports.push(def);
      } else if (name.startsWith('%')) {
        functions.push(stripComponentGlobals(def, componentNames));
      } else if (this.setupHelpers.has(name)) {
        setupHelpers.push(def);
      } else {
        helpers.push(def);
      }
    }
    return { imports, variables, setupHelpers, helpers, functions };
  }

  private componentPythonNames(): string[] {
    const ws = this.workspace();
    if (!ws) return [];
    return ws
      .getVariableMap()
      .getAllVariables()
      .filter((v) => COMPONENT_VAR_TYPES.has(v.getType()))
      .map((v) => this.getVariableName(v.getId()));
  }

  private currentWorkspace: Blockly.Workspace | null = null;
  private workspace(): Blockly.Workspace | null {
    return this.currentWorkspace;
  }

  /** Remove marker lines and build the line-to-block map. */
  private extractMarks(text: string): { code: string; lineBlocks: (string | null)[] } {
    const lines = text.split('\n');
    const out: string[] = [];
    const lineBlocks: (string | null)[] = [];
    const stack: { indent: number; id: string }[] = [];
    for (const line of lines) {
      if (/^\s*#@@r$/.test(line)) {
        stack.length = 0;
        continue;
      }
      const m = /^(\s*)#@@(\d+)$/.exec(line);
      const indent = line.length - line.trimStart().length;
      if (m) {
        while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
        stack.push({ indent, id: this.marks[Number(m[2])] });
        continue;
      }
      if (line.trim()) {
        while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
      }
      out.push(line);
      lineBlocks.push(line.trim() && stack.length ? stack[stack.length - 1].id : null);
    }
    return { code: out.join('\n'), lineBlocks };
  }

  /** Generate for a workspace, remembering it for name lookups. */
  generateFor(workspace: Blockly.Workspace): GeneratedProgram {
    this.currentWorkspace = workspace;
    this.usesOnboardLed = false;
    try {
      return this.generate(workspace);
    } finally {
      this.currentWorkspace = null;
    }
  }
}

/** One `from module import …` line per module, such as `from time import sleep, ticks_ms`. */
function mergeImports(lines: string[]): string[] {
  const names = new Map<string, Set<string>>();
  const out: string[] = [];
  for (const line of lines) {
    const m = /^from (\S+) import ([\w, ]+)$/.exec(line);
    if (!m) {
      out.push(line);
      continue;
    }
    if (!names.has(m[1])) names.set(m[1], new Set());
    for (const name of m[2].split(',')) names.get(m[1])!.add(name.trim());
  }
  for (const [module, set] of names) out.push(`from ${module} import ${[...set].sort().join(', ')}`);
  return out;
}

function importOrder(a: string, b: string): number {
  const rank = (s: string) => (s.startsWith('from picozero') ? 0 : s.startsWith('from') ? 1 : 2);
  return rank(a) - rank(b) || a.localeCompare(b);
}

function stripComponentGlobals(def: string, names: Set<string>): string {
  // Blockly declares every used variable global; components never need it.
  return def
    .split('\n')
    .flatMap((line) => {
      const m = /^(\s*)global (.+)$/.exec(line);
      if (!m) return [line];
      const kept = m[2]
        .split(',')
        .map((s) => s.trim())
        .filter((n) => n && !names.has(n));
      return kept.length ? [`${m[1]}global ${kept.join(', ')}`] : [];
    })
    .join('\n');
}

// ---------------------------------------------------------------- setup

function setupExpression(g: MicroPythonGenerator, block: Blockly.Block): string {
  const pin = (field = 'PIN') => String(Number(block.getFieldValue(field)));
  switch (block.type) {
    case 'pico_setup_button':
      g.usePicozero('Button');
      return `Button(${pin()})`;
    case 'pico_setup_switch':
      g.usePicozero('Switch');
      return `Switch(${pin()})`;
    case 'pico_setup_motion':
      g.usePicozero('MotionSensor');
      return `MotionSensor(${pin()})`;
    case 'pico_setup_din':
      g.usePicozero('DigitalInputDevice');
      return `DigitalInputDevice(${pin()}, pull_up=${block.getFieldValue('PULL') === 'up' ? 'True' : 'False'})`;
    case 'pico_setup_pot':
      g.usePicozero('Potentiometer');
      return `Potentiometer(${pin()})`;
    case 'pico_setup_light':
      g.usePicozero('AnalogInputDevice');
      return `AnalogInputDevice(${pin()})`;
    case 'pico_setup_distance': {
      g.usePicozero('DistanceSensor');
      const max = Math.max(2, Math.min(400, Number(block.getFieldValue('MAX')) || 100));
      return `DistanceSensor(echo=${pin('ECHO')}, trigger=${pin('TRIGGER')}, max_distance=${pyNumber(max / 100)})`;
    }
    case 'pico_setup_led':
      g.usePicozero('LED');
      return `LED(${pin()})`;
    case 'pico_setup_rgbled':
      g.usePicozero('RGBLED');
      return `RGBLED(red=${pin('RED')}, green=${pin('GREEN')}, blue=${pin('BLUE')})`;
    case 'pico_setup_buzzer':
      if (block.getFieldValue('KIND') === 'passive') {
        g.usePicozero('PWMBuzzer');
        return `PWMBuzzer(${pin()})`;
      }
      g.usePicozero('Buzzer');
      return `Buzzer(${pin()})`;
    case 'pico_setup_speaker':
      g.usePicozero('Speaker');
      return `Speaker(${pin()})`;
    case 'pico_setup_servo':
      g.usePicozero('Servo');
      return `Servo(${pin()})`;
    case 'pico_setup_dout':
      g.usePicozero('DigitalOutputDevice');
      return `DigitalOutputDevice(${pin()})`;
    case 'pico_setup_pwmout':
      g.usePicozero('PWMOutputDevice');
      return `PWMOutputDevice(${pin()})`;
    case 'pico_setup_display': {
      g.useImport('from machine import I2C, Pin');
      g.useImport('from ssd1306 import SSD1306_I2C');
      g.libraries.add('ssd1306');
      const { width, height } = displaySize(block.getFieldValue('SIZE'));
      // The bus follows from the pins; validation makes sure SDA and SCL agree.
      const bus = i2cFunction(Number(block.getFieldValue('SDA'))).bus;
      const address = block.getFieldValue('ADDRESS') === '0x3D' ? '0x3D' : '0x3C';
      return `SSD1306_I2C(${width}, ${height}, I2C(${bus}, sda=Pin(${pin('SDA')}), scl=Pin(${pin('SCL')})), addr=${address})`;
    }
    case 'pico_setup_teachable':
      return `${teachableHelper(g)}()`;
  }
  return 'None';
}

// ---------------------------------------------------------------- events

const EVENT_PROPERTY: Record<string, Record<string, string>> = {
  pico_event_button: { pressed: 'when_pressed', released: 'when_released' },
  pico_event_switch: { closed: 'when_closed', opened: 'when_opened' },
  pico_event_motion: { motion: 'when_motion', no_motion: 'when_no_motion' },
  pico_event_din: { active: 'when_activated', inactive: 'when_deactivated' },
};

function eventHandler(g: MicroPythonGenerator, block: Blockly.Block): string {
  const id = block.getFieldValue('COMPONENT');
  if (!id) return '';
  const component = g.getVariableName(id);
  const event = block.getFieldValue('EVENT');
  const property = EVENT_PROPERTY[block.type]?.[event];
  if (!property) return '';
  let body = g.statementToCode(block, 'DO');
  const comment = block.getCommentText();
  const commentCode = comment ? g.prefixLines(comment + '\n', '# ') : '';

  // One action with nothing to fill in is linked directly, as picozero's own
  // examples do: `button.when_pressed = led.on`. The line belongs to that action,
  // so selecting either block highlights it.
  const only = block.getInputTargetBlock('DO');
  const link = only && !only.getNextBlock() ? bareCall(body) : null;
  if (only && link) {
    const comments = link.comments.map((c) => c + '\n').join('');
    return `${g.markBlock(block)}${commentCode}${comments}${g.markBlock(only)}${component}.${property} = ${link.target}\n`;
  }

  const fn = g.nameDB_!.getDistinctName(`${component}_${event}`, Blockly.Names.NameType.PROCEDURE);
  const globals = Blockly.Variables.allUsedVarModels(block.workspace)
    .filter((v) => !COMPONENT_VAR_TYPES.has(v.getType()))
    .map((v) => g.getVariableName(v.getId()));
  if (!body) body = g.PASS;
  const globalLine = globals.length ? `${g.INDENT}global ${globals.join(', ')}\n` : '';
  return `${g.markBlock(block)}${commentCode}def ${fn}():\n${globalLine}${body}\n${component}.${property} = ${fn}\n`;
}

/**
 * When `code` is a single call with no arguments, such as `led1.on()` or `my_function()`,
 * return what is called (`led1.on`) and any comment lines above it.
 */
function bareCall(code: string): { target: string; comments: string[] } | null {
  const lines = code
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^#@@\d+$/.test(l));
  const statements = lines.filter((l) => !l.startsWith('#'));
  if (statements.length !== 1) return null;
  const m = /^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\(\)$/.exec(statements[0]);
  return m ? { target: m[1], comments: lines.filter((l) => l.startsWith('#')) } : null;
}

// ---------------------------------------------------------------- block generators

type Gen = (block: Blockly.Block, g: MicroPythonGenerator) => string | [string, Order] | null;

function installGenerators(gen: MicroPythonGenerator): void {
  const forBlock = gen.forBlock as unknown as Record<string, Gen>;
  const nothing: Gen = () => '';

  // Handled by the program assembly.
  forBlock['pico_start'] = nothing;
  for (const type of BY_SETUP_BLOCK.keys()) forBlock[type] = nothing;
  for (const type of EVENT_TYPES) forBlock[type] = nothing;

  // Loops
  forBlock['pico_forever'] = (b, g) => {
    const body = g.statementToCode(b, 'DO') || g.PASS;
    return `while True:\n${body}`;
  };
  forBlock['pico_wait'] = (b, g) => {
    g.useImport('from time import sleep');
    return `sleep(${g.seconds(b, 'SECONDS')})\n`;
  };
  forBlock['pico_wait_until'] = (b, g) => {
    g.useImport('from time import sleep');
    const cond = g.valueToCode(b, 'CONDITION', Order.LOGICAL_NOT) || 'False';
    return `while not ${cond}:\n${g.INDENT}sleep(0.01)\n`;
  };

  // Detect
  forBlock['pico_button_is'] = (b, g) => [
    `${g.componentName(b)}.${b.getFieldValue('STATE') === 'released' ? 'is_released' : 'is_pressed'}`,
    Order.MEMBER,
  ];
  forBlock['pico_switch_is'] = (b, g) => [
    `${g.componentName(b)}.${b.getFieldValue('STATE') === 'open' ? 'is_open' : 'is_closed'}`,
    Order.MEMBER,
  ];
  forBlock['pico_motion_is'] = (b, g) => [
    `${g.componentName(b)}.${b.getFieldValue('STATE') === 'no_motion' ? 'motion_not_detected' : 'motion_detected'}`,
    Order.MEMBER,
  ];
  forBlock['pico_din_is'] = (b, g) => [
    `${g.componentName(b)}.${b.getFieldValue('STATE') === 'inactive' ? 'is_inactive' : 'is_active'}`,
    Order.MEMBER,
  ];
  forBlock['pico_pot_read'] = (b, g) => {
    const name = g.componentName(b);
    switch (b.getFieldValue('UNIT')) {
      case 'value':
        return [`${name}.value`, Order.MEMBER];
      case 'voltage':
        return [`${name}.voltage`, Order.MEMBER];
      default:
        return [`round(${name}.value * 100)`, Order.FUNCTION_CALL];
    }
  };
  // 0 in the dark to 100 in bright light, as a whole number like the dial's percent.
  forBlock['pico_light_level'] = (b, g) => [`round(${g.componentName(b)}.value * 100)`, Order.FUNCTION_CALL];
  forBlock['pico_chip_temp'] = (_b, g) => {
    g.usePicozero('pico_temp_sensor');
    return ['round(pico_temp_sensor.temp, 1)', Order.FUNCTION_CALL];
  };
  forBlock['pico_distance_cm'] = (b, g) => {
    const fn = distanceHelpers(g).cm;
    return [`${fn}(${g.componentName(b)})`, Order.FUNCTION_CALL];
  };
  forBlock['pico_distance_valid'] = (b, g) => {
    const fn = distanceHelpers(g).valid;
    return [`${fn}(${g.componentName(b)})`, Order.FUNCTION_CALL];
  };
  forBlock['pico_teachable_label'] = (b, g) => [`${g.componentName(b)}.label()`, Order.FUNCTION_CALL];
  forBlock['pico_teachable_confidence'] = (b, g) => [`${g.componentName(b)}.confidence()`, Order.FUNCTION_CALL];

  // Do: onboard LED
  forBlock['pico_onboard_led'] = (b, g) => {
    g.usePicozero('pico_led');
    g.usesOnboardLed = true;
    return `pico_led.${b.getFieldValue('STATE') === 'off' ? 'off' : 'on'}()\n`;
  };
  forBlock['pico_onboard_led_toggle'] = (_b, g) => {
    g.usePicozero('pico_led');
    g.usesOnboardLed = true;
    return 'pico_led.toggle()\n';
  };
  forBlock['pico_onboard_led_blink'] = (b, g) => {
    g.usePicozero('pico_led');
    g.usesOnboardLed = true;
    return `pico_led.blink(on_time=${g.seconds(b, 'ON', '0.5')}, off_time=${g.seconds(b, 'OFF', '0.5')}, n=${g.count(b, 'TIMES')}, wait=True)\n`;
  };
  forBlock['pico_onboard_led_is_on'] = (_b, g) => {
    g.usePicozero('pico_led');
    return ['pico_led.is_active', Order.MEMBER];
  };

  // Do: components
  forBlock['pico_output_onoff'] = (b, g) =>
    `${g.componentName(b)}.${b.getFieldValue('STATE') === 'off' ? 'off' : 'on'}()\n`;
  forBlock['pico_output_toggle'] = (b, g) => `${g.componentName(b)}.toggle()\n`;
  forBlock['pico_output_is_on'] = (b, g) => [`${g.componentName(b)}.is_active`, Order.MEMBER];
  forBlock['pico_output_blink'] = (b, g) =>
    `${g.componentName(b)}.blink(on_time=${g.seconds(b, 'ON', '0.5')}, off_time=${g.seconds(b, 'OFF', '0.5')}, n=${g.count(b, 'TIMES')}, wait=True)\n`;
  forBlock['pico_output_keep_blinking'] = (b, g) =>
    `${g.componentName(b)}.blink(on_time=${g.seconds(b, 'ON', '0.5')}, off_time=${g.seconds(b, 'OFF', '0.5')})\n`;
  forBlock['pico_led_brightness'] = (b, g) => `${g.componentName(b)}.brightness = ${g.fraction(b, 'LEVEL')}\n`;
  forBlock['pico_led_pulse'] = (b, g) =>
    `${g.componentName(b)}.pulse(fade_in_time=${g.seconds(b, 'IN')}, fade_out_time=${g.seconds(b, 'OUT')})\n`;
  forBlock['pico_rgb_colour'] = (b, g) => {
    const fn = g.provideFunction_(
    'rgb_value',
    `def ${g.FUNCTION_NAME_PLACEHOLDER_}(colour, brightness):
  # Turn a colour like '#ff8000' and a brightness in % into LED levels from 0 to 1.
  level = max(0, min(100, brightness)) / 100
  return tuple(int(colour[i:i + 2], 16) / 255 * level for i in (1, 3, 5))
`,
    );
    const colour = g.valueToCode(b, 'COLOUR', Order.NONE) || "'#ffffff'";
    const level = g.number(b, 'LEVEL', '100');
    return `${g.componentName(b)}.value = ${fn}(${colour}, ${level})\n`;
  };
  forBlock['pico_buzzer_beep'] = (b, g) =>
    `${g.componentName(b)}.beep(on_time=${g.seconds(b, 'ON', '0.5')}, off_time=${g.seconds(b, 'OFF', '0.5')}, n=${g.count(b, 'TIMES')}, wait=True)\n`;
  forBlock['pico_buzzer_volume'] = (b, g) => `${g.componentName(b)}.volume = ${g.fraction(b, 'LEVEL')}\n`;
  forBlock['pico_speaker_note'] = (b, g) =>
    `${g.componentName(b)}.play(${g.quote_(b.getFieldValue('NOTE'))}, ${g.seconds(b, 'SECONDS')}, volume=${g.fraction(b, 'VOLUME')})\n`;
  forBlock['pico_speaker_freq'] = (b, g) => {
    let freq = g.number(b, 'FREQ', '440');
    // picozero treats numbers up to 128 as MIDI notes, so keep to real frequencies.
    freq = isLiteral(freq) ? pyNumber(Math.max(131, Number(freq))) : `max(131, ${freq})`;
    return `${g.componentName(b)}.play(${freq}, ${g.seconds(b, 'SECONDS')}, volume=${g.fraction(b, 'VOLUME')})\n`;
  };
  forBlock['pico_speaker_stop'] = (b, g) => `${g.componentName(b)}.off()\n`;
  forBlock['pico_servo_preset'] = (b, g) => {
    const pos = b.getFieldValue('POSITION');
    return `${g.componentName(b)}.${pos === 'min' ? 'min' : pos === 'max' ? 'max' : 'mid'}()\n`;
  };
  forBlock['pico_servo_position'] = (b, g) => `${g.componentName(b)}.value = ${g.fraction(b, 'LEVEL', '50')}\n`;
  forBlock['pico_servo_release'] = (b, g) => `${g.componentName(b)}.off()\n`;
  forBlock['pico_pwm_value'] = (b, g) => `${g.componentName(b)}.value = ${g.fraction(b, 'LEVEL')}\n`;

  // Do: OLED display. Drawing changes a picture kept in the Pico's memory;
  // show() sends it to the display. Every block calls show() itself, so
  // there is no separate "update the display" step to forget.
  const shown = (b: Blockly.Block, g: MicroPythonGenerator, call: string) => {
    const name = g.componentName(b);
    return `${name}.${call}\n${name}.show()\n`;
  };
  forBlock['pico_display_text'] = (b, g) => {
    const text = g.valueToCode(b, 'TEXT', Order.NONE) || "''";
    return `${showTextHelper(g)}(${g.componentName(b)}, ${text}, ${g.number(b, 'LINE', '1')})\n`;
  };
  forBlock['pico_display_number'] = (b, g) =>
    `${bigNumberHelper(g)}(${g.componentName(b)}, ${g.number(b, 'NUMBER', '0')})\n`;
  forBlock['pico_display_clear'] = (b, g) => shown(b, g, 'fill(0)');
  forBlock['pico_display_pixel'] = (b, g) => shown(b, g, `pixel(${g.pixels(b, 'X')}, ${g.pixels(b, 'Y')}, 1)`);
  forBlock['pico_display_line'] = (b, g) =>
    shown(b, g, `line(${g.pixels(b, 'X1')}, ${g.pixels(b, 'Y1')}, ${g.pixels(b, 'X2')}, ${g.pixels(b, 'Y2')}, 1)`);
  forBlock['pico_display_rect'] = (b, g) => {
    const box = ['X', 'Y', 'WIDTH', 'HEIGHT'].map((input) => g.pixels(b, input)).join(', ');
    return shown(b, g, `${b.getFieldValue('FILL') === 'filled' ? 'fill_rect' : 'rect'}(${box}, 1)`);
  };
  forBlock['pico_display_circle'] = (b, g) => {
    // framebuf draws circles as ellipses with the same width and height.
    // A worked-out radius is stored first so it is only worked out once.
    let radius = g.pixels(b, 'RADIUS');
    let first = '';
    if (!isLiteral(radius)) {
      first = `${g.radiusVariable()} = ${radius}\n`;
      radius = g.radiusVariable();
    }
    const fill = b.getFieldValue('FILL') === 'filled' ? ', True' : '';
    return first + shown(b, g, `ellipse(${g.pixels(b, 'X')}, ${g.pixels(b, 'Y')}, ${radius}, ${radius}, 1${fill})`);
  };

  // Standard blocks that need MicroPython-compatible code (BLK 09).
  forBlock['text_changeCase'] = (b, g) => {
    const text = g.valueToCode(b, 'TEXT', Order.MEMBER) || "''";
    switch (b.getFieldValue('CASE')) {
      case 'LOWERCASE':
        return [`${text}.lower()`, Order.FUNCTION_CALL];
      case 'TITLECASE': {
        // MicroPython strings have no title() method.
        const fn = g.provideFunction_(
      'title_case',
      `def ${g.FUNCTION_NAME_PLACEHOLDER_}(text):
  # Capitalise the first letter of each word (MicroPython has no str.title).
  words = str(text).split(' ')
  return ' '.join(w[:1].upper() + w[1:].lower() for w in words)
`,
        );
        return [`${fn}(${g.valueToCode(b, 'TEXT', Order.NONE) || "''"})`, Order.FUNCTION_CALL];
      }
      default:
        return [`${text}.upper()`, Order.FUNCTION_CALL];
    }
  };
  forBlock['text_reverse'] = (b, g) => {
    // MicroPython strings cannot be sliced with a step, so [::-1] fails.
    const text = g.valueToCode(b, 'TEXT', Order.NONE) || "''";
    return [`''.join(reversed(${text}))`, Order.FUNCTION_CALL];
  };
  forBlock['text_prompt_ext'] = forBlock['text_prompt'] = (b, g) => {
    // Blockly wraps input() in a text_prompt() helper that tries Python 2's
    // raw_input() first. MicroPython only has input(), so call it directly.
    const question = b.getField('TEXT') ? g.quote_(b.getFieldValue('TEXT')) : g.valueToCode(b, 'TEXT', Order.NONE) || "''";
    const code = `input(${question})`;
    return [b.getFieldValue('TYPE') === 'NUMBER' ? `float(${code})` : code, Order.FUNCTION_CALL];
  };
}

function distanceHelpers(g: MicroPythonGenerator): { cm: string; valid: string } {
  const cm = g.provideFunction_(
  'distance_cm',
  `def ${g.FUNCTION_NAME_PLACEHOLDER_}(sensor):
  # Measure the distance in cm. Gives None if no echo came back, which is not the same as 0.
  d = sensor.distance
  sensor.last_cm = None if d is None else round(d * 100, 1)
  return sensor.last_cm
`,
  );
  const valid = g.provideFunction_(
  'got_reading',
  `def ${g.FUNCTION_NAME_PLACEHOLDER_}(sensor):
  # True if the last distance measurement worked.
  return getattr(sensor, 'last_cm', None) is not None
`,
  );
  return { cm, valid };
}

/**
 * The Teachable Machine model's class (see src/teachable/protocol.ts). It
 * prints a numbered question and reads the IDE's one-line answer with
 * sys.stdin.readline(), which does not echo it to the console. The setup
 * line makes one, so it goes before the components (setupHelpers).
 *
 * A label and a confidence read one after the other come from the same
 * answer, so "label = thumbs up and confidence > 80" never mixes two
 * predictions. Their age is counted from when the answer came (or the wait
 * gave up), not from the question, so a slow answer still pairs up.
 * poll() gives up after a second, so without the IDE (after Install to run
 * on power up) the program keeps going and sees no label rather than
 * freezing. MicroPython turns the \r that ends a line typed in the console
 * into \n, so typed text arrives as a line of its own and ask() skips it:
 * text typed before the model is read does not reach input().
 */
function teachableHelper(g: MicroPythonGenerator): string {
  g.useImport('import select');
  g.useImport('import sys');
  g.useImport('from time import ticks_diff, ticks_ms');
  g.setupHelpers.add('TeachableMachine');
  return g.provideFunction_(
  'TeachableMachine',
  `class ${g.FUNCTION_NAME_PLACEHOLDER_}:
  # Asks Pico Web IDE what its Teachable Machine model sees through the
  # computer's camera. This only works while the IDE runs the program.
  # Without it, the label is '' and the confidence is 0.
  def __init__(self):
    self.poll = select.poll()
    self.poll.register(sys.stdin, select.POLLIN)
    self.question = 0
    self.asked = None
    self.answer = ('', 0)
    self.pair = None

  def ask(self):
    self.question += 1
    self.answer = ('', 0)
    print('\\x1e?tm', self.question)
    # Wait up to a second for the answer to this question. Skip any
    # other line, such as a late answer to an earlier question.
    while self.poll.poll(1000):
      reply = sys.stdin.readline().rstrip('\\r\\n').split(' ', 2)
      if len(reply) == 3 and reply[0] == str(self.question):
        try:
          self.answer = (reply[2], max(0, min(100, int(reply[1]))))
        except ValueError:
          pass
        break
    self.asked = ticks_ms()

  def read(self, part):
    # A label and then a confidence (or a confidence and then a label)
    # share one answer. Otherwise ask again, at most 10 times a second.
    age = 0 if self.asked is None else ticks_diff(ticks_ms(), self.asked)
    if self.asked is None or age > 1000 or (part != self.pair and age >= 100):
      self.ask()
    self.pair = None if part == self.pair else 1 - part
    return self.answer[part]

  def label(self):
    return self.read(0)

  def confidence(self):
    return self.read(1)
`,
  );
}

// OLED display helpers. Each is only added to programs that use it.

function showTextHelper(g: MicroPythonGenerator): string {
  return g.provideFunction_(
  'show_text',
  `def ${g.FUNCTION_NAME_PLACEHOLDER_}(display, text, line):
  # Show text on one line of the display, in place of what was there.
  # Line 1 is at the top. Each line is 8 pixels high and fits 16 characters.
  y = (int(line) - 1) * 8
  display.fill_rect(0, y, display.width, 8, 0)
  display.text(str(text), 0, y, 1)
  display.show()
`,
  );
}

function bigNumberHelper(g: MicroPythonGenerator): string {
  g.useImport('import framebuf');
  return g.provideFunction_(
  'show_big_number',
  `def ${g.FUNCTION_NAME_PLACEHOLDER_}(display, number):
  # Clear the display and show a number as big as it fits, in the middle.
  # Decimals are rounded to 2 places.
  if isinstance(number, float):
    number = round(number, 2)
  text = str(number)
  width = len(text) * 8
  # Write the number in the small 8-pixel font (one byte holds a column of
  # 8 pixels), then copy each of its pixels to the display as a square.
  small = framebuf.FrameBuffer(bytearray(width), width, 8, framebuf.MONO_VLSB)
  small.text(text, 0, 0, 1)
  size = max(1, min(display.width // width, display.height // 8))
  left = (display.width - width * size) // 2
  top = (display.height - 8 * size) // 2
  display.fill(0)
  for x in range(width):
    for y in range(8):
      if small.pixel(x, y):
        display.fill_rect(left + x * size, top + y * size, size, size, 1)
  display.show()
`,
  );
}

function clearDisplayHelper(g: MicroPythonGenerator): string {
  return g.provideFunction_(
  'clear_display',
  `def ${g.FUNCTION_NAME_PLACEHOLDER_}(display):
  # Clear the display when the program ends or is stopped. If the display is
  # not answering, carry on so the other components are still switched off.
  try:
    display.fill(0)
    display.show()
  except OSError:
    pass
`,
  );
}

export const microPythonGenerator = new MicroPythonGenerator();

/** Generate the program for a workspace. */
export function generateProgram(workspace: Blockly.Workspace): GeneratedProgram {
  return microPythonGenerator.generateFor(workspace);
}

