// Written by Irmak Hakman — 2026-12-15 00:22
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/** YouTube links as tracks: adding one, and playing it through the DM's controls. YouTube itself is faked. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';
import { youtubeId } from '../../lib/youtube.js';

const dm = r => r.set('X-Master-Password', TEST_MASTER_PW);
const youtube = (status, body = {}) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: status === 200, status, json: async () => body })));
afterEach(() => vi.unstubAllGlobals());

describe('youtubeId', () => {
  it('reads every usual form of a link', () => {
    for (const l of ['https://www.youtube.com/watch?v=QrqjLoPbnyY', 'https://youtu.be/QrqjLoPbnyY?t=12', 'https://m.youtube.com/watch?list=x&v=QrqjLoPbnyY',
      'https://music.youtube.com/watch?v=QrqjLoPbnyY', 'https://www.youtube.com/shorts/QrqjLoPbnyY', ' https://www.youtube.com/embed/QrqjLoPbnyY '])
      expect(youtubeId(l)).toBe('QrqjLoPbnyY');
  });
  it('refuses anything else', () => {
    for (const l of ['', null, 'QrqjLoPbnyY', 'https://evil.example/watch?v=QrqjLoPbnyY', 'https://www.youtube.com.evil.example/watch?v=QrqjLoPbnyY',
      'javascript:alert(1)', 'https://www.youtube.com/watch?v=short', 'https://www.youtube.com/@channel'])
      expect(youtubeId(l)).toBe('');
  });
});

describe('POST /api/sounds/youtube', () => {
  it('is the DM’s', async () => {
    const { app } = makeApp();
    expect((await request(app).post('/api/sounds/youtube').send({ url: 'https://youtu.be/QrqjLoPbnyY' })).status).toBe(401);
  });
  it('adds the link under the video’s title, once', async () => {
    youtube(200, { title: 'Sneaky Snitch' });
    const { app, ldb } = makeApp();
    const add = () => dm(request(app).post('/api/sounds/youtube')).send({ url: 'https://youtu.be/QrqjLoPbnyY' });
    const a = await add(), b = await add();
    expect(a.body).toMatchObject({ ok: true, name: 'Sneaky Snitch', url: 'https://www.youtube.com/watch?v=QrqjLoPbnyY' });
    expect(b.body).toMatchObject({ id: a.body.id, existing: true });
    expect(ldb.listSoundFiles()).toHaveLength(1);
  });
  it('refuses a video that may not be played elsewhere, or is gone', async () => {
    const { app, ldb } = makeApp();
    for (const s of [401, 404]) {
      youtube(s);
      expect((await dm(request(app).post('/api/sounds/youtube')).send({ url: 'https://youtu.be/QrqjLoPbnyY' })).status).toBe(400);
    }
    expect(ldb.listSoundFiles()).toHaveLength(0);
  });
  it('still adds the link when YouTube cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const { app } = makeApp();
    const r = await dm(request(app).post('/api/sounds/youtube')).send({ url: 'https://youtu.be/QrqjLoPbnyY' });
    expect(r.body).toMatchObject({ ok: true, name: 'YouTube QrqjLoPbnyY' });
  });
});

describe('the DM’s controls', () => {
  it('play, next and stop reach every client with the link', async () => {
    const { app, ldb, broadcasts } = makeApp();
    ldb.createSoundFile('y1', { name: 'One', url: 'https://www.youtube.com/watch?v=QrqjLoPbnyY', mime_type: 'video/youtube' });
    ldb.createSoundFile('m1', { name: 'Two', url: '/uploads/sounds/two.mp3', mime_type: 'audio/mpeg' });
    ldb.createPlaylist('p', { name: 'Mixed', sounds: ['y1', 'm1'] });
    const ctl = b => dm(request(app).post('/api/sound/control')).send(b);
    await ctl({ action: 'play', playlistId: 'p', trackIndex: 0 });
    expect((await request(app).get('/api/sound/state')).body).toMatchObject({ isPlaying: true, url: 'https://www.youtube.com/watch?v=QrqjLoPbnyY' });
    await ctl({ action: 'next' });
    expect((await request(app).get('/api/sound/state')).body.url).toBe('/uploads/sounds/two.mp3');
    await ctl({ action: 'stop' });
    expect((await request(app).get('/api/sound/state')).body.url).toBe(null);
    expect(JSON.stringify(broadcasts)).toContain('QrqjLoPbnyY');
  });
  it('deleting a link works though it has no file', async () => {
    const { app, ldb } = makeApp();
    ldb.createSoundFile('y1', { name: 'One', url: 'https://www.youtube.com/watch?v=QrqjLoPbnyY', mime_type: 'video/youtube' });
    expect((await dm(request(app).delete('/api/sounds/y1'))).status).toBe(200);
    expect(ldb.listSoundFiles()).toHaveLength(0);
  });
});

describe('the queue', () => {
  const Y = v => 'https://www.youtube.com/watch?v=' + v;
  const setup = () => {
    const t = makeApp();
    for (const i of ['a', 'b', 'c']) t.ldb.createSoundFile(i, { name: i.toUpperCase(), url: `/uploads/sounds/${i}.mp3`, mime_type: 'audio/mpeg' });
    t.ldb.createPlaylist('p', { name: 'P', sounds: ['a', 'b'] });
    t.ctl = b => dm(request(t.app).post('/api/sound/control')).send(b);
    t.state = async () => (await request(t.app).get('/api/sound/state')).body;
    // The server ignores an end reported within seconds of the start.
    t.ended = async () => { const { url } = await t.state(); vi.setSystemTime(Date.now() + 60000); return t.ctl({ action: 'ended', url: 'http://localhost:3000' + url }); };
    return t;
  };
  const only = { toFake: ['Date'] };
  afterEach(() => vi.useRealTimers());

  it('at the end of a track: the queue, then the playlist, then silence', async () => {
    vi.useFakeTimers(only);
    const t = setup();
    await t.ctl({ action: 'play', playlistId: 'p', trackIndex: 0 });
    await dm(request(t.app).post('/api/sound/queue')).send({ soundId: 'c' });
    const heard = ['A'];
    for (let i = 0; i < 3; i++) { await t.ended(); heard.push((await t.state()).name); }
    expect(heard).toEqual(['A', 'C', 'B', null]);
  });
  it('playlist loop goes round', async () => {
    vi.useFakeTimers(only);
    const t = setup();
    await t.ctl({ action: 'loopMode', loopMode: 'playlist' });
    await t.ctl({ action: 'play', playlistId: 'p', trackIndex: 1 });
    await t.ended();
    expect(await t.state()).toMatchObject({ name: 'A', isPlaying: true });
  });
  it('two devices reporting the same end skip only once', async () => {
    vi.useFakeTimers(only);
    const t = setup();
    await t.ctl({ action: 'play', playlistId: 'p', trackIndex: 0 });
    vi.setSystemTime(Date.now() + 60000);
    for (let i = 0; i < 2; i++) await t.ctl({ action: 'ended', url: '/uploads/sounds/a.mp3' });
    expect((await t.state()).name).toBe('B');
  });
  it('starts at once when nothing is on, and Next takes from it first', async () => {
    const t = setup();
    const add = soundId => dm(request(t.app).post('/api/sound/queue')).send({ soundId });
    await add('c');
    expect((await t.state()).name).toBe('C');
    await add('b');
    await t.ctl({ action: 'next' });
    expect((await t.state()).name).toBe('B');
  });
  it('pause and resume keep a queued track', async () => {
    const t = setup();
    await t.ctl({ action: 'play', playlistId: 'p', trackIndex: 0 });
    await dm(request(t.app).post('/api/sound/queue')).send({ soundId: 'c' });
    await t.ctl({ action: 'next' });
    await t.ctl({ action: 'pause', position: 30 });
    expect(await t.state()).toMatchObject({ name: 'C', isPlaying: false, position: 30 });
    await t.ctl({ action: 'resume' });
    expect(await t.state()).toMatchObject({ name: 'C', isPlaying: true, position: 30 });
  });
  it('can be reordered, cut and cleared, by the DM only', async () => {
    const t = setup();
    await t.ctl({ action: 'play', playlistId: 'p', trackIndex: 0 });
    for (const s of ['a', 'b', 'c']) await dm(request(t.app).post('/api/sound/queue')).send({ soundId: s });
    const list = async () => (await dm(request(t.app).get('/api/sound/queue'))).body;
    const [a, b, c] = await list();
    await dm(request(t.app).post('/api/sound/queue/order')).send({ ids: [c.id, a.id, b.id] });
    expect((await list()).map(x => x.name)).toEqual(['C', 'A', 'B']);
    await dm(request(t.app).delete('/api/sound/queue/' + a.id));
    expect((await list()).map(x => x.name)).toEqual(['C', 'B']);
    expect((await request(t.app).get('/api/sound/queue')).status).toBe(401);
    expect((await request(t.app).delete('/api/sound/queue')).status).toBe(401);
    await dm(request(t.app).delete('/api/sound/queue'));
    expect(await list()).toEqual([]);
  });
  it('takes a YouTube link', async () => {
    youtube(200, { title: 'Sneaky Snitch' });
    const t = setup();
    const r = await dm(request(t.app).post('/api/sound/queue')).send({ url: 'https://youtu.be/QrqjLoPbnyY' });
    expect(r.body.name).toBe('Sneaky Snitch');
    expect((await t.state()).url).toBe(Y('QrqjLoPbnyY'));
  });
});

describe('songs players ask for', () => {
  const setup = () => {
    youtube(200, { title: 'Sneaky Snitch' });
    const t = makeApp();
    t.ldb.createCharacter('v1', { name: 'Vesper' });
    t.ask = (url = 'https://youtu.be/QrqjLoPbnyY', id = 'v1') => request(t.app).post('/api/sound/requests').set('X-Character-Id', id).send({ url });
    t.list = async () => (await dm(request(t.app).get('/api/sound/requests'))).body;
    t.answer = async b => dm(request(t.app).post('/api/sound/requests/' + (await t.list())[0].id)).send(b);
    t.state = async () => (await request(t.app).get('/api/sound/state')).body;
    return t;
  };
  it('nothing plays until the DM says yes, then it plays for everyone', async () => {
    const t = setup();
    expect((await t.ask()).body).toMatchObject({ ok: true, name: 'Sneaky Snitch' });
    expect((await t.state()).url).toBe(null);
    expect(await t.list()).toMatchObject([{ by: 'Vesper', name: 'Sneaky Snitch' }]);
    expect((await t.answer({ approve: true })).status).toBe(200);
    expect(await t.state()).toMatchObject({ isPlaying: true, name: 'Sneaky Snitch' });
    expect(await t.list()).toEqual([]);
  });
  it('into the queue, or refused', async () => {
    const t = setup();
    t.ldb.createSoundFile('a', { name: 'A', url: '/a.mp3', mime_type: 'audio/mpeg' });
    t.ldb.createPlaylist('p', { name: 'P', sounds: ['a'] });
    await dm(request(t.app).post('/api/sound/control')).send({ action: 'play', playlistId: 'p', trackIndex: 0 });
    await t.ask(); await t.answer({ approve: true, queue: true });
    expect((await t.state()).name).toBe('A');
    expect((await dm(request(t.app).get('/api/sound/queue'))).body).toMatchObject([{ name: 'Sneaky Snitch', by: 'Vesper' }]);
    await t.ask(); await t.answer({ approve: false });
    expect((await t.state()).name).toBe('A');
    expect(await t.list()).toEqual([]);
  });
  it('only a character may ask and only the DM may see or answer', async () => {
    const t = setup();
    expect((await request(t.app).post('/api/sound/requests').send({ url: 'https://youtu.be/QrqjLoPbnyY' })).status).toBe(401);
    expect((await t.ask(undefined, 'nobody')).status).toBe(401);
    await t.ask();
    const [{ id }] = await t.list();
    expect((await request(t.app).get('/api/sound/requests').set('X-Character-Id', 'v1')).status).toBe(401);
    expect((await request(t.app).post('/api/sound/requests/' + id).set('X-Character-Id', 'v1').send({ approve: true })).status).toBe(401);
  });
  it('takes no other links, no song twice and three at most', async () => {
    const t = setup();
    expect((await t.ask('https://evil.example/x')).status).toBe(400);
    const st = [];
    for (const v of ['AAAAAAAAAAA', 'AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC', 'DDDDDDDDDDD']) st.push((await t.ask('https://youtu.be/' + v)).status);
    expect(st).toEqual([200, 409, 200, 200, 409]);
  });
});
