/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Library install, rejection, removal and repair on a real Pico (AT 04, AT 05, PKG 06/07).
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as Blockly from 'blockly/core';
import { registerBlocks } from '../../src/blocks/register';
import { generateProgram } from '../../src/blocks/generator';
import { explain, parseTraceback, projectFrame } from '../../src/app/errors';
import msgs from '../../src/i18n/blocks/en.json';
import { NodeSerialChannel, picoPortPath } from './node-channel';
import { ConnectionManager } from '../../src/transport/connection';
import { validateCatalogue, type CatalogueEntry } from '../../src/packages/catalogue';
import {
  executeInstall,
  executeRemove,
  isRejection,
  planContext,
  planInstall,
  planRemove,
  readManifest,
  scanPackages,
  type InstallPlan,
} from '../../src/packages/installer';

const port = picoPortPath();
const root = join(process.cwd(), 'public');
const catalogue = validateCatalogue(JSON.parse(readFileSync(join(root, 'libraries/catalogue.json'), 'utf8')));
const entry = (id: string) => catalogue.packages.find((p) => p.id === id)!;
const bundled = async (e: CatalogueEntry) =>
  new Map(e.files.map((f) => [f.to, new Uint8Array(readFileSync(join(root, e.assetBase!, f.to.slice(1))))]));
let out = '';
const mgr = new ConnectionManager({ write: (t) => (out += t) });

async function install(id: string): Promise<InstallPlan> {
  return mgr.exclusive('install', async (ctx) => {
    const pc = await planContext(ctx.fs, catalogue, ctx.board, 'pico');
    const plan = planInstall(entry(id), pc);
    if (isRejection(plan)) throw new Error(JSON.stringify(plan));
    await executeInstall(ctx.fs, plan, bundled);
    return plan;
  });
}

describe.skipIf(!port)('libraries on the Pico', () => {
  beforeAll(async () => {
    await mgr.connect(() => NodeSerialChannel.open(port!));
  });
  afterAll(async () => {
    await mgr.disconnect();
  });

  test('incompatible package is rejected before anything is written', async () => {
    await mgr.exclusive('check', async (ctx) => {
      const before = await ctx.fs.hashMany(['/lib/.pico-ide-packages.json', '/lib/ide_test_incompatible.py']);
      const pc = await planContext(ctx.fs, catalogue, ctx.board, 'pico');
      const plan = planInstall(entry('ide-test-incompatible'), pc);
      expect(isRejection(plan)).toBe(true);
      expect((plan as { key: string }).key).toBe('lib.reject.firmware');
      const after = await ctx.fs.hashMany(['/lib/.pico-ide-packages.json', '/lib/ide_test_incompatible.py']);
      expect(after).toEqual(before);
    });
  });

  test('install picozero and ssd1306, then scan reports them installed', async () => {
    const t = Date.now();
    await install('picozero');
    await install('micropython-ssd1306');
    console.log(`installed in ${Date.now() - t} ms`);
    const states = await mgr.exclusive('scan', async (ctx) => scanPackages(ctx.fs, catalogue, await readManifest(ctx.fs)));
    expect(states.find((s) => s.id === 'picozero')?.status).toBe('installed');
    expect(states.find((s) => s.id === 'micropython-ssd1306')?.status).toBe('installed');
    expect(states.find((s) => s.id === 'micropython-mcp9808')?.status).toBe('not-installed');
  });

  test('reinstalling writes nothing new', async () => {
    const plan = await install('picozero');
    expect(plan.bytesToWrite).toBe(0);
  });

  test('picozero example runs', async () => {
    out = '';
    const r = await mgr.runProgram(entry('picozero').example, async () => undefined);
    expect(r.ending, r.traceback).toBe('finished');
    expect(out).toMatch(/Chip temperature: \d+(\.\d)? C/);
  });

  test('ssd1306 imports; without a display the example reports a missing device', async () => {
    out = '';
    const r1 = await mgr.runProgram('import ssd1306\nprint(ssd1306.SSD1306_I2C.__name__)', async () => undefined);
    expect(r1.ending, r1.traceback).toBe('finished');
    const r2 = await mgr.runProgram(entry('micropython-ssd1306').example, async () => undefined);
    // No display attached here: nothing answers, so I2C reports EIO (errno 5).
    if (r2.ending === 'error') expect(r2.traceback).toMatch(/OSError/);
  });

  test('display blocks without a display: the I2C error is explained and points at the setup block', async () => {
    registerBlocks(msgs as Record<string, string>);
    const ws = new Blockly.Workspace();
    const D = { COMPONENT: { id: 'd' } };
    Blockly.serialization.workspaces.load(
      {
        variables: [{ name: 'oled', id: 'd', type: 'pico_display' }],
        blocks: {
          languageVersion: 0,
          blocks: [
            { type: 'pico_setup_display', id: 'setup', x: 0, y: 0, fields: { ...D, SDA: '0', SCL: '1', SIZE: '128x64', ADDRESS: '0x3C' } },
            {
              type: 'pico_start',
              x: 0,
              y: 100,
              inputs: { DO: { block: { type: 'pico_display_text', fields: D, inputs: { TEXT: { shadow: { type: 'text', fields: { TEXT: 'Hello' } } }, LINE: { shadow: { type: 'math_number', fields: { NUM: 1 } } } } } } },
            },
          ],
        },
      } as never,
      ws,
    );
    const program = generateProgram(ws);
    const r = await mgr.runProgram(program.code, async () => undefined);
    ws.dispose();
    expect(r.ending, r.traceback).toBe('error');
    const tb = parseTraceback(r.traceback, 'main.py');
    console.log(`no display: ${tb.message}`);
    expect(tb.message).toMatch(/^OSError: \[Errno (5|110)\]/);
    expect(tb.frames.some((f) => f.raw === '/lib/ssd1306.py')).toBe(true);
    expect(explain(tb, (m) => (m === 'ssd1306' ? 'micropython-ssd1306' : null), [])?.key).toBe('explain.displayWiring');
    expect(program.lineBlocks[projectFrame(tb)!.line - 1]).toBe('setup');
  });

  test('remove ssd1306 removes only its own files', async () => {
    await mgr.exclusive('remove', async (ctx) => {
      const plan = await planRemove(ctx.fs, catalogue, 'micropython-ssd1306');
      expect(plan?.remove).toEqual(['/lib/ssd1306.py']);
      await executeRemove(ctx.fs, plan!);
      expect(await ctx.fs.stat('/lib/ssd1306.py')).toBeNull();
      expect(await ctx.fs.stat('/lib/picozero/picozero.py')).not.toBeNull();
      const manifest = await readManifest(ctx.fs);
      expect(Object.keys(manifest.packages)).toEqual(['picozero']);
    });
  });

  test('modified files are detected', async () => {
    await mgr.exclusive('modify', async (ctx) => {
      const original = await ctx.fs.read('/lib/picozero/__init__.py');
      await ctx.fs.write('/lib/picozero/__init__.py', new TextEncoder().encode('# changed\n'));
      const states = await scanPackages(ctx.fs, catalogue, await readManifest(ctx.fs));
      expect(states.find((s) => s.id === 'picozero')?.status).toBe('modified');
      await ctx.fs.write('/lib/picozero/__init__.py', original);
    });
  });
});
