// Written by Irmak Hakman — 2026-12-12 17:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * HTTP integration tests for /api/characters endpoints.
 * Uses supertest + the real Express app wired to an in-memory SQLite database.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

// Attach the DM master-password header.
const dm = (agent) => agent.set('X-Master-Password', TEST_MASTER_PW);

// ── helpers ───────────────────────────────────────────────────────────────────
function seedChar(ldb, hashPassword, overrides = {}) {
  const id = `char-${Math.random().toString(36).slice(2)}`;
  const passwordHash = overrides.password ? hashPassword(overrides.password) : '';
  ldb.createCharacter(id, {
    name:         overrides.name     ?? 'Test Hero',
    dataJson:     overrides.dataJson ?? '{}',
    charType:     overrides.charType ?? 'pc',
    passwordHash,
    createdAt:    new Date().toISOString(),
  });
  return { id, password: overrides.password || null };
}

// ── GET /api/characters ───────────────────────────────────────────────────────
describe('GET /api/characters', () => {
  it('returns 200 and an empty array when no characters exist', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/characters');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns all characters sorted by name', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Zara',  charType: 'pc', createdAt: new Date().toISOString() });
    ldb.createCharacter('c2', { name: 'Aria',  charType: 'pc', createdAt: new Date().toISOString() });
    ldb.createCharacter('c3', { name: 'Mira',  charType: 'npc', createdAt: new Date().toISOString() });

    const res = await request(app).get('/api/characters');
    expect(res.status).toBe(200);
    expect(res.body.map(c => c.name)).toEqual(['Aria', 'Mira', 'Zara']);
  });

  it('returns has_password: true for password-protected characters', async () => {
    const { app, ldb } = makeApp();
    // Directly seed with a non-empty hash to mark as password-protected
    ldb.createCharacter('c1', { name: 'Locked', passwordHash: 'fakehash', createdAt: new Date().toISOString() });
    const res = await request(app).get('/api/characters');
    expect(res.body[0].has_password).toBe(true);
  });

  it('includes char_type in response', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Bob', charType: 'npc', createdAt: new Date().toISOString() });
    const res = await request(app).get('/api/characters');
    expect(res.body[0].char_type).toBe('npc');
  });
});

// ── POST /api/characters ──────────────────────────────────────────────────────
describe('POST /api/characters', () => {
  // Creating a character is DM-only since v233. It used to be the one write on a
  // character that asked for nothing, so anyone who could reach the server could
  // add characters to any campaign.
  it('refuses to create a character without a credential', async () => {
    const { app, ldb } = makeApp();
    const res = await request(app).post('/api/characters').send({ name: 'Intruder' });
    expect(res.status).toBe(401);
    expect(ldb.listCharacters().some(c => c.name === 'Intruder')).toBe(false);
  });

  it('refuses to create a character for a player session', async () => {
    const { app, ldb, hashPassword } = makeApp();
    const mine = seedChar(ldb, hashPassword, { name: 'Mine', password: 'secret' });
    const res = await request(app).post('/api/characters')
      .set('X-Character-Id', mine.id)
      .set('X-Character-Password', 'secret')
      .send({ name: 'Smuggled' });
    expect(res.status).toBe(401);
    expect(ldb.listCharacters().some(c => c.name === 'Smuggled')).toBe(false);
  });

  it('creates a PC character and returns its id and name', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).post('/api/characters')).send({ name: 'Aria' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Aria');
    expect(res.body.id).toBeDefined();
    expect(res.body.char_type).toBe('pc');
    expect(res.body.has_password).toBe(false);
  });

  it('creates an NPC character when char_type is npc', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).post('/api/characters')).send({ name: 'Innkeeper', char_type: 'npc' });
    expect(res.status).toBe(200);
    expect(res.body.char_type).toBe('npc');
  });

  it('returns 400 when name is missing', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).post('/api/characters')).send({});
    expect(res.status).toBe(400);
  });

  it('returns 400 when name is only whitespace', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).post('/api/characters')).send({ name: '   ' });
    expect(res.status).toBe(400);
  });

  it('creates a password-protected character when password is supplied', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).post('/api/characters')).send({ name: 'Rogue', password: 'secret' });
    expect(res.status).toBe(200);
    expect(res.body.has_password).toBe(true);
  });

  it('persists the character in the database', async () => {
    const { app, ldb } = makeApp();
    const res = await dm(request(app).post('/api/characters')).send({ name: 'Druid' });
    expect(ldb.getCharacter(res.body.id)).not.toBeNull();
  });
});

// ── GET /api/characters/:id ───────────────────────────────────────────────────
describe('GET /api/characters/:id', () => {
  it('returns 200 and character data for an open character', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Aria', dataJson: '{"str":"16"}', createdAt: new Date().toISOString() });
    const res = await request(app).get('/api/characters/c1');
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Aria');
    expect(res.body.data.str).toBe('16');
  });

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/characters/no-such-id');
    expect(res.status).toBe(404);
  });

  it('returns 401 for a locked character without a password header', async () => {
    const { app, ldb } = makeApp();
    const { hashPassword } = (await import('../helpers/test-app.js'));
    ldb.createCharacter('c1', { name: 'Rogue', passwordHash: 'x:y', createdAt: new Date().toISOString() });
    const res = await request(app).get('/api/characters/c1');
    expect(res.status).toBe(401);
    expect(res.body.locked).toBe(true);
  });

  it('returns 200 when the correct character password is supplied', async () => {
    const { app, ldb } = makeApp();
    // Create via API so password is properly hashed
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Rogue', password: 'mypassword' });
    const id = createRes.body.id;
    const res = await request(app)
      .get(`/api/characters/${id}`)
      .set('X-Character-Password', 'mypassword');
    expect(res.status).toBe(200);
  });

  it('returns 200 when the master password is used instead of the character password', async () => {
    const { app } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Wizard', password: 'charpass' });
    const id = createRes.body.id;
    const res = await request(app)
      .get(`/api/characters/${id}`)
      .set('X-Character-Password', TEST_MASTER_PW);
    expect(res.status).toBe(200);
  });

  it('returns 401 when the wrong password is supplied', async () => {
    const { app } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Bard', password: 'correct' });
    const id = createRes.body.id;
    const res = await request(app)
      .get(`/api/characters/${id}`)
      .set('X-Character-Password', 'wrong');
    expect(res.status).toBe(401);
  });
});

// ── PUT /api/characters/:id ───────────────────────────────────────────────────
describe('PUT /api/characters/:id', () => {
  it('updates name and data for an open character', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Old Name', dataJson: '{}', createdAt: new Date().toISOString() });
    const res = await request(app).put('/api/characters/c1').send({ data: { name: 'New Name', str: '18' } });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('New Name');
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    expect(stored.str).toBe('18');
  });

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await request(app).put('/api/characters/ghost').send({ data: { name: 'X' } });
    expect(res.status).toBe(404);
  });

  it('returns 400 when data field is missing', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', createdAt: new Date().toISOString() });
    const res = await request(app).put('/api/characters/c1').send({});
    expect(res.status).toBe(400);
  });

  it('syncs HP, speed and AC to linked table tokens on update', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Fighter', dataJson: '{}', createdAt: new Date().toISOString() });
    ldb.createTableToken('tok-1', { name: 'Fighter', linkedId: 'c1', hpCurrent: 10, hpMax: 10, ac: 12 });

    await request(app).put('/api/characters/c1').send({
      data: { name: 'Fighter', hpcur: '25', hpmax: '30', hptemp: '0', 'speed-base': '40', ac: '18' }
    });

    const tok = ldb.getTableToken('tok-1');
    expect(tok.hpCurrent).toBe(25);
    expect(tok.hpMax).toBe(30);
    expect(tok.speed).toBe(40);
    expect(tok.ac).toBe(18);
  });

  it('leaves token AC untouched when the character has no AC value', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Rogue', dataJson: '{}', createdAt: new Date().toISOString() });
    ldb.createTableToken('tok-1', { name: 'Rogue', linkedId: 'c1', hpCurrent: 8, hpMax: 8, ac: 15 });

    await request(app).put('/api/characters/c1').send({
      data: { name: 'Rogue', hpcur: '8', hpmax: '8', hptemp: '0', 'speed-base': '30' }
    });

    const tok = ldb.getTableToken('tok-1');
    expect(tok.ac).toBe(15); // unchanged — no AC in the payload
  });

  it('replaces an out-of-date AC in a whole-sheet save with the worked-out one', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Rogue', dataJson: '{}', createdAt: new Date().toISOString() });
    ldb.createTableToken('tok-1', { name: 'Rogue', linkedId: 'c1', hpCurrent: 8, hpMax: 8, ac: 10 });
    // Character Creator sends the whole sheet with the AC it read earlier.
    await request(app).put('/api/characters/c1').send({
      data: { name: 'Rogue', dex: '18', ac: '10', hpcur: '8', hpmax: '8' }
    });
    expect(String(JSON.parse(ldb.getCharacter('c1').dataJson).ac)).toBe('14');
    expect(ldb.getTableToken('tok-1').ac).toBe(14);
  });

  it('requires correct password for a locked character', async () => {
    const { app } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Paladin', password: 'holy' });
    const id = createRes.body.id;

    // Without password
    const res1 = await request(app).put(`/api/characters/${id}`).send({ data: { name: 'Paladin' } });
    expect(res1.status).toBe(401);

    // With correct password
    const res2 = await request(app)
      .put(`/api/characters/${id}`)
      .set('X-Character-Password', 'holy')
      .send({ data: { name: 'Paladin Renamed' } });
    expect(res2.status).toBe(200);
  });
});

// ── PATCH /api/characters/:id (partial merge) ─────────────────────────────────
describe('PATCH /api/characters/:id', () => {
  it('merges patch keys into existing data without touching other keys', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', dataJson: JSON.stringify({ name: 'Hero', str: '10', notes: 'orig' }), createdAt: new Date().toISOString() });
    const res = await request(app).patch('/api/characters/c1').send({ patch: { str: '18' } });
    expect(res.status).toBe(200);
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    expect(stored.str).toBe('18');   // changed
    expect(stored.notes).toBe('orig'); // untouched
    expect(stored.name).toBe('Hero');
  });

  it('two patches to different keys do not clobber each other (the core fix)', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', dataJson: JSON.stringify({ name: 'Hero', hpcur: '10', notes: 'a' }), createdAt: new Date().toISOString() });
    // Person A changes HP
    await request(app).patch('/api/characters/c1').send({ patch: { hpcur: '5' } });
    // Person B (who never saw A's change) changes a note
    await request(app).patch('/api/characters/c1').send({ patch: { notes: 'b' } });
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    expect(stored.hpcur).toBe('5'); // A's change survives
    expect(stored.notes).toBe('b'); // B's change survives
  });

  it('broadcasts the changed keys so other clients can apply just those fields', async () => {
    const { app, ldb, broadcasts } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', dataJson: '{}', createdAt: new Date().toISOString() });
    await request(app).patch('/api/characters/c1').send({ patch: { str: '14', dex: '12' } });
    const charBroadcast = broadcasts.find(b => b.channel === 'characters');
    expect(charBroadcast).toBeDefined();
    expect(charBroadcast.payload.id).toBe('c1');
    // The sent keys, plus any worked-out value they changed (v366).
    expect(charBroadcast.payload.keys).toEqual(expect.arrayContaining(['dex', 'str']));
    expect(charBroadcast.payload.keys).toContain('save-str');
  });

  it('syncs linked tokens when the patch touches HP/AC/speed', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Fighter', dataJson: JSON.stringify({ name: 'Fighter' }), createdAt: new Date().toISOString() });
    ldb.createTableToken('tok-1', { name: 'Fighter', linkedId: 'c1', hpCurrent: 10, hpMax: 10, ac: 12 });
    await request(app).patch('/api/characters/c1').send({ patch: { hpcur: '7', hpmax: '12', ac: '16' } });
    const tok = ldb.getTableToken('tok-1');
    expect(tok.hpCurrent).toBe(7);
    expect(tok.hpMax).toBe(12);
    expect(tok.ac).toBe(16);
  });

  it('does not broadcast token-updated when the patch has no sync-relevant keys', async () => {
    const { app, ldb, broadcasts } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', dataJson: '{}', createdAt: new Date().toISOString() });
    ldb.createTableToken('tok-1', { name: 'Hero', linkedId: 'c1', hpCurrent: 10, hpMax: 10 });
    await request(app).patch('/api/characters/c1').send({ patch: { notes: 'just a note' } });
    expect(broadcasts.find(b => b.channel === 'table')).toBeUndefined();
  });

  // Worked-out values (request 3, v366). A DEX or item change from outside the
  // sheet page (Character Creator, an API PATCH) used to leave the stored AC,
  // initiative, saves and skills at their old values, and the table token with them.
  it('works out AC, initiative, saves and skills again when only DEX is patched', async () => {
    const { app, ldb, broadcasts } = makeApp();
    ldb.createCharacter('c1', { name: 'Rogue', createdAt: new Date().toISOString(),
      dataJson: JSON.stringify({ name: 'Rogue', dex: '10', profbonus: '2', 'save-prof-dex': true, 'sk-prof-15': true,
        ac: '10', init: '+0', 'save-dex': '+2', 'sk-15': '+2' }) });
    ldb.createTableToken('tok-1', { name: 'Rogue', linkedId: 'c1', hpCurrent: 8, hpMax: 8, ac: 10 });
    await request(app).patch('/api/characters/c1').send({ patch: { dex: '16' } });
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    expect(String(stored.ac)).toBe('13');
    expect(stored.init).toBe('+3');
    expect(stored['save-dex']).toBe('+5');
    expect(stored['sk-15']).toBe('+5');                 // Sleight of Hand (DEX, proficient)
    expect(ldb.getTableToken('tok-1').ac).toBe(13);
    const keys = broadcasts.find(b => b.channel === 'characters').payload.keys;
    expect(keys).toEqual(expect.arrayContaining(['dex', 'ac', 'init', 'save-dex', 'sk-15']));
  });

  it('adds the Alert feat to initiative: Proficiency Bonus (2024), or +5 when the line says 2014', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Scout', createdAt: new Date().toISOString(),
      dataJson: JSON.stringify({ name: 'Scout', dex: '14', profbonus: '3', init: '+2' }) });
    await request(app).patch('/api/characters/c1').send({ patch: { feats: 'Tough\nAlert (Origin)' } });
    expect(JSON.parse(ldb.getCharacter('c1').dataJson).init).toBe('+5');     // DEX +2, Alert +3
    await request(app).patch('/api/characters/c1').send({ patch: { feats: 'Alert (PHB 2014)' } });
    expect(JSON.parse(ldb.getCharacter('c1').dataJson).init).toBe('+7');     // DEX +2, Alert +5
    await request(app).patch('/api/characters/c1').send({ patch: { feats: 'Tough' } });
    expect(JSON.parse(ldb.getCharacter('c1').dataJson).init).toBe('+2');
  });

  it('works out AC again when armor is equipped through an _items patch', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Fighter', createdAt: new Date().toISOString(),
      dataJson: JSON.stringify({ name: 'Fighter', dex: '14', ac: '12' }) });
    ldb.createTableToken('tok-1', { name: 'Fighter', linkedId: 'c1', hpCurrent: 10, hpMax: 10, ac: 12 });
    const items = [{ id: 1, name: 'Chain Mail', itemType: 'armor', armorType: 'heavy', acBase: 16, equipped: true }];
    await request(app).patch('/api/characters/c1').send({ patch: { _items: JSON.stringify(items) } });
    expect(String(JSON.parse(ldb.getCharacter('c1').dataJson).ac)).toBe('16');
    expect(ldb.getTableToken('tok-1').ac).toBe(16);
  });

  it('keeps a worked-out value the patch sends itself (the sheet page is the author)', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', createdAt: new Date().toISOString(),
      dataJson: JSON.stringify({ name: 'Hero', dex: '10', ac: '10' }) });
    await request(app).patch('/api/characters/c1').send({ patch: { dex: '14', ac: '17' } });
    expect(String(JSON.parse(ldb.getCharacter('c1').dataJson).ac)).toBe('17');
  });

  // Attack rows linked to a weapon item follow STR / DEX / proficiency (v367).
  const longsword = { id: 1, name: 'Longsword', itemType: 'weapon', weaponAtk: '', weaponDmg: '1d8 slashing', weaponProperties: [] };
  const rapier    = { id: 2, name: 'Rapier', itemType: 'weapon', weaponAtk: '1', weaponDmg: '1d8 piercing', weaponProperties: ['Finesse'] };
  const seedFighter = (ldb, extra = {}) => ldb.createCharacter('c1', { name: 'Fighter', createdAt: new Date().toISOString(),
    dataJson: JSON.stringify({ name: 'Fighter', str: '10', dex: '10', level: '4', profbonus: '2',
      _items: JSON.stringify([longsword, rapier]),
      _weapons: JSON.stringify([['Longsword', '+2', '1d8 slashing', 'heavy', 1], ['Rapier', '+3', '1d8+1 piercing', '', 2],
                                ['Bite', '+9', '2d6', 'my own row', null]]),
      ...extra }) });
  const weaponsOf = (ldb) => JSON.parse(JSON.parse(ldb.getCharacter('c1').dataJson)._weapons);

  it('updates linked attack rows when STR changes', async () => {
    const { app, ldb, broadcasts } = makeApp();
    seedFighter(ldb);
    await request(app).patch('/api/characters/c1').send({ patch: { str: '16' } });
    const [sword, rap, bite] = weaponsOf(ldb);
    expect(sword).toEqual(['Longsword', '+5', '1d8+3 slashing', 'heavy', 1]);
    expect(rap.slice(1, 3)).toEqual(['+6', '1d8+4 piercing']);   // Finesse: best of STR/DEX, +1 magic
    expect(bite).toEqual(['Bite', '+9', '2d6', 'my own row', null]);   // not linked to an item: untouched
    expect(broadcasts.find(b => b.channel === 'characters').payload.keys).toContain('_weapons');
  });

  it('updates linked attack rows when the proficiency bonus changes', async () => {
    const { app, ldb } = makeApp();
    seedFighter(ldb);
    await request(app).patch('/api/characters/c1').send({ patch: { profbonus: '3' } });
    expect(weaponsOf(ldb)[0].slice(1, 3)).toEqual(['+3', '1d8 slashing']);
  });

  it('a level change sent without a proficiency bonus moves the bonus and the attacks', async () => {
    const { app, ldb, broadcasts } = makeApp();
    seedFighter(ldb);
    await request(app).patch('/api/characters/c1').send({ patch: { level: '5' } });
    expect(String(JSON.parse(ldb.getCharacter('c1').dataJson).profbonus)).toBe('3');
    expect(weaponsOf(ldb)[0][1]).toBe('+3');
    expect(broadcasts.find(b => b.channel === 'characters').payload.keys).toContain('profbonus');
  });

  it('keeps attack rows the patch sends itself', async () => {
    const { app, ldb } = makeApp();
    seedFighter(ldb);
    const mine = [['Longsword', '+4', '1d8+2 slashing', 'heavy', 1]];
    await request(app).patch('/api/characters/c1').send({ patch: { str: '16', _weapons: JSON.stringify(mine) } });
    expect(weaponsOf(ldb)).toEqual(mine);
  });

  it('updates linked attack rows in a whole-sheet save', async () => {
    const { app, ldb } = makeApp();
    seedFighter(ldb);
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    await request(app).put('/api/characters/c1').send({ data: { ...stored, dex: '18' } });
    expect(weaponsOf(ldb)[1].slice(1, 3)).toEqual(['+7', '1d8+5 piercing']);
  });

  it('leaves a character without ability scores alone (blank NPC sheets)', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', createdAt: new Date().toISOString(), dataJson: JSON.stringify({ name: 'Hero' }) });
    await request(app).patch('/api/characters/c1').send({ patch: { notes: 'x' } });
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    expect(stored.ac).toBeUndefined();
    expect(stored.init).toBeUndefined();
  });

  it('returns 400 when patch is missing or not an object', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', dataJson: '{}', createdAt: new Date().toISOString() });
    expect((await request(app).patch('/api/characters/c1').send({})).status).toBe(400);
    expect((await request(app).patch('/api/characters/c1').send({ patch: [1, 2] })).status).toBe(400);
  });

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await request(app).patch('/api/characters/ghost').send({ patch: { str: '1' } });
    expect(res.status).toBe(404);
  });

  it('requires correct password for a locked character', async () => {
    const { app } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Paladin', password: 'holy' });
    const id = createRes.body.id;
    const res1 = await request(app).patch(`/api/characters/${id}`).send({ patch: { str: '1' } });
    expect(res1.status).toBe(401);
    const res2 = await request(app).patch(`/api/characters/${id}`).set('X-Character-Password', 'holy').send({ patch: { str: '1' } });
    expect(res2.status).toBe(200);
  });
});

// ── PUT /api/characters/:id/password ─────────────────────────────────────────
describe('PUT /api/characters/:id/password', () => {
  it('refuses a first password without the setup ticket the login form hands out', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Monk', createdAt: new Date().toISOString() });
    const res = await request(app).put('/api/characters/c1/password')
      .send({ new_password: 'newpass' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('SETUP_TICKET');
    expect(ldb.getCharacter('c1').passwordHash || '').toBe('');
  });

  it('sets a first password with the setup ticket and returns a session', async () => {
    const { app, ldb, setupTickets, sessions } = makeApp();
    ldb.createCharacter('c1', { name: 'Monk', createdAt: new Date().toISOString() });
    const setupTicket = setupTickets.issue('', 'c1');
    const res = await request(app).put('/api/characters/c1/password')
      .send({ new_password: 'newpass', setupTicket });
    expect(res.status).toBe(200);
    expect(res.body.has_password).toBe(true);
    expect(ldb.getCharacter('c1').passwordHash).not.toBe('');
    expect(res.body.token).toMatch(/^rpgs_/);
    expect(sessions.resolve(res.body.token)).toMatchObject({ role: 'character', charId: 'c1' });
  });

  it('accepts a setup ticket once, and only for the character it was issued to', async () => {
    const { app, ldb, setupTickets } = makeApp();
    ldb.createCharacter('c1', { name: 'Monk', createdAt: new Date().toISOString() });
    ldb.createCharacter('c2', { name: 'Nun',  createdAt: new Date().toISOString() });
    const ticket = setupTickets.issue('', 'c1');
    const wrongChar = await request(app).put('/api/characters/c2/password').send({ new_password: 'x1', setupTicket: ticket });
    expect(wrongChar.status).toBe(403);
    // The mismatched attempt spent it.
    const again = await request(app).put('/api/characters/c1/password').send({ new_password: 'x1', setupTicket: ticket });
    expect(again.status).toBe(403);
  });

  it('lets a DM session set a first password without a ticket', async () => {
    const { app, ldb, sessions } = makeApp();
    ldb.createCharacter('c1', { name: 'Monk', createdAt: new Date().toISOString() });
    const { token } = sessions.create({ campaignId: '', role: 'dm' });
    const res = await request(app).put('/api/characters/c1/password')
      .set('X-Master-Password', token).send({ new_password: 'newpass' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeUndefined();   // the DM keeps their own session
  });

  it("ends the character's other sessions but keeps the caller's", async () => {
    const { app, ldb, sessions, hashPassword } = makeApp();
    ldb.createCharacter('c1', { name: 'Monk', passwordHash: hashPassword('old'), createdAt: new Date().toISOString() });
    const mine  = sessions.create({ campaignId: '', role: 'character', charId: 'c1' });
    const other = sessions.create({ campaignId: '', role: 'character', charId: 'c1' });
    const res = await request(app).put('/api/characters/c1/password')
      .set('X-Character-Password', mine.token)
      .send({ current_password: 'old', new_password: 'new' });
    expect(res.status).toBe(200);
    expect(sessions.resolve(mine.token)).not.toBeNull();
    expect(sessions.resolve(other.token)).toBeNull();
  });

  it('clears a password when new_password is empty', async () => {
    const { app } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Sorcerer', password: 'old' });
    const id = createRes.body.id;
    const res = await request(app).put(`/api/characters/${id}/password`)
      .set('X-Character-Password', 'old')
      .send({ current_password: 'old', new_password: '' });
    expect(res.status).toBe(200);
    expect(res.body.has_password).toBe(false);
  });

  it('returns 401 when current_password is wrong', async () => {
    const { app } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Ranger', password: 'correct' });
    const id = createRes.body.id;
    const res = await request(app).put(`/api/characters/${id}/password`)
      .send({ current_password: 'wrong', new_password: 'new' });
    expect(res.status).toBe(401);
  });

  it('master password bypasses current_password check', async () => {
    const { app } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Cleric', password: 'old' });
    const id = createRes.body.id;
    const res = await request(app).put(`/api/characters/${id}/password`)
      .set('X-Character-Password', TEST_MASTER_PW)
      .send({ current_password: TEST_MASTER_PW, new_password: 'changed' });
    expect(res.status).toBe(200);
  });

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await request(app).put('/api/characters/ghost/password').send({ new_password: 'x' });
    expect(res.status).toBe(404);
  });
});

// ── DELETE /api/characters/:id ────────────────────────────────────────────────
describe('DELETE /api/characters/:id', () => {
  it('deletes an open character', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Goblin NPC', createdAt: new Date().toISOString() });
    const res = await request(app).delete('/api/characters/c1');
    expect(res.status).toBe(200);
    expect(ldb.getCharacter('c1')).toBeNull();
  });

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await request(app).delete('/api/characters/ghost');
    expect(res.status).toBe(404);
  });

  it('returns 401 when deleting a locked character without a password', async () => {
    const { app } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Warlock', password: 'dark' });
    const res = await request(app).delete(`/api/characters/${createRes.body.id}`);
    expect(res.status).toBe(401);
  });

  it('deletes a locked character when the correct password is supplied', async () => {
    const { app, ldb } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Warlock', password: 'dark' });
    const id = createRes.body.id;
    const res = await request(app)
      .delete(`/api/characters/${id}`)
      .set('X-Character-Password', 'dark');
    expect(res.status).toBe(200);
    expect(ldb.getCharacter(id)).toBeNull();
  });

  it('deletes a locked character when master password is supplied', async () => {
    const { app, ldb } = makeApp();
    const createRes = await dm(request(app).post('/api/characters')).send({ name: 'Necromancer', password: 'bones' });
    const id = createRes.body.id;
    const res = await request(app)
      .delete(`/api/characters/${id}`)
      .set('X-Character-Password', TEST_MASTER_PW);
    expect(res.status).toBe(200);
    expect(ldb.getCharacter(id)).toBeNull();
  });
});

// ── GET /api/characters/:id/qroll ────────────────────────────────────────────
describe('GET /api/characters/:id/qroll', () => {
  // A login to the campaign is needed since v240 — any login, since the table
  // shows other characters' quick rolls too.
  it('refuses a caller who is not logged in', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Aria', dataJson: JSON.stringify({ ac: '15' }), createdAt: new Date().toISOString() });
    const res = await request(app).get('/api/characters/c1/qroll');
    expect(res.status).toBe(401);
    expect(res.body.data).toBeUndefined();
  });

  it('lets a player read the quick rolls of another character', async () => {
    const { app, ldb, hashPassword } = makeApp();
    ldb.createCharacter('c1', { name: 'Aria', dataJson: JSON.stringify({ ac: '15' }), createdAt: new Date().toISOString() });
    ldb.createCharacter('c2', { name: 'Brom', passwordHash: hashPassword('pw2'), createdAt: new Date().toISOString() });
    const res = await request(app).get('/api/characters/c1/qroll').set('X-Character-Password', 'pw2');
    expect(res.status).toBe(200);
    expect(res.body.data.ac).toBe('15');
  });

  // The table's Features tab reads these through qroll for a player (v401).
  it('includes the Features tab cards and species', async () => {
    const { app, ldb, hashPassword } = makeApp();
    const sheet = { species: 'Dwarf', features: 'Rage', feats: 'Alert', traits: 'Darkvision' };
    ldb.createCharacter('c1', { name: 'Aria', passwordHash: hashPassword('pw1'), dataJson: JSON.stringify(sheet), createdAt: new Date().toISOString() });
    const res = await request(app).get('/api/characters/c1/qroll').set('X-Character-Password', 'pw1');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject(sheet);
  });

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).get('/api/characters/ghost/qroll'));
    expect(res.status).toBe(404);
  });

  it('returns only whitelisted keys from dataJson', async () => {
    const { app, ldb } = makeApp();
    const data = {
      'sk-0': '+3',         // skill — included
      'sk-17': '+1',        // skill — included
      'save-str': '+2',     // save — included
      'init': '+4',         // extra — included
      'ac': '15',           // extra — included
      'secretField': 'yes', // not whitelisted — excluded
    };
    ldb.createCharacter('c1', { name: 'Aria', dataJson: JSON.stringify(data), createdAt: new Date().toISOString() });
    const res = await dm(request(app).get('/api/characters/c1/qroll'));
    expect(res.status).toBe(200);
    expect(res.body.data['sk-0']).toBe('+3');
    expect(res.body.data['save-str']).toBe('+2');
    expect(res.body.data['init']).toBe('+4');
    expect(res.body.data['ac']).toBe('15');
    expect(res.body.data['secretField']).toBeUndefined();
  });

  it('includes all 18 skill keys when present', async () => {
    const { app, ldb } = makeApp();
    const data = {};
    for (let i = 0; i < 18; i++) data[`sk-${i}`] = `+${i}`;
    ldb.createCharacter('c1', { name: 'Hero', dataJson: JSON.stringify(data), createdAt: new Date().toISOString() });
    const res = await dm(request(app).get('/api/characters/c1/qroll'));
    for (let i = 0; i < 18; i++) {
      expect(res.body.data[`sk-${i}`]).toBe(`+${i}`);
    }
  });

  it('includes _weapons when present', async () => {
    const { app, ldb } = makeApp();
    const weapons = [{ name: 'Longsword', atk: '+5' }];
    ldb.createCharacter('c1', {
      name: 'Fighter',
      dataJson: JSON.stringify({ _weapons: weapons }),
      createdAt: new Date().toISOString(),
    });
    const res = await dm(request(app).get('/api/characters/c1/qroll'));
    expect(res.body.data._weapons).toEqual(weapons);
  });

  it('includes _actions when present', async () => {
    const { app, ldb } = makeApp();
    const actions = JSON.stringify([{ id: 1, name: 'Second Wind', category: 'bonus', uses: 3, used: 0 }]);
    ldb.createCharacter('c1', {
      name: 'Fighter',
      dataJson: JSON.stringify({ _actions: actions }),
      createdAt: new Date().toISOString(),
    });
    const res = await dm(request(app).get('/api/characters/c1/qroll'));
    expect(res.body.data._actions).toBe(actions);
  });
});

// ── POST /api/characters/:id/roll ─────────────────────────────────────────────
describe('POST /api/characters/:id/roll', () => {
  // A login to the campaign is needed since v240.
  it('refuses a caller who is not logged in, and stores nothing', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Aria', createdAt: new Date().toISOString() });
    const res = await request(app).post('/api/characters/c1/roll').send({ total: 1, label: 'Forged' });
    expect(res.status).toBe(401);
    expect(JSON.parse(ldb.getCharacter('c1').dataJson || '{}')._rollHistory).toBeUndefined();
  });

  it('lets a player record a roll', async () => {
    const { app, ldb, hashPassword } = makeApp();
    ldb.createCharacter('c1', { name: 'Aria', passwordHash: hashPassword('pw1'), createdAt: new Date().toISOString() });
    const res = await request(app).post('/api/characters/c1/roll').set('X-Character-Password', 'pw1').send({ total: 12 });
    expect(res.status).toBe(200);
  });

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).post('/api/characters/ghost/roll')).send({ total: 15 });
    expect(res.status).toBe(404);
  });

  it('returns 400 when total is missing', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Aria', createdAt: new Date().toISOString() });
    const res = await dm(request(app).post('/api/characters/c1/roll')).send({ label: 'Attack' });
    expect(res.status).toBe(400);
  });

  it('saves a roll entry to the character roll history', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Aria', createdAt: new Date().toISOString() });
    const res = await dm(request(app).post('/api/characters/c1/roll')).send({
      label: 'Sneak Attack', type: 'norm', detail: '2d6(4,3)', total: 22
    });
    expect(res.status).toBe(200);
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    const hist = JSON.parse(stored._rollHistory);
    expect(hist[0].total).toBe(22);
    expect(hist[0].label).toBe('Sneak Attack');
  });

  it('prepends new rolls (most recent first)', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Archer', createdAt: new Date().toISOString() });
    await dm(request(app).post('/api/characters/c1/roll')).send({ total: 10, label: 'First' });
    await dm(request(app).post('/api/characters/c1/roll')).send({ total: 20, label: 'Second' });
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    const hist = JSON.parse(stored._rollHistory);
    expect(hist[0].label).toBe('Second');
    expect(hist[1].label).toBe('First');
  });

  it('caps roll history at 100 entries', async () => {
    const { app, ldb } = makeApp();
    // Seed 100 existing rolls
    const existing = Array.from({ length: 100 }, (_, i) => ({ total: i, label: `Roll ${i}` }));
    ldb.createCharacter('c1', {
      name: 'Warrior',
      dataJson: JSON.stringify({ _rollHistory: JSON.stringify(existing) }),
      createdAt: new Date().toISOString(),
    });
    await dm(request(app).post('/api/characters/c1/roll')).send({ total: 99, label: 'Overflow' });
    const stored = JSON.parse(ldb.getCharacter('c1').dataJson);
    const hist = JSON.parse(stored._rollHistory);
    expect(hist.length).toBe(100);
    expect(hist[0].label).toBe('Overflow');
  });
});

// ── PATCH /api/characters/:id/action-use ──────────────────────────────────────
describe('PATCH /api/characters/:id/action-use', () => {
  function seedActions(ldb, acts) {
    ldb.createCharacter('c1', {
      name: 'Hero',
      dataJson: JSON.stringify({ _actions: JSON.stringify(acts) }),
      createdAt: new Date().toISOString(),
    });
  }
  const storedActions = (ldb) => JSON.parse(JSON.parse(ldb.getCharacter('c1').dataJson)._actions);

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).patch('/api/characters/ghost/action-use')).send({ actionId: 1, used: 1 });
    expect(res.status).toBe(404);
  });

  it('returns 400 when actionId or used is missing', async () => {
    const { app, ldb } = makeApp();
    seedActions(ldb, [{ id: 1, name: 'Second Wind', uses: 3, used: 0 }]);
    const res = await dm(request(app).patch('/api/characters/c1/action-use')).send({ actionId: 1 });
    expect(res.status).toBe(400);
  });

  it('returns 404 when the action id is not found', async () => {
    const { app, ldb } = makeApp();
    seedActions(ldb, [{ id: 1, name: 'Second Wind', uses: 3, used: 0 }]);
    const res = await dm(request(app).patch('/api/characters/c1/action-use')).send({ actionId: 99, used: 1 });
    expect(res.status).toBe(404);
  });

  it('updates the spent-uses count and persists it', async () => {
    const { app, ldb } = makeApp();
    seedActions(ldb, [{ id: 1, name: 'Second Wind', uses: 3, used: 0 }]);
    const res = await dm(request(app).patch('/api/characters/c1/action-use')).send({ actionId: 1, used: 2 });
    expect(res.status).toBe(200);
    expect(res.body.used).toBe(2);
    expect(storedActions(ldb)[0].used).toBe(2);
  });

  it('clamps used to the action maximum', async () => {
    const { app, ldb } = makeApp();
    seedActions(ldb, [{ id: 1, name: 'Second Wind', uses: 3, used: 0 }]);
    const res = await dm(request(app).patch('/api/characters/c1/action-use')).send({ actionId: 1, used: 10 });
    expect(res.body.used).toBe(3);
    expect(storedActions(ldb)[0].used).toBe(3);
  });

  it('clamps used to a minimum of 0', async () => {
    const { app, ldb } = makeApp();
    seedActions(ldb, [{ id: 1, name: 'Second Wind', uses: 3, used: 2 }]);
    const res = await dm(request(app).patch('/api/characters/c1/action-use')).send({ actionId: 1, used: -5 });
    expect(res.body.used).toBe(0);
  });
});

// ── POST /api/characters/:id/action-rest ──────────────────────────────────────
describe('POST /api/characters/:id/action-rest', () => {
  function seedMixed(ldb) {
    ldb.createCharacter('c1', {
      name: 'Hero',
      dataJson: JSON.stringify({ _actions: JSON.stringify([
        { id: 1, recharge: 'short', uses: 2, used: 2 },
        { id: 2, recharge: 'long',  uses: 1, used: 1 },
        { id: 3, recharge: '',      uses: 2, used: 1 },
      ]) }),
      createdAt: new Date().toISOString(),
    });
  }
  const used = (ldb, id) => JSON.parse(JSON.parse(ldb.getCharacter('c1').dataJson)._actions).find(a => a.id === id).used;

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).post('/api/characters/ghost/action-rest')).send({ type: 'short' });
    expect(res.status).toBe(404);
  });

  it('short rest resets only short-recharge actions', async () => {
    const { app, ldb } = makeApp();
    seedMixed(ldb);
    const res = await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'short' });
    expect(res.status).toBe(200);
    expect(used(ldb, 1)).toBe(0);
    expect(used(ldb, 2)).toBe(1);
    expect(used(ldb, 3)).toBe(1);
  });

  it('Innate Sorcery: any rest ends it, a long rest gives the uses back (v405)', async () => {
    const { app, ldb } = makeApp();
    const sheet = () => JSON.parse(ldb.getCharacter('s1').dataJson);
    ldb.createCharacter('s1', { name: 'Sorc', createdAt: new Date().toISOString(),
      dataJson: JSON.stringify({ class: 'Sorcerer 3', 'innate-used': '2', 'innate-on': '1', 'innate-rounds': '6' }) });
    await dm(request(app).post('/api/characters/s1/action-rest')).send({ type: 'short' });
    expect(sheet()).toMatchObject({ 'innate-on': '', 'innate-rounds': '0', 'innate-used': '2' });
    await dm(request(app).post('/api/characters/s1/action-rest')).send({ type: 'long' });
    expect(sheet()['innate-used']).toBe('0');
  });

  it('long rest resets both short- and long-recharge actions', async () => {
    const { app, ldb } = makeApp();
    seedMixed(ldb);
    await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'long' });
    expect(used(ldb, 1)).toBe(0);
    expect(used(ldb, 2)).toBe(0);
    expect(used(ldb, 3)).toBe(1);
  });

  // Spells (v320): spell objects carry their own uses; a long rest also empties
  // every slot level's "used".
  function seedSpells(ldb, spells) {
    ldb.createCharacter('c1', {
      name: 'Hero',
      dataJson: JSON.stringify({ 'slot-1-total': '4', 'slot-1-used': '3', 'slot-3-used': '2', _spells: JSON.stringify(spells) }),
      createdAt: new Date().toISOString(),
    });
  }
  const data = ldb => JSON.parse(ldb.getCharacter('c1').dataJson);
  const spellUsed = (ldb, id) => JSON.parse(data(ldb)._spells).find(s => s.id === id).used;
  const SPELLS = [
    { id: 'a', name: 'Misty Step', noSlot: true, uses: 1, used: 1, recharge: 'long' },
    { id: 'b', name: 'Hex',        noSlot: true, uses: 2, used: 2, recharge: 'short' },
    { id: 'c', name: 'Bless',      noSlot: true, uses: 1, used: 1, recharge: '' },
  ];

  it('short rest refills short-recharge spell uses and leaves the slots', async () => {
    const { app, ldb } = makeApp();
    seedSpells(ldb, SPELLS);
    await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'short' });
    expect([spellUsed(ldb, 'a'), spellUsed(ldb, 'b'), spellUsed(ldb, 'c')]).toEqual([1, 0, 1]);
    expect(data(ldb)['slot-1-used']).toBe('3');
  });

  it('long rest refills spell uses and empties every slot level', async () => {
    const { app, ldb } = makeApp();
    seedSpells(ldb, SPELLS);
    await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'long' });
    expect([spellUsed(ldb, 'a'), spellUsed(ldb, 'b'), spellUsed(ldb, 'c')]).toEqual([0, 0, 1]);
    expect(data(ldb)['slot-1-used']).toBe('0');
    expect(data(ldb)['slot-3-used']).toBe('0');
  });

  it('Warlock pact slots come back on a short rest; sorcery points and Arcanum on a long one', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', createdAt: new Date().toISOString(), dataJson: JSON.stringify({
      class: 'Warlock / Sorcerer', 'pact-slots': '2', 'pact-used': '2', 'sorc-points': '4', 'sorc-used': '3',
      _spells: JSON.stringify([{ id: 'eye', name: 'Eyebite', level: 6, used: 1 }]) }) });
    await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'short' });
    expect(data(ldb)).toMatchObject({ 'pact-used': '0', 'sorc-used': '3' });
    expect(spellUsed(ldb, 'eye')).toBe(1);
    await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'long' });
    expect(data(ldb)['sorc-used']).toBe('0');
    expect(spellUsed(ldb, 'eye')).toBe(0);
  });

  it('pact slots can be used and restored by hand (PATCH spell-slot, level "pact")', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', { name: 'Hero', createdAt: new Date().toISOString(), dataJson: JSON.stringify({ 'pact-slots': '2', 'pact-used': '0' }) });
    const r = await dm(request(app).patch('/api/characters/c1/spell-slot')).send({ level: 'pact', used: 5 });
    expect(r.status).toBe(200);
    expect(data(ldb)['pact-used']).toBe('2');     // never more than the pool
  });

  it('leaves a sheet still holding pre-v320 spell rows as it is', async () => {
    const { app, ldb } = makeApp();
    const rows = JSON.stringify([['1', 'Shield', '1 Reaction', 'Self', false, false, '', true]]);
    ldb.createCharacter('c1', { name: 'Hero', dataJson: JSON.stringify({ _spells: rows }), createdAt: new Date().toISOString() });
    await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'long' });
    expect(data(ldb)._spells).toBe(rows);
  });
});

// ── PATCH /api/characters/:id/equip ───────────────────────────────────────────
describe('PATCH /api/characters/:id/equip', () => {
  function seedEquip(ldb, items, extra = {}) {
    ldb.createCharacter('c1', {
      name: 'Hero',
      dataJson: JSON.stringify({ dex: '16', profbonus: '2', _items: JSON.stringify(items), ...extra }),
      createdAt: new Date().toISOString(),
    });
  }
  const stored = (ldb) => JSON.parse(ldb.getCharacter('c1').dataJson);
  const items  = (ldb) => JSON.parse(stored(ldb)._items);

  it('returns 404 for a non-existent character', async () => {
    const { app } = makeApp();
    const res = await dm(request(app).patch('/api/characters/ghost/equip')).send({ itemId: 1 });
    expect(res.status).toBe(404);
  });

  it('returns 400 when itemId is missing', async () => {
    const { app, ldb } = makeApp();
    seedEquip(ldb, [{ id: 1, name: 'Cloak', itemType: 'wondrous', equipped: false }]);
    const res = await dm(request(app).patch('/api/characters/c1/equip')).send({});
    expect(res.status).toBe(400);
  });

  it('returns 404 when the item id is not found', async () => {
    const { app, ldb } = makeApp();
    seedEquip(ldb, [{ id: 1, name: 'Cloak', itemType: 'wondrous', equipped: false }]);
    const res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 99 });
    expect(res.status).toBe(404);
  });

  it('equipping light armor recomputes AC = acBase + DEX mod', async () => {
    const { app, ldb } = makeApp();
    seedEquip(ldb, [{ id: 1, name: 'Leather', itemType: 'armor', armorType: 'light', acBase: 12, equipped: false }]);
    const res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: true });
    expect(res.status).toBe(200);
    expect(res.body.equipped).toBe(true);
    expect(res.body.ac).toBe(15);            // 12 + DEX mod (+3)
    expect(items(ldb)[0].equipped).toBe(true);
    expect(stored(ldb).ac).toBe(15);
  });

  it('heavy armor ignores DEX mod, plus flat acBonus from another equipped item', async () => {
    const { app, ldb } = makeApp();
    seedEquip(ldb, [
      { id: 1, name: 'Plate', itemType: 'armor', armorType: 'heavy', acBase: 18, equipped: true },
      { id: 2, name: 'Ring of Protection', itemType: 'wondrous', acBonus: 1, equipped: false },
    ]);
    const res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 2, equipped: true });
    expect(res.body.ac).toBe(19);            // 18 (heavy, no dex) + 1 ring
  });

  it('unequipping armor reverts AC to 10 + DEX mod', async () => {
    const { app, ldb } = makeApp();
    seedEquip(ldb, [{ id: 1, name: 'Leather', itemType: 'armor', armorType: 'light', acBase: 12, equipped: true }]);
    const res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: false });
    expect(res.body.equipped).toBe(false);
    expect(res.body.ac).toBe(13);            // 10 + DEX mod (+3)
  });

  it('toggles equipped when no explicit value is sent', async () => {
    const { app, ldb } = makeApp();
    seedEquip(ldb, [{ id: 1, name: 'Cloak', itemType: 'wondrous', equipped: false }]);
    const res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1 });
    expect(res.body.equipped).toBe(true);
    expect(items(ldb)[0].equipped).toBe(true);
  });

  it('equipping recomputes a saving throw from the item save bonus', async () => {
    const { app, ldb } = makeApp();
    // DEX 16 (+3), proficient DEX save, prof 2 → base +5; cloak adds +2 → +7
    seedEquip(ldb,
      [{ id: 1, name: 'Cloak of Saving', itemType: 'wondrous', equipped: false, bonuses: [{ target: 'save-dex', value: 2 }] }],
      { 'save-prof-dex': true });
    const res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: true });
    expect(res.status).toBe(200);
    expect(stored(ldb)['save-dex']).toBe('+7');
  });

  it('equipping recomputes a skill from an "All Skills" bonus, unequipping reverts it', async () => {
    const { app, ldb } = makeApp();
    // sk-0 Acrobatics (DEX 16 → +3); skill-all +1 → +4
    seedEquip(ldb,
      [{ id: 1, name: 'Lucky Charm', itemType: 'wondrous', equipped: false, bonuses: [{ target: 'skill-all', value: 1 }] }]);
    await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: true });
    expect(stored(ldb)['sk-0']).toBe('+4');
    await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: false });
    expect(stored(ldb)['sk-0']).toBe('+3');
  });

  // Bug 19 (2026-12-12): the server's passive Perception left Expertise out.
  it('works passive Perception out with Expertise', async () => {
    const { app, ldb } = makeApp();
    seedEquip(ldb, [{ id: 1, name: 'Charm', itemType: 'wondrous', equipped: false }],
      { wis: '16', profbonus: '3', 'sk-prof-11': true, 'sk-exp-11': true });
    await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: true });
    expect(stored(ldb)['sk-11']).toBe('+9');
    expect(Number(stored(ldb).pp)).toBe(19);
  });

  it('equipping a speed-bonus item adds it to base speed; unequipping reverts (speed-base set)', async () => {
    const { app, ldb } = makeApp();
    seedEquip(ldb,
      [{ id: 1, name: 'Boots of Speed', itemType: 'wondrous', speedBonus: 10, equipped: false }],
      { 'speed-base': '30', speed: '30 ft' });
    let res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: true });
    expect(res.body.speed).toBe('40 ft');
    res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: false });
    expect(res.body.speed).toBe('30 ft');   // must revert, not stay at 40
  });

  it('does not accumulate speed when speed-base is missing (regression)', async () => {
    const { app, ldb } = makeApp();
    // No speed-base; data.speed already carries a baked-in bonus from a prior equip.
    seedEquip(ldb,
      [{ id: 1, name: 'Boots of Speed', itemType: 'wondrous', speedBonus: 10, equipped: true }],
      { speed: '40 ft' });
    // Re-equipping must not stack onto the stale "40 ft"; base defaults to 30.
    let res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: true });
    expect(res.body.speed).toBe('40 ft');   // 30 + 10, NOT 50
    res = await dm(request(app).patch('/api/characters/c1/equip')).send({ itemId: 1, equipped: false });
    expect(res.body.speed).toBe('30 ft');   // reverts to base 30, NOT 40
  });

  it('rejects an unauthenticated request on a password-locked character', async () => {
    const { app, ldb } = makeApp();
    ldb.createCharacter('c1', {
      name: 'Locked', passwordHash: 'x:y',
      dataJson: JSON.stringify({ dex: '14', _items: JSON.stringify([{ id: 1, itemType: 'wondrous', equipped: false }]) }),
      createdAt: new Date().toISOString(),
    });
    const res = await request(app).patch('/api/characters/c1/equip').send({ itemId: 1, equipped: true });
    expect(res.status).toBe(401);
  });
});

// ── PATCH /api/characters/:id/spell-slot ─────────────────────────────────────
describe('PATCH /api/characters/:id/spell-slot', () => {
  function withCaster() {
    const made = makeApp();
    made.ldb.createCharacter('c1', { name: 'Old Merriwick', dataJson: JSON.stringify({ 'slot-9-total': '1', 'slot-9-used': '0' }), createdAt: new Date().toISOString() });
    return made;
  }

  it('marks a 9th-level slot used', async () => {
    const { app, ldb } = withCaster();
    const res = await dm(request(app).patch('/api/characters/c1/spell-slot')).send({ level: 9, used: 1 });
    expect(res.status).toBe(200);
    expect(JSON.parse(ldb.getCharacter('c1').dataJson)['slot-9-used']).toBe(1);
  });

  // The level names the stored key, so only 1–9 is accepted.
  for (const bad of [0, 10, 'x', '1-total']) {
    it(`refuses level ${JSON.stringify(bad)} and writes nothing`, async () => {
      const { app, ldb } = withCaster();
      const before = ldb.getCharacter('c1').dataJson;
      const res = await dm(request(app).patch('/api/characters/c1/spell-slot')).send({ level: bad, used: 1 });
      expect(res.status).toBe(400);
      expect(ldb.getCharacter('c1').dataJson).toBe(before);
    });
  }
});

// ── PATCH /api/characters/:id/item-charges (v263) ─────────────────────────────
describe('PATCH /api/characters/:id/item-charges', () => {
  function seedItems(ldb, hashPassword, password) {
    ldb.createCharacter('c1', {
      name: 'Hero',
      passwordHash: password ? hashPassword(password) : '',
      dataJson: JSON.stringify({
        _items: JSON.stringify([
          { id: 1, name: 'Wand', charges: 3, chargesUsed: 0, chargesRecharge: 'long' },
          { id: 2, name: 'Rope' },
          { id: 3, name: 'Old Ring', charges: 2, chargesUsed: 2, chargesRecharge: '' },
        ]),
        _actions: JSON.stringify([{ id: 1, recharge: 'long', uses: 1, used: 1 }]),
      }),
      createdAt: new Date().toISOString(),
    });
  }
  const item = (ldb, id) => JSON.parse(JSON.parse(ldb.getCharacter('c1').dataJson)._items).find(i => i.id === id);

  it('spends a charge and tells open sheets which part changed', async () => {
    const { app, ldb, hashPassword, broadcasts } = makeApp();
    seedItems(ldb, hashPassword);
    const res = await dm(request(app).patch('/api/characters/c1/item-charges')).send({ itemId: 1, used: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, used: 1, charges: 3 });
    expect(item(ldb, 1).chargesUsed).toBe(1);
    expect(broadcasts.at(-1).payload).toMatchObject({ action: 'updated', id: 'c1', keys: ['_items'] });
  });

  it('never goes past what the item holds, or below nothing spent', async () => {
    const { app, ldb, hashPassword } = makeApp();
    seedItems(ldb, hashPassword);
    await dm(request(app).patch('/api/characters/c1/item-charges')).send({ itemId: 1, used: 99 });
    expect(item(ldb, 1).chargesUsed).toBe(3);
    await dm(request(app).patch('/api/characters/c1/item-charges')).send({ itemId: 1, used: -5 });
    expect(item(ldb, 1).chargesUsed).toBe(0);
  });

  it('refuses an item with no charges, a missing item, and a missing field', async () => {
    const { app, ldb, hashPassword } = makeApp();
    seedItems(ldb, hashPassword);
    expect((await dm(request(app).patch('/api/characters/c1/item-charges')).send({ itemId: 2, used: 1 })).status).toBe(400);
    expect((await dm(request(app).patch('/api/characters/c1/item-charges')).send({ itemId: 9, used: 1 })).status).toBe(404);
    expect((await dm(request(app).patch('/api/characters/c1/item-charges')).send({ itemId: 1 })).status).toBe(400);
    expect((await dm(request(app).patch('/api/characters/ghost/item-charges')).send({ itemId: 1, used: 1 })).status).toBe(404);
  });

  it('needs the DM or the character itself', async () => {
    const { app, ldb, hashPassword } = makeApp();
    seedItems(ldb, hashPassword, 'secret');
    const anon = await request(app).patch('/api/characters/c1/item-charges').send({ itemId: 1, used: 1 });
    expect(anon.status).toBe(401);
    expect(item(ldb, 1).chargesUsed).toBe(0);
    const own = await request(app).patch('/api/characters/c1/item-charges')
      .set('X-Character-Id', 'c1').set('X-Character-Password', 'secret').send({ itemId: 1, used: 2 });
    expect(own.status).toBe(200);
    expect(item(ldb, 1).chargesUsed).toBe(2);
  });

  it('a long rest refills the items that say so, and only those', async () => {
    const { app, ldb, hashPassword } = makeApp();
    seedItems(ldb, hashPassword);
    await dm(request(app).patch('/api/characters/c1/item-charges')).send({ itemId: 1, used: 3 });
    await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'short' });
    expect(item(ldb, 1).chargesUsed).toBe(3);
    await dm(request(app).post('/api/characters/c1/action-rest')).send({ type: 'long' });
    expect(item(ldb, 1).chargesUsed).toBe(0);
    expect(item(ldb, 3).chargesUsed).toBe(2);        // no refill setting: untouched
    expect(item(ldb, 2).chargesUsed).toBeUndefined(); // an item without charges is left alone
  });
});
