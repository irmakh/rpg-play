// Written by Irmak Hakman — 2026-12-12 05:32
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The numbers to roll for one action of a monster, read from its text (v412).
 * Stat blocks come in two spellings and a campaign usually has both:
 *   marked:  "{@atk mw} {@hit 4} to hit. {@h}7 ({@damage 1d10 + 2}) piercing damage."
 *   plain:   "Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Bludgeoning damage."
 * Pure functions with no DOM; used by the table's Details panel and the console.
 */

const MON_DMG_TYPES = 'acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder';

// Tags as the words they stand for, so both spellings read the same below.
function _monPlainAction(text) {
  return String(text || '')
    .replace(/\{@h\}/gi, 'Hit: ')
    .replace(/\{@actSaveFail[^}]*\}/gi, 'Failure: ')
    .replace(/\{@actSaveSuccess[^}]*\}/gi, 'Success: ')
    .replace(/\{@(?:damage|dice) ([^}|]+)[^}]*\}/gi, '$1')
    .replace(/\{@\w+ ([^}|]+)[^}]*\}/g, '$1')
    .replace(/\{@\w+\}/g, '')
    .replace(/[−–](?=\s*\d)/g, '-');
}

/** The to-hit bonus of an attack as a number, or null when it is not an attack. */
function monsterHitBonus(text) {
  const raw = String(text || '').replace(/−/g, '-');
  const m = /\{@hit\s*([+-]?\d+)/i.exec(raw)
    || /\battack roll:\s*([+-]?\d+)/i.exec(raw)
    || /\battack:\s*([+-]\d+)/i.exec(raw)
    || /([+-]\d+)\s+to hit\b/i.exec(raw);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * The damage an action deals, as "2d6+3 slashing, 1d8 radiant"; '' when there is
 * nothing to roll. Only the sentence that first deals damage counts, so "If the
 * target … takes an extra 5 (2d4) damage" is not added to every roll, and the
 * second number of "…, or 8 (1d10 + 3) … with two hands" is skipped. An action
 * with several separate effects to fail against has no single damage: ''.
 */
function monsterDamageText(text) {
  const plain = _monPlainAction(text);
  if ((plain.match(/(?<!\bor )\bFailure:/gi) || []).length > 1) return '';
  const marker = /\b(?:Hit|Failure):/i.exec(plain);
  const from = marker ? plain.slice(marker.index + marker[0].length) : plain;
  const re = new RegExp(
    `(\\d*d\\d+(?:\\s*[+-]\\s*\\d+)?)\\s*\\)?\\s*((?:(?:${MON_DMG_TYPES}|or|extra|additional),?\\s+){0,6})([a-z]+\\s+)?damage\\b`
    + `|(?:^\\s*|\\bplus\\s+)(\\d+)\\s+(${MON_DMG_TYPES})\\s+damage\\b`, 'gi');
  const parts = [];
  const add = (dice, words) => parts.push((dice.replace(/\s+/g, '') + (words.length === 1 ? ' ' + words[0] : '')));
  const types = new RegExp(MON_DMG_TYPES, 'g');
  let m, end = -1;
  const endAfter = i => {                       // where the sentence holding position i stops
    const stop = /[.!](?=\s(?!\s*plus\b)|$)|\n/i.exec(from.slice(i));
    return stop ? i + stop.index : from.length;
  };
  if (marker && /hit/i.test(marker[0])) {
    // The first dice after "Hit:" always count, also without the word "damage".
    const first = /(\d*d\d+(?:\s*[+-]\s*\d+)?)\s*\)?\s*([a-z]+)?/i.exec(from);
    const next = re.exec(from);
    if (first && (!next || first.index < next.index)) {
      add(first[1], (first[2] || '').toLowerCase().match(types) || []);
      end = endAfter(first.index);
    }
    re.lastIndex = 0;
  }
  while ((m = re.exec(from)) !== null) {
    if (end < 0) end = endAfter(m.index);
    if (m.index >= end) break;
    if (parts.length && /\bor\b[^.]*$/i.test(from.slice(Math.max(0, m.index - 10), m.index))) continue;
    const words = (m[2] || m[5] || '').toLowerCase().match(types) || [];
    // "acid or cold": the DM says which. A misspelled type is kept as written.
    add(m[1] || m[4], words.length ? words : (m[3] || '').toLowerCase().trim().split(' ').filter(Boolean));
  }
  return parts.join(', ');
}
