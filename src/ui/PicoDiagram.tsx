/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Pico header diagram (DEV 03, BLK 05). The board is drawn to scale from the
// Pico datasheet, as it looks from above with the USB socket at the top, so it
// stays left to right in every language. Each header pin shows its physical
// number and a coloured label (GP name, GND, power), so the two numbers are
// never confused. Text is real SVG text and the marked pins are also listed
// for screen readers.

import { useId } from 'preact/hooks';
import { project } from '../app/state';
import { getProfile, HEADER, type BoardProfile, type BoardProfileId } from '../board/profiles';
import { t } from '../i18n';

export interface PinMark {
  gp: number;
  /** Short role, for example "LED" or "trigger". */
  label: string;
  kind: 'selected' | 'used';
}

/** Drawing units per millimetre of board. */
const S = 6.3;
const mm = (v: number) => v * S;
const BOARD_W = mm(21);
const BOARD_H = mm(51);
/** Header pin centres: 1.61 mm in from each long edge, 2.54 mm apart. */
const pinY = (i: number) => mm(1.37 + 2.54 * i);
const NUM_GAP = 10;
const TAG_GAP = 20;
const TAG_W = 54;
const TAG_H = 12;
const NAME_GAP = 5;
const FONT = 9;
const MAX_NAME = 20;
/** Room above the board for the USB socket and its label. */
const TOP = 26;
/** On-screen size of one drawing unit, in rem, so the text size setting scales the diagram. */
const UNIT_REM = 0.08;

const PCB = '#0e7a3e';
const PCB_EDGE = '#09532a';
const SILK = '#f2f5f2';
const GOLD = '#e2c25b';
const GOLD_EDGE = '#a8862a';
const HOLE = '#ffffff';
const METAL = '#d3d8de';
const METAL_EDGE = '#7d8590';
const CHIP = '#2a2d31';

const SILKSCREEN: Record<BoardProfileId, string> = {
  pico: 'Raspberry Pi Pico ©2020',
  pico_w: 'Raspberry Pi Pico W ©2022',
  pico2: 'Raspberry Pi Pico 2 ©2024',
  pico2_w: 'Raspberry Pi Pico 2 W ©2024',
};

type PinKind = 'gp' | 'ground' | 'power' | 'system';

function pinKind(label: string): PinKind {
  if (/GND/.test(label)) return 'ground';
  if (label.startsWith('GP')) return 'gp';
  if (/VBUS|VSYS|3V3\(OUT\)/.test(label)) return 'power';
  return 'system';
}

const TAG_COLOURS: Record<PinKind | PinMark['kind'], { fill: string; text: string }> = {
  gp: { fill: '#d5ecd8', text: '#123a1e' },
  ground: { fill: '#1d1d1d', text: '#ffffff' },
  power: { fill: '#c62828', text: '#ffffff' },
  system: { fill: '#e4e1f0', text: '#2e2a4d' },
  selected: { fill: 'var(--pin-selected)', text: '#ffffff' },
  used: { fill: 'var(--pin-used)', text: '#171b24' },
};

const textWidth = (s: string, size: number) => s.length * size * 0.58;
const shorten = (s: string) => (s.length > MAX_NAME ? s.slice(0, MAX_NAME - 1) + '…' : s);

export function PicoDiagram(props: { marks?: PinMark[]; bootsel?: boolean; title?: string; board?: BoardProfileId }) {
  const marks = props.marks ?? [];
  const profile = getProfile(props.board ?? project.value?.board);
  const byGp = new Map(marks.map((m) => [m.gp, m]));
  const markOf = (index: number) => {
    const gp = HEADER[index].gp;
    return gp !== undefined ? byGp.get(gp) : undefined;
  };
  // Widen the picture on each side only as far as its longest name needs.
  const extent = (indexes: number[]) =>
    Math.max(
      TAG_GAP + TAG_W,
      ...indexes.map((i) => {
        const mark = markOf(i);
        return TAG_GAP + TAG_W + (mark ? NAME_GAP + textWidth(shorten(mark.label), FONT) : 0);
      }),
    ) + 4;
  const rows = [...Array(20).keys()];
  const left = extent(rows);
  const right = extent(rows.map((i) => 39 - i));
  const width = left + BOARD_W + right;
  const height = TOP + BOARD_H + 8;

  const pins = [];
  for (const i of rows) {
    for (const side of ['left', 'right'] as const) {
      const index = side === 'left' ? i : 39 - i;
      pins.push(<HeaderPin key={index} index={index} row={i} side={side} mark={markOf(index)} />);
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
      <svg
        viewBox={`${-left} ${-TOP} ${width} ${height}`}
        role="img"
        aria-label={props.title ?? t('diagram.title')}
        style={{ inlineSize: `${width * UNIT_REM}rem`, aspectRatio: `${width} / ${height}` }}
      >
        <text x={BOARD_W / 2} y={-mm(1.3) - 5} font-size={FONT} text-anchor="middle" fill="var(--text-muted)">
          USB
        </text>
        <PicoBoard profile={profile} bootsel={props.bootsel} />
        {pins}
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

/** One header pin: the castellated pad on the board, its physical number and its label. */
function HeaderPin({ index, row, side, mark }: { index: number; row: number; side: 'left' | 'right'; mark?: PinMark }) {
  const h = HEADER[index];
  const y = pinY(row);
  const kind = pinKind(h.label);
  const out = side === 'left' ? -1 : 1;
  const edge = side === 'left' ? 0 : BOARD_W;
  const holeX = side === 'left' ? mm(1.61) : BOARD_W - mm(1.61);
  const colours = TAG_COLOURS[mark?.kind ?? kind];
  const tagX = side === 'left' ? -TAG_GAP - TAG_W : BOARD_W + TAG_GAP;
  const name = mark ? shorten(mark.label) : '';
  return (
    <g class={mark ? `pin pin-${mark.kind}` : 'pin'}>
      {mark && <circle cx={holeX} cy={y} r={mm(1.25)} fill="none" stroke={colours.fill} stroke-width="2.4" />}
      <text x={edge + out * NUM_GAP} y={y + 3} font-size="8.5" text-anchor="middle" font-weight={mark ? '700' : '600'} fill={mark ? 'var(--text)' : 'var(--text-muted)'}>
        {h.physical}
      </text>
      <rect x={tagX} y={y - TAG_H / 2} width={TAG_W} height={TAG_H} rx="3" fill={colours.fill} />
      <text x={tagX + TAG_W / 2} y={y + 3.2} font-size={FONT} text-anchor="middle" font-weight="700" fill={colours.text}>
        {h.label}
      </text>
      {mark && (
        <text
          x={side === 'left' ? tagX - NAME_GAP : tagX + TAG_W + NAME_GAP}
          y={y + 3.2}
          font-size={FONT}
          text-anchor={side === 'left' ? 'end' : 'start'}
          font-weight={mark.kind === 'selected' ? '700' : '400'}
          fill={mark.kind === 'selected' ? 'var(--text)' : 'var(--text-muted)'}
        >
          {name !== mark.label && <title>{mark.label}</title>}
          {name}
        </text>
      )}
    </g>
  );
}

/** The board itself, with the parts a child can see on a real one. */
function PicoBoard({ profile, bootsel }: { profile: BoardProfile; bootsel?: boolean }) {
  const clipId = useId();
  const pads = [];
  for (let i = 0; i < 20; i++) {
    for (const side of ['left', 'right'] as const) {
      const label = HEADER[side === 'left' ? i : 39 - i].label;
      pads.push(<Pad key={`${side}${i}`} x={side === 'left' ? 0 : BOARD_W} y={pinY(i)} side={side} square={/GND/.test(label)} />);
    }
  }
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect width={BOARD_W} height={BOARD_H} rx={mm(1)} />
        </clipPath>
      </defs>
      <rect width={BOARD_W} height={BOARD_H} rx={mm(1)} fill={PCB} stroke={PCB_EDGE} stroke-width="1.5" />
      <g clip-path={`url(#${clipId})`}>
        {pads}
        {[
          [4.8, 2],
          [16.2, 2],
          [4.8, 49],
          [16.2, 49],
        ].map(([x, y]) => (
          <g key={`${x},${y}`}>
            <circle cx={mm(x)} cy={mm(y)} r={mm(1.6)} fill={GOLD} stroke={GOLD_EDGE} stroke-width="0.6" />
            <circle cx={mm(x)} cy={mm(y)} r={mm(1.05)} fill={HOLE} />
          </g>
        ))}
        {profile.wireless ? <WirelessParts profile={profile} /> : <PicoParts profile={profile} />}
        <text
          transform={`translate(${mm(4.3)} ${mm(44)}) rotate(-90)`}
          font-size="5.5"
          font-weight="700"
          fill={SILK}
        >
          {SILKSCREEN[profile.id]}
        </text>
      </g>
      <UsbSocket />
      {/* The on-board LED, next to the USB socket. */}
      <rect x={mm(4.6)} y={mm(4.6)} width={mm(0.9)} height={mm(1.7)} rx="0.6" fill="#a5e6a8" stroke="#2e7d32" stroke-width="0.6" />
      <text x={mm(6)} y={mm(6.2)} font-size="5.5" font-weight="700" fill={SILK}>
        LED
      </text>
      <Bootsel highlight={bootsel} />
    </g>
  );
}

/** A castellated header pad: a half hole on the edge and a through hole for a header pin. */
function Pad({ x, y, side, square }: { x: number; y: number; side: 'left' | 'right'; square: boolean }) {
  const inward = side === 'left' ? 1 : -1;
  const length = mm(2.6);
  return (
    <g>
      <rect
        x={side === 'left' ? x - 1 : x - length}
        y={y - mm(0.85)}
        width={length + 1}
        height={mm(1.7)}
        rx={square ? 0 : mm(0.45)}
        fill={GOLD}
        stroke={GOLD_EDGE}
        stroke-width="0.6"
      />
      <circle cx={x} cy={y} r={mm(0.55)} fill={HOLE} />
      <circle cx={x + inward * mm(1.61)} cy={y} r={mm(0.5)} fill={HOLE} />
    </g>
  );
}

function UsbSocket() {
  const x = mm(6.75);
  const w = mm(7.5);
  return (
    <g>
      <rect x={x - mm(0.8)} y={mm(2.8)} width={w + mm(1.6)} height={mm(1.2)} rx="1" fill={METAL} stroke={METAL_EDGE} stroke-width="0.6" />
      <rect x={x} y={-mm(1.3)} width={w} height={mm(5.6)} rx={mm(0.6)} fill={METAL} stroke={METAL_EDGE} stroke-width="0.8" />
      <rect x={x + mm(1.2)} y={mm(0.2)} width={w - mm(2.4)} height={mm(2.2)} rx="1.5" fill="none" stroke={METAL_EDGE} stroke-width="0.6" />
      <rect x={x + mm(2.1)} y={mm(1)} width={mm(0.9)} height={mm(0.7)} fill={METAL_EDGE} />
      <rect x={x + w - mm(3)} y={mm(1)} width={mm(0.9)} height={mm(0.7)} fill={METAL_EDGE} />
    </g>
  );
}

function Bootsel({ highlight }: { highlight?: boolean }) {
  const cx = mm(7.2);
  const cy = mm(11.6);
  return (
    <g>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sy) => <rect key={`${sx}${sy}`} x={cx + sx * mm(1.7) - (sx < 0 ? mm(0.6) : 0)} y={cy + sy * mm(1.5) - mm(0.35)} width={mm(0.6)} height={mm(0.7)} fill={METAL} stroke={METAL_EDGE} stroke-width="0.4" />),
      )}
      <rect x={cx - mm(1.7)} y={cy - mm(2.2)} width={mm(3.4)} height={mm(4.4)} rx={mm(0.4)} fill="#e3e6ea" stroke="#8a929c" stroke-width="0.6" />
      <circle cx={cx} cy={cy} r={mm(1.15)} fill="#fbfbfb" stroke="#b4bac3" stroke-width="0.8" />
      {highlight ? (
        <g>
          <circle cx={cx} cy={cy} r={mm(3)} fill="none" stroke="var(--pin-selected)" stroke-width="3" />
          <rect x={mm(10.4)} y={cy - 7} width="44" height="14" rx="3" fill="var(--pin-selected)" />
          <text x={mm(10.4) + 22} y={cy + 3.2} font-size="8.5" font-weight="700" text-anchor="middle" fill="#ffffff">
            BOOTSEL
          </text>
        </g>
      ) : (
        <text x={cx} y={mm(15.2)} font-size="5" font-weight="700" text-anchor="middle" fill={SILK}>
          BOOTSEL
        </text>
      )}
    </g>
  );
}

/** A square chip with contacts along each edge and its name on top. */
function Chip({ cx, cy, size, label }: { cx: number; cy: number; size: number; label: string }) {
  const s = mm(size);
  const contacts = [];
  for (let i = 0; i < 7; i++) {
    const at = -s / 2 + (s / 8) * (i + 1);
    contacts.push(
      <rect key={`t${i}`} x={cx + at - 0.8} y={cy - s / 2 - 1.4} width="1.6" height="2" fill="#9aa0a8" />,
      <rect key={`b${i}`} x={cx + at - 0.8} y={cy + s / 2 - 0.6} width="1.6" height="2" fill="#9aa0a8" />,
      <rect key={`l${i}`} x={cx - s / 2 - 1.4} y={cy + at - 0.8} width="2" height="1.6" fill="#9aa0a8" />,
      <rect key={`r${i}`} x={cx + s / 2 - 0.6} y={cy + at - 0.8} width="2" height="1.6" fill="#9aa0a8" />,
    );
  }
  return (
    <g>
      {contacts}
      <rect x={cx - s / 2} y={cy - s / 2} width={s} height={s} rx="1.5" fill={CHIP} />
      <circle cx={cx - s / 2 + 4} cy={cy - s / 2 + 4} r="1.3" fill="#4a4f57" />
      <text x={cx} y={cy + 2.6} font-size="7.5" font-weight="700" text-anchor="middle" fill="#e6e8eb">
        {label}
      </text>
    </g>
  );
}

/** Small parts: [x, y, width, height] in millimetres. */
function Smd({ parts, fill = '#c9a77c' }: { parts: number[][]; fill?: string }) {
  return (
    <g>
      {parts.map(([x, y, w, h]) => (
        <rect key={`${x},${y}`} x={mm(x - w / 2)} y={mm(y - h / 2)} width={mm(w)} height={mm(h)} rx="0.4" fill={fill} stroke="#6d5a3f" stroke-width="0.4" />
      ))}
    </g>
  );
}

function Crystal({ x, y }: { x: number; y: number }) {
  return <rect x={mm(x - 1.6)} y={mm(y - 1.25)} width={mm(3.2)} height={mm(2.5)} rx="1" fill={METAL} stroke={METAL_EDGE} stroke-width="0.6" />;
}

/** Power parts near the top: the regulator chip and its inductor. */
function PowerParts() {
  return (
    <g>
      <rect x={mm(13.9)} y={mm(7.6)} width={mm(1.8)} height={mm(1.8)} rx="0.6" fill={CHIP} />
      <rect x={mm(13.5)} y={mm(15.4)} width={mm(2.6)} height={mm(2.6)} rx="1" fill="#4a4f57" />
      <rect x={mm(14.1)} y={mm(16)} width={mm(1.4)} height={mm(1.4)} rx="0.6" fill="#6b717a" />
    </g>
  );
}

/** Pico and Pico 2: chip in the middle, raspberry logo and debug pads at the far end. */
function PicoParts({ profile }: { profile: BoardProfile }) {
  return (
    <g>
      <PowerParts />
      <Chip cx={mm(10.5)} cy={mm(25.8)} size={7} label={profile.chip} />
      <rect x={mm(6.6)} y={mm(33.3)} width={mm(3.2)} height={mm(2.2)} rx="0.6" fill={CHIP} />
      <Crystal x={13.8} y={34.4} />
      <Smd
        parts={[
          [5.9, 20.6, 0.6, 1.1],
          [5.9, 22.6, 0.6, 1.1],
          [15.2, 21.4, 0.6, 1.1],
          [15.2, 30.2, 0.6, 1.1],
          [5.9, 30.4, 0.6, 1.1],
          [9.2, 20.4, 1.1, 0.6],
          [12.2, 20.4, 1.1, 0.6],
          [10.5, 31.4, 1.1, 0.6],
          [11.2, 8.6, 0.6, 1.1],
        ]}
      />
      <RaspberryLogo cx={mm(10.5)} cy={mm(41.4)} />
      <DebugPads />
    </g>
  );
}

/** Pico W and Pico 2 W: the wireless module and its antenna take the far end. */
function WirelessParts({ profile }: { profile: BoardProfile }) {
  const zigzag = [];
  for (let i = 0; i <= 8; i++) zigzag.push(`${mm(6.8 + i * 0.925)},${mm(i % 2 ? 46 : 49.6)}`);
  return (
    <g>
      <PowerParts />
      <Chip cx={mm(10.5)} cy={mm(22)} size={7} label={profile.chip} />
      <rect x={mm(6.2)} y={mm(26.9)} width={mm(3)} height={mm(2)} rx="0.6" fill={CHIP} />
      <Crystal x={13.8} y={27.9} />
      <Smd
        parts={[
          [5.9, 17.6, 0.6, 1.1],
          [15.2, 19.8, 0.6, 1.1],
          [15.2, 24.4, 0.6, 1.1],
          [5.9, 24.4, 0.6, 1.1],
        ]}
      />
      {[-2.54, 0, 2.54].map((dx) => (
        <g key={dx}>
          <circle cx={mm(10.5 + dx)} cy={mm(31)} r={mm(0.8)} fill={GOLD} stroke={GOLD_EDGE} stroke-width="0.6" />
          <circle cx={mm(10.5 + dx)} cy={mm(31)} r={mm(0.45)} fill={HOLE} />
        </g>
      ))}
      <rect x={mm(5.2)} y={mm(32.4)} width={mm(10.6)} height={mm(11)} rx={mm(0.5)} fill={METAL} stroke={METAL_EDGE} stroke-width="0.8" />
      <rect x={mm(6)} y={mm(33.2)} width={mm(9)} height={mm(9.4)} rx={mm(0.3)} fill="none" stroke="#bcc2ca" stroke-width="0.6" />
      <polyline points={zigzag.join(' ')} fill="none" stroke="#2f9a5a" stroke-width="2" stroke-linejoin="round" />
    </g>
  );
}

/** Three castellated debug pads on the short edge, labelled as on the board. */
function DebugPads() {
  return (
    <g>
      {[-2.54, 0, 2.54].map((dx) => {
        const x = mm(10.5 + dx);
        return (
          <g key={dx}>
            <rect x={x - mm(0.85)} y={BOARD_H - mm(2.4)} width={mm(1.7)} height={mm(2.4) + 1} rx={dx === 0 ? 0 : mm(0.45)} fill={GOLD} stroke={GOLD_EDGE} stroke-width="0.6" />
            <circle cx={x} cy={BOARD_H} r={mm(0.55)} fill={HOLE} />
            <circle cx={x} cy={BOARD_H - mm(1.4)} r={mm(0.45)} fill={HOLE} />
          </g>
        );
      })}
      <text x={mm(10.5)} y={BOARD_H - mm(3)} font-size="5" font-weight="700" text-anchor="middle" fill={SILK}>
        DEBUG
      </text>
    </g>
  );
}

/** A raspberry drawn in silkscreen lines: two leaves and seven drupelets. */
function RaspberryLogo({ cx, cy }: { cx: number; cy: number }) {
  const drupelets = [
    [0, -1.1],
    [-1.7, -0.2],
    [1.7, -0.2],
    [0, 0.75],
    [-1.7, 1.65],
    [1.7, 1.65],
    [0, 2.5],
  ];
  const leaf = (dir: number) =>
    `M0 ${mm(-2.1)} C ${mm(dir * 0.9)} ${mm(-3.9)} ${mm(dir * 2.9)} ${mm(-3.8)} ${mm(dir * 2.8)} ${mm(-2.9)} C ${mm(dir * 2.5)} ${mm(-2.1)} ${mm(dir * 1.2)} ${mm(-1.9)} 0 ${mm(-2.1)} Z`;
  return (
    <g transform={`translate(${cx} ${cy})`} fill="none" stroke={SILK} stroke-width="1">
      <path d={leaf(-1)} />
      <path d={leaf(1)} />
      {drupelets.map(([x, y]) => (
        <circle key={`${x},${y}`} cx={mm(x)} cy={mm(y)} r={mm(1)} />
      ))}
    </g>
  );
}
