/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Dialogs used around Run and Stop.

import { Button, Dialog, Notice } from '../kit';
import { reveal, showDialog } from '../../app/state';
import { t } from '../../i18n';
import type { Problem } from '../../blocks/validate';
import type { CatalogueEntry } from '../../packages/catalogue';
import type { PackageState } from '../../packages/installer';

export function problemText(p: Problem): string {
  const params = { ...(p.params ?? {}) };
  if (typeof params.typeKey === 'string' && params.typeKey) params.type = t(params.typeKey);
  return t(p.key, params);
}

/** Errors must be fixed before Run (BLK 05, BLK 07, AT 11). */
export function showRunProblems(problems: Problem[]): Promise<void> {
  const errors = problems.filter((p) => p.severity === 'error');
  const warnings = problems.filter((p) => p.severity === 'warning');
  return showDialog<void>((close) => (
    <Dialog title={t('run.problems.title')} role="alertdialog" onClose={() => close()} actions={<Button variant="primary" label={t('common.ok')} onClick={() => close()} />}>
      <Notice kind="error">{t('run.problems.intro', { count: errors.length })}</Notice>
      <ul class="problem-list">
        {errors.map((p, i) => (
          <li key={i}>
            <button
              type="button"
              class="link"
              onClick={() => {
                if (p.blockId) reveal.value = { blockId: p.blockId };
                close();
              }}
            >
              {problemText(p)}
            </button>
          </li>
        ))}
      </ul>
      {warnings.length > 0 && (
        <>
          <h3>{t('run.problems.warnings')}</h3>
          <ul class="problem-list">
            {warnings.map((p, i) => (
              <li key={i}>{problemText(p)}</li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  ));
}

export interface LibraryNeed {
  entry: CatalogueEntry;
  state: PackageState | null;
  /** Version recorded in the project. */
  wantedVersion: string;
}

/**
 * Explain what is missing or different before running (PKG 06, AT 05).
 * Returns 'install' to install or repair, 'run' to run anyway, or 'cancel'.
 */
export function askAboutLibraries(needs: LibraryNeed[]): Promise<'install' | 'run' | 'cancel'> {
  const missing = needs.filter((n) => !n.state || n.state.status !== 'installed');
  return showDialog<'install' | 'run' | 'cancel'>((close) => (
    <Dialog
      title={t('run.libs.title')}
      onClose={() => close('cancel')}
      actions={
        <>
          <Button label={t('common.cancel')} onClick={() => close('cancel')} />
          <Button label={t('run.libs.runAnyway')} onClick={() => close('run')} />
          {missing.length > 0 ? (
            <Button variant="primary" icon="download" label={t('run.libs.install')} onClick={() => close('install')} />
          ) : (
            <Button variant="primary" label={t('run.libs.useInstalled')} onClick={() => close('install')} />
          )}
        </>
      }
    >
      <ul class="plain-list">
        {needs.map((n) => (
          <li key={n.entry.id}>
            <strong dir="ltr">{n.entry.name}</strong>: {describeNeed(n)}
          </li>
        ))}
      </ul>
      <p class="muted">{t('run.libs.note')}</p>
    </Dialog>
  ));
}

function describeNeed(n: LibraryNeed): string {
  const shadows = n.state?.shadows ?? [];
  const parts: string[] = [];
  switch (n.state?.status ?? 'not-installed') {
    case 'not-installed':
      parts.push(t('run.libs.notInstalled', { version: n.entry.version }));
      break;
    case 'partial':
      parts.push(t('run.libs.partial'));
      break;
    case 'modified':
      parts.push(t('run.libs.modified'));
      break;
    case 'other-version':
      parts.push(t('run.libs.otherVersion', { installed: n.state?.installedVersion ?? '?', version: n.entry.version }));
      break;
    case 'foreign':
      parts.push(t('run.libs.foreign', { version: n.entry.version }));
      break;
  }
  if (n.wantedVersion !== n.entry.version) {
    parts.push(t('run.libs.versionConflict', { wanted: n.wantedVersion, available: n.entry.version }));
  }
  if (shadows.length) parts.push(t('run.libs.shadowed', { files: shadows.join(', ') }));
  return parts.join(' ');
}

/** Recovery when the board did not acknowledge Stop (RUN 02, AT 10). */
export function showStopFailed(): Promise<'retry' | 'disconnect' | 'wait'> {
  return showDialog<'retry' | 'disconnect' | 'wait'>((close) => (
    <Dialog
      title={t('stopFailed.title')}
      role="alertdialog"
      onClose={() => close('wait')}
      actions={
        <>
          <Button label={t('stopFailed.wait')} onClick={() => close('wait')} />
          <Button label={t('stopFailed.disconnect')} onClick={() => close('disconnect')} />
          <Button variant="primary" icon="stop" label={t('stopFailed.retry')} onClick={() => close('retry')} />
        </>
      }
    >
      <Notice kind="error">{t('stopFailed.message')}</Notice>
      <h3>{t('conn.problem.try')}</h3>
      <ol class="steps">
        <li>{t('stopFailed.step1')}</li>
        <li>{t('stopFailed.step2')}</li>
        <li>{t('stopFailed.step3')}</li>
      </ol>
      <p class="muted">{t('stopFailed.hardware')}</p>
    </Dialog>
  ));
}
