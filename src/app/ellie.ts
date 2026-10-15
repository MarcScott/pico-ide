/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Ellie-Dee, the LED who repeats what a program prints in a speech bubble
// (UX 05). This model turns run events into her mood and her bubble. The
// console stays the full record and the only part screen readers announce.

import { computed, effect, signal } from '@preact/signals';
import type { ConnectionManager } from '../transport/connection';
import type { ConsoleModel } from './console';
import { t } from '../i18n';

export type EllieMood = 'asleep' | 'ready' | 'talking' | 'listening' | 'happy' | 'oops';

export interface EllieBubble {
  text: string;
  /** 'say' is the program's own output; 'hint' is the IDE speaking through her. */
  kind: 'say' | 'hint';
  /** Changes each time the bubble appears afresh, so it can pop in. */
  appearance: number;
}

/** She stops talking this long after the last output. */
export const QUIET_MS = 1500;
/** Output that stops mid-line on a prompt for this long is probably input() waiting. */
export const PROMPT_MS = 400;
/** The bubble fades after this long without new output. */
export const STALE_MS = 5000;
/** Fast output updates the bubble at most this often. */
export const UPDATE_MS = 100;
/** She cheers this long after a program finishes, then settles. */
export const HAPPY_MS = 4000;
/**
 * A program still running this long after it started is under way, so she is happy while it
 * runs. The wait stops a program that fails at once from flashing happy before "oops".
 */
export const UNDERWAY_MS = 1000;
/** She says "oops" this long after an error, then settles; the hint stays. */
export const OOPS_MS = 8000;

type Timer = ReturnType<typeof setTimeout>;

export class EllieModel {
  readonly mood = signal<EllieMood>('asleep');
  readonly bubble = signal<EllieBubble | null>(null);
  readonly stale = signal(false);
  /** The program seems to be waiting at an input() prompt, so the console asks for an answer. */
  readonly asking = computed(() => this.mood.value === 'listening');
  private running = false;
  /** The program has been running long enough to count as under way. */
  private underway = false;
  /** Output since the last newline. */
  private line = '';
  /** The last complete line that had something in it. */
  private lastLine = '';
  /** What the child just typed for input(), which MicroPython echoes back. */
  private echo: string | null = null;
  private appearances = 0;
  private pending: string | null = null;
  private cooldown: Timer | null = null;
  private quiet: Timer | null = null;
  private fade: Timer | null = null;
  private settle: Timer | null = null;
  private warmup: Timer | null = null;

  connected(): void {
    if (this.mood.value === 'asleep') this.mood.value = 'ready';
  }

  disconnected(): void {
    this.running = false;
    this.stopTimers();
    this.mood.value = 'asleep';
    this.bubble.value = null;
  }

  programStarted(): void {
    this.running = true;
    this.line = '';
    this.lastLine = '';
    this.echo = null;
    this.stopTimers();
    this.underway = false;
    this.mood.value = 'ready';
    this.bubble.value = null;
    this.stale.value = false;
    this.warmup = setTimeout(() => {
      this.underway = true;
      if (this.running && this.mood.value === 'ready') this.mood.value = 'happy';
    }, UNDERWAY_MS);
  }

  /** Program output (stdout) while a program runs. */
  output(text: string): void {
    if (!this.running) return;
    let fresh = false;
    const parts = text.split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) fresh = this.endLine() || fresh;
      this.line += parts[i];
    }
    const partial = this.line.trim();
    const echoing = partial !== '' && this.echo !== null && this.echo.startsWith(partial);
    if (partial && !echoing) fresh = true;
    // Nothing new to say: only newlines, or the echo of the child's own answer.
    if (!fresh) return;
    const shown = partial && !echoing ? this.line.trimEnd() : this.lastLine;
    this.mood.value = 'talking';
    this.say(shown);
    clearTimeout(this.quiet ?? undefined);
    // input('Name? ') leaves a prompt without a newline; print(".", end="") does not end like a prompt.
    const prompting = /([?:>]\s*|\s)$/.test(this.line) && partial !== '';
    this.quiet = setTimeout(() => {
      if (this.running) this.mood.value = prompting ? 'listening' : this.resting();
    }, prompting ? PROMPT_MS : QUIET_MS);
  }

  /** The child answered an input() prompt in the console. */
  inputSent(text: string): void {
    if (!this.running) return;
    this.echo = text.trim();
    this.line = '';
    clearTimeout(this.quiet ?? undefined);
    this.mood.value = this.resting();
  }

  programEnded(ending: 'finished' | 'stopped' | 'error', hint?: string): void {
    this.running = false;
    this.underway = false;
    clearTimeout(this.warmup ?? undefined);
    this.flush();
    clearTimeout(this.quiet ?? undefined);
    clearTimeout(this.settle ?? undefined);
    if (ending === 'error') {
      this.mood.value = 'oops';
      if (hint) this.show(hint, 'hint');
      this.settle = setTimeout(() => this.mood.value === 'oops' && (this.mood.value = 'ready'), OOPS_MS);
      return;
    }
    this.mood.value = ending === 'finished' ? 'happy' : 'ready';
    if (this.bubble.value) this.stale.value = true;
    if (ending === 'finished') this.settle = setTimeout(() => this.mood.value === 'happy' && (this.mood.value = 'ready'), HAPPY_MS);
  }

  /** Finish the current line; true if it was something new to say. */
  private endLine(): boolean {
    const done = this.line.trimEnd();
    this.line = '';
    if (!done.trim()) return false;
    if (this.echo !== null && done.trim() === this.echo) {
      this.echo = null;
      return false;
    }
    this.echo = null;
    this.lastLine = done;
    return true;
  }

  /** Program output: shown at once, then at most every UPDATE_MS while it keeps coming. */
  private say(text: string): void {
    if (this.bubble.value?.kind !== 'say' || this.cooldown === null) {
      this.show(text, 'say');
      this.cooldown = setTimeout(() => this.cool(), UPDATE_MS);
    } else {
      this.pending = text;
    }
  }

  private cool(): void {
    this.cooldown = null;
    if (this.pending === null) return;
    this.flush();
    this.cooldown = setTimeout(() => this.cool(), UPDATE_MS);
  }

  private flush(): void {
    if (this.pending === null) return;
    this.show(this.pending, 'say');
    this.pending = null;
  }

  private show(text: string, kind: EllieBubble['kind']): void {
    const current = this.bubble.value;
    const fresh = !current || current.kind !== kind || this.stale.value;
    this.bubble.value = { text, kind, appearance: fresh ? ++this.appearances : current.appearance };
    this.stale.value = false;
    clearTimeout(this.fade ?? undefined);
    this.fade = setTimeout(() => (this.stale.value = true), STALE_MS);
  }

  /** How she waits when she isn't talking or listening: happy while a program is under way. */
  private resting(): EllieMood {
    return this.running && this.underway ? 'happy' : 'ready';
  }

  private stopTimers(): void {
    for (const timer of [this.cooldown, this.quiet, this.fade, this.settle, this.warmup]) clearTimeout(timer ?? undefined);
    this.cooldown = this.quiet = this.fade = this.settle = this.warmup = null;
    this.pending = null;
  }
}

export const ellie = new EllieModel();

/** Let Ellie-Dee hear program output and follow the connection. */
export function initEllie(connection: ConnectionManager, consoleModel: ConsoleModel): () => void {
  consoleModel.onOutput = (text) => {
    if (connection.state.value === 'running') ellie.output(text);
  };
  const follow = effect(() => {
    const state = connection.state.value;
    if (state === 'disconnected' || state === 'error') ellie.disconnected();
    else if (state === 'ready') ellie.connected();
  });
  // Ellie-Dee is hidden from screen readers, so say when a program asks a question.
  const ask = effect(() => {
    if (ellie.asking.value) consoleModel.announce(t('console.asking'));
  });
  return () => {
    follow();
    ask();
  };
}
