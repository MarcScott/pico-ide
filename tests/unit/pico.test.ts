/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Projects saved on the Pico: names, what saving does, the power-up launcher
// and status (FILE 03, FILE 04, RUN 03). The board side is covered by AT 19.
import { describe, expect, test } from 'vitest';
import { strFromU8, strToU8 } from 'fflate';
import { importFolder, projectEntries, ImportError } from '../../src/project/archive';
import { createProject } from '../../src/project/model';
import {
  PICO_NAME_MAX,
  checkPicoName,
  defaultPicoName,
  filesToOpen,
  makeLauncher,
  parsePicoMeta,
  picoStatusOf,
  planSave,
  readLauncher,
  samePicoName,
  staleFiles,
  startupState,
  suggestPicoName,
  type PicoEntry,
  type PicoProjectsScan,
} from '../../src/project/pico';

/** A folder in /projects as the scan reports it. */
function folder(name: string, meta: { id?: string | null; mode?: 'blocks' | 'python'; files?: string[]; generated?: string[]; updatedAt?: string } | null): PicoEntry {
  return {
    name,
    path: `/projects/${name}`,
    isDir: true,
    meta: meta && {
      id: meta.id ?? null,
      name,
      mode: meta.mode ?? 'python',
      entry: 'main.py',
      updatedAt: meta.updatedAt ?? null,
      files: meta.files ?? ['main.py'],
      generated: meta.generated ?? [],
      dependencies: [],
    },
  };
}

describe('names on the Pico', () => {
  test('letters in any language, numbers, spaces, dashes and underscores are allowed', () => {
    expect(checkPicoName('Traffic lights')).toBeNull();
    expect(checkPicoName('robot_2-final')).toBeNull();
    expect(checkPicoName('Café ñandú')).toBeNull();
    expect(checkPicoName('إشارة المرور')).toBeNull();
  });

  test('empty, too long and unsafe names are refused', () => {
    expect(checkPicoName('   ')).toBe('required');
    expect(checkPicoName('x'.repeat(PICO_NAME_MAX + 1))).toBe('too-long');
    expect(checkPicoName('a/b')).toBe('chars');
    expect(checkPicoName('..')).toBe('chars');
    expect(checkPicoName('.hidden')).toBe('chars');
    expect(checkPicoName('what?')).toBe('chars');
  });

  test('the suggestion is made from the project name and is always usable or empty', () => {
    expect(suggestPicoName('Traffic lights!')).toBe('Traffic lights');
    expect(suggestPicoName('Robot (Python)')).toBe('Robot Python');
    expect(suggestPicoName('???')).toBe('');
    const long = suggestPicoName('A'.repeat(100));
    expect(checkPicoName(long)).toBeNull();
  });

  test('names that differ only in capital letters or spacing are the same name', () => {
    expect(samePicoName('Traffic Lights', 'traffic  lights ')).toBe(true);
    expect(samePicoName('Café', 'Café')).toBe(true); // composed and decomposed é
    expect(samePicoName('Robot', 'Robot 2')).toBe(false);
  });
});

describe('what saving does (FILE 03)', () => {
  const onPico = [
    folder('Traffic lights', { id: 'p1' }),
    folder('Weather', { id: 'p2' }),
    folder('Old export', { id: null }),
    folder('My scripts', null),
  ];

  test('a free name makes a new folder', () => {
    expect(planSave('Robot', 'p9', onPico)).toMatchObject({ kind: 'new', name: 'Robot', path: '/projects/Robot' });
  });

  test('the same project under the same name is updated, whatever the capital letters', () => {
    expect(planSave('Traffic lights', 'p1', onPico)).toMatchObject({ kind: 'update', path: '/projects/Traffic lights' });
    expect(planSave('traffic LIGHTS', 'p1', onPico)).toMatchObject({ kind: 'update', path: '/projects/traffic LIGHTS' });
  });

  test('a project already on the Pico keeps one folder: a new name moves it', () => {
    const plan = planSave('Lights v2', 'p1', onPico);
    expect(plan).toMatchObject({ kind: 'move', path: '/projects/Lights v2' });
    expect(plan.kind === 'move' && plan.mine.name).toBe('Traffic lights');
  });

  test('a different project with that name is only replaced when asked', () => {
    const plan = planSave('weather', 'p1', onPico);
    expect(plan.kind).toBe('replace');
    if (plan.kind !== 'replace') return;
    expect(plan.existing.name).toBe('Weather');
    expect(plan.mine?.name).toBe('Traffic lights');
    // A project with no id, from an older export, is never taken for this one.
    expect(planSave('Old export', 'p1', onPico).kind).toBe('replace');
  });

  test('a folder the IDE did not make is never written to', () => {
    expect(planSave('my scripts', 'p1', onPico).kind).toBe('not-ide');
    expect(planSave('notes', 'p1', [{ name: 'notes', path: '/projects/notes', isDir: false, meta: null }]).kind).toBe('not-ide');
  });

  test('an unusable name is reported', () => {
    expect(planSave('a/b', 'p1', onPico)).toEqual({ kind: 'invalid', error: 'chars' });
  });

  test('the name offered is the folder the project is in, or one made from its name', () => {
    expect(defaultPicoName('p2', 'Weather station', onPico)).toBe('Weather');
    expect(defaultPicoName('p9', 'New one!', onPico)).toBe('New one');
  });

  test('saving again removes only files from the last save that are gone now', () => {
    const before = parsePicoMeta(JSON.stringify({ format: 1, mode: 'python', files: ['main.py', 'helper.py', 'data/levels.txt'], generated: [] }));
    expect(staleFiles(before, ['project.json', 'main.py'])).toEqual(['data/levels.txt', 'helper.py']);
    const blocks = parsePicoMeta(JSON.stringify({ format: 1, mode: 'blocks', files: [], generated: ['main.py'] }));
    expect(staleFiles(blocks, ['project.json', 'blocks.json', 'main.py'])).toEqual([]);
    expect(staleFiles(null, ['main.py'])).toEqual([]);
  });

  test('project.json paths that could leave the folder are ignored', () => {
    const meta = parsePicoMeta(JSON.stringify({ format: 1, mode: 'python', entry: '../x.py', files: ['main.py', '../../boot.py', '/main.py'], generated: ['a/../../b'] }));
    expect(meta?.files).toEqual(['main.py']);
    expect(meta?.generated).toEqual([]);
    expect(meta?.entry).toBe('main.py');
    expect(staleFiles(meta, [])).toEqual(['main.py']);
  });

  test('only a project.json the IDE wrote counts', () => {
    expect(parsePicoMeta('{oops')).toBeNull();
    expect(parsePicoMeta(JSON.stringify({ name: 'x' }))).toBeNull();
    expect(parsePicoMeta(JSON.stringify({ format: 1, mode: 'scratch' }))).toBeNull();
    expect(parsePicoMeta(null)).toBeNull();
  });
});

describe('the project folder (FILE 03, FILE 04)', () => {
  test('a Blocks project round trips through its folder with its id, blocks and generated code', () => {
    const p = createProject({ name: 'Lights', mode: 'blocks', blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'pico_start', x: 40, y: 40 }] } } });
    p.dependencies = [{ name: 'picozero', version: '0.6.1' }];
    const entries = projectEntries(p, [{ path: 'main.py', content: 'print(1)\n' }], { compact: true });
    expect(Object.keys(entries).sort()).toEqual(['blocks.json', 'main.py', 'project.json']);
    expect(strFromU8(entries['blocks.json'])).not.toContain('\n ');
    const meta = parsePicoMeta(strFromU8(entries['project.json']))!;
    expect(meta).toMatchObject({ id: p.id, mode: 'blocks', generated: ['main.py'], dependencies: p.dependencies, updatedAt: p.updatedAt });
    expect(filesToOpen(meta)).toEqual(['blocks.json']);

    const { project, sourceId } = importFolder({ 'project.json': entries['project.json'], 'blocks.json': entries['blocks.json'] });
    expect(sourceId).toBe(p.id);
    expect(project.blocks).toEqual(p.blocks);
    expect(project.updatedAt).toBe(p.updatedAt);
    expect(project.dependencies).toEqual(p.dependencies);
  });

  test('a Python project keeps its files and entry; files a program saved there are not opened', () => {
    const p = createProject({ name: 'Game', mode: 'python', files: [{ path: 'game.py', content: 'import levels\n' }, { path: 'levels.py', content: 'x = 1\n' }] });
    p.entry = 'game.py';
    const entries = projectEntries(p, [], { compact: true });
    const meta = parsePicoMeta(strFromU8(entries['project.json']))!;
    expect(filesToOpen(meta)).toEqual(['game.py', 'levels.py']);
    const read = Object.fromEntries(['project.json', ...filesToOpen(meta)].map((f) => [f, entries[f]]));
    const { project } = importFolder(read);
    expect(project.entry).toBe('game.py');
    expect(project.files).toEqual(p.files);
  });

  test('a folder without project.json, or with unsafe names, is refused', () => {
    expect(() => importFolder({ 'main.py': strToU8('x') })).toThrow(ImportError);
    expect(() => importFolder({ 'project.json': strToU8('{}'), '../boot.py': strToU8('x') })).toThrow(ImportError);
  });
});

describe('run on power up (RUN 03)', () => {
  test('the launcher names its project, and the IDE can read it back', () => {
    const target = { folder: '/projects/Café lights', entry: 'main.py' };
    const text = makeLauncher(target);
    expect(text).toContain("os.chdir('/projects/Caf\\xe9 lights')");
    expect(text).toContain("exec(_code, {'__name__': '__main__'})");
    expect(readLauncher(text)).toEqual(target);
    expect(startupState(text, text.length)).toEqual({ kind: 'launcher', launcher: target });
  });

  test("someone's own main.py is not a launcher", () => {
    expect(readLauncher('print("hello")\n')).toBeNull();
    expect(startupState('print("hello")\n', 15)).toEqual({ kind: 'other', size: 15 });
    expect(startupState(null, 0)).toEqual({ kind: 'none' });
    // A launcher line pointing outside /projects is not trusted.
    expect(readLauncher('# pico-ide-launcher {"folder":"/lib","entry":"main.py"}\n')).toBeNull();
    expect(readLauncher('# pico-ide-launcher {"folder":"/projects/a","entry":"../boot.py"}\n')).toBeNull();
  });
});

describe('saved on the Pico status', () => {
  const p = { id: 'p1', updatedAt: '2026-12-03T10:00:00.000Z', savedOnPico: undefined };
  const scan = (updatedAt: string, launcherFolder?: string): PicoProjectsScan => ({
    entries: [folder('Lights', { id: 'p1', updatedAt })],
    startup: launcherFolder ? { kind: 'launcher', launcher: { folder: launcherFolder, entry: 'main.py' } } : { kind: 'none' },
  });

  test('the connected Pico says whether its copy is the same, older or newer', () => {
    expect(picoStatusOf(p, scan(p.updatedAt))).toMatchObject({ kind: 'saved', here: true, name: 'Lights', powerUp: false });
    expect(picoStatusOf(p, scan(p.updatedAt, '/projects/Lights'))).toMatchObject({ kind: 'saved', powerUp: true });
    expect(picoStatusOf(p, scan('2026-12-03T09:00:00.000Z'))).toMatchObject({ kind: 'changed' });
    expect(picoStatusOf(p, scan('2026-12-03T11:00:00.000Z'))).toMatchObject({ kind: 'pico-newer' });
    expect(picoStatusOf({ ...p, id: 'p2' }, scan(p.updatedAt))).toEqual({ kind: 'not-saved' });
  });

  test('when not connected, the last save from this browser is shown', () => {
    expect(picoStatusOf(p, null)).toEqual({ kind: 'unknown' });
    const savedOnPico = { a: { folder: '/projects/Old', at: '2026-12-01T10:00:00.000Z' }, b: { folder: '/projects/Lights', at: '2026-12-03T10:00:05.000Z' } };
    expect(picoStatusOf({ ...p, savedOnPico }, null)).toMatchObject({ kind: 'saved', here: false, name: 'Lights' });
    expect(picoStatusOf({ ...p, updatedAt: '2026-12-03T10:05:00.000Z', savedOnPico }, null)).toMatchObject({ kind: 'changed', name: 'Lights' });
  });
});
