/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync, gzipSync, strToU8 } from 'fflate';
import { validateCatalogue, providerOf, searchCatalogue, type Catalogue, type CatalogueEntry } from '../../src/packages/catalogue';
import { planInstall, resolveDependencies, isRejection, type PlanContext } from '../../src/packages/installer';
import { applyRecipe, ExtractError } from '../../src/packages/extract';
import { checkMpy } from '../../src/packages/mpy';
import type { BoardInfo } from '../../src/board/identify';

const catalogue: Catalogue = validateCatalogue(JSON.parse(readFileSync(join(process.cwd(), 'public/libraries/catalogue.json'), 'utf8')));
const entry = (id: string) => catalogue.packages.find((p) => p.id === id)!;
const board = (version = '1.29.0'): BoardInfo => ({
  implementation: 'micropython', version, versionTuple: version.split('.').map(Number), machine: 'Raspberry Pi Pico with RP2040', build: 'RPI_PICO',
  firmware: '', platform: 'rp2', mpy: 4870, uniqueId: '', fsTotal: 1441792, fsFree: 1300000, memFree: 200000, hasSha256: true,
});
const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({
  catalogue, board: board(), profile: 'pico', manifest: { format: 1, packages: {} }, hashes: {}, freeBytes: 1_000_000, ...over,
});

describe('catalogue (PKG 01, PKG 10)', () => {
  test('lists picozero first with pinned hashes for every file', () => {
    expect(catalogue.packages[0].id).toBe('picozero');
    for (const p of catalogue.packages) for (const f of p.files) expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(providerOf(catalogue, 'ssd1306')?.id).toBe('micropython-ssd1306');
    expect(searchCatalogue(catalogue, 'display').map((p) => p.id)).toContain('micropython-ssd1306');
    expect(searchCatalogue(catalogue, '').some((p) => p.hidden)).toBe(false);
  });
  test('rejects files outside /lib', () => {
    const bad = structuredClone(catalogue);
    bad.packages[0].files[0].to = '/main.py';
    expect(() => validateCatalogue(bad)).toThrow();
  });
});

describe('install planning (PKG 04, PKG 06, AT 05)', () => {
  test('a clean Pico gets new files', () => {
    const plan = planInstall(entry('picozero'), ctx());
    expect(isRejection(plan)).toBe(false);
    if (isRejection(plan)) return;
    expect(plan.packages[0].files.every((f) => f.action === 'new')).toBe(true);
    expect(plan.bytesToWrite).toBe(84164);
  });
  test('files already matching are left alone', () => {
    const hashes = Object.fromEntries(entry('picozero').files.map((f) => [f.to, f.sha256]));
    const plan = planInstall(entry('picozero'), ctx({ hashes }));
    expect(!isRejection(plan) && plan.bytesToWrite).toBe(0);
  });
  test('files the IDE did not install are reported as conflicts', () => {
    const hashes = { '/lib/ssd1306.py': 'f'.repeat(64) };
    const plan = planInstall(entry('micropython-ssd1306'), ctx({ hashes }));
    expect(!isRejection(plan) && plan.conflicts).toEqual(['/lib/ssd1306.py']);
  });
  test('old firmware, the wrong board and lack of space are rejected before writing', () => {
    expect(planInstall(entry('ide-test-incompatible'), ctx())).toMatchObject({ key: 'lib.reject.firmware', params: { needs: '99.0.0', has: '1.29.0' } });
    const picoOnly: CatalogueEntry = { ...entry('picozero'), boards: ['pico_w'] };
    expect(planInstall(picoOnly, ctx())).toMatchObject({ key: 'lib.reject.board' });
    expect(planInstall(entry('picozero'), ctx({ freeBytes: 50_000 }))).toMatchObject({ key: 'lib.reject.space' });
  });
  test('dependencies install first; missing dependencies are rejected', () => {
    const extra: Catalogue = structuredClone(catalogue);
    const child = { ...structuredClone(entry('micropython-ssd1306')), id: 'child', dependencies: [{ id: 'picozero', version: '0.6.1' }] };
    extra.packages.push(child);
    const order = resolveDependencies(extra, child);
    expect(Array.isArray(order) && order.map((e) => e.id)).toEqual(['picozero', 'child']);
    const orphan = { ...child, dependencies: [{ id: 'nope', version: '1' }] };
    expect(resolveDependencies(extra, orphan)).toMatchObject({ key: 'lib.reject.dependency' });
  });
});

describe('distribution extraction (PKG 03)', () => {
  test('wheels and sdists give exactly the listed files', () => {
    const whl = zipSync({ 'pkg/__init__.py': strToU8('x = 1'), 'pkg/setup.py': strToU8('evil()') });
    const out = applyRecipe('pkg-1.0-py3-none-any.whl', whl, [{ from: 'pkg/__init__.py', to: '/lib/pkg/__init__.py' }]);
    expect([...out.keys()]).toEqual(['/lib/pkg/__init__.py']);
    // A tiny tar with one file.
    const header = new Uint8Array(512);
    header.set(strToU8('pkg-1.0/mod.py'), 0);
    header.set(strToU8('0000005'), 124);
    header[156] = 0x30;
    const body = new Uint8Array(512);
    body.set(strToU8('x = 2'));
    const tar = new Uint8Array([...header, ...body, ...new Uint8Array(1024)]);
    const sdist = applyRecipe('pkg-1.0.tar.gz', gzipSync(tar), [{ from: 'pkg-1.0/mod.py', to: '/lib/mod.py' }]);
    expect(new TextDecoder().decode(sdist.get('/lib/mod.py'))).toBe('x = 2');
  });
  test('native code and missing files are rejected', () => {
    const whl = zipSync({ 'pkg/fast.so': new Uint8Array(4) });
    expect(() => applyRecipe('p.whl', whl, [{ from: 'pkg/fast.so', to: '/lib/fast.so' }])).toThrow(ExtractError);
    expect(() => applyRecipe('p.whl', whl, [{ from: 'pkg/missing.py', to: '/lib/missing.py' }])).toThrow(ExtractError);
  });
});

describe('.mpy compatibility (PKG 08)', () => {
  const header = (version: number, features: number) => new Uint8Array([0x4d, version, features, 0x1f, 0, 0]);
  test('bytecode needs the same .mpy version', () => {
    expect(checkMpy(header(6, 0x00), 4870)).toEqual({ ok: true });
    expect(checkMpy(header(5, 0x00), 4870)).toEqual({ ok: false, reason: 'version' });
  });
  test('native code needs the same processor and ABI', () => {
    expect(checkMpy(header(6, 0x13), 4870)).toEqual({ ok: true }); // armv6m, sub-version 3
    expect(checkMpy(header(6, 0x1b), 4870)).toEqual({ ok: false, reason: 'arch' }); // armv7emsp
    expect(checkMpy(strToU8('print(1)'), 4870)).toEqual({ ok: false, reason: 'not-mpy' });
  });
});
