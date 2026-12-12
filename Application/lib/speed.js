// Written by Irmak Hakman — 2026-12-12 17:35
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * A speed in feet from what a sheet or a request holds: "30 ft", "25", "0",
 * "-10". Only a value with no number in it falls back to `dflt`; 0 stays 0, and
 * a total below 0 counts as 0 (v417: "0" became 30, and "-10 ft" lost its sign
 * and became 10 on the token).
 */
export function speedFt(v, dflt = 30) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : dflt;
  const m = /-?\d+/.exec(String(v ?? ''));
  return m ? Math.max(0, parseInt(m[0], 10)) : dflt;
}
