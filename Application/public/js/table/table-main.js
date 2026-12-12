// Written by Irmak Hakman — 2026-12-12 05:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Theme ─────────────────────────────────────────────────────────────────────
// The classic HUD has been retired — the modern HUD is the only theme now.
function initTheme() {
  document.body.dataset.theme = 'modern';
  localStorage.setItem('tableTheme', 'modern'); // migrate any stored 'classic'
}

// ── Dice animation on/off ─────────────────────────────────────────────────────
function initDiceAnim() {
  // Default on; "Reduce motion" in Preferences (js/lib/prefs.js) turns it off.
  const on = localStorage.getItem('diceAnimEnabled') !== '0' && !(typeof prefReduceMotion === 'function' && prefReduceMotion());
  window.diceAnimEnabled = on;
  _updateDiceAnimBtn(on);
}
function toggleDiceAnim() {
  const next = !window.diceAnimEnabled;
  window.diceAnimEnabled = next;
  localStorage.setItem('diceAnimEnabled', next ? '1' : '0');
  _updateDiceAnimBtn(next);
}
function _updateDiceAnimBtn(on) {
  const btn = document.getElementById('btn-dice-anim');
  if (!btn) return;
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-checked', on ? 'true' : 'false');
}

// ── Map zoom: pinned to the map area's bottom-right corner ────────────────────
// #map-zoom sits in #table-wrap (not in the scrolling #canvas-area, where it
// would scroll away with the map). Its corner is measured from the map area
// itself, inside its scrollbars, so the left/right panels opening, resizing or
// popping out, the chat growing or the toolbar hiding never push it about.
(function pinMapZoom() {
  const zoom = document.getElementById('map-zoom');
  const area = document.getElementById('canvas-area');
  const wrap = document.getElementById('table-wrap');
  if (!zoom || !area || !wrap) return;
  const GAP = 12;
  function place() {
    const w = wrap.getBoundingClientRect(), a = area.getBoundingClientRect();
    const right = w.right - (a.left + area.clientLeft + area.clientWidth) + GAP;
    const bottom = w.bottom - (a.top + area.clientTop + area.clientHeight) + GAP;
    zoom.style.right = Math.max(GAP, right) + 'px';
    zoom.style.bottom = Math.max(GAP, bottom) + 'px';
  }
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(place);
    ro.observe(area); ro.observe(wrap);
  }
  window.addEventListener('resize', place);
  place();
})();

// ── Resizable panels ──────────────────────────────────────────────────────────
function _isModernTheme() { return document.body.dataset.theme === 'modern'; }

function initResizablePanels() {
  // Left panel
  const lp = document.getElementById('left-panel');
  const rhL = document.getElementById('rh-left');
  if (lp && rhL) {
    const saved = localStorage.getItem('tbl_lpW');
    if (saved) {
      document.documentElement.style.setProperty('--lp-width', saved);
      if (!_isModernTheme()) lp.style.width = saved;
    }
    // Clear any stale inline style so modern CSS width:0 auto-hide can work
    if (_isModernTheme()) lp.style.width = '';
    rhL.addEventListener('mousedown', e => {
      e.preventDefault();
      rhL.classList.add('rh-active');
      const x0 = e.clientX, w0 = lp.offsetWidth;
      function onMove(e) {
        const w = Math.max(120, Math.min(500, w0 + e.clientX - x0)) + 'px';
        document.documentElement.style.setProperty('--lp-width', w);
        if (!_isModernTheme()) lp.style.width = w;
      }
      function onUp() {
        rhL.classList.remove('rh-active');
        localStorage.setItem('tbl_lpW', lp.offsetWidth + 'px');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }
  // Right panel
  const rp = document.getElementById('side-panel');
  const rhR = document.getElementById('rh-right');
  if (rp && rhR) {
    const saved = localStorage.getItem('tbl_rpW');
    if (saved) {
      document.documentElement.style.setProperty('--rp-width', saved);
      if (!_isModernTheme()) rp.style.width = saved;
    }
    // Clear any stale inline style so modern CSS width:0 auto-hide can work
    if (_isModernTheme()) rp.style.width = '';
    rhR.addEventListener('mousedown', e => {
      e.preventDefault();
      rhR.classList.add('rh-active');
      // With the chat in the right column, the column is what is being sized.
      const box = document.body.classList.contains('chat-right') ? document.getElementById('right-col') : rp;
      const x0 = e.clientX, w0 = box.offsetWidth;
      function onMove(e) {
        const w = Math.max(280, Math.min(520, w0 - (e.clientX - x0))) + 'px';
        document.documentElement.style.setProperty('--rp-width', w);
        if (!_isModernTheme()) rp.style.width = w;
      }
      function onUp() {
        rhR.classList.remove('rh-active');
        localStorage.setItem('tbl_rpW', box.offsetWidth + 'px');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }
  // Chat bar
  const chatLog = document.querySelector('#chat-bar .chat-log');
  const rhC = document.getElementById('rh-chat');
  if (chatLog && rhC) {
    const saved = localStorage.getItem('tbl_chatH');
    if (saved) chatLog.style.height = saved;
    // In the right column (v409) the same handle divides Details and chat.
    const savedR = localStorage.getItem('tbl_chatRightH');
    if (savedR) document.documentElement.style.setProperty('--chat-right-h', savedR);
    rhC.addEventListener('mousedown', e => {
      e.preventDefault();
      rhC.classList.add('rh-active');
      const right = document.body.classList.contains('chat-right');
      const bar = document.getElementById('chat-bar');
      const y0 = e.clientY, h0 = right ? bar.offsetHeight : chatLog.offsetHeight;
      function onMove(e) {
        if (right) {
          const max = document.getElementById('right-col').offsetHeight - 140;
          document.documentElement.style.setProperty('--chat-right-h', Math.max(160, Math.min(max, h0 - (e.clientY - y0))) + 'px');
          return;
        }
        chatLog.style.height = Math.max(60, Math.min(700, h0 - (e.clientY - y0))) + 'px';
      }
      function onUp() {
        rhC.classList.remove('rh-active');
        if (right) localStorage.setItem('tbl_chatRightH', bar.offsetHeight + 'px');
        else localStorage.setItem('tbl_chatH', chatLog.style.height);
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }
}

// ── Modal backdrop click-to-close ─────────────────────────────────────────────
function initModalBackdrops() {
  // Modals holding text the user typed go through the guard, which refuses to
  // discard a filled-in form on a stray backdrop click and ignores a drag that
  // began inside the box. The rest keep the plain click-away behaviour.
  const GUARDED = [
    ['add-token-modal',    closeAddTokenModal],
    ['dice-roller-modal',  closeDiceRollerModal],
    ['init-roll-modal',    closeInitRollModal],
  ];
  const PLAIN = [
    ['monster-info-modal', closeMonsterInfoTableModal],
  ];
  for (const [id, fn] of GUARDED) {
    if (window.guardModal) guardModal(id, fn);
  }
  PLAIN.forEach(([id, fn]) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', e => { if (e.target === el) fn(); });
  });
}

// ── Draggable modals ──────────────────────────────────────────────────────────
function initDraggableModals() {
  function setup(modalId, getBox, getHandle) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    const box    = getBox(modal);
    const handle = box && (getHandle ? getHandle(box) : box.querySelector('.modal-drag-handle'));
    if (box && handle) makeDraggable(box, handle);
  }
  setup('dice-roller-modal',  m => m.firstElementChild,            null);
  setup('monster-info-modal', m => m.firstElementChild,            null);
  setup('music-modal',        m => m.firstElementChild,            null);
  setup('add-token-modal',    m => m.querySelector('.modal-box'),  b => b.querySelector('.ct'));
}

// ── Page init ─────────────────────────────────────────────────────────────────
window.addEventListener('load', async () => {
  _loadSession();
  initTheme();
  initDiceAnim();
  applyDMControls();
  setTool('move'); // initialize pointer-events on overlay canvas (move tool also selects)

  // Open init panel by default
  const initBody = document.getElementById('init-body-wrap');
  if (initBody) { initBody.classList.add('open'); initPanelOpen = true; }
  const initChev = document.getElementById('init-chevron');
  if (initChev) initChev.textContent = '▼';

  try {
    const [tableRes, initRes, charsRes] = await Promise.all([
      // Authenticated so the server can decide what this caller may see while a
      // waiting screen is up — see fetchAll() in table-realtime.js.
      fetch('/api/table', { headers: authHeaders() }),
      fetch('/api/initiative', { headers: authHeaders() }),   // pre-combat monsters are the DM's (v237)
      fetch('/api/characters')
    ]);

    if (tableRes.ok) {
      const { state, tokens: tok } = await tableRes.json();
      tableState = state; tokens = tok;
    }
    if (initRes.ok) initData = await initRes.json();
    if (charsRes.ok) {
      _charList = await charsRes.json();
    }

    await populateAddTokenModal(_charList);
  } catch (err) { console.error('Init error:', err); }

  // Before the map: a player joining while the table is parked must never get
  // a frame of it, and the DM's map has to load through the authenticated path.
  await initWaitingScreen();

  const { w, h } = getCanvasSize();
  resizeCanvases(w, h);

  if (tableState.hasMap) {
    await loadMapInto(mapImg);
    mapImg.style.display = '';
  }

  applyFogRegions(tableState.fogRegions || []);
  applyHiddenItems(tableState.hiddenItems || []);
  if (typeof applyMapNotes === 'function') applyMapNotes(tableState.mapNotes || []);
  renderGrid();
  renderFog();
  renderItems();
  renderTokens();
  renderInitiativeTracker();
  updateInitiativeButton();
  loadSideQroll();

  fetchDrawings();
  startSSE();
  // Weather, handouts and music live in modules the console table screen
  // deliberately does not load (console/table-console.html omits table-weather.js,
  // table-handouts.js and table-music.js). Unguarded, the first of them threw a
  // ReferenceError that aborted the rest of this function — so chat drag-and-drop,
  // the panel/modal setup below and the chat history fetch never ran there.
  // table-realtime.js guards the same call the same way.
  if (typeof loadTableWeather === 'function') loadTableWeather();
  if (typeof loadTableHandouts === 'function') loadTableHandouts();
  if (typeof initMusicPlayer === 'function') initMusicPlayer();
  initChatDragDrop();
  initResizablePanels();
  initDraggableModals();
  initModalBackdrops();

  // Load chat history in background — non-blocking so map and SSE start immediately
  // Send our own credential whoever we are: the server decides which private
  // messages belong in this history, and a player who sends nothing gets only the
  // public ones back.
  fetch('/api/chat', { headers: authHeaders() })
    .then(r => r.ok ? r.json() : [])
    .then(entries => { entries.forEach(appendChatEntry); scrollChatLog(); })
    .catch(() => {});

  if (typeof initChatRecipients === 'function') {
    initChatRecipients().then(() => bindChatRecipientPicker());
  }
});
