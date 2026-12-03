// Written by Irmak Hakman — 2026-12-04 01:20
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

import { cleanScene, scenePlan, sceneLoadsMap } from '../../lib/scenes.js';
import { registerDeleteUndo } from '../../lib/undo.js';

/**
 * Scenes (v387) — DM only. A scene is what the table switches to in one go:
 * a prepared map, music, a waiting screen (lib/scenes.js has the rules).
 *
 *   GET    /api/scenes                 the list, in order, with the last one used
 *   POST   /api/scenes                 a new scene (at the end)
 *   PUT    /api/scenes/:id             edit
 *   DELETE /api/scenes/:id             delete, with undo
 *   POST   /api/scenes/order { ids }   drag to reorder
 *   POST   /api/scenes/:id/activate    switch the table to it
 *
 * Activating runs the same functions as the Waiting Screens, Prepare Map and
 * Music buttons (ctx.tableOps, ctx.soundOps), so this registers after them.
 */
export default function register(app, ctx) {
  const { ldb, masterAuth, genId, broadcast } = ctx;

  const changed = () => broadcast('scenes', { changed: true }, undefined, { dmOnly: true });

  const exists = (s) => ({
    map: !!(s.preparedMapId && ldb.getPreparedMap(s.preparedMapId)),
    playlist: !!(s.playlistId && ldb.getPlaylist(s.playlistId)),
    screen: !!(s.waitingScreenId && ldb.getWaitingScreen(s.waitingScreenId)),
  });

  app.get('/api/scenes', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const scenes = ldb.listScenes();
      // The one switched to most recently is highlighted on the page.
      const last = scenes.filter(s => s.activatedAt).sort((a, b) => b.activatedAt.localeCompare(a.activatedAt))[0];
      res.json({ scenes, currentId: last ? last.id : '' });
    } catch (err) { console.error('GET /api/scenes:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/scenes', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const id = genId();
      const end = ldb.listScenes().reduce((m, s) => Math.max(m, s.sortOrder || 0), -1) + 1;
      ldb.createScene(id, { ...cleanScene(req.body), sortOrder: end });
      changed();
      res.json({ ok: true, scene: ldb.getScene(id) });
    } catch (err) { console.error('POST /api/scenes:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/scenes/order', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 500).map(String) : null;
      if (!ids) return res.status(400).json({ error: 'ids required' });
      ldb.reorderScenes(ids);
      changed();
      res.json({ ok: true });
    } catch (err) { console.error('POST /api/scenes/order:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/scenes/:id', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const prev = ldb.getScene(req.params.id);
      if (!prev) return res.status(404).json({ error: 'Not found' });
      ldb.updateScene(prev.id, cleanScene(req.body, prev));
      changed();
      res.json({ ok: true, scene: ldb.getScene(prev.id) });
    } catch (err) { console.error('PUT /api/scenes/:id:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/scenes/:id', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const prev = ldb.getScene(req.params.id);
      if (!prev) return res.status(404).json({ error: 'Not found' });
      const rows = ldb.snapshotRows('scenes', [prev.id]);
      ldb.deleteScene(prev.id);
      changed();
      const undoInfo = registerDeleteUndo(ctx, {
        table: 'scenes', rows, label: `Deleted "${prev.name || 'the scene'}"`, after: changed,
      });
      res.json({ ok: true, ...(undoInfo || {}) });
    } catch (err) { console.error('DELETE /api/scenes/:id:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // { force: true } after the DM has agreed that loading the map clears the
  // table's tokens and initiative; without it a scene that would do so on a
  // busy table answers 409 { needsConfirm, tokens, initiative } and changes nothing.
  app.post('/api/scenes/:id/activate', (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const scene = ldb.getScene(req.params.id);
      if (!scene) return res.status(404).json({ error: 'Not found' });
      if (!ctx.tableOps || !ctx.soundOps) return res.status(500).json({ error: 'Server error' });
      const plan = scenePlan(scene, exists(scene));

      if (sceneLoadsMap(plan) && !req.body?.force) {
        const busy = ctx.tableOps.busy();
        if (busy.tokens || busy.initiative) return res.status(409).json({ needsConfirm: true, ...busy });
      }

      const done = [];
      let tokensPlaced = 0;
      for (const st of plan.steps) {
        if (st.step === 'waiting-show') ctx.tableOps.showWaitingScreen(st.id, { minutes: 0 });
        else if (st.step === 'map') tokensPlaced = ctx.tableOps.loadPreparedMap(ldb.getPreparedMap(st.id));
        else if (st.step === 'music-play') ctx.soundOps.play(st.playlistId, st.trackIndex, 0);
        else if (st.step === 'music-stop') ctx.soundOps.stop();
        else if (st.step === 'waiting-back') ctx.tableOps.closeWaitingScreen();
        done.push(st.step);
      }
      ldb.updateScene(scene.id, { activatedAt: new Date().toISOString() });
      changed();
      res.json({ ok: true, done, missing: plan.missing, tokensPlaced });
    } catch (err) { console.error('POST /api/scenes/:id/activate:', err); res.status(500).json({ error: 'Server error' }); }
  });
}
