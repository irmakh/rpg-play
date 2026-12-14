// Written by Irmak Hakman — 2026-12-14 11:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The chat media cap (db/mediadb.js), against a real media.db. Map pictures
 * share the table with chat media; the cap used to count and remove them too,
 * so chat uploads took the pictures off prepared maps. Uploads go through the
 * real chat route.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { openMediaDb, SHARED_MEDIA_MAX } from '../../db/mediadb.js';
import registerChat from '../../server/routes/chat.js';

let dir, mdb, app;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rpg-mediadb-'));
  mdb = openMediaDb(path.join(dir, 'media.db'));
  app = express();
  app.use(express.json());
  registerChat(app, {
    ldb: { addChatEntry() {}, appendChatLog() {}, listChatLog: () => [], exportChatLog: () => [] },
    genId: () => crypto.randomUUID(),
    masterAuth: () => true, sessionAuth: () => true, auth: {},
    IMAGE_MIME: new Set(['image/png']), SHARED_MEDIA_MIME: new Set(['image/png']), MAX_MEDIA_BYTES: 1e6,
    processImageSizes: async (mime, buf, sub, id) => ({ original: `/uploads/${sub}/${id}.png`, thumb: '', medium: '' }),
    saveUploadFile: () => '',
    insertSharedMedia: mdb.insertSharedMedia, _mediaGet: mdb.mediaGet,
    broadcast: () => {},
  });
});

afterEach(() => { mdb.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const count = (where) => mdb.db.prepare(`SELECT COUNT(*) c FROM shared_media WHERE ${where}`).get().c;

describe('chat media cap', () => {
  it('keeps prepared map and table map pictures through more than 50 chat uploads', async () => {
    // The maps are the oldest rows, as they were when their pictures vanished.
    mdb.mapUpsert.run('prep-map-old', 'image/png', Buffer.from('FILE:/uploads/maps/prep-map-old.png'), 1);
    mdb.mapUpsert.run('table-map', 'image/png', Buffer.from('FILE:/uploads/maps/table-map.png'), 2);

    for (let i = 0; i < SHARED_MEDIA_MAX + 10; i++) {
      const res = await request(app).post('/api/chat/media')
        .send({ dataUrl: 'data:image/png;base64,AAAA', originalName: `p${i}.png` });
      expect(res.status).toBe(200);
    }

    expect(mdb.mediaGet.get('prep-map-old').data.toString()).toBe('FILE:/uploads/maps/prep-map-old.png');
    expect(mdb.mediaGet.get('table-map')).toBeTruthy();
    expect(count("id NOT LIKE 'prep-map-%' AND id <> 'table-map'")).toBe(SHARED_MEDIA_MAX);
  });

  it('does not let many maps use up the room for chat media', () => {
    for (let i = 0; i < SHARED_MEDIA_MAX + 5; i++) mdb.mapUpsert.run(`prep-map-${i}`, 'image/png', Buffer.from('x'), i);
    mdb.insertSharedMedia('chat-1', 'image/png', Buffer.from('a'));
    mdb.insertSharedMedia('chat-2', 'image/png', Buffer.from('b'));
    expect(mdb.mediaGet.get('chat-1')).toBeTruthy();
    expect(count("id LIKE 'prep-map-%'")).toBe(SHARED_MEDIA_MAX + 5);
  });

  it('removes the oldest chat media past the cap', () => {
    const old = mdb.db.prepare('INSERT INTO shared_media (id, mime_type, data, created_at) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < SHARED_MEDIA_MAX; i++) old.run(`chat-${i}`, 'image/png', Buffer.from('x'), i);
    mdb.insertSharedMedia('chat-new', 'image/png', Buffer.from('n'));
    expect(mdb.mediaGet.get('chat-0')).toBeUndefined();
    expect(mdb.mediaGet.get('chat-1')).toBeTruthy();
    expect(mdb.mediaGet.get('chat-new')).toBeTruthy();
  });
});
