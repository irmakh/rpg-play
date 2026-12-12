// Written by Irmak Hakman — 2026-12-12 05:44
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── DM navigation bar (v360) ─────────────────────────────────────────────────
// The DM works across a dozen pages, and most of them had no way back but the
// browser's Back button. Every DM page now carries the same bar, right under
// its header, with the current page marked and a Search (Ctrl+K) button
// (js/lib/palette.js). On a phone the bar is one Menu button in the header
// instead (v414), in the place of the page's own Back.
//
// It goes inside the page's own column (after its .hdr), so the full-height
// pages (Monsters, Treasury, Map Prep, Music Library) simply give it one row.
// Shown only to a DM session; a page opts in by loading this script.

// Grouped by what the DM is doing (v414): the bar keeps this order, and the
// phone's Menu and the DM page's tiles show the same groups by name.
const DM_NAV_GROUPS = [
  ['At the table', [
    ['/table.html', 'Table'],
    ['/scenes.html', 'Scenes'],
    ['/waiting-screens.html', 'Waiting Screens'],
    ['/music.html', 'Music'],
  ]],
  ['Prepare', [
    ['/prepare-map.html', 'Map Prep'],
    ['/monsters.html', 'Monsters'],
    ['/spells.html', 'Spells'],
    ['/handouts.html', 'Handouts'],
    ['/events.html', 'Calendar'],
  ]],
  ['Campaign', [
    ['/index.html', 'Characters'],
    ['/treasury.html', 'Treasury'],
    ['/playlists.html', 'Music Library'],
    ['/stories.html', 'Stories'],
  ]],
];
const DM_NAV_HOME = ['/dm.html', 'DM'];
const DM_NAV_PAGES = [DM_NAV_HOME, ...DM_NAV_GROUPS.flatMap(([, pages]) => pages)];

function _dmNavIsDm() {
  try { return (JSON.parse(sessionStorage.getItem('rpgSession') || 'null') || {}).role === 'dm'; } catch { return false; }
}

function renderDmNav() {
  if (document.getElementById('dm-nav') || !_dmNavIsDm()) return;
  const here = location.pathname === '/' ? '/index.html' : location.pathname;
  const nav = document.createElement('nav');
  nav.id = 'dm-nav';
  nav.className = 'dm-nav';
  nav.setAttribute('aria-label', 'DM pages');
  const link = ([href, label]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${label}</a>`;
  nav.innerHTML = [[DM_NAV_HOME], ...DM_NAV_GROUPS.map(([, pages]) => pages)]
    .map(pages => pages.map(link).join('')).join('<i class="dm-nav-sep" aria-hidden="true"></i>')
    + `<button type="button" class="dm-nav-search" onclick="typeof openPalette==='function'&&openPalette()" title="Search everything (Ctrl+K)">`
    + `<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-search"></use></svg> Search <kbd>Ctrl K</kbd></button>`;
  const hdr = document.querySelector('.app-shell > .hdr, #main-content > .hdr, #shell > .hdr, .hdr');
  if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(nav, hdr.nextSibling);
  else document.body.insertBefore(nav, document.body.firstChild);
  _dmNavStyle();
  _dmNavPhone(nav, link, (DM_NAV_PAGES.find(([href]) => href === here) || ['', 'Pages'])[1]);
  nav.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
}

/**
 * The phone's Menu: a button at the start of the header, and a sheet with Search
 * and every page in its group. The button names the page, since a phone header
 * has no room for the title beside it. A native dialog, so Escape, the focus and the
 * page behind it need no code. Hidden by CSS on a wider screen.
 */
function _dmNavPhone(nav, link, here) {
  const hdr = document.querySelector('.app-shell > .hdr, #main-content > .hdr, #shell > .hdr, .hdr, .stories-hdr, body > .top');
  if (!hdr || typeof HTMLDialogElement === 'undefined') { nav.classList.add('dm-nav-keep'); return; }
  const box = hdr.querySelector('.hdr-left') || hdr;
  for (const b of box.children) if (/\/dm\.html/.test((b.getAttribute('href') || '') + (b.getAttribute('onclick') || ''))) b.classList.add('dm-nav-back');

  hdr.querySelector('h1')?.classList.add('dm-nav-title');

  const sheet = document.createElement('dialog');
  sheet.id = 'dm-menu';
  sheet.className = 'dm-menu';
  sheet.setAttribute('aria-label', 'DM pages');
  sheet.innerHTML = `<div class="dm-menu-in"><button type="button" class="dm-menu-search"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-search"></use></svg> Search everything</button>`
    + DM_NAV_GROUPS.map(([title, pages], i) =>
      `<h2>${title}</h2><div class="dm-menu-grid">${(i === DM_NAV_GROUPS.length - 1 ? [...pages, DM_NAV_HOME] : pages).map(link).join('')}</div>`).join('')
    + `<button type="button" class="dm-menu-close">Close</button></div>`;
  document.body.appendChild(sheet);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'dm-menu-btn';
  btn.className = 'btn dm-menu-btn';
  btn.setAttribute('aria-haspopup', 'dialog');   // also keeps it out of the header's own ☰ (header-fit.js)
  btn.innerHTML = '<svg class="lt-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
    + `<span><small>Menu</small>${here}</span>`;
  box.insertBefore(btn, box.firstChild);

  btn.addEventListener('click', () => sheet.showModal());
  sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('.dm-menu-close')) sheet.close(); });
  sheet.querySelector('.dm-menu-search').addEventListener('click', () => {
    sheet.close();
    if (typeof openPalette === 'function') openPalette();
  });
  // Turned to landscape or widened: the bar is back, the sheet has no button to return to.
  window.matchMedia('(max-width:760px)').addEventListener?.('change', e => { if (!e.matches && sheet.open) sheet.close(); });
}

function _dmNavStyle() {
  if (document.getElementById('dm-nav-style')) return;
  const st = document.createElement('style');
  st.id = 'dm-nav-style';
  st.textContent = [
    '.dm-nav{display:flex;align-items:center;gap:2px;flex-shrink:0;overflow-x:auto;scrollbar-width:none;',
    '  padding:4px var(--s3, 12px);background:var(--slate);border-bottom:1px solid var(--rule-hi);font-size:calc(12px*var(--fs,1))}',
    '.dm-nav::-webkit-scrollbar{display:none}',
    '.dm-nav a{white-space:nowrap;padding:6px 10px;border-radius:6px;color:var(--ash);text-decoration:none;font-weight:600;min-height:32px;display:inline-flex;align-items:center}',
    '.dm-nav a:hover{background:var(--slate-hi);color:var(--bone)}',
    '.dm-nav a[aria-current="page"]{background:var(--slate-hi);color:var(--arc)}',
    '.dm-nav a:focus-visible,.dm-nav-search:focus-visible{outline:2px solid var(--arc);outline-offset:-2px}',
    '.dm-nav-search{margin-left:auto;white-space:nowrap;display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:0 10px;',
    '  background:var(--ink);border:1px solid var(--rule-hi);border-radius:6px;color:var(--ash);font:inherit;cursor:pointer}',
    '.dm-nav-search kbd{font-size:calc(12px*var(--fs,1));border:1px solid var(--rule-hi);border-radius:3px;padding:0 4px}',
    // v408: Search never scrolls out of reach, and on the pages with a narrow
    // column (DM, the sheets) the bar is as wide as its links need.
    '.dm-nav-search{position:sticky;right:0;flex:none;z-index:1}',
    '@media (min-width:761px){.sheet > .dm-nav{width:max-content;min-width:100%;max-width:calc(100vw - 40px);position:relative;left:50%;transform:translateX(-50%)}}',
    '.dm-nav-sep{flex:none;width:1px;height:16px;margin:0 6px;background:var(--rule-hi)}',
    '.dm-menu-btn,.dm-menu:not([open]){display:none!important}',
    // v414: on a phone the bar gives way to Menu (unless the page has no header for it).
    '@media (max-width:760px){.dm-nav:not(.dm-nav-keep),.dm-nav-back{display:none!important}',
    '  .dm-nav a,.dm-nav-search{min-height:40px}.dm-nav-search kbd{display:none}',
    '  html .dm-menu-btn{display:inline-flex!important;align-items:center;gap:8px;flex:none;height:40px;min-height:40px;padding:0 12px 0 10px;white-space:nowrap;',
    '    background:var(--slate-hi);border:1px solid var(--rule-hi);border-radius:6px;color:var(--bone);text-align:left;font:600 calc(13px*var(--fs,1))/1.15 var(--ui)}',
    '  .dm-menu-btn small{display:block;font-size:calc(12px*var(--fs,1));font-weight:400;color:var(--ash)}',
    '  .dm-nav-title{position:absolute!important;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}',
    // What a 360px header has no room for: the campaign's name, the spell count, a wide filter.
    '  body > .top > #campaign-badge,.hdr #sl-total{display:none!important}',
    '  .stories-hdr{gap:6px!important;padding-inline:12px!important}.stories-hdr .hdr-right{gap:6px!important}.stories-hdr .stories-filter{width:84px;min-width:0;padding-inline:6px}}',
    '.dm-menu{position:fixed;inset:auto 0 0 0;width:100%;max-width:100%;max-height:90vh;max-height:90dvh;margin:0;padding:0;overflow-y:auto;overscroll-behavior:contain;',
    '  background:var(--slate);color:var(--bone);border:0;border-top:1px solid var(--rule-hi);border-radius:16px 16px 0 0}',
    '.dm-menu::backdrop{background:#000a}',
    '.dm-menu-in{padding:16px 16px calc(16px + env(safe-area-inset-bottom))}',
    '.dm-menu h2{margin:14px 0 6px;font-family:var(--ui);font-size:calc(13px*var(--fs,1));font-weight:600;color:var(--ash)}',
    '.dm-menu-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    'html .dm-menu-grid a,html .dm-menu-in button{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:6px 14px;box-sizing:border-box;',
    '  border:1px solid var(--rule-hi);border-radius:8px;background:none;color:var(--bone);font:600 calc(15px*var(--fs,1))/1.2 var(--ui);text-decoration:none;text-align:left;cursor:pointer}',
    'html .dm-menu-grid a[aria-current="page"]{border-color:var(--arc);color:var(--arc)}',
    'html .dm-menu-in .dm-menu-search{background:var(--ink);color:var(--ash);font-weight:400}',
    'html .dm-menu-in .dm-menu-close{justify-content:center;margin-top:14px;background:var(--slate-hi)}',
    '.dm-menu a:focus-visible,.dm-menu button:focus-visible{outline:2px solid var(--arc);outline-offset:1px}',
  ].join('\n');
  document.head.appendChild(st);
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('DOMContentLoaded', renderDmNav);
}
