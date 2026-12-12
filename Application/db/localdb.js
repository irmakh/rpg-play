// Written by Irmak Hakman — 2026-12-12 18:00
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * LocalDB adapter — SQLite-backed alternative to InstantDB.
 * All functions mirror the shape expected by server.js route handlers.
 * better-sqlite3 is synchronous; functions are marked async for API compatibility.
 */
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import { normKey } from '../lib/feature-match.js';
import { undoubleMonsterName } from '../lib/monster-name-node.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

/**
 * Per-campaign SQLite store.
 *
 * This file used to open one localdb.db at module load. Under multi-tenancy
 * every campaign gets its own file, so the whole DB-bound API moved inside
 * openCampaignDb(dbFile) — the function bodies are unchanged, they just close
 * over a per-campaign `db` instead of a module-level one.
 *
 * Two campaigns therefore never share a connection, a prepared statement or a
 * transaction: cross-campaign reads are impossible by construction rather than
 * by remembering a WHERE clause.
 *
 * db/campaign-store.js caches one instance per campaign id; nothing else should
 * call openCampaignDb directly.
 */

// Singleton IDs (match server.js constants)
const SHOP_CONFIG_ID  = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
const INIT_STATE_ID   = 'c8a04a12-4372-4c78-9abc-def012345601';
const TABLE_STATE_ID  = 'c8a04a12-4372-4c78-9abc-def012345601';
const EVENTS_ID       = 'events-global';
const CAL_STATE_ID    = 'calendar-global';

// ── Legacy → treasury converters ──────────────────────────────────────────────
// Shared by the one-time boot migration and by backup restore, so an old
// loot/shop backup file lands in exactly the same shape as a migrated row.
const TREASURY_BLANK = {
  itemType: 'other', armorType: 'light', acBase: 10, valueCp: 0, quantity: 1,
  acBonus: 0, initBonus: 0, speedBonus: 0, spellAtkBonus: 0, spellDcBonus: 0,
  requiresAttunement: 0, weaponAtk: '', weaponDmg: '', weaponPropertiesJson: '[]',
  imageUrl: '', imageThumb: '', imageMedium: '',
};
export function lootRowToTreasury(r) {
  return {
    ...TREASURY_BLANK,
    name: r.name || '', tag: r.tag || '',
    mode: r.visible ? 'loot' : 'hidden',
    description: r.description || '', descVisible: !!r.descVisible,
    createdAt: r.createdAt || new Date().toISOString(),
  };
}
export function shopRowToTreasury(r) {
  return {
    name: r.name || '', tag: r.tag || '', mode: 'shop',
    // Shop notes were always player-visible, so they migrate as a visible description.
    description: r.notes || '', descVisible: true,
    itemType: r.itemType || 'wondrous', armorType: r.armorType || 'light', acBase: r.acBase ?? 10,
    valueCp: r.valueCp ?? 0, quantity: r.quantity ?? 1,
    acBonus: r.acBonus ?? 0, initBonus: r.initBonus ?? 0, speedBonus: r.speedBonus ?? 0,
    spellAtkBonus: r.spellAtkBonus ?? 0, spellDcBonus: r.spellDcBonus ?? 0,
    requiresAttunement: !!r.requiresAttunement,
    weaponAtk: r.weaponAtk || '', weaponDmg: r.weaponDmg || '',
    weaponPropertiesJson: r.weaponPropertiesJson || '[]',
    imageUrl: '', imageThumb: '', imageMedium: '',
    createdAt: r.createdAt || new Date().toISOString(),
  };
}

// ── Shop Config ───────────────────────────────────────────────────────────────
export const SHOP_MAX_ACTIVE_TAGS = 50;
// Accepts an array, a single string, or nothing; returns a clean, deduped list.
export function normalizeShopTags(tags) {
  const list = Array.isArray(tags) ? tags : (tags ? [tags] : []);
  return [...new Set(list.map(t => String(t).trim().slice(0, 40)).filter(Boolean))]
    .slice(0, SHOP_MAX_ACTIVE_TAGS);
}

export function openCampaignDb(dbFile) {
  const db = new Database(dbFile);
  db.pragma('journal_mode = DELETE'); // Docker-compatible
  db.pragma('foreign_keys = ON');

// ── Schema ────────────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', dataJson TEXT DEFAULT '{}',
    charType TEXT DEFAULT 'pc', passwordHash TEXT DEFAULT '',
    createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS char_media (
    id TEXT PRIMARY KEY, charId TEXT NOT NULL, originalName TEXT DEFAULT '',
    mimeType TEXT DEFAULT '', dataUrl TEXT DEFAULT '', isPortrait INTEGER DEFAULT 0,
    createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS shop_config (id TEXT PRIMARY KEY, isOpen INTEGER DEFAULT 1, activeTag TEXT DEFAULT '');
  CREATE TABLE IF NOT EXISTS shop_items (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', itemType TEXT DEFAULT 'wondrous',
    armorType TEXT DEFAULT 'light', acBase INTEGER DEFAULT 10, valueCp INTEGER DEFAULT 0,
    quantity INTEGER DEFAULT 1, acBonus INTEGER DEFAULT 0, initBonus INTEGER DEFAULT 0,
    speedBonus INTEGER DEFAULT 0, spellAtkBonus INTEGER DEFAULT 0, spellDcBonus INTEGER DEFAULT 0,
    requiresAttunement INTEGER DEFAULT 0, notes TEXT DEFAULT '',
    weaponAtk TEXT DEFAULT '', weaponDmg TEXT DEFAULT '', weaponPropertiesJson TEXT DEFAULT '[]',
    tag TEXT DEFAULT '', createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS purchase_logs (
    id TEXT PRIMARY KEY, charId TEXT NOT NULL DEFAULT '', charName TEXT DEFAULT '',
    itemName TEXT DEFAULT '', qty INTEGER DEFAULT 1, totalCp INTEGER DEFAULT 0,
    purchasedAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS loot_items (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', description TEXT DEFAULT '',
    visible INTEGER DEFAULT 0, descVisible INTEGER DEFAULT 0, tag TEXT DEFAULT '',
    createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS loot_logs (
    id TEXT PRIMARY KEY, charId TEXT NOT NULL DEFAULT '', charName TEXT DEFAULT '',
    itemName TEXT DEFAULT '', claimedAt TEXT DEFAULT (datetime('now'))
  );
  -- Notifications. One row per event, plus one recipient row per person it was
  -- addressed to — the same fan-out handouts uses, which is what makes "have I
  -- seen this?" a server-side fact that follows a player between devices
  -- instead of something a browser can forget.
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY, kind TEXT DEFAULT '',
    priority TEXT DEFAULT 'feed',          -- 'alert' pops and chimes, 'feed' is silent
    title TEXT DEFAULT '', body TEXT DEFAULT '',
    dataJson TEXT DEFAULT '{}',            -- where clicking it should go
    actorName TEXT DEFAULT '',             -- who caused it
    createdAt TEXT DEFAULT (datetime('now'))
  );
  -- recipient is a character id, or the reserved 'dm'.
  CREATE TABLE IF NOT EXISTS notification_recipients (
    id TEXT PRIMARY KEY, notificationId TEXT NOT NULL DEFAULT '',
    recipient TEXT NOT NULL DEFAULT '', seenAt TEXT DEFAULT ''
  );

  -- A player putting their name on a piece of free loot. The DM decides who
  -- actually gets it; loot_logs still records what was handed over, so
  -- claim-once and the ledger are unaffected by anything in here.
  CREATE TABLE IF NOT EXISTS treasury_requests (
    id TEXT PRIMARY KEY, itemId TEXT NOT NULL DEFAULT '',
    charId TEXT NOT NULL DEFAULT '', charName TEXT DEFAULT '',
    status TEXT DEFAULT 'pending',            -- pending | approved | declined
    requestedAt TEXT DEFAULT (datetime('now')), decidedAt TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS treasury_items (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', tag TEXT DEFAULT '',
    mode TEXT DEFAULT 'hidden', description TEXT DEFAULT '', descVisible INTEGER DEFAULT 0,
    itemType TEXT DEFAULT 'other', armorType TEXT DEFAULT 'light', acBase INTEGER DEFAULT 10,
    valueCp INTEGER DEFAULT 0, quantity INTEGER DEFAULT 1,
    acBonus INTEGER DEFAULT 0, initBonus INTEGER DEFAULT 0, speedBonus INTEGER DEFAULT 0,
    spellAtkBonus INTEGER DEFAULT 0, spellDcBonus INTEGER DEFAULT 0,
    requiresAttunement INTEGER DEFAULT 0,
    weaponAtk TEXT DEFAULT '', weaponDmg TEXT DEFAULT '', weaponPropertiesJson TEXT DEFAULT '[]',
    imageUrl TEXT DEFAULT '', imageThumb TEXT DEFAULT '', imageMedium TEXT DEFAULT '',
    createdAt TEXT DEFAULT (datetime('now'))
  );
  -- A pile is a tag on the treasury screen: a chest, a hoard, a merchant's
  -- stock. Its items carry the tag; this row holds what belongs to the pile
  -- itself (the DM's private note) and lets an empty pile exist.
  CREATE TABLE IF NOT EXISTS treasury_piles (
    tag TEXT PRIMARY KEY, note TEXT DEFAULT '', createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS monsters (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', cr TEXT DEFAULT '?',
    dataJson TEXT DEFAULT '{}', createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS initiative_entries (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', roll INTEGER DEFAULT 0,
    charId TEXT DEFAULT '', monsterId TEXT DEFAULT '',
    createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS initiative_state (
    id TEXT PRIMARY KEY, currentId TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS table_tokens (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', type TEXT DEFAULT 'custom',
    linkedId TEXT DEFAULT '', x INTEGER DEFAULT 0, y INTEGER DEFAULT 0,
    color TEXT DEFAULT '#888888', hpCurrent INTEGER DEFAULT 0, hpMax INTEGER DEFAULT 0,
    hpTemp INTEGER DEFAULT 0, speed INTEGER DEFAULT 30, movedFt INTEGER DEFAULT 0,
    initiativeId TEXT DEFAULT '', visible INTEGER DEFAULT 1,
    createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS table_state (
    id TEXT PRIMARY KEY, cellSize INTEGER DEFAULT 50, offsetX INTEGER DEFAULT 0,
    offsetY INTEGER DEFAULT 0, mapWidth INTEGER DEFAULT 0, mapHeight INTEGER DEFAULT 0,
    hasMap INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS chat_log (
    id TEXT PRIMARY KEY, entryJson TEXT NOT NULL,
    timestamp TEXT DEFAULT (datetime('now'))
  );
  -- Waiting screens: a full-bleed image the DM parks the table on between
  -- scenes. While one is showing, players get the image instead of the map and
  -- the map is withheld server-side (see GET /api/table in
  -- server/routes/table.js) so the DM can keep arranging tokens unseen.
  CREATE TABLE IF NOT EXISTS scenes (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', sortOrder INTEGER DEFAULT 0,
    preparedMapId TEXT DEFAULT '',
    musicMode TEXT DEFAULT 'leave', playlistId TEXT DEFAULT '', trackIndex INTEGER DEFAULT 0,
    waitingMode TEXT DEFAULT 'leave', waitingScreenId TEXT DEFAULT '', waitingThen TEXT DEFAULT 'keep',
    activatedAt TEXT DEFAULT '', createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS waiting_screens (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', caption TEXT DEFAULT '',
    imageUrl TEXT DEFAULT '', imageThumb TEXT DEFAULT '', imageMedium TEXT DEFAULT '',
    createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS prepared_maps (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '',
    cellSize INTEGER DEFAULT 50, offsetX INTEGER DEFAULT 0,
    offsetY INTEGER DEFAULT 0, mapWidth INTEGER DEFAULT 0,
    mapHeight INTEGER DEFAULT 0, fogRegions TEXT DEFAULT '[]',
    createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS events_state (
    id TEXT PRIMARY KEY, dataJson TEXT DEFAULT '{}'
  );
  CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    description TEXT DEFAULT '',
    fr_year INTEGER NOT NULL DEFAULT 1492,
    fr_month INTEGER,
    fr_day INTEGER,
    fr_festival TEXT DEFAULT '',
    is_public INTEGER NOT NULL DEFAULT 0,
    event_type TEXT DEFAULT 'event',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS calendar_state (
    id TEXT PRIMARY KEY,
    fr_year INTEGER NOT NULL DEFAULT 1492,
    fr_month INTEGER NOT NULL DEFAULT 1,
    fr_day INTEGER NOT NULL DEFAULT 1,
    fr_festival TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS map_drawings (
    id TEXT PRIMARY KEY, type TEXT NOT NULL DEFAULT 'line',
    x1 REAL DEFAULT 0, y1 REAL DEFAULT 0, x2 REAL DEFAULT 0, y2 REAL DEFAULT 0,
    color TEXT DEFAULT '#ff4444', thickness INTEGER DEFAULT 2,
    createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sound_files (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', url TEXT DEFAULT '',
    mime_type TEXT DEFAULT '', tags TEXT DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS playlists (
    id TEXT PRIMARY KEY, name TEXT DEFAULT '', type TEXT DEFAULT 'generic',
    tags TEXT DEFAULT '[]', map_name TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS weather_config (
    id TEXT PRIMARY KEY, session_normal INTEGER DEFAULT 60,
    level1_min INTEGER DEFAULT 15, level2_min INTEGER DEFAULT 18
  );
  CREATE TABLE IF NOT EXISTS weather_log (
    id TEXT PRIMARY KEY,
    fr_year INTEGER, fr_month INTEGER, fr_day INTEGER, fr_festival TEXT DEFAULT '',
    date_label TEXT DEFAULT '',
    session_normal INTEGER DEFAULT 60,
    temp_roll INTEGER, temp_level TEXT, temp_dice TEXT DEFAULT '[]', temperature INTEGER,
    wind_roll INTEGER, wind_level TEXT, wind TEXT,
    precip_roll INTEGER, precip_level TEXT, precipitation TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );
  -- DM handouts. A handout carries TWO bodies: the one a player sees when their
  -- skill check succeeds and the one they see when it fails. Neither ever
  -- reaches a player until the DM confirms their outcome — see playerObj() in
  -- server/routes/handouts.js, which does the redaction server-side.
  CREATE TABLE IF NOT EXISTS handouts (
    id TEXT PRIMARY KEY, title TEXT DEFAULT '', tag TEXT DEFAULT '',
    promptText TEXT DEFAULT '',
    successText TEXT DEFAULT '',
    successImageUrl TEXT DEFAULT '', successImageThumb TEXT DEFAULT '', successImageMedium TEXT DEFAULT '',
    failText TEXT DEFAULT '',
    failImageUrl TEXT DEFAULT '', failImageThumb TEXT DEFAULT '', failImageMedium TEXT DEFAULT '',
    checkSkill INTEGER DEFAULT -1,   -- -1 = no check, else index into SKILL_NAMES
    checkDc INTEGER DEFAULT 0,       -- guidance only; the DM still confirms
    createdAt TEXT DEFAULT (datetime('now'))
  );
  -- One row per (handout, character). outcome walks
  -- pending -> rolled -> success|fail; a handout with no check is created
  -- straight at 'success'.
  CREATE TABLE IF NOT EXISTS handout_recipients (
    id TEXT PRIMARY KEY, handoutId TEXT NOT NULL, charId TEXT NOT NULL,
    rollTotal INTEGER, rollDetail TEXT DEFAULT '', rolledAt TEXT DEFAULT '',
    outcome TEXT DEFAULT 'pending', seenAt TEXT DEFAULT '',
    createdAt TEXT DEFAULT (datetime('now')),
    UNIQUE(handoutId, charId)
  );
  -- The campaign's spell library, imported from 5etools JSON (server/routes/
  -- spells.js). dataJson is the original spell object, kept whole; the columns
  -- beside it are what the list, search and duplicate check need. nameKey is
  -- the lower-cased name: "Magic Missile" from two books are two rows, the same
  -- spell imported twice is one.
  CREATE TABLE IF NOT EXISTS spells (
    id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', nameKey TEXT NOT NULL DEFAULT '',
    source TEXT DEFAULT '', level INTEGER DEFAULT 0, school TEXT DEFAULT '',
    dataJson TEXT DEFAULT '{}', addedBy TEXT DEFAULT '',
    createdAt TEXT DEFAULT (datetime('now')), updatedAt TEXT DEFAULT '',
    UNIQUE(nameKey, source)
  );
  -- Official monsters: whole 5etools bestiary books the DM imported into THIS
  -- campaign. Read-only — tokens and initiative use them as they are; to change
  -- one, the DM copies it into the monsters table. The id is made from book and
  -- name, so importing a book again gives every monster the id its tokens hold.
  CREATE TABLE IF NOT EXISTS official_monsters (
    id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', nameKey TEXT NOT NULL DEFAULT '',
    source TEXT DEFAULT '', cr TEXT DEFAULT '?', type TEXT DEFAULT '',
    dataJson TEXT DEFAULT '{}', createdAt TEXT DEFAULT (datetime('now')),
    UNIQUE(nameKey, source)
  );
  -- 3rd Party items: magic items from 5etools books or an uploaded homebrew
  -- file, imported into THIS campaign. Read-only; the DM adds a copy to a
  -- treasury pile, and the copy is an ordinary treasury item from then on.
  -- The id is made from book and name, so importing a book again updates it.
  CREATE TABLE IF NOT EXISTS book_items (
    id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', nameKey TEXT NOT NULL DEFAULT '',
    source TEXT DEFAULT '', bookName TEXT DEFAULT '', rarity TEXT DEFAULT '', kind TEXT DEFAULT 'other',
    origin TEXT DEFAULT '5etools', dataJson TEXT DEFAULT '{}', createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_book_items_source ON book_items(source);
  -- Class features, subclass features, feats, optional features and species
  -- traits from the books, imported into THIS campaign (server/routes/
  -- class-features.js). Read-only: a character sheet's lines are matched to
  -- them by name (lib/feature-match.js) to show their text. The id is made
  -- from what names the entry, so importing a book again updates in place.
  CREATE TABLE IF NOT EXISTS class_features (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', nameKey TEXT NOT NULL DEFAULT '',
    source TEXT DEFAULT '', className TEXT DEFAULT '', classSource TEXT DEFAULT '',
    subclass TEXT DEFAULT '', subclassName TEXT DEFAULT '', subclassSource TEXT DEFAULT '',
    parent TEXT DEFAULT '', level INTEGER DEFAULT 0, modern INTEGER DEFAULT 0,
    dataJson TEXT DEFAULT '{}', createdAt TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_class_features_nameKey ON class_features(nameKey);
  CREATE INDEX IF NOT EXISTS idx_class_features_source  ON class_features(source);
`);

// Indexes (idempotent — safe on every startup)
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_char_media_charId          ON char_media(charId);
  CREATE INDEX IF NOT EXISTS idx_table_tokens_linkedId      ON table_tokens(linkedId);
  CREATE INDEX IF NOT EXISTS idx_table_tokens_initiativeId  ON table_tokens(initiativeId);
  CREATE INDEX IF NOT EXISTS idx_loot_items_visible         ON loot_items(visible);
  CREATE INDEX IF NOT EXISTS idx_treasury_items_mode        ON treasury_items(mode);
  CREATE INDEX IF NOT EXISTS idx_treasury_items_tag         ON treasury_items(tag);
  CREATE INDEX IF NOT EXISTS idx_loot_logs_charId           ON loot_logs(charId);
  CREATE INDEX IF NOT EXISTS idx_notif_recip_who            ON notification_recipients(recipient, seenAt);
  CREATE INDEX IF NOT EXISTS idx_notif_recip_notif          ON notification_recipients(notificationId);
  CREATE INDEX IF NOT EXISTS idx_notif_created              ON notifications(createdAt);
  CREATE INDEX IF NOT EXISTS idx_treasury_req_item          ON treasury_requests(itemId);
  CREATE INDEX IF NOT EXISTS idx_treasury_req_char          ON treasury_requests(charId);
  -- One live request per character per item. Partial, so the decided history
  -- can hold as many rows as it likes; this only guards the pending set, and
  -- makes a double-tap on "Select" a constraint error instead of two rows.
  CREATE UNIQUE INDEX IF NOT EXISTS idx_treasury_req_pending
    ON treasury_requests(itemId, charId) WHERE status = 'pending';
  CREATE INDEX IF NOT EXISTS idx_handout_recip_handout      ON handout_recipients(handoutId);
  CREATE INDEX IF NOT EXISTS idx_handout_recip_char         ON handout_recipients(charId);
`);

// One-time migrations
try { db.exec(`ALTER TABLE table_state ADD COLUMN fogRegions TEXT DEFAULT '[]'`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN tokenSize INTEGER DEFAULT 1`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN portrait TEXT`); } catch {}
try { db.exec(`ALTER TABLE prepared_maps ADD COLUMN hiddenItems TEXT DEFAULT '[]'`); } catch {}
try { db.exec(`ALTER TABLE table_state ADD COLUMN hiddenItems TEXT DEFAULT '[]'`); } catch {}
// DM map notes: pins only the DM sees (never sent to players), on the live map
// and on prepared maps. A JSON list of { id, x, y, title, text }.
try { db.exec(`ALTER TABLE table_state ADD COLUMN mapNotes TEXT DEFAULT '[]'`); } catch {}
try { db.exec(`ALTER TABLE prepared_maps ADD COLUMN mapNotes TEXT DEFAULT '[]'`); } catch {}
// Measured areas (draw tool → Area, js/table/table-areas.js): a drawing of type
// 'area' keeps its kind, its size in feet, its turn and an optional name.
for (const col of [`kind TEXT DEFAULT ''`, `sizeFt REAL DEFAULT 0`, `widthFt REAL DEFAULT 0`, `angle REAL DEFAULT 0`, `label TEXT DEFAULT ''`]) {
  try { db.exec(`ALTER TABLE map_drawings ADD COLUMN ${col}`); } catch {}
}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN label TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN conditions TEXT DEFAULT '[]'`); } catch {}
try { db.exec(`ALTER TABLE shop_items ADD COLUMN tag TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE char_media ADD COLUMN thumbUrl TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE char_media ADD COLUMN mediumUrl TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN portraitThumb TEXT`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN ac INTEGER`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN assignedCharId TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE playlists ADD COLUMN sounds TEXT DEFAULT '[]'`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN customPortrait INTEGER DEFAULT 0`); } catch {}
// A player's companion (familiar, summon, beast) placed from their sheet: the
// stats the token was summoned with, as JSON (see the summon route in table.js).
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN companion TEXT DEFAULT ''`); } catch {}
// A monster token's spent spell uses: JSON { use key: times used } (v329, spell-data.js monsterSpellRows).
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN spellUses TEXT DEFAULT ''`); } catch {}
// Combat bookkeeping (v360). condTimers: condition durations, JSON
// { name: { rounds, ask, atEnd } } (lib/cond-timers.js). concentration: the
// spell the token is concentrating on. concChecks: CON saves still owed after
// damage, JSON [ { dc, damage } ].
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN condTimers TEXT DEFAULT '{}'`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN concentration TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN concChecks TEXT DEFAULT '[]'`); } catch {}
// v395: action, bonus action, reaction and spell slot used this turn, JSON
// { action, bonus, reaction, slot } (public/js/lib/turn-use.js).
try { db.exec(`ALTER TABLE table_tokens ADD COLUMN turnUse TEXT DEFAULT '{}'`); } catch {}
try { db.exec(`ALTER TABLE calendar_events ADD COLUMN author_char_id TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE calendar_events ADD COLUMN author_name    TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE calendar_events ADD COLUMN media_json     TEXT DEFAULT '[]'`); } catch {}
// Treasury: logs record which catalogue item was taken, so claim-once dedupe and
// the merged ledger can resolve back to it (legacy rows keep an empty itemId).
try { db.exec(`ALTER TABLE loot_logs     ADD COLUMN itemId TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE purchase_logs ADD COLUMN itemId TEXT DEFAULT ''`); } catch {}
// How many events a notification stands for. Rolls and chat arrive in bursts,
// so they fold into one row that counts up rather than a dozen separate ones.
try { db.exec(`ALTER TABLE notifications ADD COLUMN count INTEGER DEFAULT 1`); } catch {}
// Which waiting screen the table is parked on, '' for none. It lives in
// table_state rather than in memory so a player who reloads during a break is
// still held on the screen, and a restart cannot silently expose the map.
try { db.exec(`ALTER TABLE table_state ADD COLUMN waitingScreenId TEXT DEFAULT ''`); } catch {}
// When the DM said the players would be back (v383): an ISO time, '' for no
// timer. Only shown as a countdown; nothing happens when it runs out.
try { db.exec(`ALTER TABLE table_state ADD COLUMN waitingUntil TEXT DEFAULT ''`); } catch {}
// Treasury (v263): the name players see while an item is unidentified, and
// how many charges it holds (0 = none) and whether a long rest refills them.
try { db.exec(`ALTER TABLE treasury_items ADD COLUMN unidName TEXT DEFAULT ''`); } catch {}
try { db.exec(`ALTER TABLE treasury_items ADD COLUMN charges INTEGER DEFAULT 0`); } catch {}
try { db.exec(`ALTER TABLE treasury_items ADD COLUMN chargesRecharge TEXT DEFAULT ''`); } catch {}

// Ensure singleton rows exist
db.prepare("INSERT OR IGNORE INTO shop_config (id, isOpen) VALUES (?, 1)").run(SHOP_CONFIG_ID);
try { db.prepare("ALTER TABLE shop_config ADD COLUMN activeTag TEXT DEFAULT ''").run(); } catch {}
// The shop can be opened for several tags at once; activeTags (a JSON array) is
// the source of truth and activeTag keeps the first of them for older readers.
try { db.prepare("ALTER TABLE shop_config ADD COLUMN activeTags TEXT DEFAULT '[]'").run(); } catch {}
try {
  const _sc = db.prepare('SELECT activeTag, activeTags FROM shop_config WHERE id = ?').get(SHOP_CONFIG_ID);
  if (_sc && _sc.activeTag && (!_sc.activeTags || _sc.activeTags === '[]')) {
    db.prepare('UPDATE shop_config SET activeTags = ? WHERE id = ?').run(JSON.stringify([_sc.activeTag]), SHOP_CONFIG_ID);
  }
} catch {}
try { db.prepare("ALTER TABLE shop_items ADD COLUMN spellAtkBonus INTEGER DEFAULT 0").run(); } catch {}
try { db.prepare("ALTER TABLE shop_items ADD COLUMN spellDcBonus INTEGER DEFAULT 0").run(); } catch {}
try { db.prepare("ALTER TABLE prepared_maps ADD COLUMN preparedTokens TEXT DEFAULT '[]'").run(); } catch {}
try { db.prepare("ALTER TABLE weather_config ADD COLUMN level1_min INTEGER DEFAULT 15").run(); } catch {}
try { db.prepare("ALTER TABLE weather_config ADD COLUMN level2_min INTEGER DEFAULT 18").run(); } catch {}
db.prepare("INSERT OR IGNORE INTO initiative_state (id, currentId) VALUES (?, '')").run(INIT_STATE_ID);
db.prepare("INSERT OR IGNORE INTO table_state (id) VALUES (?)").run(TABLE_STATE_ID);
db.prepare("INSERT OR IGNORE INTO events_state (id, dataJson) VALUES (?, '{}')").run(EVENTS_ID);
db.prepare("INSERT OR IGNORE INTO calendar_state (id, fr_year, fr_month, fr_day, fr_festival) VALUES (?, 1492, 1, 1, '')").run(CAL_STATE_ID);

// ── Treasury migration ────────────────────────────────────────────────────────
// loot_items + shop_items fold into the unified treasury_items catalogue. Runs
// once, while treasury_items is still empty. Ids are preserved so existing
// _loots entries and log rows still resolve. The legacy tables are deliberately
// left intact as a rollback path; they are dropped in a later release.
(function migrateTreasury() {
  if (db.prepare('SELECT COUNT(*) AS n FROM treasury_items').get().n > 0) return;
  const lootRows = db.prepare('SELECT * FROM loot_items').all();
  const shopRows = db.prepare('SELECT * FROM shop_items').all();
  if (lootRows.length === 0 && shopRows.length === 0) return;
  db.transaction(() => {
    for (const r of lootRows) createTreasuryItem(r.id, lootRowToTreasury(r));
    for (const r of shopRows) createTreasuryItem(r.id, shopRowToTreasury(r));
  })();
  console.log(`[treasury] migrated ${lootRows.length} loot + ${shopRows.length} shop items`);
})();
foldShopSaleTags();

// ── Doubled monster names (v415) ──────────────────────────────────────────────
// Before v415 a monster whose name already ended with its identifier was named
// "Captain Rhessa Vorn Vorn". Put such names right on table tokens, their
// initiative entries and the tokens placed on prepared maps. Safe to run on
// every open: a name that is right already comes back unchanged.
(function undoubleMonsterNames() {
  try {
    const toks = db.prepare("SELECT id, name, label, initiativeId FROM table_tokens WHERE type = 'monster' AND label != ''").all();
    const setTok = db.prepare('UPDATE table_tokens SET name = ? WHERE id = ?');
    const getEntry = db.prepare('SELECT name FROM initiative_entries WHERE id = ?');
    const setEntry = db.prepare('UPDATE initiative_entries SET name = ? WHERE id = ?');
    const maps = db.prepare('SELECT id, preparedTokens FROM prepared_maps').all();
    const setMap = db.prepare('UPDATE prepared_maps SET preparedTokens = ? WHERE id = ?');
    db.transaction(() => {
      for (const t of toks) {
        const fixed = undoubleMonsterName(t.name, t.label);
        if (fixed !== t.name) setTok.run(fixed, t.id);
        const e = t.initiativeId ? getEntry.get(t.initiativeId) : null;
        if (e) {
          const fe = undoubleMonsterName(e.name, t.label);
          if (fe !== e.name) setEntry.run(fe, t.initiativeId);
        }
      }
      for (const m of maps) {
        let list; try { list = JSON.parse(m.preparedTokens || '[]'); } catch { continue; }
        if (!Array.isArray(list)) continue;
        let changed = false;
        for (const t of list) {
          if (!t || t.type !== 'monster' || !t.label) continue;
          const fixed = undoubleMonsterName(t.name, t.label);
          if (fixed !== t.name) { t.name = fixed; changed = true; }
        }
        if (changed) setMap.run(JSON.stringify(list), m.id);
      }
    })();
  } catch (e) { console.warn('[monster names] clean-up skipped:', e.message); }
})();

// ── Characters ────────────────────────────────────────────────────────────────
function listCharacters() {
  return db.prepare('SELECT * FROM characters ORDER BY name').all();
}
function getCharacter(id) {
  return db.prepare('SELECT * FROM characters WHERE id = ?').get(id) || null;
}
function createCharacter(id, fields) {
  db.prepare('INSERT INTO characters (id, name, dataJson, charType, passwordHash, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.dataJson || '{}', fields.charType || 'pc', fields.passwordHash || '', fields.createdAt || new Date().toISOString());
}
function updateCharacter(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const sets = Object.keys(fields).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE characters SET ${sets} WHERE id = ?`).run(...Object.values(fields), id);
}
function deleteCharacter(id) {
  db.prepare('DELETE FROM characters WHERE id = ?').run(id);
}
function getLinkedTokens(charId) {
  return db.prepare('SELECT * FROM table_tokens WHERE linkedId = ?').all(charId)
    .map(r => ({ ...r, visible: !!r.visible }));
}

// ── Media ─────────────────────────────────────────────────────────────────────
function listMedia(charId) {
  return db.prepare('SELECT * FROM char_media WHERE charId = ? ORDER BY createdAt').all(charId)
    .map(r => ({ ...r, isPortrait: !!r.isPortrait }));
}
function getMediaById(id) {
  const r = db.prepare('SELECT * FROM char_media WHERE id = ?').get(id);
  return r ? { ...r, isPortrait: !!r.isPortrait } : null;
}
function createMedia(id, fields) {
  db.prepare('INSERT INTO char_media (id, charId, originalName, mimeType, dataUrl, thumbUrl, mediumUrl, isPortrait, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, fields.charId || '', fields.originalName || '', fields.mimeType || '', fields.dataUrl || '', fields.thumbUrl || '', fields.mediumUrl || '', fields.isPortrait ? 1 : 0, fields.createdAt || new Date().toISOString());
}
function setPortrait(charId, mediaId) {
  db.prepare('UPDATE char_media SET isPortrait = 0 WHERE charId = ?').run(charId);
  db.prepare('UPDATE char_media SET isPortrait = 1 WHERE id = ?').run(mediaId);
}
function deleteMedia(id) {
  db.prepare('DELETE FROM char_media WHERE id = ?').run(id);
}

// ── Shop Config ───────────────────────────────────────────────────────────────
function getShopConfig() {
  const r = db.prepare('SELECT * FROM shop_config WHERE id = ?').get(SHOP_CONFIG_ID)
    || { id: SHOP_CONFIG_ID, isOpen: 1, activeTag: '', activeTags: '[]' };
  let list = [];
  try { const a = JSON.parse(r.activeTags || '[]'); if (Array.isArray(a)) list = a.filter(Boolean).map(String); } catch {}
  // Fall back to the legacy single tag when the list has not been written yet.
  if (list.length === 0 && r.activeTag) list = [r.activeTag];
  return { ...r, activeTags: list, activeTag: list[0] || '' };
}
function setShopConfig(isOpen, activeTags = []) {
  const uniq = normalizeShopTags(activeTags);
  db.prepare('UPDATE shop_config SET isOpen = ?, activeTag = ?, activeTags = ? WHERE id = ?')
    .run(isOpen ? 1 : 0, uniq[0] || '', JSON.stringify(uniq), SHOP_CONFIG_ID);
}

// ── Shop Items ────────────────────────────────────────────────────────────────
function listShopItems() {
  return db.prepare('SELECT * FROM shop_items ORDER BY createdAt').all()
    .map(r => ({ ...r, requiresAttunement: !!r.requiresAttunement }));
}
function getShopItem(id) {
  const r = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(id);
  return r ? { ...r, requiresAttunement: !!r.requiresAttunement } : null;
}
function createShopItem(id, fields) {
  db.prepare('INSERT INTO shop_items (id, name, itemType, armorType, acBase, valueCp, quantity, acBonus, initBonus, speedBonus, requiresAttunement, notes, weaponAtk, weaponDmg, weaponPropertiesJson, tag, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.itemType || 'wondrous', fields.armorType || 'light', fields.acBase ?? 10, fields.valueCp ?? 0, fields.quantity ?? 1, fields.acBonus ?? 0, fields.initBonus ?? 0, fields.speedBonus ?? 0, fields.requiresAttunement ? 1 : 0, fields.notes || '', fields.weaponAtk || '', fields.weaponDmg || '', fields.weaponPropertiesJson || '[]', fields.tag || '', fields.createdAt || new Date().toISOString());
}
function bulkUpdateShopTag(ids, tag) {
  const stmt = db.prepare('UPDATE shop_items SET tag = ? WHERE id = ?');
  for (const id of ids) stmt.run(tag, id);
}
function updateShopItem(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const mapped = { ...fields };
  if ('requiresAttunement' in mapped) mapped.requiresAttunement = mapped.requiresAttunement ? 1 : 0;
  const sets = Object.keys(mapped).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE shop_items SET ${sets} WHERE id = ?`).run(...Object.values(mapped), id);
}
function deleteShopItem(id) {
  db.prepare('DELETE FROM shop_items WHERE id = ?').run(id);
}

// ── Purchase Logs ─────────────────────────────────────────────────────────────
function listPurchaseLogs() {
  return db.prepare('SELECT * FROM purchase_logs ORDER BY purchasedAt DESC LIMIT 500').all();
}
function createPurchaseLog(id, fields) {
  db.prepare('INSERT INTO purchase_logs (id, charId, charName, itemName, itemId, qty, totalCp, purchasedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, fields.charId || '', fields.charName || '', fields.itemName || '', fields.itemId || '', fields.qty || 1, fields.totalCp || 0, fields.purchasedAt || new Date().toISOString());
}

// ── Loot Items ────────────────────────────────────────────────────────────────
function listLootItems() {
  return db.prepare('SELECT * FROM loot_items ORDER BY createdAt').all()
    .map(r => ({ ...r, visible: !!r.visible, descVisible: !!r.descVisible }));
}
function getLootItem(id) {
  const r = db.prepare('SELECT * FROM loot_items WHERE id = ?').get(id);
  return r ? { ...r, visible: !!r.visible, descVisible: !!r.descVisible } : null;
}
function getLootItemsByIds(ids) {
  if (!ids || ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(', ');
  return db.prepare(`SELECT * FROM loot_items WHERE id IN (${placeholders})`).all(...ids)
    .map(r => ({ ...r, visible: !!r.visible, descVisible: !!r.descVisible }));
}
function createLootItem(id, fields) {
  db.prepare('INSERT INTO loot_items (id, name, description, visible, descVisible, tag, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.description || '', fields.visible ? 1 : 0, fields.descVisible ? 1 : 0, fields.tag || '', fields.createdAt || new Date().toISOString());
}
function updateLootItem(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const mapped = { ...fields };
  if ('visible' in mapped) mapped.visible = mapped.visible ? 1 : 0;
  if ('descVisible' in mapped) mapped.descVisible = mapped.descVisible ? 1 : 0;
  const sets = Object.keys(mapped).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE loot_items SET ${sets} WHERE id = ?`).run(...Object.values(mapped), id);
}
function bulkUpdateLootTag(ids, tag) {
  const stmt = db.prepare('UPDATE loot_items SET tag = ? WHERE id = ?');
  const txn  = db.transaction(() => { for (const id of ids) stmt.run(tag, id); });
  txn();
}
function deleteLootItem(id) {
  db.prepare('DELETE FROM loot_items WHERE id = ?').run(id);
}
function bulkDeleteLootItems(ids) {
  const stmt = db.prepare('DELETE FROM loot_items WHERE id = ?');
  const txn  = db.transaction(() => { for (const id of ids) stmt.run(id); });
  txn();
}

// ── Loot Logs ─────────────────────────────────────────────────────────────────
function listLootLogs() {
  return db.prepare('SELECT * FROM loot_logs ORDER BY claimedAt DESC LIMIT 500').all();
}
function createLootLog(id, fields) {
  db.prepare('INSERT INTO loot_logs (id, charId, charName, itemName, itemId, claimedAt) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, fields.charId || '', fields.charName || '', fields.itemName || '', fields.itemId || '', fields.claimedAt || new Date().toISOString());
}
function listClaimedItemIds(charId) {
  return db.prepare("SELECT DISTINCT itemId FROM loot_logs WHERE charId = ? AND itemId != ''").all(charId)
    .map(r => r.itemId);
}

// ── Notifications ─────────────────────────────────────────────────────────────
// Written by server/notify.js; read by the bell in js/lib/notifications.js.
function createNotification(id, fields) {
  db.prepare(`INSERT INTO notifications (id, kind, priority, title, body, dataJson, actorName, createdAt, count)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, fields.kind || '', fields.priority === 'alert' ? 'alert' : 'feed',
         fields.title || '', fields.body || '', fields.dataJson || '{}',
         fields.actorName || '', fields.createdAt || new Date().toISOString(),
         Math.max(1, parseInt(fields.count) || 1));
}
function addNotificationRecipient(id, notificationId, recipient) {
  db.prepare('INSERT INTO notification_recipients (id, notificationId, recipient, seenAt) VALUES (?, ?, ?, ?)')
    .run(id, notificationId, recipient, '');
}
/** Newest first, joined with the event itself. `rowId` addresses one delivery. */
function listNotificationsFor(recipient, limit = 50, priority = '') {
  // v378: priority 'alert' or 'feed' narrows it, so the bell can load important
  // ones that are older than the latest rolls.
  const only = priority === 'alert' || priority === 'feed' ? priority : '';
  return db.prepare(`
    SELECT r.id AS rowId, r.seenAt, n.id, n.kind, n.priority, n.title, n.body, n.dataJson, n.actorName, n.count, n.createdAt
      FROM notification_recipients r JOIN notifications n ON n.id = r.notificationId
     WHERE r.recipient = ?${only ? ' AND n.priority = ?' : ''}
     ORDER BY n.createdAt DESC, r.rowid DESC
     LIMIT ?`).all(...[recipient, ...(only ? [only] : []), Math.max(1, Math.min(200, limit))]);
}
function unreadNotificationCount(recipient) {
  return db.prepare("SELECT COUNT(*) n FROM notification_recipients WHERE recipient = ? AND seenAt = ''")
    .get(recipient).n;
}
function markNotificationSeen(rowId, recipient, seenAt) {
  return db.prepare("UPDATE notification_recipients SET seenAt = ? WHERE id = ? AND recipient = ? AND seenAt = ''")
    .run(seenAt || new Date().toISOString(), rowId, recipient).changes;
}
function markAllNotificationsSeen(recipient, seenAt) {
  return db.prepare("UPDATE notification_recipients SET seenAt = ? WHERE recipient = ? AND seenAt = ''")
    .run(seenAt || new Date().toISOString(), recipient).changes;
}
/** Unread deliveries of one priority ('alert' or 'feed') — the bell's number counts alerts only (v378). */
function unreadNotificationCountByPriority(recipient, priority) {
  return db.prepare(`SELECT COUNT(*) n FROM notification_recipients r JOIN notifications n ON n.id = r.notificationId
                      WHERE r.recipient = ? AND r.seenAt = '' AND n.priority = ?`).get(recipient, priority).n;
}
/** Marks every unread feed delivery (rolls, table chat, music) read — opening the bell does this (v378). */
function markFeedNotificationsSeen(recipient, seenAt) {
  return db.prepare(`UPDATE notification_recipients SET seenAt = ?
                      WHERE recipient = ? AND seenAt = ''
                        AND notificationId IN (SELECT id FROM notifications WHERE priority = 'feed')`)
    .run(seenAt || new Date().toISOString(), recipient).changes;
}
function clearNotificationsFor(recipient) {
  return db.prepare('DELETE FROM notification_recipients WHERE recipient = ?').run(recipient).changes;
}
/**
 * The most recent notification of this kind from this actor, if it is newer
 * than `sinceIso` — the row a burst of rolls or chat folds into.
 */
function findRecentNotification(kind, actorName, sinceIso) {
  return db.prepare(`SELECT * FROM notifications
                      WHERE kind = ? AND actorName = ? AND createdAt >= ?
                      ORDER BY createdAt DESC LIMIT 1`).get(kind, actorName || '', sinceIso) || null;
}
/** Folds another event into an existing row: new wording, new time, count + 1. */
function bumpNotification(id, fields) {
  db.prepare(`UPDATE notifications
                 SET title = ?, body = ?, createdAt = ?,
                     count = COALESCE(?, COALESCE(count, 1) + 1)
               WHERE id = ?`)
    .run(fields.title || '', fields.body || '', fields.createdAt || new Date().toISOString(),
         fields.count != null ? parseInt(fields.count) || null : null, id);
  // Only when given: a fold that keeps its event lines carries them in data.
  if (fields.dataJson !== undefined)
    db.prepare('UPDATE notifications SET dataJson = ? WHERE id = ?').run(fields.dataJson, id);
}
/** Who a notification was delivered to (recipient keys: charIds and 'dm'). */
function listNotificationRecipients(notificationId) {
  return db.prepare('SELECT recipient FROM notification_recipients WHERE notificationId = ?')
    .all(notificationId).map(r => r.recipient);
}
/** A folded-in event makes the row new again, so it comes back as unread. */
function resetNotificationSeen(notificationId) {
  return db.prepare("UPDATE notification_recipients SET seenAt = '' WHERE notificationId = ?")
    .run(notificationId).changes;
}

/**
 * Keeps the table from growing without bound. Drops the oldest events beyond
 * `keep`, and the deliveries that pointed at them. Cheap enough to run on write.
 */
function pruneNotifications(keep = 300) {
  const info = db.prepare(`DELETE FROM notifications WHERE id NOT IN
    (SELECT id FROM notifications ORDER BY createdAt DESC LIMIT ?)`).run(Math.max(1, keep));
  if (info.changes) {
    db.prepare('DELETE FROM notification_recipients WHERE notificationId NOT IN (SELECT id FROM notifications)').run();
  }
  return info.changes;
}

// ── Treasury Requests ─────────────────────────────────────────────────────────
// Free loot is chosen by the DM, not taken: a player registers interest here and
// the item only moves when the DM approves that row.
function listTreasuryRequests(status) {
  return status
    ? db.prepare('SELECT * FROM treasury_requests WHERE status = ? ORDER BY requestedAt').all(status)
    : db.prepare('SELECT * FROM treasury_requests ORDER BY requestedAt').all();
}
function listTreasuryRequestsForItem(itemId, status) {
  return status
    ? db.prepare('SELECT * FROM treasury_requests WHERE itemId = ? AND status = ? ORDER BY requestedAt').all(itemId, status)
    : db.prepare('SELECT * FROM treasury_requests WHERE itemId = ? ORDER BY requestedAt').all(itemId);
}
function listTreasuryRequestsForChar(charId, status) {
  return status
    ? db.prepare('SELECT * FROM treasury_requests WHERE charId = ? AND status = ? ORDER BY requestedAt').all(charId, status)
    : db.prepare('SELECT * FROM treasury_requests WHERE charId = ? ORDER BY requestedAt').all(charId);
}
function getTreasuryRequest(id) {
  return db.prepare('SELECT * FROM treasury_requests WHERE id = ?').get(id) || null;
}
function getPendingTreasuryRequest(itemId, charId) {
  return db.prepare("SELECT * FROM treasury_requests WHERE itemId = ? AND charId = ? AND status = 'pending'")
    .get(itemId, charId) || null;
}
function createTreasuryRequest(id, fields) {
  db.prepare(`INSERT INTO treasury_requests (id, itemId, charId, charName, status, requestedAt, decidedAt)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(id, fields.itemId || '', fields.charId || '', fields.charName || '',
         fields.status || 'pending', fields.requestedAt || new Date().toISOString(), fields.decidedAt || '');
}
function updateTreasuryRequest(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const sets = Object.keys(fields).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE treasury_requests SET ${sets} WHERE id = ?`).run(...Object.values(fields), id);
}
function deleteTreasuryRequest(id) {
  db.prepare('DELETE FROM treasury_requests WHERE id = ?').run(id);
}
/** Closes every still-open request for an item. Returns how many were closed. */
function declinePendingTreasuryRequests(itemId, decidedAt) {
  const info = db.prepare("UPDATE treasury_requests SET status = 'declined', decidedAt = ? WHERE itemId = ? AND status = 'pending'")
    .run(decidedAt || new Date().toISOString(), itemId);
  return info.changes;
}

// ── Treasury Items ────────────────────────────────────────────────────────────
// Unified catalogue replacing loot_items + shop_items. `mode` is one of
// 'hidden' (DM only), 'loot' (free claim) or 'shop' (for sale).
const TREASURY_BOOLS = ['descVisible', 'requiresAttunement'];
function treasuryRow(r) {
  if (!r) return null;
  return { ...r, descVisible: !!r.descVisible, requiresAttunement: !!r.requiresAttunement };
}
function listTreasuryItems() {
  return db.prepare('SELECT * FROM treasury_items ORDER BY createdAt').all().map(treasuryRow);
}
function listTreasuryItemsByMode(mode) {
  return db.prepare('SELECT * FROM treasury_items WHERE mode = ? ORDER BY createdAt').all(mode).map(treasuryRow);
}
function getTreasuryItem(id) {
  return treasuryRow(db.prepare('SELECT * FROM treasury_items WHERE id = ?').get(id));
}
function getTreasuryItemsByIds(ids) {
  if (!ids || ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(', ');
  return db.prepare(`SELECT * FROM treasury_items WHERE id IN (${placeholders})`).all(...ids).map(treasuryRow);
}
function createTreasuryItem(id, fields) {
  db.prepare(`INSERT INTO treasury_items
    (id, name, tag, mode, description, descVisible, itemType, armorType, acBase, valueCp, quantity,
     acBonus, initBonus, speedBonus, spellAtkBonus, spellDcBonus, requiresAttunement,
     weaponAtk, weaponDmg, weaponPropertiesJson, imageUrl, imageThumb, imageMedium, createdAt,
     unidName, charges, chargesRecharge)
    VALUES (@id, @name, @tag, @mode, @description, @descVisible, @itemType, @armorType, @acBase, @valueCp, @quantity,
     @acBonus, @initBonus, @speedBonus, @spellAtkBonus, @spellDcBonus, @requiresAttunement,
     @weaponAtk, @weaponDmg, @weaponPropertiesJson, @imageUrl, @imageThumb, @imageMedium, @createdAt,
     @unidName, @charges, @chargesRecharge)`)
    .run({
      id,
      name: fields.name || '', tag: fields.tag || '', mode: fields.mode || 'hidden',
      description: fields.description || '', descVisible: fields.descVisible ? 1 : 0,
      itemType: fields.itemType || 'other', armorType: fields.armorType || 'light',
      acBase: fields.acBase ?? 10, valueCp: fields.valueCp ?? 0, quantity: fields.quantity ?? 1,
      acBonus: fields.acBonus ?? 0, initBonus: fields.initBonus ?? 0, speedBonus: fields.speedBonus ?? 0,
      spellAtkBonus: fields.spellAtkBonus ?? 0, spellDcBonus: fields.spellDcBonus ?? 0,
      requiresAttunement: fields.requiresAttunement ? 1 : 0,
      weaponAtk: fields.weaponAtk || '', weaponDmg: fields.weaponDmg || '',
      weaponPropertiesJson: fields.weaponPropertiesJson || '[]',
      imageUrl: fields.imageUrl || '', imageThumb: fields.imageThumb || '', imageMedium: fields.imageMedium || '',
      createdAt: fields.createdAt || new Date().toISOString(),
      unidName: fields.unidName || '', charges: fields.charges ?? 0, chargesRecharge: fields.chargesRecharge || '',
    });
}
function updateTreasuryItem(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const mapped = { ...fields };
  for (const k of TREASURY_BOOLS) if (k in mapped) mapped[k] = mapped[k] ? 1 : 0;
  const sets = Object.keys(mapped).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE treasury_items SET ${sets} WHERE id = ?`).run(...Object.values(mapped), id);
}
function deleteTreasuryItem(id) {
  db.prepare('DELETE FROM treasury_items WHERE id = ?').run(id);
}
function bulkUpdateTreasuryTag(ids, tag) {
  const stmt = db.prepare('UPDATE treasury_items SET tag = ? WHERE id = ?');
  db.transaction(() => { for (const id of ids) stmt.run(tag, id); })();
}
// ── Treasury piles ────────────────────────────────────────────────────────────
function listTreasuryPiles() {
  return db.prepare('SELECT tag, note, createdAt FROM treasury_piles ORDER BY createdAt').all();
}
// note undefined: make sure the pile exists, keeping any note it has.
function upsertTreasuryPile(tag, note) {
  db.prepare(`INSERT INTO treasury_piles (tag, note, createdAt) VALUES (?, ?, ?)
    ON CONFLICT(tag) DO UPDATE SET note = COALESCE(?, note)`)
    .run(tag, note ?? '', new Date().toISOString(), note ?? null);
}
// Renaming a pile moves its items. Renaming onto a pile that already exists
// merges the two; the note that survives is the target's, unless it has none.
function renameTreasuryPile(from, to) {
  db.transaction(() => {
    const src = db.prepare('SELECT note FROM treasury_piles WHERE tag = ?').get(from);
    const dst = db.prepare('SELECT note FROM treasury_piles WHERE tag = ?').get(to);
    db.prepare('UPDATE treasury_items SET tag = ? WHERE tag = ?').run(to, from);
    db.prepare('DELETE FROM treasury_piles WHERE tag = ?').run(from);
    if (!to) return;
    if (dst) { if (!dst.note && src?.note) db.prepare('UPDATE treasury_piles SET note = ? WHERE tag = ?').run(src.note, to); }
    else db.prepare('INSERT INTO treasury_piles (tag, note, createdAt) VALUES (?, ?, ?)').run(to, src?.note || '', new Date().toISOString());
  })();
}
function deleteTreasuryPile(tag) {
  db.prepare('DELETE FROM treasury_piles WHERE tag = ?').run(tag);
}
function importTreasuryPiles(rows) {
  if (!Array.isArray(rows)) return;
  const ins = db.prepare('INSERT OR REPLACE INTO treasury_piles (tag, note, createdAt) VALUES (?, ?, ?)');
  db.transaction(() => {
    for (const r of rows) if (r && r.tag) ins.run(String(r.tag), r.note || '', r.createdAt || new Date().toISOString());
  })();
}

// The shop used to have a second switch: a list of tags on sale, and shop
// items outside it sat in the shop unseen. The treasury screen (v310) gives
// each place one meaning (what is in the shop is on sale), so those items are
// hidden instead and the list is cleared. Players see exactly what they did.
function foldShopSaleTags() {
  const cfg = getShopConfig();
  if (!cfg.activeTags.length) return;
  db.transaction(() => {
    const ph = cfg.activeTags.map(() => '?').join(', ');
    db.prepare(`UPDATE treasury_items SET mode = 'hidden' WHERE mode = 'shop' AND tag NOT IN (${ph})`).run(...cfg.activeTags);
    setShopConfig(cfg.isOpen, []);
  })();
}

function bulkUpdateTreasuryMode(ids, mode) {
  const stmt = db.prepare('UPDATE treasury_items SET mode = ? WHERE id = ?');
  db.transaction(() => { for (const id of ids) stmt.run(mode, id); })();
}
function bulkDeleteTreasuryItems(ids) {
  const stmt = db.prepare('DELETE FROM treasury_items WHERE id = ?');
  db.transaction(() => { for (const id of ids) stmt.run(id); })();
}
function bulkCreateTreasuryItems(rows) {
  db.transaction(() => { for (const { id, fields } of rows) createTreasuryItem(id, fields); })();
}

// ── Monsters ──────────────────────────────────────────────────────────────────
function listMonsters() {
  return db.prepare('SELECT * FROM monsters ORDER BY name').all();
}
// The DM's own monster, or else an official one (marked official: 1), so a
// token, an initiative entry or a spell cast finds either by its id.
function getMonster(id) {
  const own = db.prepare('SELECT * FROM monsters WHERE id = ?').get(id);
  if (own) return own;
  const off = db.prepare('SELECT id, name, cr, dataJson, createdAt, source FROM official_monsters WHERE id = ?').get(id);
  return off ? { ...off, official: 1 } : null;
}

// ── Official monsters (read-only, from the 5etools books) ─────────────────────
function officialMonsterId(source, name) {
  const slug = String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return `off-${String(source || '').toLowerCase()}-${slug}`;
}
/** Search without the stat blocks: { rows: [{ id, name, cr, type, source }], total }. */
function searchOfficialMonsters({ q = '', source = '', limit = 60, offset = 0 } = {}) {
  const where = [], args = [];
  const words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  for (const w of words) { where.push('(nameKey LIKE ? OR lower(type) LIKE ?)'); args.push(`%${w}%`, `%${w}%`); }
  if (source) { where.push('source = ?'); args.push(String(source)); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) n FROM official_monsters ${w}`).get(...args).n;
  // The name itself first, then names starting with it, then the rest.
  const full = String(q || '').trim().toLowerCase();
  const rows = db.prepare(`SELECT id, name, cr, type, source FROM official_monsters ${w}
    ORDER BY CASE WHEN nameKey = ? THEN 0 WHEN nameKey LIKE ? THEN 1 ELSE 2 END, nameKey, source LIMIT ? OFFSET ?`)
    .all(...args, full, `${full}%`, Math.max(1, Math.min(200, limit | 0 || 60)), Math.max(0, offset | 0));
  return { rows, total };
}
/** [{ source, count }] — the books this campaign holds. */
function listOfficialBooks() {
  return db.prepare('SELECT source, COUNT(*) count FROM official_monsters GROUP BY source ORDER BY source').all();
}

// ── 3rd Party items (book_items) ──────────────────────────────────────────────
function bookItemId(source, name) {
  const slug = String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/\+/g, 'plus').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return `itm-${String(source || '').toLowerCase().replace(/[^a-z0-9-]+/g, '')}-${slug}`;
}
/** Search without the item data: { rows: [{ id, name, source, bookName, rarity, kind }], total }. */
function searchBookItems({ q = '', source = '', rarity = '', kind = '', limit = 60, offset = 0 } = {}) {
  const where = [], args = [];
  const words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  for (const w of words) { where.push('nameKey LIKE ?'); args.push(`%${w}%`); }
  if (source) { where.push('source = ?'); args.push(String(source)); }
  if (rarity) { where.push('rarity = ?'); args.push(String(rarity)); }
  if (kind) { where.push('kind = ?'); args.push(String(kind)); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) n FROM book_items ${w}`).get(...args).n;
  const full = String(q || '').trim().toLowerCase();
  const rows = db.prepare(`SELECT id, name, source, bookName, rarity, kind FROM book_items ${w}
    ORDER BY CASE WHEN nameKey = ? THEN 0 WHEN nameKey LIKE ? THEN 1 ELSE 2 END, nameKey, source LIMIT ? OFFSET ?`)
    .all(...args, full, `${full}%`, Math.max(1, Math.min(200, limit | 0 || 60)), Math.max(0, offset | 0));
  return { rows, total };
}
function getBookItem(id) {
  const r = db.prepare('SELECT * FROM book_items WHERE id = ?').get(String(id || ''));
  if (!r) return null;
  let data = {};
  try { data = JSON.parse(r.dataJson || '{}'); } catch {}
  const { dataJson, ...rest } = r;
  return { ...rest, data };
}
/** [{ source, bookName, origin, count }] — the books this campaign holds. */
function listBookItemBooks() {
  return db.prepare(`SELECT source, MAX(bookName) bookName, MAX(origin) origin, COUNT(*) count
    FROM book_items GROUP BY source ORDER BY MAX(bookName), source`).all();
}
/** rows: [{ name, source, bookName, rarity, kind, data }]. Same book and name: replaced in place. */
function upsertBookItems(rows, origin = '5etools') {
  const has = db.prepare('SELECT 1 FROM book_items WHERE id = ?');
  const put = db.prepare(`INSERT INTO book_items (id, name, nameKey, source, bookName, rarity, kind, origin, dataJson, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, nameKey = excluded.nameKey, bookName = excluded.bookName,
      rarity = excluded.rarity, kind = excluded.kind, origin = excluded.origin, dataJson = excluded.dataJson`);
  const out = { imported: 0, updated: 0 };
  const seen = new Set();
  db.transaction(() => {
    for (const r of rows || []) {
      const name = String(r.name || '').trim().slice(0, 120);
      if (!name) continue;
      const id = bookItemId(r.source, name);
      if (seen.has(id)) continue;
      seen.add(id);
      if (has.get(id)) out.updated++; else out.imported++;
      put.run(id, name, name.toLowerCase(), String(r.source || '').slice(0, 40), String(r.bookName || r.source || '').slice(0, 200),
              String(r.rarity || '').slice(0, 40), String(r.kind || 'other'), origin, JSON.stringify(r.data || {}), new Date().toISOString());
    }
  })();
  return out;
}
/** Copies already in treasury piles are separate items, so nothing else is touched. */
function deleteBookItemBook(source) {
  return db.prepare('DELETE FROM book_items WHERE source = ?').run(String(source || '')).changes;
}
// ── Class features, feats, species traits (from the books) ────────────────────
function _classFeatureId(r) {
  const key = [r.kind, r.source, r.className, r.classSource, r.subclass, r.subclassSource, r.parent, r.level, r.name]
    .map(v => String(v ?? '').toLowerCase()).join('|');
  return 'cf-' + createHash('sha1').update(key).digest('hex').slice(0, 20);
}
function _classFeatureRow(r) {
  if (!r) return null;
  let data = {};
  try { data = JSON.parse(r.dataJson || '{}'); } catch {}
  const { dataJson, nameKey, createdAt, ...rest } = r;
  return { ...rest, modern: !!r.modern, data };
}
/** rows from lib/feature-source.js. The same entry imported again is replaced in place. -> { imported, updated } */
function upsertClassFeatures(rows) {
  const has = db.prepare('SELECT 1 FROM class_features WHERE id = ?');
  const put = db.prepare(`INSERT INTO class_features (id, kind, name, nameKey, source, className, classSource,
      subclass, subclassName, subclassSource, parent, level, modern, dataJson, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, nameKey = excluded.nameKey, subclassName = excluded.subclassName,
      modern = excluded.modern, dataJson = excluded.dataJson`);
  const out = { imported: 0, updated: 0 };
  const seen = new Set();
  const s = (v, n) => String(v ?? '').slice(0, n);
  db.transaction(() => {
    for (const r of rows || []) {
      const name = s(r.name, 120).trim();
      if (!name || !r.source) continue;
      const id = _classFeatureId(r);
      if (seen.has(id)) continue;
      seen.add(id);
      if (has.get(id)) out.updated++; else out.imported++;
      put.run(id, s(r.kind, 12), name, normKey(name), s(r.source, 40), s(r.className, 60), s(r.classSource, 40),
              s(r.subclass, 80), s(r.subclassName, 120), s(r.subclassSource, 40), s(r.parent, 120),
              parseInt(r.level, 10) || 0, r.modern ? 1 : 0, JSON.stringify(r.data || {}), new Date().toISOString());
    }
  })();
  return out;
}
/** Every row whose name is one of these keys (normKey spelling): Map(key -> rows). */
function findClassFeaturesByKeys(keys) {
  const list = [...new Set((keys || []).map(String))].slice(0, 2000);
  const out = new Map();
  for (let i = 0; i < list.length; i += 400) {
    const part = list.slice(i, i + 400);
    const rows = db.prepare(`SELECT id, kind, name, nameKey, source, className, classSource, subclass, subclassName,
        subclassSource, parent, level, modern FROM class_features WHERE nameKey IN (${part.map(() => '?').join(',')})`).all(...part);
    for (const r of rows) {
      if (!out.has(r.nameKey)) out.set(r.nameKey, []);
      out.get(r.nameKey).push({ ...r, modern: !!r.modern });
    }
  }
  return out;
}
function getClassFeature(id) {
  return _classFeatureRow(db.prepare('SELECT * FROM class_features WHERE id = ?').get(String(id || '')));
}
/** [{ source, count }] — the books this campaign holds. */
function listClassFeatureBooks() {
  return db.prepare('SELECT source, COUNT(*) count FROM class_features GROUP BY source ORDER BY source').all();
}
/** Nothing points at these rows (sheets match by name), so a book goes whole. */
function deleteClassFeatureBook(source) {
  return db.prepare('DELETE FROM class_features WHERE source = ?').run(String(source || '')).changes;
}
/** rows: [{ name, source, cr, type, data }]. A monster already there (same book, name) is replaced. */
function upsertOfficialMonsters(rows) {
  const has = db.prepare('SELECT 1 FROM official_monsters WHERE id = ?');
  const put = db.prepare(`INSERT INTO official_monsters (id, name, nameKey, source, cr, type, dataJson, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, nameKey = excluded.nameKey, cr = excluded.cr,
      type = excluded.type, dataJson = excluded.dataJson`);
  const out = { imported: 0, updated: 0 };
  db.transaction(() => {
    for (const r of rows || []) {
      const name = String(r.name || '').trim();
      if (!name) continue;
      const id = officialMonsterId(r.source, name);
      if (has.get(id)) out.updated++; else out.imported++;
      put.run(id, name, name.toLowerCase(), String(r.source || ''), String(r.cr || '?'), String(r.type || ''),
              JSON.stringify(r.data || {}), new Date().toISOString());
    }
  })();
  return out;
}
/**
 * Every official monster id something in this campaign still points at: table
 * tokens, initiative entries and the tokens placed on prepared maps.
 */
function _officialMonsterIdsInUse() {
  const ids = new Set(db.prepare(`SELECT linkedId id FROM table_tokens WHERE linkedId LIKE 'off-%'
    UNION SELECT monsterId FROM initiative_entries WHERE monsterId LIKE 'off-%'`).all().map(r => r.id));
  for (const m of db.prepare('SELECT preparedTokens FROM prepared_maps').all()) {
    let toks = [];
    try { toks = JSON.parse(m.preparedTokens || '[]'); } catch {}
    if (Array.isArray(toks)) for (const t of toks) if (t && typeof t.linkedId === 'string' && t.linkedId.startsWith('off-')) ids.add(t.linkedId);
  }
  return ids;
}
/**
 * Removes a book's official monsters, except those a token, initiative entry or
 * prepared map still uses — those stay so nothing loses its stat block.
 * -> { removed, kept }
 */
function deleteOfficialBook(source) {
  const inUse = _officialMonsterIdsInUse();
  const ids = db.prepare('SELECT id FROM official_monsters WHERE source = ?').all(String(source || '')).map(r => r.id);
  const del = db.prepare('DELETE FROM official_monsters WHERE id = ?');
  let removed = 0;
  db.transaction(() => { for (const id of ids) if (!inUse.has(id)) removed += del.run(id).changes; })();
  return { removed, kept: ids.length - removed };
}
/** Every 3rd Party monster in this campaign, for the summon spells (lib/summon.js). */
function listOfficialMonsters() {
  return db.prepare('SELECT id, name, cr, source, dataJson FROM official_monsters ORDER BY name').all();
}
/** The official monsters a token or initiative entry uses right now (the table loads these with the DM's own). */
function listLinkedOfficialMonsters() {
  return db.prepare(`SELECT id, name, cr, dataJson, source FROM official_monsters WHERE id IN
    (SELECT linkedId FROM table_tokens WHERE linkedId != '' UNION SELECT monsterId FROM initiative_entries WHERE monsterId != '')`).all()
    .map(r => ({ ...r, official: 1 }));
}
function createMonster(id, fields) {
  db.prepare('INSERT INTO monsters (id, name, cr, dataJson, createdAt) VALUES (?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.cr || '?', fields.dataJson || '{}', fields.createdAt || new Date().toISOString());
}
function updateMonster(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const sets = Object.keys(fields).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE monsters SET ${sets} WHERE id = ?`).run(...Object.values(fields), id);
}
function deleteMonster(id) {
  db.prepare('DELETE FROM monsters WHERE id = ?').run(id);
}

// ── Initiative ────────────────────────────────────────────────────────────────
function listInitEntries() {
  return db.prepare('SELECT * FROM initiative_entries ORDER BY roll DESC, createdAt ASC').all();
}
function getInitEntry(id) {
  return db.prepare('SELECT * FROM initiative_entries WHERE id = ?').get(id) || null;
}
// Find a player's entry by their character id. Only matches non-empty charIds,
// so monster/name-only entries (charId='') can never be matched by accident.
function getInitEntryByCharId(charId) {
  if (!charId) return null;
  return db.prepare("SELECT * FROM initiative_entries WHERE charId = ? AND charId != '' LIMIT 1").get(String(charId)) || null;
}
function createInitEntry(id, fields) {
  db.prepare('INSERT INTO initiative_entries (id, name, roll, charId, monsterId, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.roll || 0, fields.charId || '', fields.monsterId || '', fields.createdAt || new Date().toISOString());
}
function updateInitEntry(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const sets = Object.keys(fields).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE initiative_entries SET ${sets} WHERE id = ?`).run(...Object.values(fields), id);
}
function deleteInitEntry(id) {
  db.prepare('DELETE FROM initiative_entries WHERE id = ?').run(id);
}
function listOrphanMonsterInitEntries() {
  return db.prepare(`
    SELECT ie.* FROM initiative_entries ie
    WHERE ie.monsterId != ''
      AND ie.id NOT IN (SELECT initiativeId FROM table_tokens WHERE initiativeId != '')
  `).all();
}
function clearInitEntries() {
  db.prepare('DELETE FROM initiative_entries').run();
}
function getInitState() {
  return db.prepare('SELECT * FROM initiative_state WHERE id = ?').get(INIT_STATE_ID) || { id: INIT_STATE_ID, currentId: '' };
}
function setInitState(currentId) {
  db.prepare('UPDATE initiative_state SET currentId = ? WHERE id = ?').run(currentId || '', INIT_STATE_ID);
}

// ── Map Drawings ──────────────────────────────────────────────────────────────
function listDrawings() {
  return db.prepare('SELECT * FROM map_drawings ORDER BY createdAt ASC').all();
}
function addDrawing(id, fields) {
  db.prepare(`INSERT INTO map_drawings (id, type, x1, y1, x2, y2, color, thickness, kind, sizeFt, widthFt, angle, label)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, fields.type || 'line', fields.x1 || 0, fields.y1 || 0, fields.x2 || 0, fields.y2 || 0, fields.color || '#ff4444', fields.thickness || 2,
         fields.kind || '', fields.sizeFt || 0, fields.widthFt || 0, fields.angle || 0, fields.label || '');
}
function updateDrawing(id, fields) {
  db.prepare('UPDATE map_drawings SET type=?, x1=?, y1=?, x2=?, y2=?, color=?, thickness=?, kind=?, sizeFt=?, widthFt=?, angle=?, label=? WHERE id=?')
    .run(fields.type || 'line', fields.x1 || 0, fields.y1 || 0, fields.x2 || 0, fields.y2 || 0, fields.color || '#ff4444', fields.thickness || 2,
         fields.kind || '', fields.sizeFt || 0, fields.widthFt || 0, fields.angle || 0, fields.label || '', id);
}
function deleteDrawing(id) {
  db.prepare('DELETE FROM map_drawings WHERE id = ?').run(id);
}
function clearDrawings() {
  db.prepare('DELETE FROM map_drawings').run();
}

// ── Undo of deletes (v384) ───────────────────────────────────────────────────
// A delete keeps the raw rows it removes; its undo puts them back exactly, same
// id and every column, so whatever pointed at them points at them again.
// characters and table_tokens: a deleted character comes back whole (v417).
const UNDO_TABLES = new Set(['loot_items', 'shop_items', 'monsters', 'initiative_entries', 'spells', 'characters', 'table_tokens',
  'prepared_maps', 'waiting_screens', 'calendar_events', 'handouts', 'handout_recipients', 'scenes']);
// Rows may also be picked by these columns: a handout's recipients go with it.
const UNDO_BY = { handout_recipients: new Set(['handoutId']) };
function snapshotRows(table, ids, col = 'id') {
  if (!UNDO_TABLES.has(table)) throw new Error('snapshotRows: not an undoable table: ' + table);
  if (col !== 'id' && !(UNDO_BY[table] && UNDO_BY[table].has(col))) throw new Error('snapshotRows: bad column ' + col);
  if (col !== 'id') {
    const by = db.prepare(`SELECT * FROM ${table} WHERE "${col}" = ?`);
    return (ids || []).flatMap(id => by.all(String(id)));
  }
  const st = db.prepare(`SELECT * FROM ${table} WHERE id = ?`);
  return (ids || []).map(id => st.get(String(id))).filter(Boolean);
}
/** Rows already back (a second undo) are left alone. Returns how many came back. */
function restoreRows(table, rows) {
  if (!UNDO_TABLES.has(table)) throw new Error('restoreRows: not an undoable table: ' + table);
  let n = 0;
  db.transaction(() => {
    for (const r of rows || []) {
      const cols = Object.keys(r);
      n += db.prepare(`INSERT OR IGNORE INTO ${table} (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
        .run(...Object.values(r)).changes;
    }
  })();
  return n;
}

// ── Table State ───────────────────────────────────────────────────────────────
function getTableState() {
  return db.prepare('SELECT * FROM table_state WHERE id = ?').get(TABLE_STATE_ID)
    || { id: TABLE_STATE_ID, cellSize: 50, offsetX: 0, offsetY: 0, mapWidth: 0, mapHeight: 0, hasMap: 0, waitingScreenId: '', waitingUntil: '' };
}
function updateTableState(fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const mapped = { ...fields };
  if ('hasMap' in mapped) mapped.hasMap = mapped.hasMap ? 1 : 0;
  const sets = Object.keys(mapped).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE table_state SET ${sets} WHERE id = ?`).run(...Object.values(mapped), TABLE_STATE_ID);
}

// ── Table Tokens ──────────────────────────────────────────────────────────────
function normalizeToken(r) {
  return r ? { ...r, visible: !!r.visible } : null;
}
function listTableTokens() {
  return db.prepare('SELECT * FROM table_tokens ORDER BY createdAt').all().map(normalizeToken);
}
function getTableToken(id) {
  return normalizeToken(db.prepare('SELECT * FROM table_tokens WHERE id = ?').get(id));
}
function getTableTokensByInitId(initId) {
  return db.prepare('SELECT * FROM table_tokens WHERE initiativeId = ?').all(initId).map(normalizeToken);
}
function getMovedTableTokens() {
  return db.prepare('SELECT * FROM table_tokens WHERE movedFt > 0').all().map(normalizeToken);
}
function createTableToken(id, fields) {
  db.prepare('INSERT INTO table_tokens (id, name, type, linkedId, assignedCharId, x, y, color, hpCurrent, hpMax, hpTemp, speed, movedFt, initiativeId, visible, tokenSize, portrait, portraitThumb, label, conditions, ac, companion, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.type || 'custom', fields.linkedId || '', fields.assignedCharId || '', fields.x || 0, fields.y || 0, fields.color || '#888888', fields.hpCurrent || 0, fields.hpMax || 0, fields.hpTemp || 0, fields.speed || 30, fields.movedFt || 0, fields.initiativeId || '', fields.visible !== false ? 1 : 0, fields.tokenSize || 1, fields.portrait || null, fields.portraitThumb || null, fields.label || '', fields.conditions || '[]', fields.ac ?? null, fields.companion || '', fields.createdAt || new Date().toISOString());
}
function updateTableToken(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const mapped = { ...fields };
  if ('visible' in mapped) mapped.visible = mapped.visible ? 1 : 0;
  const sets = Object.keys(mapped).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE table_tokens SET ${sets} WHERE id = ?`).run(...Object.values(mapped), id);
}
function deleteTableToken(id) {
  db.prepare('DELETE FROM table_tokens WHERE id = ?').run(id);
}
function clearTableTokens() {
  db.prepare('DELETE FROM table_tokens').run();
}

// ── Chat Log ──────────────────────────────────────────────────────────────────
const CHAT_MAX_LDB = 100;
function listChatLog() {
  return db.prepare('SELECT entryJson FROM chat_log ORDER BY timestamp ASC LIMIT 100').all()
    .map(r => { try { return JSON.parse(r.entryJson); } catch { return null; } })
    .filter(Boolean);
}
function appendChatLog(entry) {
  db.prepare('INSERT OR REPLACE INTO chat_log (id, entryJson, timestamp) VALUES (?, ?, ?)')
    .run(entry.id, JSON.stringify(entry), entry.timestamp || new Date().toISOString());
  db.prepare('DELETE FROM chat_log WHERE rowid NOT IN (SELECT rowid FROM chat_log ORDER BY timestamp DESC LIMIT ?)').run(CHAT_MAX_LDB);
}
function deleteChatMessage(id) {
  db.prepare('DELETE FROM chat_log WHERE id = ?').run(id);
}
function clearChatLog() {
  db.prepare('DELETE FROM chat_log').run();
}

// ── Full import (for restore) ─────────────────────────────────────────────────
function importAll(data) {
  db.transaction(() => {
    db.prepare('DELETE FROM characters').run();
    db.prepare('DELETE FROM char_media').run();
    db.prepare('DELETE FROM shop_items').run();
    db.prepare('DELETE FROM purchase_logs').run();
    db.prepare('DELETE FROM loot_items').run();
    db.prepare('DELETE FROM loot_logs').run();
    db.prepare('DELETE FROM treasury_items').run();
    db.prepare('DELETE FROM monsters').run();
    db.prepare('DELETE FROM initiative_entries').run();
    db.prepare('DELETE FROM table_tokens').run();
    db.prepare('DELETE FROM chat_log').run();

    const insChar = db.prepare('INSERT OR REPLACE INTO characters (id, name, dataJson, charType, passwordHash, createdAt) VALUES (?, ?, ?, ?, ?, ?)');
    for (const r of (data.characters || [])) {
      insChar.run(r.id, r.name || '', r.dataJson || '{}', r.charType || 'pc', r.passwordHash || '', r.createdAt || new Date().toISOString());
    }

    const insMedia = db.prepare('INSERT OR REPLACE INTO char_media (id, charId, originalName, mimeType, dataUrl, thumbUrl, mediumUrl, isPortrait, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of (data.media || [])) {
      insMedia.run(r.id, r.charId || '', r.originalName || r.name || '', r.mimeType || '', r.dataUrl || r.dataJson || '', r.thumbUrl || '', r.mediumUrl || '', r.isPortrait ? 1 : 0, r.createdAt || new Date().toISOString());
    }

    if (data.shopConfig && data.shopConfig.length > 0) {
      const sc = data.shopConfig[0];
      setShopConfig(sc.isOpen, sc.activeTags ?? sc.activeTag);
    }

    const insShop = db.prepare('INSERT OR REPLACE INTO shop_items (id, name, itemType, armorType, acBase, valueCp, quantity, acBonus, initBonus, speedBonus, requiresAttunement, notes, weaponAtk, weaponDmg, weaponPropertiesJson, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of (data.shopItems || [])) {
      insShop.run(r.id, r.name || '', r.itemType || 'wondrous', r.armorType || 'light', r.acBase ?? 10, r.valueCp ?? 0, r.quantity ?? 1, r.acBonus ?? 0, r.initBonus ?? 0, r.speedBonus ?? 0, r.requiresAttunement ? 1 : 0, r.notes || '', r.weaponAtk || '', r.weaponDmg || '', r.weaponPropertiesJson || '[]', r.createdAt || new Date().toISOString());
    }

    const insPurch = db.prepare('INSERT OR REPLACE INTO purchase_logs (id, charId, charName, itemName, itemId, qty, totalCp, purchasedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of (data.purchaseLogs || [])) {
      insPurch.run(r.id, r.charId || '', r.charName || '', r.itemName || '', r.itemId || '', r.qty || 1, r.totalCp || 0, r.purchasedAt || r.createdAt || new Date().toISOString());
    }

    const insLoot = db.prepare('INSERT OR REPLACE INTO loot_items (id, name, description, visible, descVisible, tag, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const r of (data.lootItems || [])) {
      insLoot.run(r.id, r.name || '', r.description || '', r.visible ? 1 : 0, r.descVisible ? 1 : 0, r.tag || '', r.createdAt || new Date().toISOString());
    }

    const insLootLog = db.prepare('INSERT OR REPLACE INTO loot_logs (id, charId, charName, itemName, itemId, claimedAt) VALUES (?, ?, ?, ?, ?, ?)');
    for (const r of (data.lootLogs || [])) {
      insLootLog.run(r.id, r.charId || '', r.charName || '', r.itemName || '', r.itemId || '', r.claimedAt || r.createdAt || new Date().toISOString());
    }

    // Treasury: a current backup carries treasuryItems directly; an older one
    // only has shopItems/lootItems, which convert on the way in.
    if (Array.isArray(data.treasuryItems) && data.treasuryItems.length > 0) {
      for (const r of data.treasuryItems) createTreasuryItem(r.id, r);
    } else {
      for (const r of (data.lootItems || [])) createTreasuryItem(r.id, lootRowToTreasury(r));
      for (const r of (data.shopItems || [])) createTreasuryItem(r.id, shopRowToTreasury(r));
    }

    const insMon = db.prepare('INSERT OR REPLACE INTO monsters (id, name, cr, dataJson, createdAt) VALUES (?, ?, ?, ?, ?)');
    for (const r of (data.monsters || [])) {
      insMon.run(r.id, r.name || '', r.cr || '?', r.dataJson || '{}', r.createdAt || new Date().toISOString());
    }

    const insInit = db.prepare('INSERT OR REPLACE INTO initiative_entries (id, name, roll, charId, monsterId, createdAt) VALUES (?, ?, ?, ?, ?, ?)');
    for (const r of (data.initiativeEntries || [])) {
      insInit.run(r.id, r.name || '', r.roll || 0, r.charId || '', r.monsterId || '', r.createdAt || new Date().toISOString());
    }

    if (data.initiativeState && data.initiativeState.length > 0) {
      db.prepare('UPDATE initiative_state SET currentId = ? WHERE id = ?').run(data.initiativeState[0].currentId || '', INIT_STATE_ID);
    }

    const insTok = db.prepare('INSERT OR REPLACE INTO table_tokens (id, name, type, linkedId, x, y, color, hpCurrent, hpMax, hpTemp, speed, movedFt, initiativeId, visible, tokenSize, portrait, portraitThumb, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of (data.tableTokens || [])) {
      insTok.run(r.id, r.name || '', r.type || 'custom', r.linkedId || '', r.x || 0, r.y || 0, r.color || '#888888', r.hpCurrent || 0, r.hpMax || 0, r.hpTemp || 0, r.speed || 30, r.movedFt || 0, r.initiativeId || '', r.visible !== false ? 1 : 0, r.tokenSize || 1, r.portrait || null, r.portraitThumb || null, r.createdAt || new Date().toISOString());
    }

    if (data.tableState && data.tableState.length > 0) {
      const ts = data.tableState[0];
      const fr = Array.isArray(ts.fogRegions) ? JSON.stringify(ts.fogRegions) : (ts.fogRegions || '[]');
      const hi = Array.isArray(ts.hiddenItems) ? JSON.stringify(ts.hiddenItems) : (ts.hiddenItems || '[]');
      const mn = Array.isArray(ts.mapNotes) ? JSON.stringify(ts.mapNotes) : (ts.mapNotes || '[]');
      db.prepare('UPDATE table_state SET cellSize=?, offsetX=?, offsetY=?, mapWidth=?, mapHeight=?, hasMap=?, fogRegions=?, hiddenItems=?, mapNotes=? WHERE id=?')
        .run(ts.cellSize || 50, ts.offsetX || 0, ts.offsetY || 0, ts.mapWidth || 0, ts.mapHeight || 0, ts.hasMap ? 1 : 0, fr, hi, mn, TABLE_STATE_ID);
    }

    const insChat = db.prepare('INSERT OR REPLACE INTO chat_log (id, entryJson, timestamp) VALUES (?, ?, ?)');
    for (const r of (data.chatLog || [])) {
      insChat.run(r.id || String(Date.now()), JSON.stringify(r), r.timestamp || new Date().toISOString());
    }

    db.prepare('DELETE FROM prepared_maps').run();
    // preparedTokens and mapNotes travel with a prepared map like its fog does.
    const insPrep = db.prepare('INSERT OR REPLACE INTO prepared_maps (id, name, cellSize, offsetX, offsetY, mapWidth, mapHeight, fogRegions, hiddenItems, preparedTokens, mapNotes, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of (data.preparedMaps || [])) {
      const fr = Array.isArray(r.fogRegions) ? JSON.stringify(r.fogRegions) : (r.fogRegions || '[]');
      const hi = Array.isArray(r.hiddenItems) ? JSON.stringify(r.hiddenItems) : (r.hiddenItems || '[]');
      const pt = Array.isArray(r.preparedTokens) ? JSON.stringify(r.preparedTokens) : (r.preparedTokens || '[]');
      const mn = Array.isArray(r.mapNotes) ? JSON.stringify(r.mapNotes) : (r.mapNotes || '[]');
      insPrep.run(r.id, r.name || '', r.cellSize || 50, r.offsetX || 0, r.offsetY || 0, r.mapWidth || 0, r.mapHeight || 0, fr, hi, pt, mn, r.createdAt || new Date().toISOString());
    }
  })();
  foldShopSaleTags();
}

// ── Selective imports (merge — no deletes, duplicate IDs get _old suffix) ─────
function _oldName(name) { return name.endsWith(' _old') ? name : name + ' _old'; }

function importCharacters(characters, media) {
  const getChar  = db.prepare('SELECT name FROM characters WHERE id = ?');
  const rekeyChar = db.prepare('UPDATE characters SET id = ?, name = ? WHERE id = ?');
  const insChar  = db.prepare('INSERT OR IGNORE INTO characters (id, name, dataJson, charType, passwordHash, createdAt) VALUES (?, ?, ?, ?, ?, ?)');
  const insMedia = db.prepare('INSERT OR IGNORE INTO char_media (id, charId, originalName, mimeType, dataUrl, thumbUrl, mediumUrl, isPortrait, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  db.transaction(() => {
    for (const r of (characters || [])) {
      const ex = getChar.get(r.id);
      if (ex) rekeyChar.run(crypto.randomUUID(), _oldName(ex.name), r.id);
      insChar.run(r.id, r.name || '', r.dataJson || '{}', r.charType || 'pc', r.passwordHash || '', r.createdAt || new Date().toISOString());
    }
    for (const r of (media || [])) insMedia.run(r.id, r.charId || '', r.originalName || r.name || '', r.mimeType || '', r.dataUrl || '', r.thumbUrl || '', r.mediumUrl || '', r.isPortrait ? 1 : 0, r.createdAt || new Date().toISOString());
  })();
}

function importMonsters(monsters) {
  const getMon  = db.prepare('SELECT name FROM monsters WHERE id = ?');
  const rekeyMon = db.prepare('UPDATE monsters SET id = ?, name = ? WHERE id = ?');
  const ins     = db.prepare('INSERT OR IGNORE INTO monsters (id, name, cr, dataJson, createdAt) VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => {
    for (const r of (monsters || [])) {
      const ex = getMon.get(r.id);
      if (ex) rekeyMon.run(crypto.randomUUID(), _oldName(ex.name), r.id);
      ins.run(r.id, r.name || '', r.cr || '?', r.dataJson || '{}', r.createdAt || new Date().toISOString());
    }
  })();
}

// Treasury restore. `items` are already in treasury shape; legacy shop/loot
// backups reach this through importShop/importLoot below, which convert first.
function importTreasury(items, shopConfig, purchaseLogs, lootLogs) {
  const getItem   = db.prepare('SELECT name FROM treasury_items WHERE id = ?');
  const rekeyItem = db.prepare('UPDATE treasury_items SET id = ?, name = ? WHERE id = ?');
  const insPurch  = db.prepare('INSERT OR IGNORE INTO purchase_logs (id, charId, charName, itemName, itemId, qty, totalCp, purchasedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const insLoot   = db.prepare('INSERT OR IGNORE INTO loot_logs (id, charId, charName, itemName, itemId, claimedAt) VALUES (?, ?, ?, ?, ?, ?)');
  db.transaction(() => {
    if (shopConfig && shopConfig.length > 0) {
      const sc = shopConfig[0];
      setShopConfig(sc.isOpen, sc.activeTags ?? sc.activeTag);
    }
    for (const r of (items || [])) {
      const ex = getItem.get(r.id);
      if (ex) rekeyItem.run(crypto.randomUUID(), _oldName(ex.name), r.id);
      createTreasuryItem(r.id, r);
    }
    for (const r of (purchaseLogs || [])) insPurch.run(r.id, r.charId || '', r.charName || '', r.itemName || '', r.itemId || '', r.qty || 1, r.totalCp || 0, r.purchasedAt || r.createdAt || new Date().toISOString());
    for (const r of (lootLogs || []))     insLoot.run(r.id, r.charId || '', r.charName || '', r.itemName || '', r.itemId || '', r.claimedAt || r.createdAt || new Date().toISOString());
  })();
  foldShopSaleTags();
}

// Legacy backup types — kept so old backup files still restore. Their rows are
// converted into the unified catalogue rather than into the retired tables.
function importShop(shopConfig, shopItems, purchaseLogs) {
  importTreasury((shopItems || []).map(r => ({ ...shopRowToTreasury(r), id: r.id })), shopConfig, purchaseLogs, []);
}

function importLoot(lootItems, lootLogs) {
  importTreasury((lootItems || []).map(r => ({ ...lootRowToTreasury(r), id: r.id })), null, [], lootLogs);
}

function importMaps(preparedMaps) {
  const getMap  = db.prepare('SELECT name FROM prepared_maps WHERE id = ?');
  const rekeyMap = db.prepare('UPDATE prepared_maps SET id = ?, name = ? WHERE id = ?');
  // preparedTokens is part of a prepared map just as fog is. It was missing from
  // this INSERT, so restoring a maps backup silently dropped every placed token.
  const ins     = db.prepare('INSERT OR IGNORE INTO prepared_maps (id, name, cellSize, offsetX, offsetY, mapWidth, mapHeight, fogRegions, hiddenItems, preparedTokens, mapNotes, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const asJson = (v, empty) => Array.isArray(v) ? JSON.stringify(v) : (v || empty);
  db.transaction(() => {
    for (const r of (preparedMaps || [])) {
      const ex = getMap.get(r.id);
      if (ex) rekeyMap.run(crypto.randomUUID(), _oldName(ex.name), r.id);
      ins.run(r.id, r.name || '', r.cellSize || 50, r.offsetX || 0, r.offsetY || 0,
        r.mapWidth || 0, r.mapHeight || 0,
        asJson(r.fogRegions, '[]'), asJson(r.hiddenItems, '[]'), asJson(r.preparedTokens, '[]'),
        asJson(r.mapNotes, '[]'), r.createdAt || new Date().toISOString());
    }
  })();
}

/**
 * Raw row insert, columns read from the live schema rather than hard-coded, so a
 * later ALTER TABLE cannot silently drop a column from a restore the way the
 * hand-written prepared_maps insert dropped preparedTokens. Unknown keys in the
 * row are ignored and missing ones become NULL, so a backup written by an older
 * or newer schema still restores what it does have.
 */
function _insertRaw(table, rows, conflict = 'IGNORE') {
  if (!rows || !rows.length) return 0;
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  if (!cols.length) return 0;
  const stmt = db.prepare(
    `INSERT OR ${conflict} INTO ${table} (${cols.map(c => `"${c}"`).join(',')}) ` +
    `VALUES (${cols.map(() => '?').join(',')})`
  );
  let n = 0;
  for (const r of rows) {
    if (!r) continue;
    stmt.run(...cols.map(c => (r[c] === undefined ? null : r[c])));
    n++;
  }
  return n;
}

const _selectAll = (table) => db.prepare(`SELECT * FROM ${table}`).all();

// ── Spell library ─────────────────────────────────────────────────────────────
function _spellRow(r) {
  if (!r) return null;
  let data = {};
  try { data = JSON.parse(r.dataJson || '{}'); } catch {}
  return { id: r.id, name: r.name, source: r.source || '', level: r.level || 0, school: r.school || '',
           data, addedBy: r.addedBy || '', createdAt: r.createdAt || '', updatedAt: r.updatedAt || '' };
}
function listSpells() {
  return db.prepare('SELECT * FROM spells ORDER BY level, nameKey, source').all().map(_spellRow);
}
function getSpell(id) {
  return _spellRow(db.prepare('SELECT * FROM spells WHERE id = ?').get(id));
}
function findSpell(name, source) {
  return _spellRow(db.prepare('SELECT * FROM spells WHERE nameKey = ? AND source = ?')
    .get(String(name || '').trim().toLowerCase(), String(source || '')));
}
function createSpell(id, f) {
  db.prepare('INSERT INTO spells (id, name, nameKey, source, level, school, dataJson, addedBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, f.name, String(f.name).trim().toLowerCase(), f.source || '', f.level || 0, f.school || '',
         JSON.stringify(f.data || {}), f.addedBy || '', f.createdAt || new Date().toISOString(), '');
  return getSpell(id);
}
function updateSpell(id, f) {
  db.prepare('UPDATE spells SET name = ?, nameKey = ?, level = ?, school = ?, dataJson = ?, updatedAt = ? WHERE id = ?')
    .run(f.name, String(f.name).trim().toLowerCase(), f.level || 0, f.school || '',
         JSON.stringify(f.data || {}), new Date().toISOString(), id);
  return getSpell(id);
}
/** Every book's version of a spell, by name (monsters name spells without always naming the book). */
function findSpellsByName(name) {
  return db.prepare('SELECT * FROM spells WHERE nameKey = ?').all(String(name || '').trim().toLowerCase()).map(_spellRow);
}
function deleteSpells(ids) {
  const del = db.prepare('DELETE FROM spells WHERE id = ?');
  let n = 0;
  db.transaction(() => { for (const id of ids) n += del.run(String(id)).changes; })();
  return n;
}
/**
 * Removes a book's spells from the library, except those a character sheet took
 * (a sheet spell keeps the library id as `libId`). -> { removed, kept }
 */
function deleteSpellBook(source) {
  const inUse = new Set();
  for (const c of db.prepare('SELECT dataJson FROM characters').all()) {
    for (const m of String(c.dataJson || '').matchAll(/"libId"\s*:\s*"([^"]+)"/g)) inUse.add(m[1]);
  }
  const ids = db.prepare('SELECT id FROM spells WHERE source = ?').all(String(source || '')).map(r => r.id);
  const del = db.prepare('DELETE FROM spells WHERE id = ?');
  let removed = 0;
  db.transaction(() => { for (const id of ids) if (!inUse.has(id)) removed += del.run(id).changes; })();
  return { removed, kept: ids.length - removed };
}
function exportSpells() { return _selectAll('spells'); }
// Rows a library already has (same name and book) are kept as they are.
function importSpells(rows) {
  let n = 0;
  db.transaction(() => { n = _insertRaw('spells', rows); })();
  return n;
}

// ── Handouts backup ───────────────────────────────────────────────────────────
function exportHandouts() {
  return { handouts: _selectAll('handouts'), handoutRecipients: _selectAll('handout_recipients') };
}

function importHandouts({ handouts, handoutRecipients } = {}) {
  const getH   = db.prepare('SELECT title FROM handouts WHERE id = ?');
  const rekeyH = db.prepare('UPDATE handouts SET id = ?, title = ? WHERE id = ?');
  db.transaction(() => {
    for (const r of (handouts || [])) {
      if (!r || !r.id) continue;
      const ex = getH.get(r.id);
      if (ex) rekeyH.run(crypto.randomUUID(), _oldName(ex.title || ''), r.id);
      _insertRaw('handouts', [r]);
    }
    // A recipient row is scoped to its handout by UNIQUE(handoutId, charId); a
    // duplicate is the same person on the same handout, so leaving it alone is right.
    _insertRaw('handout_recipients', handoutRecipients);
  })();
}

// ── Events backup: the Events screen, its calendar and the weather log ────────
function exportEvents() {
  return {
    eventsState:    _selectAll('events_state'),
    calendarState:  _selectAll('calendar_state'),
    calendarEvents: _selectAll('calendar_events'),
    weatherConfig:  _selectAll('weather_config'),
    weatherLog:     _selectAll('weather_log'),
  };
}

function importEvents({ eventsState, calendarState, calendarEvents, weatherConfig, weatherLog } = {}) {
  db.transaction(() => {
    // Singletons: the backup's value replaces the current one, which is what
    // restoring these screens means.
    _insertRaw('events_state',   eventsState,   'REPLACE');
    _insertRaw('calendar_state', calendarState, 'REPLACE');
    _insertRaw('weather_config', weatherConfig, 'REPLACE');
    // Rows keyed by id: keep whatever is already there.
    _insertRaw('calendar_events', calendarEvents);
    _insertRaw('weather_log',     weatherLog);
  })();
}

// ── Treasury requests ─────────────────────────────────────────────────────────
// Pending player claims/purchases. Restored with the treasury they belong to.
function exportTreasuryRequests() { return _selectAll('treasury_requests'); }
function importTreasuryRequests(rows) { db.transaction(() => _insertRaw('treasury_requests', rows))(); }

// ── Chat log ──────────────────────────────────────────────────────────────────
// Rows are whole chat entries as JSON, so this carries images by reference and
// typed-damage breakdowns intact. The live table keeps only the most recent
// CHAT_MAX_LDB entries; a restore is trimmed to the same cap afterwards so a big
// backup cannot grow the log past what the app maintains.
function exportChatLog() { return _selectAll('chat_log'); }

function importChatLog(rows) {
  db.transaction(() => {
    _insertRaw('chat_log', rows);
    db.prepare('DELETE FROM chat_log WHERE rowid NOT IN (SELECT rowid FROM chat_log ORDER BY timestamp DESC LIMIT ?)').run(CHAT_MAX_LDB);
  })();
}

// ── Music library ─────────────────────────────────────────────────────────────
// Playlists and the sound files they reference. The audio itself is a file under
// uploads/sounds/ and travels in the media archive, like every image does.
function exportMusic() { return { playlists: _selectAll('playlists'), soundFiles: _selectAll('sound_files') }; }

function importMusic({ playlists, soundFiles } = {}) {
  const getPl   = db.prepare('SELECT name FROM playlists WHERE id = ?');
  const rekeyPl = db.prepare('UPDATE playlists SET id = ?, name = ? WHERE id = ?');
  db.transaction(() => {
    // Sound files are content-addressed by id; a duplicate is the same file.
    _insertRaw('sound_files', soundFiles);
    for (const r of (playlists || [])) {
      if (!r || !r.id) continue;
      const ex = getPl.get(r.id);
      if (ex) rekeyPl.run(crypto.randomUUID(), _oldName(ex.name || ''), r.id);
      // A playlist's track list is its own `sounds` column (a JSON array of
      // sound ids), so _insertRaw carries it with the rest of the row.
      _insertRaw('playlists', [r]);
    }
  })();
}

// Waiting screens ("park pages") — the image a parked table shows the players.
// Merges like every other selective import: a colliding id keeps the existing
// row under an "_old" name rather than overwriting it.
function importWaitingScreens(screens) {
  const getScreen   = db.prepare('SELECT name FROM waiting_screens WHERE id = ?');
  const rekeyScreen = db.prepare('UPDATE waiting_screens SET id = ?, name = ? WHERE id = ?');
  const ins = db.prepare('INSERT OR IGNORE INTO waiting_screens (id, name, caption, imageUrl, imageThumb, imageMedium, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)');
  db.transaction(() => {
    for (const r of (screens || [])) {
      if (!r || !r.id) continue;
      const ex = getScreen.get(r.id);
      if (ex) rekeyScreen.run(crypto.randomUUID(), _oldName(ex.name), r.id);
      ins.run(r.id, r.name || '', r.caption || '', r.imageUrl || '', r.imageThumb || '', r.imageMedium || '',
        r.createdAt || new Date().toISOString());
    }
  })();
}

/**
 * Backup restore of scenes (v389). Like waiting screens, a scene already here
 * with the same id is kept, renamed "… _old", and the backup's goes in beside it.
 */
function importScenes(rows) {
  const get = db.prepare('SELECT name FROM scenes WHERE id = ?');
  const rekey = db.prepare('UPDATE scenes SET id = ?, name = ? WHERE id = ?');
  db.transaction(() => {
    for (const r of (rows || [])) {
      if (!r || !r.id) continue;
      const ex = get.get(r.id);
      if (ex) rekey.run(crypto.randomUUID(), _oldName(ex.name || ''), r.id);
      const f = {};
      for (const k of SCENE_FIELDS) if (r[k] !== undefined && r[k] !== null) f[k] = r[k];
      createScene(String(r.id), { ...f, createdAt: r.createdAt });
    }
  })();
}

// ── Scenes (v387) ────────────────────────────────────────────────────────────
// What the table switches to in one go: a prepared map, music, a waiting
// screen (server/routes/scenes.js, lib/scenes.js).
const SCENE_FIELDS = ['name', 'sortOrder', 'preparedMapId', 'musicMode', 'playlistId', 'trackIndex',
  'waitingMode', 'waitingScreenId', 'waitingThen', 'activatedAt'];
function listScenes() {
  return db.prepare('SELECT * FROM scenes ORDER BY sortOrder ASC, createdAt ASC').all();
}
function getScene(id) {
  return db.prepare('SELECT * FROM scenes WHERE id = ?').get(id) || null;
}
function createScene(id, fields) {
  const f = { sortOrder: 0, ...fields };
  const cols = SCENE_FIELDS.filter(k => f[k] !== undefined);
  db.prepare(`INSERT INTO scenes (id, ${cols.map(c => `"${c}"`).join(', ')}, createdAt) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)`)
    .run(id, ...cols.map(c => f[c]), f.createdAt || new Date().toISOString());
}
function updateScene(id, fields) {
  const keys = Object.keys(fields || {}).filter(k => SCENE_FIELDS.includes(k));
  if (!keys.length) return;
  db.prepare(`UPDATE scenes SET ${keys.map(k => `"${k}" = ?`).join(', ')} WHERE id = ?`).run(...keys.map(k => fields[k]), id);
}
function deleteScene(id) {
  db.prepare('DELETE FROM scenes WHERE id = ?').run(id);
}
/** ids in their new order; scenes not listed keep their place after them. */
function reorderScenes(ids) {
  const st = db.prepare('UPDATE scenes SET sortOrder = ? WHERE id = ?');
  db.transaction(() => { (ids || []).forEach((id, i) => st.run(i, String(id))); })();
}

// ── Waiting Screens ───────────────────────────────────────────────────────────
function listWaitingScreens() {
  return db.prepare('SELECT * FROM waiting_screens ORDER BY createdAt DESC').all();
}
function getWaitingScreen(id) {
  return db.prepare('SELECT * FROM waiting_screens WHERE id = ?').get(id) || null;
}
function createWaitingScreen(id, fields) {
  db.prepare('INSERT INTO waiting_screens (id, name, caption, imageUrl, imageThumb, imageMedium, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.caption || '', fields.imageUrl || '',
         fields.imageThumb || '', fields.imageMedium || '',
         fields.createdAt || new Date().toISOString());
}
function updateWaitingScreen(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const sets = Object.keys(fields).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE waiting_screens SET ${sets} WHERE id = ?`).run(...Object.values(fields), id);
}
function deleteWaitingScreen(id) {
  db.prepare('DELETE FROM waiting_screens WHERE id = ?').run(id);
}

// ── Prepared Maps ─────────────────────────────────────────────────────────────
function listPreparedMaps() {
  return db.prepare('SELECT * FROM prepared_maps ORDER BY createdAt DESC').all();
}
function getPreparedMap(id) {
  return db.prepare('SELECT * FROM prepared_maps WHERE id = ?').get(id) || null;
}
function createPreparedMap(id, fields) {
  db.prepare('INSERT INTO prepared_maps (id, name, cellSize, offsetX, offsetY, mapWidth, mapHeight, fogRegions, hiddenItems, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.cellSize || 50, fields.offsetX || 0, fields.offsetY || 0, fields.mapWidth || 0, fields.mapHeight || 0, fields.fogRegions || '[]', fields.hiddenItems || '[]', fields.createdAt || new Date().toISOString());
}
function updatePreparedMap(id, fields) {
  if (!fields || Object.keys(fields).length === 0) return;
  const sets = Object.keys(fields).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE prepared_maps SET ${sets} WHERE id = ?`).run(...Object.values(fields), id);
}
function deletePreparedMap(id) {
  db.prepare('DELETE FROM prepared_maps WHERE id = ?').run(id);
}

// ── Events (legacy) ───────────────────────────────────────────────────────────
function getEventsData() {
  const r = db.prepare('SELECT dataJson FROM events_state WHERE id = ?').get(EVENTS_ID);
  try { return JSON.parse(r?.dataJson || '{}'); } catch { return {}; }
}
function saveEventsData(data) {
  db.prepare('INSERT OR REPLACE INTO events_state (id, dataJson) VALUES (?, ?)').run(EVENTS_ID, JSON.stringify(data));
}

// ── Calendar ──────────────────────────────────────────────────────────────────
function _calRow(r) {
  let media = [];
  try { media = JSON.parse(r.media_json || '[]'); } catch {}
  return {
    id: r.id, title: r.title, description: r.description || '',
    frYear: r.fr_year, frMonth: r.fr_month, frDay: r.fr_day,
    frFestival: r.fr_festival || '', isPublic: !!r.is_public,
    eventType: r.event_type, createdAt: r.created_at,
    authorCharId: r.author_char_id || '', authorName: r.author_name || '',
    media: Array.isArray(media) ? media : [],
  };
}

function getCalendarState() {
  const r = db.prepare('SELECT * FROM calendar_state WHERE id = ?').get(CAL_STATE_ID);
  if (!r) return { frYear: 1492, frMonth: 1, frDay: 1, frFestival: '' };
  return { frYear: r.fr_year, frMonth: r.fr_month, frDay: r.fr_day, frFestival: r.fr_festival || '' };
}

function saveCalendarState(s) {
  db.prepare('INSERT OR REPLACE INTO calendar_state (id, fr_year, fr_month, fr_day, fr_festival) VALUES (?,?,?,?,?)')
    .run(CAL_STATE_ID, s.frYear, s.frMonth ?? null, s.frDay ?? null, s.frFestival || '');
}

// ── Weather ───────────────────────────────────────────────────────────────────
const WEATHER_CFG_ID = 'singleton';

function getWeatherConfig() {
  const r = db.prepare('SELECT * FROM weather_config WHERE id = ?').get(WEATHER_CFG_ID);
  return {
    sessionNormal: r ? r.session_normal : 60,
    level1Min: r && r.level1_min != null ? r.level1_min : 15,
    level2Min: r && r.level2_min != null ? r.level2_min : 18,
  };
}

// Partial update — only overwrites the fields provided (others keep their
// current value), so saving Session Normal alone does not reset the thresholds.
function saveWeatherConfig(cfg) {
  const cur = getWeatherConfig();
  const sessionNormal = cfg.sessionNormal != null ? (parseInt(cfg.sessionNormal) || 60) : cur.sessionNormal;
  const level1Min = cfg.level1Min != null ? parseInt(cfg.level1Min) : cur.level1Min;
  const level2Min = cfg.level2Min != null ? parseInt(cfg.level2Min) : cur.level2Min;
  db.prepare('INSERT OR REPLACE INTO weather_config (id, session_normal, level1_min, level2_min) VALUES (?,?,?,?)')
    .run(WEATHER_CFG_ID, sessionNormal, level1Min, level2Min);
}

function _weatherRow(r) {
  if (!r) return null;
  let tempDice = [];
  try { tempDice = JSON.parse(r.temp_dice || '[]'); } catch {}
  return {
    id: r.id,
    frYear: r.fr_year, frMonth: r.fr_month, frDay: r.fr_day, frFestival: r.fr_festival || '',
    dateLabel: r.date_label || '',
    sessionNormal: r.session_normal,
    temperature: { roll: r.temp_roll, level: r.temp_level, dice: tempDice, value: r.temperature },
    wind: { roll: r.wind_roll, level: r.wind_level, value: r.wind },
    precipitation: { roll: r.precip_roll, level: r.precip_level, value: r.precipitation },
    createdAt: r.created_at,
  };
}

function listWeatherLog() {
  return db.prepare('SELECT * FROM weather_log ORDER BY created_at DESC').all().map(_weatherRow);
}

function getWeatherForDate(id) {
  return _weatherRow(db.prepare('SELECT * FROM weather_log WHERE id = ?').get(id));
}

// Insert or overwrite the weather for a given date key (e.entry.id).
function saveWeatherEntry(e) {
  db.prepare(`INSERT OR REPLACE INTO weather_log
    (id, fr_year, fr_month, fr_day, fr_festival, date_label, session_normal,
     temp_roll, temp_level, temp_dice, temperature,
     wind_roll, wind_level, wind,
     precip_roll, precip_level, precipitation, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))`)
    .run(
      e.id, e.frYear, e.frMonth ?? null, e.frDay ?? null, e.frFestival || '', e.dateLabel || '', e.sessionNormal,
      e.temperature.roll, e.temperature.level, JSON.stringify(e.temperature.dice || []), e.temperature.value,
      e.wind.roll, e.wind.level, e.wind.value,
      e.precipitation.roll, e.precipitation.level, e.precipitation.value
    );
  return getWeatherForDate(e.id);
}

function deleteWeatherEntry(id) {
  db.prepare('DELETE FROM weather_log WHERE id = ?').run(id);
}

const _CAL_ORDER = 'ORDER BY fr_year, fr_month NULLS LAST, fr_day NULLS LAST';
function listCalendarEvents({ isDM = false, charId = '' } = {}) {
  // DM sees everything. Otherwise a viewer sees public events plus their own
  // (private journals authored by their character). An empty charId must never
  // match author_char_id='' (those are DM-only events), so use a public-only
  // query in that case.
  if (isDM) {
    return db.prepare(`SELECT * FROM calendar_events ${_CAL_ORDER}`).all().map(_calRow);
  }
  if (!charId) {
    return db.prepare(`SELECT * FROM calendar_events WHERE is_public = 1 ${_CAL_ORDER}`).all().map(_calRow);
  }
  return db.prepare(`SELECT * FROM calendar_events WHERE is_public = 1 OR author_char_id = ? ${_CAL_ORDER}`)
    .all(charId).map(_calRow);
}

function getCalendarEvent(id) {
  const r = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(id);
  return r ? _calRow(r) : null;
}

function createCalendarEvent(ev) {
  db.prepare('INSERT INTO calendar_events (id,title,description,fr_year,fr_month,fr_day,fr_festival,is_public,event_type,author_char_id,author_name,media_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(ev.id, ev.title, ev.description || '', ev.frYear, ev.frMonth ?? null, ev.frDay ?? null, ev.frFestival || '', ev.isPublic ? 1 : 0, ev.eventType || 'event', ev.authorCharId || '', ev.authorName || '', JSON.stringify(ev.media || []));
}

function updateCalendarEvent(id, ev) {
  db.prepare('UPDATE calendar_events SET title=?,description=?,fr_year=?,fr_month=?,fr_day=?,fr_festival=?,is_public=?,event_type=?,author_char_id=?,author_name=?,media_json=? WHERE id=?')
    .run(ev.title, ev.description || '', ev.frYear, ev.frMonth ?? null, ev.frDay ?? null, ev.frFestival || '', ev.isPublic ? 1 : 0, ev.eventType || 'event', ev.authorCharId || '', ev.authorName || '', JSON.stringify(ev.media || []), id);
}

function deleteCalendarEvent(id) {
  db.prepare('DELETE FROM calendar_events WHERE id = ?').run(id);
}

// ── Sound Files ───────────────────────────────────────────────────────────────
function listSoundFiles() {
  return db.prepare('SELECT * FROM sound_files ORDER BY created_at DESC').all()
    .map(r => ({ ...r, tags: (() => { try { return JSON.parse(r.tags); } catch { return []; } })() }));
}
function getSoundFile(id) {
  const r = db.prepare('SELECT * FROM sound_files WHERE id = ?').get(id);
  if (!r) return null;
  return { ...r, tags: (() => { try { return JSON.parse(r.tags); } catch { return []; } })() };
}
function createSoundFile(id, fields) {
  db.prepare('INSERT INTO sound_files (id, name, url, mime_type, tags, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.url || '', fields.mime_type || '', JSON.stringify(fields.tags || []), fields.created_at || new Date().toISOString());
}
function deleteSoundFile(id) {
  db.prepare('DELETE FROM sound_files WHERE id = ?').run(id);
}
function updateSoundFile(id, fields) {
  const allowed = { name: 'name' };
  const cols = Object.keys(fields).filter(k => allowed[k]);
  if (!cols.length) return;
  db.prepare(`UPDATE sound_files SET ${cols.map(k => k + ' = ?').join(', ')} WHERE id = ?`)
    .run(...cols.map(k => fields[k]), id);
}

// ── Playlists ─────────────────────────────────────────────────────────────────
function _playlistRow(r) {
  return {
    ...r,
    tags:   (() => { try { return JSON.parse(r.tags   || '[]'); } catch { return []; } })(),
    sounds: (() => { try { return JSON.parse(r.sounds || '[]'); } catch { return []; } })(),
  };
}
function listPlaylists() {
  return db.prepare('SELECT * FROM playlists ORDER BY created_at').all().map(_playlistRow);
}
function getPlaylist(id) {
  const r = db.prepare('SELECT * FROM playlists WHERE id = ?').get(id);
  return r ? _playlistRow(r) : null;
}
function createPlaylist(id, fields) {
  db.prepare('INSERT INTO playlists (id, name, type, tags, map_name, sounds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, fields.name || '', fields.type || 'generic', JSON.stringify(fields.tags || []), fields.map_name || '', JSON.stringify(fields.sounds || []), fields.created_at || new Date().toISOString());
}
function updatePlaylist(id, fields) {
  const mapped = { ...fields };
  if ('tags'   in mapped) mapped.tags   = JSON.stringify(mapped.tags   || []);
  if ('sounds' in mapped) mapped.sounds = JSON.stringify(mapped.sounds || []);
  const sets = Object.keys(mapped).map(k => `"${k}" = ?`).join(', ');
  if (!sets) return;
  db.prepare(`UPDATE playlists SET ${sets} WHERE id = ?`).run(...Object.values(mapped), id);
}
function deletePlaylist(id) {
  db.prepare('DELETE FROM playlists WHERE id = ?').run(id);
}
function getSoundsForPlaylist(playlistId) {
  const pl = getPlaylist(playlistId);
  if (!pl) return [];
  const soundIds = pl.sounds || [];
  if (!soundIds.length) return [];
  const allSounds = listSoundFiles();
  return soundIds.map(id => allSounds.find(s => s.id === id)).filter(Boolean);
}

// ── Handouts ──────────────────────────────────────────────────────────────────
// Row shape is returned raw; the routes decide what a given viewer may see.
function listHandouts() {
  return db.prepare('SELECT * FROM handouts ORDER BY createdAt DESC').all();
}
function getHandout(id) {
  return db.prepare('SELECT * FROM handouts WHERE id = ?').get(id) || null;
}
const HANDOUT_COLS = [
  'title', 'tag', 'promptText',
  'successText', 'successImageUrl', 'successImageThumb', 'successImageMedium',
  'failText', 'failImageUrl', 'failImageThumb', 'failImageMedium',
  'checkSkill', 'checkDc',
];
function createHandout(id, fields = {}) {
  const cols = ['id', ...HANDOUT_COLS, 'createdAt'];
  const vals = [
    id,
    fields.title ?? '', fields.tag ?? '', fields.promptText ?? '',
    fields.successText ?? '', fields.successImageUrl ?? '', fields.successImageThumb ?? '', fields.successImageMedium ?? '',
    fields.failText ?? '', fields.failImageUrl ?? '', fields.failImageThumb ?? '', fields.failImageMedium ?? '',
    fields.checkSkill ?? -1, fields.checkDc ?? 0,
    fields.createdAt || new Date().toISOString(),
  ];
  db.prepare(`INSERT INTO handouts (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...vals);
  return getHandout(id);
}
function updateHandout(id, fields = {}) {
  const patch = {};
  for (const k of HANDOUT_COLS) if (fields[k] !== undefined) patch[k] = fields[k];
  if (!Object.keys(patch).length) return getHandout(id);
  const sets = Object.keys(patch).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE handouts SET ${sets} WHERE id = ?`).run(...Object.values(patch), id);
  return getHandout(id);
}
function deleteHandout(id) {
  db.prepare('DELETE FROM handout_recipients WHERE handoutId = ?').run(id);
  db.prepare('DELETE FROM handouts WHERE id = ?').run(id);
}

function listHandoutRecipients(handoutId) {
  return db.prepare('SELECT * FROM handout_recipients WHERE handoutId = ? ORDER BY createdAt').all(handoutId);
}
function listHandoutsForChar(charId) {
  // The player's view: every handout they hold, newest first, with their own row.
  return db.prepare(`
    SELECT h.*, r.id AS recipientId, r.charId, r.rollTotal, r.rollDetail, r.rolledAt, r.outcome, r.seenAt
    FROM handout_recipients r JOIN handouts h ON h.id = r.handoutId
    WHERE r.charId = ? ORDER BY h.createdAt DESC
  `).all(charId);
}
function getHandoutRecipient(handoutId, charId) {
  return db.prepare('SELECT * FROM handout_recipients WHERE handoutId = ? AND charId = ?').get(handoutId, charId) || null;
}
/** Idempotent: handing the same handout to the same character twice is a no-op. */
function addHandoutRecipient(id, handoutId, charId, outcome = 'pending') {
  db.prepare(`INSERT OR IGNORE INTO handout_recipients (id, handoutId, charId, outcome, createdAt)
              VALUES (?, ?, ?, ?, ?)`).run(id, handoutId, charId, outcome, new Date().toISOString());
  return getHandoutRecipient(handoutId, charId);
}
const RECIPIENT_COLS = new Set(['rollTotal', 'rollDetail', 'rolledAt', 'outcome', 'seenAt']);
function updateHandoutRecipient(handoutId, charId, fields = {}) {
  const patch = {};
  for (const [k, v] of Object.entries(fields)) if (RECIPIENT_COLS.has(k)) patch[k] = v;
  if (!Object.keys(patch).length) return getHandoutRecipient(handoutId, charId);
  const sets = Object.keys(patch).map(k => `"${k}" = ?`).join(', ');
  db.prepare(`UPDATE handout_recipients SET ${sets} WHERE handoutId = ? AND charId = ?`)
    .run(...Object.values(patch), handoutId, charId);
  return getHandoutRecipient(handoutId, charId);
}
function removeHandoutRecipient(handoutId, charId) {
  db.prepare('DELETE FROM handout_recipients WHERE handoutId = ? AND charId = ?').run(handoutId, charId);
}
function clearHandoutRecipients(handoutId) {
  db.prepare('DELETE FROM handout_recipients WHERE handoutId = ?').run(handoutId);
}

// ── Full export (for backup) ──────────────────────────────────────────────────
function exportAll() {
  return {
    characters: db.prepare('SELECT * FROM characters').all(),
    media: db.prepare('SELECT * FROM char_media').all().map(r => ({ ...r, isPortrait: !!r.isPortrait })),
    shopConfig: db.prepare('SELECT * FROM shop_config').all(),
    shopItems: db.prepare('SELECT * FROM shop_items').all().map(r => ({ ...r, requiresAttunement: !!r.requiresAttunement })),
    purchaseLogs: db.prepare('SELECT * FROM purchase_logs').all(),
    lootItems: listLootItems(),
    lootLogs: db.prepare('SELECT * FROM loot_logs').all(),
    monsters: db.prepare('SELECT * FROM monsters').all(),
    initiativeEntries: db.prepare('SELECT * FROM initiative_entries').all(),
    initiativeState: db.prepare('SELECT * FROM initiative_state').all(),
    tableTokens: listTableTokens(),
    tableState: db.prepare('SELECT * FROM table_state').all(),
    chatLog: listChatLog(),
    preparedMaps: listPreparedMaps(),
  };
}


  // ── The campaign's data API ────────────────────────────────────────────────
  return {
    _db: db,
    _file: dbFile,
    close() { try { db.close(); } catch {} },
    listCharacters, getCharacter, createCharacter, updateCharacter, deleteCharacter, getLinkedTokens,
    listMedia, getMediaById, createMedia, setPortrait, deleteMedia, getShopConfig,
    setShopConfig, listShopItems, getShopItem, createShopItem, bulkUpdateShopTag, updateShopItem,
    deleteShopItem, listPurchaseLogs, createPurchaseLog, listLootItems, getLootItem, getLootItemsByIds,
    createLootItem, updateLootItem, bulkUpdateLootTag, deleteLootItem, bulkDeleteLootItems, listLootLogs,
    createLootLog, listClaimedItemIds,
    createNotification, addNotificationRecipient, listNotificationsFor, unreadNotificationCount,
    markNotificationSeen, markAllNotificationsSeen, clearNotificationsFor, pruneNotifications,
    unreadNotificationCountByPriority, markFeedNotificationsSeen,
    findRecentNotification, bumpNotification, resetNotificationSeen, listNotificationRecipients,
    listTreasuryRequests, listTreasuryRequestsForItem, listTreasuryRequestsForChar,
    getTreasuryRequest, getPendingTreasuryRequest, createTreasuryRequest, updateTreasuryRequest,
    deleteTreasuryRequest, declinePendingTreasuryRequests,
    listTreasuryItems, listTreasuryItemsByMode, getTreasuryItem, getTreasuryItemsByIds,
    createTreasuryItem, updateTreasuryItem, deleteTreasuryItem, bulkUpdateTreasuryTag, bulkUpdateTreasuryMode, bulkDeleteTreasuryItems,
    listTreasuryPiles, upsertTreasuryPile, renameTreasuryPile, deleteTreasuryPile, importTreasuryPiles, foldShopSaleTags,
    bulkCreateTreasuryItems, listMonsters, getMonster, createMonster, updateMonster, deleteMonster,
    listInitEntries, getInitEntry, getInitEntryByCharId, createInitEntry, updateInitEntry, deleteInitEntry,
    listOrphanMonsterInitEntries, clearInitEntries, getInitState, setInitState, listDrawings, addDrawing,
    snapshotRows, restoreRows,
    updateDrawing, deleteDrawing, clearDrawings, getTableState, updateTableState, listTableTokens,
    getTableToken, getTableTokensByInitId, getMovedTableTokens, createTableToken, updateTableToken, deleteTableToken,
    clearTableTokens, listChatLog, appendChatLog, deleteChatMessage, clearChatLog, importAll,
    importCharacters, importMonsters, importTreasury, importShop, importLoot, importMaps, importWaitingScreens, importScenes,
    exportHandouts, importHandouts, exportEvents, importEvents,
    exportTreasuryRequests, importTreasuryRequests, exportChatLog, importChatLog,
    exportMusic, importMusic,
    listScenes, getScene, createScene, updateScene, deleteScene, reorderScenes,
    listWaitingScreens, getWaitingScreen, createWaitingScreen, updateWaitingScreen, deleteWaitingScreen,
    listPreparedMaps, getPreparedMap, createPreparedMap, updatePreparedMap, deletePreparedMap, getEventsData,
    saveEventsData, getCalendarState, saveCalendarState, getWeatherConfig, saveWeatherConfig, listWeatherLog,
    getWeatherForDate, saveWeatherEntry, deleteWeatherEntry, listCalendarEvents, getCalendarEvent, createCalendarEvent,
    updateCalendarEvent, deleteCalendarEvent, listSoundFiles, getSoundFile, createSoundFile, deleteSoundFile,
    updateSoundFile, listPlaylists, getPlaylist, createPlaylist, updatePlaylist, deletePlaylist,
    getSoundsForPlaylist, exportAll, SHOP_MAX_ACTIVE_TAGS, normalizeShopTags, lootRowToTreasury, shopRowToTreasury,
    officialMonsterId, searchOfficialMonsters, listOfficialBooks, upsertOfficialMonsters, deleteOfficialBook, listLinkedOfficialMonsters, listOfficialMonsters,
    bookItemId, searchBookItems, getBookItem, listBookItemBooks, upsertBookItems, deleteBookItemBook,
    upsertClassFeatures, findClassFeaturesByKeys, getClassFeature, listClassFeatureBooks, deleteClassFeatureBook,
    listSpells, getSpell, findSpell, findSpellsByName, createSpell, updateSpell, deleteSpells, deleteSpellBook, exportSpells, importSpells,
    listHandouts, getHandout, createHandout, updateHandout, deleteHandout,
    listHandoutRecipients, listHandoutsForChar, getHandoutRecipient, addHandoutRecipient,
    updateHandoutRecipient, removeHandoutRecipient, clearHandoutRecipients,
  };
}
