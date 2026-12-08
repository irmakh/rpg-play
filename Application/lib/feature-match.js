// Written by Irmak Hakman — 2026-12-08 16:25
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Which imported class feature, feat or species trait a line on a character
 * sheet means (server/routes/class-features.js). Pure: the route looks the
 * candidate names up in the campaign's class_features table and hands the
 * rows in.
 *
 * A sheet's lines come from the Character Creator or from typing, so they
 * carry notes the books do not: "Scholar (Investigation) ✔",
 * "Memorize Spell (one level 1+ spell/Short Rest)", "Fighting Style: Defense".
 * featureKeys() gives the names worth trying, most exact first; the first
 * that the library knows is used.
 *
 * When a name exists more than once (every class has "Spellcasting", feats
 * are in both Player's Handbooks), the row that fits the character wins: the
 * kind the card lists, then the character's class, subclass and species, then
 * the 2024 rules, then a feature the character's level has reached.
 */

const MAX_KEY = 120;

/** One spelling for comparing: lower case, straight quotes, single spaces. */
export function normKey(s) {
  return String(s ?? '')
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** The names worth looking up for one line, most exact first. */
export function featureKeys(line) {
  const s = String(line ?? '')
    .replace(/[✔✓☑✅✗✘•·†‡*]/g, ' ')
    .replace(/^\s*[-–—]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return [];
  const bare = s.replace(/\s*[([][^)\]]*[)\]]/g, ' ').replace(/\s+/g, ' ').trim();
  const out = [s, bare];
  for (const t of [s, bare]) {
    const colon = t.indexOf(':');
    if (colon > 0) { out.push(t.slice(colon + 1), t.slice(0, colon)); }
    const dash = t.search(/\s[-–—]\s/);
    if (dash > 0) out.push(t.slice(0, dash));
  }
  // "Fighting Style (Defense)" is the Defense style; try what is inside too.
  const inner = s.match(/\(([^)]+)\)\s*$/);
  if (inner && bare) out.push(inner[1]);
  const seen = new Set();
  return out.map(normKey).map(k => k.replace(/[.:;,]+$/, '').trim())
    .filter(k => k && k.length <= MAX_KEY && !seen.has(k) && seen.add(k));
}

/** "Fighter 5 / Wizard 3" -> ['fighter', 'wizard']. */
export function nameList(s) {
  return String(s ?? '').split(/[/,;&+]|\band\b/i)
    .map(p => normKey(p.replace(/\d+/g, ' ').replace(/\blevel\b|\blvl\b/gi, ' ')))
    .filter(Boolean);
}

const KIND_WEIGHT = {
  features: { class: 30, subclass: 30, optional: 25, feat: 10, species: 5 },
  feats:    { feat: 30, optional: 25, class: 10, subclass: 10, species: 5 },
  traits:   { species: 30, feat: 10, class: 5, subclass: 5, optional: 5 },
};
const BOOK_ORDER = ['XPHB', 'PHB', 'XGE', 'TCE'];

const fits = (a, b) => !!a && !!b && (a === b || a.includes(b) || b.includes(a));

/** How well one row fits the card and the character; higher is better. */
export function scoreRow(row, card, ch) {
  const w = KIND_WEIGHT[card] || KIND_WEIGHT.features;
  let s = w[row.kind] ?? 0;
  if (row.kind === 'class' || row.kind === 'subclass') {
    const cls = normKey(row.className);
    if (ch.classes.length) s += ch.classes.includes(cls) ? 20 : -15;
  }
  if (row.kind === 'subclass' && ch.subclasses.length) {
    const a = normKey(row.subclass), b = normKey(row.subclassName);
    s += ch.subclasses.some(x => fits(x, a) || fits(x, b)) ? 15 : -10;
  }
  if (row.kind === 'species' && ch.species) {
    const p = normKey(row.parent);
    const base = p.replace(/\s*\(.*$/, '');
    if (p === ch.species) s += 16;
    else if (fits(base, ch.species)) s += 15;
    else s -= 5;
  }
  if (row.modern) s += 3;
  if (ch.level && row.level && row.level > ch.level) s -= 2;
  return s;
}

function bookRank(src) {
  const i = BOOK_ORDER.indexOf(src);
  return i < 0 ? BOOK_ORDER.length : i;
}

/** The character facts the scoring uses, from the sheet's own fields. */
export function characterFacts({ className = '', subclass = '', species = '', level = 0 } = {}) {
  return {
    classes: nameList(className),
    subclasses: nameList(subclass),
    species: normKey(String(species).replace(/\s*\(.*$/, '')),
    level: parseInt(level, 10) || 0,
  };
}

/**
 * The best row for each line: [{ text, id, name, kind } | { text, id: null }].
 * rowsByKey: Map(nameKey -> rows), holding every key featureKeys() gave.
 */
export function matchLines(lines, card, ch, rowsByKey) {
  return lines.map(text => {
    for (const k of featureKeys(text)) {
      const rows = rowsByKey.get(k);
      if (!rows || !rows.length) continue;
      let best = null, bestScore = -Infinity;
      for (const r of rows) {
        const sc = scoreRow(r, card, ch);
        if (sc > bestScore || (sc === bestScore && best && bookRank(r.source) < bookRank(best.source))) { best = r; bestScore = sc; }
      }
      return { text, id: best.id, name: best.name, kind: best.kind };
    }
    return { text, id: null };
  });
}
