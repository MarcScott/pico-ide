/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EllieModel, HAPPY_MS, OOPS_MS, PROMPT_MS, QUIET_MS, STALE_MS, UNDERWAY_MS, UPDATE_MS } from '../../src/app/ellie';
import { drawEllie, MOODS } from '../../src/ui/ellie/drawing';

function running(): EllieModel {
  const e = new EllieModel();
  e.connected();
  e.programStarted();
  return e;
}

describe('Ellie-Dee (UX 05)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('sleeps until the Pico connects, and again when it is unplugged', () => {
    const e = new EllieModel();
    expect(e.mood.value).toBe('asleep');
    e.connected();
    expect(e.mood.value).toBe('ready');
    e.programStarted();
    e.output('Hi\n');
    e.disconnected();
    expect(e.mood.value).toBe('asleep');
    expect(e.bubble.value).toBeNull();
  });

  test('says what the program prints, goes quiet (happy while it runs), and the bubble fades', () => {
    const e = running();
    e.output('Hello\n');
    expect(e.mood.value).toBe('talking');
    expect(e.bubble.value).toMatchObject({ text: 'Hello', kind: 'say' });
    vi.advanceTimersByTime(QUIET_MS);
    expect(e.mood.value).toBe('happy');
    expect(e.stale.value).toBe(false);
    vi.advanceTimersByTime(STALE_MS);
    expect(e.stale.value).toBe(true);
  });

  test('output outside a program, such as console commands, is not hers to say', () => {
    const e = new EllieModel();
    e.connected();
    e.output('42\n');
    expect(e.bubble.value).toBeNull();
    expect(e.mood.value).toBe('ready');
  });

  test('fast output updates the same bubble, at most every UPDATE_MS', () => {
    const e = running();
    e.output('Dial: 1\n');
    const first = e.bubble.value!.appearance;
    for (let i = 2; i <= 20; i++) {
      vi.advanceTimersByTime(20);
      e.output(`Dial: ${i}\n`);
    }
    expect(e.bubble.value!.text).not.toBe('Dial: 20');
    vi.advanceTimersByTime(UPDATE_MS);
    expect(e.bubble.value).toMatchObject({ text: 'Dial: 20', appearance: first });
  });

  test('output split across chunks shows the line as it grows, and blank lines change nothing', () => {
    const e = running();
    e.output('Temperature: ');
    e.output('21.4\n');
    vi.advanceTimersByTime(UPDATE_MS);
    expect(e.bubble.value!.text).toBe('Temperature: 21.4');
    e.output('\n\n');
    vi.advanceTimersByTime(UPDATE_MS);
    expect(e.bubble.value!.text).toBe('Temperature: 21.4');
  });

  test('a prompt left without a newline makes her listen, and the echoed answer is not repeated', () => {
    const e = running();
    e.output('Hello from the Pico\n');
    vi.advanceTimersByTime(UPDATE_MS);
    e.output("What's your name? ");
    vi.advanceTimersByTime(UPDATE_MS);
    expect(e.bubble.value!.text).toBe("What's your name?");
    expect(e.asking.value).toBe(false);
    vi.advanceTimersByTime(PROMPT_MS);
    expect(e.mood.value).toBe('listening');
    expect(e.asking.value).toBe(true);
    e.inputSent('Sam');
    expect(e.mood.value).toBe('ready');
    expect(e.asking.value).toBe(false);
    e.output('Sam\n'); // MicroPython echoes what was typed
    vi.advanceTimersByTime(UPDATE_MS);
    expect(e.bubble.value!.text).toBe("What's your name?");
    e.output('Hi Sam\n');
    vi.advanceTimersByTime(UPDATE_MS);
    expect(e.bubble.value!.text).toBe('Hi Sam');
    expect(e.mood.value).toBe('talking');
  });

  test('dots printed without newlines are not mistaken for a prompt', () => {
    const e = running();
    e.output('Loading.');
    e.output('.');
    vi.advanceTimersByTime(PROMPT_MS);
    expect(e.mood.value).toBe('talking');
    vi.advanceTimersByTime(QUIET_MS);
    expect(e.mood.value).toBe('happy');
  });

  test('a program that keeps running makes her happy once it is under way, between talking', () => {
    const e = running();
    vi.advanceTimersByTime(UNDERWAY_MS - 1);
    expect(e.mood.value).toBe('ready');
    vi.advanceTimersByTime(1);
    expect(e.mood.value).toBe('happy');
    e.output('tick\n');
    expect(e.mood.value).toBe('talking');
    vi.advanceTimersByTime(QUIET_MS);
    expect(e.mood.value).toBe('happy');
    e.programEnded('stopped');
    expect(e.mood.value).toBe('ready');
  });

  test('a program that fails at once never flashes happy', () => {
    const e = running();
    vi.advanceTimersByTime(UNDERWAY_MS / 2);
    e.programEnded('error', 'Oops!');
    vi.advanceTimersByTime(UNDERWAY_MS);
    expect(e.mood.value).toBe('oops');
  });

  test('a finished program makes her happy for a while; the last line stays, faded', () => {
    const e = running();
    e.output('Done!\n');
    e.programEnded('finished');
    expect(e.mood.value).toBe('happy');
    expect(e.bubble.value!.text).toBe('Done!');
    expect(e.stale.value).toBe(true);
    vi.advanceTimersByTime(HAPPY_MS);
    expect(e.mood.value).toBe('ready');
  });

  test('an error makes her say oops with a hint bubble that pops in afresh', () => {
    const e = running();
    e.output('about to fail\n');
    const before = e.bubble.value!.appearance;
    e.programEnded('error', 'Oops! Line 2 of main.py has a problem.');
    expect(e.mood.value).toBe('oops');
    expect(e.bubble.value).toMatchObject({ kind: 'hint', text: 'Oops! Line 2 of main.py has a problem.' });
    expect(e.bubble.value!.appearance).toBeGreaterThan(before);
    vi.advanceTimersByTime(OOPS_MS);
    expect(e.mood.value).toBe('ready');
    expect(e.bubble.value!.kind).toBe('hint');
  });

  test('stopping a program settles her, and running again clears the bubble', () => {
    const e = running();
    e.output('tick\n');
    e.programEnded('stopped');
    expect(e.mood.value).toBe('ready');
    expect(e.stale.value).toBe(true);
    e.programStarted();
    expect(e.bubble.value).toBeNull();
  });
});

describe('Ellie-Dee drawings', () => {
  test('every mood draws, talking has four mouth shapes, and gradient ids never clash', () => {
    for (const mood of MOODS) expect(drawEllie(mood)).toMatch(new RegExp(`^<svg class="ld ${mood}"`));
    expect(drawEllie('talking').match(/class="ld-v ld-v\d"/g)).toHaveLength(4);
    expect(drawEllie('talking', 1)).toContain('class="ld talking still"');
    const ids = [drawEllie('ready'), drawEllie('ready')].map((svg) => /id="(ld\d+)h"/.exec(svg)?.[1]);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
  });

  test('the long leg is bent and the rim has a flat side, as on a real LED', () => {
    const svg = drawEllie('ready');
    expect(svg).toMatch(/<path d="M69 121V128L74 133L69 138V148"/); // anode: bent
    expect(svg).toMatch(/<path d="M51 121V148"/); // cathode: straight
    expect(svg).toMatch(/<path d="M26 112H/); // rim starts flat on the cathode side
  });
});
