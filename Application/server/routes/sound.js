// Written by Irmak Hakman — 2026-12-15 00:22
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

import fs from 'fs';
import { AsyncLocalStorage } from 'async_hooks';
import { YOUTUBE_MIME, youtubeId, youtubeUrl, youtubeLookup } from '../../lib/youtube.js';

export default function register(app, ctx) {
  const { ldb, masterAuth, charAuth, getCharacter, saveUploadFile, broadcast, genId } = ctx;
  // Older harnesses register these routes without the campaign helper; then
  // every request shares one key, which is exactly the pre-campaign behaviour.
  const currentCampaignId = ctx.currentCampaignId || (() => '');

  const AUDIO_MIME = new Set(['audio/mpeg','audio/wav','audio/ogg','audio/webm','audio/flac','audio/mp4','audio/aac','audio/x-m4a','video/mpeg']);

  // A sound file sent raw (POST /api/sounds/upload) may be this large. Base64
  // inside JSON could never get there: 250 MB is a 334 MB string, past the
  // 200 MB body limit, and held in memory several times over.
  const MAX_SOUND_BYTES = ctx.MAX_SOUND_BYTES || 250 * 1024 * 1024;   // tests pass a smaller one
  const TOO_LARGE = { error: 'Sound files can be at most 250 MB.', code: 'TOO_LARGE' };

  // Two reports of the same track ending come close together.
  const ENDED_GUARD_MS = ctx.ENDED_GUARD_MS ?? 3000;

  // What is playing, per campaign. Two groups at two tables are two separate
  // sessions: each has its own track, position, loop mode and volume, and
  // broadcast() already delivers a sound event only to its own campaign's
  // clients. One shared object would have let whichever campaign pressed play
  // last decide what every other campaign's client hears on load.
  //
  // In memory, like the single-campaign version it replaces: a restart stops the
  // music everywhere rather than resurrecting a track nobody is listening to.
  const playback = new Map();   // campaignId -> playback state

  const emptyPlayback = () => ({
    isPlaying: false, playlistId: null, trackIndex: 0, url: null, name: null, volume: 1.0,
    queued: false, position: 0, positionSetAt: null, duration: 0, loopMode: 'none',
  });

  // '' keys an install with no campaign resolved at all. The campaign middleware
  // answers 409 for those before a handler runs, so it stays empty in practice.
  function playbackKey() {
    return currentCampaignId() || '';
  }

  function playbackState() {
    const key = playbackKey();
    let st = playback.get(key);
    if (!st) { st = emptyPlayback(); playback.set(key, st); }
    return st;
  }

  function setPlaybackState(st) {
    playback.set(playbackKey(), st);
    return st;
  }

  app.get('/api/sounds', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    res.json(ldb.listSoundFiles());
  });

  app.post('/api/sounds', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { name, dataUrl, tags = [] } = req.body || {};
      if (!name || !dataUrl) return res.status(400).json({ error: 'name and dataUrl required' });
      const mimeMatch = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
      if (!mimeMatch) return res.status(400).json({ error: 'Invalid data URL' });
      const mimeType = mimeMatch[1];
      if (!AUDIO_MIME.has(mimeType)) return res.status(400).json({ error: 'Invalid audio type' });
      const newId = genId();
      const url = saveUploadFile('sounds', newId, mimeType, mimeMatch[2]);
      const fields = { name: String(name).trim().slice(0, 120), url, mime_type: mimeType, tags: Array.isArray(tags) ? tags : [], created_at: new Date().toISOString() };
      ldb.createSoundFile(newId, fields);
      res.json({ ok: true, id: newId, url, name: fields.name, tags: fields.tags });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Raw upload ──────────────────────────────────────────────────────────────
  // The body is the audio file itself (Content-Type: its audio type), the name
  // rides in ?name=. It streams to a .part file, counted as it arrives, and is
  // renamed into place only once complete — the same scheme as story videos.
  // The JSON route above stays for pages loaded before this one existed.
  app.post('/api/sounds/upload', (req, res) => {
    // A refusal sent before the body is read closes the connection, so the
    // client stops streaming a file nobody will keep.
    const refuse = (status, body) => res.set('Connection', 'close').status(status).json(body);
    if (!masterAuth(req)) return refuse(401, { error: 'Unauthorized' });
    const name = String(req.query.name || '').trim().slice(0, 120);
    if (!name) return refuse(400, { error: 'name required' });
    const mimeType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!AUDIO_MIME.has(mimeType)) return refuse(400, { error: 'Invalid audio type' });
    if (Number(req.headers['content-length']) > MAX_SOUND_BYTES) return refuse(413, TOO_LARGE);

    const newId = genId();
    const { abs, url } = ctx.uploadTarget('sounds', newId, mimeType);
    const partPath = abs + '.part';
    const out = fs.createWriteStream(partPath);
    let received = 0;
    let failed = false;

    const fail = (status, body) => {
      if (failed) return;
      failed = true;
      req.unpipe(out);
      out.destroy();
      try { fs.unlinkSync(partPath); } catch {}
      if (!res.headersSent) refuse(status, body);
    };

    req.on('data', chunk => {
      if (failed) return;
      received += chunk.length;
      // Content-Length can be absent (chunked) or wrong, so the count is the real limit.
      if (received > MAX_SOUND_BYTES) fail(413, TOO_LARGE);
    });
    req.on('close', () => { if (!req.complete) fail(400, { error: 'Upload interrupted.' }); });
    out.on('error', () => fail(500, { error: 'Could not save the sound.' }));

    // Bound to the request's campaign context now: 'finish' fires from socket
    // reads outside it, where ldb (campaign-scoped) would throw — see stories.js.
    out.on('finish', AsyncLocalStorage.bind(() => {
      if (failed) return;
      if (!received) return fail(400, { error: 'The file is empty.' });
      try {
        fs.renameSync(partPath, abs);
        const fields = { name, url, mime_type: mimeType, tags: [], created_at: new Date().toISOString() };
        ldb.createSoundFile(newId, fields);
        res.json({ ok: true, id: newId, url, name, tags: [] });
      } catch (err) {
        console.error('[sounds] upload save failed:', err);
        try { fs.unlinkSync(abs); } catch {}
        fail(500, { error: 'Could not save the sound.' });
      }
    }));

    req.pipe(out);
  });

  // ── YouTube link ────────────────────────────────────────────────────────────
  // Adds a link as a track. The name is the video's own title unless one is
  // given; a video that other sites may not play is refused here, not at the table.
  app.post('/api/sounds/youtube', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const id = youtubeId((req.body || {}).url);
      if (!id) return res.status(400).json({ error: 'That is not a link to a YouTube video.' });
      const url = youtubeUrl(id);
      const have = ldb.listSoundFiles().find(s => s.url === url);
      if (have) return res.json({ ok: true, id: have.id, url, name: have.name, existing: true });
      const { title, refused } = await youtubeLookup(id, ctx.fetch);
      if (refused) return res.status(400).json({ error: refused });
      const name = (String(req.body.name || '').trim() || title || 'YouTube ' + id).slice(0, 120);
      const newId = genId();
      ldb.createSoundFile(newId, { name, url, mime_type: YOUTUBE_MIME, tags: [], created_at: new Date().toISOString() });
      res.json({ ok: true, id: newId, url, name });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/sounds/:id', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    const sf = ldb.getSoundFile(req.params.id);
    if (!sf) return res.status(404).json({ error: 'Not found' });
    ctx.deleteUploadFile(sf.url);
    ldb.deleteSoundFile(req.params.id);
    res.json({ ok: true });
  });

  app.patch('/api/sounds/:id', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name required' });
    if (!ldb.getSoundFile(req.params.id)) return res.status(404).json({ error: 'Not found' });
    ldb.updateSoundFile(req.params.id, { name: String(name).trim().slice(0, 120) });
    res.json({ ok: true });
  });

  app.get('/api/playlists', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    res.json(ldb.listPlaylists().map(pl => ({ ...pl, sounds: ldb.getSoundsForPlaylist(pl.id) })));
  });

  app.post('/api/playlists', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    const { name, type = 'generic', sounds = [], map_name = '' } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name required' });
    const newId = genId();
    const fields = { name: String(name).trim().slice(0, 80), type: type === 'map' ? 'map' : 'generic', sounds: Array.isArray(sounds) ? sounds : [], map_name: String(map_name).slice(0, 80) };
    ldb.createPlaylist(newId, fields);
    res.json({ ok: true, id: newId, ...fields });
  });

  app.put('/api/playlists/:id', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    const pl = ldb.getPlaylist(req.params.id);
    if (!pl) return res.status(404).json({ error: 'Not found' });
    const { name, type, sounds, map_name } = req.body || {};
    const update = {};
    if (name     !== undefined) update.name     = String(name).trim().slice(0, 80);
    if (type     !== undefined) update.type     = type === 'map' ? 'map' : 'generic';
    if (sounds   !== undefined) update.sounds   = Array.isArray(sounds) ? sounds : [];
    if (map_name !== undefined) update.map_name = String(map_name).slice(0, 80);
    ldb.updatePlaylist(req.params.id, update);
    res.json({ ok: true });
  });

  app.delete('/api/playlists/:id', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    if (!ldb.getPlaylist(req.params.id)) return res.status(404).json({ error: 'Not found' });
    ldb.deletePlaylist(req.params.id);
    res.json({ ok: true });
  });

  app.get('/api/sound/state', (req, res) => {
    const st = { ...playbackState() };
    st.currentPosition = (st.isPlaying && st.positionSetAt)
      ? Math.min(st.position + (Date.now() - st.positionSetAt) / 1000, st.duration || Infinity)
      : st.position;
    res.json(st);
  });

  /**
   * Play track `trackIndex` of a playlist from `position` seconds, for the
   * whole table. Shared by the control route and scenes (v387).
   */
  function playNow(playlistId, trackIndex, position) {
    const tracks = playlistId ? ldb.getSoundsForPlaylist(playlistId) : [];
    const idx = Math.max(0, parseInt(trackIndex) || 0);
    startTrack(tracks[idx] || null, { playlistId: playlistId || null, trackIndex: idx, position });
  }

  /**
   * Starts one track for the whole table. `queued`: it comes from the queue or
   * from a player, so it is not the playlist's own track; playlistId and
   * trackIndex then say where the playlist goes on afterwards.
   */
  function startTrack(track, { playlistId = null, trackIndex = 0, position = 0, queued = false } = {}) {
    const state = playbackState();
    const pos = typeof position === 'number' ? Math.max(0, position) : 0;
    const keepDur = (track?.url && track.url === state.url) ? state.duration : 0;
    setPlaybackState({
      isPlaying: true, playlistId, trackIndex, queued,
      url: track?.url || null, name: track?.name || null, volume: state.volume,
      position: pos, positionSetAt: Date.now(), startedAt: Date.now(), duration: keepDur, loopMode: state.loopMode,
    });
    broadcast('sound', { action: 'play', url: track?.url || null, name: track?.name || null, playlistId, trackIndex, queued, volume: state.volume, position: pos, duration: keepDur });
    // Only a genuine track change is worth a line in the feed; resuming the
    // same track after a pause is not news.
    if (track?.name && track.url !== state.url) {
      ctx.notify?.({
        to: 'players', kind: 'music', title: 'Now playing: ' + track.name,
        // `window` opens the player in its own window rather than replacing
        // whatever the reader was looking at. Named, so a second click
        // focuses the window they already have.
        data: { href: '/music.html', window: 'rpg-music' },
      });
    }
  }

  // ── The queue ───────────────────────────────────────────────────────────────
  // Tracks to play next, before the playlist goes on. Per campaign and in
  // memory, like the playback. An entry carries its own name and link, so a
  // player's song needs no place in the library.
  const queues = new Map();    // campaignId -> [{ id, name, url, by }]
  const queue = () => {
    const key = playbackKey();
    if (!queues.has(key)) queues.set(key, []);
    return queues.get(key);
  };
  const queueChanged = () => broadcast('sound', { action: 'queue' }, undefined, { dmOnly: true });
  const here = () => { const st = playbackState(); return { playlistId: st.playlistId, trackIndex: st.trackIndex }; };

  /** Adds to the queue; with nothing on, it starts at once. */
  function enqueue(track) {
    if (!playbackState().url) startTrack(track, { ...here(), queued: true });
    else { queue().push({ id: genId(), name: track.name, url: track.url, by: track.by || '' }); queueChanged(); }
  }

  /** The queue's next track, if there is one. */
  function playQueued() {
    const track = queue().shift();
    if (!track) return false;
    startTrack(track, { ...here(), queued: true });
    queueChanged();
    return true;
  }

  /** Moves on in the playlist. wrap: from the last track to the first. */
  function playStep(dir, wrap) {
    const state = playbackState();
    const tracks = state.playlistId ? ldb.getSoundsForPlaylist(state.playlistId) : [];
    let idx = state.trackIndex + dir;
    // Back from a queued track is the playlist's own track again.
    if (state.queued && dir < 0) idx = state.trackIndex;
    if (!tracks.length || (!wrap && idx >= tracks.length)) return false;
    idx = (idx + tracks.length) % tracks.length;
    startTrack(tracks[idx], { playlistId: state.playlistId, trackIndex: idx });
    return true;
  }

  /** Stop the table's music. */
  function stopNow() {
    const state = playbackState();
    setPlaybackState({ isPlaying: false, playlistId: null, trackIndex: 0, url: null, name: null, volume: state.volume, position: 0, positionSetAt: null, duration: 0, loopMode: state.loopMode });
    broadcast('sound', { action: 'stop' });
  }

  // ── Songs players ask for ───────────────────────────────────────────────────
  // A player sends a YouTube link, the DM says yes or no. Yes plays it at once
  // or puts it in the queue; the playlist goes on after it. In memory, as above.
  const REQ_PER_PLAYER = 3;
  const waiting = new Map();   // campaignId -> [{ id, charId, by, name, url, at }]
  const waitingList = () => {
    const key = playbackKey();
    if (!waiting.has(key)) waiting.set(key, []);
    return waiting.get(key);
  };
  const tellDm = () => broadcast('sound', { action: 'requests' }, undefined, { dmOnly: true });

  app.post('/api/sound/requests', async (req, res) => {
    try {
      const charId = String(req.headers['x-character-id'] || '');
      if (!charId || (await charAuth(charId, req)) !== 200) return res.status(401).json({ error: 'Sign in with your character first.' });
      const vid = youtubeId((req.body || {}).url);
      if (!vid) return res.status(400).json({ error: 'That is not a link to a YouTube video.' });
      const url = youtubeUrl(vid);
      const refusal = () => waitingList().some(r => r.url === url) ? 'This song is already waiting for the DM.'
        : waitingList().filter(r => r.charId === charId).length >= REQ_PER_PLAYER ? `You already have ${REQ_PER_PLAYER} songs waiting for the DM.` : '';
      if (refusal()) return res.status(409).json({ error: refusal() });
      const { title, refused } = await youtubeLookup(vid, ctx.fetch);
      if (refused) return res.status(400).json({ error: refused });
      if (refusal()) return res.status(409).json({ error: refusal() });   // sent twice while YouTube answered
      const by = (await getCharacter(charId))?.name || 'A player';
      const song = { id: genId(), charId, by, name: (title || 'YouTube ' + vid).slice(0, 120), url, at: new Date().toISOString() };
      waitingList().push(song);
      tellDm();
      ctx.notify?.({
        to: 'dm', kind: 'music', priority: 'alert', actorName: by,
        title: `${by} asks for a song`, body: song.name, data: { href: '/music.html', window: 'rpg-music' },
      });
      res.json({ ok: true, name: song.name });
    } catch (err) { console.error('POST /api/sound/requests:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.get('/api/sound/requests', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    res.json(waitingList());
  });

  app.post('/api/sound/requests/:id', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const list = waitingList();
      const at = list.findIndex(r => r.id === req.params.id);
      if (at < 0) return res.status(404).json({ error: 'This song is no longer waiting.' });
      const [song] = list.splice(at, 1);
      const yes = req.body?.approve === true;
      if (yes && req.body.queue === true) enqueue(song);
      else if (yes) startTrack(song, { ...here(), queued: true });
      tellDm();
      ctx.notify?.({
        to: song.charId, kind: 'music', priority: 'alert',
        title: !yes ? 'The DM said no to your song' : req.body.queue === true ? 'The DM put your song in the queue' : 'The DM is playing your song', body: song.name,
      });
      res.json({ ok: true });
    } catch (err) { console.error('POST /api/sound/requests/:id:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // For scenes (server/routes/scenes.js, v387).
  ctx.soundOps = { play: playNow, stop: stopNow };

  app.get('/api/sound/queue', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    res.json(queue());
  });

  /** { soundId } from the library, or { url } of a YouTube video. */
  app.post('/api/sound/queue', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { soundId, url } = req.body || {};
      if (queue().length >= 100) return res.status(409).json({ error: 'The queue is full.' });
      let track = soundId ? ldb.getSoundFile(String(soundId)) : null;
      if (soundId && !track) return res.status(404).json({ error: 'Not found' });
      if (!track) {
        const vid = youtubeId(url);
        if (!vid) return res.status(400).json({ error: 'That is not a link to a YouTube video.' });
        const { title, refused } = await youtubeLookup(vid, ctx.fetch);
        if (refused) return res.status(400).json({ error: refused });
        track = { name: (title || 'YouTube ' + vid).slice(0, 120), url: youtubeUrl(vid) };
      }
      enqueue({ name: track.name, url: track.url });
      res.json({ ok: true, name: track.name });
    } catch (err) { console.error('POST /api/sound/queue:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/sound/queue/order', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const rank = (q) => { const i = ids.indexOf(q.id); return i < 0 ? ids.length : i; };
    queue().sort((a, b) => rank(a) - rank(b));
    queueChanged();
    res.json({ ok: true });
  });

  // One entry, or all of them without an id.
  app.delete(['/api/sound/queue', '/api/sound/queue/:id'], (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    const q = queue();
    const keep = req.params.id ? q.filter(x => x.id !== req.params.id) : [];
    q.splice(0, q.length, ...keep);
    queueChanged();
    res.json({ ok: true });
  });

  app.post('/api/sound/control', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    const { action, playlistId, trackIndex, volume, position, duration, loopMode } = req.body || {};
    // Every read and write below is this campaign's own playback, and every
    // broadcast() reaches only this campaign's clients.
    const state = playbackState();
    if (action === 'play') {
      playNow(playlistId, trackIndex, position);
    } else if (action === 'pause') {
      const pos = typeof position === 'number' ? Math.max(0, position) : state.position;
      state.isPlaying = false;
      state.position = pos;
      state.positionSetAt = null;
      broadcast('sound', { action: 'pause', position: pos });
    } else if (action === 'stop') {
      stopNow();
    } else if (action === 'next' || action === 'prev') {
      if (action === 'prev' || !playQueued()) playStep(action === 'next' ? 1 : -1, true);
    } else if (action === 'resume') {
      // Goes on with whatever is paused, a queued track too.
      if (state.url && !state.isPlaying) {
        startTrack({ url: state.url, name: state.name }, { ...here(), queued: state.queued, position: typeof position === 'number' ? position : state.position });
      }
    } else if (action === 'ended') {
      // The DM's device heard the track out. Two devices of the DM both say so:
      // only the first may move on, so the track has to be the one that is on.
      const url = String(req.body.url || '');
      const same = !!state.url && (url === state.url || url.endsWith(state.url));
      if (state.isPlaying && same && Date.now() - (state.startedAt || 0) > ENDED_GUARD_MS
          && !playQueued() && !playStep(1, state.loopMode === 'playlist')) stopNow();
    } else if (action === 'volume') {
      // 0 is a real volume (silent). Only a missing or unreadable value keeps
      // the current one; `|| 1` used to turn 0 into full volume.
      const asked = parseFloat(volume);
      const vol = Number.isFinite(asked) ? Math.max(0, Math.min(1, asked)) : (state.volume ?? 1);
      state.volume = vol;
      broadcast('sound', { action: 'volume', volume: vol });
    } else if (action === 'seek') {
      const pos = Math.max(0, parseFloat(position) || 0);
      state.position = pos;
      state.positionSetAt = state.isPlaying ? Date.now() : null;
      broadcast('sound', { action: 'seek', position: pos });
    } else if (action === 'duration') {
      const dur = Math.max(0, parseFloat(duration) || 0);
      state.duration = dur;
      broadcast('sound', { action: 'duration', duration: dur });
    } else if (action === 'loopMode') {
      const lm = ['none', 'track', 'playlist'].includes(loopMode) ? loopMode : 'none';
      state.loopMode = lm;
      broadcast('sound', { action: 'loopMode', loopMode: lm });
    }
    res.json({ ok: true, state: playbackState() });
  });
}
