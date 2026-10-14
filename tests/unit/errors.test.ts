/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, test } from 'vitest';
import { explain, parseTraceback, projectFrame } from '../../src/app/errors';

const lookup = (m: string) => (m === 'picozero' ? 'picozero' : null);

describe('tracebacks and explanations (PY 02)', () => {
  test('frames map to project files, the entry file and libraries', () => {
    const tb = parseTraceback(
      'Traceback (most recent call last):\r\n  File "<stdin>", line 2, in <module>\r\n  File "helper.py", line 6, in boom\r\n  File "/lib/picozero/picozero.py", line 10, in on\r\nZeroDivisionError: divide by zero\r\n',
      'main.py',
    );
    expect(tb.frames.map((f) => [f.file, f.line, f.library])).toEqual([
      ['main.py', 2, false],
      ['helper.py', 6, false],
      [null, 10, true],
    ]);
    expect(projectFrame(tb)?.file).toBe('helper.py');
    expect(tb.type).toBe('ZeroDivisionError');
    expect(explain(tb, lookup, [])?.key).toBe('explain.zeroDivision');
  });
  test('missing libraries offer an install action', () => {
    const tb = parseTraceback("Traceback (most recent call last):\n  File \"<stdin>\", line 1, in <module>\nImportError: no module named 'picozero'\n", 'main.py');
    expect(explain(tb, lookup, [])).toEqual({ key: 'explain.missingLibrary', params: { module: 'picozero' }, action: { kind: 'install-library', id: 'picozero' } });
    const other = parseTraceback("ImportError: no module named 'numpy'", 'main.py');
    expect(explain(other, lookup, [])?.key).toBe('explain.missingModule');
  });
  test('memory, None values and OS errors are explained', () => {
    expect(explain(parseTraceback('MemoryError: memory allocation failed, allocating 1024 bytes', 'm.py'), lookup, [])?.key).toBe('explain.memory');
    expect(explain(parseTraceback("TypeError: unsupported types for __lt__: 'NoneType', 'int'", 'm.py'), lookup, [])?.key).toBe('explain.noneValue');
    expect(explain(parseTraceback('OSError: [Errno 19] ENODEV', 'm.py'), lookup, [])?.key).toBe('explain.noDevice');
    expect(explain(parseTraceback('OSError: [Errno 28] ENOSPC', 'm.py'), lookup, [])?.key).toBe('explain.noSpace');
  });
  test('an I2C error inside the display library means checking the display wiring', () => {
    // What MicroPython prints when SSD1306_I2C() gets no answer from the display.
    const missing = parseTraceback(
      'Traceback (most recent call last):\r\n  File "<stdin>", line 7, in <module>\r\n  File "/lib/ssd1306.py", line 119, in __init__\r\n  File "/lib/ssd1306.py", line 37, in __init__\r\n  File "/lib/ssd1306.py", line 75, in init_display\r\n  File "/lib/ssd1306.py", line 124, in write_cmd\r\nOSError: [Errno 5] EIO\r\n',
      'main.py',
    );
    expect(explain(missing, lookup, [])?.key).toBe('explain.displayWiring');
    // The original error stays available to show alongside, and the block line is the program's.
    expect(missing.message).toBe('OSError: [Errno 5] EIO');
    expect(projectFrame(missing)).toMatchObject({ file: 'main.py', line: 7 });
    const stuck = parseTraceback('Traceback (most recent call last):\n  File "<stdin>", line 12, in <module>\n  File "/lib/ssd1306.py", line 102, in show\nOSError: [Errno 110] ETIMEDOUT\n', 'main.py');
    expect(explain(stuck, lookup, [])?.key).toBe('explain.displayWiring');
    // I2C errors from other code keep the general explanations.
    expect(explain(parseTraceback('Traceback (most recent call last):\n  File "<stdin>", line 3, in <module>\nOSError: [Errno 5] EIO\n', 'main.py'), lookup, [])?.key).toBe('explain.io');
  });
});
