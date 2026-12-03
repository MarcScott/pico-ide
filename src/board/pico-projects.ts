/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Read what is in /projects and /main.py in one exchange with the board
// (FILE 03, RUN 03). Only project.json files and a small main.py are read.

import type { RawRepl } from '../transport/repl';
import { execJson, wrap } from './protocol';
import { pyStr } from '../transport/bytes';
import { PICO_PROJECTS_DIR, STARTUP_PATH, parsePicoMeta, startupState, type PicoProjectsScan, type StartupState } from '../project/pico';

export type { PicoProjectsScan };

/** A launcher is a few hundred bytes; a larger main.py is someone's own program and is not read. */
const STARTUP_READ_LIMIT = 4096;
const META_READ_LIMIT = 32 * 1024;

export async function scanPicoProjects(repl: RawRepl): Promise<PicoProjectsScan> {
  const r = await execJson<{ entries: [string, boolean, string | null][]; main: string | null; mainSize: number }>(
    repl,
    wrap(`import os, json
d = ${pyStr(PICO_PROJECTS_DIR)}
r = {'entries': [], 'main': None, 'mainSize': -1}
try:
    names = [(e[0], (e[1] & 0x4000) != 0) for e in os.ilistdir(d)]
except OSError:
    names = []
for n, isdir in names:
    m = None
    if isdir:
        try:
            with open(d + '/' + n + '/project.json') as f:
                m = f.read(${META_READ_LIMIT})
        except OSError:
            pass
    r['entries'].append((n, isdir, m))
try:
    r['mainSize'] = os.stat(${pyStr(STARTUP_PATH)})[6]
    if r['mainSize'] <= ${STARTUP_READ_LIMIT}:
        with open(${pyStr(STARTUP_PATH)}) as f:
            r['main'] = f.read()
except OSError:
    pass
print('\\x1e' + json.dumps(r))`),
    20000,
  );
  const entries = r.entries
    .map(([name, isDir, meta]) => ({ name, path: `${PICO_PROJECTS_DIR}/${name}`, isDir, meta: isDir ? parsePicoMeta(meta) : null }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const startup: StartupState =
    r.mainSize < 0 ? { kind: 'none' } : r.main === null ? { kind: 'other', size: r.mainSize } : startupState(r.main, r.mainSize);
  return { entries, startup };
}
