/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Connection dialogs: problems with next steps (CON 03), board profile
// confirmation (CON 02) and repair after an interrupted transfer (AT 09).

import { useState } from 'preact/hooks';
import { Button, Dialog, Notice } from '../kit';
import { showDialog, type JournalRecord } from '../../app/state';
import { t, formatDateTime } from '../../i18n';
import type { TransportError } from '../../transport/errors';
import { connectionErrorKey } from '../../app/errors';
import { PROFILES, type BoardProfileId } from '../../board/profiles';
import { openFirmwareGuide } from './firmware';

/** Steps to try for each problem, as translation keys. */
const STEPS: Partial<Record<TransportError['code'], string[]>> = {
  'unsupported-browser': ['conn.steps.browser1', 'conn.steps.browser2'],
  'insecure-context': ['conn.steps.secure1'],
  'blocked-by-policy': ['conn.steps.policy1', 'conn.steps.policy2'],
  'port-busy': ['conn.steps.busy1', 'conn.steps.busy2', 'conn.steps.busy3'],
  'open-failed': ['conn.steps.replug', 'conn.steps.busy1'],
  'not-micropython': ['conn.steps.firmware1', 'conn.steps.firmware2'],
  'program-wont-stop': ['conn.steps.wontStop1', 'conn.steps.wontStop2'],
  timeout: ['conn.steps.replug', 'conn.steps.cable'],
  'device-lost': ['conn.steps.replug', 'conn.steps.cable'],
  protocol: ['conn.steps.replug'],
};

export function showConnectionProblem(err: TransportError): Promise<void> {
  return showDialog<void>((close) => {
    const steps = STEPS[err.code] ?? ['conn.steps.replug'];
    const firmware = err.code === 'not-micropython' || err.code === 'program-wont-stop';
    return (
      <Dialog
        title={t('conn.problem.title')}
        role="alertdialog"
        onClose={() => close()}
        actions={
          <>
            {firmware && (
              <Button
                label={t('firmware.open')}
                icon="chip"
                onClick={() => {
                  close();
                  void openFirmwareGuide();
                }}
              />
            )}
            <Button variant="primary" label={t('common.ok')} onClick={() => close()} />
          </>
        }
      >
        <Notice kind="error">{t(connectionErrorKey(err))}</Notice>
        <h3>{t('conn.problem.try')}</h3>
        <ol class="steps">
          {steps.map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ol>
        <p class="muted">{t('conn.problem.projectSafe')}</p>
        {err.message && (
          <details>
            <summary>{t('common.technicalDetails')}</summary>
            <pre class="code-block" dir="ltr">
              {err.code}: {err.message}
              {err.detail ? `\n${err.detail}` : ''}
            </pre>
          </details>
        )}
      </Dialog>
    );
  });
}

export function confirmBoardProfile(
  guess: BoardProfileId,
  current: BoardProfileId,
  certainty: 'certain' | 'likely' | 'unknown',
): Promise<BoardProfileId | null> {
  return showDialog<BoardProfileId | null>((close) => <ProfileDialog guess={guess} current={current} certainty={certainty} close={close} />);
}

function ProfileDialog(props: {
  guess: BoardProfileId;
  current: BoardProfileId;
  certainty: 'certain' | 'likely' | 'unknown';
  close: (v: BoardProfileId | null) => void;
}) {
  const [choice, setChoice] = useState<BoardProfileId>(props.guess);
  return (
    <Dialog
      title={t('board.confirm.title')}
      onClose={() => props.close(null)}
      actions={
        <>
          <Button label={t('board.confirm.keep', { board: t(PROFILES[props.current].nameKey) })} onClick={() => props.close(null)} />
          <Button variant="primary" label={t('board.confirm.use')} onClick={() => props.close(choice)} />
        </>
      }
    >
      <p>
        {props.certainty === 'unknown'
          ? t('board.confirm.unknown')
          : t('board.confirm.different', { board: t(PROFILES[props.guess].nameKey), project: t(PROFILES[props.current].nameKey) })}
      </p>
      <fieldset class="choices">
        <legend>{t('board.confirm.which')}</legend>
        {Object.values(PROFILES).map((p) => (
          <label key={p.id} class="choice">
            <input type="radio" name="profile" checked={choice === p.id} onChange={() => setChoice(p.id)} />
            <span>
              {t(p.nameKey)}
              {!p.validated && <span class="badge badge-warning">{t('board.notValidated')}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      <p class="muted">{t('board.confirm.why')}</p>
    </Dialog>
  );
}

/** Returns true to repair now, false to forget it, null to decide later. */
export function showUnfinishedTransfer(record: JournalRecord, packages: string[], temps: string[]): Promise<boolean | null> {
  return showDialog<boolean | null>((close) => {
    const done = record.files.filter((f) => f.done);
    const pending = record.files.filter((f) => !f.done);
    return (
      <Dialog
        title={t('repair.title')}
        role="alertdialog"
        onClose={() => close(null)}
        actions={
          <>
            <Button label={t('repair.later')} onClick={() => close(null)} />
            <Button label={t('repair.dismiss')} onClick={() => close(false)} />
            <Button variant="primary" icon="refresh" label={t('repair.now')} onClick={() => close(true)} />
          </>
        }
      >
        <Notice kind="warning">
          {record.startedAt
            ? t(`repair.what.${record.kind}`, { detail: record.detail, time: formatDateTime(record.startedAt) })
            : t('repair.what.unknown')}
        </Notice>
        {done.length > 0 && (
          <>
            <h3>{t('repair.completed')}</h3>
            <ul class="file-list" dir="ltr">
              {done.map((f) => (
                <li key={f.path}>{f.path}</li>
              ))}
            </ul>
          </>
        )}
        {pending.length > 0 && (
          <>
            <h3>{t('repair.needsRepair')}</h3>
            <ul class="file-list" dir="ltr">
              {pending.map((f) => (
                <li key={f.path}>{f.path}</li>
              ))}
            </ul>
          </>
        )}
        {packages.length > 0 && <p>{t('repair.packages', { names: packages.join(', ') })}</p>}
        {temps.length > 0 && <p>{t('repair.temps', { count: temps.length })}</p>}
        <p class="muted">{t('repair.safe')}</p>
      </Dialog>
    );
  });
}
