// Written by Irmak Hakman — 2026-12-03 23:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Waiting screens ───────────────────────────────────────────────────────────
// A waiting screen parks the table on a full-bleed image between scenes.
//
// Players get the image over the map and the left panel, and keep the character
// panel on the right so they can still roll and act. The DM keeps the map and
// carries on arranging it; only a banner tells them the players cannot see it.
//
// Shared by table.html and console/table-console.html, which loads the same
// table modules — so the console's map screen is covered by this same code.
//
// The hiding itself is NOT done here. The server withholds the map and other
// players' tokens from players outright (see GET /api/table in
// server/routes/table.js); this module is only the presentation of that.

let _waitingActive = null;   // the active screen record, or null
let _dmPreview = false;      // DM is looking at the players' screen instead of the map

function isWaitingScreenActive() { return !!_waitingActive; }

/** Ask the server what is showing. Called once on load, before the map. */
async function initWaitingScreen() {
  try {
    const r = await fetch('/api/table/waiting-screen');
    if (r.ok) applyWaitingScreen((await r.json()).active, { initial: true });
  } catch {}
}

/**
 * Show or hide the waiting screen for this client.
 * @param {object|null} ws        the active screen, or null to close
 * @param {object} [opts]
 * @param {boolean} [opts.initial] true on first load, when there is no previous
 *   state to reconcile and no need to refetch the table
 */
function applyWaitingScreen(ws, opts = {}) {
  const was = _waitingActive;
  _waitingActive = ws || null;

  // Nothing is being shown, so there is nothing to preview. Without this the
  // flag would survive to the next time the table is parked and drop the DM
  // straight onto the image instead of their map.
  if (!_waitingActive) _dmPreview = false;

  if (_waitingActive) _renderWaitingOverlay(_waitingActive);
  else _removeWaitingOverlay();

  _renderDmBanner();
  // The countdown (js/lib/waiting-timer.js), from the server's clock.
  if (typeof waitingTimerSet === 'function') {
    waitingTimerSet(_waitingActive ? _waitingActive.until : '', _waitingActive ? _waitingActive.now : '');
  }
  _applyPopoutLock(!!_waitingActive);

  // Opening and closing changes what the server will hand this client, so the
  // table has to be re-read. Deliberately a refetch and never a reload: a
  // reload would restart the music and re-run the audio-owner election in
  // js/lib/music-sync.js, which is audible.
  if (!opts.initial && !!was !== !!_waitingActive && typeof fetchAll === 'function') {
    // The refetch re-renders the panels, so open the character panel again
    // once the new token list has actually landed.
    Promise.resolve(fetchAll()).then(() => {
      if (_waitingActive && !isDM()) _openCharacterPanel();
    });
  }
}

// ── Overlay ───────────────────────────────────────────────────────────────────
// Scoped to #table-wrap, never position:fixed over the viewport. #bg-music and
// #now-playing-bar are siblings OUTSIDE #table-wrap, so this leaves the music
// playing and its track name, seek bar and volume slider reachable — which is
// what players most want during a break.
function _renderWaitingOverlay(ws) {
  // The DM keeps working on the map — unless they have asked to look at what the
  // players are looking at, which is the same overlay over their own map.
  if (isDM() && !_dmPreview) { _removeWaitingOverlay(); return; }

  const wrap = document.getElementById('table-wrap');
  if (!wrap) return;

  let el = document.getElementById('waiting-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'waiting-overlay';
    // The caption card holds the caption and the countdown; without a caption
    // it holds only the countdown (v383).
    el.innerHTML =
      '<img id="waiting-overlay-img" alt="">' +
      '<div id="waiting-overlay-caption"><div class="wo-text"></div>' +
      '<div class="wo-timer" data-wait-timer data-wait-prefix="Back in " data-wait-done="Back any moment" hidden></div></div>';
    wrap.appendChild(el);
  }

  const img = document.getElementById('waiting-overlay-img');
  const src = ws.imageUrl || ws.imageMedium || '';
  if (img && img.getAttribute('src') !== src) img.setAttribute('src', src);
  if (img) img.style.display = src ? '' : 'none';

  const cap = document.getElementById('waiting-overlay-caption');
  if (cap) {
    const text = ws.caption || '';
    const t = cap.querySelector('.wo-text');
    if (t) { t.textContent = text; t.style.display = text ? '' : 'none'; }
    cap.style.display = text || ws.until ? '' : 'none';
  }

  // A DM previewing has no character of their own, and forcing the panel open
  // would grab whichever token happens to be first (isMyToken is true for all of
  // them when you are the DM) and yank the sheet away from whatever they were
  // looking at. They are checking the image, not standing in for a player.
  if (!isDM()) _openCharacterPanel();
}

/**
 * Make sure the character panel is actually there.
 *
 * On the modern theme the right panel is collapsed until a token is selected
 * (`.rp-open`, css/table-theme-modern.css), and there is no map left to click
 * to open it — so without this a player would be left with the image and
 * nothing else, which is the opposite of the point.
 */
async function _openCharacterPanel() {
  // Open it ON the player's own character rather than the "select a token"
  // placeholder — there is no map left to click, so nothing else would.
  //
  // Their token is preferred when they have one, because it carries live HP and
  // conditions. A player with NO token on the map still gets their sheet, via
  // the token-free path — that is the common case between scenes, and without
  // it the panel beside the image would be empty for them.
  //
  // openHpPanel() is async and closes the panel again for a token it does not
  // consider yours, and the table refetch re-renders underneath it, so the
  // class is (re)applied LAST and the whole thing is idempotent. Getting this
  // order wrong leaves the player with an image and no way to roll.
  const mine = (typeof tokens !== 'undefined' && typeof isMyToken === 'function')
    ? tokens.find(t => isMyToken(t)) : null;

  if (mine && typeof openHpPanel === 'function') {
    if (typeof selectedTokenId !== 'undefined') selectedTokenId = mine.id;
    try { await openHpPanel(mine); } catch {}
    if (typeof loadSideQroll === 'function') { try { await loadSideQroll(); } catch {} }
  } else if (typeof loadOwnCharacterSheet === 'function') {
    try { await loadOwnCharacterSheet(); } catch {}
  }

  const sp = document.getElementById('side-panel');
  if (sp) { sp.style.display = ''; sp.classList.add('rp-open'); }
  if (typeof rightPanelFold === 'function') rightPanelFold(false, true);
}

/**
 * Popping the left panel out into its own window would put initiative and chat
 * back on screen beside the image, undoing the cover the DM just chose. The
 * button is hidden for players while parked (and any open pop-out is docked);
 * the DM keeps it, since nothing is hidden from them.
 */
function _applyPopoutLock(active) {
  const btn = document.getElementById('btn-pop-left');
  if (!btn) return;
  const lock = active && !isDM();
  if (lock && typeof isPoppedOut === 'function' && isPoppedOut('left-panel')
      && typeof togglePopout === 'function') {
    try { togglePopout('left-panel'); } catch {}
  }
  btn.style.display = lock ? 'none' : '';
}

function _removeWaitingOverlay() {
  document.getElementById('waiting-overlay')?.remove();
}

// ── DM banner ─────────────────────────────────────────────────────────────────
// The DM sees the map as normal, so without this it is genuinely easy to leave
// the players parked and wonder why nobody is reacting.
function _renderDmBanner() {
  const bar = document.getElementById('waiting-dm-banner');
  if (!isDM() || !_waitingActive) { bar?.remove(); return; }
  if (bar) {
    const label = bar.querySelector('.wdb-name');
    if (label) label.textContent = _waitingActive.name || 'Waiting screen';
    _syncPreviewButton(bar);
    _syncTimerButtons(bar);
    return;
  }
  const wrap = document.getElementById('table-wrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.id = 'waiting-dm-banner';
  el.className = 'map-ink';   // dark under a light template (css/base.css)
  el.innerHTML =
    '<span class="wdb-dot"></span>' +
    '<span>Players are on <b class="wdb-name">' + esc(_waitingActive.name || 'Waiting screen') + '</b>' +
    ' — they cannot see the map</span>' +
    '<span class="wdb-timer" data-wait-timer data-wait-done="time is up" hidden></span>' +
    '<button class="btn sm" onclick="waitingAddTime(5)" title="Five more minutes on the players’ countdown">+5 min</button>' +
    '<button class="btn sm wdb-notimer" onclick="waitingNoTimer()" title="Take the countdown off the players’ screen">No timer</button>' +
    '<button class="btn sm wdb-preview" onclick="toggleWaitingPreview()"></button>' +
    '<button class="btn sm" onclick="closeWaitingScreen()">Bring them back</button>';
  wrap.appendChild(el);
  _syncPreviewButton(el);
  _syncTimerButtons(el);
}

/** "No timer" only means something while a timer is running. */
function _syncTimerButtons(bar) {
  const b = bar.querySelector('.wdb-notimer');
  if (b) b.style.display = _waitingActive && _waitingActive.until ? '' : 'none';
}

/** +5 min: more time on the running countdown, or a 5-minute one if there is none. */
function waitingAddTime(min) { _postWaitingTimer({ addMinutes: min }); }
function waitingNoTimer() { _postWaitingTimer({ minutes: 0 }); }

async function _postWaitingTimer(body) {
  if (!isDM() || !_waitingActive) return;
  try {
    const r = await fetch('/api/table/waiting-screen', {
      method: 'POST', headers: dmHeaders(), body: JSON.stringify({ id: _waitingActive.id, ...body }),
    });
    if (r.ok) applyWaitingScreen((await r.json()).active);
  } catch {}
}

/** Label the preview button for what pressing it will show. */
function _syncPreviewButton(bar) {
  const btn = bar.querySelector('.wdb-preview');
  if (!btn) return;
  const ico = n => (typeof icon === 'function' ? icon(n)
    : `<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-${n}"></use></svg>`);
  btn.innerHTML = _dmPreview ? ico('map') + ' Back to map' : ico('eye') + ' See their screen';
  btn.title = _dmPreview
    ? 'Return to the map — the players stay on the waiting screen'
    : 'Show the waiting screen over your own map, exactly as the players see it';
  btn.setAttribute('aria-pressed', String(_dmPreview));
}

/**
 * Look at the players' screen, and back.
 *
 * Purely local to this DM's browser: nothing is sent to the server and no
 * broadcast goes out, so what the players are looking at does not change while
 * the DM checks it. "Bring them back" stays reachable throughout — the banner
 * sits above the overlay (z-index 65 vs 60 in table.css).
 */
function toggleWaitingPreview() {
  if (!isDM() || !_waitingActive) return;
  _dmPreview = !_dmPreview;
  if (_dmPreview) _renderWaitingOverlay(_waitingActive);
  else _removeWaitingOverlay();
  const bar = document.getElementById('waiting-dm-banner');
  if (bar) _syncPreviewButton(bar);
}

// ── DM controls ───────────────────────────────────────────────────────────────
let _waitingList = [];

async function openWaitingPicker() {
  if (!isDM()) return;
  const modal = document.getElementById('waiting-picker-modal');
  if (!modal) return;
  modal.style.display = 'flex';
  const body = document.getElementById('waiting-picker-body');
  if (body) body.innerHTML = '<div class="wp-empty">Loading…</div>';
  try {
    const r = await fetch('/api/waiting-screens', { headers: dmHeaders() });
    const data = r.ok ? await r.json() : { screens: [] };
    _waitingList = data.screens || [];
    _renderWaitingPicker(data.activeId || '');
  } catch {
    if (body) body.innerHTML = '<div class="wp-empty">Could not load waiting screens.</div>';
  }
}

function closeWaitingPicker() {
  const m = document.getElementById('waiting-picker-modal');
  if (m) m.style.display = 'none';
}

function _renderWaitingPicker(activeId) {
  const body = document.getElementById('waiting-picker-body');
  if (!body) return;
  if (_waitingList.length === 0) {
    body.innerHTML =
      '<div class="wp-empty">No waiting screens yet.<br>' +
      '<a href="/waiting-screens.html">Create one <svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-arrow-right"></use></svg></a></div>';
    return;
  }
  body.innerHTML = _waitingList.map(w => {
    const on = w.id === activeId;
    const thumb = w.imageThumb || w.imageMedium || w.imageUrl || '';
    return (
      '<button class="wp-card' + (on ? ' active' : '') + '"' +
      ' onclick="pickWaitingTimer(this, \'' + escJs(w.id) + '\')">' +
        (thumb ? '<img src="' + esc(thumb) + '" alt="">' : '<div class="wp-noimg">no image</div>') +
        '<div class="wp-name">' + esc(w.name || 'Untitled') + '</div>' +
        (on ? '<div class="wp-badge">Showing</div>' : '') +
      '</button>'
    );
  }).join('');
}

/** A screen in the picker: Show, or Show for N minutes (js/lib/waiting-timer.js). */
function pickWaitingTimer(btn, id) {
  if (typeof waitingShowMenu !== 'function') { showWaitingScreen(id); return; }
  waitingShowMenu(btn, (minutes) => showWaitingScreen(id, minutes));
}

async function showWaitingScreen(id, minutes = 0) {
  if (!isDM()) return;
  try {
    const r = await fetch('/api/table/waiting-screen', {
      method: 'POST', headers: dmHeaders(), body: JSON.stringify({ id, minutes }),
    });
    if (r.ok) {
      // The DM's own client is not driven by the broadcast it just caused.
      applyWaitingScreen((await r.json()).active);
      closeWaitingPicker();
    }
  } catch {}
}

async function closeWaitingScreen() {
  if (!isDM()) return;
  try {
    const r = await fetch('/api/table/waiting-screen', {
      method: 'POST', headers: dmHeaders(), body: JSON.stringify({ id: '' }),
    });
    if (r.ok) { applyWaitingScreen(null); closeWaitingPicker(); }
  } catch {}
}
