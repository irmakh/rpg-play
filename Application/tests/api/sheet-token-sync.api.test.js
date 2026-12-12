// Written by Irmak Hakman — 2026-12-12 17:50
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bugs 20 and 21 (2026-12-12), a sheet's values on its map token:
 *  20  speed 0 became 30, and a total of -10 ft lost its sign and became 10
 *  21  a blank Max HP set the token to 0/0 when current HP changed
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';
import { speedFt } from '../../lib/speed.js';

const PW = 'mira-pw';
const asMira = (a) => a.set('X-Character-Id', 'mira').set('X-Character-Password', PW);
const asDM = (a) => a.set('X-Master-Password', TEST_MASTER_PW);

function setup(data = {}) {
  const made = makeApp();
  const { ldb, hashPassword } = made;
  ldb.createCharacter('mira', { name: 'Mira', passwordHash: hashPassword(PW),
    dataJson: JSON.stringify({ name: 'Mira', hpcur: '20', hpmax: '24', dex: '12', ...data }) });
  ldb.createTableToken('t-mira', { name: 'Mira', type: 'character', linkedId: 'mira', hpCurrent: 20, hpMax: 24, speed: 30 });
  return made;
}
const save = (app, data) => asMira(request(app).put('/api/characters/mira')).send({ name: 'Mira', data: { name: 'Mira', dex: '12', ...data } });

describe('speedFt', () => {
  it('keeps 0, reads a sign, and falls back only when there is no number', () => {
    expect(speedFt('0')).toBe(0);
    expect(speedFt('0 ft')).toBe(0);
    expect(speedFt('25 ft')).toBe(25);
    expect(speedFt('-10 ft')).toBe(0);
    expect(speedFt('')).toBe(30);
    expect(speedFt(undefined)).toBe(30);
    expect(speedFt(40)).toBe(40);
  });
});

describe('speed on the token (bug 20)', () => {
  it('a base speed of 0 stays 0', async () => {
    const { app, ldb } = setup();
    const res = await save(app, { 'speed-base': '0', hpcur: '20', hpmax: '24' });
    expect(res.status).toBe(200);
    expect(JSON.parse(ldb.getCharacter('mira').dataJson).speed).toBe('0 ft');
    expect(ldb.getTableToken('t-mira').speed).toBe(0);
  });

  it('a negative total counts as 0, on the sheet and the token alike', async () => {
    const { app, ldb } = setup();
    await save(app, { 'speed-base': '30', 'speed-bonus': '-40', hpcur: '20', hpmax: '24' });
    expect(JSON.parse(ldb.getCharacter('mira').dataJson).speed).toBe('0 ft');
    expect(ldb.getTableToken('t-mira').speed).toBe(0);
  });

  it('the DM setting a token to speed 0 keeps 0', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).put('/api/table/tokens/t-mira')).send({ speed: 0 });
    expect(ldb.getTableToken('t-mira').speed).toBe(0);
  });
});

describe('a blank Max HP (bug 21)', () => {
  it('leaves the token\'s maximum alone when current HP changes', async () => {
    const { app, ldb } = setup();
    await save(app, { hpcur: '15', hpmax: '' });
    const tok = ldb.getTableToken('t-mira');
    expect(tok.hpMax).toBe(24);
    expect(tok.hpCurrent).toBe(15);
  });

  it('still caps current HP at a Max HP that is filled in', async () => {
    const { app, ldb } = setup();
    await save(app, { hpcur: '40', hpmax: '30' });
    const tok = ldb.getTableToken('t-mira');
    expect(tok).toMatchObject({ hpMax: 30, hpCurrent: 30 });
  });
});
