// Written by Irmak Hakman — 2026-12-11 11:59
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Class features, feats and species traits from the books, imported into a
 * campaign so a character sheet can show what its names mean.
 *
 *   GET    /api/class-features/sources               books this campaign holds (DM)
 *   GET    /api/class-features/books                 books the source offers, then playtest documents (DM, network)
 *   POST   /api/class-features/import-books { books } import whole books (DM)
 *   DELETE /api/class-features/books/:code           remove one book (DM)
 *   POST   /api/class-features/resolve               which entry each line of a sheet means (anyone signed in)
 *   GET    /api/class-features/:id                   one entry with its text (anyone signed in)
 *
 * The downloaded files are used for the import and dropped (lib/feature-source.js);
 * only the rows are kept. Sheets keep their own lines as plain text and are
 * matched by name on every view (lib/feature-match.js), so removing a book
 * only turns those names back into plain text.
 */
import * as defaultSource from '../../lib/feature-source.js';
import { featureKeys, matchLines, characterFacts } from '../../lib/feature-match.js';
import { uaListRow } from '../../lib/ua-source.js';

export const CARDS = ['features', 'feats', 'traits'];
export const MAX_LINES = 150;      // per card
const MAX_LINE = 200;

export default function register(app, ctx) {
  const { ldb, masterAuth, sessionAuth, broadcast } = ctx;
  const source = ctx.featureSource || defaultSource;
  const deny = (req, res) => { if (masterAuth(req)) return false; res.status(401).json({ error: 'Unauthorized' }); return true; };
  const denySession = (req, res) => { if (sessionAuth(req)) return false; res.status(401).json({ error: 'Unauthorized' }); return true; };
  const downloadError = (res, err) => res
    .status(err.code === 'BOOK_SOURCE_UNSET' ? 503 : /^Unknown book|^Choose/.test(err.message) ? 400 : 502)
    .json({ error: err.code === 'BOOK_SOURCE_UNSET' || /^Unknown book|^Choose/.test(err.message) ? err.message : 'Could not reach the book data. Try again later.', ...(err.code ? { code: err.code } : {}) });

  app.get('/api/class-features/sources', (req, res) => {
    if (deny(req, res)) return;
    try { res.set('Cache-Control', 'no-store'); res.json(ldb.listClassFeatureBooks()); }
    catch (err) { console.error('GET /api/class-features/sources:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // The books, then the playtest documents. When the playtest indexes cannot
  // be read the books still list, with the header X-UA-Unavailable.
  app.get('/api/class-features/books', async (req, res) => {
    if (deny(req, res)) return;
    try {
      res.set('Cache-Control', 'no-store');
      const books = await source.listBooks();
      let ua = [];
      try { ua = await (source.listUaOffered || source.listUa)(); }
      catch (err) { console.error('GET /api/class-features/books (Unearthed Arcana):', err.message); res.set('X-UA-Unavailable', '1'); }
      res.json([...books, ...ua.map(uaListRow)]);
    } catch (err) {
      console.error('GET /api/class-features/books:', err.message);
      downloadError(res, err);
    }
  });

  // One import at a time per server: an import downloads a few MB.
  let running = false;
  app.post('/api/class-features/import-books', async (req, res) => {
    if (deny(req, res)) return;
    const codes = Array.isArray(req.body?.books) ? req.body.books.slice(0, 100).map(c => String(c).slice(0, 40)) : [];
    if (!codes.length) return res.status(400).json({ error: 'Choose at least one book.' });
    if (running) return res.status(409).json({ error: 'Another import is running. Try again in a moment.' });
    running = true;
    try {
      let got;
      try { got = await source.fetchBooks(codes); }
      catch (err) { console.error('POST /api/class-features/import-books (download):', err.message); return downloadError(res, err); }
      const out = ldb.upsertClassFeatures(got.rows);
      if (out.imported || out.updated) broadcast('classFeatures', { action: 'updated' });
      res.json({ books: got.books, imported: out.imported, updated: out.updated });
    } catch (err) {
      console.error('POST /api/class-features/import-books:', err);
      res.status(500).json({ error: 'Server error' });
    } finally {
      running = false;
    }
  });

  app.delete('/api/class-features/books/:code', (req, res) => {
    if (deny(req, res)) return;
    try {
      const removed = ldb.deleteClassFeatureBook(String(req.params.code).slice(0, 40));
      if (removed) broadcast('classFeatures', { action: 'updated' });
      res.json({ ok: true, removed });
    } catch (err) { console.error('DELETE /api/class-features/books/:code:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST { className, subclass, species, level, cards: { features: [line], feats: [line], traits: [line] } }
  //   -> { features: [{ text, id, name, kind } | { text, id: null }], feats: [...], traits: [...] }
  // Only names and ids go back; the text comes from GET /:id when a name is opened.
  app.post('/api/class-features/resolve', (req, res) => {
    if (denySession(req, res)) return;
    try {
      const b = req.body || {};
      const cards = {};
      const keys = [];
      for (const c of CARDS) {
        const lines = (Array.isArray(b.cards?.[c]) ? b.cards[c] : []).slice(0, MAX_LINES)
          .map(l => String(l ?? '').slice(0, MAX_LINE)).filter(l => l.trim());
        cards[c] = lines;
        for (const l of lines) keys.push(...featureKeys(l));
      }
      const ch = characterFacts({
        className: String(b.className ?? '').slice(0, 200), subclass: String(b.subclass ?? '').slice(0, 200),
        species: String(b.species ?? '').slice(0, 120), level: b.level,
      });
      const rowsByKey = keys.length ? ldb.findClassFeaturesByKeys(keys) : new Map();
      const out = {};
      for (const c of CARDS) out[c] = matchLines(cards[c], c, ch, rowsByKey);
      res.set('Cache-Control', 'no-store');
      res.json(out);
    } catch (err) { console.error('POST /api/class-features/resolve:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.get('/api/class-features/:id', (req, res) => {
    if (denySession(req, res)) return;
    try {
      const f = ldb.getClassFeature(req.params.id);
      if (!f) return res.status(404).json({ error: 'Not found' });
      res.set('Cache-Control', 'no-store');
      res.json(f);
    } catch (err) { console.error('GET /api/class-features/:id:', err); res.status(500).json({ error: 'Server error' }); }
  });
}
