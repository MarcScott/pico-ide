/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Project view: Python files with the start file marked, or, for a Blocks
// project, its components with their pins and wiring help.

import { activeFile, generated, project, projectList } from '../../app/state';
import { t } from '../../i18n';
import { Button, Icon, Notice, chooseFiles } from '../kit';
import { Menu } from '../Menu';
import { addFile, deleteFile, openProject, renameFile, setEntry } from '../../app/projects';
import { confirm, prompt, alertDialog } from '../dialogs/basic';
import { isAllowedProjectFile, isValidProjectPath } from '../../project/model';
import { openAddComponent, openComponentHelp } from '../dialogs/components';
import { COMPONENT_TYPES } from '../../blocks/components';
import { HEADER } from '../../board/profiles';
import { TeachablePanel } from '../TeachablePanel';

export function ProjectPanel() {
  const p = project.value;
  if (!p) return null;
  return p.mode === 'blocks' ? <ComponentsView /> : <FilesView />;
}

function validateNewName(existing: string[], current?: string) {
  return (name: string): string | null => {
    const n = name.trim();
    if (!n) return t('common.required');
    if (!isValidProjectPath(n)) return t('files.invalidName');
    if (!isAllowedProjectFile(n)) return t('files.invalidType');
    if (n !== current && existing.includes(n)) return t('files.exists', { name: n });
    return null;
  };
}

function FilesView() {
  const p = project.value!;
  const names = p.files.map((f) => f.path);
  const origin = p.origin;
  const originExists = origin && projectList.value.some((x) => x.id === origin.sourceId);
  return (
    <div class="panel">
      {origin && (
        <Notice kind="info" title={t('mode.copy.title')}>
          {t('mode.copy.explain', { name: origin.sourceName })}{' '}
          {originExists && (
            <button type="button" class="link" onClick={() => void openProject(origin.sourceId)}>
              {t('mode.copy.openOriginal')}
            </button>
          )}
        </Notice>
      )}
      <div class="panel-actions">
        <Button
          icon="plus"
          label={t('files.new')}
          onClick={async () => {
            const name = await prompt({ title: t('files.new'), label: t('files.name'), value: 'module.py', validate: validateNewName(names) });
            if (name) addFile(name, '');
          }}
        />
        <Button
          icon="upload"
          label={t('files.addFromComputer')}
          onClick={async () => {
            const files = await chooseFiles('.py,.txt,.json,.csv,.md', true);
            for (const f of files) {
              if (!isAllowedProjectFile(f.name) || f.size > 512 * 1024) {
                await alertDialog({ title: t('files.addFromComputer'), message: t('files.cannotAdd', { name: f.name }), kind: 'error' });
                continue;
              }
              let name = f.name;
              if (names.includes(name)) {
                const ok = await confirm({ title: t('files.replaceTitle'), message: t('files.replaceMessage', { name }), confirmLabel: t('files.replace') });
                if (!ok) continue;
                deleteFile(name);
              }
              const text = await f.text();
              addFile(name, text);
            }
          }}
        />
      </div>
      <ul class="file-tree" aria-label={t('sidebar.projectFiles')}>
        {p.files.map((f) => (
          <li key={f.path} class={f.path === activeFile.value ? 'selected' : ''}>
            <button type="button" class="file-button" aria-current={f.path === activeFile.value ? 'true' : undefined} onClick={() => (activeFile.value = f.path)}>
              <Icon name={f.path === p.entry ? 'star' : 'file'} size={16} />
              <span dir="ltr">{f.path}</span>
              {f.path === p.entry && <span class="badge badge-info">{t('files.startFile')}</span>}
            </button>
            <Menu
              label={t('files.actionsFor', { name: f.path })}
              icon="menu"
              buttonClass="btn-quiet icon-only small"
              items={[
                { label: t('files.setStart'), icon: 'star', disabled: f.path === p.entry || !f.path.endsWith('.py'), onSelect: () => setEntry(f.path) },
                {
                  label: t('files.rename'),
                  icon: 'edit',
                  onSelect: async () => {
                    const name = await prompt({ title: t('files.rename'), label: t('files.name'), value: f.path, validate: validateNewName(names, f.path) });
                    if (name && name !== f.path) renameFile(f.path, name);
                  },
                },
                {
                  label: t('files.delete'),
                  icon: 'trash',
                  disabled: p.files.length <= 1,
                  onSelect: async () => {
                    const ok = await confirm({ title: t('files.deleteTitle'), message: t('files.deleteMessage', { name: f.path }), confirmLabel: t('files.delete'), danger: true });
                    if (ok) deleteFile(f.path);
                  },
                },
              ]}
            />
          </li>
        ))}
      </ul>
      <p class="muted small">{t('files.startExplain')}</p>
    </div>
  );
}

function ComponentsView() {
  const components = generated.value?.components ?? [];
  return (
    <div class="panel">
      <p class="muted small">{t('components.intro')}</p>
      <div class="panel-actions">
        <Menu
          label={t('components.add')}
          showLabel
          icon="plus"
          buttonClass="btn-primary"
          items={COMPONENT_TYPES.map((c) => ({ label: t(c.nameKey), onSelect: () => void openAddComponent(c.id) }))}
        />
      </div>
      {components.length === 0 ? (
        <p>{t('components.none')}</p>
      ) : (
        <ul class="component-list">
          {components.map((c) => {
            const type = COMPONENT_TYPES.find((x) => x.id === c.type)!;
            return (
              <li key={c.name}>
                <div class="component-name">
                  <strong dir="auto">{c.name}</strong> <span class="muted">{t(type.nameKey)}</span>
                </div>
                {type.id === 'teachable' && <TeachablePanel link={c.link ?? ''} />}
                <div class="component-pins">
                  {type.pins.map((role) => {
                    const gp = c.pins[role.field.toLowerCase()] as number;
                    const physical = HEADER.find((h) => h.gp === gp)?.physical;
                    return (
                      <span key={role.field} class="pin-chip">
                        {type.pins.length > 1 ? `${t(role.labelKey)}: ` : ''}
                        <span dir="ltr">
                          GP{gp} · {t('components.physicalPin', { n: physical ?? '?' })}
                        </span>
                      </span>
                    );
                  })}
                </div>
                <Button variant="quiet" icon="help" label={t('components.wiring')} onClick={() => void openComponentHelp(c.type, c.name, c.pins)} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
