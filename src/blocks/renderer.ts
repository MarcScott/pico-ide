/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Block renderer: Blockly's Scratch-like zelos shapes, drawn for the light
// high-contrast block colours in the theme (UX 03). Text and dropdown arrows
// are black instead of white, and selection and keyboard focus use the
// IDE's focus colour, because zelos's yellow does not show on yellow and
// orange blocks. Shapes and sizes are zelos's own.

import * as Blockly from 'blockly/core';

export const RENDERER = 'pico';

/** The IDE's --focus colour. SVG filters cannot read CSS variables. */
const FOCUS = '#0b3d91';

// Zelos's dropdown arrow, with the arrow black instead of white.
const ARROW =
  '<svg xmlns="http://www.w3.org/2000/svg" width="12.71" height="8.79" viewBox="0 0 12.71 8.79">' +
  '<g opacity="0.1"><path d="M12.71,2.44A2.41,2.41,0,0,1,12,4.16L8.08,8.08a2.45,2.45,0,0,1-3.45,0L0.72,4.16A2.42,2.42,0,0,1,0,2.44,2.48,2.48,0,0,1,.71.71C1,0.47,1.43,0,6.36,0S11.75,0.46,12,.71A2.44,2.44,0,0,1,12.71,2.44Z" fill="#231f20"/></g>' +
  '<path d="M6.36,7.79a1.43,1.43,0,0,1-1-.42L1.42,3.45a1.44,1.44,0,0,1,0-2c0.56-.56,9.31-0.56,9.87,0a1.44,1.44,0,0,1,0,2L7.37,7.37A1.43,1.43,0,0,1,6.36,7.79Z" fill="#000"/>' +
  '</svg>';

class Constants extends Blockly.zelos.ConstantProvider {
  constructor() {
    super();
    this.SELECTED_GLOW_COLOUR = FOCUS;
    this.FIELD_DROPDOWN_SVG_ARROW_DATAURI = `data:image/svg+xml,${encodeURIComponent(ARROW)}`;
  }

  // Added after zelos's own rules, so these win.
  override getCSS_(selector: string): string[] {
    const s = (rules: string) => rules.split(',').map((r) => `${selector} ${r.trim()}`).join(', ');
    return [
      ...super.getCSS_(selector),
      `${selector}.injectionDiv { --blockly-active-node-color: ${FOCUS}; }`,
      `${s('.blocklyText, .blocklyFlyoutLabelText, .blocklyEditableField>text, .blocklyNonEditableField>text, .blocklyEditableField>g>text, .blocklyNonEditableField>g>text')} { fill: #000; }`,
      `${s('.blocklyDropdownText')} { fill: #000 !important; }`,
      `${s('.blocklyHtmlInput')} { color: #000; }`,
      `${selector}.blocklyDropDownDiv .blocklyMenuItemContent { color: #000; }`,
      // The quotes on text blocks are white images.
      `${s('.text_blocks>.blocklyImageField>image')} { filter: brightness(0); }`,
      `${s('.blocklyHighlightedConnectionPathVisible')} { stroke: ${FOCUS}; }`,
    ];
  }
}

class Renderer extends Blockly.zelos.Renderer {
  protected override makeConstants_(): Blockly.zelos.ConstantProvider {
    return new Constants();
  }
}

let registered = false;
export function registerRenderer(): void {
  if (registered) return;
  registered = true;
  Blockly.blockRendering.register(RENDERER, Renderer);
}
