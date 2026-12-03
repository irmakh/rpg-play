// Written by Irmak Hakman — 2026-12-03 21:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

import { DM_RECIPIENT } from '../notify.js';

/**
 * Notifications — the reader.
 *
 * Everything here answers for exactly one viewer: the DM of this campaign, or a
 * character who proves who they are. A caller may only ever read or modify the
 * deliveries addressed to themselves, which is why every handler resolves the
 * viewer first and then uses that key — never one taken from the request body.
 */
export default function register(app, ctx) {
  const { ldb, masterAuth, charAuth } = ctx;

  /**
   * Who is asking? The DM password wins; otherwise a character id backed by
   * that character's password. Returns null for anyone who proved neither,
   * which is how the console screens and signed-out viewers land.
   */
  async function viewer(req) {
    if (masterAuth(req)) return DM_RECIPIENT;
    const charId = req.headers['x-character-id'];
    if (charId && (await charAuth(charId, req)) === 200) return String(charId);
    return null;
  }

  /**
   * Unread counts the bell needs (v378): `unread` is everything, as before;
   * `important` is what its number shows (priority 'alert'); `feed` is rolls,
   * table chat and music, shown as a dot.
   */
  function counts(me) {
    return {
      unread: ldb.unreadNotificationCount(me),
      important: ldb.unreadNotificationCountByPriority(me, 'alert'),
      feed: ldb.unreadNotificationCountByPriority(me, 'feed'),
    };
  }

  app.get('/api/notifications', async (req, res) => {
    try {
      const me = await viewer(req);
      if (!me) return res.status(401).json({ error: 'Unauthorized' });

      const limit = Math.max(1, Math.min(200, parseInt(req.query.limit) || 50));
      // The latest rows, plus the latest important ones however old (v378): a
      // busy table's rolls must not push an unread alert out of the list while
      // the bell's number still counts it. Newest first, each delivery once.
      const seen = new Set();
      const rows = [...ldb.listNotificationsFor(me, limit), ...ldb.listNotificationsFor(me, limit, 'alert')]
        .filter(r => !seen.has(r.rowId) && seen.add(r.rowId))
        .sort((x, y) => (x.createdAt < y.createdAt ? 1 : x.createdAt > y.createdAt ? -1 : 0));
      const items = rows.map(r => ({
        rowId: r.rowId, id: r.id, kind: r.kind, priority: r.priority,
        title: r.title, body: r.body, actorName: r.actorName,
        createdAt: r.createdAt, seen: !!r.seenAt, count: r.count || 1,
        data: (() => { try { return JSON.parse(r.dataJson || '{}'); } catch { return {}; } })(),
      }));
      res.json({ items, ...counts(me) });
    } catch (err) { console.error('GET /api/notifications:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/notifications/:rowId/seen', async (req, res) => {
    try {
      const me = await viewer(req);
      if (!me) return res.status(401).json({ error: 'Unauthorized' });
      // Scoped to the viewer, so passing somebody else's row id does nothing.
      ldb.markNotificationSeen(req.params.rowId, me);
      res.json({ ok: true, ...counts(me) });
    } catch (err) { console.error('POST /api/notifications/:rowId/seen:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/notifications/seen-all', async (req, res) => {
    try {
      const me = await viewer(req);
      if (!me) return res.status(401).json({ error: 'Unauthorized' });
      const changed = ldb.markAllNotificationsSeen(me);
      res.json({ ok: true, changed, unread: 0, important: 0, feed: 0 });
    } catch (err) { console.error('POST /api/notifications/seen-all:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // Opening the bell reads the feed (rolls, table chat, music); alerts stay
  // unread until they are opened or "Mark all read" is pressed (v378).
  app.post('/api/notifications/seen-feed', async (req, res) => {
    try {
      const me = await viewer(req);
      if (!me) return res.status(401).json({ error: 'Unauthorized' });
      const changed = ldb.markFeedNotificationsSeen(me);
      res.json({ ok: true, changed, ...counts(me) });
    } catch (err) { console.error('POST /api/notifications/seen-feed:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/notifications', async (req, res) => {
    try {
      const me = await viewer(req);
      if (!me) return res.status(401).json({ error: 'Unauthorized' });
      // Only this viewer's copies go; the event itself survives for everyone
      // else it was addressed to.
      const removed = ldb.clearNotificationsFor(me);
      res.json({ ok: true, removed });
    } catch (err) { console.error('DELETE /api/notifications:', err); res.status(500).json({ error: 'Server error' }); }
  });
}
