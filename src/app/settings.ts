/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Settings are kept in the browser with projects. Language, direction and
// text size are applied to the document here.

import { localStore, settings, DEFAULT_SETTINGS, type Settings } from './state';
import { localeInfo } from '../i18n';

export async function loadSettings(): Promise<Settings> {
  const stored = (await localStore.getSetting<Partial<Settings>>('settings').catch(() => undefined)) ?? {};
  const merged = { ...DEFAULT_SETTINGS, ...stored };
  settings.value = merged;
  return merged;
}

export async function saveSettings(next: Settings): Promise<void> {
  settings.value = next;
  applyDocumentSettings();
  try {
    await localStore.setSetting('settings', next);
  } catch {
    // Settings are a convenience; failing to store them is not reported.
  }
}

const TEXT_SIZES: Record<Settings['textSize'], string> = {
  small: '87.5%',
  medium: '100%',
  large: '118.75%',
  larger: '137.5%',
};

export function uiDirection(): 'ltr' | 'rtl' {
  const s = settings.value;
  return s.uiDirection === 'auto' ? localeInfo.value.dir : s.uiDirection;
}

export function blocksDirection(): 'ltr' | 'rtl' {
  const s = settings.value;
  return s.blocksDirection === 'auto' ? localeInfo.value.dir : s.blocksDirection;
}

/** Apply language, direction and text size to <html> (L10N 03, UX 03). */
export function applyDocumentSettings(): void {
  const html = document.documentElement;
  html.lang = localeInfo.value.code.replace(/-X[AB]$/, '');
  html.dir = uiDirection();
  html.style.fontSize = TEXT_SIZES[settings.value.textSize] ?? '100%';
}
