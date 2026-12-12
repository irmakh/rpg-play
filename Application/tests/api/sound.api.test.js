// Written by Irmak Hakman — 2026-12-12 14:33
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * API integration tests for /api/sound — playback is per campaign.
 *
 * Two campaigns running at the same time are two separate sessions: each has
 * its own track, position, loop mode and volume, and neither can hear or
 * disturb the other. Before this, one shared object meant whichever campaign
 * pressed play last decided what every other campaign's client heard on load.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const HIGHMOOR  = 'campaign-highmoor';
const WEST = 'campaign-riverford';

// A campaign's DM: the master password plus the campaign the request is for.
const asDM = (a, campaignId) =>
  a.set('X-Master-Password', TEST_MASTER_PW).set('X-Campaign-Id', campaignId);
const asPlayer = (a, campaignId) => a.set('X-Campaign-Id', campaignId);

function setup() {
  const { app, ldb, ldbFor, broadcasts } = makeApp();

  // Each campaign gets its own database, as in production (one SQLite file per
  // campaign), so each library is seeded into its own store.
  const highmoor = ldbFor(HIGHMOOR);
  highmoor.createSoundFile('snd-tavern', { name: 'Tavern Brawl', url: '/uploads/sounds/tavern.mp3' });
  highmoor.createSoundFile('snd-chase',  { name: 'Chase',        url: '/uploads/sounds/chase.mp3' });
  highmoor.createPlaylist('pl-highmoor', { name: 'Highmoor', sounds: ['snd-tavern', 'snd-chase'] });

  const west = ldbFor(WEST);
  west.createSoundFile('snd-dirge', { name: 'Dirge', url: '/uploads/sounds/dirge.mp3' });
  west.createPlaylist('pl-west', { name: 'Riverford', sounds: ['snd-dirge'] });

  return { app, ldb, ldbFor, broadcasts };
}

const play = (app, campaignId, playlistId, trackIndex = 0, extra = {}) =>
  asDM(request(app).post('/api/sound/control'), campaignId)
    .send({ action: 'play', playlistId, trackIndex, ...extra });

const state = (app, campaignId) =>
  asPlayer(request(app).get('/api/sound/state'), campaignId);

describe('sound playback state is per campaign', () => {
  it('starts silent in a campaign that has never played anything', async () => {
    const { app } = setup();
    const res = await state(app, HIGHMOOR);
    expect(res.status).toBe(200);
    expect(res.body.isPlaying).toBe(false);
    expect(res.body.url).toBe(null);
    expect(res.body.name).toBe(null);
  });

  it('does not leak one campaign’s track into another campaign', async () => {
    const { app } = setup();
    await play(app, HIGHMOOR, 'pl-highmoor', 0);

    // The whole point: Riverford must still be silent.
    const west = await state(app, WEST);
    expect(west.body.isPlaying).toBe(false);
    expect(west.body.name).toBe(null);

    const highmoor = await state(app, HIGHMOOR);
    expect(highmoor.body.isPlaying).toBe(true);
    expect(highmoor.body.name).toBe('Tavern Brawl');
  });

  it('lets two campaigns play different tracks at the same time', async () => {
    const { app } = setup();
    await play(app, HIGHMOOR,  'pl-highmoor',  0);
    await play(app, WEST, 'pl-west', 0);

    const highmoor  = await state(app, HIGHMOOR);
    const west = await state(app, WEST);

    expect(highmoor.body.name).toBe('Tavern Brawl');
    expect(west.body.name).toBe('Dirge');
    expect(highmoor.body.isPlaying).toBe(true);
    expect(west.body.isPlaying).toBe(true);
    // Starting the second one must not have disturbed the first.
    expect(highmoor.body.playlistId).toBe('pl-highmoor');
    expect(west.body.playlistId).toBe('pl-west');
  });

  it('stops only the campaign that asked to stop', async () => {
    const { app } = setup();
    await play(app, HIGHMOOR,  'pl-highmoor',  0);
    await play(app, WEST, 'pl-west', 0);

    await asDM(request(app).post('/api/sound/control'), WEST).send({ action: 'stop' });

    expect((await state(app, WEST)).body.isPlaying).toBe(false);
    const highmoor = await state(app, HIGHMOOR);
    expect(highmoor.body.isPlaying).toBe(true);
    expect(highmoor.body.name).toBe('Tavern Brawl');
  });

  it('pauses one campaign without pausing the other', async () => {
    const { app } = setup();
    await play(app, HIGHMOOR,  'pl-highmoor',  0);
    await play(app, WEST, 'pl-west', 0);

    await asDM(request(app).post('/api/sound/control'), HIGHMOOR).send({ action: 'pause', position: 12.5 });

    const highmoor = await state(app, HIGHMOOR);
    expect(highmoor.body.isPlaying).toBe(false);
    expect(highmoor.body.currentPosition).toBeCloseTo(12.5, 3);
    expect(highmoor.body.name).toBe('Tavern Brawl');       // paused, not cleared

    expect((await state(app, WEST)).body.isPlaying).toBe(true);
  });

  it('advances the right campaign’s playlist on next', async () => {
    const { app } = setup();
    await play(app, HIGHMOOR,  'pl-highmoor',  0);
    await play(app, WEST, 'pl-west', 0);

    await asDM(request(app).post('/api/sound/control'), HIGHMOOR).send({ action: 'next' });

    // Highmoor moves to its own second track; before this fix "next" read the shared
    // playlistId and could walk another campaign's list entirely.
    const highmoor = await state(app, HIGHMOOR);
    expect(highmoor.body.trackIndex).toBe(1);
    expect(highmoor.body.name).toBe('Chase');

    const west = await state(app, WEST);
    expect(west.body.trackIndex).toBe(0);
    expect(west.body.name).toBe('Dirge');
  });

  it('keeps loop mode, seek position and volume separate', async () => {
    const { app } = setup();
    await play(app, HIGHMOOR,  'pl-highmoor',  0);
    await play(app, WEST, 'pl-west', 0);

    await asDM(request(app).post('/api/sound/control'), HIGHMOOR).send({ action: 'loopMode', loopMode: 'playlist' });
    await asDM(request(app).post('/api/sound/control'), HIGHMOOR).send({ action: 'volume', volume: 0.25 });
    await asDM(request(app).post('/api/sound/control'), WEST).send({ action: 'loopMode', loopMode: 'track' });
    await asDM(request(app).post('/api/sound/control'), WEST).send({ action: 'seek', position: 42 });

    const highmoor  = (await state(app, HIGHMOOR)).body;
    const west = (await state(app, WEST)).body;

    expect(highmoor.loopMode).toBe('playlist');
    expect(highmoor.volume).toBe(0.25);
    expect(west.loopMode).toBe('track');
    expect(west.volume).toBe(1);
    expect(west.currentPosition).toBeGreaterThanOrEqual(42);
    expect(highmoor.currentPosition).toBeLessThan(42);
  });

  // A volume of 0 is silence. `parseFloat(v) || 1` used to store it as full volume.
  it('keeps a volume of 0, and a bad value leaves the volume alone', async () => {
    const { app } = setup();
    await play(app, HIGHMOOR, 'pl-highmoor', 0);
    const vol = v => asDM(request(app).post('/api/sound/control'), HIGHMOOR).send({ action: 'volume', volume: v });
    await vol(0.4);
    await vol(0);
    expect((await state(app, HIGHMOOR)).body.volume).toBe(0);
    await vol(0.3);
    await vol('loud');
    expect((await state(app, HIGHMOOR)).body.volume).toBe(0.3);
  });

  it('sends every sound event only to the campaign it belongs to', async () => {
    const { app, broadcasts } = setup();
    await play(app, HIGHMOOR,  'pl-highmoor',  0);
    await play(app, WEST, 'pl-west', 0);
    await asDM(request(app).post('/api/sound/control'), HIGHMOOR).send({ action: 'next' });

    const sound = broadcasts.filter(b => b.channel === 'sound');
    expect(sound).toHaveLength(3);
    expect(sound.every(b => b.campaignId === HIGHMOOR || b.campaignId === WEST)).toBe(true);

    // Nothing addressed to Riverford may carry an Highmoor track, and vice versa.
    const westNames = sound.filter(b => b.campaignId === WEST).map(b => b.payload.name);
    const amnNames  = sound.filter(b => b.campaignId === HIGHMOOR).map(b => b.payload.name);
    expect(westNames).toEqual(['Dirge']);
    expect(amnNames).toEqual(['Tavern Brawl', 'Chase']);
  });

  it('still refuses control from a non-DM', async () => {
    const { app } = setup();
    const res = await asPlayer(request(app).post('/api/sound/control'), HIGHMOOR)
      .send({ action: 'play', playlistId: 'pl-highmoor', trackIndex: 0 });
    expect(res.status).toBe(401);
    expect((await state(app, HIGHMOOR)).body.isPlaying).toBe(false);
  });

  it('reports position for the asking campaign only', async () => {
    const { app } = setup();
    await play(app, HIGHMOOR, 'pl-highmoor', 0, { position: 30 });

    const highmoor = (await state(app, HIGHMOOR)).body;
    expect(highmoor.currentPosition).toBeGreaterThanOrEqual(30);

    const west = (await state(app, WEST)).body;
    expect(west.currentPosition).toBe(0);
  });
});

describe('POST /api/sounds/upload (raw file)', () => {
  const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2000, 7)]);
  const upload = (app, body, { name = 'Rain', type = 'audio/mpeg', dm = true } = {}) => {
    let r = request(app).post('/api/sounds/upload?name=' + encodeURIComponent(name))
      .set('X-Campaign-Id', HIGHMOOR).set('Content-Type', type);
    if (dm) r = r.set('X-Master-Password', TEST_MASTER_PW);
    return r.send(body);
  };

  it('saves the file to disk and adds it to the library', async () => {
    const { app, ldbFor, uploadsDir } = makeApp();
    const res = await upload(app, MP3, { name: 'Yağmur Sesi' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Yağmur Sesi');
    const onDisk = path.join(uploadsDir, 'sounds', path.basename(res.body.url));
    expect(fs.readFileSync(onDisk).equals(MP3)).toBe(true);
    expect(fs.existsSync(onDisk + '.part')).toBe(false);
    expect(ldbFor(HIGHMOOR).listSoundFiles().map(s => s.name)).toContain('Yağmur Sesi');
  });

  it('refuses a file over the limit and leaves nothing behind', async () => {
    const { app, ldbFor, uploadsDir } = makeApp({ maxSoundBytes: 1000 });
    const res = await upload(app, MP3);
    expect(res.status).toBe(413);
    expect(res.body.code).toBe('TOO_LARGE');
    expect(ldbFor(HIGHMOOR).listSoundFiles()).toHaveLength(0);
    const dir = path.join(uploadsDir, 'sounds');
    expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([]);
  });

  it('needs the DM', async () => {
    const { app } = makeApp();
    expect((await upload(app, MP3, { dm: false })).status).toBe(401);
  });

  it('refuses a type that is not audio, and a missing name', async () => {
    const { app } = makeApp();
    expect((await upload(app, MP3, { type: 'text/html' })).status).toBe(400);
    expect((await upload(app, MP3, { name: '' })).status).toBe(400);
  });
});
