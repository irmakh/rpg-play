// Written by Irmak Hakman — 2026-12-12 18:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

let _applyingData = false;

/**
 * The login a request about character `id` carries: the character's own
 * session, or the DM's (v417: the live refresh and the NPC template fetch sent
 * none, so a password-protected character answered 401 to the DM).
 */
function charAuthHeaders(id, extra = {}) {
  const h = { ...extra };
  if (charPasswords[id]) h['X-Character-Password'] = charPasswords[id];
  else if (indexMasterPw()) h['X-Character-Password'] = indexMasterPw();
  return h;
}

/**
 * Save an edit that is still waiting for its autosave now — before another
 * character is opened (v417: it was dropped without a word). `keepalive` lets
 * it finish while the page is closing.
 */
async function flushAutoSave(opts = {}) {
  clearTimeout(_autoSaveTimer);
  if (!currentCharId) return true;
  return autoSaveCharacter(opts);
}

// Closing or leaving the page saves a waiting edit too (v417).
window.addEventListener('pagehide', () => { if (currentCharId) flushAutoSave({ keepalive: true }); });

function scheduleAutoSave() {
  if (!currentCharId || _applyingData) return;
  clearTimeout(_autoSaveTimer);
  const el = document.getElementById('save-status');
  if (el) { clearTimeout(statusTimer); el.textContent = '…'; el.className = 'info'; }
  _autoSaveTimer = setTimeout(() => autoSaveCharacter(), 800);
}

function indexLogout() {
  // End the session on the server too (js/lib/realtime.js), so a copied token dies with it.
  if (typeof revokeStoredSession === 'function') revokeStoredSession();
  sessionStorage.removeItem('rpgSession');
  sessionStorage.removeItem('dmMasterPw');
  location.replace('/');
}

// ── Data collection / application ─────────────────────────────────────────────
function collectData() {
  const out = {};
  document.querySelectorAll('[data-key]').forEach(el => {
    if (el.type === 'checkbox') out[el.dataset.key] = el.checked;
    else out[el.dataset.key] = el.value;
  });
  out['_inspire'] = document.getElementById('inspire').classList.contains('on');
  const wpnRows = [];
  document.querySelectorAll('#wpn-tbl tr:not(:first-child)').forEach(tr => {
    const inp = tr.querySelectorAll('input[type=text], input[type=number]');
    if (inp.length >= 4) wpnRows.push([inp[0].value, inp[1].value, inp[2].value, inp[3].value, tr.dataset.itemId ? parseInt(tr.dataset.itemId) : null]);
  });
  out['_weapons'] = JSON.stringify(wpnRows);
  // Spells: a list of spell objects (js/lib/spell-data.js), edited in index-spells.js.
  out['_spells'] = JSON.stringify(spells);
  out['_actions'] = JSON.stringify(actions);
  out['_actionIdCounter'] = actionIdCounter;
  out['_rollHistory'] = JSON.stringify(rollHistory.map(e => ({...e, time: e.time.toISOString()})));
  out['_items'] = JSON.stringify(items);
  out['_itemIdCounter'] = itemIdCounter;
  out['_loots'] = JSON.stringify(claimedLoots);
  out['_companions'] = JSON.stringify(companions);
  return out;
}

function clearSheet() {
  _applyingData = true;
  document.querySelectorAll('[data-key]').forEach(el => {
    if (el.type === 'checkbox') el.checked = false;
    else el.value = '';
  });
  document.getElementById('inspire').classList.remove('on');
  ['str','dex','con','int','wis','cha'].forEach(s => {
    const el = document.getElementById('mod-' + s);
    if (el) el.value = '+0';
  });
  document.querySelectorAll('#wpn-tbl tr:not(:first-child)').forEach(r => r.remove());
  spells = [];
  if (typeof renderSpells === 'function') renderSpells();
  const pc = document.getElementById('prep-count');
  if (pc) { pc.value = ''; pc.style.color = ''; }
  rollHistory.length = 0;
  renderRollHistory();
  items = [];
  itemIdCounter = 0;
  renderItems();
  actions = [];
  actionIdCounter = 0;
  if (typeof renderActionsTab === 'function') renderActionsTab();
  claimedLoots = [];
  renderClaimedLoots();
  companions = [];
  if (typeof renderCompanions === 'function') renderCompanions();
  mediaList = [];
  renderMedia();
  updatePortraitHeader();
  _applyingData = false;
  if (typeof ftSheetRefresh === 'function') ftSheetRefresh();   // feature chips (feature-info.js)
}

// Apply scalar [data-key] fields from d. When `guard(el, key)` is supplied and
// returns true for a field, that field is skipped (used by applyPartial to leave
// focused / locally-dirty / unchanged fields untouched).
function _applyScalars(d, guard) {
  document.querySelectorAll('[data-key]').forEach(el => {
    const k = el.dataset.key;
    const v = d[k];
    if (v === undefined) return;
    if (guard && guard(el, k)) return;
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
  });
}

// Rebuild the list-backed sections (weapons / spells / items / actions / roll
// history / loots) from d. `which` (a Set of section names) limits the rebuild;
// omit it to rebuild all. Summaries are always re-rendered since they derive
// from these lists.
function _applyLists(d, which) {
  const want = name => !which || which.has(name);
  // Weapons
  if (want('weapons') && d['_weapons']) {
    let rows; try { rows = JSON.parse(d['_weapons']); } catch { rows = []; }
    const tbl = document.getElementById('wpn-tbl');
    tbl.querySelectorAll('tr:not(:first-child)').forEach(r => r.remove());
    rows.forEach(r => {
      const tr = document.createElement('tr');
      if (r[4]) tr.dataset.itemId = r[4];
      tr.innerHTML = `<td><input type="text" aria-label="Weapon name" value="${esc(r[0])}"></td><td><div style="display:flex;align-items:center;gap:calc(2px*var(--fs, 1))"><input type="text" aria-label="Attack bonus" value="${esc(r[1])}" style="width:calc(46px*var(--fs, 1))"><button class="roll-btn" onclick="rollWeaponAtk(this)" title="Roll attack"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg></button></div></td><td><div style="display:flex;align-items:center;gap:calc(2px*var(--fs, 1))"><input type="text" aria-label="Damage" value="${esc(r[2])}"><button class="roll-btn" onclick="rollWeaponDmg(this)" title="Roll damage"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg></button></div></td><td><input type="text" aria-label="Notes" value="${esc(r[3]||'')}" ></td><td><button class="del-btn" onclick="delRow(this)"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-close"></use></svg></button></td>`;
      tbl.appendChild(tr);
    });
  }
  // Spells — old sheets hold 15-element arrays; parseSpellList() converts them.
  // A full apply with no _spells at all (a brand-new sheet) means none.
  if (want('spells') && (d['_spells'] !== undefined || !which)) {
    spells = parseSpellList(d['_spells'] || '[]');
    if (typeof renderSpells === 'function') renderSpells();
  }
  // Items — migrate legacy 'item' type to 'wondrous'
  if (want('items')) {
    items = [];
    itemIdCounter = 0;
    if (d['_items']) {
      try { items = JSON.parse(d['_items']); } catch {}
    }
    items.forEach(i => { if (i.itemType === 'item') i.itemType = 'wondrous'; });
    itemIdCounter = parseInt(d['_itemIdCounter']) || (items.length > 0 ? Math.max(...items.map(i => i.id)) : 0);
    renderItems();
  }
  // Custom actions
  if (want('actions')) {
    actions = [];
    if (d['_actions']) { try { actions = JSON.parse(d['_actions']); } catch {} }
    actionIdCounter = parseInt(d['_actionIdCounter']) || (actions.length > 0 ? Math.max(...actions.map(a => a.id || 0)) : 0);
  }
  // Roll history
  if (want('rollHistory')) {
    rollHistory.length = 0;
    if (d['_rollHistory']) {
      let hist; try { hist = JSON.parse(d['_rollHistory']); } catch { hist = []; }
      hist.forEach(e => rollHistory.push({...e, time: new Date(e.time)}));
    }
    renderRollHistory();
  }
  // Loots
  if (want('loots')) {
    claimedLoots = [];
    if (d['_loots']) { try { claimedLoots = JSON.parse(d['_loots']); } catch {} }
    renderClaimedLoots();
  }
  // Companions (familiars, summons — index-companions.js)
  if (want('companions')) {
    companions = [];
    if (d['_companions']) { try { companions = JSON.parse(d['_companions']); } catch {} }
    if (!Array.isArray(companions)) companions = [];
    if (typeof renderCompanions === 'function') renderCompanions();
  }
  renderWeaponsSummary();
  renderEquippedItemsSummary();
  if (typeof renderActionsTab === 'function') renderActionsTab();
}

function applyData(d) {
  if (!d) return;
  _applyingData = true;
  _applyScalars(d);
  // Inspiration
  if (d['_inspire']) document.getElementById('inspire').classList.add('on');
  else document.getElementById('inspire').classList.remove('on');
  // Migrate speed: if speed-base not saved, derive from speed field
  if (!d['speed-base'] && d['speed']) {
    const parsed = parseInt(d['speed']);
    if (!isNaN(parsed)) d['speed-base'] = String(parsed);
  }
  _applyLists(d);
  recalcAll();
  _applyingData = false;
  _lastSavedData = collectData();
  _keepDerivedUnsaved(d);
  if (typeof ftSheetRefresh === 'function') ftSheetRefresh();   // feature chips (feature-info.js)
}

// After recalcAll(), a worked-out value can differ from the stored one (DEX or
// items changed from outside the sheet page). The table reads the stored copies
// (token AC, rolls), so point the saved snapshot at the stored value, which puts
// the key in the autosave diff, and ask for that autosave.
// `stored` is the character's full stored data.
function _keepDerivedUnsaved(stored) {
  const derived = ['ac', 'speed', 'init', 'pp', 'sp-dc', 'sp-atk', 'sp-mod',
    'save-str', 'save-dex', 'save-con', 'save-int', 'save-wis', 'save-cha', '_weapons'];
  for (let i = 0; i < 18; i++) derived.push('sk-' + i);
  const now = collectData();
  let stale = false;
  for (const k of derived) {
    if (!(k in now)) continue;
    // No stored attack list at all: nothing there can be out of date.
    if (k === '_weapons' && (stored[k] === undefined || stored[k] === null)) continue;
    const s = stored[k] === undefined || stored[k] === null ? '' : String(stored[k]);
    _lastSavedData[k] = s;
    if (now[k] !== s) stale = true;
  }
  if (stale && typeof scheduleAutoSave === 'function') scheduleAutoSave();
}

// Apply ONLY the named keys from an incoming SSE update, leaving every other
// field — and any field the local user is currently editing — untouched. This
// is what lets two people edit different parts of the same sheet without one
// reload nuking the other's in-progress change.
function applyPartial(keys, d) {
  if (!d || !Array.isArray(keys) || keys.length === 0) return;
  const changed = new Set(keys);
  const cur = collectData();           // current DOM state (detects local edits)
  const active = document.activeElement;
  _applyingData = true;

  // Scalar fields: apply a changed key only when it isn't focused and isn't
  // locally dirty (current value already differs from the last saved value).
  _applyScalars(d, (el, k) => !changed.has(k) || el === active || cur[k] !== _lastSavedData[k]);
  // Inspiration toggle
  if (changed.has('_inspire') && cur['_inspire'] === _lastSavedData['_inspire']) {
    document.getElementById('inspire').classList.toggle('on', !!d['_inspire']);
  }

  // List sections: rebuild a list only if its blob changed AND the user has no
  // unsaved edits to that same list (else the local edit wins — last-writer on a
  // shared list, the documented blob-granularity limitation).
  const listMap = { _weapons:'weapons', _spells:'spells', _items:'items', _itemIdCounter:'items',
                    _actions:'actions', _actionIdCounter:'actions', _loots:'loots', _rollHistory:'rollHistory',
                    _companions:'companions' };
  const which = new Set();
  for (const k of keys) {
    const name = listMap[k];
    if (!name) continue;
    if (cur[k] !== _lastSavedData[k]) continue;   // local unsaved list edit — keep it
    which.add(name);
  }
  if (which.size) _applyLists(d, which);

  recalcAll();
  _applyingData = false;

  // Advance the saved-state snapshot for every field that wasn't locally dirty
  // before this apply (including derived fields recalcAll just refreshed). Dirty
  // fields are left stale so the pending autosave still ships the user's edit.
  const after = collectData();
  for (const k in after) {
    if (cur[k] !== _lastSavedData[k]) continue;
    _lastSavedData[k] = after[k];
  }
  // Worked-out fields count as saved only when the stored copy matches them.
  _keepDerivedUnsaved(d);
  if (typeof ftSheetRefresh === 'function') ftSheetRefresh();   // feature chips (feature-info.js)
  // Sorcery points or Innate Sorcery changed elsewhere (a cast on the map, a
  // round passing in combat): the Sorcery Points card shows it (v405).
  // The same for a spell slot spent on the map: its dot empties (v411).
  if (keys.some(k => /^(sorc-|innate-|slot-|pact-)/.test(k)) && typeof updateClassCards === 'function') updateClassCards();
}

// ── API + Password state ───────────────────────────────────────────────────────
let pwMode       = null;   // 'unlock' | 'set'
let pwUnlockCharId = null;
let pwSetCharId    = null;
let ncImportData   = null; // parsed XML data for new-char import

// ── Character list ────────────────────────────────────────────────────────────
async function loadCharacterList(skipAutoLoad = false, skipLoad = false) {
  // Character session: always load their one character directly — skipAutoLoad does not apply
  if (indexCharId()) {
    const charId = indexCharId();
    const charPw = indexCharPw();
    if (charPw) charPasswords[charId] = charPw;

    // Whether this character already has a password. Only the DM branch below
    // used to record it, so for a player it stayed undefined — which left them
    // unable to change their own password: managePassword() hid the "current
    // password" field, _pwConfirmSet() then sent no current_password, and the
    // server (correctly) answered 401. The error even focused the hidden field.
    // The list endpoint is unauthenticated and returns only id/name/
    // has_password/char_type; take just this character's row from it.
    try {
      const res = await fetch('/api/characters');
      if (res.ok) {
        const me = (await res.json()).find(c => c.id === charId);
        if (me) {
          charHasPassword[charId] = !!me.has_password;
          charTypes[charId] = me.char_type || 'pc';
        }
      }
    } catch { /* offline: the modal falls back to treating it as unset */ }

    _applySessionUI();
    if (!skipLoad) await loadCharacter(charId);
    return;
  }
  // DM session: load all characters
  try {
    const headers = indexMasterPw() ? { 'X-Master-Password': indexMasterPw() } : {};
    const res = await fetch('/api/characters', { headers });
    const chars = await res.json();
    charHasPassword = {};
    charTypes = {};
    chars.forEach(c => { charHasPassword[c.id] = c.has_password; charTypes[c.id] = c.char_type || 'pc'; });
    const sel = document.getElementById('char-select');
    sel.innerHTML = '<option value="">— Select character —</option>' + chars.map(c =>
      `<option value="${esc(c.id)}">${c.has_password ? '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-lock"></use></svg> ' : ''}${c.char_type === 'npc' ? '[NPC] ' : ''}${esc(c.name)}</option>`
    ).join('');
    if (currentCharId) sel.value = currentCharId;
    if (!skipAutoLoad && chars.length > 0) await loadCharacter(chars[0].id);
    _applySessionUI();
  } catch(e) {
    setStatus('Failed to load characters', true);
  }
}

function _applySessionUI() {
  const isChar = !!indexCharId();
  const charBar = document.querySelector('.char-bar');
  if (!charBar) return;
  // For character sessions: hide DM-only controls and the character selector
  const adminBtns = charBar.querySelectorAll('.char-btn-dm-only');
  adminBtns.forEach(b => b.style.display = isChar ? 'none' : '');
  const sel = document.getElementById('char-select');
  if (sel) sel.style.display = isChar ? 'none' : '';
  // Show logout button
  const logoutBtn = document.getElementById('char-logout-btn');
  if (logoutBtn) logoutBtn.style.display = '';
  // Show user label for character session
  const userLabel = document.getElementById('char-user-label');
  if (userLabel) {
    userLabel.textContent = isChar ? (_indexSession?.characterName || '') : ('DM');
    userLabel.style.display = '';
  }
}

// ── Show / hide the main character body ───────────────────────────────────────
function showCharBody() {
  document.getElementById('no-char-screen').style.display = 'none';
  document.getElementById('char-body').style.display = '';
}
function showNoCharScreen() {
  document.getElementById('char-body').style.display = 'none';
  document.getElementById('no-char-screen').style.display = '';
}

// ── Apply a successfully loaded character to the sheet ────────────────────────
async function _applyChar(char) {
  showCharBody();
  document.getElementById('unlock-screen').style.display = 'none';
  document.querySelector('.tabs').style.display = '';
  document.querySelectorAll('.page').forEach(p => { p.style.display = ''; });
  document.querySelector('.btn-bar').style.display = '';
  currentCharId = char.id;
  document.getElementById('char-select').value = char.id;
  clearSheet();
  applyData(char.data);
  document.getElementById('char-title').textContent = char.name || 'Character Sheet';
  await loadMedia();
  renderShopWallet();
  syncLootDescVisibility();
  // Populates the Handouts badge without needing the tab to be opened.
  if (typeof loadHandouts === 'function') loadHandouts();
}

// ── Inline unlock screen ───────────────────────────────────────────────────────
// Unlocking is a character LOGIN (maths captcha and all, js/lib/auth-ui.js); the
// session token it returns is what charPasswords[] holds from then on.
let unlockPendingId = null;
let _unlockCap = null;

function showUnlockScreen(id, charName) {
  unlockPendingId = id;
  _unlockCap = AuthUI.captcha(document.getElementById('unlock-cap'), { onEnter: unlockSubmit });
  clearSheet();
  showCharBody();
  document.getElementById('char-title').textContent = 'Character Sheet';
  document.getElementById('unlock-pw-input').value = '';
  document.getElementById('unlock-err').textContent = '';
  document.getElementById('unlock-screen').style.display = '';
  document.querySelector('.tabs').style.display = 'none';
  document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
  document.querySelector('.btn-bar').style.display = 'none';
  setTimeout(() => document.getElementById('unlock-pw-input').focus(), 50);
}

function hideUnlockScreen() {
  const screen = document.getElementById('unlock-screen');
  if (!screen || screen.style.display === 'none') return;
  screen.style.display = 'none';
  document.querySelector('.tabs').style.display = '';
  document.querySelectorAll('.page').forEach(p => { p.style.display = ''; });
  document.querySelector('.btn-bar').style.display = '';
  unlockPendingId = null;
}

function unlockCancel() {
  hideUnlockScreen();
  const sel = document.getElementById('char-select');
  if (currentCharId) {
    sel.value = currentCharId;
  } else {
    sel.value = '';
    showNoCharScreen();
  }
}

async function unlockSubmit() {
  const pw = document.getElementById('unlock-pw-input').value;
  const errEl = document.getElementById('unlock-err');
  if (!pw) { errEl.textContent = 'Enter a password.'; return; }
  errEl.textContent = '';
  try {
    const r = await AuthUI.login({ type: 'character', characterId: unlockPendingId, password: pw }, _unlockCap);
    if (!r.ok || !r.data.token) {
      errEl.textContent = r.message || 'Wrong password — try again.';
      document.getElementById('unlock-pw-input').value = '';
      document.getElementById('unlock-pw-input').focus();
      return;
    }
    const res = await fetch(`/api/characters/${unlockPendingId}`, {
      headers: { 'X-Character-Password': r.data.token }
    });
    if (!res.ok) { errEl.textContent = 'Server error.'; return; }
    charPasswords[unlockPendingId] = r.data.token;
    hideUnlockScreen();
    showLoading('Loading character…');
    try {
      await _applyChar(await res.json());
    } finally {
      hideLoading();
    }
  } catch { errEl.textContent = 'Request failed.'; }
}

// ── Load character ────────────────────────────────────────────────────────────
async function loadCharacter(id) {
  if (!id) return;
  // Character session: can only load their own character
  if (indexCharId() && id !== indexCharId()) return;
  // The open character's waiting edit is saved first (v417).
  if (currentCharId && currentCharId !== id && !(await flushAutoSave())) {
    // Not saved: stay on this character so the edit is not lost.
    const sel = document.getElementById('char-select');
    if (sel) sel.value = currentCharId;
    return;
  }
  hideUnlockScreen();
  showLoading('Loading character…');
  try {
    const res = await fetch(`/api/characters/${id}`, { headers: charAuthHeaders(id) });

    if (res.status === 401) {
      hideLoading();
      // Character session with wrong password — force logout
      if (indexCharId()) {
        sessionStorage.removeItem('rpgSession');
        location.replace('/login.html');
        return;
      }
      const rawName = document.querySelector(`#char-select option[value="${id}"]`)
        ?.textContent?.replace(/^🔒\s*/, '').replace(/^\[NPC\]\s*/, '') || 'Character';
      showUnlockScreen(id, rawName);
      return;
    }
    if (!res.ok) { setStatus('Character not found', true); return; }
    await _applyChar(await res.json());
  } catch(e) {
    setStatus('Failed to load character', true);
  } finally {
    hideLoading();
  }
}

// ── Save character ────────────────────────────────────────────────────────────
async function saveCharacter(silent = false) {
  if (!currentCharId) return;
  const data = collectData();
  _suppressSSEReload = true;
  if (!silent) showLoading('Saving…');
  else { const el = document.getElementById('save-status'); if (el) { clearTimeout(statusTimer); el.textContent = 'Saving…'; el.className = 'info'; } }
  const headers = { 'Content-Type': 'application/json' };
  if (charPasswords[currentCharId]) headers['X-Character-Password'] = charPasswords[currentCharId];
  else if (indexMasterPw()) headers['X-Character-Password'] = indexMasterPw();
  try {
    const res = await fetch(`/api/characters/${currentCharId}`, {
      method: 'PUT', headers, body: JSON.stringify({ data })
    });
    if (!res.ok) { setStatus('Save failed', true); return; }
    const result = await res.json();
    _lastSavedData = data;   // full save — snapshot now matches the server
    const lockPfx = charHasPassword[currentCharId] ? '🔒 ' : '';
    const typePfx = charTypes[currentCharId] === 'npc' ? '[NPC] ' : '';
    const opt = document.querySelector(`#char-select option[value="${currentCharId}"]`);
    if (opt) opt.textContent = lockPfx + typePfx + result.name;
    document.getElementById('char-title').textContent = result.name;
    setStatus('Saved!', false);
  } catch(e) {
    setStatus('Save failed', true);
  } finally {
    if (!silent) hideLoading();
    setTimeout(() => { _suppressSSEReload = false; if (typeof flushQueuedSheetRefresh === 'function') flushQueuedSheetRefresh(); }, 1500);
  }
}

// Autosave path: PATCH only the keys that actually changed since the last save,
// so two people editing different fields of the same character never overwrite
// each other (the full-document PUT did). The server merges the patch into the
// stored data and broadcasts the changed keys so other open sheets apply just
// those fields via applyPartial().
async function autoSaveCharacter(opts = {}) {
  if (!currentCharId) return;
  const charId = currentCharId;   // the character this edit belongs to, even if another opens meanwhile
  const data = collectData();
  const patch = {};
  for (const k in data) {
    if (data[k] !== _lastSavedData[k]) patch[k] = data[k];
  }
  const keys = Object.keys(patch);
  if (keys.length === 0) { if (!opts.keepalive) setStatus('Saved!', false); return true; }
  _suppressSSEReload = true;
  const sEl = document.getElementById('save-status');
  if (sEl) { clearTimeout(statusTimer); sEl.textContent = 'Saving…'; sEl.className = 'info'; }
  const headers = charAuthHeaders(charId, { 'Content-Type': 'application/json' });
  try {
    const res = await fetch(`/api/characters/${charId}`, {
      method: 'PATCH', headers, body: JSON.stringify({ patch }), ...(opts.keepalive ? { keepalive: true } : {})
    });
    if (!res.ok) { _showSaveFailed(); return false; }
    const result = await res.json();
    _saveFailed = false;
    clearTimeout(_saveRetryTimer);
    for (const k of keys) _lastSavedData[k] = patch[k];   // advance snapshot
    if ('name' in patch && result.name) {
      const lockPfx = charHasPassword[currentCharId] ? '🔒 ' : '';
      const typePfx = charTypes[currentCharId] === 'npc' ? '[NPC] ' : '';
      const opt = document.querySelector(`#char-select option[value="${currentCharId}"]`);
      if (opt) opt.textContent = lockPfx + typePfx + result.name;
      document.getElementById('char-title').textContent = result.name;
    }
    setStatus('Saved!', false);
    return true;
  } catch(e) {
    _showSaveFailed();
    return false;
  } finally {
    // Updates from others that arrived meanwhile were held, not dropped (v417).
    setTimeout(() => { _suppressSSEReload = false; if (typeof flushQueuedSheetRefresh === 'function') flushQueuedSheetRefresh(); }, 1500);
  }
}

// ── A save that did not go through ───────────────────────────────────────────
// "Save failed" used to flash for 2.5 seconds and vanish, so a lost edit went
// unnoticed. Now it stays, in red, with a Retry button, and the sheet tries
// again by itself after 10 seconds and when the live connection comes back.
// The unsaved changes stay on screen the whole time: the snapshot only moves
// forward after a save succeeds.
let _saveFailed = false;
let _saveRetryTimer = null;

function _showSaveFailed() {
  _saveFailed = true;
  const el = document.getElementById('save-status');
  if (el) {
    clearTimeout(statusTimer);
    el.className = 'error';
    el.innerHTML = 'Not saved <button type="button" class="save-retry" onclick="retryCharacterSave()">Retry</button>';
  }
  clearTimeout(_saveRetryTimer);
  _saveRetryTimer = setTimeout(() => { if (_saveFailed) autoSaveCharacter(); }, 10000);
}

function retryCharacterSave() {
  clearTimeout(_saveRetryTimer);
  autoSaveCharacter();
}

if (typeof connectRealtime === 'function') {
  window.addEventListener('load', () => {
    connectRealtime({ 'rt-reconnected': () => { if (_saveFailed) autoSaveCharacter(); } });
  });
}

async function reloadCharacter() {
  if (!currentCharId) return;
  await loadCharacter(currentCharId);
  const treasuryTabActive = document.getElementById('tab-treasury')?.classList.contains('active');
  if (treasuryTabActive) await loadTreasuryTab();
  setStatus('Reloaded', false);
}

// ── New character modal ───────────────────────────────────────────────────────
async function newCharacter() {
  ncImportData = null;
  document.querySelector('#nc-modal input[name="nc-type"][value="pc"]').checked = true;
  document.querySelector('#nc-modal input[name="nc-mode"][value="blank"]').checked = true;
  document.getElementById('nc-name').value = '';
  document.getElementById('nc-password').value = '';
  document.getElementById('nc-blank-wrap').style.display = 'block';
  document.getElementById('nc-import-wrap').style.display = 'none';
  document.getElementById('nc-template-wrap').style.display = 'none';
  document.getElementById('nc-import-name-wrap').style.display = 'none';
  document.getElementById('nc-filename').textContent = 'No file chosen';
  document.getElementById('nc-file').value = '';
  document.getElementById('nc-err').textContent = '';
  try {
    const res = await fetch('/api/characters');
    const chars = await res.json();
    const tplSel = document.getElementById('nc-template');
    tplSel.innerHTML = '<option value="">— Blank NPC —</option>' +
      chars.map(c => `<option value="${esc(c.id)}">${esc(c.name)}${c.char_type === 'npc' ? ' [NPC]' : ''}</option>`).join('');
  } catch(e) {}
  document.getElementById('nc-modal').style.display = 'flex';
  setTimeout(() => document.getElementById('nc-name').focus(), 50);
}

function ncTypeChange() {
  const type = document.querySelector('#nc-modal input[name="nc-type"]:checked').value;
  document.getElementById('nc-template-wrap').style.display = type === 'npc' ? 'block' : 'none';
}

function ncModeChange() {
  const mode = document.querySelector('#nc-modal input[name="nc-mode"]:checked').value;
  document.getElementById('nc-blank-wrap').style.display = mode === 'blank' ? 'block' : 'none';
  document.getElementById('nc-import-wrap').style.display = mode === 'import' ? 'block' : 'none';
  document.getElementById('nc-err').textContent = '';
}

function ncClose() {
  document.getElementById('nc-modal').style.display = 'none';
}

async function ncFileSelected(input) {
  const file = input.files[0];
  if (!file) return;
  document.getElementById('nc-filename').textContent = file.name;
  ncImportData = null;
  try {
    ncImportData = xmlToCharacterData(await file.text());
    document.getElementById('nc-import-name').value = ncImportData.name || '';
    document.getElementById('nc-import-name-wrap').style.display = 'block';
    document.getElementById('nc-err').textContent = '';
  } catch(e) {
    document.getElementById('nc-err').textContent = 'Failed to parse XML: ' + e.message;
  }
}

async function ncConfirm() {
  const mode = document.querySelector('#nc-modal input[name="nc-mode"]:checked').value;
  const charType = document.querySelector('#nc-modal input[name="nc-type"]:checked').value;
  const password = document.getElementById('nc-password').value;
  const templateId = charType === 'npc' ? document.getElementById('nc-template').value : '';

  let name, dataToApply = null;
  if (mode === 'blank') {
    name = document.getElementById('nc-name').value.trim();
    if (!name) { document.getElementById('nc-err').textContent = 'Enter a character name.'; return; }
  } else {
    if (!ncImportData) { document.getElementById('nc-err').textContent = 'Choose an XML file first.'; return; }
    name = document.getElementById('nc-import-name').value.trim() || ncImportData.name || 'Imported Character';
    dataToApply = { ...ncImportData, name };
  }

  document.getElementById('nc-modal').style.display = 'none';

  // Import-mode: if a character with the same name already exists, ask whether to
  // update it in place (avoids creating a duplicate) or create a new copy.
  if (mode === 'import') {
    let existing = null;
    try {
      const listRes = await fetch('/api/characters');
      if (listRes.ok) {
        const chars = await listRes.json();
        const target = name.trim().toLowerCase();
        existing = chars.find(c => (c.name || '').trim().toLowerCase() === target) || null;
      }
    } catch {}
    if (existing) {
      const update = await confirmDialog({
        title: `A character named "${name}" already exists`,
        message: 'Update that character with the imported data, or keep it and create a separate copy?',
        confirmText: 'Update it', cancelText: 'Create a copy', dismissValue: null,
      });
      if (update === null) { setStatus('Import cancelled.', false); return; }
      if (update) {
        try {
          const headers = { 'Content-Type': 'application/json' };
          if (charPasswords[existing.id]) headers['X-Character-Password'] = charPasswords[existing.id];
          else if (indexMasterPw()) headers['X-Character-Password'] = indexMasterPw();
          const putRes = await fetch(`/api/characters/${existing.id}`, {
            method: 'PUT', headers, body: JSON.stringify({ data: dataToApply })
          });
          if (putRes.status === 401) { setStatus('That character is locked — unlock it first, then import again.', true); return; }
          if (!putRes.ok) { setStatus('Update failed', true); return; }
          await loadCharacterList(true);
          await loadCharacter(existing.id);
          setStatus('Updated "' + name + '" from import!', false);
        } catch (e) { setStatus('Failed to update character', true); }
        return;
      }
      // Create a copy → fall through and create a new separate copy below.
    }
  }

  try {
    const createBody = { name, char_type: charType };
    if (password) createBody.password = password;
    // Creating a character is a DM action: the server checks the DM session.
    const createHeaders = { 'Content-Type': 'application/json' };
    if (indexMasterPw()) createHeaders['X-Master-Password'] = indexMasterPw();
    const createRes = await fetch('/api/characters', {
      method: 'POST',
      headers: createHeaders,
      body: JSON.stringify(createBody)
    });
    // Stop on a refusal - otherwise a dropdown entry is added for a character
    // that was never saved, and it vanishes on the next refresh.
    if (!createRes.ok) {
      setStatus(createRes.status === 401 ? 'Only the DM can create characters — log in as DM.' : 'Failed to create character', true);
      return;
    }
    const char = await createRes.json();
    charHasPassword[char.id] = char.has_password;
    charTypes[char.id] = charType;
    // Not remembered: a password is no longer a credential in a request header.
    // Creating characters is a DM action, and the DM's session opens this one.

    if (!dataToApply && templateId) {
      const tplRes = await fetch(`/api/characters/${templateId}`, { headers: charAuthHeaders(templateId) });
      if (tplRes.ok) {
        const tplChar = await tplRes.json();
        dataToApply = { ...tplChar.data, name, hpcur: tplChar.data.hpmax || tplChar.data.hpcur || '', conditions: '' };
      } else {
        setStatus('Template is locked — NPC created blank', false);
      }
    }

    if (dataToApply) {
      const putHeaders = { 'Content-Type': 'application/json' };
      if (indexMasterPw()) putHeaders['X-Character-Password'] = indexMasterPw();
      await fetch(`/api/characters/${char.id}`, {
        method: 'PUT',
        headers: putHeaders,
        body: JSON.stringify({ data: dataToApply })
      });
    }

    const sel = document.getElementById('char-select');
    const opt = document.createElement('option');
    opt.value = char.id;
    const lockPfx = char.has_password ? '🔒 ' : '';
    const typePfx = charType === 'npc' ? '[NPC] ' : '';
    opt.textContent = lockPfx + typePfx + name;
    sel.appendChild(opt);
    await loadCharacter(char.id);
    if (mode === 'import') setStatus('Imported!', false);
    else if (templateId && dataToApply) setStatus('Created from template!', false);
  } catch(e) { setStatus('Failed to create character', true); }
}

function deleteCharacter() {
  if (!currentCharId) return;
  const sel = document.getElementById('char-select');
  const rawName = sel.options[sel.selectedIndex]?.textContent?.replace(/^🔒\s*/, '').replace(/^\[NPC\]\s*/, '') || 'this character';
  showConfirm(`Delete "${rawName}"?\nIts tokens, initiative entries and pictures go with it. You can undo this for 10 minutes.`, async () => {
    const id = currentCharId;
    try {
      const res = await fetch(`/api/characters/${id}`, { method: 'DELETE', headers: charAuthHeaders(id) });
      // Only a delete the server confirmed clears the sheet (v417: a refused
      // delete looked like it had worked).
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setStatus(body.error ? `Not deleted: ${body.error}` : 'Failed to delete character', true);
        return;
      }
      const info = await res.json().catch(() => ({}));
      delete charPasswords[id];
      delete charHasPassword[id];
      currentCharId = null;
      clearSheet();
      showNoCharScreen();
      await loadCharacterList(true);
      if (typeof notifUndoToast === 'function') {
        notifUndoToast({ kind: 'info', title: `Deleted ${rawName}` }, info, {
          headers: indexMasterPw() ? { 'X-Master-Password': indexMasterPw() } : undefined,
          onUndone: () => loadCharacterList(true),
        });
      }
    } catch(e) {
      setStatus('Failed to delete character', true);
    }
  });
}

// ── Password modal ────────────────────────────────────────────────────────────
function pwClose() {
  document.getElementById('pw-modal').style.display = 'none';
  pwMode = null;
}

function pwConfirm() {
  if (pwMode === 'set') _pwConfirmSet();
}

async function _pwConfirmSet() {
  const id = pwSetCharId;
  const curPw = document.getElementById('pw-cur').value;
  const newPw = document.getElementById('pw-new').value;
  if (charHasPassword[id] && !curPw) {
    document.getElementById('pw-err').textContent = 'Enter your current password.';
    return;
  }
  try {
    const body = {};
    if (curPw) body.current_password = curPw;
    if (newPw) body.new_password = newPw;
    // Send who is asking: a DM session sets or changes any password without the
    // current one, and a player's own session is kept alive across the change.
    const headers = { 'Content-Type': 'application/json' };
    if (indexMasterPw()) headers['X-Master-Password'] = indexMasterPw();
    else if (charPasswords[id]) headers['X-Character-Password'] = charPasswords[id];
    const res = await fetch(`/api/characters/${id}/password`, {
      method: 'PUT', headers, body: JSON.stringify(body)
    });
    if (res.status === 401) {
      document.getElementById('pw-err').textContent = 'Wrong current password.';
      document.getElementById('pw-cur').value = '';
      document.getElementById('pw-cur').focus();
      return;
    }
    if (res.status === 429) { document.getElementById('pw-err').textContent = 'Too many attempts. Try again later.'; return; }
    if (!res.ok) { document.getElementById('pw-err').textContent = 'Failed to update password.'; return; }
    document.getElementById('pw-modal').style.display = 'none';
    pwMode = null;
    // The new password is never stored: the caller's session survives the change
    // (the server ends only the OTHER sessions), and anyone without one is
    // handed a fresh token here.
    const data = await res.json().catch(() => ({}));
    if (data.token) charPasswords[id] = data.token;
    charHasPassword[id] = !!newPw;
    const opt = document.querySelector(`#char-select option[value="${id}"]`);
    if (opt) {
      const name = opt.textContent.replace(/^🔒\s*/, '').replace(/^\[NPC\]\s*/, '');
      const lp = charHasPassword[id] ? '🔒 ' : '';
      const tp = charTypes[id] === 'npc' ? '[NPC] ' : '';
      opt.textContent = lp + tp + name;
    }
    setStatus(newPw ? 'Password set' : 'Password removed', false);
  } catch(e) {
    document.getElementById('pw-err').textContent = 'Request failed.';
  }
}

function managePassword() {
  if (!currentCharId) return;
  pwMode = 'set';
  pwSetCharId = currentCharId;
  const hasPw = charHasPassword[currentCharId] || false;
  document.getElementById('pw-title').textContent = hasPw ? 'Change / Remove Password' : 'Set Password';
  document.getElementById('pw-cur-wrap').style.display = hasPw ? 'block' : 'none';
  document.getElementById('pw-new-wrap').style.display  = 'block';
  document.getElementById('pw-cur').value = '';
  document.getElementById('pw-new').value = '';
  document.getElementById('pw-err').textContent = '';
  document.getElementById('pw-modal').style.display = 'flex';
  setTimeout(() => {
    if (hasPw) document.getElementById('pw-cur').focus();
    else document.getElementById('pw-new').focus();
  }, 50);
}

// ── Export character as XML download ──────────────────────────────────────────
function exportCharacter() {
  if (!currentCharId) return;
  const data = collectData();
  const xml = characterToXML(data);
  const filename = (data.name || 'character').replace(/[^\w\-]/g, '_') + '.xml';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'text/xml;charset=utf-8' }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ── XML ↔ character data ──────────────────────────────────────────────────────
function characterToXML(d) {
  const xe = s => String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const cd = s => `<![CDATA[${String(s??'').replace(/]]>/g,']]&gt;')}]]>`;
  const b  = v => v ? 'true' : 'false';
  const L  = []; const p = s => L.push(s);

  p('<?xml version="1.0" encoding="UTF-8"?>');
  p('<character>');

  p('  <info>');
  ['name','class','subclass','level','background','species','xp','alignment','languages','profbonus']
    .forEach(k => p(`    <${k}>${xe(d[k])}</${k}>`));
  p('  </info>');

  p('  <abilities>');
  ['str','dex','con','int','wis','cha'].forEach(s => p(`    <${s}>${xe(d[s])}</${s}>`));
  p('  </abilities>');

  p('  <saving_throws>');
  ['str','dex','con','int','wis','cha'].forEach(s =>
    p(`    <save name="${s}" proficient="${b(d['save-prof-'+s])}">${xe(d['save-'+s])}</save>`));
  p('  </saving_throws>');

  p('  <skills>');
  SKILL_AB.forEach((ab, i) =>
    p(`    <skill id="${i}" proficient="${b(d['sk-prof-'+i])}" expertise="${b(d['sk-exp-'+i])}">${xe(d['sk-'+i])}</skill>`));
  p('  </skills>');

  p('  <combat>');
  p(`    <ac>${xe(d.ac)}</ac>`);
  p(`    <ac_bonus>${xe(d['ac-bonus'])}</ac_bonus>`);
  p(`    <initiative>${xe(d.init)}</initiative>
    <initiative_bonus>${xe(d['init-bonus'])}</initiative_bonus>`);
  // speed is the COMPUTED total (base + item bonuses + bonus) and is read-only on
  // the sheet; speed_base is the editable value that actually needs to survive.
  // Exporting only the total made applyData()'s "derive base from speed" fallback
  // treat the total as the base, so speed grew by the bonus on every
  // export/import cycle (30 base +10 bonus: 40 -> 50 -> 60). Keep BOTH: the
  // fallback still covers XML written before speed_base existed.
  p(`    <speed>${xe(d.speed)}</speed>`);
  p(`    <speed_base>${xe(d['speed-base'])}</speed_base>`);
  p(`    <speed_bonus>${xe(d['speed-bonus'])}</speed_bonus>`);
  p(`    <hp_current>${xe(d.hpcur)}</hp_current>`);
  p(`    <hp_max>${xe(d.hpmax)}</hp_max>`);
  p(`    <hp_temp>${xe(d.hptemp)}</hp_temp>`);
  p(`    <hit_dice>${xe(d.hd)}</hit_dice>`);
  p(`    <hit_dice_spent>${xe(d.hdspent)}</hit_dice_spent>`);
  p(`    <passive_perception>${xe(d.pp)}</passive_perception>`);
  p(`    <inspiration>${b(d._inspire)}</inspiration>`);
  p(`    <death_saves successes="${[d.ds0,d.ds1,d.ds2].map(v=>v?1:0).join(',')}" failures="${[d.df0,d.df1,d.df2].map(v=>v?1:0).join(',')}"/>`);
  p('  </combat>');

  let weapons = []; try { weapons = JSON.parse(d._weapons||'[]'); } catch {}
  p('  <weapons>');
  weapons.forEach(w => {
    // item: the inventory weapon this attack row belongs to (v417).
    p(`    <weapon${w[4] != null && w[4] !== '' ? ` item="${xe(w[4])}"` : ''}><name>${xe(w[0])}</name><attack>${xe(w[1])}</attack><damage>${xe(w[2])}</damage><notes>${xe(w[3])}</notes></weapon>`);
  });
  p('  </weapons>');

  p('  <spellcasting>');
  p(`    <ability>${xe(d['sp-ability'])}</ability>`);
  p(`    <spell_save_dc>${xe(d['sp-dc'])}</spell_save_dc>`);
  p(`    <spell_attack_bonus>${xe(d['sp-atk'])}</spell_attack_bonus>`);
  p(`    <spell_modifier>${xe(d['sp-mod'])}</spell_modifier>`);
  p('    <spell_slots>');
  for (let i = 1; i <= 9; i++)
    p(`      <slot level="${i}" total="${xe(d['slot-'+i+'-total'])}" used="${xe(d['slot-'+i+'-used'])}"/>`);
  p('    </spell_slots>');
  const spellList = parseSpellList(d._spells);
  p(`    <spells_always_ready>${b(!spellPrepares(d))}</spells_always_ready>`);
  p('    <spells>');
  spellList.forEach(s => {
    p(`      <spell level="${xe(s.level)}" conc="${b(s.conc)}" ritual="${b(s.ritual)}" prepared="${b(s.prepared)}" school="${xe(s.school)}" v="${b(s.v)}" s="${b(s.s)}" m="${b(s.m)}" cast="${xe(s.cast)}" duration="${xe(s.duration)}" noslot="${b(s.noSlot)}" always="${b(s.alwaysPrepared)}" uses="${xe(s.uses)}" used="${xe(s.used)}" recharge="${xe(s.recharge)}" source_kind="${xe(s.source.kind)}" libid="${xe(s.libId)}" book="${xe(s.book)}">`);
    p(`        <name>${xe(s.name)}</name><time>${xe(s.castText)}</time><range>${xe(s.range)}</range><source>${xe(s.source.detail)}</source><notes>${xe(s.notes)}</notes>${s.m?`<material>${xe(s.material)}</material>`:''}`);
    // The 5etools text of a library spell, so the sheet keeps its description.
    if (s.entries.length || s.higher.length) p(`        <text>${xe(JSON.stringify({ entries: s.entries, higher: s.higher }))}</text>`);
    p(`      </spell>`);
  });
  p('    </spells>');
  p('  </spellcasting>');

  let customActions = []; try { customActions = JSON.parse(d._actions||'[]'); } catch {}
  p(`  <actions idCounter="${xe(d._actionIdCounter||0)}">`);
  customActions.forEach(a => {
    p(`    <action id="${xe(a.id)}" category="${xe(a.category||'action')}" dice="${xe(a.dice||'')}" uses="${xe(a.uses||0)}" used="${xe(a.used||0)}" recharge="${xe(a.recharge||'')}">`);
    p(`      <name>${xe(a.name||'')}</name><description>${cd(a.description||'')}</description>`);
    p(`    </action>`);
  });
  p('  </actions>');

  p(`  <class_features>${cd(d.features)}</class_features>`);
  p(`  <feats>${cd(d.feats)}</feats>`);
  p(`  <species_traits>${cd(d.traits)}</species_traits>`);
  p('  <proficiencies>');
  p(`    <armor>${xe(d['prof-armor'])}</armor>`);
  p(`    <weapons_prof>${xe(d['prof-wpn'])}</weapons_prof>`);
  p(`    <tools>${xe(d['prof-tools'])}</tools>`);
  p(`    <equipment>${cd(d.equipment)}</equipment>`);
  p('  </proficiencies>');
  p(`  <coins cp="${xe(d.cp)}" sp="${xe(d.sp)}" ep="${xe(d.ep)}" gp="${xe(d.gp)}" pp="${xe(d.pp2)}"/>`);
  p('  <attunement>');
  p(`    <slot1>${xe(d.attune1)}</slot1><slot2>${xe(d.attune2)}</slot2><slot3>${xe(d.attune3)}</slot3>`);
  p('  </attunement>');
  p('  <items>');
  items.forEach(item => {
    // Fields without an attribute of their own (a picture, the unidentified
    // mark, …) travel as JSON in `extra` (v417).
    const extraFields = {};
    for (const k of Object.keys(item || {})) if (!XML_ITEM_ATTRS.has(k)) extraFields[k] = item[k];
    const extraAttr = Object.keys(extraFields).length ? ` extra="${xe(JSON.stringify(extraFields))}"` : '';
    p(`    <item${extraAttr} id="${item.id}"type="${xe(item.itemType)}" value="${xe(item.value||'')}" armorType="${xe(item.armorType||'')}" acBase="${item.acBase||0}" equipped="${item.equipped}" requiresAttunement="${item.requiresAttunement}" attuned="${item.attuned}" acBonus="${item.acBonus||0}" initBonus="${item.initBonus||0}" speedBonus="${item.speedBonus||0}" spellAtkBonus="${item.spellAtkBonus||0}" spellDcBonus="${item.spellDcBonus||0}" weaponAtk="${xe(item.weaponAtk||'')}" weaponDmg="${xe(item.weaponDmg||'')}" weaponProperties="${xe(JSON.stringify(item.weaponProperties||[]))}" bonuses="${xe(JSON.stringify(item.bonuses||[]))}"${parseInt(item.charges) ? ` charges="${parseInt(item.charges)}" chargesUsed="${parseInt(item.chargesUsed)||0}" chargesRecharge="${xe(item.chargesRecharge||'')}"` : ''}>`);
    p(`      <name>${xe(item.name)}</name><notes>${xe(item.notes)}</notes>`);
    p(`    </item>`);
  });
  p('  </items>');
  p(`  <itemIdCounter>${itemIdCounter}</itemIdCounter>`);
  let loots = []; try { loots = JSON.parse(d._loots||'[]'); } catch {}
  p('  <loots>');
  loots.forEach(l => {
    p(`    <loot id="${xe(l.id)}"><name>${xe(l.name)}</name><description>${cd(l.description||'')}</description></loot>`);
  });
  p('  </loots>');
  p('  <notes>');
  p(`    <backstory>${cd(d.backstory)}</backstory>`);
  p(`    <appearance>${cd(d.appearance)}</appearance>`);
  p(`    <session>${cd(d.session)}</session>`);
  p(`    <conditions>${cd(d.conditions)}</conditions>`);
  p('  </notes>');
  // Every other field of the sheet, as JSON (v417): companions, pact slots,
  // sorcery points, Innate Sorcery, Metamagic and whatever the sheet grows next.
  // An import takes from here only what the tags above did not set.
  const extra = {};
  for (const k of Object.keys(d || {})) if (!XML_LIST_KEYS.has(k)) extra[k] = d[k];
  p(`  <rpgplay_data>${cd(JSON.stringify(extra))}</rpgplay_data>`);
  p('</character>');
  return L.join('\n');
}

// Sheet lists the XML writes in tags of their own; <rpgplay_data> leaves them out.
const XML_LIST_KEYS = new Set(['_weapons', '_spells', '_actions', '_actionIdCounter', '_items', '_itemIdCounter', '_loots']);
// Item fields written as <item> attributes or children; the rest go in `extra`.
const XML_ITEM_ATTRS = new Set(['id', 'name', 'notes', 'itemType', 'value', 'armorType', 'acBase', 'equipped',
  'requiresAttunement', 'attuned', 'acBonus', 'initBonus', 'speedBonus', 'spellAtkBonus', 'spellDcBonus',
  'weaponAtk', 'weaponDmg', 'weaponProperties', 'bonuses', 'charges', 'chargesUsed', 'chargesRecharge']);

// Parse <creator> format (./gaston.xml template)
function parseCreatorFormat(doc) {
  const get = sel => doc.querySelector(sel)?.textContent?.trim() || '';
  const d = {};

  d.name       = get('name');
  d.class      = get('className');
  d.subclass   = get('subClassName');
  d.level      = get('level1') || '1';
  d.background = get('backName');
  d.species    = get('speciesName');
  d.xp         = get('XP') || '0';

  const ALIGNS = ['Lawful Good','Lawful Neutral','Lawful Evil','Neutral Good','True Neutral',
    'Neutral Evil','Chaotic Good','Chaotic Neutral','Chaotic Evil'];
  d.alignment = ALIGNS[parseInt(get('align'))] || '';

  ['str','dex','con','int','wis','cha'].forEach(s => {
    d[s] = String((parseInt(get(s))||0) + (parseInt(get('b'+s))||0));
  });

  const lvl = parseInt(d.level) || 1;
  d.profbonus = String(Math.floor((lvl - 1) / 4) + 2);

  const parseIdxList = raw => raw.split(',').map(x=>parseInt(x.trim())).filter(n=>!isNaN(n) && n>0);
  const profSet = new Set([...parseIdxList(get('skillC')), ...parseIdxList(get('skillB'))]);
  const expRaw  = get('skillE');
  const expIdxs = expRaw ? expRaw.split(',').map(x=>parseInt(x.trim())).filter(n=>!isNaN(n) && n>=0) : [];
  const expSet  = new Set(expIdxs);
  expIdxs.forEach(i => profSet.add(i));
  for (let i = 0; i < 18; i++) {
    d['sk-prof-'+i] = profSet.has(i);
    d['sk-exp-'+i]  = expSet.has(i);
  }

  // The SRD's classes; a server's local-content classes.json adds its own
  // (window.RPG_LOCAL.classes, lib/local-content.js).
  const EXTRA = (typeof window !== 'undefined' && window.RPG_LOCAL && window.RPG_LOCAL.classes) || {};
  const SAVES = {
    'Wizard':['int','wis'],'Sorcerer':['con','cha'],'Warlock':['wis','cha'],
    'Cleric':['wis','cha'],'Druid':['int','wis'],'Bard':['dex','cha'],
    'Fighter':['str','con'],'Ranger':['str','dex'],'Rogue':['dex','int'],
    'Paladin':['wis','cha'],'Barbarian':['str','con'],'Monk':['str','dex']
  };
  for (const [n, c] of Object.entries(EXTRA)) if (c.saves && c.saves.length) SAVES[n] = c.saves;
  const saveSet = new Set(SAVES[d.class] || []);
  ['str','dex','con','int','wis','cha'].forEach(s => { d['save-prof-'+s] = saveSet.has(s); });

  const hpRaw  = get('hp').split(',').map(x => parseInt(x));
  const conMod = Math.floor(((parseInt(d.con)||10) - 10) / 2);
  let hpSum = 0;
  for (let i = 1; i <= lvl; i++) hpSum += (isNaN(hpRaw[i]) ? 0 : hpRaw[i]) + conMod;
  d.hpmax = String(Math.max(hpSum, lvl));
  d.hpcur = d.hpmax; d.hptemp = '0';

  const HD = {'Wizard':'d6','Sorcerer':'d6','Warlock':'d8','Cleric':'d8','Druid':'d8',
    'Bard':'d8','Rogue':'d8','Monk':'d8',
    'Ranger':'d10','Fighter':'d10','Paladin':'d10','Barbarian':'d12'};
  for (const [n, c] of Object.entries(EXTRA)) if (c.hitDie) HD[n] = c.hitDie;
  d.hd = lvl + (HD[d.class] || 'd8'); d.hdspent = '0';

  const SP_AB = {'Wizard':'Intelligence','Sorcerer':'Charisma','Warlock':'Charisma',
    'Cleric':'Wisdom','Druid':'Wisdom','Bard':'Charisma','Paladin':'Charisma',
    'Ranger':'Wisdom'};
  for (const [n, c] of Object.entries(EXTRA)) if (c.spellAbility) SP_AB[n] = c.spellAbility;
  d['sp-ability'] = SP_AB[d.class] || '';

  // Full-caster spell slots by character level, spell levels 1–9 (PHB table).
  // This used to stop at 6th level, so a level 13+ caster got no 7th–9th slots.
  const FC = [null,
    [2,0,0,0,0,0,0,0,0],[3,0,0,0,0,0,0,0,0],[4,2,0,0,0,0,0,0,0],[4,3,0,0,0,0,0,0,0],[4,3,2,0,0,0,0,0,0],
    [4,3,3,0,0,0,0,0,0],[4,3,3,1,0,0,0,0,0],[4,3,3,2,0,0,0,0,0],[4,3,3,3,1,0,0,0,0],[4,3,3,3,2,0,0,0,0],
    [4,3,3,3,2,1,0,0,0],[4,3,3,3,2,1,0,0,0],[4,3,3,3,2,1,1,0,0],[4,3,3,3,2,1,1,0,0],[4,3,3,3,2,1,1,1,0],
    [4,3,3,3,2,1,1,1,0],[4,3,3,3,2,1,1,1,1],[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1]
  ];
  const FULL = new Set(['Wizard','Sorcerer','Cleric','Druid','Bard']);
  const slots = (FULL.has(d.class) ? FC[Math.min(lvl,20)] : null) || [0,0,0,0,0,0,0,0,0];
  for (let i = 1; i <= 9; i++) {
    d['slot-'+i+'-total'] = String(slots[i-1]||0); d['slot-'+i+'-used'] = '0';
  }

  const spells = [];
  for (let sl = 0; sl <= 9; sl++) {
    const raw = get('spells'+sl);
    if (raw) raw.split(',').map(s=>s.trim()).filter(s=>s).forEach(name => {
      spells.push(normalizeSpell({ level: sl, name, castText: '1 Action', cast: 'action' }));
    });
  }
  d._spells = JSON.stringify(spells);

  const weapons = [];
  get('weapons').split('\n').forEach(line => {
    line = line.trim(); if (!line) return;
    const parts = line.split(',');
    const wName = (parts[0]||'').trim(), wCount = parseInt(parts[1])||1;
    if (wName) weapons.push([wName + (wCount > 1 ? ` (${wCount})` : ''), '', '', '']);
  });
  d._weapons = JSON.stringify(weapons);

  d.equipment  = get('equipment');
  d.cp=get('cp')||'0'; d.sp=get('sp')||'0'; d.ep=get('ep')||'0';
  d.gp=get('gp')||'0'; d.pp2=get('pp')||'0';
  d.attune1=get('attun1'); d.attune2=get('attun2'); d.attune3=get('attun3');

  d.feats = get('feats').split(',').map(s=>s.trim()).filter(s=>s).join('\n');
  d['prof-tools'] = get('tool').split(',').map(s=>s.trim()).filter(s=>s).join(', ');
  d['prof-armor'] = ''; d['prof-wpn'] = ''; d.languages = '';

  d.ac = '10'; d['ac-bonus'] = '0'; d.init = '+0'; d['init-bonus'] = '0'; d.speed = '30 ft'; d['speed-bonus'] = '0';
  d._inspire = false; d.ds0=d.ds1=d.ds2=d.df0=d.df1=d.df2 = false;

  const bs = get('backstory'), ap = get('appearance');
  d.backstory  = bs === '...' ? '' : bs;
  d.appearance = ap === '...' ? '' : ap;
  d.session = ''; d.conditions = '';

  return d;
}

// Auto-detect XML format and dispatch to appropriate parser
function xmlToCharacterData(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('Invalid XML');

  if (doc.querySelector('creator')) return parseCreatorFormat(doc);

  const get  = sel => doc.querySelector(sel)?.textContent?.trim() || '';
  const attr = (sel, a) => doc.querySelector(sel)?.getAttribute(a) || '';
  const d = {};

  ['name','subclass','level','background','species','xp','alignment','languages','profbonus']
    .forEach(k => { d[k] = get('info > ' + k); });
  d.class = get('info > class');
  ['str','dex','con','int','wis','cha'].forEach(s => { d[s] = get('abilities > ' + s); });

  doc.querySelectorAll('saving_throws > save').forEach(el => {
    const n = el.getAttribute('name');
    d['save-prof-'+n] = el.getAttribute('proficient') === 'true';
    d['save-'+n] = el.textContent.trim();
  });
  doc.querySelectorAll('skills > skill').forEach(el => {
    const i = el.getAttribute('id');
    d['sk-prof-'+i] = el.getAttribute('proficient') === 'true';
    d['sk-exp-'+i]  = el.getAttribute('expertise')  === 'true';
    d['sk-'+i] = el.textContent.trim();
  });

  d.ac=get('combat > ac'); d['ac-bonus']=get('combat > ac_bonus')||'0';
  d.init=get('combat > initiative'); d['init-bonus']=get('combat > initiative_bonus')||'0';
  d.speed=get('combat > speed'); d['speed-bonus']=get('combat > speed_bonus')||'0';
  // Only set when the file carries it. Left absent for older XML so applyData()'s
  // derive-from-speed fallback still runs for those.
  { const sb=get('combat > speed_base'); if (sb) d['speed-base']=sb; }
  d.hpcur=get('combat > hp_current'); d.hpmax=get('combat > hp_max'); d.hptemp=get('combat > hp_temp');
  d.hd=get('combat > hit_dice'); d.hdspent=get('combat > hit_dice_spent');
  d.pp=get('combat > passive_perception'); d._inspire=get('combat > inspiration')==='true';
  const ds=attr('combat > death_saves','successes').split(',');
  const df=attr('combat > death_saves','failures').split(',');
  d.ds0=ds[0]==='1'; d.ds1=ds[1]==='1'; d.ds2=ds[2]==='1';
  d.df0=df[0]==='1'; d.df1=df[1]==='1'; d.df2=df[2]==='1';

  const weapons = [];
  doc.querySelectorAll('weapons > weapon').forEach(w => {
    const row = [
      w.querySelector('name')?.textContent?.trim()||'',
      w.querySelector('attack')?.textContent?.trim()||'',
      w.querySelector('damage')?.textContent?.trim()||'',
      w.querySelector('notes')?.textContent?.trim()||''
    ];
    // The inventory weapon it belongs to (v417).
    const itemId = parseInt(w.getAttribute('item'));
    if (Number.isFinite(itemId)) row.push(itemId);
    weapons.push(row);
  });
  d._weapons = JSON.stringify(weapons);

  d['sp-ability']=get('spellcasting > ability');
  d['sp-dc']=get('spellcasting > spell_save_dc');
  d['sp-atk']=get('spellcasting > spell_attack_bonus');
  d['sp-mod']=get('spellcasting > spell_modifier');
  doc.querySelectorAll('spell_slots > slot').forEach(el => {
    const lv=el.getAttribute('level');
    d['slot-'+lv+'-total']=el.getAttribute('total')||'0';
    d['slot-'+lv+'-used']=el.getAttribute('used')||'0';
  });
  const spells = [];
  // Files written before v320 have no cast/noslot/source attributes; the old
  // `action` attribute and the casting-time text stand in for the type.
  doc.querySelectorAll('spellcasting > spells > spell').forEach(el => {
    const txt = sel => el.querySelector(sel)?.textContent?.trim() || '';
    const attr = (n, dflt = '') => el.getAttribute(n) ?? dflt;
    let text = {};
    try { text = JSON.parse(txt('text') || '{}') || {}; } catch {}
    const time = txt('time');
    const oldAct = attr('action');
    let cast = attr('cast');
    if (!cast) {
      cast = spellCastFromText(time);
      if ((cast === 'other' || !time) && ['action', 'bonus', 'reaction'].includes(oldAct)) cast = oldAct;
    }
    spells.push(normalizeSpell({
      level: attr('level', '0'), name: txt('name'), castText: time, cast, range: txt('range'),
      conc: attr('conc') === 'true', ritual: attr('ritual') === 'true', prepared: attr('prepared') === 'true',
      school: attr('school'), v: attr('v') === 'true', s: attr('s') === 'true', m: attr('m') === 'true',
      material: txt('material'), duration: attr('duration'), notes: txt('notes'),
      noSlot: attr('noslot') === 'true', alwaysPrepared: attr('always') === 'true', uses: attr('uses'), used: attr('used'), recharge: attr('recharge'),
      source: { kind: attr('source_kind'), detail: txt('source') },
      libId: attr('libid'), book: attr('book'),
      entries: Array.isArray(text.entries) ? text.entries : [], higher: Array.isArray(text.higher) ? text.higher : [],
    }));
  });
  if (doc.querySelector('spellcasting > spells_always_ready')?.textContent?.trim() === 'true') d['sp-no-prep'] = true;
  d._spells = JSON.stringify(spells);

  d.features=get('class_features'); d.feats=get('feats'); d.traits=get('species_traits');
  d['prof-armor']=get('proficiencies > armor');
  d['prof-wpn']=get('proficiencies > weapons_prof');
  d['prof-tools']=get('proficiencies > tools');
  d.equipment=get('proficiencies > equipment');

  const coins=doc.querySelector('coins');
  d.cp=coins?.getAttribute('cp')||'0'; d.sp=coins?.getAttribute('sp')||'0';
  d.ep=coins?.getAttribute('ep')||'0'; d.gp=coins?.getAttribute('gp')||'0';
  d.pp2=coins?.getAttribute('pp')||'0';

  d.attune1=get('attunement > slot1'); d.attune2=get('attunement > slot2'); d.attune3=get('attunement > slot3');
  d.backstory=get('notes > backstory'); d.appearance=get('notes > appearance');
  d.session=get('notes > session'); d.conditions=get('notes > conditions');

  const itemEls = doc.querySelectorAll('items > item');
  const parsedItems = [];
  itemEls.forEach(el => {
    // Fields carried in `extra` first, so the attributes below win (v417).
    let extra = {};
    try { const x = JSON.parse(el.getAttribute('extra') || '{}'); if (x && typeof x === 'object' && !Array.isArray(x)) extra = x; } catch {}
    parsedItems.push({
      ...extra,
      id: parseInt(el.getAttribute('id')) || 0,
      name: el.querySelector('name')?.textContent?.trim() || '',
      itemType: el.getAttribute('type') || 'item',
      value: el.getAttribute('value') || '',
      // Preserve an empty armorType instead of defaulting it: a non-armour item
      // was coming back as 'light'. Only fall back when the attribute is absent
      // altogether, i.e. XML written before this was exported.
      armorType: el.getAttribute('armorType') ?? 'light',
      acBase: parseInt(el.getAttribute('acBase')) || 10,
      equipped: el.getAttribute('equipped') === 'true',
      requiresAttunement: el.getAttribute('requiresAttunement') === 'true',
      attuned: el.getAttribute('attuned') === 'true',
      acBonus: parseInt(el.getAttribute('acBonus')) || 0,
      initBonus: parseInt(el.getAttribute('initBonus')) || 0,
      speedBonus: parseInt(el.getAttribute('speedBonus')) || 0,
      spellAtkBonus: parseInt(el.getAttribute('spellAtkBonus')) || 0,
      spellDcBonus: parseInt(el.getAttribute('spellDcBonus')) || 0,
      // Numeric, matching what the item modal stores — it came back as a string,
      // so a round-tripped item no longer compared equal to the original.
      weaponAtk: parseInt(el.getAttribute('weaponAtk')) || 0,
      weaponDmg: el.getAttribute('weaponDmg') || '',
      weaponProperties: (() => { try { return JSON.parse(el.getAttribute('weaponProperties') || '[]'); } catch { return []; } })(),
      bonuses: (() => { try { return JSON.parse(el.getAttribute('bonuses') || '[]'); } catch { return []; } })(),
      notes: el.querySelector('notes')?.textContent?.trim() || '',
      // Written only for an item that has charges, so older XML reads as before.
      ...(el.hasAttribute('charges') ? {
        charges: parseInt(el.getAttribute('charges')) || 0,
        chargesUsed: parseInt(el.getAttribute('chargesUsed')) || 0,
        chargesRecharge: el.getAttribute('chargesRecharge') === 'long' ? 'long' : '',
      } : {}),
    });
  });
  d._items = JSON.stringify(parsedItems);
  d._itemIdCounter = get('itemIdCounter') || '0';

  const parsedLoots = [];
  doc.querySelectorAll('loots > loot').forEach(el => {
    parsedLoots.push({
      id: el.getAttribute('id') || ('manual-' + Date.now()),
      name: el.querySelector('name')?.textContent?.trim() || '',
      description: el.querySelector('description')?.textContent?.trim() || ''
    });
  });
  d._loots = JSON.stringify(parsedLoots);

  const parsedActions = [];
  doc.querySelectorAll('actions > action').forEach(el => {
    parsedActions.push({
      id: parseInt(el.getAttribute('id')) || (Date.now() + parsedActions.length),
      name: el.querySelector('name')?.textContent?.trim() || '',
      category: el.getAttribute('category') || 'action',
      description: el.querySelector('description')?.textContent?.trim() || '',
      dice: el.getAttribute('dice') || '',
      uses: parseInt(el.getAttribute('uses')) || 0,
      used: parseInt(el.getAttribute('used')) || 0,
      recharge: el.getAttribute('recharge') || ''
    });
  });
  d._actions = JSON.stringify(parsedActions);
  const actIdCtr = doc.querySelector('actions')?.getAttribute('idCounter');
  d._actionIdCounter = actIdCtr || (parsedActions.length ? String(Math.max(...parsedActions.map(a => a.id || 0))) : '0');

  // Every other field of the sheet (v417): taken only where the tags above set
  // nothing, so a tag edited by hand still wins. Older files have none.
  const extraText = doc.querySelector('character > rpgplay_data')?.textContent || '';
  if (extraText.trim()) {
    try {
      const extra = JSON.parse(extraText);
      if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
        for (const k of Object.keys(extra)) if (!(k in d)) d[k] = extra[k];
      }
    } catch {}
  }

  return d;
}

// ── AI DM (retired v236) ──────────────────────────────────────────────────────
// The AI DM button handed the character over by writing its credential — since
// v226 a live session token — into localStorage as 'aiDmHandoff', where it
// outlived the tab. The feature is gone; clear any handoff an earlier visit left.
try { localStorage.removeItem('aiDmHandoff'); } catch {}

// ── Theme ─────────────────────────────────────────────────────────────────────
function applyTheme() {
  // The sheet is on the single lamplit theme now. The swappable themes are
  // gone, and the default used to be 'parchment', so a returning player would
  // otherwise have theme-parchment reapplied from localStorage over the new
  // design. Kept as a no-op guard rather than deleted, because inline
  // onclick handlers elsewhere may still call it.
  document.body.className = '';
}
(function(){ applyTheme(); })();
