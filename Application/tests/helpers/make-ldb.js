// Written by Irmak Hakman — 2026-12-12 18:15
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * In-memory SQLite ldb factory for tests.
 * Mirrors the shape of db/localdb.js but uses :memory: — no disk state.
 * Only implements the functions actually used by initiative + table routes.
 */
import Database from 'better-sqlite3';

const INIT_STATE_ID  = 'c8a04a12-4372-4c78-9abc-def012345601';
const TABLE_STATE_ID = 'c8a04a12-4372-4c78-9abc-def012345601';
const SHOP_CONFIG_ID = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

export function makeLdb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY, name TEXT DEFAULT '', dataJson TEXT DEFAULT '{}',
      charType TEXT DEFAULT 'pc', passwordHash TEXT DEFAULT '',
      createdAt TEXT DEFAULT (datetime('now'))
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
      linkedId TEXT DEFAULT '', assignedCharId TEXT DEFAULT '',
      x INTEGER DEFAULT 0, y INTEGER DEFAULT 0,
      color TEXT DEFAULT '#888888', hpCurrent INTEGER DEFAULT 0, hpMax INTEGER DEFAULT 0,
      hpTemp INTEGER DEFAULT 0, speed INTEGER DEFAULT 30, movedFt INTEGER DEFAULT 0,
      initiativeId TEXT DEFAULT '', visible INTEGER DEFAULT 1,
      tokenSize INTEGER DEFAULT 1, portrait TEXT, portraitThumb TEXT, customPortrait INTEGER DEFAULT 0,
      label TEXT DEFAULT '', conditions TEXT DEFAULT '[]', ac INTEGER, companion TEXT DEFAULT '',
      condTimers TEXT DEFAULT '{}', concentration TEXT DEFAULT '', concChecks TEXT DEFAULT '[]', turnUse TEXT DEFAULT '{}',
      createdAt TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS table_state (
      id TEXT PRIMARY KEY, cellSize INTEGER DEFAULT 50, offsetX INTEGER DEFAULT 0,
      offsetY INTEGER DEFAULT 0, mapWidth INTEGER DEFAULT 0, mapHeight INTEGER DEFAULT 0,
      hasMap INTEGER DEFAULT 0, fogRegions TEXT DEFAULT '[]', hiddenItems TEXT DEFAULT '[]',
      waitingScreenId TEXT DEFAULT '', mapNotes TEXT DEFAULT '[]', waitingUntil TEXT DEFAULT ''
    );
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
    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', description TEXT DEFAULT '',
      fr_year INTEGER NOT NULL DEFAULT 1492, fr_month INTEGER, fr_day INTEGER,
      fr_festival TEXT DEFAULT '', is_public INTEGER NOT NULL DEFAULT 0,
      event_type TEXT DEFAULT 'event',
      author_char_id TEXT DEFAULT '', author_name TEXT DEFAULT '', media_json TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS weather_config (
      id TEXT PRIMARY KEY, session_normal INTEGER DEFAULT 60,
      level1_min INTEGER DEFAULT 15, level2_min INTEGER DEFAULT 18
    );
    CREATE TABLE IF NOT EXISTS shop_config (
      id TEXT PRIMARY KEY, isOpen INTEGER DEFAULT 1,
      activeTag TEXT DEFAULT '', activeTags TEXT DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS monsters (
      id TEXT PRIMARY KEY, name TEXT DEFAULT '', cr TEXT DEFAULT '?',
      dataJson TEXT DEFAULT '{}', createdAt TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS loot_items (
      id TEXT PRIMARY KEY, name TEXT DEFAULT '', description TEXT DEFAULT '',
      visible INTEGER DEFAULT 0, descVisible INTEGER DEFAULT 0,
      tag TEXT DEFAULT '', createdAt TEXT DEFAULT (datetime('now'))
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
      createdAt TEXT DEFAULT (datetime('now')),
      unidName TEXT DEFAULT '', charges INTEGER DEFAULT 0, chargesRecharge TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS loot_logs (
      id TEXT PRIMARY KEY, charId TEXT NOT NULL DEFAULT '', charName TEXT DEFAULT '',
      itemName TEXT DEFAULT '', itemId TEXT DEFAULT '', claimedAt TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS purchase_logs (
      id TEXT PRIMARY KEY, charId TEXT NOT NULL DEFAULT '', charName TEXT DEFAULT '',
      itemName TEXT DEFAULT '', itemId TEXT DEFAULT '', qty INTEGER DEFAULT 1,
      totalCp INTEGER DEFAULT 0, purchasedAt TEXT DEFAULT (datetime('now'))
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
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, kind TEXT DEFAULT '', priority TEXT DEFAULT 'feed',
      title TEXT DEFAULT '', body TEXT DEFAULT '', dataJson TEXT DEFAULT '{}',
      actorName TEXT DEFAULT '', count INTEGER DEFAULT 1,
      createdAt TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS notification_recipients (
      id TEXT PRIMARY KEY, notificationId TEXT NOT NULL DEFAULT '',
      recipient TEXT NOT NULL DEFAULT '', seenAt TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS treasury_requests (
      id TEXT PRIMARY KEY, itemId TEXT NOT NULL DEFAULT '',
      charId TEXT NOT NULL DEFAULT '', charName TEXT DEFAULT '',
      status TEXT DEFAULT 'pending',
      requestedAt TEXT DEFAULT (datetime('now')), decidedAt TEXT DEFAULT ''
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_treasury_req_pending
      ON treasury_requests(itemId, charId) WHERE status = 'pending';
    CREATE TABLE IF NOT EXISTS treasury_piles (
      tag TEXT PRIMARY KEY, note TEXT DEFAULT '', createdAt TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sound_files (
      id TEXT PRIMARY KEY, name TEXT DEFAULT '', url TEXT DEFAULT '',
      mime_type TEXT DEFAULT '', tags TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY, name TEXT DEFAULT '', type TEXT DEFAULT 'generic',
      tags TEXT DEFAULT '[]', map_name TEXT DEFAULT '', sounds TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Singleton rows
  db.prepare("INSERT OR IGNORE INTO initiative_state (id, currentId) VALUES (?, '')").run(INIT_STATE_ID);
  db.prepare('INSERT OR IGNORE INTO table_state (id) VALUES (?)').run(TABLE_STATE_ID);
  db.prepare('INSERT OR IGNORE INTO shop_config (id, isOpen, activeTag) VALUES (?, 1, ?)').run(SHOP_CONFIG_ID, '');

  // ── helpers ────────────────────────────────────────────────────────────────
  function normTok(r) {
    return r ? { ...r, visible: !!r.visible } : null;
  }

  function dynUpdate(table, id, fields, idCol = 'id') {
    if (!fields || Object.keys(fields).length === 0) return;
    const sets = Object.keys(fields).map(k => `"${k}" = ?`).join(', ');
    db.prepare(`UPDATE ${table} SET ${sets} WHERE ${idCol} = ?`).run(...Object.values(fields), id);
  }

  // ── characters ─────────────────────────────────────────────────────────────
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
    dynUpdate('characters', id, fields);
  }
  function deleteCharacter(id) {
    db.prepare('DELETE FROM characters WHERE id = ?').run(id);
  }
  function getLinkedTokens(charId) {
    return db.prepare('SELECT * FROM table_tokens WHERE linkedId = ?').all(charId).map(normTok);
  }
  // ── media (in memory: a character's pictures and which one is its portrait) ─
  const media = new Map();
  function listMedia(charId) { return [...media.values()].filter(m => m.charId === charId).map(m => ({ ...m })); }
  function createMedia(id, fields) { media.set(id, { id, ...fields, isPortrait: !!fields.isPortrait }); }
  function setPortrait(charId, mediaId) {
    for (const m of media.values()) if (m.charId === charId) m.isPortrait = m.id === mediaId;
  }
  function getMediaById(id) { const m = media.get(id); return m ? { ...m } : null; }
  function deleteMedia(id) { media.delete(id); }

  // ── initiative ─────────────────────────────────────────────────────────────
  function listInitEntries() {
    return db.prepare('SELECT * FROM initiative_entries ORDER BY roll DESC, createdAt ASC').all();
  }
  function getInitEntry(id) {
    return db.prepare('SELECT * FROM initiative_entries WHERE id = ?').get(id) || null;
  }
  function createInitEntry(id, fields) {
    db.prepare('INSERT INTO initiative_entries (id, name, roll, charId, monsterId, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, fields.name || '', fields.roll || 0, fields.charId || '', fields.monsterId || '', fields.createdAt || new Date().toISOString());
  }
  function updateInitEntry(id, fields) {
    dynUpdate('initiative_entries', id, fields);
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
    return db.prepare('SELECT * FROM initiative_state WHERE id = ?').get(INIT_STATE_ID)
      || { id: INIT_STATE_ID, currentId: '' };
  }
  function setInitState(currentId) {
    db.prepare('UPDATE initiative_state SET currentId = ? WHERE id = ?').run(currentId || '', INIT_STATE_ID);
  }
  function getInitEntry_byCharId(charId) {
    return db.prepare('SELECT * FROM initiative_entries WHERE charId = ?').get(charId) || null;
  }
  function getInitEntryByCharId(charId) {
    if (!charId) return null;
    return db.prepare("SELECT * FROM initiative_entries WHERE charId = ? AND charId != '' LIMIT 1").get(String(charId)) || null;
  }

  // ── Undo of deletes (v384) ───────────────────────────────────────────────────
  // A delete keeps the raw rows it removes; its undo puts them back exactly, same
  // id and every column, so whatever pointed at them points at them again.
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
    // Prepared maps are kept in an array here, not a table.
    if (table === 'prepared_maps') return (ids || []).map(id => _preparedMaps.find(m => m.id === String(id))).filter(Boolean).map(m => ({ ...m }));
    const st = db.prepare(`SELECT * FROM ${table} WHERE id = ?`);
    return (ids || []).map(id => st.get(String(id))).filter(Boolean);
  }
  /** Rows already back (a second undo) are left alone. Returns how many came back. */
  function restoreRows(table, rows) {
    if (!UNDO_TABLES.has(table)) throw new Error('restoreRows: not an undoable table: ' + table);
    if (table === 'prepared_maps') {
      let k = 0;
      for (const r of rows || []) if (!_preparedMaps.some(m => m.id === r.id)) { _preparedMaps.push({ ...r }); k++; }
      return k;
    }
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

  // ── table state ────────────────────────────────────────────────────────────
  function getTableState() {
    return db.prepare('SELECT * FROM table_state WHERE id = ?').get(TABLE_STATE_ID)
      || { id: TABLE_STATE_ID, cellSize: 50, offsetX: 0, offsetY: 0, mapWidth: 0, mapHeight: 0, hasMap: 0, waitingScreenId: '', waitingUntil: '' };
  }
  function updateTableState(fields) {
    const mapped = { ...fields };
    if ('hasMap' in mapped) mapped.hasMap = mapped.hasMap ? 1 : 0;
    dynUpdate('table_state', TABLE_STATE_ID, mapped);
  }

  /**
   * Backup restore of scenes (v389). Like waiting screens, a scene already here
   * with the same id is kept, renamed "… _old", and the backup's goes in beside it.
   */
  const _oldName = (name) => (name.endsWith(' _old') ? name : name + ' _old');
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

  // ── waiting screens ────────────────────────────────────────────────────────
  function listWaitingScreens() {
    return db.prepare('SELECT * FROM waiting_screens ORDER BY createdAt DESC').all();
  }
  function getWaitingScreen(id) {
    return db.prepare('SELECT * FROM waiting_screens WHERE id = ?').get(id) || null;
  }
  function createWaitingScreen(id, f) {
    db.prepare('INSERT INTO waiting_screens (id, name, caption, imageUrl, imageThumb, imageMedium, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, f.name || '', f.caption || '', f.imageUrl || '', f.imageThumb || '', f.imageMedium || '',
           f.createdAt || new Date().toISOString());
  }
  function updateWaitingScreen(id, fields) { dynUpdate('waiting_screens', id, fields); }
  function deleteWaitingScreen(id) {
    db.prepare('DELETE FROM waiting_screens WHERE id = ?').run(id);
  }

  // ── table tokens ───────────────────────────────────────────────────────────
  function listTableTokens() {
    return db.prepare('SELECT * FROM table_tokens ORDER BY createdAt').all().map(normTok);
  }
  function getTableToken(id) {
    return normTok(db.prepare('SELECT * FROM table_tokens WHERE id = ?').get(id));
  }
  function getTableTokensByInitId(initId) {
    return db.prepare('SELECT * FROM table_tokens WHERE initiativeId = ?').all(initId).map(normTok);
  }
  function createTableToken(id, fields) {
    db.prepare(`INSERT INTO table_tokens
      (id, name, type, linkedId, assignedCharId, x, y, color, hpCurrent, hpMax, hpTemp,
       speed, movedFt, initiativeId, visible, tokenSize, portrait, portraitThumb,
       label, conditions, ac, companion, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        id,
        fields.name || '', fields.type || 'custom', fields.linkedId || '', fields.assignedCharId || '',
        fields.x || 0, fields.y || 0, fields.color || '#888888',
        fields.hpCurrent || 0, fields.hpMax || 0, fields.hpTemp || 0,
        fields.speed || 30, fields.movedFt || 0, fields.initiativeId || '',
        fields.visible !== false ? 1 : 0,
        fields.tokenSize || 1, fields.portrait || null, fields.portraitThumb || null,
        fields.label || '', fields.conditions || '[]', fields.ac ?? null, fields.companion || '',
        fields.createdAt || new Date().toISOString()
      );
  }
  function updateTableToken(id, fields) {
    const mapped = { ...fields };
    if ('visible' in mapped) mapped.visible = mapped.visible ? 1 : 0;
    dynUpdate('table_tokens', id, mapped);
  }
  function deleteTableToken(id) {
    db.prepare('DELETE FROM table_tokens WHERE id = ?').run(id);
  }
  function clearTableTokens() {
    db.prepare('DELETE FROM table_tokens').run();
  }

  // ── calendar events (mirror db/localdb.js) ──────────────────────────────────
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
  const _CAL_ORDER = 'ORDER BY fr_year, fr_month NULLS LAST, fr_day NULLS LAST';
  // The campaign's current date — one row in the real database.
  let _calState = { frYear: 1492, frMonth: 1, frDay: 1, frFestival: '' };
  function getCalendarState() { return { ..._calState }; }
  function saveCalendarState(st) {
    _calState = { frYear: st.frYear, frMonth: st.frMonth ?? null, frDay: st.frDay ?? null, frFestival: st.frFestival || '' };
  }

  function listCalendarEvents({ isDM = false, charId = '' } = {}) {
    if (isDM) return db.prepare(`SELECT * FROM calendar_events ${_CAL_ORDER}`).all().map(_calRow);
    if (!charId) return db.prepare(`SELECT * FROM calendar_events WHERE is_public = 1 ${_CAL_ORDER}`).all().map(_calRow);
    return db.prepare(`SELECT * FROM calendar_events WHERE is_public = 1 OR author_char_id = ? ${_CAL_ORDER}`).all(charId).map(_calRow);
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

  // ── treasury (mirror db/localdb.js) ─────────────────────────────────────────
  function _treasuryRow(r) {
    if (!r) return null;
    return { ...r, descVisible: !!r.descVisible, requiresAttunement: !!r.requiresAttunement };
  }
  function getShopConfig() {
    const r = db.prepare('SELECT * FROM shop_config WHERE id = ?').get(SHOP_CONFIG_ID)
      || { id: SHOP_CONFIG_ID, isOpen: 1, activeTag: '', activeTags: '[]' };
    let list = [];
    try { const a = JSON.parse(r.activeTags || '[]'); if (Array.isArray(a)) list = a.filter(Boolean).map(String); } catch {}
    if (list.length === 0 && r.activeTag) list = [r.activeTag];
    return { ...r, activeTags: list, activeTag: list[0] || '' };
  }
  function setShopConfig(isOpen, activeTags = []) {
    const list = Array.isArray(activeTags) ? activeTags : (activeTags ? [activeTags] : []);
    const uniq = [...new Set(list.map(t => String(t).trim().slice(0, 40)).filter(Boolean))].slice(0, 50);
    db.prepare('UPDATE shop_config SET isOpen = ?, activeTag = ?, activeTags = ? WHERE id = ?')
      .run(isOpen ? 1 : 0, uniq[0] || '', JSON.stringify(uniq), SHOP_CONFIG_ID);
  }
  // ── Monsters ────────────────────────────────────────────────────────────────
  function listMonsters() {
    return db.prepare('SELECT * FROM monsters ORDER BY name').all();
  }
  function getMonster(id) {
    return db.prepare('SELECT * FROM monsters WHERE id = ?').get(id) || null;
  }
  function createMonster(id, f) {
    db.prepare('INSERT INTO monsters (id, name, cr, dataJson, createdAt) VALUES (?, ?, ?, ?, ?)')
      .run(id, f.name || '', f.cr || '?', f.dataJson || '{}', f.createdAt || new Date().toISOString());
  }
  function updateMonster(id, f) {
    if (!f || Object.keys(f).length === 0) return;
    const sets = Object.keys(f).map(k => `"${k}" = ?`).join(', ');
    db.prepare(`UPDATE monsters SET ${sets} WHERE id = ?`).run(...Object.values(f), id);
  }
  function deleteMonster(id) {
    db.prepare('DELETE FROM monsters WHERE id = ?').run(id);
  }

  // The retired loot_items table. Present so a test can assert that nothing
  // writes to it any more — imported loot belongs in treasury_items.
  function listLootItems() {
    return db.prepare('SELECT * FROM loot_items ORDER BY createdAt').all();
  }
  function createLootItem(id, f) {
    db.prepare('INSERT INTO loot_items (id, name, description, visible, descVisible, tag, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, f.name || '', f.description || '', f.visible ? 1 : 0, f.descVisible ? 1 : 0, f.tag || '', f.createdAt || new Date().toISOString());
  }

  function listTreasuryItems() {
    return db.prepare('SELECT * FROM treasury_items ORDER BY createdAt').all().map(_treasuryRow);
  }
  function getTreasuryItem(id) {
    return _treasuryRow(db.prepare('SELECT * FROM treasury_items WHERE id = ?').get(id));
  }
  function getTreasuryItemsByIds(ids) {
    if (!ids || ids.length === 0) return [];
    const ph = ids.map(() => '?').join(', ');
    return db.prepare(`SELECT * FROM treasury_items WHERE id IN (${ph})`).all(...ids).map(_treasuryRow);
  }
  function createTreasuryItem(id, f) {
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
        unidName: f.unidName || '', charges: f.charges ?? 0, chargesRecharge: f.chargesRecharge || '',
        name: f.name || '', tag: f.tag || '', mode: f.mode || 'hidden',
        description: f.description || '', descVisible: f.descVisible ? 1 : 0,
        itemType: f.itemType || 'other', armorType: f.armorType || 'light',
        acBase: f.acBase ?? 10, valueCp: f.valueCp ?? 0, quantity: f.quantity ?? 1,
        acBonus: f.acBonus ?? 0, initBonus: f.initBonus ?? 0, speedBonus: f.speedBonus ?? 0,
        spellAtkBonus: f.spellAtkBonus ?? 0, spellDcBonus: f.spellDcBonus ?? 0,
        requiresAttunement: f.requiresAttunement ? 1 : 0,
        weaponAtk: f.weaponAtk || '', weaponDmg: f.weaponDmg || '',
        weaponPropertiesJson: f.weaponPropertiesJson || '[]',
        imageUrl: f.imageUrl || '', imageThumb: f.imageThumb || '', imageMedium: f.imageMedium || '',
        createdAt: f.createdAt || new Date().toISOString(),
      });
  }
  function updateTreasuryItem(id, fields) {
    const mapped = { ...fields };
    for (const k of ['descVisible', 'requiresAttunement']) if (k in mapped) mapped[k] = mapped[k] ? 1 : 0;
    dynUpdate('treasury_items', id, mapped);
  }
  function deleteTreasuryItem(id) {
    db.prepare('DELETE FROM treasury_items WHERE id = ?').run(id);
  }
  function bulkUpdateTreasuryTag(ids, tag) {
    const stmt = db.prepare('UPDATE treasury_items SET tag = ? WHERE id = ?');
    for (const id of ids) stmt.run(tag, id);
  }
  function bulkUpdateTreasuryMode(ids, mode) {
    const stmt = db.prepare('UPDATE treasury_items SET mode = ? WHERE id = ?');
    for (const id of ids) stmt.run(mode, id);
  }
  function bulkDeleteTreasuryItems(ids) {
    const stmt = db.prepare('DELETE FROM treasury_items WHERE id = ?');
    for (const id of ids) stmt.run(id);
  }
  function bulkCreateTreasuryItems(rows) {
    for (const { id, fields } of rows) createTreasuryItem(id, fields);
  }
  function listTreasuryPiles() {
    return db.prepare('SELECT tag, note, createdAt FROM treasury_piles ORDER BY createdAt').all();
  }
  function upsertTreasuryPile(tag, note) {
    db.prepare(`INSERT INTO treasury_piles (tag, note, createdAt) VALUES (?, ?, ?)
      ON CONFLICT(tag) DO UPDATE SET note = COALESCE(?, note)`)
      .run(tag, note ?? '', new Date().toISOString(), note ?? null);
  }
  function renameTreasuryPile(from, to) {
    const src = db.prepare('SELECT note FROM treasury_piles WHERE tag = ?').get(from);
    const dst = db.prepare('SELECT note FROM treasury_piles WHERE tag = ?').get(to);
    db.prepare('UPDATE treasury_items SET tag = ? WHERE tag = ?').run(to, from);
    db.prepare('DELETE FROM treasury_piles WHERE tag = ?').run(from);
    if (!to) return;
    if (dst) { if (!dst.note && src?.note) db.prepare('UPDATE treasury_piles SET note = ? WHERE tag = ?').run(src.note, to); }
    else db.prepare('INSERT INTO treasury_piles (tag, note, createdAt) VALUES (?, ?, ?)').run(to, src?.note || '', new Date().toISOString());
  }
  function deleteTreasuryPile(tag) {
    db.prepare('DELETE FROM treasury_piles WHERE tag = ?').run(tag);
  }
  function importTreasuryPiles(rows) {
    if (!Array.isArray(rows)) return;
    const ins = db.prepare('INSERT OR REPLACE INTO treasury_piles (tag, note, createdAt) VALUES (?, ?, ?)');
    for (const r of rows) if (r && r.tag) ins.run(String(r.tag), r.note || '', r.createdAt || new Date().toISOString());
  }
  function listLootLogs() {
    return db.prepare('SELECT * FROM loot_logs ORDER BY claimedAt DESC LIMIT 500').all();
  }
  function createLootLog(id, f) {
    db.prepare('INSERT INTO loot_logs (id, charId, charName, itemName, itemId, claimedAt) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, f.charId || '', f.charName || '', f.itemName || '', f.itemId || '', f.claimedAt || new Date().toISOString());
  }
  function listClaimedItemIds(charId) {
    return db.prepare("SELECT DISTINCT itemId FROM loot_logs WHERE charId = ? AND itemId != ''").all(charId)
      .map(r => r.itemId);
  }
  function listPurchaseLogs() {
    return db.prepare('SELECT * FROM purchase_logs ORDER BY purchasedAt DESC LIMIT 500').all();
  }
  function createPurchaseLog(id, f) {
    db.prepare('INSERT INTO purchase_logs (id, charId, charName, itemName, itemId, qty, totalCp, purchasedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, f.charId || '', f.charName || '', f.itemName || '', f.itemId || '', f.qty || 1, f.totalCp || 0, f.purchasedAt || new Date().toISOString());
  }

  // ── weather (mirror db/localdb.js) ──────────────────────────────────────────
  function getWeatherConfig() {
    const r = db.prepare("SELECT * FROM weather_config WHERE id = 'singleton'").get();
    return {
      sessionNormal: r ? r.session_normal : 60,
      level1Min: r && r.level1_min != null ? r.level1_min : 15,
      level2Min: r && r.level2_min != null ? r.level2_min : 18,
    };
  }
  function saveWeatherConfig(cfg) {
    const cur = getWeatherConfig();
    const sessionNormal = cfg.sessionNormal != null ? (parseInt(cfg.sessionNormal) || 60) : cur.sessionNormal;
    const level1Min = cfg.level1Min != null ? parseInt(cfg.level1Min) : cur.level1Min;
    const level2Min = cfg.level2Min != null ? parseInt(cfg.level2Min) : cur.level2Min;
    db.prepare('INSERT OR REPLACE INTO weather_config (id, session_normal, level1_min, level2_min) VALUES (?,?,?,?)')
      .run('singleton', sessionNormal, level1Min, level2Min);
  }
  function _weatherRow(r) {
    if (!r) return null;
    let tempDice = [];
    try { tempDice = JSON.parse(r.temp_dice || '[]'); } catch {}
    return {
      id: r.id,
      frYear: r.fr_year, frMonth: r.fr_month, frDay: r.fr_day, frFestival: r.fr_festival || '',
      dateLabel: r.date_label || '', sessionNormal: r.session_normal,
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
  function saveWeatherEntry(e) {
    db.prepare(`INSERT OR REPLACE INTO weather_log
      (id, fr_year, fr_month, fr_day, fr_festival, date_label, session_normal,
       temp_roll, temp_level, temp_dice, temperature,
       wind_roll, wind_level, wind, precip_roll, precip_level, precipitation, created_at)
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

  // ── Chat log and drawings ───────────────────────────────────────────────────
  // In-memory rather than SQL: the chat routes are only registered so that
  // posting a message exercises the notification it raises, and nothing here
  // asserts on chat storage itself.
  const _chat = [];
  const _drawings = [];
  function listChatLog() { return _chat.slice(); }
  function appendChatLog(entry) { _chat.push(entry); if (_chat.length > 200) _chat.shift(); }
  function deleteChatMessage(id) { const i = _chat.findIndex(e => e.id === id); if (i !== -1) _chat.splice(i, 1); }
  function clearChatLog() { _chat.length = 0; }
  function listDrawings() { return _drawings.slice(); }
  // Same (id, fields) signature as db/localdb.js.
  function addDrawing(id, shape) { _drawings.push({ ...shape, id }); }
  function updateDrawing(id, shape) {
    const i = _drawings.findIndex(s => s.id === id);
    if (i !== -1) _drawings[i] = { ..._drawings[i], ...shape };
  }
  function deleteDrawing(id) {
    const i = _drawings.findIndex(s => s.id === id);
    if (i !== -1) _drawings.splice(i, 1);
  }
  function clearDrawings() { _drawings.length = 0; }

  // ── Prepared maps (in memory; only listing and creating are exercised) ──────
  const _preparedMaps = [];
  function listPreparedMaps() { return _preparedMaps.slice(); }
  function createPreparedMap(id, fields) { _preparedMaps.push({ id, ...fields }); }
  function getPreparedMap(id) { return _preparedMaps.find(m => m.id === id) || null; }
  function updatePreparedMap(id, fields) { const m = getPreparedMap(id); if (m) Object.assign(m, fields); }

  // ── Notifications (mirror db/localdb.js) ────────────────────────────────────
  function createNotification(id, f) {
    db.prepare(`INSERT INTO notifications (id, kind, priority, title, body, dataJson, actorName, createdAt, count)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, f.kind || '', f.priority === 'alert' ? 'alert' : 'feed', f.title || '', f.body || '',
           f.dataJson || '{}', f.actorName || '', f.createdAt || new Date().toISOString(),
           Math.max(1, parseInt(f.count) || 1));
  }
  function addNotificationRecipient(id, notificationId, recipient) {
    db.prepare('INSERT INTO notification_recipients (id, notificationId, recipient, seenAt) VALUES (?, ?, ?, ?)')
      .run(id, notificationId, recipient, '');
  }
  function listNotificationsFor(recipient, limit = 50, priority = '') {
    // v378: priority 'alert' or 'feed' narrows it, so the bell can load important
    // ones that are older than the latest rolls.
    const only = priority === 'alert' || priority === 'feed' ? priority : '';
    return db.prepare(`
      SELECT r.id AS rowId, r.seenAt, n.id, n.kind, n.priority, n.title, n.body, n.dataJson, n.actorName, n.count, n.createdAt
        FROM notification_recipients r JOIN notifications n ON n.id = r.notificationId
       WHERE r.recipient = ?${only ? ' AND n.priority = ?' : ''} ORDER BY n.createdAt DESC, r.rowid DESC LIMIT ?`)
      .all(...[recipient, ...(only ? [only] : []), Math.max(1, Math.min(200, limit))]);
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
  function findRecentNotification(kind, actorName, sinceIso) {
    return db.prepare(`SELECT * FROM notifications WHERE kind = ? AND actorName = ? AND createdAt >= ?
                        ORDER BY createdAt DESC LIMIT 1`).get(kind, actorName || '', sinceIso) || null;
  }
  function bumpNotification(id, f) {
    db.prepare(`UPDATE notifications SET title = ?, body = ?, createdAt = ?,
                 count = COALESCE(?, COALESCE(count, 1) + 1) WHERE id = ?`)
      .run(f.title || '', f.body || '', f.createdAt || new Date().toISOString(),
           f.count != null ? parseInt(f.count) || null : null, id);
    if (f.dataJson !== undefined) db.prepare('UPDATE notifications SET dataJson = ? WHERE id = ?').run(f.dataJson, id);
  }
  function listNotificationRecipients(notificationId) {
    return db.prepare('SELECT recipient FROM notification_recipients WHERE notificationId = ?')
      .all(notificationId).map(r => r.recipient);
  }
  function resetNotificationSeen(notificationId) {
    return db.prepare("UPDATE notification_recipients SET seenAt = '' WHERE notificationId = ?")
      .run(notificationId).changes;
  }
  function pruneNotifications(keep = 300) {
    const info = db.prepare(`DELETE FROM notifications WHERE id NOT IN
      (SELECT id FROM notifications ORDER BY createdAt DESC LIMIT ?)`).run(Math.max(1, keep));
    if (info.changes) {
      db.prepare('DELETE FROM notification_recipients WHERE notificationId NOT IN (SELECT id FROM notifications)').run();
    }
    return info.changes;
  }

  // ── Treasury requests (mirror db/localdb.js) ────────────────────────────────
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
  function createTreasuryRequest(id, f) {
    db.prepare(`INSERT INTO treasury_requests (id, itemId, charId, charName, status, requestedAt, decidedAt)
                VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(id, f.itemId || '', f.charId || '', f.charName || '',
           f.status || 'pending', f.requestedAt || new Date().toISOString(), f.decidedAt || '');
  }
  function updateTreasuryRequest(id, fields) {
    if (!fields || Object.keys(fields).length === 0) return;
    dynUpdate('treasury_requests', id, fields);
  }
  function deleteTreasuryRequest(id) {
    db.prepare('DELETE FROM treasury_requests WHERE id = ?').run(id);
  }
  function declinePendingTreasuryRequests(itemId, decidedAt) {
    return db.prepare("UPDATE treasury_requests SET status = 'declined', decidedAt = ? WHERE itemId = ? AND status = 'pending'")
      .run(decidedAt || new Date().toISOString(), itemId).changes;
  }

  // ── Sounds & playlists ──────────────────────────────────────────────────────
  // Mirrors db/localdb.js: a playlist stores an ordered array of sound ids as
  // JSON, and getSoundsForPlaylist resolves them to full rows in that order.
  function listSoundFiles() {
    return db.prepare('SELECT * FROM sound_files ORDER BY created_at DESC').all()
      .map(r => ({ ...r, tags: JSON.parse(r.tags || '[]') }));
  }
  function getSoundFile(id) {
    const r = db.prepare('SELECT * FROM sound_files WHERE id = ?').get(id);
    return r ? { ...r, tags: JSON.parse(r.tags || '[]') } : null;
  }
  function createSoundFile(id, fields) {
    db.prepare('INSERT INTO sound_files (id, name, url, mime_type, tags, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, fields.name || '', fields.url || '', fields.mime_type || '',
           JSON.stringify(fields.tags || []), fields.created_at || new Date().toISOString());
  }
  function updateSoundFile(id, fields) {
    const mapped = { ...fields };
    if ('tags' in mapped) mapped.tags = JSON.stringify(mapped.tags || []);
    const sets = Object.keys(mapped).map(k => `"${k}" = ?`).join(', ');
    if (!sets) return;
    db.prepare(`UPDATE sound_files SET ${sets} WHERE id = ?`).run(...Object.values(mapped), id);
  }
  function deleteSoundFile(id) {
    db.prepare('DELETE FROM sound_files WHERE id = ?').run(id);
  }

  function rowToPlaylist(r) {
    return r ? { ...r, tags: JSON.parse(r.tags || '[]'), sounds: JSON.parse(r.sounds || '[]') } : null;
  }
  function listPlaylists() {
    return db.prepare('SELECT * FROM playlists ORDER BY created_at DESC').all().map(rowToPlaylist);
  }
  function getPlaylist(id) {
    return rowToPlaylist(db.prepare('SELECT * FROM playlists WHERE id = ?').get(id));
  }
  function createPlaylist(id, fields) {
    db.prepare('INSERT INTO playlists (id, name, type, tags, map_name, sounds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, fields.name || '', fields.type || 'generic', JSON.stringify(fields.tags || []),
           fields.map_name || '', JSON.stringify(fields.sounds || []),
           fields.created_at || new Date().toISOString());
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
    if (!pl || !pl.sounds.length) return [];
    const all = listSoundFiles();
    return pl.sounds.map(id => all.find(s => s.id === id)).filter(Boolean);
  }

  return {
    // characters
    listCharacters, getCharacter, createCharacter, updateCharacter, deleteCharacter, getLinkedTokens,
    // media stubs
    listMedia, createMedia, setPortrait, getMediaById, deleteMedia,
    // initiative
    listInitEntries, getInitEntry, createInitEntry, updateInitEntry, deleteInitEntry,
    listOrphanMonsterInitEntries, clearInitEntries, getInitState, setInitState, getInitEntry_byCharId, getInitEntryByCharId,
    // table state
    snapshotRows, restoreRows,
    getTableState, updateTableState,
    // waiting screens
    listScenes, getScene, createScene, updateScene, deleteScene, reorderScenes, importScenes,
    listWaitingScreens, getWaitingScreen, createWaitingScreen, updateWaitingScreen, deleteWaitingScreen,
    // table tokens
    listTableTokens, getTableToken, getTableTokensByInitId,
    createTableToken, updateTableToken, deleteTableToken, clearTableTokens,
    // calendar
    getCalendarState, saveCalendarState,
    listCalendarEvents, getCalendarEvent, createCalendarEvent, updateCalendarEvent, deleteCalendarEvent,
    // monsters + the retired loot table (kept so import routes can be tested)
    listMonsters, getMonster, createMonster, updateMonster, deleteMonster,
    listLootItems, createLootItem,
    // treasury
    getShopConfig, setShopConfig,
    listTreasuryItems, getTreasuryItem, getTreasuryItemsByIds,
    createTreasuryItem, updateTreasuryItem, deleteTreasuryItem,
    bulkUpdateTreasuryTag, bulkUpdateTreasuryMode, bulkDeleteTreasuryItems, bulkCreateTreasuryItems,
    listTreasuryPiles, upsertTreasuryPile, renameTreasuryPile, deleteTreasuryPile, importTreasuryPiles,
    listLootLogs, createLootLog, listClaimedItemIds, listPurchaseLogs, createPurchaseLog,
    // weather
    getWeatherConfig, saveWeatherConfig, listWeatherLog, getWeatherForDate, saveWeatherEntry, deleteWeatherEntry,
    // chat + drawings
    listChatLog, appendChatLog, deleteChatMessage, clearChatLog,
    listDrawings, addDrawing, updateDrawing, deleteDrawing, clearDrawings,
    listPreparedMaps, getPreparedMap, createPreparedMap, updatePreparedMap,
    // notifications
    createNotification, addNotificationRecipient, listNotificationsFor, unreadNotificationCount,
    markNotificationSeen, markAllNotificationsSeen, clearNotificationsFor, pruneNotifications,
    unreadNotificationCountByPriority, markFeedNotificationsSeen,
    findRecentNotification, bumpNotification, resetNotificationSeen, listNotificationRecipients,
    // treasury requests
    listTreasuryRequests, listTreasuryRequestsForItem, listTreasuryRequestsForChar,
    getTreasuryRequest, getPendingTreasuryRequest, createTreasuryRequest, updateTreasuryRequest,
    deleteTreasuryRequest, declinePendingTreasuryRequests,
    // sounds & playlists
    listSoundFiles, getSoundFile, createSoundFile, updateSoundFile, deleteSoundFile,
    listPlaylists, getPlaylist, createPlaylist, updatePlaylist, deletePlaylist, getSoundsForPlaylist,
  };
}
