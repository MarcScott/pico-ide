/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Ellie-Dee drawn as SVG, one pose per mood. True-to-life details: the bent
// long leg is the anode (+), the short leg the cathode (−), the flat edge of
// the rim marks the cathode, and she glows brightest while she talks.
// The drawing is still; styles.css animates it through the ld-* classes.

import type { EllieMood } from '../../app/ellie';

export const MOODS: EllieMood[] = ['asleep', 'ready', 'talking', 'listening', 'happy', 'oops'];

const LIGHT: Record<EllieMood, number> = { asleep: 0, ready: 0.15, talking: 1, listening: 0.55, happy: 1, oops: 0.3 };
const UNLIT = '#23824a';
const LIT = '#56e38e';
const GLOW = '#5df29a';
const WIRE = '#8d969c';
const MOUTH = '#4a1a24';
const TONGUE = '#ff8fa3';
const OUT = 'var(--ld-outline)';

let uid = 0;

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: string, b: string, t: number) =>
  '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const star = (x: number, y: number, s: number) => {
  const k = s * 0.32;
  return `M${x} ${y - s}L${x + k} ${y - k}L${x + s} ${y}L${x + k} ${y + k}L${x} ${y + s}L${x - k} ${y + k}L${x - s} ${y}L${x - k} ${y - k}Z`;
};

type Point = [number, number];

/** Ellie-Dee in one mood. `viseme` (1-4) freezes the talking mouth on one shape. */
export function drawEllie(mood: EllieMood, viseme = 0): string {
  const id = `ld${++uid}`;
  const cx = 60;
  const r = 33;
  const top = 30;
  const domeY = top + r;
  const rimTop = 112;
  const rimH = 9;
  const legTop = rimTop + rimH;
  const ground = 148;
  const s = r / 26;
  const level = LIGHT[mood];
  const body = mix(UNLIT, LIT, level);
  const ex = r * 0.4;
  const ey = domeY + 2 * s;
  const erx = 5.6 * s;
  const ery = 6.8 * s;
  const my = ey + 16 * s;
  const sw = (2.3 * s).toFixed(2);
  const p: string[] = [];

  p.push(
    `<defs><radialGradient id="${id}h"><stop offset="0" stop-color="${GLOW}" stop-opacity=".7"/><stop offset=".5" stop-color="${GLOW}" stop-opacity=".25"/><stop offset="1" stop-color="${GLOW}" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="${id}c" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#ffffff" stop-opacity=".85"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>`,
  );
  p.push('<g class="ld-all">');
  if (level > 0) p.push(`<circle class="ld-halo" cx="${cx}" cy="${domeY + 8}" r="${r * 1.75}" fill="url(#${id}h)" opacity="${Math.min(1, level + 0.1).toFixed(2)}"/>`);

  // Legs: the cathode (left) is short and straight; the anode (right) is longer, so it is bent.
  const lx = cx - 9;
  const rx = cx + 9;
  p.push(`<path d="M${lx} ${legTop}V${ground}" stroke="${WIRE}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`);
  p.push(`<path d="M${rx} ${legTop}V${legTop + 7}L${rx + 5} ${legTop + 12}L${rx} ${legTop + 17}V${ground}" stroke="${WIRE}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`);
  for (const x of [lx, rx]) p.push(`<rect x="${x - 7.5}" y="${ground - 2}" width="15" height="7" rx="3.5" fill="#3b4249" stroke="${OUT}" stroke-width="1.4"/>`);

  // Body: rim with a flat cathode side, the epoxy dome, its inner glow and a shine.
  p.push('<g class="ld-bod">');
  const rl = cx - r - 1;
  const rr = cx + r + 6;
  p.push(`<path d="M${rl} ${rimTop}H${rr - 3}Q${rr} ${rimTop} ${rr} ${rimTop + 3}V${rimTop + rimH - 3}Q${rr} ${rimTop + rimH} ${rr - 3} ${rimTop + rimH}H${rl}Z" fill="${mix(body, '#000000', 0.14)}" stroke="${OUT}" stroke-width="2"/>`);
  p.push(`<path d="M${cx - r} ${rimTop}V${domeY}A${r} ${r} 0 0 1 ${cx + r} ${domeY}V${rimTop}Z" fill="${body}" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>`);
  if (level > 0) p.push(`<ellipse cx="${cx}" cy="${domeY + r * 0.35}" rx="${r * 0.72}" ry="${r * 0.95}" fill="url(#${id}c)" opacity="${(level * 0.75).toFixed(2)}"/>`);
  const gx = cx - r * 0.5;
  const gy = domeY - r * 0.15;
  p.push(`<ellipse cx="${gx}" cy="${gy}" rx="${r * 0.12}" ry="${r * 0.34}" transform="rotate(-16 ${gx} ${gy})" fill="#ffffff" opacity="${(0.45 + level * 0.25).toFixed(2)}"/>`);

  // Face
  const stroke = (d: string, w: string | number = sw) => `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const eyeAt = (d: number, gox: number, goy: number) => {
    const x = cx + d * ex;
    return (
      `<ellipse cx="${x}" cy="${ey}" rx="${erx}" ry="${ery}" fill="#ffffff" stroke="${OUT}" stroke-width="1.6"/>` +
      `<circle cx="${x + gox}" cy="${ey + goy}" r="${erx * 0.55}" fill="#1c1c24"/>` +
      `<circle cx="${x + gox + erx * 0.22}" cy="${ey + goy - ery * 0.28}" r="${erx * 0.18}" fill="#ffffff"/>`
    );
  };
  const blinkDelay = (-((uid * 1.7) % 4.6)).toFixed(2);
  const eyes = (gox: number, goy: number) => `<g class="ld-blink" style="animation-delay:${blinkDelay}s">${eyeAt(-1, gox, goy)}${eyeAt(1, gox, goy)}</g>`;
  const shut = (d: number, shape: 'sleep' | 'squeeze') => {
    const x = cx + d * ex;
    if (shape === 'sleep') return stroke(`M${x - erx} ${ey}Q${x} ${ey + ery * 0.7} ${x + erx} ${ey}`);
    return stroke(`M${x + d * erx} ${ey - ery * 0.6}L${x - d * erx * 0.7} ${ey}L${x + d * erx} ${ey + ery * 0.6}`);
  };
  const brow = (d: number, lift: number, tilt: number) => {
    const x = cx + d * ex;
    const y = ey - ery - 4 * s - lift;
    return stroke(`M${x - erx} ${y + tilt * d}Q${x} ${y - 2.5 * s} ${x + erx} ${y - tilt * d}`, (2.1 * s).toFixed(2));
  };
  const grin = (w: number, h: number) =>
    `<path d="M${cx - w * s} ${my - 2 * s}Q${cx} ${my + h * s} ${cx + w * s} ${my - 2 * s}Z" fill="${MOUTH}" stroke="${OUT}" stroke-width="1.6" stroke-linejoin="round"/>`;
  const tongue = (y: number, w: number) => `<ellipse cx="${cx}" cy="${my + y * s}" rx="${w * s}" ry="${2 * s}" fill="${TONGUE}"/>`;
  const blush = (o: string) =>
    [-1, 1].map((d) => `<ellipse cx="${cx + d * (ex + erx * 0.9)}" cy="${ey + ery + 2 * s}" rx="${4 * s}" ry="${2.6 * s}" fill="#ff7f9c" opacity="${o}"/>`).join('');
  // Talking mouth shapes: open grin, half open, closed, "ee".
  const visemes = [
    grin(10, 13) + tongue(4.2, 4),
    grin(7.5, 8),
    stroke(`M${cx - 8 * s} ${my}Q${cx} ${my + 5 * s} ${cx + 8 * s} ${my}`),
    `<rect x="${cx - 9 * s}" y="${my - 2 * s}" width="${18 * s}" height="${6 * s}" rx="${3 * s}" fill="${MOUTH}" stroke="${OUT}" stroke-width="1.6"/><rect x="${cx - 7.5 * s}" y="${my - 1.2 * s}" width="${15 * s}" height="${2 * s}" rx="${s}" fill="#ffffff"/>`,
  ];
  const face: Record<EllieMood, () => string> = {
    asleep: () => shut(-1, 'sleep') + shut(1, 'sleep') + `<ellipse cx="${cx}" cy="${my + 1}" rx="${2.8 * s}" ry="${2.4 * s}" fill="${MOUTH}"/>`,
    ready: () => eyes(0, 0.6 * s) + brow(-1, 1.5 * s, 0) + brow(1, 1.5 * s, 0) + blush('.3') + stroke(`M${cx - 9.5 * s} ${my - 1 * s}Q${cx} ${my + 8 * s} ${cx + 9.5 * s} ${my - 1 * s}`),
    talking: () =>
      eyes(0, 0.9 * s) +
      brow(-1, 2 * s, 0) +
      brow(1, 2 * s, 0) +
      (viseme ? visemes[viseme - 1] : visemes.map((v, i) => `<g class="ld-v ld-v${i + 1}">${v}</g>`).join('')),
    listening: () =>
      eyes(erx * 0.3, -ery * 0.4) +
      brow(-1, 3 * s, 0) +
      brow(1, 4 * s, 0) +
      stroke(`M${cx - 6 * s} ${my}Q${cx} ${my + 4 * s} ${cx + 6 * s} ${my - 1 * s}`) +
      `<ellipse cx="${cx + 6 * s}" cy="${my + 1.4 * s}" rx="${2.4 * s}" ry="${1.8 * s}" fill="${TONGUE}" stroke="${OUT}" stroke-width="1"/>`,
    happy: () => eyes(0, 0.3 * s) + brow(-1, 3 * s, 0) + brow(1, 3 * s, 0) + blush('.45') + grin(12, 16) + tongue(5, 4.4),
    oops: () =>
      shut(-1, 'squeeze') +
      shut(1, 'squeeze') +
      brow(-1, 2 * s, -1 * s) +
      brow(1, 2 * s, -1 * s) +
      `<rect x="${cx - 9 * s}" y="${my - 3 * s}" width="${18 * s}" height="${8 * s}" rx="${2.5 * s}" fill="#ffffff" stroke="${OUT}" stroke-width="1.6"/>` +
      stroke(`M${cx - 9 * s} ${my + 1 * s}H${cx + 9 * s}M${cx - 3 * s} ${my - 3 * s}V${my + 5 * s}M${cx + 3 * s} ${my - 3 * s}V${my + 5 * s}`, 1.2),
  };
  p.push(face[mood]());
  if (mood === 'oops') {
    // A bead of sweat at her temple; animated, it runs down the side of her face.
    const x = cx - r + 7;
    const y = domeY - 4;
    p.push(`<path class="ld-sweat" d="M${x} ${y - 6}C${x + 3.8} ${y - 1} ${x + 3.8} ${y + 3} ${x} ${y + 3}C${x - 3.8} ${y + 3} ${x - 3.8} ${y - 1} ${x} ${y - 6}Z" fill="#9ad8ff" stroke="${OUT}" stroke-width="1.2"/>`);
  }

  // Wire arms, posed for each mood. Shoulders sit just inside the body.
  const ay = rimTop - 20;
  const arm = (shoulder: Point, [hand, ctrl]: [Point, Point], cls = '') =>
    `<g class="ld-arm ${cls}" style="transform-origin:${shoulder[0]}px ${shoulder[1]}px"><path d="M${shoulder[0]} ${shoulder[1]}Q${ctrl[0]} ${ctrl[1]} ${hand[0]} ${hand[1]}" fill="none" stroke="${WIRE}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<circle cx="${hand[0]}" cy="${hand[1]}" r="4" fill="${WIRE}" stroke="${OUT}" stroke-width="1.4"/></g>`;
  const left: Record<string, [Point, Point]> = { down: [[17, 108], [19, 96]], droop: [[21, 113], [20, 100]], hip: [[28, 104], [12, 92]], up: [[14, 64], [15, 88]] };
  const right: Record<string, [Point, Point]> = {
    down: [[103, 108], [101, 96]],
    droop: [[99, 113], [100, 100]],
    wave: [[108, 64], [111, 88]],
    gesture: [[110, 82], [106, 98]],
    ear: [[97, 58], [112, 78]],
    up: [[106, 64], [105, 88]],
    scratch: [[89, 40], [114, 70]],
  };
  const pose: Record<EllieMood, [string, string]> = {
    asleep: ['droop', 'droop'],
    ready: ['hip', 'wave'],
    talking: ['hip', 'gesture'],
    listening: ['hip', 'ear'],
    happy: ['up', 'up'],
    oops: ['down', 'scratch'],
  };
  const [l, rt] = pose[mood];
  const leftClass = mood === 'happy' ? 'ld-cheerL' : '';
  const rightClass = mood === 'happy' ? 'ld-cheerR' : rt === 'wave' ? 'ld-wave' : rt === 'gesture' ? 'ld-gesture' : '';
  p.push(arm([cx - r + 3, ay], left[l], leftClass) + arm([cx + r - 3, ay], right[rt], rightClass));
  p.push('</g>');

  const note = 'font-family: var(--sans); font-weight: 700; fill: var(--text-muted);';
  if (mood === 'asleep') {
    p.push(`<text class="ld-z ld-z1" x="${cx + r + 2}" y="${top + 14}" style="${note} font-size: 15px;">z</text><text class="ld-z ld-z2" x="${cx + r + 12}" y="${top + 4}" style="${note} font-size: 11px;">z</text>`);
  }
  if (mood === 'happy') {
    p.push(`<path class="ld-spark" d="${star(cx - r - 6, top + 2, 6)}" fill="#f5c400" stroke="${OUT}" stroke-width="1.2"/><path class="ld-spark" d="${star(cx + r + 8, top + 10, 5)}" fill="#f5c400" stroke="${OUT}" stroke-width="1.2"/>`);
  }
  p.push('</g>');

  return `<svg class="ld ${mood}${viseme ? ' still' : ''}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 158" focusable="false">${p.join('')}</svg>`;
}
