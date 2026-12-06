// Written by Irmak Hakman — 2026-12-07 02:00
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Notifications ─────────────────────────────────────────────────────────────
// The bell, its panel, and the toasts that pop when something lands.
//
// A page opts in by having an element with [data-notif-bell] — the same
// no-per-page-wiring trick as #campaign-badge in realtime.js. Everything else
// (fetching, live delivery, read state, sound, mutes) happens here.
//
// Read state is the SERVER's, not this browser's: seenAt lives on the delivery
// row, so a notification you read on your phone is read on your laptop too, and
// clearing site data cannot resurrect a week of old alerts. Only the mute
// settings are local, because they are a per-device preference.

const NOTIF_MUTE_KEY = 'notifMutes';
const NOTIF_POLL_MS  = 120000;   // safety net; realtime does the real work
const NOTIF_TOAST_MS = 10000;    // a pop-up stays this long unless closed (v398: was 30 s and crowded the screen)
const NOTIF_TOAST_MAX = 8;       // more than this on screen and the oldest goes
// Kinds that pop up on screen as well as landing in the bell, even though they
// are 'feed' (silent): every roll, and table chat — which carries group rolls.
const NOTIF_TOAST_KINDS = new Set(['dice', 'chat']);

let _notifItems   = [];
let _notifUnread  = 0;
// v378: the bell's number counts important (priority 'alert') unread only;
// rolls, table chat and music are the "feed", shown as a dot.
let _notifImportant = 0;
let _notifFeed      = 0;
let _notifTab       = 'important';   // important | feed | all
let _notifExpanded  = new Set();     // feed groups opened in the panel
let _notifFresh     = new Set();     // feed rows that were unread when the panel opened
let _notifOpen    = false;
let _notifMe      = null;        // my recipient key: a charId, or 'dm'
let _notifReady   = false;
let _notifAudioCtx = null;

// ── Who am I, and how do I prove it ──────────────────────────────────────────
function _notifSession() {
  try { return JSON.parse(sessionStorage.getItem('rpgSession') || 'null') || {}; } catch { return {}; }
}

function notifHeaders() {
  const s = _notifSession();
  const h = {};
  if (s.role === 'dm') {
    h['X-Master-Password'] = s.masterPw || sessionStorage.getItem('dmMasterPw') || '';
  } else if (s.role === 'character' && s.characterId) {
    h['X-Character-Id'] = s.characterId;
    if (s.charPw) h['X-Character-Password'] = s.charPw;
  }
  return h;
}

/** The recipient key the server addresses me by, or null if I am nobody. */
function notifRecipientKey() {
  const s = _notifSession();
  if (s.role === 'dm') return 'dm';
  if (s.role === 'character' && s.characterId) return String(s.characterId);
  return null;
}

// ── Mute settings (per device, unlike read state) ────────────────────────────
function notifMutes() {
  try { return JSON.parse(localStorage.getItem(NOTIF_MUTE_KEY) || '{}') || {}; } catch { return {}; }
}
function notifSetMute(key, muted) {
  const m = notifMutes();
  m[key] = !!muted;
  try { localStorage.setItem(NOTIF_MUTE_KEY, JSON.stringify(m)); } catch {}
  _notifRenderPanel();
}
/** 'sound' and 'popup' are delivery switches; a kind can be silenced by name. */
function notifMuted(key) { return !!notifMutes()[key]; }

// ── Presentation ─────────────────────────────────────────────────────────────
const NOTIF_ICONS = {
  'loot-granted': '💰', 'loot-declined': '📭', 'loot-requested': '🙋',
  'handout': '📜', 'your-turn': '⚔️', 'combat-started': '⚔️',
  'dice': '🎲', 'chat': '💬', 'music': '🎵', 'damage': '🩸', 'healing': '💚',
  'condition': '🌀', 'shop-open': '🛒', 'shop-closed': '🛒', 'calendar': '📅', 'weather': '🌦',
  'security': '🛡️', 'info': 'ℹ️', 'error': '⚠️', 'gift': '🎁',
};
function notifIcon(kind) { return NOTIF_ICONS[kind] || '🔔'; }

function notifAgo(iso) {
  const s = String(iso || '');
  const t = new Date(s + (s && !s.endsWith('Z') && s.includes('T') ? 'Z' : '')).getTime();
  if (!t) return '';
  const secs = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (secs < 60) return 'just now';
  if (secs < 3600) return Math.floor(secs / 60) + 'm';
  if (secs < 86400) return Math.floor(secs / 3600) + 'h';
  return Math.floor(secs / 86400) + 'd';
}

function _notifEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Chime ────────────────────────────────────────────────────────────────────
// Synthesised rather than a file: two short notes, no asset to ship or cache,
// and it respects the same local volume the music player uses.
function notifChime() {
  if (notifMuted('sound')) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    _notifAudioCtx = _notifAudioCtx || new Ctx();
    const ctx = _notifAudioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    let vol = 100;
    try { const v = localStorage.getItem('localVolume'); if (v !== null) vol = parseInt(v, 10); } catch {}
    const gainMax = Math.max(0, Math.min(1, (vol / 100) * 0.18));
    if (!gainMax) return;
    [[880, 0], [1174.7, 0.09]].forEach(([freq, at]) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + at;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(gainMax, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    });
  } catch {}
}

// ── Native / browser popups ──────────────────────────────────────────────────
// Only while the page is in the background: a popup for something the user is
// already looking at is just noise.
function notifPopup(n) {
  if (notifMuted('popup') || !document.hidden) return;
  try {
    if (window.rpgDesktop && typeof window.rpgDesktop.notify === 'function') {
      window.rpgDesktop.notify({
        title: n.title, body: n.body || '',
        href: (n.data && n.data.href) || '',
        newWindow: !!(n.data && n.data.window),
      });
      return;
    }
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const pop = new Notification(n.title, { body: n.body || '', tag: n.id, silent: true });
    pop.onclick = () => {
      window.focus();
      notifFollow(n.data);
      pop.close();
    };
  } catch {}
}

/** Asks the browser for permission, from a click so the prompt is allowed. */
function notifRequestPermission() {
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'default') Notification.requestPermission().then(() => _notifRenderPanel());
  } catch {}
}

// ── Where a notification takes you ───────────────────────────────────────────
/**
 * Follow a notification's link.
 *
 * `data.window` names a window to open instead of navigating: the music player
 * belongs in its own window, and replacing the character sheet you were reading
 * with it is not what "now playing" should do. The name is reused, so clicking
 * the same kind twice focuses the window you already have rather than stacking
 * a new one. A blocked popup falls back to navigating, which beats doing
 * nothing at all.
 *
 * In the desktop client that fallback has to be skipped. There, window.open is
 * answered by the main process, which returns null whenever it handled the
 * request itself — it focused the window already showing that screen, or sent
 * an external link to the system browser. Treating that null as "the popup was
 * blocked" navigated the window you were reading AS WELL as focusing the one
 * you asked for. There are no blocked popups in the desktop app, so null there
 * always means "already dealt with".
 */
function notifFollow(data) {
  const href = data && data.href;
  if (!href) return;
  if (data.window) {
    try {
      const win = window.open(href, String(data.window),
                              'width=440,height=620,resizable=yes,scrollbars=no');
      if (win) { try { win.focus(); } catch {} return; }
      if (window.rpgDesktop && window.rpgDesktop.isDesktop) return;
    } catch {}
  }
  if (location.pathname !== href) location.href = href;
}

// ── Toast ────────────────────────────────────────────────────────────────────
// Toasts stack: the newest goes on top and any already showing move down, so
// two rolls in quick succession are both on screen. Each stays NOTIF_TOAST_MS
// or until its × is clicked.
// n.action = { label, run } adds a button (Undo). A toast with an action and
// n.ms shows a bar counting down the time the action is still offered; n.ms
// also replaces NOTIF_TOAST_MS as how long the toast stays.
function notifToast(n) {
  let host = document.getElementById('notif-toasts');
  if (!host) {
    host = document.createElement('div');
    host.id = 'notif-toasts';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = 'notif-toast' + (n.kind === 'error' ? ' err' : '');
  el.innerHTML =
    `<span class="notif-toast-icon">${notifIcon(n.kind)}</span>` +
    `<div class="notif-toast-text"><div class="notif-toast-title">${_notifEsc(n.title)}</div>` +
    (n.body ? `<div class="notif-toast-body">${_notifEsc(n.body)}</div>` : '') + '</div>' +
    (n.action ? `<button type="button" class="notif-toast-act">${_notifEsc(n.action.label || 'Undo')}</button>` : '') +
    `<button type="button" class="notif-toast-close" title="Close" aria-label="Close">×</button>` +
    '';
  let gone = false;
  const dismiss = () => {
    if (gone) return;
    gone = true;
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
  };
  el.querySelector('.notif-toast-close').onclick = (e) => { e.stopPropagation(); dismiss(); };
  if (n.action) {
    el.classList.add('has-act');
    const btn = el.querySelector('.notif-toast-act');
    btn.onclick = async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      try { await n.action.run(); } finally { dismiss(); }
    };
  }
  if (n.data && n.data.href) {
    el.style.cursor = 'pointer';
    el.onclick = () => notifFollow(n.data);
  }
  host.prepend(el);
  // Too many at once (a round of a dozen rolls): the oldest make room.
  const live = [...host.querySelectorAll('.notif-toast:not(.out)')];
  live.slice(NOTIF_TOAST_MAX).forEach(old => { old.classList.add('out'); setTimeout(() => old.remove(), 400); });
  // An Undo notice (sticky) stays until it is closed or used (v384). Every
  // other pop-up closes within NOTIF_TOAST_MS (v398), but not while the pointer
  // is on it: someone reading it gets to finish, and it goes soon after.
  if (!n.sticky) {
    let timer = setTimeout(dismiss, Math.min(n.ms || NOTIF_TOAST_MS, NOTIF_TOAST_MS));
    el.addEventListener('mouseenter', () => clearTimeout(timer));
    el.addEventListener('mouseleave', () => { clearTimeout(timer); timer = setTimeout(dismiss, 2500); });
  }
  return { dismiss };
}

// ── Undo ─────────────────────────────────────────────────────────────────────
// A route that did something at once answers with { undoId, undoUntil }
// (lib/undo.js). notifUndoToast shows what happened with an Undo button until
// it is closed (v384; the server keeps the undo 10 minutes); notifUndo asks the
// server to reverse it.
//
// opts.headers: the page's own auth headers, when it has them (the table's
// authHeaders()); otherwise the session's, as the bell uses.
// opts.onUndone: called after a successful undo, to refresh the page.
// opts.undo: a local reverse instead of the server's (an HP change the page
// can simply set back). Return a message to show, or throw to report failure.
async function notifUndo(undoId, opts = {}) {
  try {
    const h = { ...(opts.headers || notifHeaders()) };
    const res = await fetch('/api/undo/' + encodeURIComponent(undoId), { method: 'POST', headers: h });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      notifToast({ kind: 'error', title: body.error || 'Could not undo that' });
      return false;
    }
    notifToast({ kind: 'info', title: 'Undone', body: body.undone || '', ms: 4000 });
    if (typeof opts.onUndone === 'function') { try { opts.onUndone(); } catch (e) { console.error(e); } }
    return true;
  } catch {
    notifToast({ kind: 'error', title: 'Could not undo that: no connection' });
    return false;
  }
}

function notifUndoToast(n, info, opts = {}) {
  const hasServerUndo = info && info.undoId;
  if (!hasServerUndo && typeof opts.undo !== 'function') return notifToast(n);
  return notifToast({
    ...n,
    sticky: true,
    action: {
      label: 'Undo',
      run: async () => {
        if (hasServerUndo) return notifUndo(info.undoId, opts);
        try {
          const msg = await opts.undo();
          notifToast({ kind: 'info', title: 'Undone', body: msg || '', ms: 4000 });
        } catch (e) {
          notifToast({ kind: 'error', title: (e && e.message) || 'Could not undo that' });
        }
      },
    },
  });
}

/** Undo still on offer for a notification row (the DM undoing a player's give). */
function _notifUndoLive(n) {
  const d = n && n.data;
  return !!(d && d.undoId && Number(d.undoUntil) > Date.now());
}

async function notifUndoRow(rowId, ev) {
  if (ev) { ev.stopPropagation(); ev.preventDefault(); }
  const n = _notifItems.find(i => String(i.rowId) === String(rowId));
  if (!n || !_notifUndoLive(n)) return;
  const ok = await notifUndo(n.data.undoId);
  n.data = { ...n.data, undoId: '' };
  if (ok) n.body = (n.body ? n.body + '\n' : '') + 'Undone.';
  if (_notifOpen) _notifRenderPanel();
}

// ── Bell + panel ─────────────────────────────────────────────────────────────
function _notifBells() { return [...document.querySelectorAll('[data-notif-bell]')]; }

function _notifRenderCount() {
  for (const bell of _notifBells()) {
    let pill = bell.querySelector('.notif-count');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'notif-count';
      bell.appendChild(pill);
    }
    const n = _notifImportant;
    const dot = !n && _notifFeed > 0;
    pill.textContent = dot ? '' : n > 99 ? '99+' : String(n);
    pill.classList.toggle('dot', dot);
    pill.style.display = n || dot ? '' : 'none';
    pill.title = dot ? 'New rolls or chat' : '';
    bell.classList.toggle('has-unread', n > 0);
  }
}

function _notifPanel() {
  let panel = document.getElementById('notif-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'notif-panel';
    panel.innerHTML =
      `<div class="notif-hdr">
         <span class="notif-hdr-title">Notifications</span>
         <button class="notif-link" onclick="notifMarkAll()">Mark all read</button>
         <button class="notif-link" onclick="notifClear()" title="Remove these from your list">Clear</button>
         <button class="notif-link" onclick="notifToggleSettings()" title="Sound and popups"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-gear"></use></svg></button>
       </div>
       <div id="notif-settings" style="display:none"></div>
       <div class="notif-tabs" role="tablist"></div>
       <div id="notif-list"></div>`;
    document.body.appendChild(panel);
    // A click anywhere else closes it, but not a click on a bell (that toggles).
    document.addEventListener('click', (e) => {
      if (!_notifOpen) return;
      // The path is taken when the click happened: a tab or "Show all" redraws
      // the panel, and by the time this runs the clicked button is detached,
      // so panel.contains(e.target) alone would read it as a click outside.
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.includes(panel) || panel.contains(e.target) || !e.target.isConnected
          || e.target.closest('[data-notif-bell]')) return;
      notifClose();
    });
  }
  return panel;
}

/** Alerts are "important"; everything else (rolls, table chat, music) is the feed. */
function notifIsImportant(n) { return !!n && n.priority === 'alert'; }

/**
 * The feed tab folds runs of the same kind into one group, newest first:
 * [{ key, kind, items }]. A run is broken by any other kind.
 */
function notifGroupFeed(items) {
  const out = [];
  for (const n of items) {
    const last = out[out.length - 1];
    if (last && last.kind === n.kind) last.items.push(n);
    else out.push({ key: (n.kind || '') + '|' + n.rowId, kind: n.kind, items: [n] });
  }
  return out;
}

const NOTIF_GROUP_WORDS = { dice: ['roll', 'rolls'], chat: ['chat message', 'chat messages'], music: ['music change', 'music changes'] };
/** "12 rolls": a group's size counts the events folded into each row too. */
function notifGroupLabel(kind, items) {
  const total = items.reduce((t, n) => t + (n.count > 1 ? n.count : 1), 0);
  const w = NOTIF_GROUP_WORDS[kind] || ['update', 'updates'];
  return `${total} ${total === 1 ? w[0] : w[1]}`;
}

function _notifRowHTML(n) {
  const unread = !n.seen || _notifFresh.has(n.rowId);
  return `
      <div class="notif-row${unread ? ' unread' : ''}" data-row="${_notifEsc(n.rowId)}"
           onclick="notifOpenItem(${_notifEsc(JSON.stringify(String(n.rowId)))})">
        <span class="notif-row-icon">${notifIcon(n.kind)}</span>
        <div class="notif-row-text">
          <div class="notif-row-title">${_notifEsc(n.title)}${
            n.count > 1 ? `<span class="notif-row-count">×${n.count}</span>` : ''}</div>
          ${n.body ? `<div class="notif-row-body">${_notifEsc(n.body)}</div>` : ''}
          ${_notifUndoLive(n) ? `<button type="button" class="notif-link notif-row-undo"
              onclick="notifUndoRow(${_notifEsc(JSON.stringify(String(n.rowId)))}, event)">Undo</button>` : ''}
        </div>
        <span class="notif-row-when">${_notifEsc(notifAgo(n.createdAt))}</span>
      </div>`;
}

function _notifGroupHTML(g) {
  const open = _notifExpanded.has(g.key);
  const latest = g.items[0];
  const unread = g.items.some(n => !n.seen || _notifFresh.has(n.rowId));
  const keyArg = _notifEsc(JSON.stringify(g.key));
  return `
      <div class="notif-row notif-group${unread ? ' unread' : ''}" onclick="notifToggleGroup(${keyArg})">
        <span class="notif-row-icon">${notifIcon(g.kind)}</span>
        <div class="notif-row-text">
          <div class="notif-row-title">${_notifEsc(notifGroupLabel(g.kind, g.items))}</div>
          <div class="notif-row-body">Latest: ${_notifEsc(latest.title)}</div>
          <div class="notif-group-more">${open ? 'Show less ‹' : `Show all ${g.items.length} ›`}</div>
        </div>
        <span class="notif-row-when">${_notifEsc(notifAgo(latest.createdAt))}</span>
      </div>${open ? `<div class="notif-group-items">${g.items.map(n => _notifRowHTML(n)).join('')}</div>` : ''}`;
}

function notifSetTab(key) {
  _notifTab = key;
  _notifRenderPanel();
}

function notifToggleGroup(key) {
  if (_notifExpanded.has(key)) _notifExpanded.delete(key); else _notifExpanded.add(key);
  _notifRenderPanel();
}

/** Server counts win; an older server without them gets counted from the list. */
function _notifTakeCounts(data) {
  if (!data) return;
  if (typeof data.unread === 'number') _notifUnread = data.unread;
  if (typeof data.important === 'number') _notifImportant = data.important;
  else if (Array.isArray(data.items)) _notifImportant = data.items.filter(n => !n.seen && notifIsImportant(n)).length;
  if (typeof data.feed === 'number') _notifFeed = data.feed;
  else if (Array.isArray(data.items)) _notifFeed = data.items.filter(n => !n.seen && !notifIsImportant(n)).length;
}

/** Opening the bell reads the feed. The rows stay highlighted until it closes. */
async function _notifReadFeed() {
  let any = false;
  for (const n of _notifItems) {
    if (!n.seen && !notifIsImportant(n)) { n.seen = true; _notifFresh.add(n.rowId); any = true; }
  }
  if (!any && !_notifFeed) return;
  _notifFeed = 0;
  _notifRenderCount();
  try {
    const res = await fetch('/api/notifications/seen-feed', { method: 'POST', headers: notifHeaders() });
    if (res.ok) { _notifTakeCounts(await res.json()); _notifRenderCount(); }
  } catch {}
}

function _notifRenderPanel() {
  const panel = _notifPanel();
  const list = panel.querySelector('#notif-list');
  if (!list) return;

  const tabs = panel.querySelector('.notif-tabs');
  if (tabs) {
    const tab = (key, label, n) => `<button type="button" role="tab" aria-selected="${_notifTab === key}"
        class="notif-tab${_notifTab === key ? ' on' : ''}" onclick="notifSetTab('${key}')">${label}${
        n ? `<span class="notif-tab-n">${n > 99 ? '99+' : n}</span>` : ''}</button>`;
    tabs.innerHTML = tab('important', 'Important', _notifImportant) + tab('feed', 'Rolls &amp; chat', 0) + tab('all', 'All', 0);
  }
  const shown = _notifItems.filter(n => _notifTab === 'all' || (_notifTab === 'important') === notifIsImportant(n));
  if (shown.length === 0) {
    list.innerHTML = `<div class="notif-empty">${_notifItems.length === 0 ? 'Nothing yet.'
      : _notifTab === 'important' ? 'Nothing important.' : 'No rolls or chat.'}</div>`;
  } else if (_notifTab === 'feed') {
    list.innerHTML = notifGroupFeed(shown).map(g => g.items.length === 1 ? _notifRowHTML(g.items[0]) : _notifGroupHTML(g)).join('');
  } else {
    list.innerHTML = shown.map(n => _notifRowHTML(n)).join('');
  }

  const settings = panel.querySelector('#notif-settings');
  if (settings && settings.style.display !== 'none') {
    const perm = (typeof Notification !== 'undefined') ? Notification.permission : 'unsupported';
    const desktop = !!(window.rpgDesktop && window.rpgDesktop.notify);
    settings.innerHTML = `
      <label class="notif-set"><input type="checkbox" ${notifMuted('sound') ? '' : 'checked'}
        onchange="notifSetMute('sound', !this.checked)"> Chime on important ones</label>
      <label class="notif-set"><input type="checkbox" ${notifMuted('toast') ? '' : 'checked'}
        onchange="notifSetMute('toast', !this.checked)"> Show rolls and chat on screen (30 s)</label>
      <label class="notif-set"><input type="checkbox" ${notifMuted('popup') ? '' : 'checked'}
        onchange="notifSetMute('popup', !this.checked)"> Popup when this window is in the background</label>
      <div class="notif-set-note">${desktop
        ? 'Desktop app: popups use Windows notifications.'
        : perm === 'granted' ? 'Browser notifications are allowed.'
        : perm === 'denied' ? 'Your browser is blocking notifications.'
        : perm === 'unsupported' ? 'This browser has no notification support.'
        : '<button class="notif-link" onclick="notifRequestPermission()">Allow browser notifications</button>'}</div>`;
  }
}

function notifToggleSettings() {
  const el = _notifPanel().querySelector('#notif-settings');
  el.style.display = el.style.display === 'none' ? '' : 'none';
  _notifRenderPanel();
}

function notifOpen() {
  _notifOpen = true;
  const panel = _notifPanel();
  panel.classList.add('open');
  // Anchor under whichever bell is on this page. Positioned from the LEFT and
  // clamped to the viewport: the bell sits at the far left of the character
  // sheet's bar and at the far right of the DM header, and anchoring by `right`
  // put the panel completely off-screen in the first case.
  const bell = _notifBells()[0];
  if (bell && window.innerWidth > 520) {
    const r = bell.getBoundingClientRect();
    const w = panel.offsetWidth || 330;
    // Prefer hanging under the bell's left edge; slide it back on screen if that
    // would overflow, and never let it start off the left edge either.
    const left = Math.min(Math.max(8, Math.round(r.left)), Math.max(8, window.innerWidth - w - 8));
    panel.style.top = Math.round(r.bottom + 6) + 'px';
    panel.style.left = left + 'px';
    panel.style.right = 'auto';
  } else {
    // Narrow screens: let the stylesheet's full-width sheet rules apply.
    panel.style.left = '';
    panel.style.right = '';
    panel.style.top = '';
  }
  _notifRenderPanel();
  notifLoad().then(_notifReadFeed);
}

function notifClose() {
  _notifOpen = false;
  _notifFresh.clear();
  _notifExpanded.clear();
  _notifPanel().classList.remove('open');
}

function notifToggle() { _notifOpen ? notifClose() : notifOpen(); }

// ── Actions ──────────────────────────────────────────────────────────────────
async function notifOpenItem(rowId) {
  const n = _notifItems.find(i => i.rowId === rowId);
  if (!n) return;
  if (!n.seen) {
    n.seen = true;
    _notifUnread = Math.max(0, _notifUnread - 1);
    if (notifIsImportant(n)) _notifImportant = Math.max(0, _notifImportant - 1);
    else _notifFeed = Math.max(0, _notifFeed - 1);
    _notifRenderCount();
    _notifRenderPanel();
    try {
      await fetch('/api/notifications/' + encodeURIComponent(rowId) + '/seen',
                  { method: 'POST', headers: notifHeaders() });
    } catch {}
  }
  notifFollow(n.data);
}

async function notifMarkAll() {
  for (const n of _notifItems) n.seen = true;
  _notifUnread = 0;
  _notifImportant = 0;
  _notifFeed = 0;
  _notifRenderCount();
  _notifRenderPanel();
  try { await fetch('/api/notifications/seen-all', { method: 'POST', headers: notifHeaders() }); } catch {}
}

async function notifClear() {
  _notifItems = [];
  _notifUnread = 0;
  _notifImportant = 0;
  _notifFeed = 0;
  _notifRenderCount();
  _notifRenderPanel();
  try { await fetch('/api/notifications', { method: 'DELETE', headers: notifHeaders() }); } catch {}
}

async function notifLoad() {
  if (!_notifMe) return;
  try {
    const res = await fetch('/api/notifications?limit=50', { headers: notifHeaders() });
    if (!res.ok) return;
    const data = await res.json();
    _notifItems = data.items || [];
    _notifTakeCounts(data);
    _notifRenderCount();
    if (_notifOpen) _notifRenderPanel();
  } catch {}
}

function _notifCountNew(item) {
  _notifUnread += 1;
  if (notifIsImportant(item)) _notifImportant += 1; else _notifFeed += 1;
}

// ── Live delivery ────────────────────────────────────────────────────────────
// Called by each page's realtime handler map. One event carries its recipient
// list; a client keeps only what is addressed to it.
function handleNotification(payload) {
  if (!_notifMe || !payload) return;
  const mine = Array.isArray(payload.recipients) && payload.recipients.includes(_notifMe);
  if (!mine) return;

  const item = {
    rowId: 'live-' + payload.id, id: payload.id, kind: payload.kind, priority: payload.priority,
    title: payload.title, body: payload.body, data: payload.data || {},
    actorName: payload.actorName, createdAt: payload.createdAt, count: payload.count || 1, seen: false,
  };

  // A coalesced event arrives under the id it folded into. Replace that row and
  // move it to the top rather than stacking a near-duplicate; it counts as
  // unread again, but only once no matter how many events it now stands for.
  const existing = _notifItems.findIndex(i => i.id === payload.id);
  if (existing !== -1) {
    const was = _notifItems[existing];
    item.rowId = was.rowId;                    // keep the delivery id we can mark read
    _notifItems.splice(existing, 1);
    _notifItems.unshift(item);
    if (was.seen) _notifCountNew(item);        // it had been read; now it is new again
  } else {
    _notifItems.unshift(item);
    _notifCountNew(item);
  }
  _notifRenderCount();
  if (_notifOpen) _notifRenderPanel();
  // A roll or chat line arriving while the bell is open is read on sight.
  if (_notifOpen && !notifIsImportant(item)) _notifReadFeed();

  if (_notifMe === 'dm' && _notifUndoLive(item)) {
    // The DM can reverse a player's action (a give) straight from the pop-up.
    notifUndoToast(item, item.data, {});
  } else if (payload.priority === 'alert') {
    notifToast(item);
    notifChime();
    notifPopup(item);
  } else if (NOTIF_TOAST_KINDS.has(payload.kind) && !notifMuted('toast')) {
    // A roll pops up in its own words, even when the bell folded it into a
    // "rolled 12 times" row (payload.latest is that one event).
    const one = payload.latest || {};
    notifToast({ ...item, title: one.title || item.title, body: one.title ? one.body : item.body });
  }
  // Replace the optimistic row with the real one, so marking it read addresses
  // a delivery the server knows about.
  notifLoad();
}

// ── Boot ─────────────────────────────────────────────────────────────────────
function initNotifications() {
  if (_notifReady) return;
  _notifMe = notifRecipientKey();
  const bells = _notifBells();
  if (!_notifMe || bells.length === 0) return;    // nobody to tell, or nowhere to show it
  _notifReady = true;

  for (const bell of bells) {
    bell.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); notifToggle(); });
  }

  // Pages that already talk to the server add `notification` to their own
  // handler map. Pages that have no realtime connection of their own opt in
  // with data-notif-bell="connect" and get one just for this — an explicit
  // marker rather than a guess, so no page ends up with two sockets.
  if (bells.some(b => b.getAttribute('data-notif-bell') === 'connect')
      && typeof connectRealtime === 'function') {
    connectRealtime({ notification: (p) => handleNotification(p) });
  }

  _notifRenderCount();
  notifLoad();
  // A backstop for a dropped realtime connection; the live path does the work.
  setInterval(notifLoad, NOTIF_POLL_MS);
}

document.addEventListener('DOMContentLoaded', initNotifications);
