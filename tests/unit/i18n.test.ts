/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Translation completeness and behaviour (L10N 01, L10N 02, AT 15).
import { describe, expect, test } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as BlocklyEn from 'blockly/msg/en';
import en from '../../src/i18n/locales/en.json';
import blocksEn from '../../src/i18n/blocks/en.json';
import { formatDateTime, formatTime, loadLocale, t } from '../../src/i18n';

const root = join(process.cwd(), 'src');
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? sources(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
const all = sources(root).map((p) => readFileSync(p, 'utf8')).join('\n');
const messages = en as Record<string, string>;
const has = (key: string) => key in messages || `${key}.other` in messages;

describe('translation resources', () => {
  test('every key used in the code exists in English', () => {
    const used = new Set<string>();
    for (const m of all.matchAll(/\bt\(\s*'([a-zA-Z0-9.-]+)'/g)) used.add(m[1]);
    for (const m of all.matchAll(/(?:Key|labelKey|nameKey|descriptionKey|key): '([a-z][a-zA-Z0-9]*\.[a-zA-Z0-9.-]+)'/g)) used.add(m[1]);
    for (const m of all.matchAll(/'((?:hardware|conn\.err|conn\.steps|op\.failed|help\.component|wiring|component)\.[a-zA-Z0-9.]+)'/g)) used.add(m[1]);
    const missing = [...used].filter((k) => !has(k));
    expect(missing).toEqual([]);
  });

  test('every block message reference exists', () => {
    const blockly = BlocklyEn as unknown as Record<string, string>;
    const refs = new Set([...all.matchAll(/%\{BKY_([A-Z0-9_]+)\}/g)].map((m) => m[1]));
    for (const m of all.matchAll(/msg\('([A-Z0-9_]+)'\)/g)) refs.add(m[1]);
    const missing = [...refs].filter((k) => !(k in blocksEn) && !(k in blockly) && !k.endsWith('_TOOLTIP_'));
    expect(missing).toEqual([]);
    // Every custom block has a tooltip.
    for (const m of all.matchAll(/(?:statement|value|eventHat|setup)\('pico_[a-z_]+', '([A-Z_]+)'/g)) {
      expect(blocksEn, m[1]).toHaveProperty(`${m[1]}_TOOLTIP`);
    }
  });

  test('test locales only use keys that exist in English', () => {
    const dir = join(root, 'i18n/locales');
    for (const file of readdirSync(dir).filter((f) => f !== 'en.json')) {
      const extra = Object.keys(JSON.parse(readFileSync(join(dir, file), 'utf8'))).filter((k) => !(k in messages));
      expect(extra, file).toEqual([]);
    }
  });

  test('placeholders are filled, plurals chosen and missing keys fall back to English', async () => {
    await loadLocale('en');
    expect(t('run.starting', { name: 'main.py' })).toBe('Running main.py…');
    expect(t('problems.title', { count: 1 })).toBe('1 thing to check');
    expect(t('problems.title', { count: 3 })).toBe('3 things to check');
    await loadLocale('en-XA');
    expect(t('conn.connect')).not.toBe('Connect');
    expect(t('help.start.title')).toBe('Getting started'); // not translated in the test locale
    await loadLocale('en');
  });

  test('a missing or damaged time shows a dash instead of stopping the interface', () => {
    // An imported project has no install time; formatting it once threw while drawing the status bar.
    expect(formatTime(undefined)).toBe('—');
    expect(formatTime('not a date')).toBe('—');
    expect(formatDateTime(undefined)).toBe('—');
    expect(formatTime('2026-10-14T08:50:00.000Z')).toMatch(/\d/);
  });
});
