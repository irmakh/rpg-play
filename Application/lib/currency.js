// Written by Irmak Hakman — 2026-12-12 14:33
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Paying for things with the coins a character actually holds.
 *
 * The buyer hands over their smallest coins first, so their gold and platinum
 * stay as they were. When the small coins cannot cover the price exactly, one
 * larger coin is broken and the change comes back as the fewest gold, silver
 * and copper coins that make it up. Electrum is never given as change.
 */

const VALUES = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };
const ORDER  = ['cp', 'sp', 'ep', 'gp', 'pp'];

export function walletTotal(w) {
  return ORDER.reduce((sum, k) => sum + (w[k] || 0) * VALUES[k], 0);
}

/**
 * Takes amountCp out of the wallet { cp, sp, ep, gp, pp } and returns the new
 * wallet. The caller checks there is enough first; a short wallet is returned
 * unchanged.
 */
export function payFromWallet(wallet, amountCp) {
  const out = {};
  for (const k of ORDER) out[k] = Math.max(0, Math.trunc(wallet[k] || 0));
  let remaining = Math.max(0, Math.trunc(amountCp || 0));
  if (remaining === 0) return out;
  if (walletTotal(out) < remaining) return out;

  // Smallest coins first. A coin type left over afterwards is always worth
  // more than what is still owed, so one coin of it settles the rest.
  for (const k of ORDER) {
    const n = Math.min(out[k], Math.floor(remaining / VALUES[k]));
    out[k] -= n;
    remaining -= n * VALUES[k];
  }
  if (remaining > 0) {
    const k = ORDER.find(c => out[c] > 0 && VALUES[c] > remaining);
    out[k] -= 1;
    let change = VALUES[k] - remaining;
    for (const c of ['gp', 'sp', 'cp']) {
      const n = Math.floor(change / VALUES[c]);
      out[c] += n;
      change -= n * VALUES[c];
    }
  }
  return out;
}
