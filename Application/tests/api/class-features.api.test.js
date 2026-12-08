// Written by Irmak Hakman — 2026-12-08 19:15
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Class features, feats and species traits (server/routes/class-features.js +
 * lib/feature-source.js + lib/feature-match.js) on the REAL
 * openCampaignDb(':memory:'). The book download is a stub serving small
 * stand-ins in the 5etools layout, so the real parsing, _copy resolving and
 * matching run. X-Test-Role 'dm' is the DM, 'player' a signed-in player.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';

import { openCampaignDb } from '../../db/localdb.js';
import registerClassFeatures from '../../server/routes/class-features.js';
import * as S from '../../lib/feature-source.js';

process.env.BOOK_DATA_URL = 'https://books.test/data';
delete process.env.BOOK_UA_URL;

const FILES = {
  'index.json': { wizard: 'class-wizard.json', bad: '../secret.json' },
  'class-wizard.json': {
    class: [{ name: 'Wizard', source: 'XPHB' }],
    subclass: [
      { name: 'Illusionist', shortName: 'Illusionist', source: 'XPHB', className: 'Wizard', classSource: 'XPHB' },
      { name: 'School of Illusion', shortName: 'Illusion', source: 'PHB', className: 'Wizard', classSource: 'PHB' },
    ],
    classFeature: [
      { name: 'Spellcasting', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 1, entries: ['You cast {@b wizard} spells.'] },
      { name: 'Scholar', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 2, entries: ['Expertise in one skill.'] },
      { name: 'Arcane Recovery', source: 'PHB', className: 'Wizard', classSource: 'PHB', level: 1, entries: ['Old text.'] },
      // A reprint stub: takes the text of what it copies.
      { name: 'Arcane Recovery', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 1,
        _copy: { name: 'Arcane Recovery', source: 'PHB', className: 'Wizard', classSource: 'PHB', level: 1 } },
      { name: 'Nothing Here', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 3 },
    ],
    subclassFeature: [
      { name: 'Illusion Savant', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', subclassShortName: 'Illusionist', subclassSource: 'XPHB', level: 3, entries: ['New savant.'] },
      { name: 'Illusion Savant', source: 'PHB', className: 'Wizard', classSource: 'PHB', subclassShortName: 'Illusion', subclassSource: 'PHB', level: 2, entries: ['Old savant.'] },
    ],
  },
  'feats.json': { feat: [
    { name: 'Alert', source: 'XPHB', category: 'O', entries: ['Initiative proficiency.'] },
    { name: 'Alert', source: 'PHB', entries: ['+5 initiative.'] },
    { name: 'Tough', source: 'XPHB', category: 'O', prerequisite: [{ level: 4 }], entries: ['More HP.'] },
  ] },
  'races.json': { race: [
    { name: 'Human', source: 'XPHB', edition: 'one', entries: [
      { type: 'entries', name: 'Resourceful', entries: ['Heroic Inspiration.'] },
      { type: 'entries', name: 'Skillful', entries: ['A skill.'] },
    ] },
    { name: 'Dwarf', source: 'XPHB', entries: [{ type: 'entries', name: 'Darkvision', entries: ['120 feet.'] }] },
    { name: 'Elf', source: 'XPHB', entries: [{ type: 'entries', name: 'Darkvision', entries: ['60 feet.'] }] },
  ], subrace: [] },
  'optionalfeatures.json': { optionalfeature: [
    { name: 'Agonizing Blast', source: 'XPHB', featureType: ['EI'], prerequisite: [{ level: 2 }], entries: ['Add CHA.'] },
  ] },
  'books.json': { book: [
    { id: 'PHB', name: "Player's Handbook (2014)", published: '2014-08-19' },
    { id: 'XPHB', name: "Player's Handbook (2024)", published: '2024-09-17' },
  ] },
  'adventures.json': { adventure: [] },
};
const fetched = [];
const fakeFetch = async (url) => {
  fetched.push(url);
  const f = FILES[url.split('/').pop()];
  return f ? { ok: true, text: async () => JSON.stringify(f) } : { ok: false, status: 404, text: async () => '' };
};

let ldb, app, broadcasts;
beforeEach(() => {
  ldb = openCampaignDb(':memory:');
  broadcasts = [];
  fetched.length = 0;
  app = express();
  app.use(express.json());
  registerClassFeatures(app, {
    ldb,
    masterAuth: req => req.headers['x-test-role'] === 'dm',
    sessionAuth: req => !!req.headers['x-test-role'],
    broadcast: (event, payload) => broadcasts.push({ event, payload }),
    featureSource: {
      listBooks: () => S.listBooks(fakeFetch),
      listUa: () => S.listUa(fakeFetch),
      fetchBooks: codes => S.fetchBooks(codes, fakeFetch),
    },
  });
});

const dm = r => r.set('X-Test-Role', 'dm');
const player = r => r.set('X-Test-Role', 'player');
const importBooks = (books) => dm(request(app).post('/api/class-features/import-books')).send({ books });
const resolve = (body) => player(request(app).post('/api/class-features/resolve')).send(body);

describe('the book list', () => {
  it('names the books and counts their entries, core books first', async () => {
    const res = await dm(request(app).get('/api/class-features/books'));
    expect(res.status).toBe(200);
    expect(res.body.map(b => b.code)).toEqual(['XPHB', 'PHB']);
    expect(res.body[0]).toMatchObject({ name: "Player's Handbook (2024)" });
    // 3 class features (Nothing Here has no text) + savant + 2 feats + 4 traits + 1 invocation
    expect(res.body[0].count).toBe(11);
  });

  it('never fetches a class file the index names with a path', async () => {
    await dm(request(app).get('/api/class-features/books'));
    expect(fetched.some(u => u.includes('secret'))).toBe(false);
  });

  it('is for the DM only', async () => {
    expect((await player(request(app).get('/api/class-features/books'))).status).toBe(401);
    expect((await player(request(app).post('/api/class-features/import-books')).send({ books: ['XPHB'] })).status).toBe(401);
  });

  it('says so when the server has no book source', async () => {
    const was = process.env.BOOK_DATA_URL;
    delete process.env.BOOK_DATA_URL;
    try {
      const res = await dm(request(app).get('/api/class-features/books'));
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('BOOK_SOURCE_UNSET');
    } finally { process.env.BOOK_DATA_URL = was; }
  });
});

describe('importing', () => {
  it('imports the chosen books, and again updates in place', async () => {
    const a = await importBooks(['XPHB']);
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ imported: 11, updated: 0, books: [{ code: 'XPHB', count: 11 }] });
    expect(broadcasts.map(b => b.event)).toEqual(['classFeatures']);
    const b = await importBooks(['XPHB']);
    expect(b.body).toMatchObject({ imported: 0, updated: 11 });
    expect((await dm(request(app).get('/api/class-features/sources'))).body).toEqual([{ source: 'XPHB', count: 11 }]);
  });

  it('refuses unknown books and an empty choice', async () => {
    expect((await importBooks(['NOPE'])).status).toBe(400);
    expect((await importBooks([])).status).toBe(400);
  });

  it('a reprint stub gets the text it copies', async () => {
    await importBooks(['XPHB']);
    const out = (await resolve({ className: 'Wizard', cards: { features: ['Arcane Recovery'] } })).body;
    const f = (await player(request(app).get(`/api/class-features/${out.features[0].id}`))).body;
    expect(f).toMatchObject({ name: 'Arcane Recovery', source: 'XPHB', kind: 'class', className: 'Wizard', level: 1 });
    expect(f.data.entries).toEqual(['Old text.']);
  });

  it('removing a book takes its rows away', async () => {
    await importBooks(['XPHB', 'PHB']);
    const res = await dm(request(app).delete('/api/class-features/books/PHB'));
    expect(res.body).toMatchObject({ ok: true, removed: 3 });
    expect((await dm(request(app).get('/api/class-features/sources'))).body).toEqual([{ source: 'XPHB', count: 11 }]);
  });
});

describe('resolve: a sheet\'s lines to entries', () => {
  beforeEach(async () => { await importBooks(['XPHB', 'PHB']); });

  it("matches the Character Creator's lines for this character", async () => {
    const res = await resolve({
      className: 'Wizard', subclass: 'Illusionist', species: 'Dwarf', level: 6,
      cards: {
        features: ['Spellcasting (Max level 6; 1/Long Rest)', 'Scholar (Investigation) ✔', 'Illusion Savant', 'Homemade Trick'],
        feats: ['Alert', 'Tough'],
        traits: ['Darkvision'],
      },
    });
    expect(res.status).toBe(200);
    const get = async id => (await player(request(app).get(`/api/class-features/${id}`))).body;
    expect((await get(res.body.features[2].id)).data.entries).toEqual(['New savant.']);
    expect(res.body.features[3]).toEqual({ text: 'Homemade Trick', id: null });
    expect((await get(res.body.feats[0].id)).source).toBe('XPHB');                // 2024 wins
    expect((await get(res.body.feats[1].id)).data.prerequisite).toBe('Level 4+');
    expect((await get(res.body.traits[0].id)).parent).toBe('Dwarf');
  });

  it('a 2014 subclass gets the 2014 feature', async () => {
    const res = await resolve({ className: 'Wizard', subclass: 'School of Illusion', cards: { features: ['Illusion Savant'] } });
    const f = (await player(request(app).get(`/api/class-features/${res.body.features[0].id}`))).body;
    expect(f.data.entries).toEqual(['Old savant.']);
    expect(f.subclassName).toBe('School of Illusion');
  });

  it('needs a signed-in user, and copes with no lines', async () => {
    expect((await request(app).post('/api/class-features/resolve').send({})).status).toBe(401);
    expect((await request(app).get('/api/class-features/whatever')).status).toBe(401);
    expect((await resolve({})).body).toEqual({ features: [], feats: [], traits: [] });
    expect((await player(request(app).get('/api/class-features/nope'))).status).toBe(404);
  });
});

describe('collectFeatureRows', () => {
  it('marks a playtest document as modern and gives its rows its code', () => {
    const rows = S.collectFeatureRows([{ feat: [{ name: 'New Feat', source: 'UA2025X', entries: ['x'] }] }], { sourceOverride: 'UAX' });
    expect(rows).toEqual([expect.objectContaining({ kind: 'feat', name: 'New Feat', source: 'UAX', modern: true })]);
  });

  it('names optional features by their family', () => {
    const rows = S.collectFeatureRows([FILES['optionalfeatures.json']]);
    expect(rows[0]).toMatchObject({ kind: 'optional', parent: 'Eldritch Invocation' });
    expect(rows[0].data.prerequisite).toBe('Level 2+');
  });
});
