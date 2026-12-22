/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly/core';
import { registerBlocks } from '../../src/blocks/register';
import { buildToolbox, flyoutContents } from '../../src/blocks/workspace';
import { generateProgram } from '../../src/blocks/generator';
import { COMPONENT_TYPES } from '../../src/blocks/components';
import msgs from '../../src/i18n/blocks/en.json';

beforeAll(() => registerBlocks(msgs as Record<string, string>));

type Item = { kind: string; type?: string; toolboxitemid?: string; contents?: Item[]; custom?: string; expanded?: boolean };

const top = () => (buildToolbox() as unknown as { contents: Item[] }).contents;
const ids = (items: Item[]) => items.filter((i) => i.kind === 'category').map((i) => i.toolboxitemid);
const blocks = (items: Item[] = []) => items.filter((i) => i.kind === 'block').map((i) => i.type!);

/** A workspace with one of every component, each set up. */
function everyComponent(): Blockly.Workspace {
  const ws = new Blockly.Workspace();
  for (const type of COMPONENT_TYPES) {
    const v = ws.getVariableMap().createVariable(type.id, type.varType);
    const fields: Record<string, unknown> = { COMPONENT: { id: v.getId() } };
    type.pins.forEach((p, i) => (fields[p.field] = String(p.preferred?.[0] ?? i)));
    Blockly.serialization.blocks.append({ type: type.setupBlock, fields } as never, ws);
  }
  return ws;
}

describe('Toolbox (BLK 01, D 11)', () => {
  test('Detect, Decide and Do come first, then Functions after a divider', () => {
    const items = top();
    expect(items.map((i) => i.toolboxitemid ?? i.kind)).toEqual(['detect', 'decide', 'do', 'sep', 'functions']);
  });

  test("Decide is open, shows Logic's blocks, and holds the familiar categories", () => {
    const decide = top().find((i) => i.toolboxitemid === 'decide')!;
    expect(decide.expanded).toBe(true);
    expect(blocks(decide.contents)).toEqual(['controls_if', 'controls_if', 'logic_compare', 'logic_operation', 'logic_negate', 'logic_boolean', 'logic_ternary', 'logic_null']);
    expect(ids(decide.contents!)).toEqual(['loops', 'variables', 'math', 'text', 'lists', 'colour']);
  });

  test('asking is in Detect and printing in Do, with their colours', () => {
    const ws = new Blockly.Workspace();
    expect(blocks(flyoutContents(ws, 'detect') as Item[])).toContain('text_prompt_ext');
    expect(blocks(flyoutContents(ws, 'do') as Item[])).toContain('text_print');
    expect(ws.newBlock('text_prompt_ext').getStyleName()).toBe('detect_blocks');
    expect(ws.newBlock('text_print').getStyleName()).toBe('do_blocks');
  });

  test('the ask block reads like Scratch and saves as before', () => {
    const ws = new Blockly.Workspace();
    const ask = ws.newBlock('text_prompt_ext');
    expect(ask.inputList.flatMap((input) => input.fieldRow.map((field) => field.getText()))).toEqual(['ask', 'and wait for', 'text']);
    ask.setFieldValue('NUMBER', 'TYPE');
    expect(ask.outputConnection!.getCheck()).toEqual(['Number']);
    expect(ask.inputList.at(-1)!.fieldRow.at(-1)!.getText()).toBe('a number');
    // The same field name and value as Blockly's own block, so old projects load.
    expect(Blockly.serialization.blocks.save(ask)).toMatchObject({ type: 'text_prompt_ext', fields: { TYPE: 'NUMBER' } });
    // And the Python asks with plain input().
    const question = { block: { type: 'text_prompt_ext', fields: { TYPE: 'NUMBER' }, inputs: { TEXT: { shadow: { type: 'text', fields: { TEXT: 'How old are you?' } } } } } };
    const start = { type: 'pico_start', x: 0, y: 0, inputs: { DO: { block: { type: 'text_print', inputs: { TEXT: question } } } } };
    const program = new Blockly.Workspace();
    Blockly.serialization.workspaces.load({ blocks: { languageVersion: 0, blocks: [start] } } as never, program);
    expect(generateProgram(program).code).toContain("print(float(input('How old are you?')))");
  });

  test('Detect offers motion and light sensors, and their blocks once added', () => {
    const empty = flyoutContents(new Blockly.Workspace(), 'detect') as (Item & { text?: string })[];
    expect(empty.filter((i) => i.kind === 'button').map((i) => i.text)).toEqual(
      expect.arrayContaining(['Add a motion sensor…', 'Add a light sensor…']),
    );
    expect(blocks(flyoutContents(everyComponent(), 'detect') as Item[])).toEqual(
      expect.arrayContaining(['pico_event_motion', 'pico_motion_is', 'pico_light_level']),
    );
  });

  test('key blocks are in Detect and keyboard blocks in Do, under the computer', () => {
    const ws = new Blockly.Workspace();
    expect(blocks(flyoutContents(ws, 'detect') as Item[])).toEqual(expect.arrayContaining(['pico_event_key', 'pico_key_pressed']));
    const doItems = flyoutContents(ws, 'do') as (Item & { text?: string })[];
    const label = doItems.findIndex((i) => i.kind === 'label' && i.text === 'Act as a keyboard');
    expect(label).toBeGreaterThan(0);
    expect(blocks(doItems.slice(label))).toEqual(
      expect.arrayContaining(['pico_keyboard_type', 'pico_keyboard_press', 'pico_keyboard_shortcut', 'pico_keyboard_hold', 'pico_keyboard_release', 'pico_keyboard_release_all']),
    );
    expect(ws.newBlock('pico_key_pressed').getStyleName()).toBe('detect_blocks');
    expect(ws.newBlock('pico_keyboard_type').getStyleName()).toBe('do_blocks');
  });

  test('each block is in one category only', () => {
    const ws = everyComponent();
    const where = new Map<string, Set<string>>();
    const add = (category: string, types: string[]) => types.forEach((t) => where.set(t, (where.get(t) ?? new Set()).add(category)));
    const walk = (items: Item[]) => {
      for (const item of items) {
        if (item.kind !== 'category') continue;
        add(item.toolboxitemid!, blocks(item.contents));
        if (item.contents) walk(item.contents);
      }
    };
    walk(top());
    add('detect', blocks(flyoutContents(ws, 'detect') as Item[]));
    add('do', blocks(flyoutContents(ws, 'do') as Item[]));
    const inMoreThanOne = [...where].filter(([, categories]) => categories.size > 1).map(([type]) => type);
    expect(inMoreThanOne).toEqual([]);
    expect(where.size).toBeGreaterThan(80);
  });
});
