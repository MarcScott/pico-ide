/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Generate test locales from the English resources (AT 15, AT 18).
//
//   npx tsx tools/make-pseudo-locales.ts
//
// en-XA: accented and about 40% longer, to find text that is not translatable
//        or does not fit. Help text is left out on purpose to check that
//        missing translations fall back to English.
// ar-XB: right-to-left test locale. Text is wrapped in right-to-left marks so
//        layout direction problems show up without a real translation.
// Placeholders such as {name}, %1 and %{BKY_X} are kept unchanged.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const MAP: Record<string, string> = {
  a: 'á', b: 'ƀ', c: 'ç', d: 'ð', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'í', j: 'ĵ', k: 'ķ', l: 'ļ', m: 'ɱ',
  n: 'ñ', o: 'ó', p: 'þ', r: 'ŕ', s: 'š', t: 'ţ', u: 'ú', w: 'ŵ', y: 'ý', z: 'ž',
  A: 'Å', C: 'Ç', D: 'Ð', E: 'É', G: 'Ĝ', I: 'Î', L: 'Ļ', N: 'Ñ', O: 'Ö', P: 'Þ', R: 'Ŕ', S: 'Š', T: 'Ţ', U: 'Û', Y: 'Ý', Z: 'Ž',
};
const TOKEN = /(\{\w+\}|%\{BKY_[A-Z0-9_]+\}|%\d+|\n)/;

function accent(text: string): string {
  return text
    .split(TOKEN)
    .map((part) => (TOKEN.test(part) ? part : [...part].map((ch) => MAP[ch] ?? ch).join('')))
    .join('');
}

function pseudo(text: string): string {
  const padding = '·'.repeat(Math.max(1, Math.round(text.length * 0.4)));
  return `[${accent(text)} ${padding}]`;
}

function rtl(text: string): string {
  return text
    .split(TOKEN)
    .map((part) => (TOKEN.test(part) || !part.trim() ? part : `‫${part}‬`))
    .join('');
}

const ui = JSON.parse(readFileSync(join(root, 'src/i18n/locales/en.json'), 'utf8')) as Record<string, string>;
const blocks = JSON.parse(readFileSync(join(root, 'src/i18n/blocks/en.json'), 'utf8')) as Record<string, string>;

const make = (source: Record<string, string>, fn: (s: string) => string, skip: (k: string) => boolean) =>
  Object.fromEntries(Object.entries(source).filter(([k]) => !skip(k)).map(([k, v]) => [k, fn(v)]));

const keepEnglish = (k: string) => k.startsWith('help.') && !k.startsWith('help.component');
writeFileSync(join(root, 'src/i18n/locales/en-XA.json'), JSON.stringify(make(ui, pseudo, keepEnglish), null, 2) + '\n');
writeFileSync(join(root, 'src/i18n/blocks/en-XA.json'), JSON.stringify(make(blocks, pseudo, () => false), null, 2) + '\n');
writeFileSync(join(root, 'src/i18n/locales/ar-XB.json'), JSON.stringify(make(ui, rtl, () => false), null, 2) + '\n');
writeFileSync(join(root, 'src/i18n/blocks/ar-XB.json'), JSON.stringify(make(blocks, rtl, () => false), null, 2) + '\n');
console.log('Wrote en-XA and ar-XB test locales.');
