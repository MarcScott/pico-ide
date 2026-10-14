/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Project dialogs: new (with starter projects), open and manage, import,
// rename (PROJ 01, PROJ 03, UX 04).

import { useState } from 'preact/hooks';
import { Button, Dialog, Icon, Notice, chooseFiles, downloadBytes } from '../kit';
import { project, projectList, showDialog } from '../../app/state';
import { t, formatDateTime } from '../../i18n';
import { STARTERS, type Starter } from '../../project/starters';
import {
  deleteProject,
  duplicateProject,
  importFiles,
  newProject,
  openProject,
  renameProject,
  saveNow,
  type ImportedItem,
} from '../../app/projects';
import { confirm, prompt, alertDialog } from './basic';
import { exportFileName, exportProject, ImportError } from '../../project/archive';
import type { Project } from '../../project/model';

export function openNewProjectDialog(): Promise<void> {
  return showDialog<void>((close) => <NewProject close={close} />);
}

function NewProject({ close }: { close: () => void }) {
  const [name, setName] = useState(t('project.defaultName'));
  const [mode, setMode] = useState<'blocks' | 'python'>('blocks');
  const [starter, setStarter] = useState<string>('');
  const starters = STARTERS.filter((s) => s.mode === mode);
  const chosen = starters.find((s) => s.id === starter);
  const create = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    await newProject({ name: name.trim(), mode, starter: chosen });
    close();
  };
  return (
    <Dialog title={t('project.new')} wide onClose={() => close()}>
      <form class="form" onSubmit={create}>
        <label class="field">
          <span>{t('project.name')}</span>
          <input type="text" value={name} data-autofocus required maxLength={80} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <fieldset class="choices mode-choices">
          <legend>{t('project.chooseMode')}</legend>
          {(['blocks', 'python'] as const).map((m) => (
            <label key={m} class={`mode-card${mode === m ? ' selected' : ''}`}>
              <input
                type="radio"
                name="mode"
                checked={mode === m}
                onChange={() => {
                  setMode(m);
                  setStarter('');
                }}
              />
              <Icon name={m === 'blocks' ? 'blocks' : 'code'} size={28} />
              <span>
                <strong>{t(`mode.${m}`)}</strong>
                <span class="muted small">{t(`mode.${m}.explain`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset class="choices">
          <legend>{t('project.startWith')}</legend>
          <label class="choice">
            <input type="radio" name="starter" checked={starter === ''} onChange={() => setStarter('')} />
            <span>{t('project.empty')}</span>
          </label>
          {starters.map((s) => (
            <StarterOption key={s.id} starter={s} checked={starter === s.id} onChange={() => setStarter(s.id)} />
          ))}
        </fieldset>
        <div class="dialog-actions">
          <Button label={t('common.cancel')} onClick={() => close()} />
          <Button type="submit" variant="primary" icon="plus" label={t('project.create')} />
        </div>
      </form>
    </Dialog>
  );
}

function StarterOption({ starter, checked, onChange }: { starter: Starter; checked: boolean; onChange: () => void }) {
  return (
    <label class="choice starter">
      <input type="radio" name="starter" checked={checked} onChange={onChange} />
      <span>
        <strong>{t(starter.nameKey)}</strong>
        <span class="small">{t(starter.descriptionKey)}</span>
        <span class="small muted">
          {t('starter.needs')} {starter.hardwareKeys.map((k) => t(k)).join(', ')}
        </span>
        <span class="small muted">
          {t('starter.libraries')} {starter.dependencies.length ? starter.dependencies.map((d) => `${d.name} ${d.version}`).join(', ') : t('starter.noLibraries')}
        </span>
      </span>
    </label>
  );
}

export function openProjectsDialog(): Promise<void> {
  return showDialog<void>((close) => <ProjectsList close={close} />);
}

function ProjectsList({ close }: { close: () => void }) {
  const list = [...projectList.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const current = project.value?.id;
  return (
    <Dialog
      title={t('project.openTitle')}
      wide
      onClose={() => close()}
      actions={
        <>
          <Button
            icon="upload"
            label={t('project.import')}
            onClick={() => {
              close();
              void openImportDialog();
            }}
          />
          <Button
            variant="primary"
            icon="plus"
            label={t('project.new')}
            onClick={() => {
              close();
              void openNewProjectDialog();
            }}
          />
        </>
      }
    >
      <Notice kind="info">{t('project.storageNote')}</Notice>
      <ul class="project-list">
        {list.map((p) => (
          <ProjectRow key={p.id} p={p} current={p.id === current} close={close} />
        ))}
      </ul>
    </Dialog>
  );
}

function ProjectRow({ p, current, close }: { p: Project; current: boolean; close: () => void }) {
  return (
    <li class={current ? 'current' : ''}>
      <div class="project-info">
        <strong dir="auto">{p.name}</strong>
        <span class={`mode-badge mode-${p.mode} small`}>
          <Icon name={p.mode === 'blocks' ? 'blocks' : 'code'} size={14} />
          {t(`mode.${p.mode}`)}
        </span>
        {current && <span class="badge badge-info">{t('project.current')}</span>}
        <span class="muted small">{t('project.updated', { time: formatDateTime(p.updatedAt) })}</span>
        {p.origin && <span class="muted small">{t('project.copyOf', { name: p.origin.sourceName })}</span>}
      </div>
      <div class="project-actions">
        {!current && (
          <Button
            variant="primary"
            label={t('project.openOne')}
            onClick={async () => {
              await openProject(p.id);
              close();
            }}
          />
        )}
        <Button
          variant="quiet"
          icon="edit"
          label={t('project.rename')}
          onClick={async () => {
            const name = await prompt({ title: t('project.rename'), label: t('project.name'), value: p.name });
            if (name) await renameProject(p.id, name);
          }}
        />
        <Button variant="quiet" icon="copy" label={t('project.duplicate')} onClick={() => void duplicateProject(p.id)} />
        <Button
          variant="quiet"
          icon="download"
          label={t('project.exportShort')}
          onClick={async () => {
            await saveNow();
            downloadBytes(exportFileName(p), exportProject(p), 'application/zip');
          }}
        />
        <Button
          variant="quiet"
          icon="trash"
          label={t('project.delete')}
          onClick={async () => {
            const ok = await confirm({
              title: t('project.deleteTitle'),
              message: t('project.deleteMessage', { name: p.name }),
              confirmLabel: t('project.delete'),
              danger: true,
            });
            if (ok) await deleteProject(p.id);
          }}
        />
      </div>
    </li>
  );
}

/**
 * Import one or more files. Each can be a project, a Python file or a file
 * with all projects in it (PROJ 01, PROJ 03).
 */
export async function openImportDialog(): Promise<void> {
  const files = await chooseFiles('.zip,.py', true);
  if (!files.length) return;
  const report = await importFiles(files);
  if (files.length > 1 || report.bundle) {
    await showImportSummary(report.items);
    return;
  }
  // One project file: the same messages as before.
  const [item] = report.items;
  if (item.error) {
    const message =
      item.error instanceof ImportError ? t(`import.error.${item.error.code}`, { ...item.error.params, file: item.name }) : skippedText(item);
    await alertDialog({ title: t('import.failedTitle'), message, kind: 'error' });
  } else if (item.notes.length) {
    await alertDialog({ title: t('import.warningsTitle'), kind: 'warning', message: <NoteList notes={item.notes} /> });
  }
}

function NoteList({ notes }: { notes: string[] }) {
  return (
    <ul class="plain-list">
      {notes.map((w) => (
        <li key={w}>{w}</li>
      ))}
    </ul>
  );
}

/** Why a project or file was not imported, as one sentence that names it. */
function skippedText(item: ImportedItem): string {
  const e = item.error;
  if (e instanceof ImportError) return t(`import.skipped.${e.code}`, { ...e.params, file: item.name });
  return e?.kind === 'quota' ? t('import.skipped.storageFull', { file: item.name }) : t('import.skipped.storageFailed', { file: item.name });
}

/** One message for several projects: how many were imported, and what was skipped and why. */
function showImportSummary(items: ImportedItem[]): Promise<void> {
  const imported = items.filter((i) => i.project);
  const skipped = items.filter((i) => i.error);
  const noted = imported.filter((i) => i.notes.length);
  const kind = !imported.length ? 'error' : skipped.length || noted.length ? 'warning' : 'success';
  return alertDialog({
    title: kind === 'error' ? t('import.failedTitle') : kind === 'warning' ? t('import.warningsTitle') : t('import.summaryTitle'),
    kind,
    message: (
      <>
        {imported.length ? t('import.doneMany', { count: imported.length }) : t('import.noneImported')}
        {imported.length > 1 && <> {t('import.seeAll', { count: imported.length })}</>}
        {skipped.length > 0 && (
          <ul class="plain-list">
            {skipped.map((item, n) => (
              <li key={n}>{skippedText(item)}</li>
            ))}
          </ul>
        )}
        {noted.map((item, n) => (
          <div key={n}>
            <p>{t('import.notesFor', { name: item.project!.name })}</p>
            <NoteList notes={item.notes} />
          </div>
        ))}
        {skipped.length > 0 && <p>{t('import.filesUnchanged')}</p>}
      </>
    ),
  });
}

export async function openRenameProject(): Promise<void> {
  const p = project.value;
  if (!p) return;
  const name = await prompt({ title: t('project.rename'), label: t('project.name'), value: p.name });
  if (name) await renameProject(p.id, name);
}
