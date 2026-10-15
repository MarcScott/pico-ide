/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Settings: language, text size, developer options, and separate direction
// controls for the interface and the Blocks workspace (L10N 01, L10N 03,
// UX 03, AT 15, AT 18). Code editors always stay left to right.

import { useState } from 'preact/hooks';
import { Button, Dialog, Notice } from '../kit';
import { settings, showDialog, type Settings } from '../../app/state';
import { t, LOCALES, loadLocale, loadBlockMessages } from '../../i18n';
import { saveSettings, applyDocumentSettings } from '../../app/settings';
import { setBlockMessages } from '../../blocks/register';
import { blocklyMessagesFor } from '../../i18n/blockly-locales';

export function openSettings(): Promise<void> {
  return showDialog<void>((close) => <SettingsDialog close={close} />);
}

export async function applyLanguage(code: string): Promise<void> {
  // Block messages first: changing the locale re-creates the Blocks workspace.
  setBlockMessages(await loadBlockMessages(code), await blocklyMessagesFor(code));
  await loadLocale(code);
  applyDocumentSettings();
}

function SettingsDialog({ close }: { close: () => void }) {
  const [s, setS] = useState<Settings>(settings.value);
  const update = async (next: Settings) => {
    const languageChanged = next.language !== settings.value.language;
    setS(next);
    await saveSettings(next);
    if (languageChanged) await applyLanguage(next.language);
  };
  const locales = LOCALES.filter((l) => !l.test || s.developer);
  return (
    <Dialog title={t('settings.title')} onClose={() => close()} actions={<Button variant="primary" label={t('common.done')} onClick={() => close()} />}>
      <div class="form">
        <label class="field">
          <span>{t('settings.language')}</span>
          <select value={s.language} onChange={(e) => void update({ ...s, language: (e.target as HTMLSelectElement).value })}>
            {locales.map((l) => (
              <option key={l.code} value={l.code} lang={l.code.replace(/-X[AB]$/, '')}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          <span>{t('settings.textSize')}</span>
          <select value={s.textSize} onChange={(e) => void update({ ...s, textSize: (e.target as HTMLSelectElement).value as Settings['textSize'] })}>
            {(['small', 'medium', 'large', 'larger'] as const).map((size) => (
              <option key={size} value={size}>
                {t(`settings.textSize.${size}`)}
              </option>
            ))}
          </select>
        </label>
        <label class="check">
          <input type="checkbox" checked={s.ellie} onChange={(e) => void update({ ...s, ellie: (e.target as HTMLInputElement).checked })} />
          <span>{t('settings.ellie')}</span>
        </label>
        <label class="check">
          <input type="checkbox" checked={s.ellieMotion} disabled={!s.ellie} onChange={(e) => void update({ ...s, ellieMotion: (e.target as HTMLInputElement).checked })} />
          <span>{t('settings.ellieMotion')}</span>
        </label>
        <label class="check">
          <input type="checkbox" checked={s.showAllPorts} onChange={(e) => void update({ ...s, showAllPorts: (e.target as HTMLInputElement).checked })} />
          <span>{t('settings.showAllPorts')}</span>
        </label>
        <label class="check">
          <input type="checkbox" checked={s.developer} onChange={(e) => void update({ ...s, developer: (e.target as HTMLInputElement).checked })} />
          <span>{t('settings.developer')}</span>
        </label>
        {s.developer && (
          <fieldset class="dev-options">
            <legend>{t('settings.directionTitle')}</legend>
            <Notice kind="info">{t('settings.directionNote')}</Notice>
            <label class="field">
              <span>{t('settings.uiDirection')}</span>
              <select value={s.uiDirection} onChange={(e) => void update({ ...s, uiDirection: (e.target as HTMLSelectElement).value as Settings['uiDirection'] })}>
                <option value="auto">{t('settings.direction.auto')}</option>
                <option value="ltr">{t('settings.direction.ltr')}</option>
                <option value="rtl">{t('settings.direction.rtl')}</option>
              </select>
            </label>
            <label class="field">
              <span>{t('settings.blocksDirection')}</span>
              <select value={s.blocksDirection} onChange={(e) => void update({ ...s, blocksDirection: (e.target as HTMLSelectElement).value as Settings['blocksDirection'] })}>
                <option value="auto">{t('settings.direction.auto')}</option>
                <option value="ltr">{t('settings.direction.ltr')}</option>
                <option value="rtl">{t('settings.direction.rtl')}</option>
              </select>
            </label>
          </fieldset>
        )}
      </div>
    </Dialog>
  );
}
