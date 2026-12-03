// Written by Irmak Hakman — 2026-12-03 23:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Waiting screen timer (v383) ───────────────────────────────────────────────
// The DM can show a waiting screen "for 10 minutes". The server keeps `until`
// (when they said the players would be back) and sends `now`, its own clock,
// with it; every page counts down from those two, so a phone whose clock is a
// minute off still agrees with the DM's laptop. At zero nothing happens on its
// own: the players read "Back any moment" until the DM brings them back.
//
// Used by the table (js/table/table-waiting.js) and the Waiting Screens page.
// The helpers down to the "On the page" marker are pure, and
// tests/unit/waiting-timer.test.js runs that slice on its own.

/** The Show menu's durations, in minutes. */
const WAIT_CHOICES = [5, 10, 15, 30];
const WAIT_MAX_MIN = 240;

/** How far the server's clock is ahead of this device's, in ms (0 when unknown). */
function waitingSkew(serverNowIso, localNowMs) {
  const s = Date.parse(serverNowIso || '');
  return Number.isFinite(s) ? s - localNowMs : 0;
}

/** 272 → "4:32"; 3725 → "1:02:05". */
function waitingClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = n => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}

/**
 * What a countdown shows at `nowMs` (server time): '' with no timer, the time
 * left while it runs, and done:true once it has run out.
 */
function waitingCountdown(untilIso, nowMs) {
  const u = Date.parse(untilIso || '');
  if (!Number.isFinite(u)) return { on: false, done: false, left: 0, clock: '' };
  const left = (u - nowMs) / 1000;
  if (left <= 0) return { on: true, done: true, left: 0, clock: '0:00' };
  return { on: true, done: false, left, clock: waitingClock(left) };
}

/** A custom duration typed by the DM, as whole minutes 1–240, or 0 if it is not one. */
function waitingMinutes(v) {
  const n = Math.round(Number(String(v ?? '').trim()));
  return Number.isFinite(n) && n >= 1 ? Math.min(WAIT_MAX_MIN, n) : 0;
}

// ── On the page ──────────────────────────────────────────────────────────────

/**
 * The Show menu: Show · Show for 5/10/15/30 min · Custom [ ] min.
 * Calls onPick(minutes), 0 for no timer.
 */
function waitingShowMenu(anchor, onPick) {
  _waitMenuClose();
  _waitStyle();
  const m = document.createElement('div');
  m.id = 'wait-menu';
  m.setAttribute('role', 'menu');
  m.innerHTML = '<button type="button" role="menuitem" data-min="0">Show</button>'
    + WAIT_CHOICES.map(n => `<button type="button" role="menuitem" data-min="${n}">Show for ${n} min</button>`).join('')
    + '<form class="wm-custom"><span>Custom</span><input type="number" min="1" max="240" inputmode="numeric" aria-label="Minutes" placeholder="20"><span>min</span><button type="submit">Show</button></form>';
  document.body.appendChild(m);
  const pick = (n) => { _waitMenuClose(); onPick(n); };
  m.querySelectorAll('button[data-min]').forEach(b => { b.onclick = () => pick(parseInt(b.dataset.min, 10) || 0); });
  const form = m.querySelector('form');
  form.onsubmit = (e) => {
    e.preventDefault();
    const n = waitingMinutes(form.querySelector('input').value);
    if (n) pick(n); else form.querySelector('input').focus();
  };
  // Under the button, kept inside the window.
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth, h = m.offsetHeight;
  let top = r.bottom + 4;
  if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
  m.style.left = Math.round(Math.min(Math.max(8, r.left), window.innerWidth - w - 8)) + 'px';
  m.style.top = Math.round(top) + 'px';
  m.querySelector('button').focus();
  setTimeout(() => {
    document.addEventListener('mousedown', _waitMenuOutside, true);
    document.addEventListener('keydown', _waitMenuKey, true);
  }, 0);
}

function _waitMenuOutside(e) {
  const m = document.getElementById('wait-menu');
  if (m && !m.contains(e.target)) _waitMenuClose();
}
function _waitMenuKey(e) { if (e.key === 'Escape') _waitMenuClose(); }
function _waitMenuClose() {
  document.getElementById('wait-menu')?.remove();
  document.removeEventListener('mousedown', _waitMenuOutside, true);
  document.removeEventListener('keydown', _waitMenuKey, true);
}

/**
 * Keep every [data-wait-timer] element on the page counting down. `state` is
 * { until, skew }: read on every tick, so the caller just updates it.
 * Each element shows `data-wait-prefix` + the clock, or `data-wait-done` at zero.
 */
const _waitState = { until: '', skew: 0, timer: null };

function waitingTimerSet(until, serverNowIso) {
  _waitState.until = until || '';
  _waitState.skew = waitingSkew(serverNowIso, Date.now());
  waitingTimerTick();
  if (_waitState.until && !_waitState.timer) _waitState.timer = setInterval(waitingTimerTick, 1000);
  if (!_waitState.until && _waitState.timer) { clearInterval(_waitState.timer); _waitState.timer = null; }
}

function waitingTimerTick() {
  const c = waitingCountdown(_waitState.until, Date.now() + _waitState.skew);
  document.querySelectorAll('[data-wait-timer]').forEach(el => {
    el.hidden = !c.on;
    if (!c.on) return;
    el.classList.toggle('wait-done', c.done);
    const text = c.done ? (el.dataset.waitDone || '0:00') : (el.dataset.waitPrefix || '') + c.clock;
    if (el.textContent !== text) el.textContent = text;
  });
}

function _waitStyle() {
  if (document.getElementById('wait-style')) return;
  const st = document.createElement('style');
  st.id = 'wait-style';
  st.textContent = [
    '#wait-menu{position:fixed;z-index:6000;min-width:calc(190px*var(--fs,1));padding:4px;display:flex;flex-direction:column;',
    '  background:var(--ink,#080c15);color:var(--bone,#e6edf7);border:1px solid var(--rule-hi,#334);border-radius:8px;box-shadow:0 12px 32px #000c}',
    '#wait-menu>button{background:none;border:0;color:inherit;text-align:left;padding:8px 10px;border-radius:5px;cursor:pointer;font:inherit;font-size:calc(12.5px*var(--fs,1))}',
    '#wait-menu>button:hover,#wait-menu>button:focus-visible{background:var(--slate-hi,#223);outline:none}',
    '#wait-menu .wm-custom{display:flex;align-items:center;gap:6px;padding:6px 10px;border-top:1px solid var(--rule,#223);margin-top:2px;font-size:calc(12.5px*var(--fs,1))}',
    '#wait-menu .wm-custom input{width:4.2em;padding:3px 5px;background:var(--sunken,#000);color:inherit;border:1px solid var(--rule-hi,#334);border-radius:4px;font:inherit}',
    '#wait-menu .wm-custom button{margin-left:auto;background:var(--slate-hi,#223);color:inherit;border:1px solid var(--rule-hi,#334);border-radius:4px;padding:3px 8px;cursor:pointer;font:inherit}',
    '@media (max-width:760px){#wait-menu>button{padding:12px}}',
  ].join('\n');
  document.head.appendChild(st);
}
