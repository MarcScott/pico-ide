/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Copy local assets the IDE needs at runtime and collect licence notices.
//
//   npx tsx tools/build-assets.ts
//
// - Blockly's media files are served from the IDE itself, never a CDN (OFF 02).
// - public/licenses.json lists third-party licences shown in About (QUAL 06).

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const nm = (p: string) => join(root, 'node_modules', p);

// Blockly media
const media = join(root, 'public/blockly-media');
rmSync(media, { recursive: true, force: true });
mkdirSync(media, { recursive: true });
for (const f of readdirSync(nm('blockly/media'))) {
  if (/\.(mp3|wav|ogg)$/.test(f)) continue; // sounds are turned off
  cpSync(join(nm('blockly/media'), f), join(media, f));
}

// Licences of bundled npm packages, libraries and firmware.
interface Notice {
  name: string;
  version: string;
  license: string;
  text: string;
}
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string; license: string; dependencies: Record<string, string> };
// The IDE's own licence comes first.
const own = `Copyright 2026 Raspberry Pi Foundation\n\n${readFileSync(join(root, 'LICENSE'), 'utf8')}`;
const notices: Notice[] = [{ name: 'Pico IDE', version: pkg.version, license: pkg.license, text: own }];
// Packages bundled with the dependencies: CodeMirror's, and TensorFlow.js's long and seedrandom.
const runtime = new Set([...Object.keys(pkg.dependencies), '@blockly/field-grid-dropdown', '@lezer/common', '@lezer/highlight', '@lezer/lr', '@lezer/python', 'style-mod', 'w3c-keyname', 'crelt', '@marijn/find-cluster-break', '@preact/signals-core', 'long', 'seedrandom']);
for (const name of [...runtime].sort()) {
  const dir = nm(name);
  if (!existsSync(join(dir, 'package.json'))) continue;
  const meta = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string; license?: string };
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  const text = file ? readFileSync(join(dir, file), 'utf8') : `${meta.license ?? 'See package'} licence (no licence file in the package).`;
  notices.push({ name, version: meta.version, license: meta.license ?? 'unknown', text });
}
const catalogue = JSON.parse(readFileSync(join(root, 'public/libraries/catalogue.json'), 'utf8')) as {
  packages: { name: string; version: string; license: string; licenseAsset?: string; bundled: boolean; hidden?: boolean }[];
};
for (const p of catalogue.packages) {
  if (p.hidden || !p.bundled || !p.licenseAsset) continue;
  notices.push({ name: p.name, version: p.version, license: p.license, text: readFileSync(join(root, 'public', p.licenseAsset), 'utf8') });
}
const fw = JSON.parse(readFileSync(join(root, 'libraries/firmware.json'), 'utf8')) as { micropython: string; license: string };
notices.push({
  name: 'MicroPython firmware',
  version: fw.micropython,
  license: fw.license,
  text: readFileSync(join(root, 'libraries/MICROPYTHON-LICENSE.txt'), 'utf8'),
});
writeFileSync(join(root, 'public/licenses.json'), JSON.stringify(notices, null, 1) + '\n');
console.log(`Copied Blockly media and wrote ${notices.length} licence notices.`);
