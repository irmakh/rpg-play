// Written by Irmak Hakman — 2026-12-11 11:59
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Where "Import from books" (spells, monsters, items) reads its data: the
 * folder named by BOOK_DATA_URL in the server's .env — one holding spells/,
 * bestiary/, items.json and books.json in the 5etools layout. The repository
 * names no source; a server without BOOK_DATA_URL has no book import, and the
 * three import screens say so instead of offering books.
 *
 * Read on every call rather than once, so tests and a changed .env (after a
 * restart) both see the current value.
 */

export class BookSourceUnset extends Error {
  constructor() {
    super('Importing from books is not set up on this server (BOOK_DATA_URL in its .env).');
    this.code = 'BOOK_SOURCE_UNSET';
  }
}

/** The data folder's URL, without a trailing slash. Throws BookSourceUnset when there is none. */
export function bookDataBase() {
  const u = String(process.env.BOOK_DATA_URL || '').trim().replace(/\/+$/, '');
  if (!u) throw new BookSourceUnset();
  if (!/^https?:\/\//i.test(u)) throw new Error('BOOK_DATA_URL must start with http:// or https://');
  return u;
}

/** True when a book import can run at all. */
export function bookSourceSet() {
  return !!String(process.env.BOOK_DATA_URL || '').trim();
}

/**
 * Where Unearthed Arcana playtest documents are read from: BOOK_UA_URL, a
 * folder in the 5etools homebrew layout (_generated/index-*.json plus one JSON
 * file per document). Optional: '' when unset, and then no playtest documents
 * are offered and the books work exactly as without it.
 */
export function uaDataBase() {
  const u = String(process.env.BOOK_UA_URL || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) throw new Error('BOOK_UA_URL must start with http:// or https://');
  return u;
}

/**
 * What the source says of its books and adventures (books.json /
 * adventures.json): { code: { name, published } }, published as YYYY-MM-DD
 * ('' when it gives none). A file that cannot be read just leaves its codes
 * unnamed and undated.
 */
export async function sourceBookFacts(getJson, fetchImpl) {
  const base = bookDataBase();
  const facts = {};
  for (const [file, key] of [['books.json', 'book'], ['adventures.json', 'adventure']]) {
    try {
      const d = await getJson(`${base}/${file}`, fetchImpl);
      for (const b of (d && d[key]) || []) {
        if (!b || !b.id) continue;
        const t = Date.parse(b.published);
        facts[b.id] = { name: b.name ? String(b.name) : String(b.id), published: t ? new Date(t).toISOString().slice(0, 10) : '' };
      }
    } catch { /* names and dates are a nicety */ }
  }
  return facts;
}

/** The readable names the source gives its books and adventures: { code: name }. */
export async function sourceBookNames(getJson, fetchImpl) {
  const facts = await sourceBookFacts(getJson, fetchImpl);
  return Object.fromEntries(Object.entries(facts).map(([code, f]) => [code, f.name]));
}
