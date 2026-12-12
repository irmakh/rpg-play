// Written by Irmak Hakman — 2026-12-12 15:35
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bugs 6 and 7 (2026-12-12). Removing the creature whose turn it is — its
 * initiative entry or its token — moved the turn on without the start-of-turn
 * steps Next runs: the next creature kept its used reaction and movement, and
 * its player got no "your turn" notice. Starting combat left movement made
 * before the fight counting against the first turn.
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const asDM = (a) => a.set('X-Master-Password', TEST_MASTER_PW);

function setup() {
  const made = makeApp();
  const { ldb, hashPassword, ctx } = made;
  ldb.createCharacter('mira', { name: 'Mira', passwordHash: hashPassword('mira-pw'), dataJson: JSON.stringify({ name: 'Mira' }) });
  ldb.createInitEntry('e-gob', { name: 'Goblin', roll: 20, monsterId: 'm1' });
  ldb.createInitEntry('e-mira', { name: 'Mira', roll: 10, charId: 'mira' });
  ldb.createTableToken('t-gob', { name: 'Goblin', type: 'monster', initiativeId: 'e-gob', hpCurrent: 7, hpMax: 7 });
  ldb.createTableToken('t-mira', { name: 'Mira', type: 'character', linkedId: 'mira', initiativeId: 'e-mira', hpCurrent: 20, hpMax: 24 });
  const sent = [];
  const orig = ctx.notify;
  ctx.notify = (n) => { sent.push(n); return orig(n); };
  return { ...made, sent };
}

// Mira has used her reaction and moved 30 ft on the goblin's turn.
function miraSpent(ldb) {
  ldb.updateTableToken('t-mira', { turnUse: JSON.stringify({ reaction: true }), movedFt: 30 });
}
const tok = (ldb, id) => ldb.getTableToken(id);
const used = (ldb, id) => Object.values(JSON.parse(tok(ldb, id).turnUse || '{}')).some(Boolean);

describe('removing the creature whose turn it is starts the next turn', () => {
  it('by deleting its initiative entry', async () => {
    const { app, ldb, sent } = setup();
    await asDM(request(app).post('/api/initiative/start'));
    miraSpent(ldb);
    const res = await asDM(request(app).delete('/api/initiative/entries/e-gob'));
    expect(res.status).toBe(200);
    expect(ldb.getInitState().currentId).toBe('e-mira');
    expect(used(ldb, 't-mira')).toBe(false);
    expect(tok(ldb, 't-mira').movedFt).toBe(0);
    expect(sent.some(n => n.kind === 'your-turn' && n.to === 'mira')).toBe(true);
  });

  it('by deleting its token', async () => {
    const { app, ldb, sent } = setup();
    await asDM(request(app).post('/api/initiative/start'));
    miraSpent(ldb);
    const res = await asDM(request(app).delete('/api/table/tokens/t-gob'));
    expect(res.status).toBe(200);
    expect(ldb.getInitState().currentId).toBe('e-mira');
    expect(used(ldb, 't-mira')).toBe(false);
    expect(tok(ldb, 't-mira').movedFt).toBe(0);
    expect(sent.some(n => n.kind === 'your-turn' && n.to === 'mira')).toBe(true);
  });

  it('leaves the turn alone when someone else is removed', async () => {
    const { app, ldb, sent } = setup();
    await asDM(request(app).post('/api/initiative/start'));
    await asDM(request(app).post('/api/initiative/next'));     // Mira's turn
    miraSpent(ldb);
    sent.length = 0;
    await asDM(request(app).delete('/api/table/tokens/t-gob'));
    expect(ldb.getInitState().currentId).toBe('e-mira');
    expect(used(ldb, 't-mira')).toBe(true);
    expect(tok(ldb, 't-mira').movedFt).toBe(30);
    expect(sent.some(n => n.kind === 'your-turn')).toBe(false);
  });
});

// Bug 13 (2026-12-12): the DM renaming a token left the old name in initiative.
describe('renaming a token', () => {
  it('renames its initiative entry too', async () => {
    const { app, ldb, broadcasts } = setup();
    const res = await asDM(request(app).put('/api/table/tokens/t-mira')).send({ name: 'Mira the Bold' });
    expect(res.status).toBe(200);
    expect(ldb.getInitEntry('e-mira').name).toBe('Mira the Bold');
    expect(broadcasts.some(b => b.channel === 'initiative')).toBe(true);
  });
});

describe('starting combat', () => {
  it('clears movement made before the fight', async () => {
    const { app, ldb } = setup();
    ldb.updateTableToken('t-gob', { movedFt: 45 });
    ldb.updateTableToken('t-mira', { movedFt: 20 });
    await asDM(request(app).post('/api/initiative/start'));
    expect(tok(ldb, 't-gob').movedFt).toBe(0);
    expect(tok(ldb, 't-mira').movedFt).toBe(0);
  });
});
