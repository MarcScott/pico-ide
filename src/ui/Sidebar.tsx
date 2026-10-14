/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Sidebar with three views: this project's files (or components), the
// files on the Pico, and libraries. Project files and Pico files are kept
// apart so it is always clear which is which (FILE 01).

import { sidebarTab, project } from '../app/state';
import { t } from '../i18n';
import { Icon } from './kit';
import { ProjectPanel } from './panels/ProjectPanel';
import { PicoFilesPanel } from './panels/PicoFilesPanel';
import { LibrariesPanel } from './panels/LibrariesPanel';

const TABS = [
  { id: 'project', icon: 'folder' },
  { id: 'pico', icon: 'chip' },
  { id: 'libraries', icon: 'library' },
] as const;

export function Sidebar() {
  const tab = sidebarTab.value;
  const blocks = project.value?.mode === 'blocks';
  const onKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex((x) => x.id === tab);
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % TABS.length;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + TABS.length) % TABS.length;
    if (next >= 0) {
      e.preventDefault();
      sidebarTab.value = TABS[next].id;
      document.getElementById(`tab-${TABS[next].id}`)?.focus();
    }
  };
  return (
    <aside class="sidebar" aria-label={t('sidebar.label')}>
      <div class="tabs" role="tablist" aria-label={t('sidebar.label')} onKeyDown={onKey}>
        {TABS.map((x) => (
          <button
            key={x.id}
            id={`tab-${x.id}`}
            type="button"
            role="tab"
            class="tab"
            aria-selected={tab === x.id}
            aria-controls={`panel-${x.id}`}
            tabIndex={tab === x.id ? 0 : -1}
            onClick={() => (sidebarTab.value = x.id)}
          >
            <Icon name={x.icon} size={18} />
            <span>{x.id === 'project' ? (blocks ? t('sidebar.components') : t('sidebar.projectFiles')) : t(`sidebar.${x.id}`)}</span>
          </button>
        ))}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} class="tab-panel">
        {tab === 'project' && <ProjectPanel />}
        {tab === 'pico' && <PicoFilesPanel />}
        {tab === 'libraries' && <LibrariesPanel />}
      </div>
    </aside>
  );
}
