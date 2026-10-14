/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, test } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { exportProject, importProject, ImportError, isSafeArchivePath } from '../../src/project/archive';
import { createProject, PROJECT_FORMAT_VERSION } from '../../src/project/model';

const meta = (over: Record<string, unknown> = {}) =>
  strToU8(JSON.stringify({ format: 1, name: 'T', mode: 'python', entry: 'main.py', board: 'pico', dependencies: [], ...over }));

function importError(name: string, data: Uint8Array): ImportError {
  try {
    importProject(name, data);
  } catch (err) {
    if (err instanceof ImportError) return err;
    throw err;
  }
  throw new Error('expected an ImportError');
}

describe('project archives (PROJ 01, PROJ 03, QUAL 04)', () => {
  test('round trip keeps files, blocks, board, versions and dependencies', () => {
    const p = createProject({ name: 'Round trip', mode: 'blocks', blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'pico_start' }] } } });
    p.board = 'pico_w';
    p.dependencies = [{ name: 'picozero', version: '0.6.1' }];
    p.components = [{ name: 'led1', type: 'led', pins: { pin: 15 } }];
    const zip = exportProject(p, [{ path: 'main.py', content: 'print(1)\n' }]);
    const { project, warnings } = importProject('round.pico.zip', zip);
    expect(warnings).toEqual([]);
    expect(project.id).not.toBe(p.id);
    expect(project.name).toBe('Round trip');
    expect(project.mode).toBe('blocks');
    expect(project.board).toBe('pico_w');
    expect(project.blocks).toEqual(p.blocks);
    expect(project.dependencies).toEqual(p.dependencies);
    expect(project.components).toEqual(p.components);
    // The generated main.py is exported for use without the IDE but not imported as a source file.
    expect(project.files).toEqual([]);
  });

  test('Python projects keep all files and the entry point', () => {
    const p = createProject({ name: 'Py', mode: 'python', files: [{ path: 'main.py', content: 'import helper\n' }, { path: 'helper.py', content: 'x = 1\n' }, { path: 'data/levels.txt', content: '1,2\n' }] });
    const { project } = importProject('py.zip', exportProject(p));
    expect(project.files.map((f) => f.path)).toEqual(['data/levels.txt', 'helper.py', 'main.py']);
    expect(project.entry).toBe('main.py');
  });

  test('a single .py file becomes a Python project', () => {
    const { project } = importProject('blink.py', strToU8('print("hi")\n'));
    expect(project.mode).toBe('python');
    expect(project.name).toBe('blink');
    expect(project.files[0]).toEqual({ path: 'main.py', content: 'print("hi")\n' });
  });

  test('a project re-zipped inside a folder is accepted', () => {
    const zip = zipSync({ 'My project/project.json': meta(), 'My project/main.py': strToU8('x = 1\n') });
    expect(importProject('x.zip', zip).project.files[0].path).toBe('main.py');
  });

  test('path traversal and absolute paths are rejected', () => {
    for (const bad of ['../evil.py', '/etc/passwd', 'a/../../b.py', 'C:/x.py', 'a\\b.py']) expect(isSafeArchivePath(bad)).toBe(false);
    const zip = zipSync({ 'project.json': meta(), '../evil.py': strToU8('x') });
    expect(importError('evil.zip', zip).code).toBe('unsafe-path');
  });

  test('archives that expand too much are rejected', () => {
    const big = new Uint8Array(3 * 1024 * 1024); // compresses to almost nothing
    const zip = zipSync({ 'project.json': meta(), 'big.txt': big });
    expect(importError('bomb.zip', zip).code).toBe('too-large');
  });

  test('too many files are rejected', () => {
    const files: Record<string, Uint8Array> = { 'project.json': meta() };
    for (let i = 0; i < 250; i++) files[`f${i}.py`] = strToU8('x');
    expect(importError('many.zip', zipSync(files)).code).toBe('too-large');
  });

  test('newer formats and newer blocks are refused without changing anything', () => {
    const newer = zipSync({ 'project.json': meta({ format: PROJECT_FORMAT_VERSION + 1 }) });
    const e1 = importError('newer.zip', newer);
    expect(e1.code).toBe('newer-format');
    expect(e1.params).toEqual({ found: 2, supported: 1 });
    const blocks = zipSync({ 'project.json': meta({ mode: 'blocks', blockset: 99 }), 'blocks.json': strToU8('{}') });
    expect(importError('blocks.zip', blocks).code).toBe('newer-blocks');
  });

  test('files of other types are skipped with a warning', () => {
    const zip = zipSync({ 'project.json': meta(), 'main.py': strToU8('x\n'), 'run.exe': new Uint8Array([1, 2]), 'notes.md': strToU8('hi') });
    const { project, warnings } = importProject('mixed.zip', zip);
    expect(project.files.map((f) => f.path).sort()).toEqual(['main.py', 'notes.md']);
    expect(warnings.map((w) => w.key)).toEqual(['import.warn.skippedFile']);
  });

  test('non-zip and non-project files are refused', () => {
    expect(importError('x.zip', strToU8('not a zip')).code).toBe('not-a-project');
    expect(importError('x.zip', zipSync({ 'readme.txt': strToU8('hi') })).code).toBe('not-a-project');
    expect(importError('x.zip', zipSync({ 'project.json': strToU8('{oops') })).code).toBe('bad-metadata');
  });

  test('unknown boards fall back to Pico with a warning', () => {
    const { project, warnings } = importProject('b.zip', zipSync({ 'project.json': meta({ board: 'esp32' }), 'main.py': strToU8('') }));
    expect(project.board).toBe('pico');
    expect(warnings[0].key).toBe('import.warn.unknownBoard');
  });
});
