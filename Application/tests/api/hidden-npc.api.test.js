// Written by Irmak Hakman — 2026-12-12 14:36
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bug 36 (2026-12-12). Changing a hidden NPC's sheet, rolling its initiative or
 * starting its turn sent its whole token to every player, and its initiative
 * entry was listed to them. Now these go to the DM only.
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const asDM = (a) => a.set('X-Master-Password', TEST_MASTER_PW);

function setup() {
  const made = makeApp();
  const { ldb } = made;
  ldb.createCharacter('npc-spy', { name: 'Spy', charType: 'npc', dataJson: JSON.stringify({ name: 'Spy', hpcur: '20', hpmax: '20' }) });
  ldb.createTableToken('t-spy', { name: 'Spy', type: 'npc', linkedId: 'npc-spy', hpCurrent: 20, hpMax: 20, visible: false, movedFt: 15 });
  ldb.createTableToken('t-guard', { name: 'Guard', type: 'custom', hpCurrent: 9, hpMax: 9, visible: true });
  return made;
}

const tokenSends = (broadcasts, id) => broadcasts.filter(b => b.channel === 'table'
  && b.payload && b.payload.token && b.payload.token.id === id);

describe('a hidden NPC stays with the DM', () => {
  it('a sheet change sends its token to the DM only', async () => {
    const { app, broadcasts } = setup();
    const res = await asDM(request(app).patch('/api/characters/npc-spy')).send({ patch: { hpcur: '12' } });
    expect(res.status).toBe(200);
    const sent = tokenSends(broadcasts, 't-spy');
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every(b => b.dmOnly)).toBe(true);
  });

  it('rolling its initiative sends its token to the DM only, and players are not listed its entry', async () => {
    const { app, broadcasts } = setup();
    const add = await asDM(request(app).post('/api/initiative/entries')).send({ name: 'Spy', roll: 14, charId: 'npc-spy' });
    expect(add.status).toBe(200);
    const sent = tokenSends(broadcasts, 't-spy');
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every(b => b.dmOnly)).toBe(true);

    const player = await request(app).get('/api/initiative');
    expect(player.body.entries.map(e => e.name)).not.toContain('Spy');
    const dm = await asDM(request(app).get('/api/initiative'));
    expect(dm.body.entries.map(e => e.name)).toContain('Spy');
  });

  it('its turn starting sends its token to the DM only', async () => {
    const { app, ldb, broadcasts } = setup();
    await asDM(request(app).post('/api/initiative/entries')).send({ name: 'Spy', roll: 14, charId: 'npc-spy' });
    ldb.createInitEntry('e-guard', { name: 'Guard', roll: 20 });
    ldb.updateTableToken('t-guard', { initiativeId: 'e-guard' });
    await asDM(request(app).post('/api/initiative/start'));
    ldb.updateTableToken('t-spy', { movedFt: 10 });
    broadcasts.length = 0;
    await asDM(request(app).post('/api/initiative/next'));
    const sent = tokenSends(broadcasts, 't-spy');
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every(b => b.dmOnly)).toBe(true);
  });

  it('once shown, its entry is listed and its changes go to everyone', async () => {
    const { app, ldb, broadcasts } = setup();
    ldb.updateTableToken('t-spy', { visible: true });
    await asDM(request(app).post('/api/initiative/entries')).send({ name: 'Spy', roll: 14, charId: 'npc-spy' });
    expect((await request(app).get('/api/initiative')).body.entries.map(e => e.name)).toContain('Spy');
    broadcasts.length = 0;
    await asDM(request(app).patch('/api/characters/npc-spy')).send({ patch: { hpcur: '12' } });
    expect(tokenSends(broadcasts, 't-spy').some(b => !b.dmOnly)).toBe(true);
  });
});
