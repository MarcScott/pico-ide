/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Local storage in IndexedDB. Projects never leave the browser unless the
// user exports them (QUAL 03). If IndexedDB is unavailable (blocked by
// policy, private browsing restrictions) an in-memory store is used and the
// UI explains that work must be exported to be kept (OFF 04, PROJ 02).

import type { Project } from './model';

const DB_NAME = 'pico-ide';
const DB_VERSION = 1;
const STORES = ['projects', 'settings', 'libraries', 'journal'] as const;
type StoreName = (typeof STORES)[number];

export type StorageErrorKind = 'quota' | 'unavailable' | 'failed';

export class StorageError extends Error {
  constructor(
    public readonly kind: StorageErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

interface Backend {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  put(store: StoreName, key: string, value: unknown): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
}

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function classify(err: unknown): StorageError {
  const name = (err as DOMException)?.name;
  if (name === 'QuotaExceededError') return new StorageError('quota', 'Browser storage is full');
  return new StorageError('failed', String((err as Error)?.message ?? err));
}

class IdbBackend implements Backend {
  constructor(private readonly db: IDBDatabase) {}

  private async run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    try {
      const tx = this.db.transaction(store, mode);
      const result = await promisify(fn(tx.objectStore(store)));
      if (mode === 'readwrite') {
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new DOMException('Aborted', 'AbortError'));
        });
      }
      return result;
    } catch (err) {
      throw classify(err);
    }
  }

  get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return this.run(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
  }
  getAll<T>(store: StoreName): Promise<T[]> {
    return this.run(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
  }
  async put(store: StoreName, key: string, value: unknown): Promise<void> {
    await this.run(store, 'readwrite', (s) => s.put(value, key));
  }
  async delete(store: StoreName, key: string): Promise<void> {
    await this.run(store, 'readwrite', (s) => s.delete(key));
  }
  async clear(store: StoreName): Promise<void> {
    await this.run(store, 'readwrite', (s) => s.clear());
  }
}

class MemoryBackend implements Backend {
  private data = new Map<string, Map<string, unknown>>();
  private table(store: string) {
    let t = this.data.get(store);
    if (!t) this.data.set(store, (t = new Map()));
    return t;
  }
  async get<T>(store: StoreName, key: string) {
    return structuredClone(this.table(store).get(key)) as T | undefined;
  }
  async getAll<T>(store: StoreName) {
    return [...this.table(store).values()].map((v) => structuredClone(v)) as T[];
  }
  async put(store: StoreName, key: string, value: unknown) {
    this.table(store).set(key, structuredClone(value));
  }
  async delete(store: StoreName, key: string) {
    this.table(store).delete(key);
  }
  async clear(store: StoreName) {
    this.table(store).clear();
  }
}

export class LocalStore {
  private constructor(
    private readonly backend: Backend,
    /** False when changes only live in memory for this tab. */
    readonly persistent: boolean,
  ) {}

  static async open(): Promise<LocalStore> {
    if (typeof indexedDB === 'undefined') return new LocalStore(new MemoryBackend(), false);
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('Storage is blocked by another tab'));
      });
      return new LocalStore(new IdbBackend(db), true);
    } catch {
      return new LocalStore(new MemoryBackend(), false);
    }
  }

  static memory(): LocalStore {
    return new LocalStore(new MemoryBackend(), false);
  }

  // Projects
  listProjects(): Promise<Project[]> {
    return this.backend.getAll<Project>('projects');
  }
  getProject(id: string): Promise<Project | undefined> {
    return this.backend.get<Project>('projects', id);
  }
  putProject(project: Project): Promise<void> {
    return this.backend.put('projects', project.id, project);
  }
  deleteProject(id: string): Promise<void> {
    return this.backend.delete('projects', id);
  }

  // Settings
  getSetting<T>(key: string): Promise<T | undefined> {
    return this.backend.get<T>('settings', key);
  }
  setSetting(key: string, value: unknown): Promise<void> {
    return this.backend.put('settings', key, value);
  }

  // Library files downloaded or imported from packs
  getLibrary<T>(key: string): Promise<T | undefined> {
    return this.backend.get<T>('libraries', key);
  }
  listLibraries<T>(): Promise<T[]> {
    return this.backend.getAll<T>('libraries');
  }
  putLibrary(key: string, value: unknown): Promise<void> {
    return this.backend.put('libraries', key, value);
  }
  deleteLibrary(key: string): Promise<void> {
    return this.backend.delete('libraries', key);
  }

  // Journal of board operations, so interrupted transfers can be reported
  getJournal<T>(key: string): Promise<T | undefined> {
    return this.backend.get<T>('journal', key);
  }
  listJournal<T>(): Promise<T[]> {
    return this.backend.getAll<T>('journal');
  }
  putJournal(key: string, value: unknown): Promise<void> {
    return this.backend.put('journal', key, value);
  }
  deleteJournal(key: string): Promise<void> {
    return this.backend.delete('journal', key);
  }

  /** Delete everything this IDE stored in the browser (QUAL 03). */
  async clearAll(): Promise<void> {
    for (const store of STORES) await this.backend.clear(store);
  }
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
  } catch {
    return null;
  }
}
