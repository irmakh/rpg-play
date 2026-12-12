// Written by Irmak Hakman — 2026-12-12 14:20
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── A monster token's name (v415) ─────────────────────────────────────────────
// A monster token is named "<monster> <identifier>" ("Goblin A3"). When the
// identifier is already the end of the monster's name ("Captain Rhessa Vorn" +
// "Vorn") it is not added again, so the name never reads "... Vorn Vorn".
// Shared by the table, Map Prep and the server (lib/monster-name-node.js).

function _mnWords(s) { return String(s || '').trim().split(/\s+/).filter(Boolean); }

/** "<base> <identifier>", leaving the identifier off when base already ends with it. */
function monsterTokenName(base, identifier) {
  const b = String(base || '').trim();
  const id = String(identifier || '').trim();
  if (!id) return b;
  if (!b) return id;
  const bw = _mnWords(b), iw = _mnWords(id);
  if (iw.length <= bw.length &&
      bw.slice(bw.length - iw.length).join(' ').toLowerCase() === iw.join(' ').toLowerCase()) return b;
  return `${b} ${id}`;
}

/**
 * A name stored before v415 with its identifier doubled ("Captain Rhessa Vorn Vorn",
 * label "Vorn") put right; any other name comes back unchanged.
 */
function undoubleMonsterName(name, label) {
  const n = String(name || ''), id = String(label || '').trim();
  if (!id) return n;
  const iw = _mnWords(id), nw = _mnWords(n);
  if (nw.length < iw.length * 2) return n;
  const tail = (k) => nw.slice(nw.length - iw.length * k, nw.length - iw.length * (k - 1)).join(' ').toLowerCase();
  const want = iw.join(' ').toLowerCase();
  if (tail(1) === want && tail(2) === want) return nw.slice(0, nw.length - iw.length).join(' ');
  return n;
}
