/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Check that a compiled .mpy module can load on the connected firmware
// (PKG 08). The header holds the .mpy version and, for native code, the
// processor architecture and ABI sub-version. sys.implementation._mpy on
// the board encodes the same fields:
//   _mpy = version | (sub_version | arch << 2) << 8

export type MpyVerdict = { ok: true } | { ok: false; reason: 'not-mpy' | 'version' | 'arch' };

export function checkMpy(data: Uint8Array, boardMpy: number): MpyVerdict {
  if (data.length < 4 || data[0] !== 0x4d) return { ok: false, reason: 'not-mpy' };
  if (!boardMpy) return { ok: true }; // Older firmware does not report it; let the board decide.
  const boardVersion = boardMpy & 0xff;
  const boardFeatures = (boardMpy >> 8) & 0xff;
  if (data[1] !== boardVersion) return { ok: false, reason: 'version' };
  const arch = data[2] >> 2;
  if (arch !== 0) {
    // Native code must match the processor and the native ABI.
    if (arch !== boardFeatures >> 2 || (data[2] & 3) !== (boardFeatures & 3)) return { ok: false, reason: 'arch' };
  }
  return { ok: true };
}
