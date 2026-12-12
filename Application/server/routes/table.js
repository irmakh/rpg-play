// Written by Irmak Hakman — 2026-12-12 14:33
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)
import { registerDeleteUndo } from '../../lib/undo.js';
import { speedFt } from '../../lib/speed.js';

import express from 'express';

export default function register(app, ctx) {
  const {
    ldb, genId,
    masterAuth, charAuth, sessionAuth,
    getCharacter,
    processImageSizes, saveUploadFile, deleteUploadFile,
    mediaDb, _mediaGet, _mapUpsert,
    broadcast: _rawBroadcast,
    crypto, path, fs, __dirname,
  } = ctx;
  // A monster marked Unique (a named villain, a dragon) stands on the table
  // once, under its own name instead of a letter and number. Returns its name,
  // or null for an ordinary monster.
  function uniqueMonsterName(monsterId) {
    if (!monsterId) return null;
    const m = ldb.getMonster?.(monsterId);
    if (!m) return null;
    let d = {}; try { d = JSON.parse(m.dataJson || '{}'); } catch {}
    return d.unique === true ? String(m.name || d.name || 'Monster').trim() : null;
  }
  const LABEL_MAX = 60;

  // Older harnesses register these routes without the campaign helpers.
  const currentCampaignId = ctx.currentCampaignId || (() => '');
  const parkedCampaigns   = ctx.parkedCampaigns || new Set();

  /**
   * While the table is parked on a waiting screen, everything on the 'table'
   * channel — token moves, fog, map swaps, pings — is the DM rearranging things
   * the players are not supposed to be watching, so it goes only to DM clients.
   *
   * Wrapping the one function rather than tagging 24 call sites is deliberate:
   * a broadcast added here later is covered without anyone remembering to.
   * Other channels ('characters', 'initiative', 'waiting-screen') are
   * unaffected and still reach everyone.
   */
  function broadcast(eventName, payload = {}, campaignId, opts = {}) {
    const gated = eventName === 'table' && !!activeWaitingId();
    // While parked, players get nothing at all on this channel — not even the
    // substitute a hidden token sends them, nor its owner's copy.
    return _rawBroadcast(eventName, payload, campaignId ?? currentCampaignId(),
                         gated ? { ...opts, dmOnly: true, forOthers: undefined, alsoFor: undefined } : opts);
  }

  // ── Hidden tokens ─────────────────────────────────────────────────────────────
  // A token the DM has hidden (visible false) is a secret: an ambush, a lurker.
  // Until v237 every token event went to every connection and each page simply
  // did not draw hidden ones, so a player watching the socket saw the monster's
  // name and position anyway. Now the DM gets the event, the player the token is
  // assigned to still sees their own, and everyone else is told 'token-removed'
  // — which is also what makes a token the DM hides disappear from their map.
  // Showing it again goes to everyone, and the page adds a token it has not seen.
  const isHiddenToken = (t) => !!t && !t.visible;
  const tokenOwner = (t) => (t && (t.assignedCharId || (t.type !== 'monster' ? t.linkedId : ''))) || '';
  /** Tokens a non-DM may be sent: every visible one, plus their own. */
  // A monster token's spent spell uses (routes/monster-cast.js) are the DM's alone.
  const withoutUses = (t) => { if (!t || !('spellUses' in t)) return t; const { spellUses, ...rest } = t; return rest; };
  const tokensForPlayer = (list, charId) =>
    list.filter(t => !isHiddenToken(t) || (charId && tokenOwner(t) === String(charId))).map(withoutUses);
  // ── Companions ────────────────────────────────────────────────────────────────
  // A familiar, summon or beast the player built on their sheet (_companions)
  // and put on the map themselves. The token belongs to them (assignedCharId),
  // has no linkedId (it is neither a character nor a monster), and keeps the
  // stats it was summoned with in `companion` (JSON), so the panel can show its
  // attacks to its owner. Its owner runs it the way the DM runs a monster.
  const companionOf = (t) => { try { return JSON.parse((t && t.companion) || '{}') || {}; } catch { return {}; } };
  /** Is the caller the player this companion token belongs to (or the DM)? */
  async function ownsCompanion(tok, req) {
    if (!tok || tok.type !== 'companion' || !tok.assignedCharId) return false;
    return (await charAuth(tok.assignedCharId, req)) === 200;
  }
  /**
   * Where a new companion goes: the nearest free cells beside its owner's token,
   * to the right first. With no owner token on the map, the nearest free cells
   * to the map's corner.
   */
  function companionSpot(all, owner, size) {
    const taken = (x, y) => all.some(t => {
      const s = t.tokenSize || 1;
      return x < t.x + s && t.x < x + size && y < t.y + s && t.y < y + size;
    });
    const ox = owner ? owner.x || 0 : 0, oy = owner ? owner.y || 0 : 0;
    const os = owner ? owner.tokenSize || 1 : 1;
    // Gap between the two footprints in cells: 1 = touching, 0 = overlapping.
    const gap = (x, y) => Math.max(ox - (x + size), x - (ox + os), oy - (y + size), y - (oy + os)) + 1;
    for (let r = owner ? 1 : 0; r <= 10; r++) {
      let best = null;
      for (let y = oy - size - r + 1; y <= oy + os + r - 1; y++) {
        for (let x = ox - size - r + 1; x <= ox + os + r - 1; x++) {
          if (x < 0 || y < 0 || Math.max(gap(x, y), 0) !== r || taken(x, y)) continue;
          const rank = (x >= ox + os ? 0 : 2) + (y >= oy ? 0 : 1);
          if (!best || rank < best.rank) best = { x, y, rank };
        }
      }
      if (best) return { x: best.x, y: best.y };
    }
    return { x: ox + os, y: oy };
  }

  function broadcastToken(tok, payload) {
    if (!isHiddenToken(tok)) {
      if (payload && payload.token && payload.token.spellUses) {
        return broadcast('table', payload, undefined, { dmOnly: true, forOthers: { ...payload, token: withoutUses(payload.token) } });
      }
      return broadcast('table', payload);
    }
    return broadcast('table', payload, undefined, {
      dmOnly: true,
      alsoFor: tokenOwner(tok) || undefined,
      forOthers: { action: 'token-removed', id: tok.id },
    });
  }
  // The combat routes (server/routes/combat.js) announce token changes the
  // same way, hidden tokens included.
  ctx.broadcastToken = broadcastToken;
  ctx.ownsCompanion = ownsCompanion;

  // ── A character's or monster's portrait changed ──────────────────────────────
  // Tokens keep their own copy of the portrait URL, taken when they were placed,
  // so a new portrait (or one removed) did not reach the map until the token was
  // placed again - and replacing a portrait deletes the old files, so the token
  // showed a broken image. Every token linked to it takes the new one now,
  // except a token the DM gave its own picture. Called from the character and
  // monster routes through ctx (registered before this file, called later).
  ctx.refreshLinkedPortraits = function (linkedId, portrait, portraitThumb, { monster = false } = {}) {
    if (!linkedId) return 0;
    const linked = ldb.getLinkedTokens(linkedId)
      .filter(t => (monster ? t.type === 'monster' : t.type !== 'monster') && !t.customPortrait);
    const update = { portrait: portrait || null, portraitThumb: portraitThumb || null };
    for (const tok of linked) {
      ldb.updateTableToken(tok.id, update);
      broadcastToken(tok, { action: 'token-updated', token: { ...tok, ...update } });
    }
    return linked.length;
  };

  // ── Hidden items ──────────────────────────────────────────────────────────────
  // Same secret as a hidden token: a trap or a cache the DM has placed but not
  // revealed. The page never drew them for players, but until v268 the server
  // still sent every one — label, description and position — to anyone. Now a
  // player is only ever sent the items the DM has revealed.
  const itemsForPlayer = (list) => (Array.isArray(list) ? list : []).filter(i => i && i.visible);
  function broadcastItems(items) {
    return broadcast('table', { action: 'items-updated', hiddenItems: items }, undefined, {
      dmOnly: true,
      forOthers: { action: 'items-updated', hiddenItems: itemsForPlayer(items) },
    });
  }

  const TABLE_STATE_ID ='c8a04a12-4372-4c78-9abc-def012345601';

  // ── Waiting screens ─────────────────────────────────────────────────────────
  // A waiting screen parks the table on a full-bleed image. Players get the
  // image instead of the map; the DM keeps the map and carries on arranging it.
  // The hiding is done here, on the server, not by covering things in the
  // browser — the same choice treasury.js makes for unidentified items.

  /** The id of the screen this campaign is parked on, or '' for none. */
  function activeWaitingId() {
    try { return ldb.getTableState().waitingScreenId || ''; } catch { return ''; }
  }

  /** Keep the static-mount gate in server.js in step with the database. */
  function syncParked(showing) {
    const id = currentCampaignId() || '';
    if (showing) parkedCampaigns.add(id);
    else parkedCampaigns.delete(id);
  }

  function waitingObj(r) {
    if (!r) return null;
    return {
      id: r.id, name: r.name || '', caption: r.caption || '',
      imageUrl: r.imageUrl || '', imageThumb: r.imageThumb || '',
      imageMedium: r.imageMedium || '', createdAt: r.createdAt || '',
    };
  }

  /**
   * The screen the table is parked on, as players get it: with `until`, when
   * the DM said they would be back ('' for no timer), and `now`, the server's
   * clock, so each device counts down from the same moment whatever its own
   * clock says.
   */
  function activeWaitingObj(r) {
    if (!r) return null;
    let until = '';
    try { until = ldb.getTableState().waitingUntil || ''; } catch {}
    return { ...waitingObj(r), until, now: new Date().toISOString() };
  }

  /** The longest timer a DM can set, in minutes (a long break, not a day). */
  const WAITING_MAX_MIN = 240;

  /**
   * The new `until` for a POST body: { minutes } counts from now (0 or none = no
   * timer); { addMinutes } extends the running timer, or starts one if there is
   * none or it has run out. Returns undefined to leave the timer as it is.
   */
  function waitingUntilFrom(body, current) {
    const now = Date.now();
    const clamp = m => Math.min(WAITING_MAX_MIN, Math.max(0, m));
    if (body && body.addMinutes !== undefined) {
      const add = clamp(Number(body.addMinutes) || 0);
      const cur = Date.parse(current || '');
      const from = Number.isFinite(cur) && cur > now ? cur : now;
      return new Date(Math.min(from + add * 60000, now + WAITING_MAX_MIN * 60000)).toISOString();
    }
    if (body && body.minutes !== undefined) {
      const m = clamp(Number(body.minutes) || 0);
      return m > 0 ? new Date(now + m * 60000).toISOString() : '';
    }
    return undefined;
  }

  /** Tell every DM page the list of screens changed (another window, another device). */
  const waitingListChanged = () => broadcast('waiting-screens', { changed: true }, undefined, { dmOnly: true });

  /** Remove a screen's image files from disk. Safe when there is no image. */
  function dropWaitingImages(rec) {
    for (const url of [rec?.imageUrl, rec?.imageThumb, rec?.imageMedium]) {
      if (url) deleteUploadFile(url);
    }
  }

  app.get('/api/waiting-screens', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const st = ldb.getTableState();
      res.json({ screens: ldb.listWaitingScreens().map(waitingObj), activeId: activeWaitingId(),
        until: st.waitingScreenId ? (st.waitingUntil || '') : '', now: new Date().toISOString() });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // What the players are being shown. Unauthenticated on purpose: the image is
  // the one thing they ARE meant to see, and a signed-out tab still needs it.
  app.get('/api/table/waiting-screen', (req, res) => {
    try {
      const id = activeWaitingId();
      if (!id) return res.json({ active: null });
      const rec = ldb.getWaitingScreen(id);
      if (!rec) return res.json({ active: null });
      res.json({ active: activeWaitingObj(rec) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/waiting-screens', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const name = String(req.body?.name || '').trim().slice(0, 80) || 'Untitled screen';
      const caption = String(req.body?.caption || '').trim().slice(0, 200);
      const id = genId();
      ldb.createWaitingScreen(id, { name, caption, createdAt: new Date().toISOString() });
      waitingListChanged();
      res.json({ ok: true, id });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/waiting-screens/:id', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const rec = ldb.getWaitingScreen(req.params.id);
      if (!rec) return res.status(404).json({ error: 'Not found' });
      const fields = {};
      if (req.body?.name !== undefined) fields.name = String(req.body.name).trim().slice(0, 80);
      if (req.body?.caption !== undefined) fields.caption = String(req.body.caption).trim().slice(0, 200);
      if (Object.keys(fields).length === 0) return res.json({ ok: true });
      ldb.updateWaitingScreen(req.params.id, fields);
      // A rename or a new caption is visible to whoever is being held on it.
      if (activeWaitingId() === req.params.id) {
        broadcast('waiting-screen', { active: activeWaitingObj(ldb.getWaitingScreen(req.params.id)) });
      }
      waitingListChanged();
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/waiting-screens/:id/image', express.json({ limit: '30mb' }), async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const rec = ldb.getWaitingScreen(req.params.id);
      if (!rec) return res.status(404).json({ error: 'Not found' });
      const { dataUrl } = req.body || {};
      if (!dataUrl || !dataUrl.startsWith('data:image/')) return res.status(400).json({ error: 'Image required' });
      const m = dataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/s);
      if (!m) return res.status(400).json({ error: 'Invalid image format' });
      if (Math.ceil(m[2].length * 0.75) > 30_000_000) return res.status(413).json({ error: 'Image too large (max ~30 MB)' });

      dropWaitingImages(rec);   // replacing: the old files are now unreachable
      // A new file name each time: the same name kept the same URL, so pages
      // already showing the screen kept the old picture (the overlay skips an
      // unchanged src, and /uploads is cached for 5 minutes).
      const urls = await processImageSizes(m[1], Buffer.from(m[2], 'base64'), 'waiting', `${req.params.id}-${Date.now().toString(36)}`);
      const fields = { imageUrl: urls.original, imageThumb: urls.thumb, imageMedium: urls.medium };
      ldb.updateWaitingScreen(req.params.id, fields);
      if (activeWaitingId() === req.params.id) {
        broadcast('waiting-screen', { active: activeWaitingObj({ ...rec, ...fields }) });
      }
      waitingListChanged();
      res.json({ ok: true, ...fields });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/waiting-screens/:id', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const rec = ldb.getWaitingScreen(req.params.id);
      if (!rec) return res.status(404).json({ error: 'Not found' });
      // Deleting the screen the table is parked on must also un-park it, or the
      // players would be held on an image that no longer exists.
      const wasActive = activeWaitingId() === req.params.id;
      const rows = ldb.snapshotRows('waiting_screens', [req.params.id]);
      ldb.deleteWaitingScreen(req.params.id);
      if (wasActive) {
        ldb.updateTableState({ waitingScreenId: '', waitingUntil: '' });
        syncParked(false);
        broadcast('waiting-screen', { active: null });
      }
      waitingListChanged();
      // Undo (v384) brings the screen back, not the players onto it. Its image
      // files stay until the undo runs out, so they come back with it.
      const undoInfo = registerDeleteUndo(ctx, {
        table: 'waiting_screens', rows, label: `Deleted "${rec.name || 'the screen'}"`,
        onExpire: () => dropWaitingImages(rec),
        after: () => waitingListChanged(),
      });
      res.json({ ok: true, closed: wasActive, ...(undoInfo || {}) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  /**
   * Park the table on screen `id` (body: { minutes } or { addMinutes } for the
   * timer, see waitingUntilFrom). Returns the active screen, or null if there
   * is no such screen. Shared by the route below and scenes (v387).
   */
  function showWaitingScreenNow(id, body = {}) {
    const rec = ldb.getWaitingScreen(id);
    if (!rec) return null;
    const state = ldb.getTableState();
    const same = state.waitingScreenId === id;
    let until = waitingUntilFrom(body, same ? state.waitingUntil : '');
    // A different screen starts without the old one's timer.
    if (until === undefined) until = same ? (state.waitingUntil || '') : '';
    ldb.updateTableState({ waitingScreenId: id, waitingUntil: until });
    syncParked(true);
    const active = activeWaitingObj(rec);
    broadcast('waiting-screen', { active });
    return active;
  }

  /** Bring the players back to the map. */
  function closeWaitingScreenNow() {
    ldb.updateTableState({ waitingScreenId: '', waitingUntil: '' });
    syncParked(false);
    broadcast('waiting-screen', { active: null });
  }

  // Open ({id}) or close ({id:''}) — the only route that parks the table.
  // { id, minutes } shows it with a timer; posting the showing screen's id
  // again with { minutes } or { addMinutes } changes only the timer (v383).
  app.post('/api/table/waiting-screen', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const id = String(req.body?.id || '').trim();
      if (id) {
        const active = showWaitingScreenNow(id, req.body || {});
        if (!active) return res.status(404).json({ error: 'Not found' });
        return res.json({ ok: true, active });
      }
      closeWaitingScreenNow();
      res.json({ ok: true, active: null });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  async function getTableState() {
    try {
      const raw = ldb.getTableState();
      raw.fogRegions = (() => { try { return JSON.parse(raw.fogRegions || '[]'); } catch { return []; } })();
      raw.hiddenItems = (() => { try { return JSON.parse(raw.hiddenItems || '[]'); } catch { return []; } })();
      raw.mapNotes = parseNotes(raw.mapNotes);
      return raw;
    } catch { return { id: TABLE_STATE_ID, cellSize: 50, offsetX: 0, offsetY: 0, mapWidth: 0, mapHeight: 0, hasMap: false, fogRegions: [], hiddenItems: [], mapNotes: [] }; }
  }

  async function getTableTokens() {
    try {
      return ldb.listTableTokens();
    } catch { return []; }
  }

  // The shared_media ROW id. Each campaign has its own media.db, so this stays a
  // constant — it is already campaign-scoped by which database it is written to.
  const TABLE_MAP_MEDIA_ID = 'table-map';

  /**
   * The table map's FILENAME, which is not campaign-scoped by anything else:
   * public/uploads/ is one directory shared by every campaign. Writing them all
   * to "table-map.<ext>" meant two campaigns silently overwrote each other's map
   * and deleting one campaign's map deleted the other's file — and it forced the
   * parked-table gate to be global, so one campaign parked on a waiting screen
   * returned 403 for every campaign's map.
   *
   * The campaign id in the name is what lets that gate be per-campaign; the
   * pattern it matches lives in server.js and must stay in step with this.
   */
  function tableMapFileBase() {
    const id = String(currentCampaignId() || '').replace(/[^A-Za-z0-9._-]/g, '');
    return id ? `${TABLE_MAP_MEDIA_ID}-${id}` : TABLE_MAP_MEDIA_ID;
  }

  // ── DM map notes ──────────────────────────────────────────────────────────────
  // Pins the DM drops on the map with a title and some text ("Trap: DC 15",
  // "The mayor hides the key here"). Unlike hidden items they are never
  // revealed: no player response or broadcast carries them at all.
  // x, y are in grid cells and may be fractional, so a pin sits exactly where
  // it was dropped and follows the map when the cell size changes.
  const NOTE_TITLE_MAX = 80, NOTE_TEXT_MAX = 4000, NOTES_MAX = 300;
  const noteCoord = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(10000, Math.round(n * 100) / 100)) : 0; };
  function cleanNote(n, id) {
    if (!n || typeof n !== 'object') return null;
    return {
      id: String(id || n.id || genId()).slice(0, 64),
      x: noteCoord(n.x), y: noteCoord(n.y),
      title: String(n.title ?? '').trim().slice(0, NOTE_TITLE_MAX),
      text: String(n.text ?? '').slice(0, NOTE_TEXT_MAX),
    };
  }
  const cleanNotes = (list) => (Array.isArray(list) ? list : []).map(n => cleanNote(n)).filter(Boolean).slice(0, NOTES_MAX);
  const parseNotes = (json) => { try { return cleanNotes(typeof json === 'string' ? JSON.parse(json || '[]') : json); } catch { return []; } };
  // DM only, with no substitute for anyone else.
  const broadcastNotes = (notes) => broadcast('table', { action: 'notes-updated', mapNotes: notes }, undefined, { dmOnly: true });
  // The table state a player may have: everything but the DM's notes.
  const withoutNotes = (state) => { const { mapNotes, ...rest } = state || {}; return rest; };

  // ── Table state ───────────────────────────────────────────────────────────────
  /**
   * The table as this caller is allowed to see it.
   *
   * Normally that is everything. While the campaign is parked on a waiting
   * screen it is everything for the DM and, for a player, only their own
   * token and no map at all — the tactical picture is withheld here rather
   * than covered in the browser, so a player cannot read it out of the
   * network payload.
   *
   * Their own token still travels, because the character panel on the right
   * of the waiting screen is built from it and is the whole point of being
   * able to keep rolling during a break.
   */
  app.get('/api/table', async (req, res) => {
    try {
      const [state, tokens] = await Promise.all([getTableState(), getTableTokens()]);
      const parkedOn = state.waitingScreenId || '';
      syncParked(!!parkedOn);   // self-heals the static gate if it drifted

      if (masterAuth(req)) return res.json({ state, tokens });
      if (!parkedOn) {
        // Hidden tokens stay with the DM (v237) — this returned them to anyone,
        // even with no login, and the page merely skipped drawing them.
        const cid = String(req.headers['x-character-id'] || '');
        const me = cid && (await charAuth(cid, req)) === 200 ? cid : '';
        return res.json({ state: { ...withoutNotes(state), hiddenItems: itemsForPlayer(state.hiddenItems) },
                          tokens: tokensForPlayer(tokens, me) });
      }

      // A player: prove who they are before handing back even their own token.
      const charId = String(req.headers['x-character-id'] || '');
      let mine = [];
      if (charId && (await charAuth(charId, req)) === 200) {
        mine = tokens.filter(t => (t.assignedCharId && t.assignedCharId === charId)
                              || (!t.assignedCharId && t.linkedId && t.linkedId === charId));
      }
      res.json({
        state: { ...withoutNotes(state), hasMap: false, mapWidth: 0, mapHeight: 0, fogRegions: [], hiddenItems: [] },
        tokens: mine,
      });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/table/state', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { cellSize, offsetX, offsetY, mapWidth, mapHeight } = req.body || {};
      const update = {};
      if (cellSize !== undefined) update.cellSize = Math.max(30, Math.min(150, parseInt(cellSize) || 50));
      if (offsetX !== undefined) update.offsetX = parseInt(offsetX) || 0;
      if (offsetY !== undefined) update.offsetY = parseInt(offsetY) || 0;
      if (mapWidth !== undefined) update.mapWidth = parseInt(mapWidth) || 0;
      if (mapHeight !== undefined) update.mapHeight = parseInt(mapHeight) || 0;
      ldb.updateTableState(update);
      broadcast('table', { action: 'state-updated' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Map ───────────────────────────────────────────────────────────────────────
  app.get('/api/table/map', (req, res) => {
    const item = _mediaGet.get(TABLE_MAP_MEDIA_ID);
    if (!item) return res.status(404).send('No map uploaded');
    const dataStr = item.data.toString();

    // Parked on a waiting screen: the map belongs to the DM alone. Normally
    // this redirects to the file's static URL, but that URL is gated while
    // parked (see the /uploads guard in server.js), so the bytes are streamed
    // straight back instead. The DM's client asks for this with fetch() and the
    // DM password and renders the result from a blob — an <img src> could never
    // send that header, which is exactly why players cannot reach it.
    if (activeWaitingId()) {
      if (!masterAuth(req)) return res.status(403).send('Map unavailable');
      if (dataStr.startsWith('FILE:')) {
        const abs = path.join(__dirname, 'public', dataStr.slice(5).split('?')[0]);
        res.set('Cache-Control', 'no-store');
        return res.sendFile(abs, err => { if (err && !res.headersSent) res.status(404).send('No map uploaded'); });
      }
      res.set('Content-Type', item.mime_type);
      res.set('Cache-Control', 'no-store');
      return res.send(item.data);
    }

    if (dataStr.startsWith('FILE:')) {
      // The on-disk path (table-map.<ext>) is reused when a new map shares the same
      // extension, so the static URL is byte-identical across map swaps and the
      // browser serves the stale cached image (max-age 300). Version it with the
      // row's created_at so the URL changes whenever the map content changes.
      let target = dataStr.slice(5);
      if (item.created_at) target += (target.includes('?') ? '&' : '?') + 'v=' + item.created_at;
      return res.redirect(target);
    }
    const etag = `"${crypto.createHash('md5').update(item.data).digest('hex')}"`;
    if (req.headers['if-none-match'] === etag) return res.status(304).end();
    res.set('Content-Type', item.mime_type);
    res.set('Cache-Control', 'public, max-age=300');
    res.set('ETag', etag);
    res.send(item.data);
  });

  app.post('/api/table/map', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { dataUrl, mapWidth, mapHeight } = req.body || {};
      if (!dataUrl || !dataUrl.startsWith('data:image/')) return res.status(400).json({ error: 'Invalid image' });
      const mimeMatch = dataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/s);
      if (!mimeMatch) return res.status(400).json({ error: 'Invalid image format' });
      const mimeType = mimeMatch[1];
      const b64 = mimeMatch[2];
      if (Math.ceil(b64.length * 0.75) > 30_000_000) return res.status(413).json({ error: 'Image too large (max ~30 MB)' });
      const oldMap = _mediaGet.get(TABLE_MAP_MEDIA_ID);
      if (oldMap) { const s = oldMap.data.toString(); if (s.startsWith('FILE:')) deleteUploadFile(s.slice(5)); }
      const mapFileUrl = saveUploadFile('maps', tableMapFileBase(), mimeType, b64);
      _mapUpsert.run(TABLE_MAP_MEDIA_ID, mimeType, Buffer.from('FILE:' + mapFileUrl), Date.now());
      const stateUpdate = { hasMap: true, mapWidth: parseInt(mapWidth) || 0, mapHeight: parseInt(mapHeight) || 0 };
      ldb.updateTableState(stateUpdate);
      broadcast('table', { action: 'map-updated' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/table/map', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const oldMapDel = _mediaGet.get(TABLE_MAP_MEDIA_ID);
      if (oldMapDel) { const s = oldMapDel.data.toString(); if (s.startsWith('FILE:')) deleteUploadFile(s.slice(5)); }
      mediaDb.prepare('DELETE FROM shared_media WHERE id = ?').run(TABLE_MAP_MEDIA_ID);
      const stateUpdate = { hasMap: false, mapWidth: 0, mapHeight: 0 };
      ldb.updateTableState(stateUpdate);
      broadcast('table', { action: 'map-updated' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── DM map notes ──────────────────────────────────────────────────────────────
  // Every route is the DM's. Notes stay when the map image changes or the
  // table is cleared; loading a prepared map brings that map's notes instead.
  app.get('/api/table/notes', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    res.json(parseNotes(ldb.getTableState().mapNotes));
  });

  app.post('/api/table/notes', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const notes = parseNotes(ldb.getTableState().mapNotes);
      if (notes.length >= NOTES_MAX) return res.status(400).json({ error: 'A map can hold ' + NOTES_MAX + ' notes.' });
      const note = cleanNote(req.body || {}, genId());
      notes.push(note);
      ldb.updateTableState({ mapNotes: JSON.stringify(notes) });
      broadcastNotes(notes);
      res.json({ ok: true, note });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/table/notes/:id', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const notes = parseNotes(ldb.getTableState().mapNotes);
      const i = notes.findIndex(n => n.id === req.params.id);
      if (i === -1) return res.status(404).json({ error: 'Note not found' });
      const body = req.body || {};
      const merged = { ...notes[i] };
      for (const k of ['x', 'y', 'title', 'text']) if (body[k] !== undefined) merged[k] = body[k];
      notes[i] = cleanNote(merged, notes[i].id);
      ldb.updateTableState({ mapNotes: JSON.stringify(notes) });
      broadcastNotes(notes);
      res.json({ ok: true, note: notes[i] });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/table/notes/:id', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const notes = parseNotes(ldb.getTableState().mapNotes);
      const at = notes.findIndex(n => n.id === req.params.id);
      if (at < 0) return res.status(404).json({ error: 'Note not found' });
      const gone = notes[at];
      const kept = notes.filter(n => n.id !== req.params.id);
      ldb.updateTableState({ mapNotes: JSON.stringify(kept) });
      broadcastNotes(kept);
      // Undo (v384): the note goes back where it was in the list. Notes live
      // in one column, not rows, so this is its own reverse.
      const undoInfo = ctx.undo ? ctx.undo.register({
        campaignId: ctx.currentCampaignId ? ctx.currentCampaignId() : '',
        label: `Deleted "${gone.title || 'the note'}"`,
        run: async () => {
          const now = parseNotes(ldb.getTableState().mapNotes);
          if (now.some(n => n.id === gone.id)) return;
          now.splice(Math.min(at, now.length), 0, gone);
          ldb.updateTableState({ mapNotes: JSON.stringify(now) });
          broadcastNotes(now);
        },
      }) : null;
      res.json({ ok: true, ...(undoInfo || {}) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Fog ───────────────────────────────────────────────────────────────────────
  app.post('/api/table/fog/:regionId/reveal', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { regionId } = req.params;
      const state = await getTableState();
      const regions = Array.isArray(state.fogRegions) ? state.fogRegions : [];
      const region = regions.find(r => r.id === regionId);
      if (!region) return res.status(404).json({ error: 'Region not found' });
      region.visible = true;
      const fogJson = JSON.stringify(regions);
      ldb.updateTableState({ fogRegions: fogJson });
      broadcast('table', { action: 'fog-updated', fogRegions: regions });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/table/fog/:regionId/hide', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { regionId } = req.params;
      const state = await getTableState();
      const regions = Array.isArray(state.fogRegions) ? state.fogRegions : [];
      const region = regions.find(r => r.id === regionId);
      if (!region) return res.status(404).json({ error: 'Region not found' });
      region.visible = false;
      const fogJson = JSON.stringify(regions);
      ldb.updateTableState({ fogRegions: fogJson });
      broadcast('table', { action: 'fog-updated', fogRegions: regions });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Hidden Items ──────────────────────────────────────────────────────────────
  app.post('/api/table/items/:itemId/reveal', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { itemId } = req.params;
      const state = await getTableState();
      const items = Array.isArray(state.hiddenItems) ? state.hiddenItems : [];
      const item = items.find(r => r.id === itemId);
      if (!item) return res.status(404).json({ error: 'Item not found' });
      item.visible = true;
      const itemsJson = JSON.stringify(items);
      ldb.updateTableState({ hiddenItems: itemsJson });
      broadcastItems(items);
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/table/items/:itemId/hide', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { itemId } = req.params;
      const state = await getTableState();
      const items = Array.isArray(state.hiddenItems) ? state.hiddenItems : [];
      const item = items.find(r => r.id === itemId);
      if (!item) return res.status(404).json({ error: 'Item not found' });
      item.visible = false;
      const itemsJson = JSON.stringify(items);
      ldb.updateTableState({ hiddenItems: itemsJson });
      broadcastItems(items);
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Tokens ────────────────────────────────────────────────────────────────────
  // Conditions are a list of names, sent as a list or as its JSON text. Anything
  // else (a broken JSON string, an object, numbers) is refused: it used to be
  // stored as is and broke every screen that read the token.
  const condsOf = (v) => {
    let list = v;
    if (typeof v === 'string') { try { list = JSON.parse(v || '[]'); } catch { return null; } }
    if (!Array.isArray(list) || list.length > 40) return null;
    if (!list.every(c => typeof c === 'string' && c.length <= 60)) return null;
    return JSON.stringify(list);
  };
  // Current HP never above the maximum, when the token has one.
  const capHp = (cur, max) => (max > 0 ? Math.min(cur, max) : cur);

  app.post('/api/table/tokens', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { name, type = 'custom', linkedId = '', assignedCharId = '', x = 0, y = 0, color = '#888888',
              hpCurrent = 0, hpMax = 0, hpTemp = 0, speed = 30, initiativeId = '',
              tokenSize = 1, portrait = null, portraitThumb = null, label = '', conditions = '[]',
              ac = null } = req.body || {};
      if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name required' });
      if (!['character','monster','npc','custom'].includes(type)) return res.status(400).json({ error: 'Invalid type' });
      const condJson = condsOf(conditions);
      if (condJson === null) return res.status(400).json({ error: 'Invalid conditions' });

      const resolvedInitId = String(initiativeId);

      let tokName = String(name).trim(), tokLabel = String(label || '');
      const unique = type === 'monster' ? uniqueMonsterName(String(linkedId)) : null;
      if (unique) {
        if (ldb.listTableTokens().some(t => t.type === 'monster' && t.linkedId === String(linkedId))) {
          return res.status(409).json({ error: `${unique} is unique and is already on the table.` });
        }
        tokName = unique;
        tokLabel = unique;
      }

      const newId = genId();
      const token = {
        name: tokName, type, linkedId: String(linkedId), assignedCharId: String(assignedCharId),
        x: parseInt(x) || 0, y: parseInt(y) || 0,
        color: String(color), hpCurrent: capHp(Math.max(0, parseInt(hpCurrent) || 0), Math.max(0, parseInt(hpMax) || 0)),
        hpMax: Math.max(0, parseInt(hpMax) || 0), hpTemp: Math.max(0, parseInt(hpTemp) || 0), speed: speedFt(speed),
        initiativeId: resolvedInitId, movedFt: 0, visible: true,
        tokenSize: Math.max(1, Math.min(4, parseInt(tokenSize) || 1)),
        portrait: typeof portrait === 'string' && (portrait.startsWith('data:image/') || portrait.startsWith('/uploads/')) ? portrait : null,
        portraitThumb: typeof portraitThumb === 'string' && portraitThumb.startsWith('/uploads/') ? portraitThumb : null,
        label: tokLabel.slice(0, LABEL_MAX),
        conditions: condJson,
        ac: ac != null ? (parseInt(ac) || null) : null,
        createdAt: new Date().toISOString()
      };
      ldb.createTableToken(newId, token);
      broadcastToken({ id: newId, ...token }, { action: 'token-added', token: { id: newId, ...token } });
      res.json({ ok: true, id: newId });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/table/tokens/:id', async (req, res) => {
    try {
      const tok = ldb.getTableToken(req.params.id);
      if (!tok) return res.status(404).json({ error: 'Not found' });

      if (masterAuth(req)) {
        const body = req.body || {};
        const bodyKeys = Object.keys(body);
        if (bodyKeys.length === 2 && body.x !== undefined && body.y !== undefined) {
          const newX = parseInt(body.x) || 0, newY = parseInt(body.y) || 0;
          const currentId = ldb.getInitState().currentId || '';
          if (currentId) {
            const dx = Math.abs(newX - (tok.x || 0)), dy = Math.abs(newY - (tok.y || 0));
            const dist = Math.max(dx, dy) * 5;
            const newMovedFt = (tok.movedFt || 0) + dist;
            ldb.updateTableToken(req.params.id, { x: newX, y: newY, movedFt: newMovedFt });
            broadcastToken(tok, { action: 'token-moved', id: req.params.id, x: newX, y: newY, movedFt: newMovedFt });
          } else {
            ldb.updateTableToken(req.params.id, { x: newX, y: newY });
            broadcastToken(tok, { action: 'token-moved', id: req.params.id, x: newX, y: newY, movedFt: tok.movedFt || 0 });
          }
          return res.json({ ok: true });
        }

        const { name, label, x, y, color, hpCurrent, hpMax, hpTemp, speed, initiativeId, visible, movedFt, tokenSize, conditions, linkedId, assignedCharId } = body;
        const update = {};
        if (name !== undefined && !String(name ?? '').trim()) return res.status(400).json({ error: 'Name required' });
        if (conditions !== undefined && condsOf(conditions) === null) return res.status(400).json({ error: 'Invalid conditions' });
        if (name !== undefined)          update.name = String(name).trim();
        if (label !== undefined)         update.label = String(label).trim();
        if (x !== undefined)             update.x = parseInt(x) || 0;
        if (y !== undefined)             update.y = parseInt(y) || 0;
        if (color !== undefined)         update.color = String(color);
        if (hpCurrent !== undefined)     update.hpCurrent = Math.max(0, parseInt(hpCurrent) || 0);
        if (hpMax !== undefined)         update.hpMax = Math.max(0, parseInt(hpMax) || 0);
        if (hpTemp !== undefined)        update.hpTemp = Math.max(0, parseInt(hpTemp) || 0);
        if (speed !== undefined)         update.speed = speedFt(speed);
        if (initiativeId !== undefined)  update.initiativeId = String(initiativeId);
        if (visible !== undefined)       update.visible = !!visible;
        if (movedFt !== undefined)       update.movedFt = Math.max(0, parseInt(movedFt) || 0);
        if (tokenSize !== undefined)     update.tokenSize = Math.max(1, Math.min(4, parseInt(tokenSize) || 1));
        if (conditions !== undefined)    update.conditions = condsOf(conditions);
        if (update.hpCurrent !== undefined || update.hpMax !== undefined) {
          const max = update.hpMax ?? tok.hpMax ?? 0;
          const cur = update.hpCurrent ?? tok.hpCurrent ?? 0;
          if (max > 0 && cur > max) update.hpCurrent = max;
        }
        if (linkedId !== undefined)      update.linkedId = String(linkedId);
        if (assignedCharId !== undefined) update.assignedCharId = String(assignedCharId);
        // Timers of removed conditions go; damage queues a concentration save (combat.js).
        Object.assign(update, ctx.combatFieldsFor?.(tok, update) || {});
        ldb.updateTableToken(req.params.id, update);
        const updated = { ...tok, ...update };
        broadcastToken(updated, { action: 'token-updated', token: updated, ...(ctx.concEndedNote?.(tok, update) || {}) });

        // A renamed token renames its initiative entry too (v416), as the
        // player's own rename below already did.
        if (update.name && update.name !== tok.name && tok.initiativeId && ldb.getInitEntry(tok.initiativeId)) {
          ldb.updateInitEntry(tok.initiativeId, { name: update.name });
          broadcast('initiative', { action: 'updated' });
        }

        // Conditions the DM put on a player's own token, named so they can see
        // what changed without hunting through the token panel.
        if (conditions !== undefined && tok.linkedId && (tok.type === 'character' || tok.type === 'npc')) {
          const listOf = (v) => {
            try { return Array.isArray(v) ? v : JSON.parse(v || '[]'); } catch { return []; }
          };
          const before = listOf(tok.conditions);
          const after = listOf(update.conditions);
          const added = after.filter(c => !before.includes(c));
          const removed = before.filter(c => !after.includes(c));
          if (added.length || removed.length) {
            ctx.notify?.({
              to: tok.linkedId, kind: 'condition', priority: 'alert',
              title: added.length ? 'You are now ' + added.join(', ') : 'No longer ' + removed.join(', '),
              data: { href: '/table.html' },
            });
          }
        }

        const hpChanged = hpCurrent !== undefined || hpMax !== undefined || hpTemp !== undefined;
        if (hpChanged && tok.linkedId && (tok.type === 'character' || tok.type === 'npc')) {
          try {
            const char = await getCharacter(tok.linkedId);
            if (char) {
              let cdata = {};
              try { cdata = JSON.parse(char.dataJson || '{}'); } catch {}
              if (update.hpCurrent !== undefined) cdata.hpcur = String(update.hpCurrent);
              if (hpMax !== undefined)     cdata.hpmax  = String(update.hpMax);
              if (hpTemp !== undefined)    cdata.hptemp = String(update.hpTemp);
              ldb.updateCharacter(tok.linkedId, { dataJson: JSON.stringify(cdata) });
              broadcast('characters', { action: 'updated', id: tok.linkedId });

              // This branch is the DM's, so an HP change here was done TO the
              // player rather than by them — their sheet would otherwise just
              // change underneath them with no explanation.
              if (hpCurrent !== undefined) {
                const before = tok.hpCurrent ?? 0;
                const after = update.hpCurrent;
                const delta = after - before;
                if (delta !== 0) {
                  ctx.notify?.({
                    to: tok.linkedId,
                    kind: delta < 0 ? 'damage' : 'healing',
                    title: delta < 0 ? `You took ${-delta} damage` : `You were healed ${delta}`,
                    body: `HP ${after}${update.hpMax ?? tok.hpMax ? ' / ' + (update.hpMax ?? tok.hpMax) : ''}`,
                    // Something done to the character: it pops up, like any
                    // other news that matters to the player it happened to.
                    priority: 'alert',
                    data: { href: '/table.html' },
                  });
                }
              }
            }
          } catch (syncErr) { console.error('char HP sync:', syncErr); }
        }
        res.json({ ok: true });
      } else {
        const body = req.body || {};
        // A companion's owner sets its HP, conditions, name and whether the
        // other players can see it. A move alone goes down the path below.
        if (tok.type === 'companion' && Object.keys(body).some(k => k !== 'x' && k !== 'y')
            && await ownsCompanion(tok, req)) {
          const update = {};
          if (body.name !== undefined && String(body.name).trim()) update.name = String(body.name).trim().slice(0, 60);
          if (body.hpCurrent !== undefined)  update.hpCurrent = Math.max(0, parseInt(body.hpCurrent) || 0);
          if (body.hpMax !== undefined)      update.hpMax     = Math.max(0, parseInt(body.hpMax) || 0);
          if (body.hpTemp !== undefined)     update.hpTemp    = Math.max(0, parseInt(body.hpTemp) || 0);
          if (body.visible !== undefined)    update.visible   = !!body.visible;
          if (body.conditions !== undefined) {
            update.conditions = condsOf(body.conditions);
            if (update.conditions === null) return res.status(400).json({ error: 'Invalid conditions' });
          }
          if (update.hpCurrent !== undefined || update.hpMax !== undefined) {
            const max = update.hpMax ?? tok.hpMax ?? 0;
            update.hpCurrent = capHp(update.hpCurrent ?? tok.hpCurrent ?? 0, max);
          }
          if (!Object.keys(update).length) return res.status(400).json({ error: 'Nothing to update' });
          Object.assign(update, ctx.combatFieldsFor?.(tok, update) || {});
          ldb.updateTableToken(req.params.id, update);
          const updated = { ...tok, ...update };
          broadcastToken(updated, { action: 'token-updated', token: updated, ...(ctx.concEndedNote?.(tok, update) || {}) });
          if (update.name && tok.initiativeId && ldb.getInitEntry(tok.initiativeId)) {
            ldb.updateInitEntry(tok.initiativeId, { name: update.name });
          }
          // Renamed, or hidden/shown: its tracker row changes for the others
          // too (GET /api/initiative leaves a hidden companion's row out).
          if (tok.initiativeId && (update.name || update.visible !== undefined)) {
            broadcast('initiative', { action: 'updated' });
          }
          return res.json({ ok: true });
        }
        if (body.conditions !== undefined && Object.keys(body).length === 1) {
          const condVal = condsOf(body.conditions);
          if (condVal === null) return res.status(400).json({ error: 'Invalid conditions' });
          const condUpdate = { conditions: condVal };
          Object.assign(condUpdate, ctx.combatFieldsFor?.(tok, condUpdate) || {});
          ldb.updateTableToken(req.params.id, condUpdate);
          broadcastToken(tok, { action: 'token-updated', token: { ...tok, ...condUpdate } });
          return res.json({ ok: true });
        }
        if ((body.hpCurrent !== undefined || body.hpTemp !== undefined) && (tok.type === 'character' || tok.type === 'npc')) {
          const update = {};
          if (body.hpCurrent !== undefined) update.hpCurrent = capHp(Math.max(0, parseInt(body.hpCurrent) || 0), tok.hpMax || 0);
          if (body.hpTemp !== undefined)    update.hpTemp    = Math.max(0, parseInt(body.hpTemp) || 0);
          Object.assign(update, ctx.combatFieldsFor?.(tok, update) || {});
          ldb.updateTableToken(req.params.id, update);
          const updated = { ...tok, ...update };
          broadcastToken(updated, { action: 'token-updated', token: updated, ...(ctx.concEndedNote?.(tok, update) || {}) });
          if (tok.linkedId) {
            try {
              const char = await getCharacter(tok.linkedId);
              if (char) {
                let cdata = {};
                try { cdata = JSON.parse(char.dataJson || '{}'); } catch {}
                if (update.hpCurrent !== undefined) cdata.hpcur  = String(update.hpCurrent);
                if (update.hpTemp !== undefined)    cdata.hptemp = String(update.hpTemp);
                ldb.updateCharacter(tok.linkedId, { dataJson: JSON.stringify(cdata) });
                broadcast('characters', { action: 'updated', id: tok.linkedId });
              }
            } catch (syncErr) { console.error('char HP sync:', syncErr); }
          }
          return res.json({ ok: true });
        }

        const { x, y } = body;
        if (x === undefined || y === undefined) return res.status(400).json({ error: 'x and y required' });
        // Item 11: token movement is open to everyone. Players may move any token
        // (characters and monsters) regardless of ownership or whose turn it is.
        // Accidental moves are recoverable via the client-side Undo button.
        const currentId = ldb.getInitState().currentId || '';
        const newX = parseInt(x) || 0, newY = parseInt(y) || 0;
        if (currentId) {
          const dx = Math.abs(newX - (tok.x || 0)), dy = Math.abs(newY - (tok.y || 0));
          const dist = Math.max(dx, dy) * 5;
          const newMovedFt = (tok.movedFt || 0) + dist;
          ldb.updateTableToken(req.params.id, { x: newX, y: newY, movedFt: newMovedFt });
          broadcastToken(tok, { action: 'token-moved', id: req.params.id, x: newX, y: newY, movedFt: newMovedFt });
        } else {
          ldb.updateTableToken(req.params.id, { x: newX, y: newY });
          broadcastToken(tok, { action: 'token-moved', id: req.params.id, x: newX, y: newY, movedFt: tok.movedFt || 0 });
        }
        res.json({ ok: true });
      }
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/table/tokens/:id', async (req, res) => {
    try {
      const tok = ldb.getTableToken(req.params.id);
      // The DM removes any token; a player dismisses their own companion.
      if (!masterAuth(req) && !(await ownsCompanion(tok, req))) return res.status(401).json({ error: 'Unauthorized' });
      if (!tok) return res.status(404).json({ error: 'Not found' });
      const isDmCaller = masterAuth(req);

      let initiativeBroadcastNeeded = false;
      const initSnap = tok.initiativeId ? ldb.getInitEntry(tok.initiativeId) : null;
      let wasCurrentTurn = false, nextAfter = '';
      if (tok.initiativeId) {
        const state = ldb.getInitState();
        wasCurrentTurn = state.currentId === tok.initiativeId;
        if (wasCurrentTurn) {
          const entries = ldb.listInitEntries();
          const idx = entries.findIndex(e => e.id === tok.initiativeId);
          const remaining = entries.filter(e => e.id !== tok.initiativeId);
          const nextId = remaining.length > 0 ? (remaining[idx % remaining.length]?.id || remaining[0].id) : '';
          ldb.deleteInitEntry(tok.initiativeId);
          ldb.setInitState(nextId);
          nextAfter = nextId;
        } else {
          ldb.deleteInitEntry(tok.initiativeId);
        }
        initiativeBroadcastNeeded = true;
      }

      ldb.deleteTableToken(req.params.id);

      broadcast('table', { action: 'token-removed', id: req.params.id });
      // The next creature's turn starts as it does on Next (v416).
      if (wasCurrentTurn && nextAfter) ctx.beginTurn?.(tok.initiativeId, nextAfter);
      if (initiativeBroadcastNeeded) broadcast('initiative', { action: 'delete' });

      // Undo: put the token back exactly as it was, with its initiative entry,
      // and its turn if the turn has not moved on since.
      const undoInfo = ctx.undo ? ctx.undo.register({
        campaignId: ctx.currentCampaignId ? ctx.currentCampaignId() : '',
        ownerCharId: isDmCaller ? '' : (tok.assignedCharId || ''),
        label: `Removed ${tok.name || 'a token'}`,
        run: async () => {
          if (ldb.getTableToken(tok.id)) return;   // already back
          const { id: _id, ...fields } = tok;
          ldb.createTableToken(tok.id, fields);
          ldb.updateTableToken(tok.id, fields);    // every column, including ones added later
          let initChanged = false;
          if (initSnap && !ldb.getInitEntry(initSnap.id)) {
            const { id: _iid, ...ifields } = initSnap;
            ldb.createInitEntry(initSnap.id, ifields);
            ldb.updateInitEntry(initSnap.id, ifields);
            if (wasCurrentTurn && (ldb.getInitState()?.currentId || '') === nextAfter) ldb.setInitState(initSnap.id);
            initChanged = true;
          }
          const back = ldb.getTableToken(tok.id);
          broadcastToken(back, { action: 'token-added', token: back });
          if (initChanged) broadcast('initiative', { action: 'updated' });
        },
      }) : null;
      res.json({ ok: true, ...(undoInfo || {}) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Companions: summon and initiative ─────────────────────────────────────────
  // POST /api/table/companions/summon { charId, companionId } — the player (or
  // the DM) puts one of the character's companions on the map beside the
  // character's token, at full HP. Summoning the same one again adds another
  // (Conjure Animals), numbered so they can be told apart.
  app.post('/api/table/companions/summon', async (req, res) => {
    try {
      const { charId, companionId } = req.body || {};
      if (!charId || !companionId) return res.status(400).json({ error: 'charId and companionId required' });
      if (!masterAuth(req) && (await charAuth(String(charId), req)) !== 200)
        return res.status(401).json({ error: 'Unauthorized' });
      const char = await getCharacter(String(charId));
      if (!char) return res.status(404).json({ error: 'Character not found' });
      let data = {}, list = [];
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      try { list = JSON.parse(data._companions || '[]'); } catch {}
      const c = Array.isArray(list) ? list.find(x => x && String(x.id) === String(companionId)) : null;
      if (!c) return res.status(404).json({ error: 'Companion not found' });

      const all = ldb.listTableTokens();
      const owner = all.find(t => t.linkedId === String(charId) && (t.type === 'character' || t.type === 'npc'));
      const size = Math.max(1, Math.min(4, parseInt(c.size) || 1));
      const { x, y } = companionSpot(all, owner, size);
      const baseName = String(c.name || '').trim().slice(0, 60) || 'Companion';
      const names = new Set(all.map(t => t.name));
      let name = baseName;
      for (let n = 2; names.has(name); n++) name = `${baseName} ${n}`;
      const upload = (v) => (typeof v === 'string' && v.startsWith('/uploads/') ? v : null);
      const portrait = upload(c.portrait), portraitThumb = upload(c.portraitThumb);
      const hpMax = Math.max(0, parseInt(c.hpMax) || 0);
      const speed = parseInt(c.speed);
      const companion = {
        id: String(c.id),
        initMode: c.initMode === 'own' ? 'own' : 'shared',
        initBonus: parseInt(c.initBonus) || 0,
        attacks: (Array.isArray(c.attacks) ? c.attacks : []).slice(0, 20).map(a => ({
          name:   String(a?.name || '').slice(0, 60),
          toHit:  String(a?.toHit ?? '').slice(0, 10),
          damage: String(a?.damage || '').slice(0, 80),
        })).filter(a => a.name || a.damage),
        notes: String(c.notes || '').slice(0, 2000),
        portrait, portraitThumb,
      };
      // The monster stat block a summon spell gave it (lib/summon.js), shown in
      // full in the panel. It is the player's own sheet data, so only a plain
      // object of a bounded size is carried; the panel escapes what it shows.
      if (c.statBlock && typeof c.statBlock === 'object' && !Array.isArray(c.statBlock)) {
        const sb = JSON.stringify(c.statBlock);
        if (sb.length <= 24000) companion.statBlock = JSON.parse(sb);
      }
      const newId = genId();
      const token = {
        name, type: 'companion', linkedId: '', assignedCharId: String(charId),
        x, y, color: '#888888',
        hpCurrent: hpMax, hpMax, hpTemp: 0,
        speed: Number.isFinite(speed) ? Math.max(0, speed) : 30,
        movedFt: 0, initiativeId: '', visible: true, tokenSize: size,
        portrait, portraitThumb, label: '', conditions: '[]',
        ac: parseInt(c.ac) || null,
        companion: JSON.stringify(companion),
        createdAt: new Date().toISOString(),
      };
      ldb.createTableToken(newId, token);
      broadcastToken({ id: newId, ...token }, { action: 'token-added', token: { id: newId, ...token } });
      res.json({ ok: true, id: newId });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST /api/table/companions/:id/initiative { roll } — a companion that acts
  // on its own turn gets its own row in the tracker (one that shares its
  // owner's turn never calls this). Rolling again replaces the roll.
  app.post('/api/table/companions/:id/initiative', async (req, res) => {
    try {
      const tok = ldb.getTableToken(req.params.id);
      if (!tok || tok.type !== 'companion') return res.status(404).json({ error: 'Not found' });
      if (!masterAuth(req) && !(await ownsCompanion(tok, req))) return res.status(401).json({ error: 'Unauthorized' });
      const roll = parseInt((req.body || {}).roll);
      if (!Number.isFinite(roll)) return res.status(400).json({ error: 'roll required' });
      let entryId = tok.initiativeId && ldb.getInitEntry(tok.initiativeId) ? tok.initiativeId : '';
      if (entryId) {
        ldb.updateInitEntry(entryId, { roll, name: tok.name });
      } else {
        entryId = genId();
        ldb.createInitEntry(entryId, { name: tok.name, roll, charId: '', monsterId: '', createdAt: new Date().toISOString() });
        ldb.updateTableToken(tok.id, { initiativeId: entryId });
        const updated = { ...tok, initiativeId: entryId };
        broadcastToken(updated, { action: 'token-updated', token: updated });
      }
      broadcast('initiative', { action: 'updated' });
      res.json({ ok: true, id: entryId });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/table/tokens/:id/portrait', express.json({ limit: '12mb' }), async (req, res) => {
    try {
      if (!masterAuth(req) && !(await ownsCompanion(ldb.getTableToken(req.params.id), req)))
        return res.status(401).json({ error: 'Unauthorized' });
      const { dataUrl } = req.body || {};
      if (typeof dataUrl !== 'string' || (dataUrl !== '' && !dataUrl.match(/^data:image\//)))
        return res.status(400).json({ error: 'Image data URL required' });
      const tok = ldb.getTableToken(req.params.id);
      if (!tok) return res.status(404).json({ error: 'Not found' });

      let portrait = null, portraitThumb = null, customPortrait = 0;

      if (dataUrl === '') {
        // Clearing custom portrait — delete custom files and restore the
        // linked monster's or character's portrait (a companion's: the one
        // on its owner's sheet)
        if (tok.customPortrait) {
          deleteUploadFile(tok.portrait);
          deleteUploadFile(tok.portraitThumb);
        }
        if (tok.type === 'companion') {
          const c = companionOf(tok);
          portrait = c.portrait || null;
          portraitThumb = c.portraitThumb || null;
        } else if (tok.linkedId && tok.type === 'monster') {
          const mon = ldb.getMonster(tok.linkedId);
          if (mon) {
            let d = {};
            try { d = JSON.parse(mon.dataJson || '{}'); } catch {}
            portrait = d.portrait || null;
            portraitThumb = d.portraitThumb || null;
          }
        } else if (tok.linkedId) {
          const p = ldb.listMedia(tok.linkedId).find(r => r.isPortrait);
          if (p) { portrait = p.dataUrl || null; portraitThumb = p.thumbUrl || null; }
        }
        customPortrait = 0;
      } else {
        // Upload new custom portrait
        const mimeMatch = dataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/s);
        if (!mimeMatch) return res.status(400).json({ error: 'Invalid image format' });
        // Only a picture this token was given itself is its own to delete: a
        // linked monster's, character's or companion's belongs to them.
        if (tok.customPortrait) {
          deleteUploadFile(tok.portrait);
          deleteUploadFile(tok.portraitThumb);
        }
        const buffer = Buffer.from(mimeMatch[2], 'base64');
        // New name per upload, so the map shows the new picture, not a cached one.
        const urls = await processImageSizes(mimeMatch[1], buffer, 'tokens', `${req.params.id}-${Date.now().toString(36)}`);
        portrait = urls.original;
        portraitThumb = urls.thumb;
        customPortrait = 1;
      }

      const update = { portrait, portraitThumb, customPortrait };
      ldb.updateTableToken(req.params.id, update);
      broadcastToken(tok, { action: 'token-updated', token: { ...tok, ...update } });
      res.json({ ok: true, portrait, portraitThumb });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // A ping flashes on every screen at the table; since v240 only someone
  // logged into this campaign can send one.
  app.post('/api/table/ping', async (req, res) => {
    if (!sessionAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const { x, y, color = '#ffff00' } = req.body || {};
      if (x === undefined || y === undefined) return res.status(400).json({ error: 'x and y required' });
      broadcast('table', { action: 'ping', x: parseFloat(x), y: parseFloat(y), color: String(color).slice(0,20) });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/table/clear', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      ldb.clearTableTokens();
      ldb.clearInitEntries();
      ldb.setInitState('');
      broadcast('table', { action: 'tokens-cleared' });
      broadcast('initiative', { action: 'clear' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Prepared Maps ─────────────────────────────────────────────────────────────
  // Maps the DM prepares ahead of a session — hidden rooms, secret tokens, fog
  // still to lift. Reading them is DM-only as well as writing (v240); players
  // see a map only once it is loaded onto the table.
  app.get('/api/prepared-maps', async (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const maps = ldb.listPreparedMaps().map(m => ({
        ...m,
        fogRegions: (() => { try { return JSON.parse(m.fogRegions || '[]'); } catch { return []; } })(),
        hiddenItems: (() => { try { return JSON.parse(m.hiddenItems || '[]'); } catch { return []; } })(),
        preparedTokens: (() => { try { return JSON.parse(m.preparedTokens || '[]'); } catch { return []; } })(),
        mapNotes: parseNotes(m.mapNotes),
        hasImage: !!mediaDb.prepare('SELECT id FROM shared_media WHERE id = ?').get('prep-map-' + m.id),
      }));
      res.json(maps);
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/prepared-maps', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const name = (req.body?.name || '').trim() || 'Untitled Map';
      const id = genId();
      const fields = { name, createdAt: new Date().toISOString() };
      ldb.createPreparedMap(id, fields);
      res.json({ ok: true, id });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/prepared-maps/:id', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const body = req.body || {};
      const fields = {};
      if (body.name !== undefined) fields.name = String(body.name).trim();
      if (body.cellSize !== undefined) fields.cellSize = Math.max(20, Math.min(200, parseInt(body.cellSize) || 50));
      if (body.offsetX !== undefined) fields.offsetX = parseInt(body.offsetX) || 0;
      if (body.offsetY !== undefined) fields.offsetY = parseInt(body.offsetY) || 0;
      if (body.mapWidth !== undefined) fields.mapWidth = parseInt(body.mapWidth) || 0;
      if (body.mapHeight !== undefined) fields.mapHeight = parseInt(body.mapHeight) || 0;
      if (body.fogRegions !== undefined) fields.fogRegions = JSON.stringify(Array.isArray(body.fogRegions) ? body.fogRegions : []);
      if (body.hiddenItems !== undefined) fields.hiddenItems = JSON.stringify(Array.isArray(body.hiddenItems) ? body.hiddenItems : []);
      if (body.preparedTokens !== undefined) fields.preparedTokens = JSON.stringify(Array.isArray(body.preparedTokens) ? body.preparedTokens : []);
      if (body.mapNotes !== undefined) fields.mapNotes = JSON.stringify(cleanNotes(body.mapNotes));
      if (Object.keys(fields).length === 0) return res.json({ ok: true });
      ldb.updatePreparedMap(req.params.id, fields);
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/prepared-maps/:id', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { id } = req.params;
      const rows = ldb.snapshotRows('prepared_maps', [id]);
      ldb.deletePreparedMap(id);
      // The image (a file and its shared_media row) stays until the undo runs
      // out (v384), so undoing brings the map back whole.
      const prepDelId = 'prep-map-' + id;
      const dropImage = () => {
        const prepDelItem = _mediaGet.get(prepDelId);
        if (prepDelItem) { const s = prepDelItem.data.toString(); if (s.startsWith('FILE:')) deleteUploadFile(s.slice(5)); }
        mediaDb.prepare('DELETE FROM shared_media WHERE id = ?').run(prepDelId);
      };
      const undoInfo = registerDeleteUndo(ctx, {
        table: 'prepared_maps', rows, label: `Deleted "${rows[0]?.name || 'the map'}"`, onExpire: dropImage,
      });
      res.json({ ok: true, ...(undoInfo || {}) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // DM-only, so prepare-map.js fetches this with its credential and shows the
  // result as a blob: URL — a bare <img src> cannot send a header.
  app.get('/api/prepared-maps/:id/image', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    const item = _mediaGet.get('prep-map-' + req.params.id);
    if (!item) return res.status(404).send('No image uploaded');
    const dataStr = item.data.toString();
    if (dataStr.startsWith('FILE:')) {
      // Re-uploading an image to an existing prepared map overwrites the same
      // on-disk path, so version the redirect target to avoid a stale browser cache.
      let target = dataStr.slice(5);
      if (item.created_at) target += (target.includes('?') ? '&' : '?') + 'v=' + item.created_at;
      return res.redirect(target);
    }
    const etag = `"${crypto.createHash('md5').update(item.data).digest('hex')}"`;
    if (req.headers['if-none-match'] === etag) return res.status(304).end();
    res.set('Content-Type', item.mime_type);
    res.set('Cache-Control', 'private, max-age=300');
    res.set('ETag', etag);
    res.send(item.data);
  });

  app.post('/api/prepared-maps/:id/image', express.json({ limit: '34mb' }), async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { dataUrl, mapWidth, mapHeight } = req.body || {};
      if (!dataUrl || !dataUrl.startsWith('data:image/')) return res.status(400).json({ error: 'Invalid image' });
      const mimeMatch = dataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/s);
      if (!mimeMatch) return res.status(400).json({ error: 'Invalid image format' });
      const mimeType = mimeMatch[1];
      const b64 = mimeMatch[2];
      if (Math.ceil(b64.length * 0.75) > 30_000_000) return res.status(413).json({ error: 'Image too large (max ~30 MB)' });
      const prepMapId = 'prep-map-' + req.params.id;
      const oldPrepMap = _mediaGet.get(prepMapId);
      if (oldPrepMap) { const s = oldPrepMap.data.toString(); if (s.startsWith('FILE:')) deleteUploadFile(s.slice(5)); }
      const prepFileUrl = saveUploadFile('maps', prepMapId, mimeType, b64);
      _mapUpsert.run(prepMapId, mimeType, Buffer.from('FILE:' + prepFileUrl), Date.now());
      const sizeFields = { mapWidth: parseInt(mapWidth) || 0, mapHeight: parseInt(mapHeight) || 0 };
      ldb.updatePreparedMap(req.params.id, sizeFields);
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  /**
   * Put prepared map `map` on the table: its image, grid, fog, items and notes,
   * and its prepared tokens in place of every token and initiative entry.
   * Returns how many tokens were placed. Shared by the route below and scenes (v387).
   */
  function loadPreparedMapNow(map) {
    const srcId = 'prep-map-' + map.id;
    const imgRow = _mediaGet.get(srcId);
    if (imgRow) {
      const srcDataStr = imgRow.data.toString();
      if (srcDataStr.startsWith('FILE:')) {
        const srcFilePath = path.join(__dirname, 'public', srcDataStr.slice(5));
        const ext = path.extname(srcFilePath);
        const destFileUrl = `/uploads/maps/${tableMapFileBase()}${ext}`;
        const destFilePath = path.join(__dirname, 'public', destFileUrl);
        const oldTableMap = _mediaGet.get(TABLE_MAP_MEDIA_ID);
        if (oldTableMap) { const s = oldTableMap.data.toString(); if (s.startsWith('FILE:') && s.slice(5) !== destFileUrl) deleteUploadFile(s.slice(5)); }
        try { fs.mkdirSync(path.dirname(destFilePath), { recursive: true }); fs.copyFileSync(srcFilePath, destFilePath); } catch {}
        _mapUpsert.run(TABLE_MAP_MEDIA_ID, imgRow.mime_type, Buffer.from('FILE:' + destFileUrl), Date.now());
      } else {
        _mapUpsert.run(TABLE_MAP_MEDIA_ID, imgRow.mime_type, imgRow.data, Date.now());
      }
    }
    const fogRegions = (() => { try { return JSON.parse(map.fogRegions || '[]'); } catch { return []; } })();
    const hiddenItems = (() => { try { return JSON.parse(map.hiddenItems || '[]'); } catch { return []; } })();
    const stateUpdate = {
      cellSize: map.cellSize || 50,
      offsetX: map.offsetX || 0,
      offsetY: map.offsetY || 0,
      mapWidth: map.mapWidth || 0,
      mapHeight: map.mapHeight || 0,
      hasMap: imgRow ? true : false,
      fogRegions: JSON.stringify(fogRegions),
      hiddenItems: JSON.stringify(hiddenItems),
    };
    // The map's notes replace the table's, like its fog and items do.
    const mapNotes = parseNotes(map.mapNotes);
    stateUpdate.mapNotes = JSON.stringify(mapNotes);
    ldb.updateTableState(stateUpdate);
    broadcast('table', { action: 'map-updated' });
    broadcast('table', { action: 'fog-updated', fogRegions });
    broadcastItems(hiddenItems);
    broadcastNotes(mapNotes);

    // Clear all existing tokens and initiative before placing prepared tokens
    ldb.clearTableTokens();
    ldb.clearInitEntries();
    ldb.setInitState('');
    broadcast('table', { action: 'tokens-cleared' });
    broadcast('initiative', { action: 'clear' });

    // Place prepared tokens onto the table
    const preparedTokens = (() => { try { return JSON.parse(map.preparedTokens || '[]'); } catch { return []; } })();
    // A unique monster prepared twice (before it was marked unique) is placed
    // once, under its name.
    const placedUnique = new Set();
    let placed = 0;
    for (const pt of preparedTokens) {
      const unique = pt.type === 'monster' ? uniqueMonsterName(String(pt.linkedId || '')) : null;
      if (unique) {
        if (placedUnique.has(pt.linkedId)) continue;
        placedUnique.add(pt.linkedId);
      }
      placed++;
      const tokenId = genId();
      const token = {
        name: unique || String(pt.name || 'Token').trim(),
        type: ['monster','npc','character','custom'].includes(pt.type) ? pt.type : 'custom',
        linkedId: String(pt.linkedId || ''),
        assignedCharId: '',
        x: parseInt(pt.x) || 0,
        y: parseInt(pt.y) || 0,
        color: String(pt.color || '#888888'),
        hpCurrent: parseInt(pt.hpMax) || 0,
        hpMax: parseInt(pt.hpMax) || 0,
        hpTemp: 0,
        speed: speedFt(pt.speed),
        initiativeId: '',
        movedFt: 0,
        visible: pt.visibleToPlayers !== false,
        tokenSize: Math.max(1, Math.min(4, parseInt(pt.tokenSize) || 1)),
        portrait: typeof pt.portrait === 'string' ? pt.portrait : null,
        portraitThumb: typeof pt.portraitThumb === 'string' ? pt.portraitThumb : null,
        label: String(unique || pt.label || '').slice(0, LABEL_MAX),
        conditions: '[]',
        ac: pt.ac != null ? (parseInt(pt.ac) || null) : null,
        createdAt: new Date().toISOString(),
      };
      ldb.createTableToken(tokenId, token);
      broadcastToken({ id: tokenId, ...token }, { action: 'token-added', token: { id: tokenId, ...token } });
    }

    return placed;
  }

  app.post('/api/prepared-maps/:id/load-to-table', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const map = ldb.getPreparedMap(req.params.id);
      if (!map) return res.status(404).json({ error: 'Prepared map not found' });
      const placed = loadPreparedMapNow(map);
      res.json({ ok: true, tokensPlaced: placed });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // For scenes (server/routes/scenes.js, v387): the same steps the buttons use.
  ctx.tableOps = {
    showWaitingScreen: showWaitingScreenNow,
    closeWaitingScreen: closeWaitingScreenNow,
    loadPreparedMap: loadPreparedMapNow,
    /** What loading a map would wipe. */
    busy: () => ({ tokens: ldb.listTableTokens().length, initiative: ldb.listInitEntries().length }),
  };
}
