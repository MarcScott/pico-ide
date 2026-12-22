/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Library dialogs: install preview (PKG 04), rejection (AT 05), removal
// (PKG 07) and details with licence and test record (PKG 01, QUAL 06).

import { useEffect, useState } from 'preact/hooks';
import { Button, Dialog, Notice } from '../kit';
import { showDialog } from '../../app/state';
import { t, formatDateTime } from '../../i18n';
import { formatBytes } from '../../transport/bytes';
import type { InstallPlan, RejectReason, RemovePlan } from '../../packages/installer';
import { totalSize, type CatalogueEntry } from '../../packages/catalogue';
import { PROFILES } from '../../board/profiles';

export function confirmLibraryInstall(plan: InstallPlan): Promise<boolean> {
  return showDialog<boolean>((close) => {
    const main = plan.packages[plan.packages.length - 1];
    return (
      <Dialog
        title={t('lib.install.title', { name: main.entry.name })}
        onClose={() => close(false)}
        actions={
          <>
            <Button label={t('common.cancel')} onClick={() => close(false)} />
            <Button
              variant="primary"
              icon="download"
              label={plan.conflicts.length ? t('lib.install.replaceAndInstall') : t('lib.install.confirm')}
              onClick={() => close(true)}
            />
          </>
        }
      >
        {plan.packages.map((pkg) => (
          <section key={pkg.entry.id} class="plan-section">
            <h3>
              <span dir="ltr">
                {pkg.entry.name} {pkg.entry.version}
              </span>
              {pkg.replacing && <span class="badge badge-info">{t('lib.install.replacing', { version: pkg.replacing })}</span>}
            </h3>
            <table class="file-table">
              <thead>
                <tr>
                  <th scope="col">{t('startup.col.file')}</th>
                  <th scope="col">{t('startup.col.change')}</th>
                  <th scope="col">{t('startup.col.size')}</th>
                </tr>
              </thead>
              <tbody>
                {pkg.files.map((f) => (
                  <tr key={f.to}>
                    <td dir="ltr">
                      <code>{f.to}</code>
                    </td>
                    <td>
                      <span class={`badge badge-${f.foreign ? 'warning' : f.action === 'unchanged' ? 'neutral' : 'info'}`}>
                        {f.foreign ? t('lib.install.foreign') : t(`startup.action.${f.action}`)}
                      </span>
                    </td>
                    <td>{formatBytes(f.size)}</td>
                  </tr>
                ))}
                {pkg.obsolete.map((p) => (
                  <tr key={p}>
                    <td dir="ltr">
                      <code>{p}</code>
                    </td>
                    <td>
                      <span class="badge badge-neutral">{t('lib.install.obsolete')}</span>
                    </td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
        <p>{t('lib.install.space', { write: formatBytes(plan.bytesToWrite), free: formatBytes(plan.freeBytes) })}</p>
        {plan.conflicts.length > 0 && <Notice kind="warning">{t('lib.install.conflicts', { files: plan.conflicts.join(', ') })}</Notice>}
        {plan.shadows.length > 0 && <Notice kind="warning">{t('lib.install.shadows', { files: plan.shadows.join(', ') })}</Notice>}
        <p class="muted">{t('lib.install.note')}</p>
      </Dialog>
    );
  });
}

export function rejectionText(r: RejectReason): string {
  const params: Record<string, string | number> = { ...r.params };
  if (r.key === 'lib.reject.board') params.board = t(PROFILES[r.params.board as keyof typeof PROFILES]?.nameKey ?? r.params.board);
  if (r.key === 'lib.reject.space') {
    params.needed = formatBytes(r.params.needed);
    params.free = formatBytes(r.params.free);
  }
  return t(r.key, params);
}

export function showLibraryRejection(r: RejectReason): Promise<void> {
  return showDialog<void>((close) => (
    <Dialog title={t('lib.reject.title')} role="alertdialog" onClose={() => close()} actions={<Button variant="primary" label={t('common.ok')} onClick={() => close()} />}>
      <Notice kind="error">{rejectionText(r)}</Notice>
      <p class="muted">{t('lib.reject.unchanged')}</p>
    </Dialog>
  ));
}

/** Returns 'owned' to remove unchanged files, 'all' to include changed ones, or null. */
export function confirmLibraryRemove(entry: CatalogueEntry, plan: RemovePlan): Promise<'owned' | 'all' | null> {
  return showDialog<'owned' | 'all' | null>((close) => (
    <Dialog
      title={t('lib.remove.title', { name: entry.name })}
      role="alertdialog"
      onClose={() => close(null)}
      actions={
        <>
          <Button label={t('common.cancel')} onClick={() => close(null)} />
          {plan.modified.length > 0 && <Button variant="danger" label={t('lib.remove.includeChanged')} onClick={() => close('all')} />}
          <Button variant={plan.modified.length ? 'primary' : 'danger'} icon="trash" label={t('lib.remove.confirm')} disabled={plan.neededBy.length > 0} onClick={() => close('owned')} />
        </>
      }
    >
      {plan.neededBy.length > 0 && <Notice kind="error">{t('lib.remove.neededBy', { names: plan.neededBy.join(', ') })}</Notice>}
      <p>{t('lib.remove.files')}</p>
      <ul class="file-list" dir="ltr">
        {plan.remove.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {plan.modified.length > 0 && (
        <Notice kind="warning">
          {t('lib.remove.modified')}
          <ul class="file-list" dir="ltr">
            {plan.modified.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Notice>
      )}
      <p class="muted">{t('lib.remove.othersSafe')}</p>
    </Dialog>
  ));
}

export function showLibraryDetails(entry: CatalogueEntry): Promise<void> {
  return showDialog<void>((close) => <Details entry={entry} close={close} />);
}

function Details({ entry, close }: { entry: CatalogueEntry; close: () => void }) {
  const [licence, setLicence] = useState<string | null>(null);
  useEffect(() => {
    if (!entry.licenseAsset) return;
    fetch(entry.licenseAsset)
      .then((r) => (r.ok ? r.text() : null))
      .then(setLicence)
      .catch(() => setLicence(null));
  }, [entry]);
  return (
    <Dialog title={entry.name} wide onClose={() => close()} actions={<Button variant="primary" label={t('common.close')} onClick={() => close()} />}>
      <p>{t(`lib.summary.${entry.id}`) === `lib.summary.${entry.id}` ? entry.summary : t(`lib.summary.${entry.id}`)}</p>
      <dl class="details">
        <dt>{t('lib.details.version')}</dt>
        <dd dir="ltr">{entry.version}</dd>
        <dt>{t('lib.details.licence')}</dt>
        <dd dir="ltr">{entry.license}</dd>
        <dt>{t('lib.details.source')}</dt>
        <dd dir="ltr">
          {entry.source.type === 'micropython-lib' ? 'micropython-lib' : 'PyPI'}: {entry.source.project} ({entry.source.filename}, SHA-256 {entry.source.sha256.slice(0, 12)}…)
        </dd>
        <dt>{t('lib.details.homepage')}</dt>
        <dd dir="ltr">
          <a href={entry.homepage} target="_blank" rel="noopener noreferrer">
            {entry.homepage}
          </a>
        </dd>
        <dt>{t('lib.details.boards')}</dt>
        <dd>{entry.boards.map((b) => t(PROFILES[b].nameKey)).join(', ')}</dd>
        <dt>{t('lib.details.firmware')}</dt>
        <dd dir="ltr">MicroPython {entry.micropython}+</dd>
        <dt>{t('lib.details.dependencies')}</dt>
        <dd dir="ltr">{entry.dependencies.length ? entry.dependencies.map((d) => `${d.id} ${d.version}`).join(', ') : t('lib.details.none')}</dd>
        <dt>{t('lib.details.files')}</dt>
        <dd dir="ltr">
          {entry.files.map((f) => f.to).join(', ')} ({formatBytes(totalSize(entry))})
        </dd>
        <dt>{t('lib.details.tested')}</dt>
        <dd>
          {entry.tested.length
            ? entry.tested.map((r) => t(`lib.details.tested.${r.scope}`, { board: t(PROFILES[r.board].nameKey), firmware: r.firmware, date: formatDateTime(r.date) })).join('; ')
            : t('lib.details.notTested')}
        </dd>
      </dl>
      {entry.exampleNeeds && <Notice kind="info">{entry.exampleNeeds}</Notice>}
      <h3>{t('lib.details.example')}</h3>
      <pre class="code-block" dir="ltr">
        {entry.example}
      </pre>
      {licence && (
        <details>
          <summary>{t('lib.details.licenceText')}</summary>
          <pre class="code-block" dir="ltr">
            {licence}
          </pre>
        </details>
      )}
    </Dialog>
  );
}
