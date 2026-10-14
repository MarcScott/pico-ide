/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Guided MicroPython firmware installation and recovery (D 09). The UF2
// files for Pico and Pico W ship with the IDE so this works offline.
// Automatic flashing from the browser is a later phase.

import { useEffect, useState } from 'preact/hooks';
import { Button, Dialog, Notice } from '../kit';
import { showDialog, project } from '../../app/state';
import { t } from '../../i18n';
import { PROFILES, type BoardProfileId } from '../../board/profiles';
import { PicoDiagram } from '../PicoDiagram';
import { formatBytes } from '../../transport/bytes';

interface FirmwareInfo {
  micropython: string;
  released: string;
  boards: Record<string, { file: string; url: string; bundled: boolean; drive: string; size?: number; asset?: string }>;
}

export function openFirmwareGuide(): Promise<void> {
  return showDialog<void>((close) => <FirmwareGuide close={close} />);
}

function FirmwareGuide({ close }: { close: () => void }) {
  const [board, setBoard] = useState<BoardProfileId>(project.value?.board ?? 'pico');
  const [info, setInfo] = useState<FirmwareInfo | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('firmware/firmware.json')
      .then((r) => r.json())
      .then(setInfo)
      .catch(() => setFailed(true));
  }, []);
  const fw = info?.boards[board];
  return (
    <Dialog title={t('firmware.title')} onClose={() => close()} wide actions={<Button variant="primary" label={t('common.done')} onClick={() => close()} />}>
      <p>{t('firmware.intro')}</p>
      <ol class="steps steps-large">
        <li>
          <fieldset class="choices">
            <legend>{t('firmware.step.board')}</legend>
            {Object.values(PROFILES).map((p) => (
              <label key={p.id} class="choice">
                <input type="radio" name="fw-board" checked={board === p.id} onChange={() => setBoard(p.id)} />
                <span>{t(p.nameKey)}</span>
              </label>
            ))}
          </fieldset>
          <p class="muted">{t('firmware.step.boardHint')}</p>
        </li>
        <li>
          <p>{t('firmware.step.download')}</p>
          {failed && <Notice kind="warning">{t('firmware.infoMissing')}</Notice>}
          {fw &&
            (fw.bundled && fw.asset ? (
              <a class="btn btn-primary" href={fw.asset} download={fw.file}>
                {t('firmware.save', { board: t(PROFILES[board].nameKey), version: info!.micropython, size: formatBytes(fw.size ?? 0) })}
              </a>
            ) : (
              <>
                <a class="btn btn-plain" href={fw.url} target="_blank" rel="noopener noreferrer">
                  {t('firmware.saveOnline', { board: t(PROFILES[board].nameKey), version: info!.micropython })}
                </a>
                <p class="muted">{t('firmware.onlineOnly')}</p>
              </>
            ))}
          {fw && (
            <p class="muted" dir="auto">
              {t('firmware.fileName')} <code dir="ltr">{fw.file}</code>
            </p>
          )}
        </li>
        <li>
          <p>{t('firmware.step.bootsel')}</p>
          <PicoDiagram bootsel title={t('firmware.diagram')} />
        </li>
        <li>
          <p>{t('firmware.step.drive', { drive: fw?.drive ?? 'RPI-RP2' })}</p>
        </li>
        <li>
          <p>{t('firmware.step.copy')}</p>
        </li>
        <li>
          <p>{t('firmware.step.connect')}</p>
        </li>
      </ol>
      <details>
        <summary>{t('firmware.recovery.title')}</summary>
        <p>{t('firmware.recovery.text')}</p>
        <Notice kind="warning">{t('firmware.recovery.warning')}</Notice>
        <p>
          <a href="https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html#resetting-flash-memory" target="_blank" rel="noopener noreferrer">
            {t('firmware.recovery.link')}
          </a>
        </p>
      </details>
      <p class="muted">{t('firmware.managed')}</p>
    </Dialog>
  );
}
