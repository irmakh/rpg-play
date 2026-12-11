// Written by Irmak Hakman — 2026-12-11 14:05
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * 3rd Party items (server/routes/book-items.js + lib/item-source.js) on the
 * REAL openCampaignDb(':memory:'). The 5etools download is a stub serving small
 * stand-ins for items.json, items-base.json and magicvariants.json, so the real
 * resolving and mapping runs. X-Test-Role 'dm' is the DM.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import crypto from 'crypto';

import { openCampaignDb } from '../../db/localdb.js';
import registerBookItems from '../../server/routes/book-items.js';
import * as S from '../../lib/item-source.js';

// The book source is a server setting (BOOK_DATA_URL, lib/book-data.js); these
// tests answer every request themselves, so any base will do.
process.env.BOOK_DATA_URL = 'https://books.test/data';

const FILES = {
  'items.json': { item: [
    { name: 'Cloak of Protection', source: 'XDMG', rarity: 'uncommon', reqAttune: true, wondrous: true, bonusAc: '+1',
      entries: ['You gain a {@b +1} bonus to Armor Class while you wear this cloak.'] },
    { name: 'Javelin of Lightning', source: 'XDMG', rarity: 'uncommon', type: 'M|XPHB', baseItem: 'javelin|xphb',
      entries: ['It deals {@damage 4d6} Lightning damage. {@dc 13} Dexterity save.'] },
    { name: 'Potion of Healing', source: 'XDMG', rarity: 'common', type: 'P', value: 5000, entries: ['Regain {@dice 2d4 + 2} Hit Points.'] },
    { name: 'Rope', source: 'XPHB', rarity: 'none', type: 'G', entries: ['Mundane.'] },
    { name: 'Wand of Sparks', source: 'HBK', rarity: 'rare', type: 'WD', charges: 7, recharge: 'dawn',
      entries: [{ type: 'list', items: ['One', 'Two'] }] },
  ], itemGroup: [] },
  'items-base.json': { baseitem: [
    { name: 'Javelin', source: 'XPHB', type: 'M|XPHB', dmg1: '1d6', dmgType: 'P', property: ['T|XPHB'], range: '30/120' },
  ] },
  'magicvariants.json': { magicvariant: [
    { name: '+1 Weapon', type: 'GV|DMG', requires: [{ weapon: true }],
      inherits: { namePrefix: '+1 ', source: 'XDMG', rarity: 'uncommon', bonusWeapon: '+1', entries: ['You have a {=bonusWeapon} bonus.'] } },
  ] },
  'books.json': { book: [{ id: 'XDMG', name: "The Treasure Vault (2024)", published: '2024-11-12' }, { id: 'HBK', name: "The Homebrew Grimoire" },
    { id: 'XPHB', name: 'Core Rules (2024)', published: '2024-09-17' }] },
  'adventures.json': { adventure: [] },
};
const fakeFetch = async (url) => {
  const f = FILES[url.split('/').pop()];
  return f ? { ok: true, text: async () => JSON.stringify(f) } : { ok: false, status: 404, text: async () => '' };
};

let ldb, app, broadcasts;
beforeEach(() => {
  ldb = openCampaignDb(':memory:');
  broadcasts = [];
  app = express();
  app.use(express.json({ limit: '10mb' }));
  registerBookItems(app, {
    ldb, genId: () => crypto.randomUUID(),
    masterAuth: req => req.headers['x-test-role'] === 'dm',
    sessionAuth: req => ['dm', 'player'].includes(req.headers['x-test-role']),
    broadcast: (event, payload) => broadcasts.push({ event, payload }),
    itemSource: {
      listItemBooks: () => S.listItemBooks(fakeFetch),
      fetchItemBooks: codes => S.fetchItemBooks(codes, fakeFetch),
      parseHomebrew: file => S.parseHomebrew(file, fakeFetch),
    },
  });
});

const dm = r => r.set('X-Test-Role', 'dm');
const importXDMG = () => dm(request(app).post('/api/book-items/import-books')).send({ books: ['XDMG'] });
const search = async (qs = '') => (await dm(request(app).get(`/api/book-items${qs}`))).body;

describe('5etools books', () => {
  it('is the DM\'s alone', async () => {
    expect((await request(app).get('/api/book-items/books')).status).toBe(401);
    expect((await request(app).post('/api/book-items/import-books').send({ books: ['XDMG'] })).status).toBe(401);
    expect((await request(app).get('/api/book-items')).status).toBe(401);
  });

  it('lists every book with items, with all and magic counts and the release date', async () => {
    const r = await dm(request(app).get('/api/book-items/books'));
    expect(r.body).toEqual([
      { code: 'XDMG', name: "The Treasure Vault (2024)", count: 4, magic: 4, published: '2024-11-12' },
      { code: 'XPHB', name: 'Core Rules (2024)', count: 2, magic: 0, published: '2024-09-17' },   // Rope + the base Javelin
      { code: 'HBK', name: "The Homebrew Grimoire", count: 1, magic: 1, published: '' },
    ]);
  });

  it('imports mundane gear and plain base weapons too, as rarity "mundane"', async () => {
    const r = await dm(request(app).post('/api/book-items/import-books')).send({ books: ['XPHB'] });
    expect(r.body).toMatchObject({ imported: 2, updated: 0, books: [{ code: 'XPHB', name: 'Core Rules (2024)', count: 2 }] });
    expect((await search('?rarity=mundane')).rows.map(i => [i.name, i.kind])).toEqual([['Javelin', 'weapon'], ['Rope', 'other']]);
    const id = (await search('?q=javelin')).rows[0].id;
    const f = (await dm(request(app).get(`/api/book-items/${id}`))).body.fields;
    expect(f).toMatchObject({ name: 'Javelin', itemType: 'weapon', weaponDmg: '1d6 piercing', weaponAtk: '', weaponProperties: ['Thrown', 'Range'] });
    expect(f.description).toBe('Weapon');                 // no ", none" rarity
  });

  it('imports a book\'s magic items and generic variants', async () => {
    const r = await importXDMG();
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ imported: 4, updated: 0 });
    expect((await search()).rows.map(i => i.name)).toEqual(['+1 Weapon', 'Cloak of Protection', 'Javelin of Lightning', 'Potion of Healing']);
    expect(broadcasts.some(b => b.event === 'bookItems')).toBe(true);
    expect((await dm(request(app).get('/api/book-items/sources'))).body)
      .toEqual([{ source: 'XDMG', bookName: "The Treasure Vault (2024)", origin: '5etools', count: 4 }]);
  });

  it('a second import updates in place', async () => {
    await importXDMG();
    const before = (await search()).rows.map(i => i.id);
    const r = await importXDMG();
    expect(r.body).toMatchObject({ imported: 0, updated: 4 });
    expect((await search()).rows.map(i => i.id)).toEqual(before);
  });

  it('refuses an unknown book', async () => {
    const r = await dm(request(app).post('/api/book-items/import-books')).send({ books: ['NOPE'] });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Unknown book: NOPE/);
  });

  it('searches by name, rarity and kind', async () => {
    await importXDMG();
    expect((await search('?q=cloak')).rows.map(i => i.name)).toEqual(['Cloak of Protection']);
    expect((await search('?rarity=common')).rows.map(i => i.name)).toEqual(['Potion of Healing']);
    expect((await search('?kind=weapon')).rows.map(i => i.name)).toEqual(['+1 Weapon', 'Javelin of Lightning']);
  });
});

describe('treasury fields and copies', () => {
  it('maps a magic weapon with its base item', async () => {
    await importXDMG();
    const id = (await search('?q=javelin')).rows[0].id;
    const r = await dm(request(app).get(`/api/book-items/${id}`));
    expect(r.body.fields).toMatchObject({ name: 'Javelin of Lightning', itemType: 'weapon', weaponDmg: '1d6 piercing', weaponProperties: ['Thrown', 'Range'] });
    expect(r.body.fields.description).toBe('Weapon (javelin), uncommon\n\nIt deals 4d6 Lightning damage. DC 13 Dexterity save.');
  });

  it('copies an item into a pile as a hidden, ordinary treasury item', async () => {
    await importXDMG();
    const id = (await search('?q=cloak')).rows[0].id;
    const r = await dm(request(app).post(`/api/book-items/${id}/copy`)).send({ tag: 'Dragon hoard' });
    expect(r.status).toBe(200);
    const t = ldb.getTreasuryItem(r.body.id);
    expect(t).toMatchObject({ name: 'Cloak of Protection', tag: 'Dragon hoard', mode: 'hidden', itemType: 'wondrous', acBonus: 1 });
    expect(!!t.requiresAttunement).toBe(true);
    expect(t.description).toContain('You gain a +1 bonus to Armor Class');
    expect(broadcasts.some(b => b.event === 'treasury' && b.payload.action === 'created')).toBe(true);
  });

  it('removing a book leaves copies in piles alone', async () => {
    await importXDMG();
    const id = (await search('?q=potion')).rows[0].id;
    const copy = (await dm(request(app).post(`/api/book-items/${id}/copy`)).send({ tag: '' })).body.id;
    const r = await dm(request(app).delete('/api/book-items/books/XDMG'));
    expect(r.body).toEqual({ ok: true, removed: 4 });
    expect((await search()).total).toBe(0);
    expect(ldb.getTreasuryItem(copy).valueCp).toBe(5000);
    expect((await dm(request(app).get(`/api/book-items/${id}`))).status).toBe(404);
  });
});

describe('homebrew upload', () => {
  const BREW = {
    _meta: { sources: [{ json: 'MyBrew', full: 'My Homebrew Book' }] },
    item: [
      { name: 'Shard Blade', source: 'MyBrew', rarity: 'rare', baseItem: 'javelin|xphb', bonusWeapon: '+2', entries: ['Sharp.'] },
      { name: 'Copied Cloak', source: 'MyBrew', _copy: { name: 'Cloak of Protection', source: 'XDMG' } },
      { name: 'Plain Spoon', source: 'MyBrew', rarity: 'none', entries: ['A spoon.'] },
    ],
  };

  it('imports every item, resolving base items and copies from the core data', async () => {
    const r = await dm(request(app).post('/api/book-items/upload')).send({ file: BREW });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ imported: 3, updated: 0, skipped: 0, books: [{ code: 'MyBrew', name: 'My Homebrew Book', count: 3 }] });
    const rows = (await search('?source=MyBrew')).rows;
    expect(rows.map(i => [i.name, i.rarity])).toEqual([['Copied Cloak', 'uncommon'], ['Plain Spoon', 'mundane'], ['Shard Blade', 'rare']]);
    rows.splice(1, 1);
    const blade = (await dm(request(app).get(`/api/book-items/${rows[1].id}`))).body.fields;
    expect(blade).toMatchObject({ itemType: 'weapon', weaponAtk: '2', weaponDmg: '1d6 piercing' });
    const cloak = (await dm(request(app).get(`/api/book-items/${rows[0].id}`))).body.fields;
    expect(cloak).toMatchObject({ itemType: 'wondrous', acBonus: 1, requiresAttunement: true });
    expect((await dm(request(app).get('/api/book-items/sources'))).body[0]).toMatchObject({ source: 'MyBrew', origin: 'upload', count: 3 });
  });

  it('refuses a file with no items, and a non-file', async () => {
    const none = await dm(request(app).post('/api/book-items/upload')).send({ file: { item: [{ source: 'X', rarity: 'none' }] } });
    expect(none.status).toBe(400);
    expect(none.body.error).toMatch(/No items/);
    expect((await dm(request(app).post('/api/book-items/upload')).send({ file: [1, 2] })).status).toBe(400);
    expect((await request(app).post('/api/book-items/upload').send({ file: BREW })).status).toBe(401);
  });
});

describe('Unearthed Arcana playtest documents', () => {
  // A made-up playtest folder in the homebrew layout; no real playtest data.
  const UA_URL = 'https://ua.test/repo';
  const DOC = 'collection/Playtest 2025 - Odd Gear.json';
  const LONG = 'XUA2025SomeVeryLongPlaytestTitle';          // 32 characters, like the real ones
  const UA = {
    [`${UA_URL}/_generated/index-sources.json`]: { XUA2025OddGear: DOC, [LONG]: 'subclass/Playtest 2025 - Long.json' },
    [`${UA_URL}/_generated/index-meta.json`]: { 'Playtest 2025 - Odd Gear.json': { n: ['Playtest 2025: Odd Gear'], e: 1 }, 'Playtest 2025 - Long.json': { n: ['Playtest 2025: Long'], e: 1 } },
    [`${UA_URL}/_generated/index-timestamps.json`]: { [DOC]: { p: 1750000000 }, 'subclass/Playtest 2025 - Long.json': { p: 1760000000 } },
    [`${UA_URL}/_generated/index-props.json`]: { item: { [DOC]: 'collection' }, subclass: { 'subclass/Playtest 2025 - Long.json': 'subclass' }, feat: { 'subclass/Playtest 2025 - Long.json': 'subclass' } },
    [`${UA_URL}/collection/Playtest%202025%20-%20Odd%20Gear.json`]: { item: [
      { name: 'Odd Lantern', source: 'XUA2025OddGear', rarity: 'uncommon', wondrous: true, entries: ['It glows oddly.'] },
      { name: 'Odd Rope', source: 'XUA2025OddGear', rarity: 'none', type: 'G', entries: ['Knots itself.'] },
    ] },
  };
  const uaFetch = async url => {
    if (UA[url]) return { ok: true, text: async () => JSON.stringify(UA[url]) };
    return fakeFetch(url);
  };
  const withUa = async fn => {
    const saved = process.env.BOOK_UA_URL;
    process.env.BOOK_UA_URL = UA_URL;
    try { await fn(); } finally { if (saved === undefined) delete process.env.BOOK_UA_URL; else process.env.BOOK_UA_URL = saved; }
  };
  const uaApp = () => {
    const a = express();
    a.use(express.json());
    registerBookItems(a, {
      ldb, genId: () => crypto.randomUUID(), masterAuth: req => req.headers['x-test-role'] === 'dm', broadcast: () => {},
      itemSource: {
        listItemBooks: () => S.listItemBooks(uaFetch), listUaOffered: () => S.listUaOffered(uaFetch),
        fetchItemBooks: codes => S.fetchItemBooks(codes, uaFetch), parseHomebrew: f => S.parseHomebrew(f, uaFetch),
      },
    });
    return a;
  };

  it('lists every playtest document after the books, dated; one without items says why', () => withUa(async () => {
    const r = await dm(request(uaApp()).get('/api/book-items/books'));
    expect(r.body.slice(-2)).toEqual([
      { code: 'XUA2025OddGear', name: 'Playtest 2025: Odd Gear', kind: 'ua', published: '2025-06-15' },
      { code: LONG, name: 'Playtest 2025: Long', kind: 'ua', published: '2025-10-09', note: 'No items in it: holds subclasses, feats' },
    ]);
  }));

  it('imports a playtest document\'s items, magic and mundane, under its code', () => withUa(async () => {
    const r = await dm(request(uaApp()).post('/api/book-items/import-books')).send({ books: ['XUA2025OddGear'] });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ imported: 2, books: [{ code: 'XUA2025OddGear', name: 'Playtest 2025: Odd Gear', count: 2, kind: 'ua' }] });
    expect((await search('?source=XUA2025OddGear')).rows.map(i => [i.name, i.rarity])).toEqual([['Odd Lantern', 'uncommon'], ['Odd Rope', 'mundane']]);
  }));

  it('refuses a playtest document that holds no items', () => withUa(async () => {
    const r = await dm(request(uaApp()).post('/api/book-items/import-books')).send({ books: [LONG] });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Unknown book/);
  }));
});

describe('players: mundane items only', () => {
  const player = r => r.set('X-Test-Role', 'player');
  const importBoth = () => dm(request(app).post('/api/book-items/import-books')).send({ books: ['XDMG', 'XPHB'] });

  it('lists only mundane items to a signed-in player, never magic ones', async () => {
    await importBoth();
    const r = await player(request(app).get('/api/book-items/mundane'));
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ total: 2, rows: [
      expect.objectContaining({ name: 'Javelin', source: 'XPHB', kind: 'weapon' }),
      expect.objectContaining({ name: 'Rope', source: 'XPHB', kind: 'other' }),
    ] });
    expect(r.body.rows[0].rarity).toBeUndefined();
    expect((await player(request(app).get('/api/book-items/mundane?q=rope'))).body.rows.map(i => i.name)).toEqual(['Rope']);
    // A search for a magic item finds nothing.
    expect((await player(request(app).get('/api/book-items/mundane?q=cloak'))).body.total).toBe(0);
  });

  it('gives a player the fields of a mundane item, and refuses a magic one', async () => {
    await importBoth();
    const jav = (await player(request(app).get('/api/book-items/mundane?q=javelin'))).body.rows[0];
    const r = await player(request(app).get(`/api/book-items/mundane/${jav.id}`));
    expect(r.status).toBe(200);
    expect(r.body.fields).toMatchObject({ name: 'Javelin', itemType: 'weapon', weaponDmg: '1d6 piercing' });
    const cloak = (await search('?q=cloak')).rows[0];
    expect((await player(request(app).get(`/api/book-items/mundane/${cloak.id}`))).status).toBe(404);
    // The DM-only routes stay DM-only.
    expect((await player(request(app).get(`/api/book-items/${cloak.id}`))).status).toBe(401);
    expect((await player(request(app).get('/api/book-items'))).status).toBe(401);
  });

  it('is for signed-in users only', async () => {
    expect((await request(app).get('/api/book-items/mundane')).status).toBe(401);
    expect((await request(app).get('/api/book-items/mundane/x')).status).toBe(401);
  });
});
