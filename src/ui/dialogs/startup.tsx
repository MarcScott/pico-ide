/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// "Install to run on power up" preview (RUN 03, FILE 02): which files will
// be written or replaced, with an option to back up the old ones first.

import { useState } from 'preact/hooks';
import { Button, Dialog, Notice } from '../kit';
import { showDialog } from '../../app/state';
import { t } from '../../i18n';
import { formatBytes } from '../../transport/bytes';

export interface StartupPlanFile {
  path: string;
  size: number;
  action: 'new' | 'replace' | 'unchanged';
  currentSize: number;
}

/** `usesModel`: the program uses a Teachable Machine model, which needs the IDE. */
export function confirmStartupInstall(plan: StartupPlanFile[], usesModel = false): Promise<{ backup: boolean } | null> {
  return showDialog<{ backup: boolean } | null>((close) => <StartupDialog plan={plan} usesModel={usesModel} close={close} />);
}

function StartupDialog({ plan, usesModel, close }: { plan: StartupPlanFile[]; usesModel: boolean; close: (v: { backup: boolean } | null) => void }) {
  const replacing = plan.filter((f) => f.action === 'replace');
  const [backup, setBackup] = useState(true);
  const nothing = plan.every((f) => f.action === 'unchanged');
  return (
    <Dialog
      title={t('startup.title')}
      onClose={() => close(null)}
      actions={
        <>
          <Button label={t('common.cancel')} onClick={() => close(null)} />
          <Button variant="primary" icon="power" label={t('startup.confirm')} onClick={() => close({ backup })} />
        </>
      }
    >
      <p>{t('startup.intro')}</p>
      {usesModel && <Notice kind="warning">{t('startup.teachable')}</Notice>}
      {nothing && <Notice kind="info">{t('startup.nothingChanged')}</Notice>}
      <table class="file-table">
        <thead>
          <tr>
            <th scope="col">{t('startup.col.file')}</th>
            <th scope="col">{t('startup.col.change')}</th>
            <th scope="col">{t('startup.col.size')}</th>
          </tr>
        </thead>
        <tbody>
          {plan.map((f) => (
            <tr key={f.path}>
              <td dir="ltr">
                <code>{f.path}</code>
              </td>
              <td>
                <span class={`badge badge-${f.action === 'replace' ? 'warning' : f.action === 'new' ? 'info' : 'neutral'}`}>
                  {t(`startup.action.${f.action}`)}
                </span>
              </td>
              <td>{formatBytes(f.size)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {replacing.length > 0 && (
        <>
          <Notice kind="warning">{t('startup.replaceWarning', { count: replacing.length })}</Notice>
          <label class="check">
            <input type="checkbox" checked={backup} onChange={(e) => setBackup((e.target as HTMLInputElement).checked)} />
            <span>{t('startup.backup')}</span>
          </label>
        </>
      )}
      <p class="muted">{t('startup.otherFiles')}</p>
    </Dialog>
  );
}
