// Written by Irmak Hakman — 2026-12-11 11:59
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The spell library routes (server/routes/spells.js), against the REAL
 * openCampaignDb(':memory:'). Sessions are stubbed: a request is the DM, a
 * player, or nobody, by its X-Test-Role header.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import crypto from 'crypto';

import { openCampaignDb } from '../../db/localdb.js';
import registerSpells, { unwrapImport, checkSpell } from '../../server/routes/spells.js';
import { BookSourceUnset } from '../../lib/book-data.js';

const MM = { name: 'Magic Missile', source: 'XPHB', page: 295, level: 1, school: 'V', entries: ['Three darts.'] };
const SHIELD = { name: 'Shield', source: 'XPHB', level: 1, school: 'A', entries: ['+5 AC.'] };
const LIGHT = { name: 'Light', source: 'XPHB', level: 0, school: 'V', entries: ['Glow.'] };

let ldb, app, broadcasts;

beforeEach(() => {
  ldb = openCampaignDb(':memory:');
  broadcasts = [];
  const role = req => String(req.headers['x-test-role'] || '');
  app = express();
  app.use(express.json({ limit: '20mb' }));
  registerSpells(app, {
    ldb,
    genId: () => crypto.randomUUID(),
    broadcast: (event, payload) => broadcasts.push({ event, payload }),
    masterAuth: req => role(req) === 'dm',
    sessionAuth: req => role(req) === 'dm' || role(req) === 'player',
    auth: { sessionFromReq: req => (role(req) === 'player' ? { role: 'character', charName: 'Aliyr' } : null) },
  });
});

const as = (r, who) => (who ? r.set('X-Test-Role', who) : r);
const imp = (body, who = 'dm') => as(request(app).post('/api/spells/import').send({ spells: body }), who);
const list = (who = 'dm') => as(request(app).get('/api/spells'), who);

describe('who may use the library', () => {
  it('refuses a caller with no login on every route', async () => {
    expect((await list(null)).status).toBe(401);
    expect((await imp([MM], null)).status).toBe(401);
    expect((await request(app).get('/api/spells/x')).status).toBe(401);
    expect((await request(app).delete('/api/spells/x')).status).toBe(401);
    expect((await request(app).post('/api/spells/delete').send({ ids: ['x'] })).status).toBe(401);
  });

  it('lets a player read and import, but not delete', async () => {
    const r = await imp([MM], 'player');
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    const rows = (await list('player')).body;
    expect(rows.map(s => s.name)).toEqual(['Magic Missile']);
    expect(rows[0].addedBy).toBe('Aliyr');
    expect((await as(request(app).delete('/api/spells/' + rows[0].id), 'player')).status).toBe(401);
    expect((await as(request(app).post('/api/spells/delete').send({ ids: [rows[0].id] }), 'player')).status).toBe(401);
    expect((await list()).body).toHaveLength(1);
  });
});

describe('importing', () => {
  it('takes one spell, a list, or a whole 5etools file', async () => {
    expect((await imp(MM)).body.imported).toBe(1);
    expect((await imp([SHIELD])).body.imported).toBe(1);
    expect((await imp({ spell: [LIGHT] })).body.imported).toBe(1);
    const names = (await list()).body.map(s => s.name);
    expect(names).toEqual(['Light', 'Magic Missile', 'Shield']);   // level, then name
  });

  it('keeps the whole spell object and the columns beside it', async () => {
    await imp([MM]);
    const [row] = (await list()).body;
    expect(row).toMatchObject({ name: 'Magic Missile', source: 'XPHB', level: 1, school: 'V' });
    expect(row.data.entries).toEqual(['Three darts.']);
    expect(row.data.page).toBe(295);
    const one = await request(app).get('/api/spells/' + row.id).set('X-Test-Role', 'player');
    expect(one.body.data.name).toBe('Magic Missile');
  });

  it('lists every accepted spell in order, so the sheet can add exactly those', async () => {
    const r = await imp([SHIELD, MM]);
    expect(r.body.spells.map(s => s.name)).toEqual(['Shield', 'Magic Missile']);
    expect(r.body.spells[0].id).toBeTruthy();
  });

  it('counts the same spell twice in one file once', async () => {
    const r = await imp([MM, { ...MM }, { ...MM, name: 'magic missile ' }]);
    expect(r.body.imported).toBe(1);
    expect((await list()).body).toHaveLength(1);
  });

  it('keeps the same name from two books apart', async () => {
    await imp([MM, { ...MM, source: 'PHB' }]);
    expect((await list()).body.map(s => s.source).sort()).toEqual(['PHB', 'XPHB']);
  });

  it('lets the DM update a spell by importing it again, and a player not', async () => {
    await imp([MM]);
    const p = await imp([{ ...MM, entries: ['Changed by a player.'] }], 'player');
    expect(p.body).toMatchObject({ imported: 0, updated: 0, existing: 1 });
    expect(p.body.spells).toHaveLength(1);    // still listed, so it can go on the sheet
    expect((await list()).body[0].data.entries).toEqual(['Three darts.']);
    const d = await imp([{ ...MM, entries: ['Changed by the DM.'] }]);
    expect(d.body).toMatchObject({ imported: 0, updated: 1 });
    const [row] = (await list()).body;
    expect(row.data.entries).toEqual(['Changed by the DM.']);
    expect(row.updatedAt).toBeTruthy();
  });

  it('skips what is not a spell, says why, and imports the rest', async () => {
    const r = await imp([MM, { level: 1 }, 'text', { name: 'Big', level: 12 }, { name: 'Copy', source: 'X', _copy: { name: 'Shield' } }]);
    expect(r.body).toMatchObject({ imported: 1, skipped: 4 });
    expect(r.body.skips.join(' ')).toMatch(/no name/);
    expect(r.body.skips.join(' ')).toMatch(/level must be 0-9/);
    expect(r.body.skips.join(' ')).toMatch(/reprint/);
  });

  it('refuses an import with no spells in it', async () => {
    expect((await imp([])).status).toBe(400);
    expect((await imp(null)).status).toBe(400);
  });

  it('tells the other screens only when something changed', async () => {
    await imp([MM]);
    expect(broadcasts.filter(b => b.event === 'spells')).toHaveLength(1);
    await imp([MM], 'player');
    expect(broadcasts.filter(b => b.event === 'spells')).toHaveLength(1);
  });
});

describe('deleting', () => {
  it('removes one spell or many', async () => {
    await imp([MM, SHIELD, LIGHT]);
    const rows = (await list()).body;
    expect((await as(request(app).delete('/api/spells/' + rows[0].id), 'dm')).status).toBe(200);
    const r = await as(request(app).post('/api/spells/delete').send({ ids: rows.slice(1).map(s => s.id) }), 'dm');
    expect(r.body.removed).toBe(2);
    expect((await list()).body).toEqual([]);
    expect((await as(request(app).delete('/api/spells/' + rows[0].id), 'dm')).status).toBe(404);
  });
});

describe('whole books from 5etools (DM)', () => {
  // A fake source: the routes never reach the network in tests.
  function bookApp(fake) {
    const a = express();
    a.use(express.json());
    registerSpells(a, {
      ldb, genId: () => crypto.randomUUID(), broadcast: (e, p) => broadcasts.push({ event: e, payload: p }),
      masterAuth: req => req.headers['x-test-role'] === 'dm',
      sessionAuth: req => !!req.headers['x-test-role'],
      auth: { sessionFromReq: () => null },
      spellSource: fake,
    });
    return a;
  }
  const BOOKS = [{ code: 'XPHB', name: "Core Rules (2024)", file: 'spells-xphb.json' },
                 { code: 'HBK', name: "The Homebrew Grimoire", file: 'spells-hbk.json' }];
  const fake = {
    listBooks: async () => BOOKS,
    fetchBooks: async (codes) => {
      for (const c of codes) if (!BOOKS.some(b => b.code === c)) throw new Error(`Unknown book: ${c}`);
      const spells = [];
      if (codes.includes('XPHB')) spells.push(MM, SHIELD);
      if (codes.includes('HBK')) spells.push({ name: 'Brine Surge', source: 'HBK', level: 3, entries: ['Water.'] });
      return { spells, books: codes.map(c => ({ code: c, name: c, count: c === 'XPHB' ? 2 : 1 })) };
    },
  };

  it('is the DM\'s alone', async () => {
    const a = bookApp(fake);
    expect((await request(a).get('/api/spells/books').set('X-Test-Role', 'player')).status).toBe(401);
    expect((await request(a).post('/api/spells/import-books').set('X-Test-Role', 'player').send({ books: ['XPHB'] })).status).toBe(401);
    expect((await request(a).get('/api/spells/books')).status).toBe(401);
  });

  it('lists the books (and is not mistaken for a spell id)', async () => {
    const r = await request(bookApp(fake)).get('/api/spells/books').set('X-Test-Role', 'dm');
    expect(r.status).toBe(200);
    expect(r.body.map(b => b.code)).toEqual(['XPHB', 'HBK']);
  });

  it('imports the chosen books into this campaign and reports per book', async () => {
    const r = await request(bookApp(fake)).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XPHB', 'HBK'] });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ imported: 3, updated: 0 });
    expect(r.body.books.map(b => b.count)).toEqual([2, 1]);
    expect(r.body.spells).toBeUndefined();       // the downloaded data is not sent back
    expect(ldb.listSpells().map(s => s.name)).toEqual(['Magic Missile', 'Shield', 'Brine Surge']);
    expect(ldb.listSpells()[0].addedBy).toBe('DM (from books)');
    expect(broadcasts.some(b => b.event === 'spells')).toBe(true);
  });

  it('a second import of the same book updates rather than duplicates', async () => {
    const a = bookApp(fake);
    await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XPHB'] });
    const r = await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XPHB'] });
    expect(r.body).toMatchObject({ imported: 0, updated: 2 });
    expect(ldb.listSpells()).toHaveLength(2);
  });

  it('re-importing a book replaces each spell in place: same id, new text, nothing dropped', async () => {
    let edition = 1;
    const changing = {
      listBooks: async () => BOOKS,
      fetchBooks: async () => ({
        spells: edition === 1
          ? [MM, SHIELD]
          : [{ ...MM, entries: ['Revised text.'] }, { name: 'Brand New', source: 'XPHB', level: 1, entries: ['New.'] }],
        books: [{ code: 'XPHB', name: 'XPHB', count: 2 }],
      }),
    };
    const a = bookApp(changing);
    await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XPHB'] });
    const before = Object.fromEntries(ldb.listSpells().map(s => [s.name, s.id]));
    edition = 2;
    const r = await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XPHB'] });
    expect(r.body).toMatchObject({ imported: 1, updated: 1 });
    const after = ldb.listSpells();
    const mm = after.find(s => s.name === 'Magic Missile');
    expect(mm.id).toBe(before['Magic Missile']);                       // sheets that point at it still do
    expect(JSON.stringify(ldb.getSpell(mm.id))).toContain('Revised text.');
    expect(after.find(s => s.name === 'Shield').id).toBe(before.Shield); // not in the new edition, kept anyway
    expect(after.map(s => s.name).sort()).toEqual(['Brand New', 'Magic Missile', 'Shield']);
  });

  it('removing a book keeps the spells a character took', async () => {
    const a = bookApp(fake);
    await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XPHB', 'HBK'] });
    const mm = ldb.listSpells().find(s => s.name === 'Magic Missile');
    ldb.createCharacter('c1', { name: 'Wiz', dataJson: JSON.stringify({ spells: [{ id: 's1', libId: mm.id, name: 'Magic Missile' }] }) });

    expect((await request(a).delete('/api/spells/books/XPHB').set('X-Test-Role', 'player')).status).toBe(401);
    const r = await request(a).delete('/api/spells/books/XPHB').set('X-Test-Role', 'dm');
    expect(r.body).toEqual({ ok: true, removed: 1, kept: 1 });
    expect(ldb.listSpells().map(s => s.name)).toEqual(['Magic Missile', 'Brine Surge']);   // other books untouched
    expect(ldb.getSpell(mm.id)).toBeTruthy();
    expect(broadcasts.some(b => b.event === 'spells')).toBe(true);
  });

  it('refuses no books, an unknown book, and says when the download fails', async () => {
    const a = bookApp(fake);
    expect((await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: [] })).status).toBe(400);
    const unknown = await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['NOPE'] });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toMatch(/Unknown book: NOPE/);
    const down = bookApp({ listBooks: async () => { throw new Error('offline'); }, fetchBooks: async () => { throw new Error('HTTP 503'); } });
    expect((await request(down).get('/api/spells/books').set('X-Test-Role', 'dm')).status).toBe(502);
    expect((await request(down).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XPHB'] })).status).toBe(502);
    expect(ldb.listSpells()).toEqual([]);
  });

  // ── Unearthed Arcana playtest documents (BOOK_UA_URL) ──────────────────────
  // Made-up documents; no real playtest data in the tests.
  const UA = [{ code: 'XUA2025MoonMagic', name: 'Playtest 2025: Moon Magic', file: 'collection/Playtest 2025 - Moon Magic.json', kind: 'ua', published: 1750000000 }];
  const LANCE = { name: 'Moonbeam Lance', source: 'XUA2025MoonMagic', level: 2, school: 'V', entries: ['Made up.'],
                  classes: { fromClassList: [{ name: 'Druid', source: 'XPHB' }] } };
  const uaFake = {
    ...fake,
    listUa: async () => UA,
    fetchBooks: async (codes) => {
      const spells = [], books = [];
      for (const c of codes) {
        if (c === 'XUA2025MoonMagic') { spells.push(LANCE); books.push({ code: c, name: UA[0].name, count: 1, kind: 'ua' }); }
        else if (c === 'XPHB') { spells.push(MM); books.push({ code: c, name: c, count: 1 }); }
        else throw new Error(`Unknown book: ${c}`);
      }
      return { spells, books };
    },
  };

  it('lists the playtest documents after the books, marked kind: ua', async () => {
    const r = await request(bookApp(uaFake)).get('/api/spells/books').set('X-Test-Role', 'dm');
    expect(r.status).toBe(200);
    expect(r.body.map(b => b.code)).toEqual(['XPHB', 'HBK', 'XUA2025MoonMagic']);
    expect(r.body[2]).toEqual({ code: 'XUA2025MoonMagic', name: 'Playtest 2025: Moon Magic', kind: 'ua', published: '2025-06-15' });
    expect(r.headers['x-ua-unavailable']).toBeUndefined();
  });

  it('still lists the books when the playtest documents cannot be read, and says so', async () => {
    const r = await request(bookApp({ ...fake, listUa: async () => { throw new Error('HTTP 404'); } })).get('/api/spells/books').set('X-Test-Role', 'dm');
    expect(r.status).toBe(200);
    expect(r.body.map(b => b.code)).toEqual(['XPHB', 'HBK']);
    expect(r.headers['x-ua-unavailable']).toBe('1');
  });

  it('imports a playtest document like a book (the DM replaces a spell already there) and removes it again', async () => {
    const a = bookApp(uaFake);
    const r = await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XPHB', 'XUA2025MoonMagic'] });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ imported: 2, updated: 0 });
    expect(r.body.books[1]).toEqual({ code: 'XUA2025MoonMagic', name: 'Playtest 2025: Moon Magic', count: 1, kind: 'ua' });
    const lance = ldb.listSpells().find(s => s.name === 'Moonbeam Lance');
    expect(lance.source).toBe('XUA2025MoonMagic');
    expect(ldb.getSpell(lance.id).data.classes.fromClassList[0].name).toBe('Druid');

    const again = await request(a).post('/api/spells/import-books').set('X-Test-Role', 'dm').send({ books: ['XUA2025MoonMagic'] });
    expect(again.body).toMatchObject({ imported: 0, updated: 1 });

    const del = await request(a).delete('/api/spells/books/XUA2025MoonMagic').set('X-Test-Role', 'dm');
    expect(del.body).toEqual({ ok: true, removed: 1, kept: 0 });
    expect(ldb.listSpells().map(s => s.name)).toEqual(['Magic Missile']);
  });

  it('keeps a long playtest code whole in the source column (up to 40 characters)', async () => {
    const code = 'XUA2025ForgottenRealmsSubclasses';   // 32 characters, the longest today
    const r = await imp({ name: 'Deep Glow', source: code, level: 0, entries: ['Made up.'] });
    expect(r.status).toBe(200);
    expect(ldb.listSpells()[0].source).toBe(code);
  });
});

describe('lib/spell-source.js (no network)', () => {
  it('offers only plain book files, core books first', async () => {
    const { listBooks } = await import('../../lib/spell-source.js');
    process.env.BOOK_DATA_URL = 'https://books.test/data';
    // Book names come from the source's own books.json, not from this project.
    const fakeFetch = async url => ({ ok: true, text: async () => JSON.stringify(url.endsWith('/books.json')
      ? { book: [{ id: 'XPHB', name: 'Core Rules (2024)' }] }
      : { HBK: 'spells-hbk.json', PHB: 'spells-phb.json', XPHB: 'spells-xphb.json', EVIL: '../../etc/passwd', ODD: 'spells-x.json?y=1' }) });
    const books = await listBooks(fakeFetch);
    expect(books.map(b => b.code)).toEqual(['XPHB', 'PHB', 'HBK']);
    expect(books[0].name).toBe("Core Rules (2024)");
  });
  it('downloads only the chosen books, with class lists, and keeps nothing', async () => {
    const { fetchBooks } = await import('../../lib/spell-source.js');
    const asked = [];
    const files = {
      'index.json': { XPHB: 'spells-xphb.json', HBK: 'spells-hbk.json' },
      'books.json': { book: [{ id: 'XPHB', name: 'Core Rules (2024)' }] },
      'sources.json': { XPHB: { 'Magic Missile': { class: [{ name: 'Wizard' }] } } },
      'spells-xphb.json': { spell: [MM] },
      'spells-hbk.json': { spell: [LIGHT] },
    };
    const fakeFetch = async url => { const f = url.split('/').pop(); asked.push(f); return { ok: true, text: async () => JSON.stringify(files[f]) }; };
    const got = await fetchBooks(['XPHB'], fakeFetch);
    expect(asked).not.toContain('spells-hbk.json');
    expect(asked).not.toContain('adventures.json/x');
    expect(got.spells.map(s => s.name)).toEqual(['Magic Missile']);
    expect(got.spells[0].classes.fromClassList[0].name).toBe('Wizard');
    expect(got.books).toEqual([{ code: 'XPHB', name: "Core Rules (2024)", count: 1 }]);
    await expect(fetchBooks(['ZZZ'], fakeFetch)).rejects.toThrow(/Unknown book/);
  });

  // A made-up playtest repository in the 5etools homebrew layout. Only the first
  // document qualifies: 2024 rules, published after the 2024 PHB, holds spells.
  const BOOKS_URL = 'https://books.test/data';
  const UA_URL = 'https://ua.test/repo';
  const MOON = 'collection/Playtest 2025 - Moon Magic.json';
  const LANCE = { name: 'Moonbeam Lance', source: 'XUA2025MoonMagic', level: 2, school: 'V', entries: ['Made up.'],
                  classes: { fromClassList: [{ name: 'Druid', source: 'XPHB' }] } };
  const uaRepo = {
    [`${BOOKS_URL}/spells/index.json`]: { XPHB: 'spells-xphb.json' },
    [`${BOOKS_URL}/books.json`]: { book: [{ id: 'XPHB', name: 'Core Rules (2024)', published: '2024-09-17' }] },
    [`${BOOKS_URL}/spells/sources.json`]: { XPHB: { 'Magic Missile': { class: [{ name: 'Wizard' }] } } },
    [`${BOOKS_URL}/spells/spells-xphb.json`]: { spell: [MM] },
    [`${UA_URL}/_generated/index-sources.json`]: {
      XUA2025MoonMagic: MOON,
      XUA2023Old: 'class/Playtest 2023 - Old Things.json',            // before the 2024 PHB
      UALegacy: 'collection/Playtest - Legacy.json',                  // 2014 rules
      XUA2026NoSpells: 'subclass/Playtest 2026 - No Spells.json',     // no spells in it
      XUAEvil: '../../etc/passwd.json',                               // not a plain path
    },
    [`${UA_URL}/_generated/index-meta.json`]: {
      'Playtest 2025 - Moon Magic.json': { n: ['Playtest 2025: Moon Magic'], a: ['PMM'], e: 1 },
      'Playtest 2023 - Old Things.json': { n: ['Playtest 2023: Old Things'], a: ['POT'], e: 1 },
      'Playtest - Legacy.json': { n: ['Playtest: Legacy'], a: ['PL'], e: 0 },
      'Playtest 2026 - No Spells.json': { n: ['Playtest 2026: No Spells'], a: ['PNS'], e: 1 },
      'passwd.json': { n: ['Evil'], a: ['E'], e: 1 },
    },
    [`${UA_URL}/_generated/index-timestamps.json`]: {
      [MOON]: { p: 1750000000 },
      'class/Playtest 2023 - Old Things.json': { p: 1690000000 },
      'collection/Playtest - Legacy.json': { p: 1750000000 },
      'subclass/Playtest 2026 - No Spells.json': { p: 1770000000 },
      '../../etc/passwd.json': { p: 1770000000 },
    },
    [`${UA_URL}/_generated/index-props.json`]: {
      spell: { [MOON]: 'collection', 'class/Playtest 2023 - Old Things.json': 'class', 'collection/Playtest - Legacy.json': 'collection', '../../etc/passwd.json': 'x' },
      subclass: { 'subclass/Playtest 2026 - No Spells.json': 'subclass' },
    },
    [`${UA_URL}/collection/Playtest%202025%20-%20Moon%20Magic.json`]: {
      _meta: { sources: [{ json: 'XUA2025MoonMagic', full: 'Playtest 2025: Moon Magic' }] },
      spell: [LANCE], subclass: [{ name: 'Circle of Made Up' }],
    },
  };
  function repoFetch(asked, broken) {
    return async url => {
      asked.push(url);
      if (broken && url.startsWith(UA_URL)) return { ok: false, status: 404, text: async () => '' };
      return uaRepo[url] ? { ok: true, text: async () => JSON.stringify(uaRepo[url]) } : { ok: false, status: 404, text: async () => '' };
    };
  }
  async function withUa(fn) {
    const saved = process.env.BOOK_UA_URL;
    process.env.BOOK_DATA_URL = BOOKS_URL;
    process.env.BOOK_UA_URL = UA_URL;
    try { await fn(); } finally { if (saved === undefined) delete process.env.BOOK_UA_URL; else process.env.BOOK_UA_URL = saved; }
  }

  it('offers only 2024-rules playtest documents with spells, published after the 2024 PHB', () => withUa(async () => {
    const { listUa } = await import('../../lib/spell-source.js');
    const docs = await listUa(repoFetch([]));
    expect(docs).toEqual([{ code: 'XUA2025MoonMagic', name: 'Playtest 2025: Moon Magic', file: MOON, kind: 'ua', published: 1750000000, date: '2025-06-15' }]);
  }));

  it('lists every 2024-rules playtest document for the import screen; one without spells says why', () => withUa(async () => {
    const { listUaOffered } = await import('../../lib/spell-source.js');
    expect(await listUaOffered(repoFetch([]))).toEqual([
      { code: 'XUA2025MoonMagic', name: 'Playtest 2025: Moon Magic', kind: 'ua', published: '2025-06-15' },
      { code: 'XUA2026NoSpells', name: 'Playtest 2026: No Spells', kind: 'ua', published: '2026-02-02', note: 'No spells in it: holds subclasses' },
    ]);
  }));

  it('imports a playtest document by its code: its spells keep their own classes, the books are untouched', () => withUa(async () => {
    const { fetchBooks } = await import('../../lib/spell-source.js');
    const asked = [];
    const got = await fetchBooks(['XUA2025MoonMagic'], repoFetch(asked));
    expect(got.spells.map(s => s.name)).toEqual(['Moonbeam Lance']);
    expect(got.spells[0].classes.fromClassList).toEqual([{ name: 'Druid', source: 'XPHB' }]);
    expect(got.books).toEqual([{ code: 'XUA2025MoonMagic', name: 'Playtest 2025: Moon Magic', count: 1, kind: 'ua' }]);
    expect(asked).toContain(`${UA_URL}/collection/Playtest%202025%20-%20Moon%20Magic.json`);   // spaces encoded
    expect(asked.some(u => u.endsWith('/spells-xphb.json') || u.endsWith('/sources.json'))).toBe(false);

    const both = await fetchBooks(['XPHB', 'XUA2025MoonMagic'], repoFetch([]));
    expect(both.spells.map(s => s.name)).toEqual(['Magic Missile', 'Moonbeam Lance']);
    expect(both.spells[0].classes.fromClassList[0].name).toBe('Wizard');

    // "every book" never means the playtest documents
    const all = await fetchBooks([], repoFetch([]));
    expect(all.books.map(b => b.code)).toEqual(['XPHB']);

    await expect(fetchBooks(['XUA2023Old'], repoFetch([]))).rejects.toThrow(/Unknown book: XUA2023Old/);
    await expect(fetchBooks(['XUAEvil'], repoFetch([]))).rejects.toThrow(/Unknown book/);
  }));

  it('a playtest code fails clearly when the playtest indexes cannot be read; books still import', () => withUa(async () => {
    const { listUa, fetchBooks } = await import('../../lib/spell-source.js');
    await expect(listUa(repoFetch([], true))).rejects.toThrow(/HTTP 404/);
    await expect(fetchBooks(['XUA2025MoonMagic'], repoFetch([], true))).rejects.toThrow(/Could not read Unearthed Arcana/);
    expect((await fetchBooks(['XPHB'], repoFetch([], true))).spells.map(s => s.name)).toEqual(['Magic Missile']);
  }));

  it('without BOOK_UA_URL there are no playtest documents and nothing is fetched for them', async () => {
    const saved = process.env.BOOK_UA_URL;
    delete process.env.BOOK_UA_URL;
    process.env.BOOK_DATA_URL = BOOKS_URL;
    try {
      const { listUa, fetchBooks } = await import('../../lib/spell-source.js');
      const asked = [];
      expect(await listUa(repoFetch(asked))).toEqual([]);
      expect(asked).toEqual([]);
      await expect(fetchBooks(['XUA2025MoonMagic'], repoFetch([]))).rejects.toThrow(/Unknown book: XUA2025MoonMagic/);
    } finally { if (saved !== undefined) process.env.BOOK_UA_URL = saved; }
  });
});

describe('unwrapImport / checkSpell', () => {
  it('finds the spells in every accepted shape', () => {
    expect(unwrapImport([1, 2])).toEqual([1, 2]);
    expect(unwrapImport({ spell: [1] })).toEqual([1]);
    expect(unwrapImport({ spells: [2] })).toEqual([2]);
    expect(unwrapImport({ name: 'x' })).toEqual([{ name: 'x' }]);
    expect(unwrapImport('x')).toEqual([]);
  });
  it('trims names and caps the book code', () => {
    const c = checkSpell({ name: '  Fireball ', level: 3, source: 'X'.repeat(40) });
    expect(c.name).toBe('Fireball');
    expect(c.source).toHaveLength(40);
    expect(c.data.name).toBe('Fireball');
  });
  it('refuses a spell that is too big to be real', () => {
    expect(checkSpell({ name: 'Huge', level: 1, entries: ['x'.repeat(200 * 1024)] }).error).toMatch(/too large/);
  });
});

describe('backup', () => {
  it('exports the library and restores it without duplicating', async () => {
    await imp([MM, SHIELD]);
    const rows = ldb.exportSpells();
    expect(rows).toHaveLength(2);
    const other = openCampaignDb(':memory:');
    expect(other.importSpells(rows)).toBe(2);
    expect(other.importSpells(rows)).toBe(2);   // attempted again: the unique key keeps one each
    expect(other.listSpells().map(s => s.name)).toEqual(['Magic Missile', 'Shield']);
  });
});

// A server with no BOOK_DATA_URL has no book import: the library says so, and
// the routes answer 503 with that message rather than "try again later".
describe('no book source on this server', () => {
  it('the source refuses, with a code the routes recognise', async () => {
    const saved = process.env.BOOK_DATA_URL;
    delete process.env.BOOK_DATA_URL;
    try {
      const { listBooks, fetchBooks } = await import('../../lib/spell-source.js');
      await expect(listBooks(async () => { throw new Error('must not fetch'); })).rejects.toMatchObject({ code: 'BOOK_SOURCE_UNSET' });
      await expect(fetchBooks(['XPHB'], async () => { throw new Error('must not fetch'); })).rejects.toMatchObject({ code: 'BOOK_SOURCE_UNSET' });
    } finally { if (saved !== undefined) process.env.BOOK_DATA_URL = saved; }
  });
  it('the routes answer 503 and say what to set', async () => {
    const db = openCampaignDb(':memory:');
    const a = express();
    a.use(express.json());
    const unset = async () => { throw new BookSourceUnset(); };
    registerSpells(a, {
      ldb: db, genId: () => crypto.randomUUID(), broadcast: () => {},
      masterAuth: () => true, sessionAuth: () => true, auth: { sessionFromReq: () => null },
      spellSource: { listBooks: unset, fetchBooks: unset },
    });
    const list = await request(a).get('/api/spells/books');
    expect(list.status).toBe(503);
    expect(list.body).toMatchObject({ code: 'BOOK_SOURCE_UNSET' });
    expect(list.body.error).toMatch(/BOOK_DATA_URL/);
    const imp = await request(a).post('/api/spells/import-books').send({ books: ['XPHB'] });
    expect(imp.status).toBe(503);
  });
});
