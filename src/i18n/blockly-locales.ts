/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Blockly's own messages (standard block labels and menus) per language.
// Each language is a separate bundled chunk so it is available offline.

type Loader = () => Promise<Record<string, string>>;

const LOADERS: Record<string, Loader> = {
  en: async () => (await import('blockly/msg/en')) as unknown as Record<string, string>,
};

export async function blocklyMessagesFor(code: string): Promise<Record<string, string>> {
  const base = code.replace(/-X[AB]$/, '').split('-')[0];
  return (LOADERS[base] ?? LOADERS.en)();
}
