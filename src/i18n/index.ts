/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Translation resources and locale direction.
//
// All user-facing text lives in JSON files keyed by stable identifiers
// (L10N 01). Missing keys fall back to English. Direction is a property of
// the locale, but the interface and the Blockly workspace can be overridden
// independently for RTL readiness testing (L10N 03, AT 18). Code is always
// shown left to right.

import { signal, computed } from '@preact/signals';
import en from './locales/en.json';

export type Messages = Record<string, string>;
export type Direction = 'ltr' | 'rtl';

export interface LocaleInfo {
  code: string;
  /** Name of the language in that language. */
  name: string;
  dir: Direction;
  /** Test locales are hidden unless developer options are on. */
  test?: boolean;
}

export const LOCALES: LocaleInfo[] = [
  { code: 'en', name: 'English', dir: 'ltr' },
  { code: 'en-XA', name: 'Pseudo-English (test)', dir: 'ltr', test: true },
  { code: 'ar-XB', name: 'Pseudo-RTL (test)', dir: 'rtl', test: true },
];

// Locale files are bundled with the app so they work offline.
const uiLoaders = import.meta.glob<{ default: Messages }>('./locales/*.json');
const blockLoaders = import.meta.glob<{ default: Messages }>('./blocks/*.json');

const english: Messages = en as Messages;
export const locale = signal<string>('en');
const messages = signal<Messages>(english);
const missing = new Set<string>();

export const localeInfo = computed(() => LOCALES.find((l) => l.code === locale.value) ?? LOCALES[0]);

export async function loadLocale(code: string): Promise<void> {
  const info = LOCALES.find((l) => l.code === code) ?? LOCALES[0];
  let loaded: Messages = {};
  const loader = uiLoaders[`./locales/${info.code}.json`];
  if (loader && info.code !== 'en') {
    try {
      loaded = (await loader()).default;
    } catch {
      loaded = {};
    }
  }
  messages.value = { ...english, ...loaded };
  locale.value = info.code;
}

/** Block message overrides for the active locale (merged into Blockly.Msg). */
export async function loadBlockMessages(code: string): Promise<Messages> {
  const base = (await blockLoaders['./blocks/en.json']()).default;
  const loader = blockLoaders[`./blocks/${code}.json`];
  if (!loader || code === 'en') return base;
  try {
    return { ...base, ...(await loader()).default };
  } catch {
    return base;
  }
}

/**
 * Translate a key. `{name}` placeholders are replaced from `params`.
 * If `params.count` is a number, plural forms `key.one`, `key.other`, etc.
 * are tried first using the locale's plural rules.
 */
export function t(key: string, params?: Record<string, string | number>): string {
  const table = messages.value;
  let text: string | undefined;
  if (params && typeof params.count === 'number') {
    const rule = pluralRules(locale.value).select(params.count);
    text = table[`${key}.${rule}`] ?? table[`${key}.other`];
  }
  text ??= table[key];
  if (text === undefined) {
    if (!missing.has(key)) {
      missing.add(key);
      if (import.meta.env?.DEV) console.warn(`Missing translation: ${key}`);
    }
    text = key;
  }
  if (params) {
    text = text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
  }
  return text;
}

const pluralCache = new Map<string, Intl.PluralRules>();
function pluralRules(code: string): Intl.PluralRules {
  let rules = pluralCache.get(code);
  if (!rules) {
    try {
      rules = new Intl.PluralRules(code.replace(/-X[AB]$/, ''));
    } catch {
      rules = new Intl.PluralRules('en');
    }
    pluralCache.set(code, rules);
  }
  return rules;
}

// A missing or damaged timestamp shows as a dash; it must never stop the interface from drawing.
const NO_TIME = '—';

export function formatTime(date: Date | string | number | undefined): string {
  const d = new Date(date ?? NaN);
  if (Number.isNaN(d.getTime())) return NO_TIME;
  return new Intl.DateTimeFormat(locale.value.replace(/-X[AB]$/, ''), { timeStyle: 'short' }).format(d);
}

export function formatDateTime(date: Date | string | number | undefined): string {
  const d = new Date(date ?? NaN);
  if (Number.isNaN(d.getTime())) return NO_TIME;
  return new Intl.DateTimeFormat(locale.value.replace(/-X[AB]$/, ''), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}
