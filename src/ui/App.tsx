/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Application shell: toolbar, sidebar, editor, console and status bar.

import { useEffect, useState } from 'preact/hooks';
import { useComputed } from '@preact/signals';
import {
  connection,
  consoleModel,
  dialogs,
  offlineStatus,
  online,
  project,
  projectList,
  saveState,
  settings,
  sidebarOpen,
  updateAvailable,
  isRunning,
} from '../app/state';
import { t, formatTime } from '../i18n';
import { Button, Icon } from './kit';
import { Menu } from './Menu';
import { connect, disconnect, fingerprint, installStartup, restartRuntime, run, startupFiles, stop } from '../app/board';
import { blocksSourceOf, exportAllProjects, exportCurrentProject, openProject, openPythonCopy, pythonCopyOf, saveNow } from '../app/projects';
import type { Project } from '../project/model';
import { Sidebar } from './Sidebar';
import { ConsolePanel } from './ConsolePanel';
import { PythonWorkspace } from './PythonWorkspace';
import { BlocksWorkspace } from './BlocksWorkspace';
import { openProjectsDialog, openNewProjectDialog, openImportDialog, openRenameProject } from './dialogs/projects';
import { openSettings } from './dialogs/settings';
import { openOfflineDialog } from './dialogs/offline';
import { openAbout } from './dialogs/about';
import { openHelp } from './dialogs/help';
import { openResetData } from './dialogs/reset';
import { openFirmwareGuide } from './dialogs/firmware';
import { openPinout } from './dialogs/pinout';
import { applyUpdate } from '../offline/client';

export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F5' && !e.shiftKey) {
        e.preventDefault();
        void run();
      } else if (e.key === 'F5' && e.shiftKey) {
        e.preventDefault();
        void stop();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) void exportCurrentProject();
        else void saveNow().then(() => consoleModel.announce(t('save.savedNow')));
      }
    };
    // Closing the tab cannot stop the program on the Pico (RUN 05).
    const onUnload = (e: BeforeUnloadEvent) => {
      if (connection.state.value === 'running' || connection.state.value === 'busy' || saveState.value.state === 'pending') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);

  const p = project.value;
  return (
    <div class="app" style={{ '--console-height': `${settings.value.consoleHeight}px` }}>
      <a class="skip-link" href="#editor-area">
        {t('a11y.skipToEditor')}
      </a>
      <Toolbar />
      {updateAvailable.value && connection.state.value !== 'running' && connection.state.value !== 'busy' && (
        <div class="banner" role="status">
          <Icon name="info" />
          <span>{t('offline.updateReady', { version: updateAvailable.value })}</span>
          <Button variant="primary" label={t('offline.updateNow')} onClick={() => void applyUpdate()} />
        </div>
      )}
      <div class="workbench">
        {sidebarOpen.value && <Sidebar />}
        <main id="editor-area" class="editor-area" tabIndex={-1} aria-label={t('a11y.editorArea')}>
          {p ? p.mode === 'blocks' ? <BlocksWorkspace key={p.id} /> : <PythonWorkspace key={p.id} /> : null}
        </main>
      </div>
      <ConsolePanel />
      <StatusBar />
      <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {consoleModel.announcement.value}
      </div>
      {dialogs.value.map((d) => (
        <div key={d.id}>{d.render()}</div>
      ))}
      {!online.value && <span class="sr-only">{t('status.offlineNow')}</span>}
    </div>
  );
}

function Toolbar() {
  const state = connection.state.value;
  const op = connection.operation.value;
  const p = project.value;
  const connected = state === 'ready' || state === 'busy' || state === 'running';
  const busy = state === 'busy' || state === 'connecting';
  const board = connection.board.value;
  let statusText: string;
  switch (state) {
    case 'disconnected':
      statusText = t('conn.state.disconnected');
      break;
    case 'connecting':
      statusText = t('conn.state.connecting');
      break;
    case 'ready':
      statusText = t('conn.state.ready');
      break;
    case 'busy':
      statusText = op ? t(op.labelKey, op.params) + (op.progress?.total ? ` ${Math.round((op.progress.done / op.progress.total) * 100)}%` : '') : t('conn.state.busy');
      break;
    case 'running':
      statusText = t('conn.state.running');
      break;
    default:
      statusText = t('conn.state.error');
  }
  return (
    <header class="toolbar" aria-label={t('a11y.toolbar')}>
      <div class="toolbar-group">
        <Button
          variant="quiet"
          class="icon-only"
          icon="menu"
          aria-label={sidebarOpen.value ? t('sidebar.hide') : t('sidebar.show')}
          aria-expanded={sidebarOpen.value}
          onClick={() => (sidebarOpen.value = !sidebarOpen.value)}
        />
        <span class="app-name" aria-hidden="true">
          <Icon name="chip" size={22} />
          <span>{t('app.shortName')}</span>
        </span>
        <Menu
          label={p ? p.name : t('project.none')}
          showLabel
          buttonClass="btn-plain project-button"
          icon="folder"
          items={[
            { label: t('project.new'), icon: 'plus', onSelect: () => void openNewProjectDialog() },
            { label: t('project.open'), icon: 'folder', onSelect: () => void openProjectsDialog() },
            { label: t('project.import'), icon: 'upload', onSelect: () => void openImportDialog() },
            { label: t('project.rename'), icon: 'edit', onSelect: () => void openRenameProject(), disabled: !p },
            { label: t('project.export'), icon: 'download', onSelect: () => void exportCurrentProject(), disabled: !p },
            { label: t('project.exportAll'), icon: 'download', onSelect: () => void exportAllProjects(), disabled: !p && !projectList.value.length },
          ]}
        />
        {p && <ModeSwitch p={p} />}
      </div>
      <div class="toolbar-group toolbar-main">
        {connected ? (
          <Button icon="unplug" label={t('conn.disconnect')} disabled={busy} onClick={() => void disconnect()} />
        ) : (
          <Button variant="primary" icon="plug" label={t('conn.connect')} disabled={busy} onClick={() => void connect()} />
        )}
        <span class={`conn-status conn-${state}`} role="status" aria-live="polite" title={board ? `${board.machine} · MicroPython ${board.version}` : undefined}>
          <span class="dot" aria-hidden="true" />
          <span>{statusText}</span>
        </span>
        <Button variant="go" icon="play" label={t('run.run')} disabled={!p || busy || state === 'running'} onClick={() => void run()} aria-keyshortcuts="F5" />
        <Button variant="danger" icon="stop" label={t('run.stop')} disabled={state !== 'running'} onClick={() => void stop()} aria-keyshortcuts="Shift+F5" />
      </div>
      <div class="toolbar-group">
        <Button icon="pinout" label={t('pinout.button')} title={t('pinout.buttonHint')} onClick={() => void openPinout()} />
        <Button icon="download" label={t('project.exportShort')} disabled={!p} onClick={() => void exportCurrentProject()} aria-keyshortcuts="Control+Shift+S" />
        <Menu
          label={t('menu.more')}
          icon="gear"
          items={[
            { label: t('startup.menu'), icon: 'power', onSelect: () => void installStartup(), disabled: !p || busy || isRunning.value },
            { label: t('run.restart'), icon: 'restart', onSelect: () => void restartRuntime(), disabled: !connected || busy },
            { label: t('firmware.open'), icon: 'chip', onSelect: () => void openFirmwareGuide(), separatorBefore: true },
            { label: t('offline.menu'), icon: 'offline', onSelect: () => void openOfflineDialog() },
            { label: t('settings.menu'), icon: 'gear', onSelect: () => void openSettings() },
            { label: t('help.menu'), icon: 'help', onSelect: () => void openHelp(), separatorBefore: true },
            { label: t('about.menu'), icon: 'info', onSelect: () => void openAbout() },
            { label: t('reset.menu'), icon: 'trash', onSelect: () => void openResetData(), separatorBefore: true },
          ]}
        />
      </div>
    </header>
  );
}

/**
 * The open project's mode. A Blocks project and its Python copy show both
 * modes, so one click moves between them (MODE 02, MODE 03). Going to Python
 * updates the copy if the blocks have changed, as the copy button does.
 */
function ModeSwitch({ p }: { p: Project }) {
  const blocks = p.mode === 'blocks' ? p : blocksSourceOf(p);
  const python = p.mode === 'python' ? p : pythonCopyOf(p.id);
  if (!blocks || !python) {
    return (
      <span class={`mode-badge mode-${p.mode}`} title={t(`mode.${p.mode}.explain`)}>
        <Icon name={p.mode === 'blocks' ? 'blocks' : 'code'} />
        <span>{t(`mode.${p.mode}`)}</span>
      </span>
    );
  }
  const side = (target: Project, mode: 'blocks' | 'python', title: string) =>
    target.id === p.id ? (
      <span class={`mode-badge mode-${mode}`} aria-current="true" title={t(`mode.${mode}.explain`)}>
        <Icon name={mode === 'blocks' ? 'blocks' : 'code'} />
        <span>{t(`mode.${mode}`)}</span>
      </span>
    ) : (
      <button type="button" class="mode-other" title={title} onClick={() => void (mode === 'python' ? openPythonCopy() : openProject(target.id))}>
        <Icon name={mode === 'blocks' ? 'blocks' : 'code'} />
        <span>{t(`mode.${mode}`)}</span>
      </button>
    );
  return (
    <span class="mode-switch" role="group" aria-label={t('mode.switch.label')}>
      {side(blocks, 'blocks', t('mode.switch.toBlocks', { name: blocks.name }))}
      {side(python, 'python', t('mode.switch.toPython', { name: python.name }))}
    </span>
  );
}

/** Saved in this browser, exported to a file and on the Pico are different states. */
function StatusBar() {
  const p = project.value;
  const save = saveState.value;
  // Remember which install a comparison belongs to, so a result for the previous project is never
  // shown for the next one.
  const [onPico, setOnPico] = useState<{ fingerprint: string; current: boolean } | null>(null);
  const files = useComputed(() => (project.value ? startupFiles(project.value) : []));
  useEffect(() => {
    let cancelled = false;
    const installed = p?.installedFingerprint;
    if (!installed) return;
    void fingerprint(files.value).then((fp) => !cancelled && setOnPico({ fingerprint: installed, current: fp === installed }));
    return () => {
      cancelled = true;
    };
  }, [p?.installedFingerprint, files.value]);

  let saveText: string;
  let saveKind: string;
  switch (save.state) {
    case 'saved':
      saveText = t('status.saved', { time: formatTime(save.at) });
      saveKind = 'ok';
      break;
    case 'saving':
    case 'pending':
      saveText = t('status.saving');
      saveKind = 'pending';
      break;
    case 'memory':
      saveText = t('status.memoryOnly');
      saveKind = 'warning';
      break;
    default:
      saveText = t(`status.saveError.${save.kind}`);
      saveKind = 'error';
  }
  const exported = !p
    ? ''
    : !p.exportedAt
      ? t('status.notExported')
      : p.updatedAt > p.exportedAt
        ? t('status.changedSinceExport', { time: formatTime(p.exportedAt) })
        : t('status.exported', { time: formatTime(p.exportedAt) });
  const install = p?.installedFingerprint && p.installedAt && onPico?.fingerprint === p.installedFingerprint ? { at: p.installedAt, current: onPico.current } : null;
  const pico = !p
    ? ''
    : !install
      ? t('status.notOnPico')
      : install.current
        ? t('status.onPico', { time: formatTime(install.at) })
        : t('status.changedSinceInstall', { time: formatTime(install.at) });
  const off = offlineStatus.value;
  const offlineText =
    off.state === 'ready'
      ? t('status.offlineReady')
      : off.state === 'preparing'
        ? t('status.offlinePreparing', { percent: off.total ? Math.round((off.done / off.total) * 100) : 0 })
        : off.state === 'incomplete'
          ? t('status.offlineIncomplete')
          : off.state === 'unsupported'
            ? t('status.offlineUnsupported')
            : t('status.offlineNotPrepared');
  return (
    <footer class="statusbar" aria-label={t('a11y.statusBar')}>
      <span class={`status-item status-${saveKind}`}>
        <Icon name={saveKind === 'ok' ? 'check' : saveKind === 'error' ? 'error' : saveKind === 'warning' ? 'warning' : 'save'} size={16} />
        {saveText}
      </span>
      {p && (
        <span class="status-item">
          <Icon name="download" size={16} />
          {exported}
        </span>
      )}
      {p && (
        <span class={`status-item${install && !install.current ? ' status-warning' : ''}`}>
          <Icon name="power" size={16} />
          {pico}
        </span>
      )}
      <button type="button" class={`status-item status-button status-${off.state === 'ready' ? 'ok' : off.state === 'incomplete' ? 'warning' : 'neutral'}`} onClick={() => void openOfflineDialog()}>
        <Icon name={off.state === 'ready' ? 'offline' : 'wifiOff'} size={16} />
        {offlineText}
      </button>
      {!online.value && (
        <span class="status-item status-neutral">
          <Icon name="wifiOff" size={16} />
          {t('status.offlineNow')}
        </span>
      )}
    </footer>
  );
}
