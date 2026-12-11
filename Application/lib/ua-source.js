// Written by Irmak Hakman — 2026-12-11 11:59
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Unearthed Arcana playtest documents, offered beside the books by "Import
 * from books". Read from the folder in BOOK_UA_URL (lib/book-data.js); the
 * repository names no source. Unset, there are no playtest documents.
 *
 * The folder holds one JSON file per document in the 5etools homebrew layout
 * (top-level arrays such as spell, monster, item, plus _meta) and four indexes:
 *   _generated/index-sources.json     code -> file path
 *   _generated/index-meta.json        file NAME -> { n: [name], a: [abbr], e: 1 = 2024 rules }
 *   _generated/index-timestamps.json  file path -> { p: published, unix seconds }
 *   _generated/index-props.json       content kind -> { file path: folder }
 *
 * Only 2024-rules documents published on or after the 2024 Player's Handbook
 * (XPHB "published" in the book source's books.json) are offered. Each import
 * screen can import only the documents holding its kind; the others are still
 * listed there (listUaOffer), greyed out with what they do hold, so a newer
 * version of a playtest never seems to be missing. Everything is fetched into memory for one
 * listing or import and then dropped; nothing is written to disk.
 */

import { bookDataBase, uaDataBase } from './book-data.js';

// A document's code goes into the source column (40 characters) and the
// DELETE /api/<kind>/books/:code route, so only plain codes are offered. The
// longest real ones ("XUA2025ForgottenRealmsSubclasses") are 32 characters.
export const UA_CODE_MAX = 40;
const UA_CODE = /^[A-Za-z0-9]{1,40}$/;
// A path from the index: folders and a .json file, never "..", never absolute.
const UA_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\?#]+\.json$/;

/** The 2024 Player's Handbook's release date in unix seconds, from the book source's books.json. */
async function playersHandbookDate(getJson, fetchImpl) {
  const d = await getJson(`${bookDataBase()}/books.json`, fetchImpl);
  const xphb = ((d && d.book) || []).find(b => b && b.id === 'XPHB');
  const t = xphb && Date.parse(xphb.published);
  if (!t) throw new Error("books.json has no release date for the 2024 Player's Handbook");
  return Math.floor(t / 1000);
}

// What a document holds, in words, for the note on a document an import
// screen cannot use ("holds subclasses, feats").
const PROP_WORDS = [
  [['spell'], 'spells'], [['monster'], 'creatures'], [['item', 'itemGroup', 'magicvariant', 'baseitem'], 'items'],
  [['class', 'classFeature'], 'a class'], [['subclass', 'subclassFeature'], 'subclasses'], [['feat'], 'feats'],
  [['race', 'subrace'], 'species'], [['optionalfeature'], 'optional features'], [['background'], 'backgrounds'],
];

/**
 * Every 2024-rules playtest document published on or after the 2024 PHB:
 * [{ code, name, file, kind: 'ua', published (unix s), date (YYYY-MM-DD),
 * props: [content kinds] }], oldest first. [] when BOOK_UA_URL is unset.
 * Throws when the indexes cannot be read.
 */
export async function listUaAll(getJson, fetchImpl) {
  const base = uaDataBase();
  if (!base) return [];
  const idx = name => getJson(`${base}/_generated/${name}`, fetchImpl);
  const [sources, meta, stamps, props, since] = await Promise.all([
    idx('index-sources.json'), idx('index-meta.json'), idx('index-timestamps.json'), idx('index-props.json'),
    playersHandbookDate(getJson, fetchImpl),
  ]);
  const docs = [];
  const seen = new Set();
  for (const [code, file] of Object.entries(sources || {})) {
    if (!UA_CODE.test(code) || typeof file !== 'string' || !UA_PATH.test(file)) continue;
    if (seen.has(file)) continue;
    const m = meta && meta[file.split('/').pop()];
    if (!m || m.e !== 1) continue;                                   // 2024 rules only
    const published = Number(stamps && stamps[file] && stamps[file].p);
    if (!(published >= since)) continue;                             // after the 2024 PHB
    seen.add(file);
    const name = Array.isArray(m.n) && m.n[0] ? String(m.n[0]) : code;
    const holds = Object.keys(props || {}).filter(k => props[k] && Object.prototype.hasOwnProperty.call(props[k], file));
    docs.push({ code, name, file, kind: 'ua', published, date: new Date(published * 1000).toISOString().slice(0, 10), props: holds });
  }
  return docs.sort((a, b) => a.published - b.published || a.name.localeCompare(b.name));
}

const holdsAny = (doc, props) => doc.props.some(p => props.includes(p));

/**
 * The playtest documents holding any of `props` (e.g. 'spell' or
 * ['item', 'magicvariant']): [{ code, name, file, kind: 'ua', published, date }],
 * oldest first. [] when BOOK_UA_URL is unset. Throws when the indexes cannot be read.
 */
export async function listUaDocs(props, getJson, fetchImpl) {
  const want = Array.isArray(props) ? props : [props];
  return (await listUaAll(getJson, fetchImpl)).filter(d => holdsAny(d, want)).map(({ props: _p, ...d }) => d);
}

/**
 * For an import screen: every playtest document, those holding `props` to
 * import and the rest with `note` saying why not ("No spells in it: holds
 * subclasses, feats"). [{ code, name, kind: 'ua', published: 'YYYY-MM-DD', note? }]
 */
export async function listUaOffer(props, what, getJson, fetchImpl) {
  const want = Array.isArray(props) ? props : [props];
  return (await listUaAll(getJson, fetchImpl)).map(d => {
    const row = { code: d.code, name: d.name, kind: 'ua', published: d.date };
    if (holdsAny(d, want)) return row;
    const words = PROP_WORDS.filter(([ps]) => ps.some(p => d.props.includes(p))).map(([, w]) => w);
    return { ...row, note: `No ${what} in it${words.length ? `: holds ${words.join(', ')}` : ''}` };
  });
}

/** One document's JSON. File paths have spaces, so each folder and the name are URL-encoded. */
export async function fetchUaDoc(doc, getJson, fetchImpl) {
  const base = uaDataBase();
  if (!base) throw new Error('Unearthed Arcana is not set up on this server (BOOK_UA_URL in its .env).');
  if (!doc || typeof doc.file !== 'string' || !UA_PATH.test(doc.file)) throw new Error('Not a playtest document');
  return getJson(`${base}/${doc.file.split('/').map(encodeURIComponent).join('/')}`, fetchImpl);
}

/**
 * One playtest row of an import list, as the routes send it:
 * { code, name, kind: 'ua', published: 'YYYY-MM-DD' | '', note? }. Takes a row
 * of listUaOffer or of listUaDocs (whose published is unix seconds).
 */
export function uaListRow(d) {
  const published = typeof d.published === 'string' ? d.published
    : d.date || (Number(d.published) > 0 ? new Date(d.published * 1000).toISOString().slice(0, 10) : '');
  return { code: d.code, name: d.name, kind: 'ua', published, ...(d.note ? { note: String(d.note) } : {}) };
}
