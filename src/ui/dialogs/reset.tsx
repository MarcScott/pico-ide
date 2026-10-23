/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Clear everything this IDE stored in the browser, for shared computers
// (QUAL 03). The user is offered an export first.

import { useState } from 'preact/hooks';
import { Button, Dialog, Notice } from '../kit';
import { localStore, projectList, showDialog } from '../../app/state';
import { t } from '../../i18n';
import { forgetOffline } from '../../offline/client';
import { exportAllProjects, saveNow } from '../../app/projects';

export function openResetData(): Promise<void> {
  return showDialog<void>((close) => <ResetDialog close={close} />);
}

function ResetDialog({ close }: { close: () => void }) {
  const [exported, setExported] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const word = t('reset.confirmWord');
  return (
    <Dialog
      title={t('reset.title')}
      role="alertdialog"
      onClose={() => close()}
      actions={
        <>
          <Button label={t('common.cancel')} onClick={() => close()} />
          <Button
            variant="danger"
            icon="trash"
            label={t('reset.confirm')}
            disabled={confirmText.trim().toLowerCase() !== word.toLowerCase()}
            onClick={async () => {
              // Finish a save that is still waiting, such as the one exporting starts. Left until
              // after the delete, it would put the open project back, and the browser would ask
              // whether to leave the page with changes not saved.
              await saveNow();
              await localStore.clearAll();
              await forgetOffline();
              location.reload();
            }}
          />
        </>
      }
    >
      <Notice kind="warning">{t('reset.warning', { count: projectList.value.length })}</Notice>
      <p>{t('reset.exportFirst')}</p>
      <Button
        icon="download"
        label={t('reset.exportAll')}
        onClick={async () => {
          await exportAllProjects();
          setExported(true);
        }}
      />
      {exported && <p class="small">{t('reset.exported')}</p>}
      <label class="field">
        <span>{t('reset.typeToConfirm', { word })}</span>
        <input type="text" value={confirmText} onInput={(e) => setConfirmText((e.target as HTMLInputElement).value)} />
      </label>
      <p class="muted small">{t('reset.picoUnaffected')}</p>
    </Dialog>
  );
}
