// Written by Irmak Hakman — 2026-12-12 16:00
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * API tests for server/routes/combat.js: condition durations asked about at
 * the start of a turn, and concentration saves after damage.
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const PW = 'mira-pw';
const asDM = (a) => a.set('X-Master-Password', TEST_MASTER_PW);
const asMira = (a) => a.set('X-Character-Id', 'mira').set('X-Character-Password', PW);
const asBob = (a) => a.set('X-Character-Id', 'bob').set('X-Character-Password', 'bob-pw');

function setup() {
  const made = makeApp();
  const { ldb, hashPassword } = made;
  ldb.createCharacter('mira', { name: 'Mira', passwordHash: hashPassword(PW), dataJson: JSON.stringify({ name: 'Mira' }) });
  ldb.createCharacter('bob', { name: 'Bob', passwordHash: hashPassword('bob-pw'), dataJson: JSON.stringify({ name: 'Bob' }) });
  ldb.createInitEntry('e-gob', { name: 'Goblin', roll: 20, monsterId: 'm1' });
  ldb.createInitEntry('e-mira', { name: 'Mira', roll: 10, charId: 'mira' });
  ldb.createTableToken('t-gob', { name: 'Goblin', type: 'monster', initiativeId: 'e-gob', hpCurrent: 7, hpMax: 7, conditions: '["Poisoned"]' });
  ldb.createTableToken('t-mira', { name: 'Mira', type: 'character', linkedId: 'mira', initiativeId: 'e-mira',
    hpCurrent: 20, hpMax: 24, hpTemp: 0, conditions: '["Frightened"]' });
  return made;
}
const timers = (ldb, id) => JSON.parse(ldb.getTableToken(id).condTimers || '{}');
const conds = (ldb, id) => JSON.parse(ldb.getTableToken(id).conditions || '[]');

describe('condition durations', () => {
  it('lets the token\'s player set a duration on their own condition', async () => {
    const { app, ldb } = setup();
    const res = await asMira(request(app).post('/api/table/tokens/t-mira/condition-timer')).send({ condition: 'Frightened', rounds: 2 });
    expect(res.status).toBe(200);
    expect(timers(ldb, 't-mira').Frightened.rounds).toBe(2);
  });

  it('keeps other players out', async () => {
    const { app } = setup();
    const res = await asBob(request(app).post('/api/table/tokens/t-mira/condition-timer')).send({ condition: 'Frightened', rounds: 2 });
    expect(res.status).toBe(401);
  });

  it('refuses a condition the token does not have', async () => {
    const { app } = setup();
    const res = await asDM(request(app).post('/api/table/tokens/t-gob/condition-timer')).send({ condition: 'Blinded', rounds: 2 });
    expect(res.status).toBe(400);
  });

  it('asks when the turn starts, and "now" takes a round off', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/table/tokens/t-gob/condition-timer')).send({ condition: 'Poisoned', rounds: 2 });
    await asDM(request(app).post('/api/initiative/start'));
    expect(timers(ldb, 't-gob').Poisoned.ask).toBe(true);
    const res = await asDM(request(app).post('/api/table/tokens/t-gob/condition-ask')).send({ condition: 'Poisoned', choice: 'now' });
    expect(res.status).toBe(200);
    expect(timers(ldb, 't-gob').Poisoned).toEqual({ rounds: 1, ask: false, atEnd: false });
  });

  it('ends the condition when the count runs out, and says so', async () => {
    const { app, ldb, broadcasts } = setup();
    await asDM(request(app).post('/api/table/tokens/t-gob/condition-timer')).send({ condition: 'Poisoned', rounds: 1 });
    await asDM(request(app).post('/api/initiative/start'));
    const res = await asDM(request(app).post('/api/table/tokens/t-gob/condition-ask')).send({ condition: 'Poisoned', choice: 'now' });
    expect(res.body.ended).toEqual(['Poisoned']);
    expect(conds(ldb, 't-gob')).toEqual([]);
    expect(broadcasts.some(b => b.payload && b.payload.condEnded && b.payload.condEnded.includes('Poisoned'))).toBe(true);
  });

  it('"at end of turn" ticks when the turn moves on', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/table/tokens/t-gob/condition-timer')).send({ condition: 'Poisoned', rounds: 1 });
    await asDM(request(app).post('/api/initiative/start'));
    await asDM(request(app).post('/api/table/tokens/t-gob/condition-ask')).send({ condition: 'Poisoned', choice: 'end' });
    expect(conds(ldb, 't-gob')).toEqual(['Poisoned']);
    await asDM(request(app).post('/api/initiative/next'));
    expect(conds(ldb, 't-gob')).toEqual([]);
  });

  it('lets the player answer for their own token on their turn', async () => {
    const { app, ldb } = setup();
    await asMira(request(app).post('/api/table/tokens/t-mira/condition-timer')).send({ condition: 'Frightened', rounds: 3 });
    ldb.setInitState('e-gob');
    await asDM(request(app).post('/api/initiative/next'));
    expect(timers(ldb, 't-mira').Frightened.ask).toBe(true);
    const res = await asMira(request(app).post('/api/table/tokens/t-mira/condition-ask')).send({ condition: 'Frightened', choice: 'skip' });
    expect(res.status).toBe(200);
    expect(timers(ldb, 't-mira').Frightened).toEqual({ rounds: 3, ask: false, atEnd: false });
  });

  it('a second answer from another screen does nothing', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/table/tokens/t-gob/condition-timer')).send({ condition: 'Poisoned', rounds: 3 });
    await asDM(request(app).post('/api/initiative/start'));
    await asDM(request(app).post('/api/table/tokens/t-gob/condition-ask')).send({ condition: 'Poisoned', choice: 'now' });
    const again = await asDM(request(app).post('/api/table/tokens/t-gob/condition-ask')).send({ condition: 'Poisoned', choice: 'now' });
    expect(again.body.already).toBe(true);
    expect(timers(ldb, 't-gob').Poisoned.rounds).toBe(2);
  });

  it('drops the timer when the condition is removed', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/table/tokens/t-gob/condition-timer')).send({ condition: 'Poisoned', rounds: 3 });
    await asDM(request(app).put('/api/table/tokens/t-gob')).send({ conditions: [] });
    expect(timers(ldb, 't-gob')).toEqual({});
  });
});

describe('concentration', () => {
  it('queues a save when the concentrating token takes damage', async () => {
    const { app, ldb } = setup();
    await asMira(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 6 });
    const tok = ldb.getTableToken('t-mira');
    expect(tok.concentration).toBe('Bless');
    expect(JSON.parse(tok.concChecks)).toEqual([{ dc: 10, damage: 14 }]);
  });

  it('uses half the damage once that is above 10', async () => {
    const { app, ldb } = setup();
    ldb.updateTableToken('t-mira', { hpCurrent: 60, hpMax: 60 });
    await asDM(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 30 });
    expect(JSON.parse(ldb.getTableToken('t-mira').concChecks)[0].dc).toBe(15);
  });

  it('counts damage that only temporary HP took', async () => {
    const { app, ldb } = setup();
    ldb.updateTableToken('t-mira', { hpTemp: 5 });
    await asDM(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    // Damage from the table sends both values, as js/lib/combat-rules.js applies it.
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 20, hpTemp: 2 });
    expect(JSON.parse(ldb.getTableToken('t-mira').concChecks)).toEqual([{ dc: 10, damage: 3 }]);
  });

  // Bug 10 (2026-12-12): clearing expired temporary HP by hand queued a save.
  it('asks for no save when temporary HP alone is set by hand', async () => {
    const { app, ldb } = setup();
    ldb.updateTableToken('t-mira', { hpTemp: 10 });
    await asDM(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpTemp: 0 });
    expect(JSON.parse(ldb.getTableToken('t-mira').concChecks || '[]')).toEqual([]);
    expect(ldb.getTableToken('t-mira').concentration).toBe('Bless');
  });

  // Bug 11 (2026-12-12): the DC had no upper limit; the 2024 rules stop at 30.
  it('caps the DC at 30', async () => {
    const { app, ldb } = setup();
    ldb.updateTableToken('t-mira', { hpCurrent: 200, hpMax: 200 });
    await asDM(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 100 });
    expect(JSON.parse(ldb.getTableToken('t-mira').concChecks)[0].dc).toBe(30);
  });

  it('ends at 0 HP', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 0 });
    expect(ldb.getTableToken('t-mira').concentration).toBe('');
  });

  // Bug 9 (2026-12-12): dropping to 0 HP ended it without a word.
  it('says so when 0 HP ends it, on the table and from the sheet', async () => {
    const { app, ldb, broadcasts } = setup();
    await asDM(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 0 });
    expect(broadcasts.some(b => b.payload && b.payload.concEnded === 'Bless')).toBe(true);

    ldb.updateTableToken('t-mira', { hpCurrent: 10 });
    await asDM(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Shield of Faith' });
    broadcasts.length = 0;
    const saved = await asMira(request(app).put('/api/characters/mira')).send({ name: 'Mira', data: { name: 'Mira', hpcur: '0', hpmax: '24' } });
    expect(saved.status).toBe(200);
    expect(ldb.getTableToken('t-mira').concentration).toBe('');
    expect(broadcasts.some(b => b.payload && b.payload.concEnded === 'Shield of Faith')).toBe(true);
  });

  it('keeps the spell on a save at or above the DC', async () => {
    const { app, ldb } = setup();
    await asMira(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 6 });
    const res = await asMira(request(app).post('/api/table/tokens/t-mira/conc-check')).send({ total: 10 });
    expect(res.body).toMatchObject({ passed: true, dc: 10 });
    expect(ldb.getTableToken('t-mira').concentration).toBe('Bless');
    expect(JSON.parse(ldb.getTableToken('t-mira').concChecks)).toEqual([]);
  });

  it('ends it on a failed save', async () => {
    const { app, ldb } = setup();
    await asMira(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 6 });
    const res = await asMira(request(app).post('/api/table/tokens/t-mira/conc-check')).send({ total: 9 });
    expect(res.body.passed).toBe(false);
    expect(ldb.getTableToken('t-mira').concentration).toBe('');
  });

  it('keeps another player from rolling it', async () => {
    const { app } = setup();
    await asMira(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: 'Bless' });
    expect((await asBob(request(app).post('/api/table/tokens/t-mira/concentration')).send({ spell: '' })).status).toBe(401);
  });

  it('owes nothing when the token is not concentrating', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ hpCurrent: 6 });
    expect(JSON.parse(ldb.getTableToken('t-mira').concChecks || '[]')).toEqual([]);
  });
});

// ── v395: action, bonus action, reaction per turn ────────────────────────────
const use = (ldb, id) => JSON.parse(ldb.getTableToken(id).turnUse || '{}');

describe('turn use (action economy)', () => {
  it('lets the player tick their own token in combat, and keeps others out', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/initiative/start'));
    const res = await asMira(request(app).post('/api/table/tokens/t-mira/turn-use')).send({ key: 'bonus', used: true });
    expect(res.status).toBe(200);
    expect(use(ldb, 't-mira')).toEqual({ action: false, actions: 0, extra: 0, bonus: true, reaction: false, slot: false, legendary: 0 });
    const bob = await asBob(request(app).post('/api/table/tokens/t-mira/turn-use')).send({ key: 'action' });
    expect(bob.status).toBe(401);
    const off = await asMira(request(app).post('/api/table/tokens/t-mira/turn-use')).send({ key: 'bonus', used: false });
    expect(off.body.turnUse.bonus).toBe(false);
  });

  it('an extra action this turn (Action Surge) is given by hand and gone next turn', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/initiative/start'));
    await asDM(request(app).post('/api/initiative/next'));                      // Mira's turn
    await asMira(request(app).post('/api/table/tokens/t-mira/turn-use')).send({ key: 'action' });
    const res = await asMira(request(app).post('/api/table/tokens/t-mira/turn-use')).send({ key: 'extra', used: true });
    expect(res.body.turnUse).toMatchObject({ action: false, actions: 1, extra: 1 });
    await asDM(request(app).post('/api/initiative/next'));
    await asDM(request(app).post('/api/initiative/next'));                      // Mira again
    expect(use(ldb, 't-mira')).toEqual({});
  });

  it('counts legendary actions and gives them back when the monster turn starts', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/initiative/start'));                     // Goblin's turn
    await asDM(request(app).post('/api/initiative/next'));                      // Mira's turn
    const res = await asDM(request(app).post('/api/table/tokens/t-gob/turn-use')).send({ keys: ['legendary', 'legendary'] });
    expect(res.body.turnUse.legendary).toBe(2);
    await asDM(request(app).post('/api/initiative/next'));                      // Goblin again
    expect(use(ldb, 't-gob')).toEqual({});
  });

  it('refuses an unknown key', async () => {
    const { app } = setup();
    await asDM(request(app).post('/api/initiative/start'));
    const res = await asDM(request(app).post('/api/table/tokens/t-gob/turn-use')).send({ key: 'lair' });
    expect(res.status).toBe(400);
  });

  it('records nothing outside combat', async () => {
    const { app, ldb } = setup();
    const res = await asDM(request(app).post('/api/table/tokens/t-gob/turn-use')).send({ key: 'action' });
    expect(res.body.outside).toBe(true);
    expect(use(ldb, 't-gob').action).toBeFalsy();
  });

  it('gives everything back when the token\'s turn starts', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/initiative/start'));                     // Goblin's turn
    await asMira(request(app).post('/api/table/tokens/t-mira/turn-use')).send({ keys: ['reaction'] });
    await asDM(request(app).post('/api/table/tokens/t-gob/turn-use')).send({ keys: ['action', 'bonus'] });
    expect(use(ldb, 't-mira').reaction).toBe(true);
    await asDM(request(app).post('/api/initiative/next'));                      // Mira's turn
    expect(use(ldb, 't-mira')).toEqual({});
    expect(use(ldb, 't-gob').action).toBe(true);                                // not the Goblin's turn yet
    await asDM(request(app).post('/api/initiative/next'));                      // Goblin again
    expect(use(ldb, 't-gob')).toEqual({});
  });

  it('clears every token when combat starts and ends', async () => {
    const { app, ldb } = setup();
    ldb.updateTableToken('t-mira', { turnUse: JSON.stringify({ reaction: true }) });
    await asDM(request(app).post('/api/initiative/start'));
    expect(use(ldb, 't-mira')).toEqual({});
    await asDM(request(app).post('/api/table/tokens/t-mira/turn-use')).send({ key: 'reaction' });
    await asDM(request(app).post('/api/initiative/end'));
    expect(use(ldb, 't-mira')).toEqual({});
  });

  // The cast routes call ctx.spendCastTurnUse (tests/api/cast.api.test.js checks
  // that they do); here, what it spends.
  it('a cast spends the action and the turn\'s slot; off the caster\'s turn, the reaction', async () => {
    const { app, ldb, ctx } = setup();
    await asDM(request(app).post('/api/initiative/start'));                     // Goblin's turn
    ctx.spendCastTurnUse([ldb.getTableToken('t-mira')], 'action', 'slot');
    expect(use(ldb, 't-mira')).toEqual({ action: false, actions: 0, extra: 0, bonus: false, reaction: true, slot: false, legendary: 0 });
    await asDM(request(app).post('/api/initiative/next'));                      // Mira's turn
    ctx.spendCastTurnUse([ldb.getTableToken('t-mira')], 'bonus', 'slot');
    expect(use(ldb, 't-mira')).toEqual({ action: false, actions: 0, extra: 0, bonus: true, reaction: false, slot: true, legendary: 0 });
    ctx.spendCastTurnUse([ldb.getTableToken('t-mira')], 'action', 'ritual');
    expect(use(ldb, 't-mira').action).toBe(false);
  });

  it('casting outside combat spends nothing', async () => {
    const { ldb, ctx } = setup();
    ctx.spendCastTurnUse([ldb.getTableToken('t-mira')], 'action', 'slot');
    expect(use(ldb, 't-mira').action).toBeFalsy();
  });
});

// Innate Sorcery (v405): counted down at the start of the Sorcerer's turns,
// and over when combat ends.
describe('Innate Sorcery in combat', () => {
  const sheet = (ldb) => JSON.parse(ldb.getCharacter('mira').dataJson);
  const sorcerer = (ldb, rounds) => ldb.updateCharacter('mira', { dataJson: JSON.stringify({
    name: 'Mira', class: 'Sorcerer 5', 'innate-on': '1', 'innate-rounds': String(rounds), 'innate-used': '1' }) });

  it('loses a round at the start of each of the Sorcerer\'s turns, and ends at 0', async () => {
    const { app, ldb, broadcasts } = setup();
    sorcerer(ldb, 2);
    await asDM(request(app).post('/api/initiative/start'));          // the goblin's turn: no tick
    expect(sheet(ldb)['innate-rounds']).toBe('2');
    await asDM(request(app).post('/api/initiative/next'));           // Mira's turn
    expect(sheet(ldb)['innate-rounds']).toBe('1');
    await asDM(request(app).post('/api/initiative/next'));           // goblin
    await asDM(request(app).post('/api/initiative/prev'));           // back to Mira's turn: no tick
    expect(sheet(ldb)['innate-rounds']).toBe('1');
    await asDM(request(app).post('/api/initiative/next'));           // goblin
    await asDM(request(app).post('/api/initiative/next'));           // Mira's next turn
    expect(sheet(ldb)).toMatchObject({ 'innate-on': '', 'innate-rounds': '0', 'innate-used': '1' });
    expect(broadcasts.some(b => b.channel === 'characters' && b.payload.id === 'mira'
      && (b.payload.keys || []).includes('innate-on'))).toBe(true);
  });

  it('ends when the DM ends combat', async () => {
    const { app, ldb } = setup();
    sorcerer(ldb, 8);
    await asDM(request(app).post('/api/initiative/start'));
    await asDM(request(app).post('/api/initiative/end'));
    expect(sheet(ldb)['innate-on']).toBe('');
  });
});
