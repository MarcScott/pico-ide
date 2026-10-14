/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Pico header diagram (DEV 03, BLK 05). Shows physical pin numbers next to
// GP names so the two are never confused. Text is real SVG text and the
// same information is available as a list for screen readers. The board is
// drawn as it looks from above with the USB socket at the top, so it stays
// left to right in every language.

import { HEADER } from '../board/profiles';
import { t } from '../i18n';

export interface PinMark {
  gp: number;
  /** Short role, for example "LED" or "trigger". */
  label: string;
  kind: 'selected' | 'used';
}

const W = 340;
const ROW = 17;
const TOP = 46;

export function PicoDiagram(props: { marks?: PinMark[]; showGround?: boolean; bootsel?: boolean; title?: string }) {
  const marks = props.marks ?? [];
  const byGp = new Map(marks.map((m) => [m.gp, m]));
  const height = TOP + ROW * 20 + 24;
  const boardX = 120;
  const boardW = 100;
  const pin = (index: number) => HEADER[index];
  const items = [];
  for (let i = 0; i < 20; i++) {
    for (const side of ['left', 'right'] as const) {
      const h = side === 'left' ? pin(i) : pin(39 - i);
      const y = TOP + i * ROW + 8;
      const x = side === 'left' ? boardX + 8 : boardX + boardW - 8;
      const mark = h.gp !== undefined ? byGp.get(h.gp) : undefined;
      const ground = /GND/.test(h.label);
      const fill = mark?.kind === 'selected' ? 'var(--pin-selected)' : mark?.kind === 'used' ? 'var(--pin-used)' : ground && props.showGround ? 'var(--pin-ground)' : 'var(--pin-normal)';
      const anchor = side === 'left' ? 'end' : 'start';
      const labelX = side === 'left' ? boardX - 6 : boardX + boardW + 6;
      const numX = side === 'left' ? boardX + 20 : boardX + boardW - 20;
      items.push(
        <g key={`${side}-${i}`} class={mark ? `pin pin-${mark.kind}` : 'pin'}>
          <circle cx={x} cy={y} r={mark ? 6 : 4.5} fill={fill} stroke="#2b2b2b" stroke-width="1" />
          <text x={numX} y={y + 3.5} font-size="9" text-anchor="middle" fill="#e8f5e9">
            {h.physical}
          </text>
          <text x={labelX} y={y + 4} font-size="11" text-anchor={anchor} font-weight={mark ? '700' : '400'} fill={mark ? 'var(--text)' : 'var(--text-muted)'}>
            {side === 'left' ? `${mark ? mark.label + ' → ' : ''}${h.label}` : `${h.label}${mark ? ' ← ' + mark.label : ''}`}
          </text>
        </g>,
      );
    }
  }
  const summary = marks
    .filter((m) => m.kind === 'selected')
    .map((m) => {
      const h = HEADER.find((x) => x.gp === m.gp);
      return t('diagram.pinItem', { label: m.label, gp: `GP${m.gp}`, physical: h?.physical ?? '?' });
    });
  return (
    <figure class="pico-diagram" dir="ltr">
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={props.title ?? t('diagram.title')} width="100%" style={{ maxWidth: '360px' }}>
        <rect x={boardX} y={TOP - 12} width={boardW} height={ROW * 20 + 14} rx="6" fill="#1f7a3a" stroke="#0f4d22" />
        <rect x={boardX + 35} y={TOP - 30} width="30" height="22" rx="3" fill="#b9bec7" stroke="#6b7280" />
        <text x={boardX + 50} y={TOP - 34} font-size="10" text-anchor="middle" fill="var(--text-muted)">
          USB
        </text>
        <rect x={boardX + 36} y={TOP + 120} width="28" height="28" fill="#222" />
        <text x={boardX + 50} y={TOP + 138} font-size="7" text-anchor="middle" fill="#ddd">
          RP2
        </text>
        {props.bootsel && (
          <g>
            <circle cx={boardX + 30} cy={TOP + 30} r="9" fill="#fff" stroke="var(--pin-selected)" stroke-width="4" />
            <text x={boardX + 50} y={TOP + 56} font-size="10" font-weight="700" text-anchor="middle" fill="#fff">
              BOOTSEL
            </text>
          </g>
        )}
        {items}
      </svg>
      {summary.length > 0 && (
        <figcaption>
          <ul class="pin-summary">
            {summary.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </figcaption>
      )}
    </figure>
  );
}
