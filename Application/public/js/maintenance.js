// Written by Irmak Hakman — 2026-12-12 04:16
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Hidden maintenance dashboard ──────────────────────────────────────────────
// Super-admin gated. Polls /api/maintenance/clients and shows every connected
// real-time client: identity (DM / character / anonymous), when they logged in,
// the page they're currently viewing, IP and connection details — plus the
// login activity of every campaign (/api/maintenance/auth-events).

let _pw = null;            // super-admin SESSION TOKEN (never the password)
// Kept for the tab (and on the device in the Android app), so coming back to
// this page - or opening a campaign as super admin and returning - does not ask
// again while the session is still alive on the server.
const ADMIN_KEY = 'rpgAdminToken';
let _pollTimer = null;
let _pollTick = 0;
let _serverVersion = null; // current deployed frontend version
let _outdatedCount = 0;
const POLL_MS = 4000;
const EVENTS_EVERY = 5;    // login activity refreshes every 5th poll (20 s)

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => (
  { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]
));

// ── Login gate ────────────────────────────────────────────────────────────────
// The admin password (MASTER_PASSWORD) plus the maths captcha buys a session.
// The captcha's answer box sits inside the form, so Enter submits it natively.
const _cap = AuthUI.captcha($('gate-cap'));

$('gate-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = $('gate-pw').value;
  const errEl = $('gate-err');
  errEl.textContent = '';
  if (!pw) { errEl.textContent = 'Enter a password.'; return; }
  const r = await AuthUI.adminLogin(pw, _cap);
  if (!r.ok) { errEl.textContent = r.message; return; }
  _openPanel(r.data.token);
});

function _openPanel(token) {
  _pw = token;
  try { sessionStorage.setItem(ADMIN_KEY, token); } catch {}
  $('gate-pw').value = '';
  $('gate').style.display = 'none';
  $('panel').style.display = 'block';
  startPolling();
}

// A super-admin session this tab already holds: straight in, if the server
// still knows it.
(async function resume() {
  const saved = AuthUI.adminToken();
  if (!saved) return;
  if (await AuthUI.adminTokenWorks(saved)) _openPanel(saved);
  else { try { sessionStorage.removeItem(ADMIN_KEY); } catch {} }
})();

function _toGate(message) {
  stopPolling();
  _pw = null;
  try { sessionStorage.removeItem(ADMIN_KEY); } catch {}
  $('panel').style.display = 'none';
  $('gate').style.display = 'flex';
  $('gate-err').textContent = message || '';
  $('gate-pw').value = '';
  _cap.reload();
  $('gate-pw').focus();
}

$('btn-refresh').addEventListener('click', () => { loadClients(); loadBlocked(); loadAuthEvents(); loadInstalls(); });
$('btn-logout').addEventListener('click', () => {
  AuthUI.logout(_pw);   // end it on the server, not just here
  _toGate('');
});

$('btn-reload-all').addEventListener('click', async () => {
  if (await confirmDialog({ title: 'Reload every connected client now?', confirmText: 'Reload all' })) sendReload('all');
});
$('btn-reload-outdated').addEventListener('click', async () => {
  if (_outdatedCount === 0) return;
  if (await confirmDialog({ title: `Reload ${_outdatedCount} client${_outdatedCount === 1 ? '' : 's'} running an old version?`, confirmText: 'Reload' })) sendReload('outdated');
});

async function sendReload(mode) {
  if (!_pw) return;
  try {
    const res = await fetch('/api/maintenance/reload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Master-Password': _pw },
      body: JSON.stringify({ mode }),
    });
    if (!res.ok) { alertDialog('The clients were not told to reload.', { title: 'Reload request failed' }); return; }
    // Give clients a moment to drop & reconnect, then refresh the list.
    setTimeout(loadClients, 2500);
  } catch { alertDialog('Network error.', { title: 'Reload request failed' }); }
}

// ── Polling ───────────────────────────────────────────────────────────────────
function startPolling() {
  loadClients();
  loadBlocked();
  loadSessions();
  loadAuthEvents();
  loadInstalls();
  _pollTick = 0;
  _pollTimer = setInterval(() => {
    loadClients();
    loadBlocked();
    loadSessions();
    // Only page 1 refreshes by itself: on an older page new events would push
    // the rows along while they are being read.
    if (++_pollTick % EVENTS_EVERY === 0) { if (_authPage === 1) loadAuthEvents(); loadInstalls(); }
  }, POLL_MS);
}
function stopPolling() {
  if (_pollTimer) { clearInterval(_pollTimer); _pollTimer = null; }
}

async function loadClients() {
  if (!_pw) return;
  try {
    const res = await fetch('/api/maintenance/clients', { headers: { 'X-Master-Password': _pw } });
    if (res.status === 401) {   // session expired or revoked — bounce back to gate
      _toGate('Session expired — log in again.');
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    render(data);
  } catch { /* transient network error — keep last view */ }
}

// ── Rendering ─────────────────────────────────────────────────────────────────
function relTime(ts, now) {
  if (!ts) return '—';
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60)   return s + 's ago';
  const m = Math.round(s / 60);
  if (m < 60)   return m + 'm ago';
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h < 24)   return rm ? `${h}h ${rm}m ago` : `${h}h ago`;
  const d = Math.floor(h / 24);
  return d + 'd ago';
}
function absTime(ts) {
  if (!ts) return '';
  try { return new Date(ts).toLocaleString(); } catch { return ''; }
}

// ── Blocked addresses ─────────────────────────────────────────────────────────
// Every live login lock (lib/login-guard.js), with Unblock. The countdown ticks
// locally between polls; the server's clock is the reference, so a skewed
// client clock does not show the wrong time left.
let _clockOffset = 0;   // Date.now() - server now
let _blockedTicker = null;

async function loadBlocked() {
  if (!_pw) return;
  try {
    const res = await fetch('/api/maintenance/blocked', { headers: { 'X-Master-Password': _pw } });
    if (!res.ok) return;
    const data = await res.json();
    _clockOffset = Date.now() - (data.now || Date.now());
    renderBlocked(data.locks || []);
  } catch { /* keep the last view */ }
}

function waitLeft(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s <= 0) return 'unlocked';
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60), r = s % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}

/** "Chrome 153 · Windows" from a user agent; the full string is on hover. */
function shortBrowser(ua) {
  if (!ua) return '—';
  if (/RpgConsoleApp\//.test(ua)) return 'Console app · Android';
  const b = /(Edg|OPR|Firefox|Chrome|Safari)\/(\d+)/.exec(ua);
  const os = /(Windows|Android|iPhone|iPad|Mac OS X|Linux)/.exec(ua);
  const name = b ? ({ Edg: 'Edge', OPR: 'Opera' }[b[1]] || b[1]) + ' ' + b[2] : 'Browser';
  return os ? `${name} · ${os[1].replace('Mac OS X', 'macOS')}` : name;
}

function renderBlocked(locks) {
  const host = $('blocked');
  $('blocked-pill').textContent = locks.length + ' blocked';
  if (!locks.length) { host.innerHTML = '<div class="muted" style="padding:calc(14px*var(--fs, 1))">No addresses are blocked.</div>'; return; }

  // "Unblock address" once per address that has more than one lock.
  const perIp = {};
  for (const l of locks) perIp[l.ip] = (perIp[l.ip] || 0) + 1;
  const offered = new Set();

  host.innerHTML = `<table class="events">
    <thead><tr><th>Address</th><th>Blocked</th><th>Unlocks in</th><th>Times locked</th><th>Wrong attempts</th><th>Last browser</th><th></th></tr></thead>
    <tbody>${locks.map(l => {
      const attempts = `First ${absTime(l.firstFailAt)} · last ${absTime(l.lastFailAt)}`;
      const whole = l.kind === 'ip';
      const btns = [`<button data-ip="${esc(l.ip)}" data-account="${esc(whole ? '' : l.account)}" data-label="${esc(whole ? 'the whole address ' + l.ip : l.scope)}">Unblock</button>`];
      if (!whole && perIp[l.ip] > 1 && !offered.has(l.ip)) {
        offered.add(l.ip);
        btns.push(`<button data-ip="${esc(l.ip)}" data-account="" data-label="${esc('every lock on ' + l.ip)}">Unblock address</button>`);
      }
      return `<tr>
        <td class="ip-v">${esc(l.ip)}</td>
        <td class="${whole ? 'ev-bad' : ''}">${esc(l.scope)}</td>
        <td class="countdown" data-until="${Number(l.lockedUntil) || 0}">${waitLeft(l.lockedUntil - (Date.now() - _clockOffset))}</td>
        <td>${Number(l.timesLocked) || 0}</td>
        <td title="${esc(attempts)}">${Number(l.failures) || 0}</td>
        <td class="ua-v" title="${esc(l.lastUserAgent || '')}">${esc(shortBrowser(l.lastUserAgent))}</td>
        <td class="actions">${btns.join('')}</td>
      </tr>`;
    }).join('')}</tbody></table>`;

  if (!_blockedTicker) {
    _blockedTicker = setInterval(() => {
      const serverNow = Date.now() - _clockOffset;
      for (const cell of document.querySelectorAll('#blocked .countdown')) {
        cell.textContent = waitLeft(Number(cell.dataset.until) - serverNow);
      }
    }, 1000);
  }
}

// One listener for every Unblock button: the values travel in data-*
// attributes (escaped), never inside an inline handler.
$('blocked').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-ip]');
  if (!btn || !_pw) return;
  const { ip, account, label } = btn.dataset;
  if (!await confirmDialog({ title: `Unblock ${label}?`, message: 'They can try to log in again straight away.', confirmText: 'Unblock' })) return;
  btn.disabled = true;
  try {
    const res = await fetch('/api/maintenance/unblock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Master-Password': _pw },
      body: JSON.stringify(account ? { ip, account } : { ip }),
    });
    if (res.status === 401) { _toGate('Session expired — log in again.'); return; }
    if (!res.ok) { alertDialog('Nothing was changed.', { title: 'Unblock failed' }); btn.disabled = false; return; }
    await loadBlocked();
    loadAuthEvents();
  } catch { alertDialog('Network error.', { title: 'Unblock failed' }); btn.disabled = false; }
});

// ── Active sessions ───────────────────────────────────────────────────────────
// Who is signed in right now, and ending it. A lockout stops someone getting
// in; this throws out someone already in — a lost phone, a shared password, a
// player still signed in on a machine at work. The browser finds out at its
// next request, which for an open page is within seconds.

async function loadSessions() {
  if (!_pw) return;
  try {
    const res = await fetch('/api/maintenance/sessions', { headers: { 'X-Master-Password': _pw } });
    if (res.status === 401) { _toGate('Session expired — log in again.'); return; }
    if (!res.ok) return;
    const data = await res.json();
    _clockOffset = Date.now() - (data.now || Date.now());
    renderSessions(data.sessions || [], data.now || Date.now());
  } catch { /* transient network error — keep last view */ }
}

function renderSessions(list, now) {
  const host = $('sessions');
  $('sessions-pill').textContent = list.length + ' signed in';
  // Only other people's sessions can be ended here, so the button is pointless
  // when there are none — ending your own is what Lock is for.
  $('btn-end-all').disabled = !list.some(s => !s.isMine);
  if (!list.length) { host.innerHTML = '<div class="muted" style="padding:calc(14px*var(--fs, 1))">Nobody is signed in.</div>'; return; }

  host.innerHTML = `<table class="events">
    <thead><tr><th>Who</th><th>Campaign</th><th>Signed in</th><th>Last seen</th><th>Address</th><th>Browser</th><th></th></tr></thead>
    <tbody>${list.map(s => `
      <tr>
        <td class="${s.isMine ? 'ev-ok' : ''}">${esc(s.scope)}${s.isMine ? ' <span class="muted">(you)</span>' : ''}${s.remembered ? ' <span class="muted" title="Stays signed in until logged out or ended here (90 days unused)">(remembered)</span>' : ''}</td>
        <td>${esc(s.campaignName || '—')}</td>
        <td title="${esc(absTime(s.createdAt))}">${relTime(s.createdAt, now)}</td>
        <td title="${esc(absTime(s.lastSeenAt))}">${relTime(s.lastSeenAt, now)}</td>
        <td class="ip-v">${esc(s.ip || '—')}</td>
        <td class="ua-v" title="${esc(s.userAgent || '')}">${esc(shortBrowser(s.userAgent))}</td>
        <td class="actions">${s.isMine
          ? '<span class="muted">use Lock</span>'
          : `<button data-session="${esc(s.id)}" data-label="${esc(s.scope)}">End session</button>`}</td>
      </tr>`).join('')}</tbody></table>`;
}

// One listener for every End button; the id travels in a data-* attribute.
$('sessions').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-session]');
  if (!btn || !_pw) return;
  const { session, label } = btn.dataset;
  if (!await confirmDialog({ title: `End the session for ${label}?`, message: 'That browser is signed out and has to log in again.', confirmText: 'End session', danger: true })) return;
  btn.disabled = true;
  await endSessions({ id: session }, btn);
});

$('btn-end-all').addEventListener('click', async () => {
  if (!_pw) return;
  if (!await confirmDialog({ title: 'End every session except your own?', message: 'Everyone signed in anywhere has to log in again.', confirmText: 'End all', danger: true })) return;
  $('btn-end-all').disabled = true;
  await endSessions({ all: true }, $('btn-end-all'));
});

async function endSessions(body, btn) {
  try {
    const res = await fetch('/api/maintenance/end-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Master-Password': _pw },
      body: JSON.stringify(body),
    });
    if (res.status === 401) { _toGate('Session expired — log in again.'); return; }
    if (!res.ok) {
      const msg = await res.json().catch(() => ({}));
      alertDialog(msg.error || 'Nothing was changed.', { title: 'Could not end the session' });
      if (btn) btn.disabled = false;
      return;
    }
    await loadSessions();
    loadAuthEvents();
  } catch {
    alertDialog('Network error.', { title: 'Could not end the session' });
    if (btn) btn.disabled = false;
  }
}

// ── Login activity ────────────────────────────────────────────────────────────
const EVENT_LABELS = {
  'login':                ['Logged in', 'ok'],
  'login-as-dm':          ['DM opened a character', 'ok'],
  'logout':               ['Logged out', ''],
  'login-fail':           ['Wrong password', 'bad'],
  'captcha-fail':         ['Wrong captcha answer', 'bad'],
  'locked':               ['Locked out', 'bad'],
  'setup-started':        ['Asked to choose a password', ''],
  'password-set':         ['Password set', 'ok'],
  'password-changed':     ['Password changed', 'ok'],
  'password-removed':     ['Password removed', ''],
  'password-change-fail': ['Wrong current password', 'bad'],
  'unblocked':            ['Unblocked by admin', 'ok'],
  'session-ended':        ['Session ended by admin', ''],
};

// Paged on the server (GET /api/maintenance/auth-events?page=&pageSize=).
const PAGE_SIZE_KEY = 'maintAuthPageSize';
const PAGE_SIZES = [25, 50, 100];
let _authPage = 1;
let _authPages = 1;
let _authPageSize = (() => {
  try { const n = Number(localStorage.getItem(PAGE_SIZE_KEY)); return PAGE_SIZES.includes(n) ? n : 50; } catch { return 50; }
})();
$('auth-page-size').value = String(_authPageSize);

async function loadAuthEvents(page = _authPage) {
  if (!_pw) return;
  try {
    const res = await fetch(`/api/maintenance/auth-events?page=${page}&pageSize=${_authPageSize}`,
      { headers: { 'X-Master-Password': _pw } });
    if (!res.ok) return;
    const data = await res.json();
    _authPage = data.page || 1;
    _authPages = data.pages || 1;
    renderAuthEvents(data.events || []);
    renderPager(data);
  } catch { /* keep the last view */ }
}

function renderPager({ page = 1, pages = 1, total = 0 }) {
  const pager = $('auth-pager');
  pager.hidden = false;
  $('auth-page-info').textContent = `Page ${page} of ${pages} · ${total} event${total === 1 ? '' : 's'}`;
  pager.querySelector('[data-page="first"]').disabled = page <= 1;
  pager.querySelector('[data-page="prev"]').disabled  = page <= 1;
  pager.querySelector('[data-page="next"]').disabled  = page >= pages;
  $('auth-paused').hidden = page <= 1;
}

$('auth-pager').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-page]');
  if (!btn || btn.disabled) return;
  const to = { first: 1, prev: _authPage - 1, next: _authPage + 1 }[btn.dataset.page];
  if (to) loadAuthEvents(Math.min(_authPages, Math.max(1, to)));
});

$('auth-page-size').addEventListener('change', (e) => {
  const n = Number(e.target.value);
  if (!PAGE_SIZES.includes(n)) return;
  _authPageSize = n;
  try { localStorage.setItem(PAGE_SIZE_KEY, String(n)); } catch {}
  loadAuthEvents(1);
});

function renderAuthEvents(events) {
  const host = $('auth-events');
  if (!events.length) { host.innerHTML = '<div class="muted" style="padding:calc(14px*var(--fs, 1))">No login activity recorded yet.</div>'; return; }
  const now = Date.now();
  const who = e => e.kind === 'unblocked' ? (e.charName || 'Whole address')
    : e.role === 'admin' ? 'Admin'
    : e.role === 'dm' ? 'DM'
    : e.role === 'stories' ? 'Stories page'
    : (e.charName || e.charId || 'Character');
  host.innerHTML = `<table class="events">
    <thead><tr><th>When</th><th>What</th><th>Who</th><th>Campaign</th><th>IP address</th></tr></thead>
    <tbody>${events.map(e => {
      const [label, tone] = EVENT_LABELS[e.kind] || [e.kind, ''];
      return `<tr>
        <td title="${esc(absTime(e.ts))}">${relTime(e.ts, now)}</td>
        <td class="${tone ? 'ev-' + tone : ''}">${esc(label)}</td>
        <td>${esc(who(e))}</td>
        <td>${esc(e.campaignName || (e.campaignId ? e.campaignId.slice(0, 8) : '—'))}</td>
        <td class="ip-v">${esc(e.ip || '—')}</td>
      </tr>`;
    }).join('')}</tbody></table>`;
}

// The display template and UI size the client's page shows right now, e.g.
// "Metallic Chic · 120%" or "Default · 110% (chosen)". A page that does not load
// the template code, or a client older than v295, reports nothing.
function displayText(c) {
  if (c.template == null && c.uiSize == null) return 'not reported';
  const name = window.RpgTemplate ? RpgTemplate.labelOf(c.template || '') : (c.template || 'Default');
  if (c.uiSize == null) return name;
  return `${name} · UI size ${Math.round(c.uiSize * 100)}%${c.uiSizeChosen ? ' (chosen)' : ''}`;
}

function render(data) {
  const { clients = [], now = Date.now(), count = 0, serverVersion = null } = data;
  _serverVersion = serverVersion;
  $('count-pill').textContent = count + ' connected';
  $('ver-pill').textContent = serverVersion != null ? ('server v' + serverVersion) : '';
  $('updated').textContent = 'updated ' + new Date(now).toLocaleTimeString();

  const sv = serverVersion != null ? String(serverVersion) : null;
  _outdatedCount = clients.filter(c => c.ver && sv && c.ver !== sv).length;
  const outBtn = $('btn-reload-outdated');
  outBtn.disabled = _outdatedCount === 0;
  outBtn.textContent = _outdatedCount > 0 ? `Reload outdated (${_outdatedCount})` : 'Reload outdated';

  const cards = $('cards');
  const empty = $('empty');
  if (!clients.length) {
    cards.innerHTML = '';
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  cards.innerHTML = clients.map(c => {
    const role = c.role === 'dm' ? 'dm' : (c.role === 'character' ? 'character' : 'none');
    const loggedIn = role !== 'none';
    const name = role === 'dm' ? 'Dungeon Master'
               : role === 'character' ? (c.charName || c.charId || 'Character')
               : 'Anonymous';
    const badgeLabel = role === 'dm' ? 'DM' : role === 'character' ? 'Player' : 'Not logged in';
    const page = c.page || '(unknown)';
    const stale = c.ver && sv && c.ver !== sv;
    const verStr = c.ver ? ('v' + c.ver + (stale ? ' (outdated)' : '')) : 'unknown';
    const displayRow = `<div class="row"><span class="k">Template</span><span class="v">${esc(displayText(c))}</span></div>`;
    const loginRow = loggedIn
      ? `<div class="row"><span class="k">Logged in</span><span class="v" title="${esc(absTime(c.loginAt))}">${relTime(c.loginAt, now)}</span></div>`
      : '';
    return `
      <div class="client ${role}">
        <div class="who">
          <span class="badge ${role}">${badgeLabel}</span>
          <span class="name">${esc(name)}</span>
        </div>
        <div class="row"><span class="k">Campaign</span><span class="v">${esc(c.campaignName || '—')}</span></div>
        <div class="row"><span class="k">Current page</span><span class="v page-v">${esc(page)}</span></div>
        <div class="row"><span class="k">Version</span><span class="v ${stale ? 'ver-stale' : 'ver-ok'}">${esc(verStr)}</span></div>
        ${displayRow}
        ${loginRow}
        <div class="row"><span class="k">Connected</span><span class="v" title="${esc(absTime(c.connectedAt))}">${relTime(c.connectedAt, now)}</span></div>
        <div class="row"><span class="k">IP address</span><span class="v ip-v">${esc(c.ip || '—')}</span></div>
        <div class="row"><span class="k">Transport</span><span class="v">${esc((c.transport || '').toUpperCase())}</span></div>
        ${c.userAgent ? `<div class="ua">${esc(c.userAgent)}</div>` : ''}
      </div>`;
  }).join('');
}

// ── Installs that have reported in ────────────────────────────────────────────
// Install reports (lib/telemetry.js, and the desktop client at launch) land here
// only on the server running the collector; elsewhere the section stays hidden.
async function loadInstalls() {
  if (!_pw) return;
  try {
    const res = await fetch('/api/maintenance/installs', { headers: { 'X-Master-Password': _pw } });
    if (res.status === 401) { _toGate('Session expired — log in again.'); return; }
    if (!res.ok) return;
    const data = await res.json();
    renderInstalls(data.installs || [], data.now || Date.now(), !!data.collector);
  } catch { /* transient network error — keep last view */ }
}

function renderInstalls(list, now, collector) {
  // Not the collecting server: there is nothing to show, so no section at all.
  $('installs-section').hidden = !collector;
  if (!collector) return;
  const host = $('installs');
  $('installs-pill').textContent = list.length + (list.length === 1 ? ' install' : ' installs');
  if (!list.length) {
    host.innerHTML = '<div class="muted" style="padding:calc(14px*var(--fs, 1))">No install has reported in yet.</div>';
    return;
  }
  const num = v => (v === null || v === undefined ? '—' : esc(v));
  host.innerHTML = `<table class="events">
    <thead><tr><th>Kind</th><th>Host</th><th>Version</th><th>Campaigns</th><th>Characters</th><th>Active 7d</th><th>First seen</th><th>Last seen</th><th>Reports</th><th>Address</th><th>Platform</th></tr></thead>
    <tbody>${list.map(i => {
      const hostTxt = i.kind === 'desktop' ? (i.serverHost ? '→ ' + i.serverHost : '—') : ((i.hosts || []).join(', ') || '—');
      return `
      <tr>
        <td>${esc(i.kind)}</td>
        <td title="${esc(i.installId)}">${esc(hostTxt)}</td>
        <td>${esc(i.version || '—')}</td>
        <td>${num(i.campaigns)}</td>
        <td>${num(i.characters)}</td>
        <td>${num(i.activeUsers7d)}</td>
        <td title="${esc(absTime(i.firstSeen))}">${relTime(i.firstSeen, now)}</td>
        <td title="${esc(absTime(i.lastSeen))}">${relTime(i.lastSeen, now)}</td>
        <td>${num(i.pingCount)}</td>
        <td class="ip-v">${esc(i.lastIp || '—')}</td>
        <td class="ua-v">${esc([i.platform, i.node].filter(Boolean).join(' · ') || '—')}</td>
      </tr>`;
    }).join('')}</tbody></table>`;
}
