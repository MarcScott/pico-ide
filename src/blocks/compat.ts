/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Block compatibility for opened and imported projects (PROJ 03, QUAL 05).
// A project that uses block types this version does not define is not
// loaded, so nothing is silently dropped; the stored project is unchanged.

import * as Blockly from 'blockly/core';

/** All block types used in a serialized workspace. */
export function blockTypesIn(state: unknown): Set<string> {
  const types = new Set<string>();
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const obj = node as Record<string, unknown>;
    // Only block objects are reached: fields (which may carry a variable
    // "type") are never visited.
    if (typeof obj.type === 'string') types.add(obj.type);
    for (const key of ['blocks', 'inputs', 'next', 'block', 'shadow']) {
      const child = obj[key];
      if (child && typeof child === 'object') {
        if (key === 'inputs') Object.values(child as object).forEach(visit);
        else visit(child);
      }
    }
  };
  const blocks = (state as { blocks?: { blocks?: unknown[] } })?.blocks?.blocks;
  if (Array.isArray(blocks)) blocks.forEach(visit);
  return types;
}

export function unknownBlockTypes(state: unknown): string[] {
  return [...blockTypesIn(state)].filter((type) => !Blockly.Blocks[type]).sort();
}
