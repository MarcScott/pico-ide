/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Toolbox categories drawn like Scratch's: a circle in the category's colour
// before each name, instead of Blockly's coloured bar. Detect, Decide and Do,
// the three steps, are marked so the stylesheet can make them stand out and
// join them into one sequence even when Decide is open (BLK 01, D 11).

import * as Blockly from 'blockly/core';

/** Toolbox ids of the three steps, in order. */
export const STEPS = ['detect', 'decide', 'do'];

type Parts = {
  id: string;
  level: number;
  container: HTMLDivElement | null;
  contents: HTMLDivElement | null;
  label: Element | null;
};

// The circle's fill and edge are the block colours of the category's style:
// "loop_category" goes with "loop_blocks".
function paint(row: HTMLDivElement | null, colour: string, workspace: Blockly.WorkspaceSvg, style: string): void {
  if (!row) return;
  const blockStyle = workspace.getTheme().blockStyles[style.replace(/_category$/, '_blocks')];
  row.style.setProperty('--category-colour', colour);
  row.style.setProperty('--category-edge', blockStyle?.colourTertiary ?? colour);
}

function decorate({ id, level, container, contents, label }: Parts): void {
  if (!container || !contents || !label) return;
  const dot = document.createElement('span');
  dot.className = 'categoryDot';
  dot.setAttribute('aria-hidden', 'true');
  contents.insertBefore(dot, label);
  if (level === 0 && STEPS.includes(id)) container.classList.add('categoryStep', `categoryStep-${id}`);
  if (level > 0) container.classList.add('categorySub');
}

function styleOf(def: Blockly.utils.toolbox.ToolboxItemInfo | null): string {
  const d = def as { categorystyle?: string; categoryStyle?: string } | null;
  return d?.categorystyle ?? d?.categoryStyle ?? '';
}

class Category extends Blockly.ToolboxCategory {
  protected override addColourBorder_(colour: string): void {
    paint(this.rowDiv_, colour, this.workspace_, styleOf(this.toolboxItemDef_));
  }

  protected override createDom_(): HTMLDivElement {
    const div = super.createDom_();
    decorate({ id: this.getId(), level: this.getLevel(), container: this.htmlDiv_, contents: this.rowContents_, label: this.labelDom_ });
    return div;
  }
}

class CollapsibleCategory extends Blockly.CollapsibleToolboxCategory {
  protected override addColourBorder_(colour: string): void {
    paint(this.rowDiv_, colour, this.workspace_, styleOf(this.toolboxItemDef_));
  }

  override createDom_(): HTMLDivElement {
    const div = super.createDom_();
    decorate({ id: this.getId(), level: this.getLevel(), container: this.htmlDiv_, contents: this.rowContents_, label: this.labelDom_ });
    return div;
  }
}

let registered = false;
export function registerCategories(): void {
  if (registered) return;
  registered = true;
  const { register, Type } = Blockly.registry;
  register(Type.TOOLBOX_ITEM, Blockly.ToolboxCategory.registrationName, Category, true);
  register(Type.TOOLBOX_ITEM, Blockly.CollapsibleToolboxCategory.registrationName, CollapsibleCategory, true);
}
