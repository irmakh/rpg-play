// Written by Irmak Hakman — 2026-12-12 18:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bug 22 (2026-12-12): deleting a character left its token, initiative entry,
 * picture records and uploaded files behind, and had no Undo.
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const asDM = (a) => a.set('X-Master-Password', TEST_MASTER_PW);

function setup() {
  let t = 1000;
  const made = makeApp({ now: () => t });
  const { ldb } = made;
  ldb.createCharacter('mira', { name: 'Mira', dataJson: JSON.stringify({ name: 'Mira' }) });
  ldb.createCharacter('bob', { name: 'Bob', dataJson: JSON.stringify({ name: 'Bob' }) });
  ldb.createInitEntry('e-mira', { name: 'Mira', roll: 20, charId: 'mira' });
  ldb.createInitEntry('e-cat', { name: 'Cat', roll: 15 });
  ldb.createInitEntry('e-bob', { name: 'Bob', roll: 10, charId: 'bob' });
  ldb.createTableToken('t-mira', { name: 'Mira', type: 'character', linkedId: 'mira', initiativeId: 'e-mira' });
  ldb.createTableToken('t-cat', { name: 'Cat', type: 'companion', assignedCharId: 'mira', initiativeId: 'e-cat' });
  ldb.createTableToken('t-bob', { name: 'Bob', type: 'character', linkedId: 'bob', initiativeId: 'e-bob' });
  ldb.createMedia('m1', { charId: 'mira', originalName: 'p.png', mimeType: 'image/png',
    dataUrl: '/uploads/mira.png', thumbUrl: '/uploads/mira_thumb.webp', mediumUrl: '', isPortrait: 1 });
  return { ...made, advance: (ms) => { t += ms; } };
}

describe('deleting a character', () => {
  it('takes its tokens, companions, initiative entries and pictures with it', async () => {
    const { app, ldb } = setup();
    const res = await asDM(request(app).delete('/api/characters/mira'));
    expect(res.status).toBe(200);
    expect(res.body.undoId).toBeTruthy();
    expect(ldb.getCharacter('mira')).toBeFalsy();
    expect(ldb.getTableToken('t-mira')).toBeFalsy();
    expect(ldb.getTableToken('t-cat')).toBeFalsy();
    expect(ldb.getInitEntry('e-mira')).toBeFalsy();
    expect(ldb.getInitEntry('e-cat')).toBeFalsy();
    expect(ldb.listMedia('mira')).toEqual([]);
    // Others are untouched.
    expect(ldb.getTableToken('t-bob')).toBeTruthy();
    expect(ldb.getInitEntry('e-bob')).toBeTruthy();
  });

  it('keeps the picture files until the undo runs out', async () => {
    const { app, deletedFiles, undo, advance } = setup();
    await asDM(request(app).delete('/api/characters/mira'));
    expect(deletedFiles).toEqual([]);
    advance(11 * 60000);
    undo.sweep();
    expect(deletedFiles).toEqual(expect.arrayContaining(['/uploads/mira.png', '/uploads/mira_thumb.webp']));
  });

  it('Undo brings everything back', async () => {
    const { app, ldb } = setup();
    const res = await asDM(request(app).delete('/api/characters/mira'));
    const back = await asDM(request(app).post('/api/undo/' + res.body.undoId));
    expect(back.status).toBe(200);
    expect(ldb.getCharacter('mira').name).toBe('Mira');
    expect(ldb.getTableToken('t-mira').initiativeId).toBe('e-mira');
    expect(ldb.getTableToken('t-cat')).toBeTruthy();
    expect(ldb.getInitEntry('e-cat')).toBeTruthy();
    expect(ldb.listMedia('mira')).toHaveLength(1);
  });

  it('moves the turn on when it was theirs, and Undo gives it back', async () => {
    const { app, ldb } = setup();
    await asDM(request(app).post('/api/initiative/start'));
    expect(ldb.getInitState().currentId).toBe('e-mira');
    const res = await asDM(request(app).delete('/api/characters/mira'));
    expect(ldb.getInitState().currentId).toBe('e-bob');
    await asDM(request(app).post('/api/undo/' + res.body.undoId));
    expect(ldb.getInitState().currentId).toBe('e-mira');
  });
});
