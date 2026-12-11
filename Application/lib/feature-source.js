// Written by Irmak Hakman — 2026-12-11 11:59
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Class features, subclass features, feats, species traits and optional
 * features (fighting styles, invocations, ...) from the books, for the
 * descriptions behind the names on a character sheet
 * (server/routes/class-features.js).
 *
 * Source: the data folder in BOOK_DATA_URL (lib/book-data.js), in the 5etools
 * layout — class/index.json and one class-*.json per class, plus feats.json,
 * races.json and optionalfeatures.json, each of which covers every book.
 * Unearthed Arcana playtest documents (BOOK_UA_URL, lib/ua-source.js) that
 * hold any of these are offered after the books.
 *
 * Everything is fetched into memory for one listing or import and dropped;
 * nothing is written to disk. Only the rows the DM imports are kept, in the
 * campaign's class_features table.
 */

import { bookDataBase } from './book-data.js';
import { listUaDocs, listUaOffer, fetchUaDoc } from './ua-source.js';

const TIMEOUT_MS = 60 * 1000;
const MAX_FILE_BYTES = 16 * 1024 * 1024;     // the largest file is under 1 MB
const CLASS_FILE = /^class-[a-z0-9-]+\.json$/;
const FIRST = ['XPHB', 'PHB', 'XGE', 'TCE'];
const MAX_ROW_JSON = 64 * 1024;
const MAX_COPY_DEPTH = 5;
// The kinds of content a playtest document must hold to be offered.
const UA_PROPS = ['classFeature', 'subclassFeature', 'feat', 'race', 'subrace', 'optionalfeature'];

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Could not download ${url.split('/').pop()} (HTTP ${res.status})`);
  const text = await res.text();
  if (text.length > MAX_FILE_BYTES) throw new Error(`${url.split('/').pop()} is unexpectedly large`);
  try { return JSON.parse(text); } catch { throw new Error(`${url.split('/').pop()} is not valid JSON`); }
}

const arr = v => (Array.isArray(v) ? v : []);
const str = v => (typeof v === 'string' ? v.trim() : '');
const low = v => str(v).toLowerCase();

// ── Pure: 5etools documents -> rows ──────────────────────────────────────────

/** The fields that name one entry of each kind, for resolving `_copy`. */
const COPY_KEYS = {
  classFeature:    ['name', 'source', 'className', 'classSource', 'level'],
  subclassFeature: ['name', 'source', 'className', 'classSource', 'subclassShortName', 'subclassSource', 'level'],
  feat:            ['name', 'source'],
  optionalfeature: ['name', 'source'],
  race:            ['name', 'source'],
  subrace:         ['name', 'source', 'raceName', 'raceSource'],
};
const copyKey = (kind, o) => COPY_KEYS[kind].map(k => low(o && o[k] != null ? String(o[k]) : '')).join('|');

/**
 * Every entry of `kind` across the documents, with `_copy` stubs given the
 * text of what they copy (their own `_mod` changes are not applied: the
 * original's text is close enough to read). Entries with no text are dropped.
 */
function resolved(docs, kind) {
  const all = docs.flatMap(d => arr(d && d[kind])).filter(o => o && typeof o === 'object' && str(o.name) || (kind === 'subrace' && o && typeof o === 'object'));
  const byKey = new Map();
  for (const o of all) if (!o._copy) byKey.set(copyKey(kind, o), o);
  const out = [];
  for (const o of all) {
    let cur = o, depth = 0;
    while (cur && cur._copy && !Array.isArray(cur.entries) && depth++ < MAX_COPY_DEPTH) {
      cur = byKey.get(copyKey(kind, cur._copy)) || null;
    }
    if (!cur || !Array.isArray(cur.entries) || !cur.entries.length) continue;
    out.push(cur === o ? o : { ...cur, ...o, entries: cur.entries, _copy: undefined });
  }
  return out;
}

/** "Fighting Style" from ['FS:F', 'FS:P'] etc. — only the families a sheet lists. */
const FEATURE_TYPES = {
  EI: 'Eldritch Invocation', MM: 'Metamagic', 'MV:B': 'Maneuver', FS: 'Fighting Style', AI: 'Artificer Infusion',
  PB: 'Pact Boon', AS: 'Arcane Shot', RN: 'Rune', ED: 'Elemental Discipline', RP: 'Psionic Power',
};
function featureTypeLabel(types) {
  for (const t of arr(types)) {
    const k = String(t);
    if (FEATURE_TYPES[k]) return FEATURE_TYPES[k];
    if (FEATURE_TYPES[k.split(':')[0]]) return FEATURE_TYPES[k.split(':')[0]];
  }
  return '';
}

/** A feat's prerequisite in a few words ("Level 4+", "Spellcasting"), or ''. */
function prereqText(pre) {
  const parts = [];
  for (const p of arr(pre)) {
    if (!p || typeof p !== 'object') continue;
    if (p.level) parts.push(`Level ${typeof p.level === 'object' ? p.level.level : p.level}+`);
    if (p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) parts.push('Spellcasting');
    if (Array.isArray(p.ability)) parts.push(p.ability.map(a => Object.entries(a).map(([k, v]) => `${k.toUpperCase()} ${v}+`).join(' or ')).join(', '));
    if (Array.isArray(p.race)) parts.push(p.race.map(r => r.name + (r.subrace ? ` (${r.subrace})` : '')).join(' or '));
    if (Array.isArray(p.feat)) parts.push(p.feat.map(f => String(f).split('|')[0]).join(', '));
    if (p.other) parts.push(String(p.other));
  }
  return parts.filter(Boolean).join('; ').slice(0, 200);
}

/**
 * The rows to store, from 5etools documents (class files, feats.json,
 * races.json, optionalfeatures.json or a playtest document — any mix).
 * `modern` (a Set of book codes) marks the 2024-rules books, which win when a
 * sheet's name matches both editions. `sourceOverride` gives every row that
 * book code (a playtest document's code, whatever its entries say).
 *
 * Row: { kind, name, source, page, className, classSource, subclass,
 *        subclassName, subclassSource, parent, level, modern, data }
 * kind is 'class', 'subclass', 'feat', 'optional' or 'species'; data holds
 * the entries and the few facts the card shows.
 */
export function collectFeatureRows(docs, { modern = new Set(), sourceOverride = '' } = {}) {
  docs = arr(docs);
  const rows = [];
  const isModern = (...codes) => !!sourceOverride || codes.some(c => c && modern.has(String(c)));
  const push = r => {
    r.source = sourceOverride || str(r.source);
    if (!r.name || !r.source) return;
    let size = 0;
    try { size = JSON.stringify(r.data).length; } catch { return; }
    if (size > MAX_ROW_JSON) return;
    rows.push(r);
  };

  // Subclass full names ("School of Illusion"), by the fields a subclass feature carries.
  const subNames = new Map();
  for (const s of docs.flatMap(d => arr(d && d.subclass))) {
    if (!s || !str(s.shortName)) continue;
    subNames.set([s.shortName, s.source, s.className, s.classSource].map(low).join('|'), str(s.name));
  }

  for (const f of resolved(docs, 'classFeature')) {
    push({
      kind: 'class', name: str(f.name), source: f.source, page: f.page || 0,
      className: str(f.className), classSource: str(f.classSource), subclass: '', subclassName: '', subclassSource: '',
      parent: '', level: parseInt(f.level, 10) || 0, modern: isModern(f.classSource, f.source),
      data: { entries: f.entries },
    });
  }
  for (const f of resolved(docs, 'subclassFeature')) {
    const subName = subNames.get([f.subclassShortName, f.subclassSource, f.className, f.classSource].map(low).join('|')) || '';
    push({
      kind: 'subclass', name: str(f.name), source: f.source, page: f.page || 0,
      className: str(f.className), classSource: str(f.classSource),
      subclass: str(f.subclassShortName), subclassName: subName, subclassSource: str(f.subclassSource),
      parent: '', level: parseInt(f.level, 10) || 0, modern: isModern(f.classSource, f.source),
      data: { entries: f.entries },
    });
  }
  for (const f of resolved(docs, 'feat')) {
    const pre = prereqText(f.prerequisite);
    push({
      kind: 'feat', name: str(f.name), source: f.source, page: f.page || 0,
      className: '', classSource: '', subclass: '', subclassName: '', subclassSource: '', parent: '', level: 0,
      modern: isModern(f.source) || !!(f.basicRules2024 || f.srd52),
      data: { entries: f.entries, ...(f.category ? { category: String(f.category) } : {}), ...(pre ? { prerequisite: pre } : {}) },
    });
  }
  for (const f of resolved(docs, 'optionalfeature')) {
    const pre = prereqText(f.prerequisite);
    push({
      kind: 'optional', name: str(f.name), source: f.source, page: f.page || 0,
      className: '', classSource: '', subclass: '', subclassName: '', subclassSource: '',
      parent: featureTypeLabel(f.featureType), level: 0, modern: isModern(f.source),
      data: { entries: f.entries, ...(pre ? { prerequisite: pre } : {}) },
    });
  }
  // Species traits are the named blocks inside a species' entries.
  const traitsOf = (race, parent, source, modernRace) => {
    for (const e of arr(race.entries)) {
      if (!e || typeof e !== 'object' || !str(e.name) || !Array.isArray(e.entries)) continue;
      push({
        kind: 'species', name: str(e.name), source, page: race.page || 0,
        className: '', classSource: '', subclass: '', subclassName: '', subclassSource: '',
        parent, level: 0, modern: modernRace, data: { entries: e.entries },
      });
    }
  };
  for (const r of resolved(docs, 'race')) {
    traitsOf(r, str(r.name), r.source, isModern(r.source) || r.edition === 'one');
  }
  for (const s of resolved(docs, 'subrace')) {
    const base = str(s.raceName);
    if (!base) continue;
    traitsOf(s, str(s.name) ? `${base} (${str(s.name)})` : base, s.source, isModern(s.source, s.raceSource));
  }
  return rows;
}

// ── The network ──────────────────────────────────────────────────────────────

/** Book code -> { name, published (ms) } from books.json and adventures.json. */
async function bookFacts(fetchImpl) {
  const base = bookDataBase();
  const facts = {};
  for (const [file, key] of [['books.json', 'book'], ['adventures.json', 'adventure']]) {
    try {
      const d = await getJson(`${base}/${file}`, fetchImpl);
      for (const b of arr(d && d[key])) {
        if (b && b.id) facts[b.id] = { name: str(b.name) || b.id, published: Date.parse(b.published) || 0 };
      }
    } catch { /* an unreadable list just leaves its codes unnamed */ }
  }
  return facts;
}

/** The books published on or after the 2024 Player's Handbook. */
function modernBooks(facts) {
  const since = facts.XPHB && facts.XPHB.published;
  const set = new Set(['XPHB']);
  if (since) for (const [code, f] of Object.entries(facts)) if (f.published >= since) set.add(code);
  return set;
}

/** Every class file, feats.json, races.json and optionalfeatures.json, in memory. */
async function loadCore(fetchImpl) {
  const base = bookDataBase();
  const index = await getJson(`${base}/class/index.json`, fetchImpl);
  const files = Object.values(index || {}).filter(f => typeof f === 'string' && CLASS_FILE.test(f));
  const docs = [];
  // A few at a time: two dozen class files, none of them large.
  for (let i = 0; i < files.length; i += 6) {
    docs.push(...await Promise.all(files.slice(i, i + 6).map(f => getJson(`${base}/class/${f}`, fetchImpl))));
  }
  docs.push(...await Promise.all(['feats.json', 'races.json', 'optionalfeatures.json'].map(f => getJson(`${base}/${f}`, fetchImpl))));
  return docs;
}

async function loadRows(fetchImpl) {
  const [docs, facts] = await Promise.all([loadCore(fetchImpl), bookFacts(fetchImpl)]);
  return { rows: collectFeatureRows(docs, { modern: modernBooks(facts) }), facts };
}

const isoDay = ms => (ms ? new Date(ms).toISOString().slice(0, 10) : '');

function bookList(rows, facts) {
  const counts = {};
  for (const r of rows) counts[r.source] = (counts[r.source] || 0) + 1;
  const rank = c => { const i = FIRST.indexOf(c); return i < 0 ? FIRST.length : i; };
  return Object.entries(counts)
    .map(([code, count]) => ({ code, name: (facts[code] && facts[code].name) || code, count, published: isoDay(facts[code] && facts[code].published) }))
    .sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name));
}

/** The books that hold any of these: [{ code, name, count, published }], core books first. */
export async function listBooks(fetchImpl = fetch) {
  const { rows, facts } = await loadRows(fetchImpl);
  return bookList(rows, facts);
}

/** Playtest documents holding any of these: [{ code, name, file, kind: 'ua' }]. [] when BOOK_UA_URL is unset. */
export async function listUa(fetchImpl = fetch) {
  return listUaDocs(UA_PROPS, getJson, fetchImpl);
}

/** Every playtest document for the import list; those holding none of these carry a note. */
export async function listUaOffered(fetchImpl = fetch) {
  return listUaOffer(UA_PROPS, 'class features, feats or species', getJson, fetchImpl);
}

/**
 * Every row of the chosen books: { rows, books: [{ code, name, count, kind? }] }.
 * A code may name a playtest document (listUa). Unknown codes are refused.
 */
export async function fetchBooks(codes, fetchImpl = fetch) {
  const want = [...new Set(arr(codes).map(String))];
  if (!want.length) throw new Error('Choose at least one book.');
  const { rows, facts } = await loadRows(fetchImpl);
  const known = bookList(rows, facts);
  const out = [];
  const books = [];
  let ua = null;
  for (const code of want) {
    const b = known.find(x => x.code === code);
    if (b) {
      const mine = rows.filter(r => r.source === code);
      out.push(...mine);
      books.push({ code, name: b.name, count: mine.length });
      continue;
    }
    if (!ua) {
      try { ua = await listUa(fetchImpl); }
      catch (err) { throw new Error(`Could not read Unearthed Arcana: ${err.message}`); }
    }
    const doc = ua.find(x => x.code === code);
    if (!doc) throw new Error(`Unknown book: ${code}`);
    const data = await fetchUaDoc(doc, getJson, fetchImpl);
    const mine = collectFeatureRows([data], { sourceOverride: code });
    out.push(...mine);
    books.push({ code, name: doc.name, count: mine.length, kind: 'ua' });
  }
  return { rows: out, books };
}
