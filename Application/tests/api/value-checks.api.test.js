// Written by Irmak Hakman — 2026-12-12 14:33
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bug 33 (2026-12-12). The server stored values that make no sense: an
 * initiative roll of text or nothing, token HP above its maximum, a blank token
 * name, broken condition data, month 99 day 77, a dice roll with no total, a
 * character sheet sent as text, and a numeric character name (a server error).
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const asDM = (a) => a.set('X-Master-Password', TEST_MASTER_PW);

function setup() {
  const made = makeApp();
  const { ldb } = made;
  ldb.createInitEntry('e-gob', { name: 'Goblin', roll: 12, monsterId: 'm1' });
  ldb.createTableToken('t-gob', { name: 'Goblin', type: 'monster', initiativeId: 'e-gob', hpCurrent: 7, hpMax: 24, conditions: '[]' });
  ldb.createCharacter('mira', { name: 'Mira', dataJson: JSON.stringify({ name: 'Mira', str: '14' }) });
  return made;
}

describe('initiative rolls and names', () => {
  for (const bad of ['high', null, '', 1.5, true, 5000]) {
    it(`refuses a roll of ${JSON.stringify(bad)}`, async () => {
      const { app, ldb } = setup();
      const add = await asDM(request(app).post('/api/initiative/entries')).send({ name: 'Orc', roll: bad, monsterId: 'm2' });
      expect(add.status).toBe(400);
      const patch = await asDM(request(app).patch('/api/initiative/entries/e-gob/roll')).send({ roll: bad });
      expect(patch.status).toBe(400);
      const edit = await asDM(request(app).patch('/api/initiative/entries/e-gob')).send({ roll: bad });
      expect(edit.status).toBe(400);
      expect(ldb.getInitEntry('e-gob').roll).toBe(12);
      expect(ldb.listInitEntries()).toHaveLength(1);
    });
  }

  it('still takes a roll sent as text digits, and a negative one', async () => {
    const { app, ldb } = setup();
    expect((await asDM(request(app).patch('/api/initiative/entries/e-gob/roll')).send({ roll: '17' })).status).toBe(200);
    expect(ldb.getInitEntry('e-gob').roll).toBe(17);
    expect((await asDM(request(app).patch('/api/initiative/entries/e-gob/roll')).send({ roll: -2 })).status).toBe(200);
    expect(ldb.getInitEntry('e-gob').roll).toBe(-2);
  });

  it('refuses a blank name', async () => {
    const { app, ldb } = setup();
    expect((await asDM(request(app).post('/api/initiative/entries')).send({ name: '   ', roll: 5, monsterId: 'm2' })).status).toBe(400);
    expect((await asDM(request(app).patch('/api/initiative/entries/e-gob')).send({ name: '  ' })).status).toBe(400);
    expect(ldb.getInitEntry('e-gob').name).toBe('Goblin');
  });
});

describe('token values', () => {
  it('keeps current HP at or below the maximum', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).put('/api/table/tokens/t-gob')).send({ hpCurrent: 999 });
    expect(ldb.getTableToken('t-gob').hpCurrent).toBe(24);
    await asDM(request(app).put('/api/table/tokens/t-gob')).send({ hpMax: 10 });
    expect(ldb.getTableToken('t-gob').hpCurrent).toBe(10);
  });

  it('refuses a blank name', async () => {
    const { app, ldb } = setup();
    const res = await asDM(request(app).put('/api/table/tokens/t-gob')).send({ name: '  ' });
    expect(res.status).toBe(400);
    expect(ldb.getTableToken('t-gob').name).toBe('Goblin');
  });

  for (const bad of ['{broken', '{"a":1}', [1, 2], 'Prone']) {
    it(`refuses condition data ${JSON.stringify(bad)}`, async () => {
      const { app, ldb } = setup();
      const res = await asDM(request(app).put('/api/table/tokens/t-gob')).send({ conditions: bad });
      expect(res.status).toBe(400);
      expect(ldb.getTableToken('t-gob').conditions).toBe('[]');
      const made = await asDM(request(app).post('/api/table/tokens')).send({ name: 'Wolf', type: 'custom', conditions: bad });
      expect(made.status).toBe(400);
    });
  }

  it('takes conditions as a list or as its JSON text', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).put('/api/table/tokens/t-gob')).send({ conditions: ['Prone'] });
    expect(JSON.parse(ldb.getTableToken('t-gob').conditions)).toEqual(['Prone']);
    await asDM(request(app).put('/api/table/tokens/t-gob')).send({ conditions: '["Prone","Blinded"]' });
    expect(JSON.parse(ldb.getTableToken('t-gob').conditions)).toEqual(['Prone', 'Blinded']);
  });
});

describe('calendar date', () => {
  for (const [what, body] of [
    ['month 99 day 77', { frYear: 1492, frMonth: 99, frDay: 77, frFestival: '' }],
    ['day 0',           { frYear: 1492, frMonth: 3, frDay: 0, frFestival: '' }],
    ['a fractional year', { frYear: 1492.5, frMonth: 3, frDay: 4, frFestival: '' }],
    ['no month and no festival', { frYear: 1492, frMonth: null, frDay: null, frFestival: '' }],
  ]) {
    it(`refuses ${what}`, async () => {
      const { app } = setup();
      const res = await asDM(request(app).put('/api/calendar/state')).send(body);
      expect(res.status).toBe(400);
    });
  }

  it('accepts a normal day and a festival', async () => {
    const { app } = setup();
    expect((await asDM(request(app).put('/api/calendar/state')).send({ frYear: 1492, frMonth: 12, frDay: 30, frFestival: '' })).status).toBe(200);
    expect((await asDM(request(app).put('/api/calendar/state')).send({ frYear: 1492, frMonth: null, frDay: null, frFestival: 'midsummer' })).status).toBe(200);
  });
});

describe('dice rolls in chat', () => {
  const roll = (app, extra) => asDM(request(app).post('/api/chat')).send({ sender: 'DM', dice: '2d6', results: [3, 4], modifier: 1, ...extra });

  it('works out a missing total', async () => {
    const { app, ldb } = setup();
    expect((await roll(app, {})).status).toBe(200);
    expect(ldb.listChatLog().at(-1).total).toBe(8);
  });

  it('refuses a total or a die that is not a number', async () => {
    const { app, ldb } = setup();
    expect((await roll(app, { total: 'lots' })).status).toBe(400);
    expect((await roll(app, { results: [3, 'x'], total: 8 })).status).toBe(400);
    expect(ldb.listChatLog()).toHaveLength(0);
  });
});

describe('character saves', () => {
  for (const bad of ['just text', ['a', 'b']]) {
    it(`refuses a sheet sent as ${Array.isArray(bad) ? 'a list' : 'text'} and keeps the sheet`, async () => {
      const { app, ldb } = setup();
      const res = await asDM(request(app).put('/api/characters/mira')).send({ data: bad });
      expect(res.status).toBe(400);
      expect(ldb.getCharacter('mira').name).toBe('Mira');
      expect(JSON.parse(ldb.getCharacter('mira').dataJson).str).toBe('14');
    });
  }

  it('takes a numeric name instead of failing', async () => {
    const { app, ldb } = setup();
    const res = await asDM(request(app).put('/api/characters/mira')).send({ data: { name: 42 } });
    expect(res.status).toBe(200);
    expect(ldb.getCharacter('mira').name).toBe('42');
    const made = await asDM(request(app).post('/api/characters')).send({ name: 7 });
    expect(made.status).toBe(200);
    expect(made.body.name).toBe('7');
  });
});
