/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// The curated library catalogue (PKG 01, PKG 10). Entries are generated
// from reviewed recipes in libraries/recipes by tools/build-libraries.ts,
// which downloads each pinned distribution, checks its hash and records a
// hash for every file. Adding a package means adding a reviewed recipe; the
// editor does not change.

import type { BoardProfileId } from '../board/profiles';

export const CATALOGUE_FORMAT = 1;

export interface CatalogueFile {
  /** Destination on the board, for example /lib/picozero/__init__.py. */
  to: string;
  /** Member name inside the distribution. */
  from: string;
  sha256: string;
  size: number;
}

export interface TestRecord {
  board: BoardProfileId;
  firmware: string;
  date: string;
  /** 'example' if the documented example ran; 'import' if only installed and imported. */
  scope: 'example' | 'import';
  notes?: string;
}

export interface CatalogueEntry {
  id: string;
  name: string;
  version: string;
  /** English summary; the UI looks for lib.<id>.summary first. */
  summary: string;
  license: string;
  /** Path of the licence text within the bundled assets, if bundled. */
  licenseAsset?: string;
  homepage: string;
  source: {
    /** 'pypi' for a PyPI distribution, 'micropython-lib' for a release of MicroPython's own library collection. */
    type: 'pypi' | 'micropython-lib';
    project: string;
    filename: string;
    url: string;
    sha256: string;
    size: number;
  };
  files: CatalogueFile[];
  /** Top-level import names the package provides. */
  provides: string[];
  dependencies: { id: string; version: string }[];
  boards: BoardProfileId[];
  /** Minimum MicroPython version. */
  micropython: string;
  /** Files are shipped with the IDE under `assetBase` for offline use. */
  bundled: boolean;
  assetBase?: string;
  tested: TestRecord[];
  /** Example program (Python source). */
  example: string;
  /** Hardware needed by the example, as an English description. */
  exampleNeeds?: string;
  /** Hidden test fixtures only appear with developer options on. */
  hidden?: boolean;
}

export interface Catalogue {
  format: number;
  generated: string;
  packages: CatalogueEntry[];
}

export function totalSize(entry: CatalogueEntry): number {
  return entry.files.reduce((n, f) => n + f.size, 0);
}

export function entryKey(entry: { id: string; version: string }): string {
  return `${entry.id}@${entry.version}`;
}

/** Find which catalogue package provides an import name, such as "picozero". */
export function providerOf(catalogue: Catalogue, moduleName: string): CatalogueEntry | undefined {
  return catalogue.packages.find((p) => !p.hidden && p.provides.includes(moduleName));
}

export function searchCatalogue(catalogue: Catalogue, query: string, showHidden = false): CatalogueEntry[] {
  const q = query.trim().toLowerCase();
  return catalogue.packages.filter(
    (p) =>
      (showHidden || !p.hidden) &&
      (!q ||
        p.name.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.provides.some((m) => m.toLowerCase().includes(q))),
  );
}

export function validateCatalogue(data: unknown): Catalogue {
  const c = data as Catalogue;
  if (!c || c.format !== CATALOGUE_FORMAT || !Array.isArray(c.packages)) {
    throw new Error('Library catalogue has an unsupported format');
  }
  for (const p of c.packages) {
    if (!p.id || !p.version || !Array.isArray(p.files) || !p.source?.sha256) {
      throw new Error(`Library catalogue entry is incomplete: ${p?.id}`);
    }
    for (const f of p.files) {
      if (!/^\/lib\//.test(f.to) || f.to.includes('..') || !/^[0-9a-f]{64}$/.test(f.sha256)) {
        throw new Error(`Library ${p.id} has an invalid file entry: ${f.to}`);
      }
    }
  }
  return c;
}
