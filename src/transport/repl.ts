/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// MicroPython raw REPL protocol.
//
// Uses the documented mechanisms from
// https://docs.micropython.org/en/latest/reference/repl.html :
//   Ctrl-A enter raw REPL, Ctrl-B leave it, Ctrl-C interrupt, Ctrl-D execute
//   or soft reset, and raw paste mode (Ctrl-E A Ctrl-A) with flow control.
// Every wait has a timeout and interruption is treated as fallible.

import type { ByteChannel } from './channel';
import { concatBytes, decodeUtf8, indexOfBytes, utf8 } from './bytes';
import { DeviceExecError, TransportError } from './errors';

const CTRL_A = 0x01;
const CTRL_B = 0x02;
const CTRL_C = 0x03;
const CTRL_D = 0x04;
const EOT = new Uint8Array([CTRL_D]);
const RAW_BANNER = utf8('raw REPL; CTRL-B to exit\r\n');
const RAW_PROMPT = utf8('raw REPL; CTRL-B to exit\r\n>');
const SOFT_REBOOT = utf8('soft reboot\r\n');

export interface FollowHandlers {
  /** Program output, decoded as UTF-8 as it arrives. */
  onStdout?: (text: string) => void;
  /** Aborts waiting (the program keeps running on the board). */
  signal?: AbortSignal;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
}

type Waiter = { check: () => boolean; resolve: () => void; rejoined?: () => void };

/**
 * Finds and opens the board's serial port again after it dropped, or gives
 * null. See `RawRepl.rejoin`.
 */
export type Rejoin = (lost: ByteChannel, error: Error) => Promise<ByteChannel | null>;

export class RawRepl {
  private buffer: Uint8Array = new Uint8Array(0);
  private waiter: Waiter | null = null;
  private lost: Error | null = null;
  private useRawPaste = true;
  /** True once the board has shown the raw REPL prompt. */
  inRawRepl = false;
  /** Receives bytes that arrive while no operation is reading. */
  onUnsolicited: ((chunk: Uint8Array) => void) | null = null;
  /** Called when the channel is lost. */
  onLost: ((error: Error) => void) | null = null;
  /**
   * When set, a port that drops is not lost at once: this is called to find
   * and open it again. A program that makes the Pico act as a USB keyboard
   * changes its USB setup, so the serial port drops and comes back (USB
   * re-enumeration), and a soft reset changes it back the same way. Meanwhile
   * reads keep waiting (their timeouts still run) and writes wait for the new
   * port. Bytes the board sent while the port was gone are lost.
   */
  rejoin: Rejoin | null = null;
  /** Called when the port drops and a rejoin starts, and when it ends. */
  onRejoin: ((phase: 'started' | 'done' | 'failed') => void) | null = null;
  private reading = 0;
  private channel: ByteChannel;
  /** Set while the port is being found again. */
  private rejoining: Promise<void> | null = null;
  /** Counts successful rejoins, so an operation can tell one happened. */
  private generation = 0;

  constructor(channel: ByteChannel) {
    this.channel = channel;
    this.attach(channel);
  }

  private attach(channel: ByteChannel): void {
    this.channel = channel;
    channel.onData = (chunk) => {
      if (channel === this.channel) this.receive(chunk);
    };
    channel.onClose = (error) => {
      if (channel === this.channel) this.channelClosed(error);
    };
  }

  get isLost(): boolean {
    return this.lost !== null || (!this.rejoining && !this.channel.isOpen);
  }

  /** The channel in use now: a rejoin replaces the one the REPL was made with. */
  get activeChannel(): ByteChannel {
    return this.channel;
  }

  /** True while the port has dropped and is being found again. */
  get isRejoining(): boolean {
    return this.rejoining !== null;
  }

  private receive(chunk: Uint8Array): void {
    if (this.reading === 0 && this.onUnsolicited) {
      this.onUnsolicited(chunk);
      return;
    }
    this.buffer = this.buffer.length ? concatBytes(this.buffer, chunk) : chunk.slice();
    this.wake();
  }

  private channelClosed(error: Error | null): void {
    const rejoin = this.rejoin;
    if (error && rejoin && !this.rejoining) {
      const dropped = this.channel;
      this.onRejoin?.('started');
      this.rejoining = (async () => {
        let next: ByteChannel | null = null;
        try {
          next = await rejoin(dropped, error);
        } catch {
          next = null;
        }
        // Give up if the connection was closed on purpose meanwhile.
        if (next && this.lost) {
          await next.close().catch(() => undefined);
          next = null;
        }
        this.rejoining = null;
        if (next) {
          this.attach(next);
          this.generation++;
          this.onRejoin?.('done');
          const w = this.waiter;
          if (w?.rejoined) w.rejoined();
          else this.wake();
        } else {
          this.onRejoin?.('failed');
          this.markLost(error);
        }
      })();
      return;
    }
    this.markLost(error);
  }

  private markLost(error: Error | null): void {
    if (this.lost) return;
    this.lost = new TransportError('device-lost', error?.message ?? 'The serial port closed');
    this.inRawRepl = false;
    this.wake();
    this.onLost?.(this.lost);
  }

  /** Stop waiting for a dropped port to come back, and treat it as lost. */
  abandon(): void {
    this.markLost(null);
  }

  private wake(): void {
    const w = this.waiter;
    if (w && (this.lost || w.check())) {
      this.waiter = null;
      w.resolve();
    }
  }

  /**
   * Wait until `check` passes, data arrives, or the timeout expires. With
   * `failOnRejoin`, a rejoin while waiting rejects with `RejoinedError`
   * instead, because what was waited for may have been lost in the gap.
   */
  private waitFor(check: () => boolean, timeoutMs: number, signal?: AbortSignal, failOnRejoin = false): Promise<void> {
    if (this.lost) return Promise.reject(this.lost);
    if (check()) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (err?: Error) => {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (this.waiter === waiter) this.waiter = null;
        if (err) reject(err);
        else if (this.lost) reject(this.lost);
        else resolve();
      };
      const onAbort = () => finish(new TransportError('cancelled', 'Stopped waiting'));
      const waiter: Waiter = {
        check,
        resolve: () => finish(),
        rejoined: failOnRejoin ? () => finish(new RejoinedError()) : undefined,
      };
      this.waiter = waiter;
      if (Number.isFinite(timeoutMs)) {
        timer = setTimeout(
          () => finish(new TransportError('timeout', `No response from the board after ${timeoutMs} ms`)),
          timeoutMs,
        );
      }
      signal?.addEventListener('abort', onAbort);
    });
  }

  private take(n: number): Uint8Array {
    const out = this.buffer.slice(0, n);
    this.buffer = this.buffer.slice(n);
    return out;
  }

  private async begin<T>(fn: () => Promise<T>): Promise<T> {
    this.reading++;
    try {
      return await fn();
    } finally {
      this.reading--;
      if (this.reading === 0 && this.buffer.length && this.onUnsolicited) {
        const rest = this.take(this.buffer.length);
        this.onUnsolicited(rest);
      }
    }
  }

  /** Read until `ending` is seen; returns everything up to and including it. */
  async readUntil(ending: Uint8Array, timeoutMs: number, signal?: AbortSignal, failOnRejoin = false): Promise<Uint8Array> {
    let idx = -1;
    await this.waitFor(
      () => {
        idx = indexOfBytes(this.buffer, ending);
        return idx >= 0;
      },
      timeoutMs,
      signal,
      failOnRejoin,
    );
    return this.take(idx + ending.length);
  }

  async readExactly(n: number, timeoutMs: number): Promise<Uint8Array> {
    await this.waitFor(() => this.buffer.length >= n, timeoutMs);
    return this.take(n);
  }

  async write(data: Uint8Array | string | number[]): Promise<void> {
    if (this.rejoining) await this.rejoining;
    if (this.lost) throw this.lost;
    const bytes = typeof data === 'string' ? utf8(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
    await this.channel.write(bytes);
  }

  private discardBuffer(): Uint8Array {
    return this.take(this.buffer.length);
  }

  /** Send Ctrl-C without waiting for anything. */
  async sendInterrupt(): Promise<void> {
    await this.write([CTRL_C]);
  }

  /**
   * Get to the raw REPL prompt from any state: a running program, the
   * friendly REPL, or the raw REPL. Interrupts a running program.
   * Returns the text that was discarded (useful for diagnostics).
   */
  enterRawRepl(timeoutMs = 3000): Promise<string> {
    return this.begin(async () => {
      let discarded = '';
      for (let attempt = 0; attempt < 3; attempt++) {
        await this.write([0x0d, CTRL_C, CTRL_C]);
        await delay(attempt === 0 ? 120 : 400);
        discarded += decodeUtf8(this.discardBuffer());
        await this.write([0x0d, CTRL_A]);
        try {
          await this.readUntil(RAW_PROMPT, attempt === 2 ? timeoutMs : Math.min(timeoutMs, 1200));
          // Anything after the prompt belongs to nobody.
          this.discardBuffer();
          this.inRawRepl = true;
          return discarded;
        } catch (err) {
          if (!(err instanceof TransportError) || err.code !== 'timeout') throw err;
          discarded += decodeUtf8(this.discardBuffer());
        }
      }
      // Decide what the silence or chatter means.
      if (discarded.trim().length === 0) {
        throw new TransportError('not-micropython', 'No reply to Ctrl-C / Ctrl-A', discarded);
      }
      throw new TransportError('program-wont-stop', 'The board kept running after Ctrl-C', discarded);
    });
  }

  /** Leave the raw REPL for the normal (friendly) REPL. */
  async exitRawRepl(): Promise<void> {
    await this.write([0x0d, CTRL_B]);
    this.inRawRepl = false;
  }

  /**
   * Soft reset from the raw REPL. Clears the Python heap, imported modules
   * and timers. In raw REPL mode MicroPython runs boot.py but not main.py.
   * Text printed by boot.py is passed to `onOutput`.
   */
  softReset(onOutput?: (text: string) => void, timeoutMs = 8000): Promise<void> {
    return this.begin(async () => {
      if (!this.inRawRepl) await this.enterRawRepl(timeoutMs);
      const generation = this.generation;
      await this.write([CTRL_D]);
      try {
        await this.readUntil(SOFT_REBOOT, timeoutMs, undefined, true);
        const rest = await this.readUntil(RAW_BANNER, timeoutMs, undefined, true);
        const bootText = decodeUtf8(rest.subarray(0, rest.length - RAW_BANNER.length));
        if (bootText.trim() && onOutput) onOutput(bootText);
        await this.readUntil(utf8('>'), timeoutMs, undefined, true);
      } catch (err) {
        // A slow port may still be coming back when a read times out.
        if (this.rejoining) await this.rejoining;
        if (this.lost) throw this.lost;
        if (!(err instanceof RejoinedError) && generation === this.generation) throw err;
        // A program had changed the Pico's USB setup, and the reset changed it
        // back, so the port dropped and came back during the reset and its
        // replies were lost. The reset itself happened; find the prompt again.
        this.inRawRepl = false;
        await this.enterRawRepl(timeoutMs);
      }
      this.inRawRepl = true;
    });
  }

  /**
   * Send code to the raw REPL and start it running. Uses raw paste mode with
   * flow control when the firmware supports it.
   */
  private async sendCode(code: string, timeoutMs: number): Promise<void> {
    const bytes = utf8(code);
    if (this.useRawPaste) {
      await this.write([0x05, 0x41, 0x01]);
      const reply = await this.readExactly(2, timeoutMs);
      if (reply[0] === 0x52 && reply[1] === 0x01) {
        await this.rawPasteWrite(bytes, timeoutMs);
        return;
      }
      if (reply[0] === 0x52 && reply[1] === 0x00) {
        // Understood but unsupported: fall through to standard raw REPL.
      } else {
        // Very old firmware echoes the request; resynchronise on the prompt.
        await this.readUntil(utf8('w REPL; CTRL-B to exit\r\n>'), timeoutMs);
      }
      this.useRawPaste = false;
    }
    for (let i = 0; i < bytes.length; i += 256) {
      await this.write(bytes.subarray(i, i + 256));
      await delay(10);
    }
    await this.write([CTRL_D]);
    const ok = await this.readExactly(2, timeoutMs);
    if (ok[0] !== 0x4f || ok[1] !== 0x4b) {
      throw new TransportError('protocol', 'The board did not accept the code', decodeUtf8(ok));
    }
  }

  private async rawPasteWrite(bytes: Uint8Array, timeoutMs: number): Promise<void> {
    const header = await this.readExactly(2, timeoutMs);
    const increment = header[0] | (header[1] << 8);
    let window = increment;
    let i = 0;
    while (i < bytes.length) {
      while (window === 0 || this.buffer.length > 0) {
        const b = (await this.readExactly(1, timeoutMs))[0];
        if (b === 0x01) {
          window += increment;
        } else if (b === CTRL_D) {
          // The board ended the paste early (usually a compile error).
          await this.write(EOT);
          return;
        } else {
          throw new TransportError('protocol', `Unexpected byte ${b} during raw paste`);
        }
      }
      const n = Math.min(window, bytes.length - i);
      await this.write(bytes.subarray(i, i + n));
      window -= n;
      i += n;
    }
    await this.write(EOT);
    const ack = await this.readUntil(EOT, timeoutMs);
    if (ack.length !== 1) {
      // Anything before the acknowledgement is flow control.
      for (let k = 0; k < ack.length - 1; k++) {
        if (ack[k] !== 0x01) throw new TransportError('protocol', 'Raw paste did not finish cleanly');
      }
    }
  }

  /**
   * Wait for a program started with `sendCode` to finish. Streams stdout as it
   * arrives. Resolves with the collected stdout and stderr (traceback).
   */
  private async follow(timeoutMs: number, handlers: FollowHandlers = {}): Promise<ExecResult> {
    const decoder = new TextDecoder('utf-8');
    let stdout = '';
    // Stream stdout until the first Ctrl-D.
    for (;;) {
      await this.waitFor(() => this.buffer.length > 0, timeoutMs, handlers.signal);
      const end = this.buffer.indexOf(CTRL_D);
      const chunk = this.take(end >= 0 ? end : this.buffer.length);
      const text = decoder.decode(chunk, { stream: end < 0 });
      if (text) {
        stdout += text;
        handlers.onStdout?.(text);
      }
      if (end >= 0) {
        this.take(1);
        break;
      }
    }
    const err = await this.readUntil(EOT, timeoutMs, handlers.signal);
    const stderr = decodeUtf8(err.subarray(0, err.length - 1));
    await this.readUntil(utf8('>'), timeoutMs, handlers.signal);
    return { stdout, stderr };
  }

  /**
   * Execute code in the raw REPL and return its output. Throws
   * DeviceExecError if the code raised an exception.
   */
  exec(code: string, timeoutMs = 10000, handlers: FollowHandlers = {}): Promise<ExecResult> {
    return this.begin(async () => {
      if (!this.inRawRepl) await this.enterRawRepl(3000);
      await this.sendCode(code, timeoutMs);
      const result = await this.follow(timeoutMs, handlers);
      if (result.stderr) throw new DeviceExecError(result.stderr);
      return result;
    });
  }

  /**
   * Run a user program. Output streams through `handlers.onStdout`; the
   * promise resolves when the program ends (normally, with an error, or
   * after a successful interrupt). Errors are returned, not thrown.
   */
  run(code: string, handlers: FollowHandlers = {}): Promise<ExecResult> {
    return this.begin(async () => {
      if (!this.inRawRepl) await this.enterRawRepl(3000);
      await this.sendCode(code, 10000);
      return this.follow(Infinity, handlers);
    });
  }

  /** Write bytes for a running program's input(), such as a typed line. */
  async sendInput(text: string): Promise<void> {
    await this.write(utf8(text));
  }
}

/** The port dropped and came back while waiting, so a reply may have been lost. */
class RejoinedError extends TransportError {
  constructor() {
    super('timeout', 'The serial port dropped and came back');
  }
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
