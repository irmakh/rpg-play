// Written by Irmak Hakman — 2026-12-12 04:44
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Phone view of the character sheet (v360) ─────────────────────────────────
// Under 760px the row of tabs gives way to a bottom bar within thumb reach:
// Main · Spells · Items · Chat · More. More lists every other page this viewer
// has, then Initiative, the Table, Search and Settings (v411).
// (v368: Main replaced the phone-only Play page, which was not useful.)

const PHONE_QUERY = '(max-width: 760px)';
const PN_MAIN = ['main', 'spells', 'inventory'];   // the bar's own buttons; the rest live under More

function isPhoneView() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia(PHONE_QUERY).matches;
}

// ── Bottom bar ───────────────────────────────────────────────────────────────
function phoneNavGo(name) {
  closePhoneMore();
  const top = document.getElementById(`tabbtn-${name}`) || document.getElementById(`tab-btn-${name}`);
  if (top) { showTab(name, top); window.scrollTo?.(0, 0); }
}

// Chat and Initiative are the computer's floating panels; on a phone an open one
// fills the screen above the bar (css/index.css).
function _phonePanel() {
  if (typeof chatOpen !== 'undefined' && chatOpen) return 'chat';
  return typeof initTrackerCollapsed !== 'undefined' && !initTrackerCollapsed ? 'init' : '';
}
function phoneClosePanels() {
  const p = _phonePanel();
  if (p === 'chat') chatToggle();
  else if (p === 'init') initTogglePanel();
}
function phoneNavChat() {
  closePhoneMore();
  if (_phonePanel() !== 'chat') chatToggle();   // closes Initiative itself
}
function phoneNavInit() {
  closePhoneMore();
  if (_phonePanel() !== 'init') initTogglePanel();
}
// Called by chatToggle and initTogglePanel.
function phonePanelSync() {
  const page = document.querySelector('.page.active');
  syncPhoneNav(page ? page.id.replace('tab-', '') : 'main');
  phoneBadges();
}
// The unread count on Chat, and "!" on More while Initiative has news.
function phoneBadges() {
  const chat = document.getElementById('pn-chat-badge'), more = document.getElementById('pn-more-badge');
  const n = typeof chatUnread !== 'undefined' ? chatUnread : 0;
  if (chat) { chat.hidden = !(n > 0); chat.textContent = n > 9 ? '9+' : String(n || ''); }
  const init = document.getElementById('init-badge');
  if (more) more.hidden = !init || init.style.display === 'none';
}

// Marks the bar's button for the page on show (called from showTab).
function syncPhoneNav(page) {
  const name = _phonePanel() || page;
  document.querySelectorAll('#phone-nav [data-pn]').forEach(b => {
    const on = b.dataset.pn === name || (b.dataset.pn === 'more' && ![...PN_MAIN, 'chat'].includes(name));
    b.classList.toggle('on', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
}

function openPhoneMore() {
  const sheet = document.getElementById('phone-more');
  if (!sheet) return;
  // Only the pages this viewer has (DM-only tabs are hidden on the top bar).
  const list = [...document.querySelectorAll('.tabs [role="tab"]')]
    .filter(t => !PN_MAIN.includes(t.getAttribute('aria-controls').replace('tab-', '')) && t.style.display !== 'none' && !t.hidden);
  sheet.querySelector('.pm-list').innerHTML = list.map(t => {
    const name = t.getAttribute('aria-controls').replace('tab-', '');
    return `<button type="button" class="pm-item" onclick="phoneNavGo('${escJs(name)}')">${esc(t.textContent.trim())}</button>`;
  }).join('');
  const news = document.getElementById('pn-more-badge')?.hidden === false;
  const tool = (icon, label, run) => `<button type="button" class="pm-item" onclick="closePhoneMore();${run}">
    <svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-${icon}"></use></svg>${label}</button>`;
  sheet.querySelector('.pm-tools').innerHTML =
    tool('swords', 'Initiative' + (news ? ' <b class="pn-badge">!</b>' : ''), 'phoneNavInit()')
    + tool('map', 'Table', "location.href='/table.html'")
    + (typeof openPalette === 'function' ? tool('search', 'Search', 'openPalette()') : '')
    + (typeof openPrefs === 'function' ? tool('gear', 'Settings', 'openPrefs()') : '');
  sheet.hidden = false;
  document.getElementById('phone-more-bg').hidden = false;
  sheet.querySelector('.pm-item')?.focus();
}

function closePhoneMore() {
  const sheet = document.getElementById('phone-more');
  if (sheet) sheet.hidden = true;
  const bg = document.getElementById('phone-more-bg');
  if (bg) bg.hidden = true;
}

// On a phone the portrait sits in the HP strip, as the name row gives way there.
function placePortrait() {
  const wrap = document.getElementById('portrait-wrap');
  const into = document.getElementById(isPhoneView() ? 'vitals' : 'char-header');
  if (wrap && into && wrap.parentNode !== into) into.prepend(wrap);
}

if (typeof document !== 'undefined' && document.addEventListener) {
  placePortrait();
  window.matchMedia?.(PHONE_QUERY).addEventListener?.('change', placePortrait);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePhoneMore(); });
  // The sheet opens on Main; light up its button on the bar.
  window.addEventListener('load', () => {
    if (isPhoneView() && document.getElementById('tab-main')?.classList.contains('active')) syncPhoneNav('main');
  });
}
