/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const nm = (p: string) => fileURLToPath(new URL(`./node_modules/${p}`, import.meta.url));

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  resolve: {
    // Use Blockly's ESM entry points (named exports) under Node, as in the browser.
    alias: [
      { find: /^blockly\/core$/, replacement: nm('blockly/blockly.mjs') },
      { find: /^blockly\/python$/, replacement: nm('blockly/python.mjs') },
      { find: /^blockly\/blocks$/, replacement: nm('blockly/blocks.mjs') },
      { find: /^blockly\/msg\/en$/, replacement: nm('blockly/msg/en.mjs') },
    ],
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'],
    environment: 'jsdom',
    // The cache is keyed on file contents, so import.meta.glob results (such
    // as the list of locale files) go stale when files are added. Keep it off.
    fsModuleCache: false,
    server: { deps: { inline: [/@blockly\//] } },
  },
} as never);
