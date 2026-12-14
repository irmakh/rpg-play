// Written by Irmak Hakman — 2026-12-14 11:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Per-campaign shared-media store (chat images, the table map blob).
 *
 * Lifted out of server.js, where it was a single module-level media.db. Each
 * campaign now gets its own file, so one campaign's table map and chat images
 * are never reachable from another.
 *
 * SHARED_MEDIA_MAX caps CHAT media only. The table map ('table-map') and the
 * prepared maps' pictures ('prep-map-<id>') live in the same table but are not
 * counted and never removed by the cap: they used to be, so every chat upload
 * past the limit took the oldest row, which was usually a map's picture.
 *
 * db/campaign-store.js caches one instance per campaign id.
 */
import Database from 'better-sqlite3';

export const SHARED_MEDIA_MAX = 50;

// The rows that are chat media: everything that is not a map's picture.
const IS_CHAT_MEDIA = "id <> 'table-map' AND id NOT LIKE 'prep-map-%'";

export function openMediaDb(dbFile) {
  const db = new Database(dbFile);
  db.pragma('journal_mode = DELETE');
  db.exec(`
    CREATE TABLE IF NOT EXISTS shared_media (
      id        TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      data      BLOB NOT NULL,
      created_at INTEGER NOT NULL
    )
  `);
  try { db.exec(`ALTER TABLE shared_media ADD COLUMN thumb_data  TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE shared_media ADD COLUMN medium_data TEXT DEFAULT ''`); } catch {}

  const mediaInsert = db.prepare('INSERT INTO shared_media (id, mime_type, data, created_at) VALUES (?, ?, ?, ?)');
  const mediaUpsert = db.prepare('INSERT OR REPLACE INTO shared_media (id, mime_type, data, created_at) VALUES (?, ?, ?, ?)');
  const mediaGet    = db.prepare('SELECT mime_type, data, created_at FROM shared_media WHERE id = ?');
  const mediaCount  = db.prepare(`SELECT COUNT(*) as c FROM shared_media WHERE ${IS_CHAT_MEDIA}`);
  const mediaOldest = db.prepare(`DELETE FROM shared_media WHERE id = (SELECT id FROM shared_media WHERE ${IS_CHAT_MEDIA} ORDER BY created_at ASC LIMIT 1)`);

  function insertSharedMedia(id, mimeType, buf) {
    mediaInsert.run(id, mimeType, buf, Date.now());
    if (mediaCount.get().c > SHARED_MEDIA_MAX) mediaOldest.run();
  }

  return {
    _db: db, _file: dbFile,
    close() { try { db.close(); } catch {} },
    db,                      // routes prepare ad-hoc statements against this
    insertSharedMedia,
    mediaGet,
    mapUpsert: mediaUpsert,  // the table map is upserted under a fixed id
  };
}
