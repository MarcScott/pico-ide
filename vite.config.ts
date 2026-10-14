/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * After a build, list every file the IDE needs with its size and SHA-256.
 * The service worker downloads exactly these files, checks each hash and
 * only then switches to the new offline copy (OFF 01, OFF 02, OFF 04).
 */
function offlineManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'pico-offline-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const walk = (dir: string): string[] =>
        readdirSync(dir).flatMap((name) => {
          const full = join(dir, name);
          return statSync(full).isDirectory() ? walk(full) : [full];
        });
      const skip = (path: string) => path.endsWith('.map') || path === 'sw.js' || path === 'offline-manifest.json';
      const files = walk(outDir)
        .map((full) => ({ full, path: relative(outDir, full).split('\\').join('/') }))
        .filter((f) => !skip(f.path))
        .sort((a, b) => a.path.localeCompare(b.path))
        .map(({ full, path }) => {
          const data = readFileSync(full);
          return { path, size: data.length, sha256: createHash('sha256').update(data).digest('hex') };
        });
      const version = createHash('sha256')
        .update(files.map((f) => `${f.path} ${f.sha256}`).join('\n'))
        .digest('hex')
        .slice(0, 12);
      const totalBytes = files.reduce((n, f) => n + f.size, 0);
      writeFileSync(
        join(outDir, 'offline-manifest.json'),
        JSON.stringify({ format: 1, version, app: `${pkg.version}+${version}`, generated: new Date().toISOString(), totalBytes, files }, null, 1),
      );
      console.log(`offline-manifest.json: ${files.length} files, ${(totalBytes / 1024 / 1024).toFixed(1)} MB, version ${version}`);
    },
  };
}

export default defineConfig({
  base: './',
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'preact' },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 4000,
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  plugins: [offlineManifest()],
} as never);
