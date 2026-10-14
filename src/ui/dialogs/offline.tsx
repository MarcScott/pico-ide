/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Offline use (OFF 01, OFF 03, OFF 04): status, preparation with progress,
// storage use, and what to do if the saved copy is missing or damaged.

import { useEffect, useState } from 'preact/hooks';
import { Button, Dialog, Notice, ProgressBar } from '../kit';
import { catalogue, offlineStatus, online, showDialog } from '../../app/state';
import { t, formatDateTime } from '../../i18n';
import { offlineSupported, prepareOffline, refreshOfflineStatus } from '../../offline/client';
import { storageEstimate } from '../../project/storage';
import { availability } from '../../app/libraries';
import { formatBytes } from '../../transport/bytes';

export function openOfflineDialog(): Promise<void> {
  return showDialog<void>((close) => <OfflineDialog close={close} />);
}

function OfflineDialog({ close }: { close: () => void }) {
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null);
  useEffect(() => {
    void refreshOfflineStatus();
    void storageEstimate().then(setEstimate);
  }, []);
  const s = offlineStatus.value;
  const supported = offlineSupported() && s.state !== 'unsupported';
  const busy = s.state === 'preparing';
  const libs = (catalogue.value?.packages ?? []).filter((p) => !p.hidden);
  return (
    <Dialog
      title={t('offline.title')}
      onClose={() => close()}
      actions={
        <>
          <Button label={t('common.close')} onClick={() => close()} />
          {supported && (
            <Button
              variant="primary"
              icon="download"
              label={s.state === 'ready' ? t('offline.checkAgain') : t('offline.prepare')}
              disabled={busy || !online.value}
              onClick={async () => {
                await prepareOffline();
                setEstimate(await storageEstimate());
              }}
            />
          )}
        </>
      }
    >
      <p>{t('offline.intro')}</p>
      {!supported && <Notice kind="warning">{t('offline.unsupported')}</Notice>}
      {s.state === 'ready' && <Notice kind="success">{t('offline.ready', { version: s.version, time: formatDateTime(s.preparedAt) })}</Notice>}
      {s.state === 'not-prepared' && supported && <Notice kind="info">{t('offline.notPrepared')}</Notice>}
      {s.state === 'incomplete' && <Notice kind="warning">{t('offline.incomplete', { count: s.missing })}</Notice>}
      {s.state === 'error' && <Notice kind="error">{t('offline.failed', { message: s.message })}</Notice>}
      {busy && (
        <div>
          <p>{t('offline.preparing')}</p>
          <ProgressBar value={s.done} max={s.total} label={t('offline.preparing')} />
        </div>
      )}
      {!online.value && s.state !== 'ready' && <Notice kind="warning">{t('offline.needConnection')}</Notice>}
      <h3>{t('offline.libraries')}</h3>
      <ul class="plain-list">
        {libs.map((p) => (
          <li key={p.id}>
            <span dir="ltr">
              {p.name} {p.version}
            </span>
            : {t(`lib.avail.${availability(p)}`)}
          </li>
        ))}
      </ul>
      {estimate && <p class="muted small">{t('offline.storage', { used: formatBytes(estimate.usage), quota: formatBytes(estimate.quota) })}</p>}
      <p class="muted small">{t('offline.cleared')}</p>
      <p class="muted small">{t('offline.installApp')}</p>
    </Dialog>
  );
}
