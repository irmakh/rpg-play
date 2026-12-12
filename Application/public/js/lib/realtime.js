// Written by Irmak Hakman — 2026-12-12 04:19
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Shared real-time transport ────────────────────────────────────────────────
// Handles both WebSocket (localdb) and SSE (instantdb) connections.
// Call with a handlers map: { eventName: fn(data) }

// The frontend version this page loaded — read from the ?v=N the server injected
// onto our own asset URLs (same trick as table-popout.js _assetVer). Lets the
// maintenance page flag clients running stale code.
function _clientVer() {
  try {
    const els = document.querySelectorAll('script[src], link[href]');
    for (const el of els) {
      const m = (el.src || el.getAttribute('href') || '').match(/[?&]v=(\d+)/);
      if (m) return m[1];
    }
  } catch {}
  return '';
}

/**
 * The session token this tab holds — the DM's or the character's — or ''.
 * Same places revokeStoredSession() looks: rpgSession, then the legacy DM key.
 */
function _storedSessionToken() {
  try {
    const s = JSON.parse(sessionStorage.getItem('rpgSession') || 'null');
    const t = (s && (s.role === 'dm' ? s.masterPw : s.charPw))
      || sessionStorage.getItem('dmMasterPw') || sessionStorage.getItem('tableMasterPw') || '';
    return _isToken(t) ? t : '';
  } catch { return ''; }
}

// The real-time URL's query. Since v237 the live stream needs a login: the
// session TOKEN goes here, because a WebSocket or EventSource cannot send
// headers, and the server takes who we are from it. The role / character the
// page used to put here were believed as sent, which is how a crafted socket
// could claim to be the DM; they are gone. The page, login time and version
// remain for the maintenance page.
function _realtimeParams() {
  let loginAt = '';
  try {
    const s = JSON.parse(sessionStorage.getItem('rpgSession') || 'null');
    if (s && s.loginAt) loginAt = String(s.loginAt);
  } catch {}
  return new URLSearchParams({
    page: location.pathname, loginAt,
    token: _storedSessionToken(),
    ver: _clientVer(),
    // Which campaign this connection is watching. The server only delivers a
    // campaign's events to its own clients, so a connection with no campaign
    // receives nothing. The cookie is also sent on the WS upgrade, but passing
    // it explicitly keeps the two paths reading the same value.
    campaign: campaignFromCookie(),
    // This page's connection, so a later display change finds it (below), and
    // the display template + UI size it shows, for the maintenance page.
    cid: _rtCid,
    ..._rtDisplay(),
  }).toString();
}

// One id per page load. It only lets this page's own connection be found
// again; the server also checks the session token, so it grants nothing.
const _rtCid = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);

// The display template and UI size this page shows (js/lib/template.js);
// nothing on a page without it.
function _rtDisplay() {
  const d = window.RpgTemplate && window.RpgTemplate.current();
  return d ? { tpl: d.template, fs: String(d.size), fsChosen: d.sizeChosen ? '1' : '' } : {};
}

// A template or size changed while connected: update what the maintenance
// page lists for this connection. Display-only, so a lost update is harmless;
// a reconnect sends the current values again anyway.
if (typeof window.addEventListener === 'function') window.addEventListener('rpg-template', () => {
  const token = _storedSessionToken();
  if (!token) return;
  const d = _rtDisplay();
  fetch('/api/realtime/display', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cid: _rtCid, token, tpl: d.tpl, fs: d.fs, fsChosen: d.fsChosen === '1' }),
  }).catch(() => {});
});

// ── Campaign context (shared by every page that loads this lib) ───────────────

/** The campaign id currently selected in this browser, or '' if none. */
function campaignFromCookie() {
  const m = /(?:^|;\s*)campaign=([^;]*)/.exec(document.cookie || '');
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

/** Sends the visitor back to the campaign picker, remembering where they were. */
function goToCampaignPicker() {
  const next = encodeURIComponent(location.pathname + location.search);
  location.replace(`/?next=${next}`);
}

/**
 * Fills any #campaign-badge element with the active campaign's name and makes
 * it a shortcut back to the picker. Pages opt in just by having the element —
 * no per-page wiring.
 */
/**
 * Drops a session that belongs to a different campaign than the one selected.
 *
 * Sessions carry the campaign they were created in. After switching campaigns
 * the stored role and password are meaningless here — worse, a DM password
 * would keep being sent to a campaign it has no authority over. Clear it and
 * send the visitor back to pick a login.
 */
function enforceCampaignSession() {
  try {
    const s = JSON.parse(sessionStorage.getItem('rpgSession') || 'null');
    const cookie = campaignFromCookie();
    if (!s || !s.campaignId || !cookie || s.campaignId === cookie) return;
    _dropStoredSession();
    goToCampaignPicker();
  } catch {}
}
document.addEventListener('DOMContentLoaded', enforceCampaignSession);

async function initCampaignBadge() {
  const el = document.getElementById('campaign-badge');
  if (!el) return;
  try {
    const res = await fetch('/api/campaign/current');
    if (!res.ok) return;
    const c = await res.json();
    el.textContent = c.name;
    el.title = 'Switch campaign';
    el.style.display = '';
    el.onclick = () => { location.href = '/'; };
  } catch {}
}
document.addEventListener('DOMContentLoaded', initCampaignBadge);

// ── Login sessions ────────────────────────────────────────────────────────────
// Since v226 a login returns a SESSION TOKEN ('rpgs_…'), stored where the typed
// password used to be (rpgSession.masterPw / .charPw, dmMasterPw, tableMasterPw).
// The server accepts nothing else in the credential headers.

function _dropStoredSession() {
  sessionStorage.removeItem('rpgSession');
  sessionStorage.removeItem('tableMasterPw');
  sessionStorage.removeItem('dmMasterPw');
  // The Android console app's remembered login (js/console/console-login.js):
  // a session the server has ended must not come back on the next start.
  try { localStorage.removeItem('rpgConsoleSession'); } catch {}
}

/** Back to the login page, returning here afterwards. */
function goToLogin() {
  // A console screen has its own login form (js/console/console-login.js),
  // which shows itself once the session is gone.
  if (location.pathname.startsWith('/console/')) { location.reload(); return; }
  const next = encodeURIComponent(location.pathname + location.search);
  location.replace(`/login.html?next=${next}`);
}

const _isToken = v => typeof v === 'string' && v.startsWith('rpgs_');

/**
 * Ends this tab's session on the server as well as in the browser. Every
 * logout button calls this before clearing storage, so a copied token dies too.
 */
function revokeStoredSession() {
  let token = '';
  try {
    const s = JSON.parse(sessionStorage.getItem('rpgSession') || 'null');
    // A campaign opened with the super admin's session: leaving the campaign
    // must not log the super admin out of the maintenance page too.
    if (s && s.superAdmin) return;
    token = (s && (s.role === 'dm' ? s.masterPw : s.charPw)) || sessionStorage.getItem('dmMasterPw') || '';
  } catch {}
  if (!_isToken(token)) return;
  try {
    fetch('/api/auth/logout', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    }).catch(() => {});
  } catch {}
}

// A tab opened before v226 still holds the PLAIN PASSWORD. The server no longer
// accepts it, so drop it now — before this page's own scripts read it — and log
// in again, rather than letting the page load half-working first.
(function dropPasswordSession() {
  try {
    const s = JSON.parse(sessionStorage.getItem('rpgSession') || 'null');
    const legacy = sessionStorage.getItem('dmMasterPw') || sessionStorage.getItem('tableMasterPw');
    const token = s ? (s.role === 'dm' ? s.masterPw : s.charPw) : '';
    const stale = (s && s.role && !_isToken(token)) || (legacy && !_isToken(legacy));
    if (!stale) return;
    _dropStoredSession();
    if (s && s.role) goToLogin();
  } catch {}
})();

// Two answers are handled once here rather than at all ~276 fetch() call sites:
//   409 NO_CAMPAIGN      the campaign cookie was cleared, expired, or points at a
//                        campaign that has since been deleted -> the picker
//   401 SESSION_EXPIRED  the stored session is no longer valid (expired, logged
//                        out elsewhere, password changed) -> the login page
(function installCampaignGuard() {
  if (typeof window === 'undefined' || !window.fetch || window.__campaignGuardInstalled) return;
  window.__campaignGuardInstalled = true;
  const nativeFetch = window.fetch.bind(window);
  let redirecting = false;
  window.fetch = async (...args) => {
    const res = await nativeFetch(...args);
    if ((res.status === 409 || res.status === 401) && !redirecting) {
      // Only these two codes redirect — every other 409/401 belongs to its caller.
      try {
        const body = await res.clone().json();
        if (res.status === 409 && body && body.code === 'NO_CAMPAIGN') {
          redirecting = true; goToCampaignPicker();
        } else if (res.status === 401 && body && body.code === 'SESSION_EXPIRED') {
          redirecting = true; _dropStoredSession(); goToLogin();
        }
      } catch {}
    }
    return res;
  };
})();

// DM-triggered remote reload (from the maintenance page). Reloads to pick up the
// latest deployed version. mode 'outdated' only reloads clients whose loaded
// version differs from the server's current one (avoids reloading up-to-date
// clients); mode 'all' always reloads.
let _forceReloading = false;
function _onForceReload(d) {
  if (_forceReloading) return;
  d = d || {};
  if (d.mode === 'outdated' && d.version != null && String(_clientVer()) === String(d.version)) return;
  _forceReloading = true;
  try { location.reload(); } catch {}
}

// ── One page, one connection ─────────────────────────────────────────────────
// connectRealtime() is called more than once on some pages: the page registers
// its own handlers, and a notification bell marked data-notif-bell="connect"
// asks for a connection of its own. Every extra call used to open a SECOND
// WebSocket, so events.html, monsters.html, prepare-map.html and playlists.html
// each held two — and the maintenance page listed the same page twice for the
// same person. Later calls now merge their handlers into the first call's
// connection instead of opening another one.
let _rtHandlers = null;   // event -> [fn]. Non-null from the first call onward.
let _rtSource   = null;   // the EventSource, when SSE is the transport.

function _rtOn(event, fn) {
  if (typeof fn !== 'function') return;
  const firstForEvent = !_rtHandlers[event];
  (_rtHandlers[event] || (_rtHandlers[event] = [])).push(fn);
  // SSE subscribes per event NAME, so a name first seen after the stream is
  // already open needs its own listener added now.
  if (firstForEvent && _rtSource) _rtSubscribe(event);
}

function _rtMerge(handlers) {
  for (const [event, fn] of Object.entries(handlers || {})) _rtOn(event, fn);
}

// One handler throwing must not stop the others from being told.
function _rtEmit(event, data) {
  const fns = _rtHandlers && _rtHandlers[event];
  if (!fns) return;
  for (const fn of fns) { try { fn(data); } catch (err) { console.error(err); } }
}

function _rtSubscribe(event) {
  _rtSource.addEventListener(event, e => _rtEmit(event, JSON.parse(e.data)));
}

/**
 * The WebSocket address to open. The server may name it with http(s)://
 * (production's WS_URL does). Recent Chrome turns that into ws(s):// itself,
 * but an older Android WebView - the console app on the Thor - refuses it, so
 * the page was never live there: music, turns and chat did not arrive. And a
 * page served over https must use wss://, never ws://.
 */
function _wsBase(wsUrl) {
  // A WS_URL naming localhost only works on the server's own machine. A page
  // opened by IP or name (a phone on the LAN: 192.168.x.x:3000) would dial its
  // own localhost and never be live, so it uses the address it was loaded from.
  const local = /^(wss?|https?):\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i;
  const pageIsLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
  if (wsUrl && local.test(String(wsUrl)) && !pageIsLocal) wsUrl = null;
  if (wsUrl) return String(wsUrl).replace(/^http(s?):\/\//i, 'ws$1://');
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

// The next reconnect attempt, so "Try now" on the connection bar can run it at
// once instead of waiting out the 3 seconds (v378).
let _rtRetry = null;   // { timer, connect }
function _rtScheduleRetry(connect) {
  if (_rtRetry) clearTimeout(_rtRetry.timer);
  _rtRetry = { connect, timer: setTimeout(() => { _rtRetry = null; connect(); }, 3000) };
}
function rtRetryNow() {
  if (_rtRetry) {
    const { connect, timer } = _rtRetry;
    clearTimeout(timer);
    _rtRetry = null;
    connect();
  } else if (_rtSource && _rtSource.readyState === 2) {
    location.reload();    // EventSource gave up for good; a fresh page starts it again
  }
}

async function connectRealtime(handlers) {
  if (_rtHandlers) { _rtMerge(handlers); return; }   // already open, or opening
  _rtHandlers = {};
  _rtMerge(handlers);

  let provider = 'instantdb', wsUrl = null;
  try {
    const cfg = await fetch('/api/config').then(r => r.json());
    provider = cfg.dbProvider;
    wsUrl = cfg.wsUrl || null;
  } catch {}
  // No login, no stream (v237) — the server would only refuse it. The page
  // itself still works from its ordinary requests; it just is not live.
  if (!_storedSessionToken()) {
    console.info('[realtime] not connecting: this tab is not logged in');
    return;
  }
  _rtSetConn('connecting');
  if (provider === 'localdb') {
    function connect() {
      const base = _wsBase(wsUrl);
      let ws;
      try {
        ws = new WebSocket(base + (base.includes('?') ? '&' : '?') + _realtimeParams());
      } catch (err) {
        // A URL this browser will not open. Retry like a dropped connection
        // rather than leaving the page silently not live.
        console.warn('[realtime] cannot open', base, err);
        _rtConnLost();
        _rtScheduleRetry(connect);
        return;
      }
      ws.onopen = () => _rtConnUp();
      ws.onmessage = e => {
        const { event, data } = JSON.parse(e.data);
        if (event === 'force-reload') return _onForceReload(data);   // handled for every page
        _rtEmit(event, data);
      };
      ws.onclose = (e) => {
        // 4401: the server refused or ended our session (expired, logged out,
        // ended on the maintenance page). Reconnecting would only be refused
        // again every 3 seconds — go and log in, as a 401 from fetch() does.
        if (e && e.code === 4401) { _dropStoredSession(); goToLogin(); return; }
        _rtConnLost();
        _rtScheduleRetry(connect);
      };
    }
    connect();
  } else {
    _rtSource = new EventSource('/api/events?' + _realtimeParams());
    for (const event of Object.keys(_rtHandlers)) _rtSubscribe(event);
    _rtSource.addEventListener('force-reload', e => _onForceReload(JSON.parse(e.data)));   // every page
    _rtSource.onopen = () => _rtConnUp();
    // EventSource retries by itself; CLOSED means it gave up.
    _rtSource.onerror = () => { _rtConnLost(_rtSource && _rtSource.readyState === 2); };
  }
}

// ── Connection light ─────────────────────────────────────────────────────────
// Live updates used to drop and come back silently, so nobody knew their
// changes might not be reaching the others. A small light now shows it:
// green while connected, amber while reconnecting, red when offline. It sits
// just before the notification bell, or in the bottom-left corner on a page
// without one.
//
// After a drop, pages get a 'rt-reconnected' event (subscribe like any other:
// connectRealtime({ 'rt-reconnected': fn })) to fetch what they missed.
const RT_OFFLINE_AFTER = 3;   // failed attempts in a row before "offline"
let _rtConnState = 'idle';    // idle | connecting | live | reconnecting | offline
let _rtFails = 0;
let _rtWasLive = false;

function _rtConnUp() {
  const recovered = _rtWasLive && _rtConnState !== 'live';
  _rtFails = 0;
  _rtWasLive = true;
  _rtSetConn('live');
  if (recovered) {
    _rtEmit('rt-reconnected', {});
    if (typeof notifLoad === 'function') { try { notifLoad(); } catch {} }
  }
}

function _rtConnLost(gaveUp) {
  _rtFails++;
  const offline = gaveUp || _rtFails >= RT_OFFLINE_AFTER
    || (typeof navigator !== 'undefined' && navigator.onLine === false);
  _rtSetConn(offline ? 'offline' : 'reconnecting');
}

const RT_CONN_TEXT = {
  connecting:   ['', 'Connecting to live updates'],
  live:         ['', 'Live: connected'],
  reconnecting: ['Reconnecting…', 'Live updates dropped; reconnecting'],
  offline:      ['Offline: changes may not sync', 'Not connected. What you change may not reach the others until the connection is back.'],
};

function _rtSetConn(state) {
  _rtConnState = state;
  if (typeof document === 'undefined' || !document.createElement) return;
  try {
    _rtConnStyle();
    let el = document.getElementById('rt-conn');
    if (!el) {
      if (!document.body) return;
      el = document.createElement('span');
      el.id = 'rt-conn';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      const bell = document.querySelector('[data-notif-bell]');
      if (bell && bell.parentNode) bell.parentNode.insertBefore(el, bell);
      else { el.classList.add('rt-conn-float'); document.body.appendChild(el); }
    }
    const [text, title] = RT_CONN_TEXT[state] || RT_CONN_TEXT.connecting;
    el.className = 'rt-conn rt-' + state + (el.classList.contains('rt-conn-float') ? ' rt-conn-float' : '');
    el.title = title;
    el.innerHTML = '<span class="rt-dot" aria-hidden="true"></span>'
      + (text ? '<span class="rt-text"></span>' : '<span class="rt-sr"></span>');
    (el.querySelector('.rt-text') || el.querySelector('.rt-sr')).textContent = text || title;
  } catch {}
  try { _rtBarUpdate(state); } catch {}
}

// ── Connection bar (v378) ────────────────────────────────────────────────────
// The light is easy to miss, on a phone above all. After 2 seconds without a
// connection a slim bar appears under the page header: amber while
// reconnecting, red when offline, each with Try now; green "Back online" for 3
// seconds when it returns. A blip shorter than 2 seconds shows nothing. Changes
// are NOT queued while offline, so the red bar says they may not reach anyone.
const RT_BAR_SHOW_AFTER = 2000;
const RT_BAR_BACK_FOR = 3000;
const RT_BAR = {
  reconnecting: ['amber', 'Connection lost. Reconnecting…', true],
  offline:      ['red', 'Offline. What you change now may not reach the others.', true],
  back:         ['green', 'Back online', false],
};
let _rtBarTimer = null, _rtBarShown = false, _rtBarHide = null;

function _rtBarUpdate(state) {
  if (state === 'live') {
    clearTimeout(_rtBarTimer); _rtBarTimer = null;
    if (_rtBarShown) {
      _rtBarRender('back');
      clearTimeout(_rtBarHide);
      _rtBarHide = setTimeout(() => _rtBarRender(null), RT_BAR_BACK_FOR);
    }
    _rtBarShown = false;
    return;
  }
  if (state !== 'reconnecting' && state !== 'offline') return;
  clearTimeout(_rtBarHide);
  if (_rtBarShown) { _rtBarRender(state); return; }
  if (_rtBarTimer) return;
  _rtBarTimer = setTimeout(() => {
    _rtBarTimer = null;
    if (_rtConnState === 'reconnecting' || _rtConnState === 'offline') { _rtBarShown = true; _rtBarRender(_rtConnState); }
  }, RT_BAR_SHOW_AFTER);
}

function _rtBarRender(kind) {
  if (typeof document === 'undefined' || !document.body) return;
  let el = document.getElementById('rt-bar');
  if (!kind) { if (el) el.hidden = true; return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'rt-bar';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
    window.addEventListener('resize', _rtBarPlace);
  }
  const [cls, text, retry] = RT_BAR[kind];
  el.className = 'rt-bar rt-bar-' + cls;
  el.innerHTML = '<span class="rt-bar-text"></span>' + (retry ? '<button type="button" class="rt-bar-btn">Try now</button>' : '');
  el.querySelector('.rt-bar-text').textContent = text;
  const btn = el.querySelector('.rt-bar-btn');
  if (btn) btn.onclick = () => { btn.disabled = true; btn.textContent = 'Trying…'; rtRetryNow(); };
  el.hidden = false;
  _rtBarPlace();
}

/** Just under the header that holds the light; the top edge on a page without one. */
function _rtBarPlace() {
  const el = document.getElementById('rt-bar');
  if (!el || el.hidden) return;
  let top = 0;
  const light = document.getElementById('rt-conn');
  if (light && !light.classList.contains('rt-conn-float')) {
    const hdr = light.closest('header, .hdr, #toolbar, .top, .topbar') || light.parentElement;
    const r = hdr ? hdr.getBoundingClientRect() : null;
    if (r && r.bottom > 0 && r.bottom < window.innerHeight / 2) top = r.bottom;
  }
  el.style.top = Math.round(top) + 'px';
}

function _rtConnStyle() {
  if (document.getElementById('rt-conn-style')) return;
  const st = document.createElement('style');
  st.id = 'rt-conn-style';
  st.textContent = [
    '.rt-conn{display:inline-flex;align-items:center;gap:6px;font-size:calc(12px*var(--fs,1));font-weight:bold;line-height:1;',
    '  padding:4px 8px;border-radius:999px;margin-right:6px;vertical-align:middle;white-space:nowrap;color:var(--bone,#e6edf7)}',
    '.rt-conn.rt-live,.rt-conn.rt-connecting{padding:4px;background:none}',
    '.rt-conn.rt-reconnecting{background:#3a2f12;border:1px solid #e8b04a}',
    '.rt-conn.rt-offline{background:#3a1714;border:1px solid #e5604f}',
    '.rt-dot{width:9px;height:9px;border-radius:50%;background:#4cc38a;flex:none;box-shadow:0 0 0 2px #4cc38a33}',
    '.rt-reconnecting .rt-dot,.rt-connecting .rt-dot{background:#e8b04a;box-shadow:none}',
    '.rt-offline .rt-dot{background:#e5604f;box-shadow:none}',
    '.rt-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
    '.rt-conn-float{position:fixed;left:calc(10px + env(safe-area-inset-left,0px));bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:4900;margin:0}',
    '.rt-conn-float.rt-live{opacity:.7}',
    '@media (prefers-reduced-motion:no-preference){.rt-reconnecting .rt-dot,.rt-connecting .rt-dot{animation:rt-pulse 1s ease-in-out infinite}}',
    '@keyframes rt-pulse{50%{opacity:.35}}',
    '.rt-bar{position:fixed;left:0;right:0;z-index:3500;display:flex;align-items:center;gap:10px;padding:7px 12px;',
    '  padding-left:max(12px,env(safe-area-inset-left,0px));padding-right:max(12px,env(safe-area-inset-right,0px));',
    '  font-size:calc(12.5px*var(--fs,1));font-weight:600;box-shadow:0 4px 14px #0007}',
    '.rt-bar[hidden]{display:none}',
    '.rt-bar-text{flex:1;min-width:0}',
    '.rt-bar-amber{background:#3a2f12;color:#f4d58f;border-bottom:1px solid #e8b04a}',
    '.rt-bar-red{background:#3a1714;color:#f4b2ad;border-bottom:1px solid #e5604f}',
    '.rt-bar-green{background:#123224;color:#9fe8c4;border-bottom:1px solid #3DD68C}',
    '.rt-bar-btn{background:transparent;color:inherit;border:1px solid currentColor;border-radius:6px;padding:4px 10px;font:inherit;font-size:calc(12px*var(--fs,1));cursor:pointer;min-height:32px}',
    '.rt-bar-btn:disabled{opacity:.6;cursor:default}',
    '@media (max-width:760px){.rt-bar-btn{min-height:40px}}',
  ].join('\n');
  (document.head || document.documentElement).appendChild(st);
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('offline', () => { if (_rtConnState !== 'idle') _rtSetConn('offline'); });
}
