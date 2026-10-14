/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Page side of offline use (OFF 01, OFF 04). Talks to the service worker,
// which keeps a verified copy of every file the IDE needs.

import { connection, offlineStatus, online, updateAvailable, consoleModel } from '../app/state';
import { requestPersistence } from '../project/storage';
import { t } from '../i18n';

type Reply = { type: 'result'; result: Record<string, unknown> } | { type: 'error'; error: string } | { type: 'progress'; done: number; total: number };

let registration: ServiceWorkerRegistration | null = null;

export function offlineSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && window.isSecureContext && !!crypto?.subtle;
}

export async function registerServiceWorker(): Promise<void> {
  window.addEventListener('online', () => {
    online.value = true;
    void checkForUpdate();
  });
  window.addEventListener('offline', () => (online.value = false));
  if (!offlineSupported() || import.meta.env.DEV) {
    offlineStatus.value = { state: 'unsupported' };
    return;
  }
  try {
    registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    await navigator.serviceWorker.ready;
    await refreshOfflineStatus();
    void checkForUpdate();
  } catch (err) {
    offlineStatus.value = { state: 'error', message: String((err as Error)?.message ?? err) };
  }
}

function send(type: string, onProgress?: (done: number, total: number) => void): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const worker = navigator.serviceWorker.controller ?? registration?.active;
    if (!worker) {
      reject(new Error('Service worker is not running'));
      return;
    }
    const channel = new MessageChannel();
    channel.port1.onmessage = (e: MessageEvent<Reply>) => {
      const msg = e.data;
      if (msg.type === 'progress') onProgress?.(msg.done, msg.total);
      else if (msg.type === 'result') resolve(msg.result);
      else reject(new Error(msg.error));
    };
    worker.postMessage({ type }, [channel.port2]);
  });
}

export async function refreshOfflineStatus(): Promise<void> {
  if (!offlineSupported() || import.meta.env.DEV) return;
  try {
    const s = await send('status');
    if (s.state === 'ready') offlineStatus.value = { state: 'ready', version: String(s.app ?? s.version), preparedAt: String(s.preparedAt) };
    else if (s.state === 'incomplete') offlineStatus.value = { state: 'incomplete', missing: Number(s.missing) };
    else if (s.state === 'unsupported') offlineStatus.value = { state: 'unsupported' };
    else offlineStatus.value = { state: 'not-prepared' };
  } catch (err) {
    offlineStatus.value = { state: 'error', message: String((err as Error)?.message ?? err) };
  }
}

/** Download and verify everything needed to work offline. */
export async function prepareOffline(): Promise<boolean> {
  if (!offlineSupported() || import.meta.env.DEV) return false;
  await requestPersistence();
  offlineStatus.value = { state: 'preparing', done: 0, total: 1 };
  try {
    await send('prepare', (done, total) => (offlineStatus.value = { state: 'preparing', done, total }));
    await refreshOfflineStatus();
    updateAvailable.value = null;
    return isReady();
  } catch (err) {
    const message = (err as Error).message;
    // Report the failure; the previous complete copy (if any) is still in use.
    offlineStatus.value = { state: 'error', message: message === 'quota' ? t('offline.error.quota') : message };
    return false;
  }
}

function isReady(): boolean {
  return offlineStatus.value.state === 'ready';
}

export async function checkForUpdate(): Promise<void> {
  if (!offlineSupported() || import.meta.env.DEV || !navigator.onLine) return;
  if (offlineStatus.value.state !== 'ready') return;
  try {
    const r = await send('check-update');
    updateAvailable.value = (r.available as string | null) ?? null;
  } catch {
    // Offline or the server is unreachable: keep using the saved copy.
  }
}

/** Install a waiting update, but never while the Pico is busy or running (OFF 04). */
export async function applyUpdate(): Promise<void> {
  const state = connection.state.value;
  if (state === 'running' || state === 'busy') {
    consoleModel.notice(t('offline.updateLater'), 'info');
    return;
  }
  const ok = await prepareOffline();
  if (ok) location.reload();
}

export async function forgetOffline(): Promise<void> {
  if (!offlineSupported() || import.meta.env.DEV) return;
  await send('forget').catch(() => undefined);
  await refreshOfflineStatus();
}
