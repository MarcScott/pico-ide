/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Start-up: open local storage, load settings and language, register
// blocks, open the last project and show the IDE.

import { render } from 'preact';
import * as Blockly from 'blockly/core';
import './ui/styles.css';
import { App } from './ui/App';
import { LocalStore } from './project/storage';
import { consoleModel, project, projectList, saveState, setLocalStore, settings } from './app/state';
import { loadSettings, applyDocumentSettings } from './app/settings';
import { loadLocale, loadBlockMessages, t } from './i18n';
import { registerBlocks, setBlockMessages } from './blocks/register';
import { blocklyMessagesFor } from './i18n/blockly-locales';
import { setPinLabelFormatters } from './blocks/fields';
import { registerBlockHelpMenu } from './ui/BlocksWorkspace';
import { loadCatalogue } from './app/libraries';
import { loadProjectList, newProject, setOpenProject } from './app/projects';
import { registerServiceWorker } from './offline/client';
import { serialSupport } from './transport/webserial';
import { alertDialog, confirm, prompt } from './ui/dialogs/basic';
import { reconnect } from './app/board';
import { initEllie } from './app/ellie';
import { startKeyForwarding } from './app/keys';
import { connection } from './app/state';

function installBlocklyDialogs(): void {
  Blockly.dialog.setAlert((message, callback) => {
    void alertDialog({ title: t('app.shortName'), message }).then(() => callback?.());
  });
  Blockly.dialog.setConfirm((message, callback) => {
    void confirm({ title: t('app.shortName'), message, confirmLabel: t('common.ok') }).then(callback);
  });
  Blockly.dialog.setPrompt((message, defaultValue, callback) => {
    void prompt({ title: t('app.shortName'), label: message, value: defaultValue }).then(callback);
  });
}

async function boot(): Promise<void> {
  const store = await LocalStore.open();
  setLocalStore(store);
  const s = await loadSettings();
  await loadLocale(s.language);
  registerBlocks(await loadBlockMessages(s.language));
  setBlockMessages(await loadBlockMessages(s.language), await blocklyMessagesFor(s.language));
  setPinLabelFormatters(
    (gp, physical, bus) =>
      bus === undefined ? t('component.pinOption', { gp, physical: physical ?? '?' }) : t('component.pinOptionI2c', { gp, physical: physical ?? '?', bus }),
    (gp, physical, bus) =>
      bus === undefined ? t('component.pinAria', { gp, physical: physical ?? '?' }) : t('component.pinAriaI2c', { gp, physical: physical ?? '?', bus }),
    (gp) => t('component.pinUnavailable', { gp }),
  );
  registerBlockHelpMenu();
  installBlocklyDialogs();
  applyDocumentSettings();

  await loadCatalogue();
  await loadProjectList();
  const last = projectList.value.find((p) => p.id === settings.value.lastProjectId) ?? [...projectList.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (last) setOpenProject(last);
  else await newProject({ name: t('project.defaultName'), mode: 'blocks' });

  initEllie(connection, consoleModel);
  startKeyForwarding(connection);
  render(<App />, document.getElementById('app')!);

  if (!store.persistent) {
    saveState.value = { state: 'memory' };
    consoleModel.notice(t('save.memoryOnly'), 'warning');
  }
  const support = serialSupport();
  if (support !== 'supported') consoleModel.notice(t(support === 'insecure-context' ? 'conn.err.insecure' : 'conn.err.unsupported'), 'warning');
  else {
    consoleModel.notice(t('console.welcome'), 'info', false);
    // Offer to reconnect when an allowed Pico is plugged back in (RUN 04: nothing runs by itself).
    navigator.serial.addEventListener('connect', () => {
      if (connection.state.value === 'disconnected' || connection.state.value === 'error') {
        void confirm({ title: t('conn.pluggedIn.title'), message: t('conn.pluggedIn.message'), confirmLabel: t('conn.connect') }).then((ok) => ok && reconnect());
      }
    });
  }
  void registerServiceWorker();
  if (!project.value) consoleModel.notice(t('project.none'), 'warning');
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('app');
  if (el) {
    el.textContent = '';
    const p = document.createElement('p');
    p.className = 'boot-error';
    p.textContent = `The IDE could not start: ${String((err as Error)?.message ?? err)}`;
    el.append(p);
  }
});
