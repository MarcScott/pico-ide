/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Help: getting started, how programs run (BLK 08), saving, keyboard use.

import { Button, Dialog } from '../kit';
import { showDialog } from '../../app/state';
import { t } from '../../i18n';
import { openFirmwareGuide } from './firmware';

const SECTIONS = ['start', 'connect', 'blocks', 'events', 'python', 'stop', 'saving', 'libraries', 'offline', 'keyboard', 'browsers'];

export function openHelp(): Promise<void> {
  return showDialog<void>((close) => (
    <Dialog title={t('help.title')} wide onClose={() => close()} actions={<Button variant="primary" label={t('common.close')} onClick={() => close()} />}>
      {SECTIONS.map((s) => (
        <section key={s} class="help-section">
          <h3>{t(`help.${s}.title`)}</h3>
          {t(`help.${s}.text`)
            .split('\n\n')
            .map((para, i) => (
              <p key={i}>{para}</p>
            ))}
        </section>
      ))}
      <Button
        icon="chip"
        label={t('firmware.open')}
        onClick={() => {
          close();
          void openFirmwareGuide();
        }}
      />
    </Dialog>
  ));
}
