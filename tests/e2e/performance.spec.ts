/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Performance targets (QUAL 01, AT 12) with a 500-block program, measured in
// Chrome on this computer. The dev server is used, so production is faster.
import { test, expect } from '@playwright/test';
import { zipSync, strToU8 } from 'fflate';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

function bigProject(): string {
  // 250 print blocks, each with a text block: 501 blocks with the start block.
  let next: Record<string, unknown> | undefined;
  for (let i = 249; i >= 0; i--) {
    next = { block: { type: 'text_print', inputs: { TEXT: { block: { type: 'text', fields: { TEXT: `line ${i}` } } } }, ...(next ? { next } : {}) } };
  }
  const blocks = { blocks: { languageVersion: 0, blocks: [{ type: 'pico_start', id: 'start', x: 40, y: 40, inputs: { DO: next } }] } };
  const meta = { format: 1, name: 'Five hundred blocks', mode: 'blocks', entry: 'main.py', board: 'pico', blockset: 1, dependencies: [] };
  const file = join(tmpdir(), 'five-hundred.pico.zip');
  writeFileSync(file, zipSync({ 'project.json': strToU8(JSON.stringify(meta)), 'blocks.json': strToU8(JSON.stringify(blocks)) }));
  return file;
}

test('500 blocks: interactions, regeneration and autosave meet the targets', async ({ page }) => {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.project-button').click();
  await page.getByRole('menuitem', { name: 'Import from a file…' }).click();
  await (await chooser).setFiles(bigProject());
  await expect(page.locator('.project-button')).toContainText('Five hundred blocks');
  await expect(page.locator('.preview')).toContainText("print('line 0')");

  const results = await page.evaluate(async () => {
    // These modules are the ones the running app uses (same dev-server URLs).
    const load = (path: string) => import(/* @vite-ignore */ path);
    type Block = { type: string; setFieldValue(v: string, f: string): void };
    type Ws = { getAllBlocks(o: boolean): Block[]; getBlockById(id: string): unknown };
    const { activeWorkspace } = (await load('/src/blocks/active.ts')) as { activeWorkspace: { value: Ws } };
    const { generateProgram } = (await load('/src/blocks/generator.ts')) as { generateProgram(ws: Ws): unknown };
    const ws = activeWorkspace.value;
    const count = ws.getAllBlocks(false).length;
    // Regeneration time.
    let t = performance.now();
    generateProgram(ws);
    const regenerate = performance.now() - t;
    // An interaction: change a field and let Blockly re-render.
    const text = ws.getAllBlocks(false).find((b) => b.type === 'text')!;
    t = performance.now();
    text.setFieldValue('changed by the test', 'TEXT');
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const edit = performance.now() - t;
    // Moving the whole program.
    const start = ws.getBlockById('start')!;
    t = performance.now();
    (start as unknown as { moveBy(x: number, y: number): void }).moveBy(30, 20);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const move = performance.now() - t;
    return { count, regenerate, edit, move };
  });
  console.log('performance', results);
  expect(results.count).toBeGreaterThanOrEqual(500);
  expect(results.regenerate).toBeLessThan(1000);
  expect(results.edit).toBeLessThan(200);
  expect(results.move).toBeLessThan(200);

  // The preview and the saved state follow within the targets.
  const t0 = Date.now();
  await expect(page.locator('.preview')).toContainText("print('changed by the test')", { timeout: 1000 + 200 });
  const previewMs = Date.now() - t0;
  await expect(page.locator('.statusbar')).toContainText('Saved in this browser', { timeout: 2000 });
  console.log('preview updated after', previewMs, 'ms');
});
