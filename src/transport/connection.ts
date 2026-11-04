/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// The connection manager is the single owner of the serial connection.
// Every board operation runs through `exclusive`, so REPL commands, file
// transfers and library installs can never interleave (CON 04).

import { signal, computed } from '@preact/signals';
import type { ByteChannel } from './channel';
import { RawRepl, delay } from './repl';
import { TransportError } from './errors';
import { BoardFS, type ProgressInfo } from '../board/fs';
import { identifyBoard, type BoardInfo } from '../board/identify';
import { setStrayOutputSink, execQuiet } from '../board/protocol';
import { pyStr } from './bytes';
import { requestRouter, type RequestHandler } from './requests';

export type ConnectionState = 'disconnected' | 'connecting' | 'ready' | 'busy' | 'running' | 'error';

export type ConsoleKind = 'output' | 'error' | 'info' | 'input' | 'success' | 'warning';

export interface ConsoleSink {
  write(text: string, kind: ConsoleKind): void;
}

export interface OperationInfo {
  /** Translation key describing the operation, for example 'op.run.copying'. */
  labelKey: string;
  params?: Record<string, string | number>;
  progress?: ProgressInfo;
}

export interface RunOutcome {
  /** How the program ended. */
  ending: 'finished' | 'error' | 'stopped';
  /** Traceback text if the program raised an exception. */
  traceback: string;
}

export interface StopOutcome {
  acknowledged: boolean;
}

export interface Context {
  repl: RawRepl;
  fs: BoardFS;
  board: BoardInfo;
  progress(p: ProgressInfo | undefined, labelKey?: string, params?: Record<string, string | number>): void;
}

/** Folder that holds project files while a program runs from the IDE. */
export const RUN_DIR = '/.pico-ide/run';

export class ConnectionManager {
  readonly state = signal<ConnectionState>('disconnected');
  readonly board = signal<BoardInfo | null>(null);
  readonly operation = signal<OperationInfo | null>(null);
  /** The most recent connection-level error, for the status area. */
  readonly error = signal<TransportError | null>(null);
  readonly isConnected = computed(() => ['ready', 'busy', 'running'].includes(this.state.value));

  private channel: ByteChannel | null = null;
  private repl: RawRepl | null = null;
  private fs: BoardFS | null = null;
  private lock: Promise<void> = Promise.resolve();
  private running: Promise<RunOutcome> | null = null;
  private runAbort: AbortController | null = null;
  private stopRequested = false;
  /** Answers requests from programs started with Run, such as a Teachable Machine prediction. */
  requestHandler: RequestHandler | null = null;

  constructor(private readonly console: ConsoleSink) {}

  // ------------------------------------------------------------ connect

  /**
   * Open the channel, reach the raw REPL and identify the board. On any
   * failure the channel is closed and the error is rethrown; the project is
   * never touched (CON 03).
   */
  async connect(open: () => Promise<ByteChannel>): Promise<BoardInfo> {
    if (this.channel) await this.disconnect();
    this.state.value = 'connecting';
    this.error.value = null;
    try {
      const channel = await open();
      this.channel = channel;
      const repl = new RawRepl(channel);
      this.repl = repl;
      repl.onUnsolicited = (chunk) => this.console.write(new TextDecoder().decode(chunk), 'output');
      repl.onLost = (err) => this.lost(err);
      setStrayOutputSink((text) => this.console.write(text, 'output'));
      await repl.enterRawRepl();
      const board = await identifyBoard(repl);
      this.fs = new BoardFS(repl, board.hasSha256);
      this.board.value = board;
      // Return the working folder to the root in case an earlier session
      // was interrupted while a program ran from the IDE folder.
      await execQuiet(repl, `import os\ntry:\n    os.chdir('/')\nexcept OSError:\n    pass`);
      this.state.value = 'ready';
      return board;
    } catch (err) {
      const e = toTransportError(err);
      await this.closeChannel();
      this.state.value = 'error';
      this.error.value = e;
      throw e;
    }
  }

  async disconnect(): Promise<void> {
    if (this.state.value === 'running') {
      // Leave the program running on the board; the UI warns about this.
      this.runAbort?.abort();
    }
    try {
      if (this.repl && !this.repl.isLost && this.state.value === 'ready') {
        // The normal REPL prints a banner; it is not useful in the console.
        this.repl.onUnsolicited = null;
        // Return the board to its normal REPL so other tools find it as usual.
        await this.repl.exitRawRepl();
        await delay(50);
      }
    } catch {
      // The board may already be gone.
    }
    await this.closeChannel();
    this.state.value = 'disconnected';
    this.operation.value = null;
  }

  private async closeChannel(): Promise<void> {
    const ch = this.channel;
    this.channel = null;
    this.repl = null;
    this.fs = null;
    this.board.value = null;
    setStrayOutputSink(null);
    if (ch) await ch.close().catch(() => undefined);
  }

  private lost(err: Error): void {
    const wasConnected = this.channel !== null;
    this.channel = null;
    this.repl = null;
    this.fs = null;
    this.board.value = null;
    this.operation.value = null;
    if (wasConnected) {
      this.error.value = toTransportError(err);
      this.state.value = 'disconnected';
    }
  }

  // ------------------------------------------------------------ exclusivity

  /** Wait for earlier operations, then hold the connection until `release`. */
  private async acquire(): Promise<() => void> {
    const previous = this.lock;
    let release!: () => void;
    this.lock = new Promise<void>((r) => (release = r));
    await previous;
    return release;
  }

  private context(repl: RawRepl, fs: BoardFS, board: BoardInfo, labelKey: string, params?: Record<string, string | number>): Context {
    this.state.value = 'busy';
    this.operation.value = { labelKey, params };
    return {
      repl,
      fs,
      board,
      progress: (progress, key, p) => {
        this.operation.value = { labelKey: key ?? labelKey, params: p ?? params, progress };
      },
    };
  }

  /**
   * Run `fn` with sole use of the connection. Operations queue behind each
   * other. Rejects with 'busy' while a user program is running.
   */
  async exclusive<T>(labelKey: string, fn: (ctx: Context) => Promise<T>, params?: Record<string, string | number>): Promise<T> {
    if (this.state.value === 'running') {
      throw new TransportError('busy', 'A program is running. Stop it first.');
    }
    const release = await this.acquire();
    try {
      const { repl, fs, board } = this.requireConnection();
      const ctx = this.context(repl, fs, board, labelKey, params);
      if (!repl.inRawRepl) await repl.enterRawRepl();
      return await fn(ctx);
    } catch (err) {
      throw toTransportError(err);
    } finally {
      this.operation.value = null;
      if (this.state.value === 'busy') this.state.value = this.repl ? 'ready' : 'disconnected';
      release();
    }
  }

  private requireConnection(): { repl: RawRepl; fs: BoardFS; board: BoardInfo } {
    if (!this.repl || !this.fs || !this.board.value || this.repl.isLost) {
      throw new TransportError('not-connected', 'Connect a Pico first');
    }
    return { repl: this.repl, fs: this.fs, board: this.board.value };
  }

  get isRunning(): boolean {
    return this.state.value === 'running';
  }

  // ------------------------------------------------------------ programs

  /**
   * Run a program from the IDE. `prepare` runs first (to copy project
   * files); the entry code is then sent through the raw REPL so the board's
   * own main.py is never replaced (RUN 01). The connection is held from
   * preparation to the end of the program, so nothing can run in between.
   */
  async runProgram(
    entrySource: string,
    prepare: (ctx: Context) => Promise<void>,
    opts: { softReset?: boolean; workingDir?: string } = {},
  ): Promise<RunOutcome> {
    if (this.state.value === 'running') throw new TransportError('busy', 'A program is running');
    const release = await this.acquire();
    try {
      const { repl, fs, board } = this.requireConnection();
      const ctx = this.context(repl, fs, board, 'op.run.preparing');
      if (!repl.inRawRepl) await repl.enterRawRepl();
      if (opts.softReset !== false) {
        await repl.softReset((text) => this.console.write(text, 'output'));
      }
      await prepare(ctx);
      if (opts.workingDir) {
        await execQuiet(repl, `__import__('os').chdir(${pyStr(opts.workingDir)})`);
      }
      this.operation.value = null;
      return await this.runHeld(repl, entrySource, opts.workingDir ? '/' : undefined, this.requestHandler);
    } catch (err) {
      throw toTransportError(err);
    } finally {
      this.operation.value = null;
      if (this.now() === 'busy' || this.now() === 'running') this.state.value = this.repl ? 'ready' : 'disconnected';
      release();
    }
  }

  /** The current state, read afresh (TypeScript would otherwise narrow it). */
  private now(): ConnectionState {
    return this.state.value;
  }

  /**
   * Run one console command in the current Python session, printing the
   * value of expressions like the normal REPL does.
   */
  async runReplCommand(source: string): Promise<RunOutcome> {
    if (this.state.value === 'running') throw new TransportError('busy', 'A program is running');
    const release = await this.acquire();
    try {
      const { repl } = this.requireConnection();
      if (!repl.inRawRepl) await repl.enterRawRepl();
      const single = !source.includes('\n');
      const code = `exec(compile(${pyStr(source + '\n')}, '<stdin>', '${single ? 'single' : 'exec'}'))`;
      return await this.runHeld(repl, code);
    } catch (err) {
      throw toTransportError(err);
    } finally {
      if (this.now() === 'running') this.state.value = this.repl ? 'ready' : 'disconnected';
      release();
    }
  }

  /**
   * Run code while already holding the connection; Stop can interrupt it.
   * With a request handler, request lines the program prints are answered
   * and kept out of the console (RUN 06).
   */
  private async runHeld(repl: RawRepl, code: string, restoreDir?: string, handler: RequestHandler | null = null): Promise<RunOutcome> {
    this.state.value = 'running';
    this.stopRequested = false;
    this.runAbort = new AbortController();
    const output = (text: string) => this.console.write(text, 'output');
    // Answers are written while the program waits in sys.stdin.readline(); a lost board ends the run anyway.
    const router = handler ? requestRouter(handler, output, (line) => void repl.sendInput(line).catch(() => undefined)) : null;
    const run = (async (): Promise<RunOutcome> => {
      try {
        const result = await repl.run(code, {
          onStdout: router ? router.push : output,
          signal: this.runAbort!.signal,
        });
        router?.end();
        const interrupted = /KeyboardInterrupt/.test(result.stderr);
        const ending: RunOutcome['ending'] = !result.stderr
          ? 'finished'
          : interrupted && this.stopRequested
            ? 'stopped'
            : 'error';
        return { ending, traceback: result.stderr };
      } finally {
        if (restoreDir && !repl.isLost) {
          await execQuiet(repl, `__import__('os').chdir(${pyStr(restoreDir)})`).catch(() => undefined);
        }
      }
    })();
    this.running = run;
    try {
      return await run;
    } finally {
      this.running = null;
      this.runAbort = null;
    }
  }

  /** Send text typed in the console to a program waiting in input(). */
  async sendInput(text: string): Promise<void> {
    if (!this.repl || this.state.value !== 'running') return;
    await this.repl.sendInput(text);
  }

  /**
   * Ask the running program to stop with Ctrl-C (KeyboardInterrupt) and
   * report whether the board acknowledged it (RUN 02). User code can catch
   * KeyboardInterrupt, so this can fail; the caller offers recovery steps.
   */
  async stop(attempts = 3, waitMs = 1500): Promise<StopOutcome> {
    const run = this.running;
    if (!run || !this.repl) return { acknowledged: true };
    this.stopRequested = true;
    for (let i = 0; i < attempts; i++) {
      try {
        await this.repl.sendInterrupt();
      } catch {
        return { acknowledged: false };
      }
      const ended = await Promise.race([
        run.then(
          () => true,
          () => true,
        ),
        delay(waitMs).then(() => false),
      ]);
      if (ended) return { acknowledged: true };
    }
    return { acknowledged: false };
  }

  /**
   * Restart the MicroPython runtime with a soft reset. Clears variables,
   * imported modules and timers. Does not run main.py.
   */
  async restartRuntime(): Promise<StopOutcome> {
    if (this.state.value === 'running') {
      const stopped = await this.stop();
      if (!stopped.acknowledged) return stopped;
    }
    await this.exclusive('op.restart', async (ctx) => {
      await ctx.repl.softReset((text) => this.console.write(text, 'output'));
    });
    return { acknowledged: true };
  }

  /**
   * Restart the board in its USB boot ROM (as if BOOTSEL were held) so new
   * firmware can be installed, and close the connection. The restart is
   * delayed slightly so the command finishes and the port closes cleanly.
   */
  async enterBootloader(): Promise<void> {
    if (this.state.value === 'running') {
      const stopped = await this.stop();
      if (!stopped.acknowledged) throw new TransportError('program-wont-stop', 'The program did not stop');
    }
    await this.exclusive('op.bootloader', (ctx) =>
      execQuiet(ctx.repl, 'import machine\nmachine.Timer(period=300, mode=machine.Timer.ONE_SHOT, callback=lambda t: machine.bootloader())'),
    );
    await this.disconnect();
  }
}

export function toTransportError(err: unknown): TransportError {
  if (err instanceof TransportError) return err;
  const e = err as { name?: string; message?: string };
  const message = e?.message ?? String(err);
  if (e?.name === 'NetworkError' && /lost|disconnect/i.test(message)) {
    return new TransportError('device-lost', message);
  }
  return new TransportError('protocol', message);
}

