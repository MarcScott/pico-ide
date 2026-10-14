/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Library catalogue (PKG 01, OFF 03, PKG 09): search, offline availability,
// what is on the Pico, install, update, remove, repair, details, examples
// and library packs.

import { useState } from 'preact/hooks';
import { boardLibraries, catalogue, connection, consoleModel, settings, storedLibraries, canUseBoard, online } from '../../app/state';
import { t } from '../../i18n';
import { Button, Notice, chooseFiles, downloadBytes } from '../kit';
import { availability, downloadPackage, exportPack, forgetStoredLibrary, importPack, LibraryUnavailable, refreshBoardLibraries } from '../../app/libraries';
import { installLibrary, removeLibrary } from '../../app/board';
import { searchCatalogue, entryKey, type CatalogueEntry } from '../../packages/catalogue';
import type { PackageState } from '../../packages/installer';
import { showLibraryDetails } from '../dialogs/libraries';
import { alertDialog } from '../dialogs/basic';
import { newProject } from '../../app/projects';
import { formatBytes } from '../../transport/bytes';
import { totalSize } from '../../packages/catalogue';

export function LibrariesPanel() {
  const [query, setQuery] = useState('');
  const cat = catalogue.value;
  if (!cat) {
    return (
      <div class="panel">
        <Notice kind="error">{t('lib.catalogueMissing')}</Notice>
      </div>
    );
  }
  const list = searchCatalogue(cat, query, settings.value.developer);
  const states = boardLibraries.value?.states ?? null;
  const connected = connection.isConnected.value;
  return (
    <div class="panel">
      <label class="field">
        <span>{t('lib.search')}</span>
        <input type="search" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} placeholder={t('lib.searchPlaceholder')} />
      </label>
      {connected && (
        <div class="panel-actions">
          <Button icon="refresh" label={t('lib.checkPico')} disabled={!canUseBoard.value} onClick={() => void refreshBoardLibraries()} />
        </div>
      )}
      <ul class="library-list" aria-label={t('lib.title')}>
        {list.map((entry) => (
          <LibraryCard key={entry.id} entry={entry} state={states?.find((s) => s.id === entry.id) ?? null} connected={connected} />
        ))}
        {list.length === 0 && <li class="muted">{t('lib.noMatch')}</li>}
      </ul>
      <div class="panel-actions">
        <Button
          icon="download"
          label={t('lib.pack.export')}
          onClick={async () => {
            const entries = cat.packages.filter((p) => !p.hidden && (p.bundled || storedLibraries.value.has(entryKey(p))));
            try {
              const data = await exportPack(entries);
              downloadBytes(`pico-libraries-${new Date().toISOString().slice(0, 10)}.libpack.zip`, data, 'application/zip');
              consoleModel.notice(t('lib.pack.exported', { count: entries.length }), 'success');
            } catch (err) {
              await alertDialog({ title: t('lib.pack.export'), message: (err as Error).message, kind: 'error' });
            }
          }}
        />
        <Button
          icon="upload"
          label={t('lib.pack.import')}
          onClick={async () => {
            const [file] = await chooseFiles('.zip', false);
            if (!file) return;
            try {
              const result = await importPack(new Uint8Array(await file.arrayBuffer()));
              await alertDialog({
                title: t('lib.pack.import'),
                kind: result.skipped.length ? 'warning' : 'success',
                message: (
                  <>
                    <p>{t('lib.pack.imported', { count: result.imported.length, names: result.imported.join(', ') || '—' })}</p>
                    {result.skipped.map((s) => (
                      <p key={s.name}>{t(s.key, { name: s.name })}</p>
                    ))}
                  </>
                ),
              });
            } catch (err) {
              await alertDialog({ title: t('lib.pack.import'), message: (err as Error).message, kind: 'error' });
            }
          }}
        />
      </div>
      <p class="muted small">{t('lib.note')}</p>
    </div>
  );
}

function statusLabel(state: PackageState | null): { text: string; kind: string } | null {
  if (!state) return null;
  switch (state.status) {
    case 'installed':
      return { text: state.shadows.length ? t('lib.status.shadowed') : t('lib.status.installed'), kind: state.shadows.length ? 'warning' : 'ok' };
    case 'not-installed':
      return { text: t('lib.status.notInstalled'), kind: 'neutral' };
    case 'partial':
      return { text: t('lib.status.partial'), kind: 'error' };
    case 'modified':
      return { text: t('lib.status.modified'), kind: 'warning' };
    case 'other-version':
      return { text: t('lib.status.otherVersion', { version: state.installedVersion ?? '?' }), kind: 'warning' };
    case 'foreign':
      return { text: t('lib.status.foreign'), kind: 'warning' };
  }
}

function LibraryCard({ entry, state, connected }: { entry: CatalogueEntry; state: PackageState | null; connected: boolean }) {
  const avail = availability(entry);
  const status = connected ? statusLabel(state) : null;
  const ready = canUseBoard.value;
  const summaryKey = `lib.summary.${entry.id}`;
  const summary = t(summaryKey) === summaryKey ? entry.summary : t(summaryKey);
  const installed = state?.status === 'installed';
  const needsRepair = state?.status === 'partial' || state?.status === 'modified';
  return (
    <li class="library-card">
      <div class="library-head">
        <h3 dir="ltr">{entry.name}</h3>
        <span class="muted" dir="ltr">
          {entry.version}
        </span>
        {entry.hidden && <span class="badge badge-neutral">{t('lib.testFixture')}</span>}
      </div>
      <p class="small">{summary}</p>
      <div class="badges">
        <span class={`badge badge-${avail === 'online' ? 'neutral' : 'ok'}`}>{t(`lib.avail.${avail}`)}</span>
        <span class="badge badge-neutral" dir="ltr">
          {entry.license}
        </span>
        <span class="badge badge-neutral">{formatBytes(totalSize(entry))}</span>
        {status && <span class={`badge badge-${status.kind}`}>{status.text}</span>}
      </div>
      <div class="card-actions">
        {connected && !installed && (
          <Button variant="primary" icon="download" label={needsRepair ? t('lib.repair') : state?.status === 'other-version' || state?.status === 'foreign' ? t('lib.replace') : t('lib.install')} disabled={!ready} onClick={() => void installLibrary(entry, { repair: needsRepair })} />
        )}
        {connected && state?.managed && <Button variant="quiet" icon="trash" label={t('lib.remove')} disabled={!ready} onClick={() => void removeLibrary(entry)} />}
        <Button variant="quiet" icon="info" label={t('lib.details')} onClick={() => void showLibraryDetails(entry)} />
        <Button
          variant="quiet"
          icon="code"
          label={t('lib.tryExample')}
          onClick={() =>
            void newProject({
              name: t('lib.exampleProject', { name: entry.name }),
              mode: 'python',
              starter: {
                id: `example-${entry.id}`,
                nameKey: '',
                descriptionKey: '',
                mode: 'python',
                hardwareKeys: [],
                dependencies: [{ name: entry.id, version: entry.version }],
                files: [{ path: 'main.py', content: entry.example }],
              },
            })
          }
        />
        {avail === 'online' && (
          <Button
            variant="quiet"
            icon="download"
            label={t('lib.saveOffline')}
            disabled={!online.value}
            onClick={async () => {
              try {
                await downloadPackage(entry);
                consoleModel.notice(t('lib.savedOffline', { name: entry.name }), 'success');
              } catch (err) {
                const reason = err instanceof LibraryUnavailable ? err.reason : 'download-failed';
                await alertDialog({ title: t('lib.unavailable.title'), message: t(`lib.unavailable.${reason}`, { name: entry.name }), kind: 'error' });
              }
            }}
          />
        )}
        {avail === 'stored' && <Button variant="quiet" icon="trash" label={t('lib.forget')} onClick={() => void forgetStoredLibrary(entry)} />}
      </div>
      {entry.exampleNeeds && <p class="muted small">{t('lib.exampleNeeds', { needs: entry.exampleNeeds })}</p>}
    </li>
  );
}
