// Written by Irmak Hakman — 2026-12-06 17:38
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
 * (XPHB "published" in the book source's books.json) are offered, and only
 * those holding the kind asked for. Everything is fetched into memory for one
 * listing or import and then dropped; nothing is written to disk.
 */

import { bookDataBase, uaDataBase } from './book-data.js';

// A document's code goes into the source column (24 characters) and the
// DELETE /api/<kind>/books/:code route, so only plain short codes are offered.
const UA_CODE = /^[A-Za-z0-9]{1,24}$/;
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

/**
 * The playtest documents holding `prop` (e.g. 'spell'):
 * [{ code, name, file, kind: 'ua', published }], oldest first. [] when
 * BOOK_UA_URL is unset. Throws when the indexes cannot be read.
 */
export async function listUaDocs(prop, getJson, fetchImpl) {
  const base = uaDataBase();
  if (!base) return [];
  const idx = name => getJson(`${base}/_generated/${name}`, fetchImpl);
  const [sources, meta, stamps, props, since] = await Promise.all([
    idx('index-sources.json'), idx('index-meta.json'), idx('index-timestamps.json'), idx('index-props.json'),
    playersHandbookDate(getJson, fetchImpl),
  ]);
  const holding = (props && props[prop]) || {};
  const docs = [];
  const seen = new Set();
  for (const [code, file] of Object.entries(sources || {})) {
    if (!UA_CODE.test(code) || typeof file !== 'string' || !UA_PATH.test(file)) continue;
    if (seen.has(file) || !Object.prototype.hasOwnProperty.call(holding, file)) continue;
    const m = meta && meta[file.split('/').pop()];
    if (!m || m.e !== 1) continue;                                   // 2024 rules only
    const published = Number(stamps && stamps[file] && stamps[file].p);
    if (!(published >= since)) continue;                             // after the 2024 PHB
    seen.add(file);
    const name = Array.isArray(m.n) && m.n[0] ? String(m.n[0]) : code;
    docs.push({ code, name, file, kind: 'ua', published });
  }
  return docs.sort((a, b) => a.published - b.published || a.name.localeCompare(b.name));
}

/** One document's JSON. File paths have spaces, so each folder and the name are URL-encoded. */
export async function fetchUaDoc(doc, getJson, fetchImpl) {
  const base = uaDataBase();
  if (!base) throw new Error('Unearthed Arcana is not set up on this server (BOOK_UA_URL in its .env).');
  if (!doc || typeof doc.file !== 'string' || !UA_PATH.test(doc.file)) throw new Error('Not a playtest document');
  return getJson(`${base}/${doc.file.split('/').map(encodeURIComponent).join('/')}`, fetchImpl);
}
