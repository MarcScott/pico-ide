/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Build the library catalogue and offline bundle from reviewed recipes.
//
//   npx tsx tools/build-libraries.ts
//
// For each recipe in libraries/recipes: download the pinned distribution from
// PyPI (cached in libraries/cache), check its SHA-256 against the recipe,
// extract only the listed runtime files (no setup.py or build scripts run),
// reject native code, record a hash for every file, and copy bundled
// packages to public/libraries for offline use (PKG 03, PKG 05, PKG 09).

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyRecipe, readDistribution, type RecipeFile } from '../src/packages/extract';
import { CATALOGUE_FORMAT, type Catalogue, type CatalogueEntry } from '../src/packages/catalogue';

const root = fileURLToPath(new URL('..', import.meta.url));
const recipesDir = join(root, 'libraries/recipes');
const cacheDir = join(root, 'libraries/cache');
const outDir = join(root, 'public/libraries');

interface Recipe extends Omit<CatalogueEntry, 'files' | 'source' | 'assetBase' | 'licenseAsset'> {
  source: Omit<CatalogueEntry['source'], 'size'>;
  files: RecipeFile[];
  licenseFrom?: string;
  licenseNote?: string;
}

const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

async function fetchDistribution(recipe: Recipe): Promise<Uint8Array> {
  mkdirSync(cacheDir, { recursive: true });
  const cached = join(cacheDir, recipe.source.filename);
  let data: Uint8Array;
  if (existsSync(cached)) {
    data = new Uint8Array(readFileSync(cached));
  } else {
    const res = await fetch(recipe.source.url);
    if (!res.ok) throw new Error(`${recipe.id}: download failed (${res.status})`);
    data = new Uint8Array(await res.arrayBuffer());
  }
  const actual = sha256(data);
  if (actual !== recipe.source.sha256) {
    throw new Error(`${recipe.id}: SHA-256 mismatch for ${recipe.source.filename}\n  expected ${recipe.source.sha256}\n  got      ${actual}`);
  }
  if (!existsSync(cached)) writeFileSync(cached, data);
  return data;
}

async function build(): Promise<void> {
  const recipes: Recipe[] = readdirSync(recipesDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(recipesDir, f), 'utf8')));
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const packages: CatalogueEntry[] = [];
  const ids = new Set<string>();
  for (const recipe of recipes) {
    if (ids.has(recipe.id)) throw new Error(`Duplicate recipe id ${recipe.id}`);
    ids.add(recipe.id);
    const dist = await fetchDistribution(recipe);
    const files = applyRecipe(recipe.source.filename, dist, recipe.files);
    // Look at every member's name without unpacking it: a whole source release (such as
    // micropython-lib) is far bigger than the few files a recipe takes from it.
    readDistribution(recipe.source.filename, dist, (name) => {
      if (/\.(so|pyd|dll|dylib)$/i.test(name)) throw new Error(`${recipe.id}: contains native code (${name})`);
      return false;
    });
    const base = `libraries/${recipe.id}-${recipe.version}/`;
    const entry: CatalogueEntry = {
      id: recipe.id,
      name: recipe.name,
      version: recipe.version,
      summary: recipe.summary,
      license: recipe.license,
      homepage: recipe.homepage,
      source: { ...recipe.source, size: dist.length },
      files: recipe.files.map((f) => {
        const bytes = files.get(f.to)!;
        return { from: f.from, to: f.to, sha256: sha256(bytes), size: bytes.length };
      }),
      provides: recipe.provides,
      dependencies: recipe.dependencies,
      boards: recipe.boards,
      micropython: recipe.micropython,
      bundled: recipe.bundled,
      tested: recipe.tested,
      example: recipe.example,
      exampleNeeds: recipe.exampleNeeds,
      hidden: recipe.hidden,
    };
    for (const f of recipe.files) {
      const expected = f.sha256;
      if (expected && expected !== entry.files.find((e) => e.to === f.to)!.sha256) {
        throw new Error(`${recipe.id}: ${f.to} does not match the reviewed hash`);
      }
    }
    // Licence text: from the distribution, or the recipe's note.
    let licence = recipe.licenseNote ?? '';
    if (recipe.licenseFrom) {
      const member = readDistribution(recipe.source.filename, dist, (n) => n === recipe.licenseFrom)[recipe.licenseFrom];
      if (!member) throw new Error(`${recipe.id}: licence file ${recipe.licenseFrom} not found`);
      licence = new TextDecoder().decode(member);
    }
    if (recipe.bundled) {
      entry.assetBase = base;
      for (const [to, bytes] of files) {
        const path = join(outDir, '..', base, to.replace(/^\//, ''));
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, bytes);
      }
    }
    if (licence) {
      const path = join(outDir, '..', base, 'LICENSE.txt');
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, licence);
      entry.licenseAsset = `${base}LICENSE.txt`;
    }
    packages.push(entry);
    console.log(`${recipe.id} ${recipe.version}: ${entry.files.length} file(s), ${entry.files.reduce((n, f) => n + f.size, 0)} bytes${recipe.bundled ? ', bundled' : ', online'}`);
  }
  // picozero first (the blocks need it), then other offline libraries, then online ones.
  const rank = (p: CatalogueEntry) => (p.hidden ? 3 : p.id === 'picozero' ? 0 : p.bundled ? 1 : 2);
  packages.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const catalogue: Catalogue = { format: CATALOGUE_FORMAT, generated: new Date().toISOString().slice(0, 10), packages };
  writeFileSync(join(outDir, 'catalogue.json'), JSON.stringify(catalogue, null, 2) + '\n');
  console.log(`Wrote ${packages.length} packages to public/libraries/catalogue.json`);
}

interface FirmwareManifest {
  micropython: string;
  released: string;
  license: string;
  source: string;
  boards: Record<string, { file: string; url: string; sha256: string; bundled: boolean; drive: string; size?: number; asset?: string }>;
}

/** Pinned MicroPython firmware for the guided UF2 install (D 09). */
async function buildFirmware(): Promise<void> {
  const manifest = JSON.parse(readFileSync(join(root, 'libraries/firmware.json'), 'utf8')) as FirmwareManifest;
  const fwDir = join(root, 'public/firmware');
  rmSync(fwDir, { recursive: true, force: true });
  mkdirSync(fwDir, { recursive: true });
  for (const [board, fw] of Object.entries(manifest.boards)) {
    const cached = join(cacheDir, fw.file);
    let data: Uint8Array;
    if (existsSync(cached)) data = new Uint8Array(readFileSync(cached));
    else {
      const res = await fetch(fw.url);
      if (!res.ok) throw new Error(`${board} firmware: download failed (${res.status})`);
      data = new Uint8Array(await res.arrayBuffer());
    }
    if (sha256(data) !== fw.sha256) throw new Error(`${board} firmware: SHA-256 mismatch`);
    if (!existsSync(cached)) writeFileSync(cached, data);
    fw.size = data.length;
    if (fw.bundled) {
      writeFileSync(join(fwDir, fw.file), data);
      fw.asset = `firmware/${fw.file}`;
    }
    console.log(`firmware ${board}: ${fw.file}${fw.bundled ? ' (bundled)' : ' (online link)'}`);
  }
  writeFileSync(join(fwDir, 'firmware.json'), JSON.stringify(manifest, null, 2) + '\n');
}

await build();
await buildFirmware();
