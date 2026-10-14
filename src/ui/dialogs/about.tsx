/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// About: versions for troubleshooting, the tested compatibility matrix,
// privacy, and third-party licences (QUAL 02, QUAL 03, QUAL 06).

import { useEffect, useState } from 'preact/hooks';
import * as Blockly from 'blockly/core';
import { Button, Dialog } from '../kit';
import { catalogue, connection, offlineStatus, showDialog } from '../../app/state';
import { t } from '../../i18n';
import { APP_VERSION } from '../../project/archive';
import { BLOCKSET_VERSION, GENERATOR_VERSION, PROJECT_FORMAT_VERSION } from '../../project/model';
import { PROFILES } from '../../board/profiles';

interface Notice {
  name: string;
  version: string;
  license: string;
  text: string;
}

export function openAbout(): Promise<void> {
  return showDialog<void>((close) => <About close={close} />);
}

function About({ close }: { close: () => void }) {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  useEffect(() => {
    fetch('licenses.json')
      .then((r) => (r.ok ? r.json() : []))
      .then(setNotices)
      .catch(() => setNotices([]));
  }, []);
  const board = connection.board.value;
  const versions = [
    ['app', APP_VERSION],
    ['blockly', Blockly.VERSION],
    ['projectFormat', String(PROJECT_FORMAT_VERSION)],
    ['blockset', String(BLOCKSET_VERSION)],
    ['generator', String(GENERATOR_VERSION)],
    ['offline', offlineStatus.value.state === 'ready' ? offlineStatus.value.version : t('about.notPrepared')],
    ['board', board ? `${board.machine} · MicroPython ${board.version} (${board.build || '?'})` : t('about.noBoard')],
    ['libraries', (catalogue.value?.packages ?? []).filter((p) => !p.hidden).map((p) => `${p.name} ${p.version}`).join(', ')],
    ['browser', navigator.userAgent],
  ];
  const copy = versions.map(([k, v]) => `${t(`about.v.${k}`)}: ${v}`).join('\n');
  return (
    <Dialog title={t('about.title')} wide onClose={() => close()} actions={<Button variant="primary" label={t('common.close')} onClick={() => close()} />}>
      <p>{t('about.intro')}</p>
      <h3>{t('about.versions')}</h3>
      <dl class="details" dir="auto">
        {versions.map(([k, v]) => (
          <>
            <dt>{t(`about.v.${k}`)}</dt>
            <dd dir="ltr">{v}</dd>
          </>
        ))}
      </dl>
      <Button icon="copy" label={t('about.copyVersions')} onClick={() => void navigator.clipboard?.writeText(copy)} />
      <h3>{t('about.compatibility')}</h3>
      <table class="file-table">
        <thead>
          <tr>
            <th scope="col">{t('about.col.board')}</th>
            <th scope="col">{t('about.col.firmware')}</th>
            <th scope="col">{t('about.col.status')}</th>
          </tr>
        </thead>
        <tbody>
          {Object.values(PROFILES).map((p) => (
            <tr key={p.id}>
              <td>{t(p.nameKey)}</td>
              <td dir="ltr">MicroPython 1.29.0</td>
              <td>{p.validated ? t('about.tested') : t('about.notTested')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="muted small">{t('about.browsers')}</p>
      <h3>{t('about.privacy')}</h3>
      <p>{t('about.privacyText')}</p>
      <h3>{t('about.licences')}</h3>
      <p>{t('about.ownLicence')}</p>
      {notices === null ? (
        <p>{t('common.loading')}</p>
      ) : (
        notices.map((n) => (
          <details key={n.name}>
            <summary dir="ltr">
              {n.name} {n.version} — {n.license}
            </summary>
            <pre class="code-block" dir="ltr">
              {n.text}
            </pre>
          </details>
        ))
      )}
    </Dialog>
  );
}
