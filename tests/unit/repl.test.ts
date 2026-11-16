/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Raw REPL protocol against a simulated MicroPython board, so framing,
// raw-paste flow control, split UTF-8 and interrupts are tested without hardware.
import { describe, expect, test } from 'vitest';
import type { ByteChannel } from '../../src/transport/channel';
import { RawRepl } from '../../src/transport/repl';
import { DeviceExecError, TransportError } from '../../src/transport/errors';
import { splitReply } from '../../src/board/protocol';
import { requestRouter } from '../../src/transport/requests';

type Result = { stdout: string; stderr?: string; hang?: boolean };

class FakeBoard implements ByteChannel {
  onData: ((c: Uint8Array) => void) | null = null;
  onClose: ((e: Error | null) => void) | null = null;
  isOpen = true;
  mode: 'friendly' | 'raw' | 'paste' | 'running' = 'friendly';
  code: number[] = [];
  received = 0;
  window = 16;
  pasteHeader: number[] = [];
  stopRunning: (() => void) | null = null;
  /** What a running program has been sent on its input. */
  stdin = '';
  onStdin: ((text: string) => void) | null = null;
  constructor(private readonly program: (code: string) => Result) {}

  private emit(text: string | number[]): void {
    const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : new Uint8Array(text);
    // Deliver in small, uneven chunks to exercise reassembly.
    let i = 0;
    const send = () => {
      if (i >= bytes.length || !this.isOpen) return;
      const n = 1 + ((i * 7) % 5);
      this.onData?.(bytes.slice(i, i + n));
      i += n;
      queueMicrotask(send);
    };
    queueMicrotask(send);
  }

  async write(data: Uint8Array): Promise<void> {
    for (const b of data) this.byte(b);
  }

  private byte(b: number): void {
    switch (this.mode) {
      case 'friendly':
        if (b === 0x01) {
          this.mode = 'raw';
          this.emit('raw REPL; CTRL-B to exit\r\n>');
        } else if (b === 0x03) this.emit('\r\n>>> ');
        return;
      case 'raw':
        if (this.pasteHeader.length || b === 0x05) {
          this.pasteHeader.push(b);
          if (this.pasteHeader.length === 3) {
            this.pasteHeader = [];
            this.mode = 'paste';
            this.code = [];
            this.received = 0;
            this.emit([0x52, 0x01, this.window, 0]);
          }
          return;
        }
        if (b === 0x01) this.emit('raw REPL; CTRL-B to exit\r\n>');
        else if (b === 0x02) {
          this.mode = 'friendly';
          this.emit('\r\nMicroPython\r\n>>> ');
        } else if (b === 0x04 && this.code.length === 0) {
          this.emit('soft reboot\r\nraw REPL; CTRL-B to exit\r\n>');
        } else if (b === 0x04) {
          this.emit('OK');
          this.execute();
        } else if (b !== 0x03 && b !== 0x0d) this.code.push(b);
        return;
      case 'paste':
        if (b === 0x04) {
          this.emit([0x04]);
          this.execute();
          return;
        }
        this.code.push(b);
        this.received++;
        if (this.received % this.window === 0) this.emit([0x01]);
        return;
      case 'running':
        if (b === 0x03) this.stopRunning?.();
        else {
          this.stdin += String.fromCharCode(b);
          this.onStdin?.(this.stdin);
        }
        return;
    }
  }

  private execute(): void {
    const source = new TextDecoder().decode(new Uint8Array(this.code));
    this.code = [];
    const r = this.program(source);
    const finish = (stdout: string, stderr: string) => {
      this.mode = 'raw';
      this.emit(`${stdout}\x04${stderr}\x04>`);
    };
    if (r.hang) {
      this.mode = 'running';
      this.emit(r.stdout);
      this.stopRunning = () => finish('', 'Traceback (most recent call last):\r\nKeyboardInterrupt: \r\n');
      return;
    }
    finish(r.stdout, r.stderr ?? '');
  }

  /** End a running program, as if it printed `stdout` and finished. */
  endRun(stdout: string): void {
    this.mode = 'raw';
    this.emit(`${stdout}\x04\x04>`);
  }

  async close(): Promise<void> {
    this.isOpen = false;
  }

  unplug(): void {
    this.isOpen = false;
    this.onClose?.(new Error('lost'));
  }
}

describe('raw REPL protocol', () => {
  test('long code is sent with raw-paste flow control and output is collected', async () => {
    let seen = '';
    const board = new FakeBoard((code) => {
      seen = code;
      return { stdout: 'done\r\n' };
    });
    const repl = new RawRepl(board);
    await repl.enterRawRepl();
    const code = 'x = 1\n'.repeat(200);
    const r = await repl.exec(code);
    expect(seen).toBe(code);
    expect(r.stdout).toBe('done\r\n');
  });

  test('UTF-8 split across chunks is decoded correctly while streaming', async () => {
    const board = new FakeBoard(() => ({ stdout: 'héllo ✓ wörld\r\n' }));
    const repl = new RawRepl(board);
    await repl.enterRawRepl();
    let streamed = '';
    const r = await repl.run('print("x")', { onStdout: (t) => (streamed += t) });
    expect(streamed).toBe('héllo ✓ wörld\r\n');
    expect(r.stderr).toBe('');
  });

  test('errors raise DeviceExecError with the traceback', async () => {
    const board = new FakeBoard(() => ({ stdout: '', stderr: 'Traceback (most recent call last):\r\nOSError: [Errno 2] ENOENT\r\n' }));
    const repl = new RawRepl(board);
    await repl.enterRawRepl();
    const err = await repl.exec('open("x")').catch((e) => e);
    expect(err).toBeInstanceOf(DeviceExecError);
    expect((err as DeviceExecError).hasErrno('ENOENT')).toBe(true);
    expect((err as DeviceExecError).exceptionType).toBe('OSError');
  });

  test('Ctrl-C ends a running program with KeyboardInterrupt', async () => {
    const board = new FakeBoard(() => ({ stdout: 'tick\r\n', hang: true }));
    const repl = new RawRepl(board);
    await repl.enterRawRepl();
    const running = repl.run('while True: pass');
    await new Promise((r) => setTimeout(r, 20));
    await repl.sendInterrupt();
    const r = await running;
    expect(r.stdout).toBe('tick\r\n');
    expect(r.stderr).toContain('KeyboardInterrupt');
  });

  test('a running program can ask the IDE a question and read the answer from its input (RUN 06)', async () => {
    const board = new FakeBoard(() => ({ stdout: 'start\r\n\x1e?tm 1\r\n', hang: true }));
    const repl = new RawRepl(board);
    await repl.enterRawRepl();
    let shown = '';
    const router = requestRouter(
      (r) => (r === 'tm 1' ? '1 87 thumbs up' : null),
      (text) => (shown += text),
      (line) => void repl.sendInput(line),
    );
    board.onStdin = (text) => {
      if (text.endsWith('\n')) board.endRun(`got ${text.trim()}\r\n`);
    };
    const r = await repl.run('program', { onStdout: router.push });
    router.end();
    expect(board.stdin).toBe('1 87 thumbs up\n');
    // The question and the answer stay out of the console; the program's own output does not.
    expect(shown).toBe('start\r\ngot 1 87 thumbs up\r\n');
    expect(r.stderr).toBe('');
  });

  test('losing the board rejects pending reads with device-lost', async () => {
    const board = new FakeBoard(() => ({ stdout: '', hang: true }));
    const repl = new RawRepl(board);
    await repl.enterRawRepl();
    const running = repl.run('while True: pass');
    await new Promise((r) => setTimeout(r, 10));
    board.unplug();
    const err = await running.catch((e) => e);
    expect(err).toBeInstanceOf(TransportError);
    expect((err as TransportError).code).toBe('device-lost');
  });

  test('a board that never answers is reported as not MicroPython', async () => {
    const silent: ByteChannel = { onData: null, onClose: null, isOpen: true, write: async () => undefined, close: async () => undefined };
    const repl = new RawRepl(silent);
    const err = await repl.enterRawRepl(300).catch((e) => e);
    expect((err as TransportError).code).toBe('not-micropython');
  }, 10_000);

  test('stray output is separated from protocol replies', () => {
    expect(splitReply('tick\r\n\x1e{"a":1}\r\ntock\r\n')).toEqual({ reply: '{"a":1}', other: 'tick\r\ntock\r\n' });
  });
});
