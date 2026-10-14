/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, test } from 'vitest';
import { unzipSync, zipSync, strFromU8, strToU8, type Zippable } from 'fflate';
import en from '../../src/i18n/locales/en.json';
import {
  BUNDLE_FORMAT_VERSION,
  BUNDLE_LIMITS,
  BUNDLE_MANIFEST,
  IMPORT_ERROR_CODES,
  LIMITS,
  allProjectsFileName,
  exportProject,
  exportProjects,
  importFile,
  importProject,
  ImportError,
  isSafeArchivePath,
  type FileImport,
} from '../../src/project/archive';
import { createProject, PROJECT_FORMAT_VERSION, type Project } from '../../src/project/model';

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

describe('all projects in one file (PROJ 01, QUAL 04, QUAL 05)', () => {
  /** Three projects, two with the same name and one whose name differs only in case. */
  function projects(): Project[] {
    const blocks = createProject({ name: 'Robot', mode: 'blocks', blocks: { blocks: { languageVersion: 0, blocks: [{ type: 'pico_start' }] } } });
    blocks.dependencies = [{ name: 'picozero', version: '0.6.1' }];
    blocks.components = [{ name: 'led1', type: 'led', pins: { pin: 15 } }];
    blocks.updatedAt = '2026-10-01T09:00:00.000Z';
    const python = createProject({ name: 'Robot', mode: 'python', files: [{ path: 'helper.py', content: 'x = 1\n' }, { path: 'main.py', content: 'import helper\n' }] });
    python.updatedAt = '2026-10-02T10:30:00.000Z';
    const lower = createProject({ name: 'robot', mode: 'python', files: [{ path: 'main.py', content: 'print(3)\n' }] });
    lower.updatedAt = '2026-10-03T12:00:00.000Z';
    return [blocks, python, lower];
  }
  const allFile = (list = projects()) => exportProjects(list.map((project) => ({ project })), 'How to import these projects\n');

  /** An all-projects file made by hand, for files this IDE would never write. */
  const handMade = (manifest: unknown, entries: Zippable = {}) =>
    zipSync({ [BUNDLE_MANIFEST]: strToU8(JSON.stringify(manifest)), ...entries });
  const listing = (...files: string[]) => ({ format: BUNDLE_FORMAT_VERSION, projects: files.map((file) => ({ file, name: file })) });

  const imported = (r: FileImport) => r.items.filter((i) => i.result).map((i) => i.name);
  const skipped = (r: FileImport) => r.items.filter((i) => i.error).map((i) => [i.name, i.error!.code]);

  test('round trip: one file holds each project export unchanged, with a versioned list', () => {
    const list = projects();
    const zip = allFile(list);
    const files = unzipSync(zip);
    const manifest = JSON.parse(strFromU8(files[BUNDLE_MANIFEST]));
    expect(manifest.format).toBe(BUNDLE_FORMAT_VERSION);
    expect(manifest.projects).toEqual([
      { file: 'projects/Robot.pico.zip', name: 'Robot', mode: 'blocks', updatedAt: '2026-10-01T09:00:00.000Z' },
      { file: 'projects/Robot (2).pico.zip', name: 'Robot', mode: 'python', updatedAt: '2026-10-02T10:30:00.000Z' },
      { file: 'projects/robot (3).pico.zip', name: 'robot', mode: 'python', updatedAt: '2026-10-03T12:00:00.000Z' },
    ]);
    expect(strFromU8(files['README.txt'])).toBe('How to import these projects\n');
    // Each project inside is exactly what Export makes, so it can also be imported on its own.
    expect(files['projects/Robot.pico.zip']).toEqual(exportProject(list[0]));
    expect(importProject('Robot.pico.zip', files['projects/Robot (2).pico.zip']).project.files.map((f) => f.path)).toEqual(['helper.py', 'main.py']);

    const result = importFile('pico-projects-2026-10-14.zip', zip);
    expect(result.bundle).toBe(true);
    expect(skipped(result)).toEqual([]);
    const back = result.items.map((i) => i.result!.project);
    // Same names are kept, as with a single import: every project is new and nothing is replaced.
    expect(back.map((p) => p.name)).toEqual(['Robot', 'Robot', 'robot']);
    expect(new Set(back.map((p) => p.id)).size).toBe(3);
    for (const [i, p] of back.entries()) {
      expect(p.id).not.toBe(list[i].id);
      expect(p.mode).toBe(list[i].mode);
      expect(p.files).toEqual(list[i].files);
      expect(p.blocks).toEqual(list[i].blocks);
      expect(p.dependencies).toEqual(list[i].dependencies);
      expect(p.components).toEqual(list[i].components);
      // Projects moved together keep the time they were last changed.
      expect(p.updatedAt).toBe(list[i].updatedAt);
    }
  });

  test('single project and Python files still import as before', () => {
    const [p] = projects();
    const one = importFile('Robot.pico.zip', exportProject(p));
    expect(one.bundle).toBe(false);
    expect(one.items).toHaveLength(1);
    expect(one.items[0].result!.project.blocks).toEqual(p.blocks);
    // Imported on its own, a project counts as changed now; picked with others, it keeps its time.
    expect(one.items[0].result!.project.updatedAt).not.toBe(p.updatedAt);
    expect(importFile('Robot.pico.zip', exportProject(p), { keepTimes: true }).items[0].result!.project.updatedAt).toBe(p.updatedAt);
    const py = importFile('blink.py', strToU8('print("hi")\n'));
    expect(py.items[0].result!.project.files).toEqual([{ path: 'main.py', content: 'print("hi")\n' }]);
  });

  test('a file that was unzipped and zipped again inside its folder is accepted', () => {
    const rezipped: Zippable = {};
    for (const [name, bytes] of Object.entries(unzipSync(allFile()))) rezipped[`pico-projects-2026-10-14/${name}`] = bytes;
    rezipped['__MACOSX/pico-projects-2026-10-14/._pico-projects.json'] = strToU8('mac');
    const result = importFile('Archive.zip', zipSync(rezipped));
    expect(result.bundle).toBe(true);
    expect(imported(result)).toEqual(['Robot', 'Robot', 'robot']);
  });

  test('long names and accents survive, even when zipped again with accents stored another way', () => {
    const accents = createProject({ name: 'Mon jeu préféré', mode: 'python' });
    // Names and file names are cut at 80 characters, and 𝔸 takes two UTF-16 units: it must not be split.
    const long = createProject({ name: 'a'.repeat(79) + '𝔸𝔹', mode: 'python' });
    const rezipped: Zippable = {};
    for (const [name, bytes] of Object.entries(unzipSync(allFile([accents, long])))) rezipped[name.normalize('NFD')] = bytes;
    const result = importFile('again.zip', zipSync(rezipped));
    expect(skipped(result)).toEqual([]);
    expect(result.items.map((i) => i.result!.project.name)).toEqual(['Mon jeu préféré', 'a'.repeat(79) + '𝔸']);
  });

  test('times that are not real, or not yet, become now', () => {
    const now = Date.now();
    const project = (updatedAt: unknown) => zipSync({ 'project.json': meta({ updatedAt }), 'main.py': strToU8('') });
    const result = importFile('times.zip', handMade(listing('a.zip', 'b.zip', 'c.zip', 'd.zip'), {
      'a.zip': project('2026-01-02T03:04:05.000Z'),
      'b.zip': project('3000-01-01T00:00:00.000Z'),
      'c.zip': project('yesterday'),
      'd.zip': project(12345),
    }));
    const times = result.items.map((i) => i.result!.project.updatedAt);
    expect(times[0]).toBe('2026-01-02T03:04:05.000Z');
    for (const t of times.slice(1)) expect(Date.parse(t)).toBeGreaterThanOrEqual(now - 1000);
  });

  test('limits: a file that is too big is refused before it is unpacked', () => {
    const big = new Uint8Array(BUNDLE_LIMITS.archiveBytes + 1);
    big.set([0x50, 0x4b]);
    const result = importFile('huge.zip', big);
    expect(result.bundle).toBe(false);
    expect(skipped(result)).toEqual([['huge.zip', 'too-large']]);
  });

  test('limits: a project that is too big is skipped and the others are imported', () => {
    const [p] = projects();
    const result = importFile('all.zip', handMade(listing('projects/big.pico.zip', 'projects/ok.pico.zip'), {
      'projects/big.pico.zip': new Uint8Array(LIMITS.archiveBytes + 1),
      'projects/ok.pico.zip': exportProject(p),
    }));
    expect(skipped(result)).toEqual([['projects/big.pico.zip', 'too-large']]);
    expect(imported(result)).toEqual(['projects/ok.pico.zip']);
  });

  test('limits: too many projects, too many files and too much expansion are refused', () => {
    const many = listing(...Array.from({ length: BUNDLE_LIMITS.projects + 1 }, (_, i) => `projects/${i}.pico.zip`));
    expect(skipped(importFile('many.zip', handMade(many)))).toEqual([['many.zip', 'too-large']]);
    const files: Zippable = {};
    for (let i = 0; i < BUNDLE_LIMITS.entries; i++) files[`projects/${i}.pico.zip`] = strToU8('x');
    expect(skipped(importFile('files.zip', handMade(listing(), files)))).toEqual([['files.zip', 'too-large']]);
    // Below the size limit for one project, but it would expand far more than a real project.
    const bomb = handMade(listing('projects/bomb.pico.zip'), { 'projects/bomb.pico.zip': new Uint8Array(4 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(64 * 1024);
    expect(skipped(importFile('bomb.zip', bomb))).toEqual([['bomb.zip', 'too-large']]);
  });

  test('path traversal is refused, in the file and in the list of projects', () => {
    const [p] = projects();
    const outside = handMade(listing('projects/ok.pico.zip'), { 'projects/ok.pico.zip': exportProject(p), '../evil.pico.zip': exportProject(p) });
    expect(skipped(importFile('outside.zip', outside))).toEqual([['outside.zip', 'unsafe-path']]);

    const listed = importFile('listed.zip', handMade(listing('../evil.pico.zip', '/etc/passwd', 'projects/ok.pico.zip'), { 'projects/ok.pico.zip': exportProject(p) }));
    expect(skipped(listed)).toEqual([['../evil.pico.zip', 'unsafe-path'], ['/etc/passwd', 'unsafe-path']]);
    expect(imported(listed)).toEqual(['projects/ok.pico.zip']);

    // A project inside with a bad path is refused on its own; the others still arrive.
    const evil = zipSync({ 'project.json': meta(), '../evil.py': strToU8('x') });
    const inner = importFile('inner.zip', handMade(listing('evil.zip', 'ok.zip'), { 'evil.zip': evil, 'ok.zip': exportProject(p) }));
    expect(skipped(inner)).toEqual([['evil.zip', 'unsafe-path']]);
    expect(imported(inner)).toEqual(['ok.zip']);
  });

  test('a file from a newer version is refused without changing anything; so is a newer project inside', () => {
    const newer = importFile('newer.zip', handMade({ ...listing('a.zip'), format: BUNDLE_FORMAT_VERSION + 1 }));
    expect(newer.bundle).toBe(false);
    expect(newer.items[0].error!.code).toBe('newer-format');
    expect(newer.items[0].error!.params).toEqual({ found: BUNDLE_FORMAT_VERSION + 1, supported: BUNDLE_FORMAT_VERSION });

    const [p] = projects();
    const inside = importFile('mixed.zip', handMade(listing('new.zip', 'ok.zip'), {
      'new.zip': zipSync({ 'project.json': meta({ format: PROJECT_FORMAT_VERSION + 1 }) }),
      'ok.zip': exportProject(p),
    }));
    expect(skipped(inside)).toEqual([['new.zip', 'newer-format']]);
    expect(imported(inside)).toEqual(['ok.zip']);
  });

  test('a damaged file is reported; a damaged or missing project inside is skipped', () => {
    const zip = allFile();
    expect(skipped(importFile('cut.zip', zip.slice(0, zip.length / 2)))).toEqual([['cut.zip', 'bad-archive']]);
    expect(skipped(importFile('list.zip', zipSync({ [BUNDLE_MANIFEST]: strToU8('{"format": 1, "proj') })))).toEqual([['list.zip', 'bad-metadata']]);
    expect(skipped(importFile('nolist.zip', handMade({ format: BUNDLE_FORMAT_VERSION })))).toEqual([['nolist.zip', 'bad-metadata']]);

    const [p] = projects();
    const good = exportProject(p);
    const result = importFile('damaged.zip', handMade(listing('cut.zip', 'gone.zip', 'ok.zip'), { 'cut.zip': good.slice(0, good.length - 30), 'ok.zip': good }));
    expect(skipped(result)).toEqual([['cut.zip', 'bad-archive'], ['gone.zip', 'bad-archive']]);
    expect(imported(result)).toEqual(['ok.zip']);
  });

  test('the file name has the date, and every problem has a message for one file and for several', () => {
    expect(allProjectsFileName(new Date(2026, 9, 4, 23, 59))).toBe('pico-projects-2026-10-04.zip');
    for (const code of IMPORT_ERROR_CODES) {
      expect(en).toHaveProperty([`import.error.${code}`]);
      expect(en).toHaveProperty([`import.skipped.${code}`]);
    }
  });
});
