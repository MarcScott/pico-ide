/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Requests from a running program to the IDE (RUN 06).
//
// A program asks the IDE for something by printing one line that starts
// with the record separator \x1e and a question mark, then a name:
//
//   \x1e?tm
//
// The IDE keeps that line out of the console and writes its answer to the
// program's standard input as one line ending in \n. The program reads it
// with sys.stdin.readline(), which does not echo, so the answer does not
// appear in the console either. A request the IDE does not know is shown
// in the console as ordinary output.
//
// Only programs started with Run are listened to, not console commands.

export const REQUEST_START = '\x1e?';
/** Longest request line kept back from the console, so a stray \x1e cannot hide output. */
const MAX_REQUEST = 120;

/**
 * Splits a running program's output into console text and request lines.
 * Output arrives in chunks, so a request can be split between two chunks.
 */
export class RequestFilter {
  private pending = '';

  /** Text for the console and the requests found, without \x1e?, line ending or spaces round them. */
  push(text: string): { output: string; requests: string[] } {
    let rest = this.pending + text;
    this.pending = '';
    let output = '';
    const requests: string[] = [];
    for (;;) {
      const at = rest.indexOf('\x1e');
      if (at < 0) {
        output += rest;
        break;
      }
      output += rest.slice(0, at);
      rest = rest.slice(at);
      // Not enough yet to tell whether this is a request.
      if (rest.length < REQUEST_START.length) {
        this.pending = rest;
        break;
      }
      if (!rest.startsWith(REQUEST_START)) {
        output += rest[0];
        rest = rest.slice(1);
        continue;
      }
      const end = rest.indexOf('\n');
      if (end < 0) {
        if (rest.length > MAX_REQUEST) {
          output += rest;
        } else {
          this.pending = rest;
        }
        break;
      }
      requests.push(rest.slice(REQUEST_START.length, end).trim());
      rest = rest.slice(end + 1);
    }
    return { output, requests };
  }

  /** Text held back when the program ends: it was not a whole request, so it is output. */
  flush(): string {
    const rest = this.pending;
    this.pending = '';
    return rest;
  }
}

/**
 * Answers a request: the line to write to the program's input, without the
 * line ending, or null for a request the IDE does not know.
 */
export type RequestHandler = (request: string) => string | null;

/**
 * Route a running program's output: console text to `output`, and each
 * request's answer to `send`, as one line ending in \n. `end` passes on any
 * text held back when the program finishes.
 */
export function requestRouter(
  handler: RequestHandler,
  output: (text: string) => void,
  send: (line: string) => void,
): { push(text: string): void; end(): void } {
  const filter = new RequestFilter();
  return {
    push(text) {
      const found = filter.push(text);
      if (found.output) output(found.output);
      for (const request of found.requests) {
        const answer = handler(request);
        if (answer === null) output(`?${request}\n`);
        else send(answer.replace(/[\r\n]/g, ' ') + '\n');
      }
    },
    end() {
      const rest = filter.flush();
      if (rest) output(rest);
    },
  };
}
