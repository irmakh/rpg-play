// Written by Irmak Hakman — 2026-12-06 23:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Builds a fresh Express app wired to an in-memory SQLite database.
 * Returns { app, ldb, masterPw } — use masterPw as X-Master-Password header in tests.
 *
 * Usage:
 *   import { makeApp } from '../helpers/test-app.js';
 *   const { app, ldb, masterPw } = makeApp();
 *   const res = await request(app).get('/api/initiative');
 */
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { makeLdb } from './make-ldb.js';
import { openStoriesDb } from '../../db/storiesdb.js';

import registerInitiative  from '../../server/routes/initiative.js';
import registerTable       from '../../server/routes/table.js';
import registerCharacters  from '../../server/routes/characters.js';
import registerAuth        from '../../server/routes/auth.js';
import registerEvents      from '../../server/routes/events.js';
import registerTreasury    from '../../server/routes/treasury.js';
import registerSound       from '../../server/routes/sound.js';
import registerScenes      from '../../server/routes/scenes.js';
import registerChat        from '../../server/routes/chat.js';
import registerNotifs      from '../../server/routes/notifications.js';
import registerMonsters    from '../../server/routes/monsters.js';
import registerLoot        from '../../server/routes/loot.js';
import registerStories     from '../../server/routes/stories.js';
import makeNotify          from '../../server/notify.js';
import registerUndo        from '../../server/routes/undo.js';
import registerCombat      from '../../server/routes/combat.js';
import { createUndoRegistry } from '../../lib/undo.js';
import Database            from 'better-sqlite3';
import { createSessionStore, createSetupTickets } from '../../lib/sessions.js';
import { createCaptchaStore } from '../../lib/captcha.js';
import { createLoginGuard }   from '../../lib/login-guard.js';
import { createAuth }         from '../../lib/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

export const TEST_MASTER_PW = 'test-master-pw-123';
export const TEST_SUPER_PW  = 'test-super-admin-pw-456';
const SHOP_CONFIG_ID = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

// ── Shop/treasury helpers (mirror server.js implementations) ──────────────────
function deductCurrency(wallet, amountCp) {
  let remaining = wallet.cp + wallet.sp * 10 + wallet.ep * 50 + wallet.gp * 100 + wallet.pp * 1000 - amountCp;
  const pp = Math.floor(remaining / 1000); remaining -= pp * 1000;
  const gp = Math.floor(remaining / 100);  remaining -= gp * 100;
  const ep = Math.floor(remaining / 50);   remaining -= ep * 50;
  const sp = Math.floor(remaining / 10);   remaining -= sp * 10;
  return { pp, gp, ep, sp, cp: remaining };
}
function cpToGpString(valueCp) {
  if (valueCp === 0) return '0 gp';
  if (valueCp % 100 === 0) return `${valueCp / 100} gp`;
  return `${(valueCp / 100).toFixed(2)} gp`;
}

// ── Auth helpers (mirror server.js implementations) ───────────────────────────
function isMasterPassword(pw) {
  if (!TEST_MASTER_PW || !pw || pw.length !== TEST_MASTER_PW.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(pw), Buffer.from(TEST_MASTER_PW)); } catch { return false; }
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  try {
    const [salt, hash] = stored.split(':');
    const attempt = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(attempt), Buffer.from(hash));
  } catch { return false; }
}

// ── Media constants ───────────────────────────────────────────────────────────
const IMAGE_MIME   = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm']);
const SHARED_MEDIA_MIME = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm', 'audio/mpeg', 'audio/ogg', 'audio/wav']);
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;

async function processImageSizes(_mimeType, _buffer, folder, id) {
  return {
    original: `/uploads/${folder}/${id}.jpg`,
    thumb:    `/uploads/${folder}/${id}_thumb.jpg`,
    medium:   `/uploads/${folder}/${id}_medium.jpg`,
  };
}

// ── Minimal stub for shared_media DB (table map endpoints) ────────────────────
function makeMediaDbStub() {
  return {
    prepare: () => ({ run: () => {}, get: () => null }),
  };
}

export function makeApp({ maxStoryVideoBytes, maxSoundBytes, now } = {}) {
  const app = express();

  // Story panel media is written to disk, so each app gets its own scratch
  // folder rather than the real public/story-images.
  const storyImagesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-media-'));
  // Raw sound uploads stream to disk too; same idea, its own folder.
  const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uploads-'));
  app.use(express.json({ limit: '10mb' }));

  // Which campaign the in-flight request belongs to. Production resolves this
  // from a header, query param or cookie and stashes it in an AsyncLocalStorage
  // context; a test just names it with the same X-Campaign-Id header. Requests
  // that send no header behave like a single-campaign install.
  let activeCampaignId = '';
  app.use((req, _res, next) => {
    activeCampaignId = String(req.headers['x-campaign-id'] || '');
    next();
  });

  // One database per campaign, exactly as production keeps one SQLite file per
  // campaign (db/campaign-store.js). A shared store would have let a test pass
  // while a route leaked another campaign's rows.
  //
  // `ldb` is a proxy that resolves at property-access time, mirroring the
  // scopedProxy in lib/request-context.js: route modules destructure their
  // dependencies once at register() time, so a plain object would freeze one
  // campaign's handle into the closure forever.
  const stores = new Map();
  const ldbFor = (campaignId = '') => {
    let store = stores.get(campaignId);
    if (!store) { store = makeLdb(); stores.set(campaignId, store); }
    return store;
  };
  const ldb = new Proxy(Object.create(null), {
    get(_t, prop) {
      const target = ldbFor(activeCampaignId);
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    },
    has(_t, prop) { return prop in ldbFor(activeCampaignId); },
    ownKeys()     { return Reflect.ownKeys(ldbFor(activeCampaignId)); },
    getOwnPropertyDescriptor(_t, prop) {
      const d = Reflect.getOwnPropertyDescriptor(ldbFor(activeCampaignId), prop);
      return d ? { ...d, configurable: true } : undefined;
    },
  });

  // The stories store, one per campaign, exactly as ldb above — the real module
  // on an in-memory database rather than a stub, so the route talks to real SQL.
  const storyStores = new Map();
  const sdbFor = (campaignId = '') => {
    let store = storyStores.get(campaignId);
    if (!store) { store = openStoriesDb(':memory:'); storyStores.set(campaignId, store); }
    return store;
  };
  const sdb = new Proxy(Object.create(null), {
    get(_t, prop) {
      const target = sdbFor(activeCampaignId);
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

  const broadcasts = [];
  // Records the campaign each event was sent to, so tests can prove an event
  // never leaked into another campaign's stream, and whether it was addressed
  // to DM clients only (waiting screens gate the table channel that way).
  // opts is kept whole (v237): dmOnly / to / forOthers / alsoFor decide which
  // connections receive an event (lib/realtime-audience.js), so tests assert on it.
  const broadcast = (channel, payload, _campaignId, opts) =>
    { broadcasts.push({ channel, payload, campaignId: activeCampaignId, dmOnly: !!(opts && opts.dmOnly), opts: opts || {} }); };
  // Records every deleteUploadFile() call so image-cleanup can be asserted.
  const deletedFiles = [];

  // Login plumbing — the real modules, on an in-memory registry database.
  const sessions     = createSessionStore(new Database(':memory:'));
  const setupTickets = createSetupTickets();
  const captcha      = createCaptchaStore({ issueMaxPerIp: 100000 });
  const loginGuard   = createLoginGuard();
  const auditEvents  = [];
  const audit = { record: (e) => { auditEvents.push(e); }, list: () => auditEvents.slice().reverse() };
  const auth = createAuth({
    sessions,
    campaignIdFromReq: () => activeCampaignId,
    getCharacter: (id) => ldb.getCharacter(id),
  });

  // Route suites authenticate with plain test passwords, which exercises the
  // ROUTE logic without logging in first. A real session token is accepted as
  // well, exactly as production accepts it, so login suites can use the token
  // they get back. (Production accepts ONLY tokens — lib/auth.js.)
  function masterAuth(req) {
    const pw = req.headers['x-master-password'];
    return pw === TEST_MASTER_PW || auth.masterAuth(req);
  }

  // Anyone logged into the campaign. Same plain-password shortcut as masterAuth
  // above, so route suites can exercise a session-gated route without logging
  // in; a real token works too.
  function sessionAuth(req) {
    const m = req.headers['x-master-password'];
    if (m === TEST_MASTER_PW || m === TEST_SUPER_PW) return true;
    const c = req.headers['x-character-password'];
    if (c && ldb.listCharacters().some(ch => ch.passwordHash && verifyPassword(c, ch.passwordHash))) return true;
    return auth.sessionAuth(req);
  }

  async function charAuth(charId, req) {
    const char = ldb.getCharacter(charId);
    if (!char) return 404;
    if (char.passwordHash) {
      const pw = req.headers['x-character-password'];
      if (pw && (verifyPassword(pw, char.passwordHash) || isMasterPassword(pw))) return 200;
      return auth.charAuth(charId, req);
    }
    return 200;
  }

  // Mirrors the Set in server.js that gates the static map URL.
  const parkedCampaigns = new Set();

  const mediaDbStub = makeMediaDbStub();
  const _mediaGetStub = { get: () => null };
  const _mapUpsertStub = { run: () => {} };
  // Every shared-media row a route writes, so image uploads can be asserted.
  const sharedMedia = [];

  const ctx = {
    ldb,
    sdb,
    genId: () => crypto.randomUUID(),
    masterAuth,
    sessionAuth,
    charAuth,
    getCharacter: (id) => ldb.getCharacter(id),
    // The async names production uses; the sync mirrors above do the work.
    hashPasswordAsync: async (pw) => hashPassword(pw),
    verifyPasswordAsync: async (pw, stored) => verifyPassword(pw, stored),
    checkDmPassword: async (pw) => isMasterPassword(pw) || pw === TEST_SUPER_PW,
    isSuperAdminPassword: (pw) => pw === TEST_SUPER_PW,
    superAdminEnabled: true,
    auth, sessions, setupTickets, captcha, loginGuard, audit,
    TRUST_PROXY: false,
    IMAGE_MIME,
    ALLOWED_MIME,
    SHARED_MEDIA_MIME,
    MAX_MEDIA_BYTES,
    processImageSizes,
    saveUploadFile: () => '/uploads/test/stub.jpg',
    uploadTarget: (subdir, id, mimeType) => {
      const filename = id + '.' + (mimeType === 'audio/mpeg' ? 'mp3' : 'bin');
      fs.mkdirSync(path.join(uploadsDir, subdir), { recursive: true });
      return { abs: path.join(uploadsDir, subdir, filename), url: '/uploads/' + subdir + '/' + filename };
    },
    MAX_SOUND_BYTES: maxSoundBytes,
    deleteUploadFile: (url) => { deletedFiles.push(url); },
    // Shop/treasury helpers
    getShopConfig: async () => {
      const cfg = ldb.getShopConfig();
      return { isOpen: !!cfg.isOpen, activeTag: cfg.activeTag || '', activeTags: cfg.activeTags || [] };
    },
    deductCurrency,
    cpToGpString,
    SHOP_CONFIG_ID,
    mediaDb: mediaDbStub,
    _mediaGet: _mediaGetStub,
    _mapUpsert: _mapUpsertStub,
    insertSharedMedia: (id, mimeType, data) => { sharedMedia.push({ id, mimeType, data: String(data) }); },
    broadcast,
    crypto,
    path,
    fs,
    __dirname: path.resolve(__dirname, '../..'),
    STORY_IMAGES_DIR: storyImagesDir,
    MAX_STORY_VIDEO_BYTES: maxStoryVideoBytes,
    readUploadAsBase64: () => null,
    extToMime: (p) => (String(p).endsWith('.png') ? 'image/png' : 'image/jpeg'),
    currentCampaignId: () => activeCampaignId,
    parkedCampaigns,
  };

  // notify() needs the finished ctx, and is attached before any route module —
  // exactly as in server.js.
  ctx.notify = makeNotify(ctx);
  // `now` lets a test move the undo clock past the window.
  ctx.undo = createUndoRegistry(now ? { now } : {});

  registerInitiative(app, ctx);
  registerTable(app, ctx);
  registerCombat(app, ctx);
  registerCharacters(app, ctx);
  registerAuth(app, ctx);
  registerEvents(app, ctx);
  registerTreasury(app, ctx);
  registerSound(app, ctx);
  registerScenes(app, ctx);
  registerChat(app, ctx);
  registerNotifs(app, ctx);
  registerMonsters(app, ctx);
  registerLoot(app, ctx);
  registerStories(app, ctx);
  registerUndo(app, ctx);

  return {
    app, ldb, ldbFor, masterPw: TEST_MASTER_PW, hashPassword, broadcasts, deletedFiles, parkedCampaigns, undo: ctx.undo,
    sessions, setupTickets, captcha, loginGuard, auditEvents, sharedMedia, storyImagesDir, uploadsDir, ctx,
  };
}
