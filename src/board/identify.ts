/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Identify the connected board from what MicroPython reports about itself.
// USB identifiers are not used: a board is only trusted once it answers.

import type { RawRepl } from '../transport/repl';
import { execJson, wrap } from './protocol';
import type { BoardProfileId } from './profiles';

export interface BoardInfo {
  implementation: string;
  /** Firmware version, for example "1.29.0". */
  version: string;
  versionTuple: number[];
  /** sys.implementation._machine, for example "Raspberry Pi Pico with RP2040". */
  machine: string;
  /** Firmware build name, for example "RPI_PICO". Empty on old firmware. */
  build: string;
  /** Full firmware banner (os.uname().version). */
  firmware: string;
  platform: string;
  /** sys.implementation._mpy, used to check .mpy compatibility. */
  mpy: number;
  uniqueId: string;
  fsTotal: number;
  fsFree: number;
  memFree: number;
  hasSha256: boolean;
}

export interface ProfileGuess {
  profile: BoardProfileId | null;
  /** 'certain' when the firmware build names the board exactly. */
  certainty: 'certain' | 'likely' | 'unknown';
}

const IDENTIFY = `
import sys, os, gc, json
r = {}
i = sys.implementation
r['impl'] = i.name
r['ver'] = list(i.version[:3])
u = os.uname()
r['machine'] = getattr(i, '_machine', u.machine)
r['build'] = getattr(i, '_build', '')
r['fw'] = u.version
r['platform'] = sys.platform
r['mpy'] = getattr(i, '_mpy', 0)
try:
    import machine, binascii
    r['uid'] = binascii.hexlify(machine.unique_id()).decode()
except Exception:
    r['uid'] = ''
try:
    s = os.statvfs('/')
    r['fs'] = [s[0] * s[2], s[0] * s[3]]
except Exception:
    r['fs'] = [0, 0]
gc.collect()
r['mem'] = gc.mem_free()
try:
    import hashlib
    hashlib.sha256(b'')
    r['sha'] = True
except Exception:
    r['sha'] = False
print('\\x1e' + json.dumps(r))
`;

export async function identifyBoard(repl: RawRepl): Promise<BoardInfo> {
  const r = await execJson<{
    impl: string;
    ver: number[];
    machine: string;
    build: string;
    fw: string;
    platform: string;
    mpy: number;
    uid: string;
    fs: [number, number];
    mem: number;
    sha: boolean;
  }>(repl, wrap(IDENTIFY));
  return {
    implementation: r.impl,
    version: r.ver.join('.'),
    versionTuple: r.ver,
    machine: r.machine,
    build: r.build,
    firmware: r.fw,
    platform: r.platform,
    mpy: r.mpy,
    uniqueId: r.uid,
    fsTotal: r.fs[0],
    fsFree: r.fs[1],
    memFree: r.mem,
    hasSha256: r.sha,
  };
}

const BUILDS: Record<string, BoardProfileId> = {
  RPI_PICO: 'pico',
  RPI_PICO_W: 'pico_w',
  RPI_PICO2: 'pico2',
  RPI_PICO2_W: 'pico2_w',
};

export function guessProfile(info: BoardInfo): ProfileGuess {
  if (info.implementation !== 'micropython' || info.platform !== 'rp2') {
    return { profile: null, certainty: 'unknown' };
  }
  const fromBuild = BUILDS[info.build];
  if (fromBuild) return { profile: fromBuild, certainty: 'certain' };
  const m = info.machine;
  if (/Pico 2 W/i.test(m)) return { profile: 'pico2_w', certainty: 'likely' };
  if (/Pico 2\b/i.test(m)) return { profile: 'pico2', certainty: 'likely' };
  if (/Pico W/i.test(m)) return { profile: 'pico_w', certainty: 'likely' };
  if (/Raspberry Pi Pico/i.test(m)) return { profile: 'pico', certainty: 'likely' };
  // Another RP2040/RP2350 board: pins may differ from the Pico header.
  if (/RP2350/.test(m)) return { profile: 'pico2', certainty: 'unknown' };
  return { profile: 'pico', certainty: 'unknown' };
}

/** Compare dotted versions: negative if a < b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
