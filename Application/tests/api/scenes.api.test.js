// Written by Irmak Hakman — 2026-12-04 01:20
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Scenes API (v387): DM-only CRUD, ordering, undo of a delete, and switching
 * the table — waiting screen up first, map, music, players back last — with
 * the same warning as Prepare Map when the table has tokens or initiative.
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const asDM = (a) => a.set('X-Master-Password', TEST_MASTER_PW);

function setup() {
  const made = makeApp();
  const { ldb } = made;
  ldb.createPreparedMap('map-1', { name: 'Caravan yards', createdAt: new Date().toISOString(),
    preparedTokens: JSON.stringify([{ id: 'p1', name: 'Guard', type: 'npc', x: 1, y: 1 }]) });
  ldb.createSoundFile('snd-1', { name: 'Market day', url: '/sounds/market.mp3' });
  ldb.createSoundFile('snd-2', { name: 'Evening', url: '/sounds/evening.mp3' });
  ldb.createPlaylist('pl-1', { name: 'Market', sounds: ['snd-1', 'snd-2'] });
  ldb.createWaitingScreen('ws-1', { name: 'Lanterns', imageUrl: '/uploads/waiting/l.jpg' });
  return made;
}
const make = (app, body) => asDM(request(app).post('/api/scenes')).send(body);

describe('scenes — managing them', () => {
  it('is DM-only', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/scenes')).status).toBe(401);
    expect((await request(app).post('/api/scenes').send({ name: 'x' })).status).toBe(401);
  });

  it('creates at the end of the list, edits, and reorders', async () => {
    const { app } = setup();
    const a = (await make(app, { name: 'A' })).body.scene;
    const b = (await make(app, { name: 'B' })).body.scene;
    expect(b.sortOrder).toBe(a.sortOrder + 1);
    await asDM(request(app).put('/api/scenes/' + a.id)).send({ name: 'A2', musicMode: 'stop' });
    await asDM(request(app).post('/api/scenes/order')).send({ ids: [b.id, a.id] });
    const list = (await asDM(request(app).get('/api/scenes'))).body.scenes;
    expect(list.map(s => s.name)).toEqual(['B', 'A2']);
    expect(list[1].musicMode).toBe('stop');
  });

  it('a deleted scene comes back with undo', async () => {
    const { app, ldb } = setup();
    const a = (await make(app, { name: 'A', preparedMapId: 'map-1' })).body.scene;
    const del = await asDM(request(app).delete('/api/scenes/' + a.id));
    expect(ldb.getScene(a.id)).toBeNull();
    await asDM(request(app).post('/api/undo/' + del.body.undoId));
    expect(ldb.getScene(a.id).preparedMapId).toBe('map-1');
  });
});

describe('scenes — switching the table', () => {
  const full = { name: 'Caravan', preparedMapId: 'map-1', musicMode: 'play', playlistId: 'pl-1', trackIndex: 1,
    waitingMode: 'show', waitingScreenId: 'ws-1', waitingThen: 'back' };

  it('runs the steps in order: screen up, map, music, players back', async () => {
    const { app, ldb, broadcasts } = setup();
    const s = (await make(app, full)).body.scene;
    broadcasts.length = 0;
    const res = await asDM(request(app).post(`/api/scenes/${s.id}/activate`)).send({});
    expect(res.status).toBe(200);
    expect(res.body.done).toEqual(['waiting-show', 'map', 'music-play', 'waiting-back']);
    expect(res.body.tokensPlaced).toBe(1);

    // The order players see: parked before the map changes, back after it.
    const seq = broadcasts.map(b => b.channel === 'waiting-screen' ? (b.payload.active ? 'park' : 'back')
      : b.channel === 'table' && b.payload.action === 'map-updated' ? 'map'
      : b.channel === 'sound' ? 'music' : null).filter(Boolean);
    expect(seq).toEqual(['park', 'map', 'music', 'back']);

    expect(ldb.listTableTokens().map(t => t.name)).toEqual(['Guard']);
    expect(ldb.getTableState().waitingScreenId).toBe('');
    const sound = (await request(app).get('/api/sound/state')).body;
    expect(sound.name).toBe('Evening');
    expect(sound.isPlaying).toBe(true);
    // It is the one highlighted as used last.
    expect((await asDM(request(app).get('/api/scenes'))).body.currentId).toBe(s.id);
  });

  it('keeps the screen up when the scene says so', async () => {
    const { app, ldb } = setup();
    const s = (await make(app, { ...full, waitingThen: 'keep' })).body.scene;
    await asDM(request(app).post(`/api/scenes/${s.id}/activate`)).send({});
    expect(ldb.getTableState().waitingScreenId).toBe('ws-1');
  });

  it('asks before clearing a table that has tokens, and changes nothing until told', async () => {
    const { app, ldb } = setup();
    ldb.createTableToken('t-old', { name: 'Goblin', type: 'monster', x: 1, y: 1 });
    const s = (await make(app, full)).body.scene;
    const res = await asDM(request(app).post(`/api/scenes/${s.id}/activate`)).send({});
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ needsConfirm: true, tokens: 1 });
    expect(ldb.getTableState().waitingScreenId).toBe('');
    expect(ldb.listTableTokens().map(t => t.name)).toEqual(['Goblin']);

    const forced = await asDM(request(app).post(`/api/scenes/${s.id}/activate`)).send({ force: true });
    expect(forced.status).toBe(200);
    expect(ldb.listTableTokens().map(t => t.name)).toEqual(['Guard']);
  });

  it('a scene without a map never asks, even on a busy table', async () => {
    const { app, ldb } = setup();
    ldb.createTableToken('t-old', { name: 'Goblin', type: 'monster', x: 1, y: 1 });
    const s = (await make(app, { name: 'Music only', musicMode: 'stop' })).body.scene;
    const res = await asDM(request(app).post(`/api/scenes/${s.id}/activate`)).send({});
    expect(res.status).toBe(200);
    expect(res.body.done).toEqual(['music-stop']);
    expect(ldb.listTableTokens()).toHaveLength(1);
  });

  it('reports what it refers to that is gone, and does the rest', async () => {
    const { app } = setup();
    const s = (await make(app, { name: 'Old', preparedMapId: 'gone', musicMode: 'stop' })).body.scene;
    const res = await asDM(request(app).post(`/api/scenes/${s.id}/activate`)).send({});
    expect(res.body.missing).toEqual(['map']);
    expect(res.body.done).toEqual(['music-stop']);
  });
});
