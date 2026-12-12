// Written by Irmak Hakman — 2026-12-12 04:19
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Panel pop-out ───────────────────────────────────────────────────────────
// Pops the left panel, right panel, or chat bar out into its own browser window.
// The REAL panel DOM node is moved into the pop-out window (not a copy), so it
// keeps updating live: the opener's document.getElementById / querySelector(All)
// are patched to also search open pop-out windows, which means every existing
// render path and SSE handler transparently targets the panel wherever it lives.
// Closing the pop-out window (or toggling the button again) docks the panel back
// into its exact original position.
(function () {
  const PANELS = {
    'left-panel': { title: 'Initiative & Tools',  w: 300, h: 760, btn: 'btn-pop-left'  },
    'side-panel': { title: 'Character / Details',  w: 320, h: 760, btn: 'btn-pop-right' },
    'chat-bar':   { title: 'Chat',                 w: 460, h: 540, btn: 'btn-pop-chat'  },
  };

  // id -> { win, placeholder, node, cssText, timer }
  const _popouts = {};
  let _patched = false;

  function _anyOpen() {
    for (const id in _popouts) { const w = _popouts[id].win; if (w && !w.closed) return true; }
    return false;
  }
  function _popupDocs() {
    const out = [];
    for (const id in _popouts) {
      const w = _popouts[id].win;
      if (w && !w.closed && w.document) out.push(w.document);
    }
    return out;
  }

  // Patch the opener's lookup methods so panel content living in a pop-out window
  // is still found by all the code that renders into it. No-ops (native path) when
  // nothing is popped out, so there is zero behaviour change in the common case.
  function _patchLookups() {
    if (_patched) return;
    _patched = true;
    const d = document;
    const _gebi = Document.prototype.getElementById;
    const _qs   = Document.prototype.querySelector;
    const _qsa  = Document.prototype.querySelectorAll;

    d.getElementById = function (id) {
      const el = _gebi.call(this, id);
      if (el || !_anyOpen()) return el;
      for (const pd of _popupDocs()) { const e = pd.getElementById(id); if (e) return e; }
      return el;
    };
    d.querySelector = function (sel) {
      const el = _qs.call(this, sel);
      if (el || !_anyOpen()) return el;
      for (const pd of _popupDocs()) { try { const e = pd.querySelector(sel); if (e) return e; } catch {} }
      return el;
    };
    d.querySelectorAll = function (sel) {
      const main = _qsa.call(this, sel);
      if (!_anyOpen()) return main;
      let extra = null;
      for (const pd of _popupDocs()) {
        try {
          const nl = pd.querySelectorAll(sel);
          if (nl.length) { if (!extra) extra = []; for (let i = 0; i < nl.length; i++) extra.push(nl[i]); }
        } catch {}
      }
      return extra ? [...main, ...extra] : main;
    };
  }

  // Window-control methods must never be clobbered, or an inline handler in the
  // pop-out could end up closing/moving the wrong window.
  const _DENY = new Set([
    'close', 'open', 'focus', 'blur', 'print', 'stop', 'alert', 'confirm', 'prompt',
    'postMessage', 'moveTo', 'moveBy', 'resizeTo', 'resizeBy', 'scroll', 'scrollTo',
    'scrollBy', 'find', 'getComputedStyle', 'matchMedia', 'requestAnimationFrame',
  ]);
  // Copy the opener's global functions onto the pop-out window so inline on*
  // handlers (which resolve names in the pop-out's scope) reach the app code.
  // The functions themselves still run in the opener realm, so their `document`
  // is the opener's patched document — which finds the moved node.
  function _exposeGlobals(win) {
    for (const k of Object.getOwnPropertyNames(window)) {
      if (_DENY.has(k)) continue;
      let v;
      try { v = window[k]; } catch { continue; }
      if (typeof v !== 'function') continue;
      try { win[k] = v; } catch {}
    }
  }

  function _markBtn(id, on) {
    const b = document.getElementById(PANELS[id].btn);
    if (b) b.classList.toggle('pop-active', on);
  }

  // The pop-out window's HTML is built client-side via document.write, so it
  // never passes through the server's ?v=N injection middleware. Without a
  // version query the CSS URLs are bare (e.g. /css/table-sheet-popout.css),
  // which the server caches `immutable` for a year (and the service worker
  // precaches), so an updated stylesheet — e.g. the tabbed-sheet rules added
  // later — is never re-fetched and the pop-out renders with stale CSS.
  // Reuse the ?v= the server already injected onto the opener's own assets so
  // the pop-out fetches the exact same fresh files.
  function _assetVer() {
    const tags = document.querySelectorAll('link[rel="stylesheet"][href*="?v="],script[src*="?v="]');
    for (const t of tags) {
      const m = (t.getAttribute('href') || t.getAttribute('src') || '').match(/[?&]v=([^&#]+)/);
      if (m) return '?v=' + m[1];
    }
    return '';
  }

  function _nudgeLayout() {
    try { window.dispatchEvent(new Event('resize')); } catch {}
  }

  // Size the pop-out window to the user's screen. The character sheet wants room
  // for its multi-column layout, so it opens larger (~half the screen, capped);
  // the other panels keep their compact defaults but are clamped to fit. The
  // window is centered on whichever monitor the app currently lives on.
  function _winSize(id, cfg) {
    const sw = (window.screen && screen.availWidth)  || window.innerWidth  || 1024;
    const sh = (window.screen && screen.availHeight) || window.innerHeight || 768;
    let w, h;
    if (id === 'side-panel') {
      w = Math.round(Math.min(Math.max(sw * 0.5, 380), 980, sw - 40));
      h = Math.round(Math.min(Math.max(sh * 0.9, 520), sh - 40));
    } else {
      w = Math.min(cfg.w, sw - 40);
      h = Math.min(cfg.h, sh - 40);
    }
    const dx = (window.screenLeft != null ? window.screenLeft : window.screenX) || 0;
    const dy = (window.screenTop  != null ? window.screenTop  : window.screenY) || 0;
    const left = Math.round(dx + Math.max(0, (sw - w) / 2));
    const top  = Math.round(dy + Math.max(0, (sh - h) / 2));
    return { w, h, left, top };
  }

  function _popOut(id) {
    const cfg = PANELS[id];
    if (!cfg || _popouts[id]) return;
    const node = document.getElementById(id);
    if (!node) return;
    _patchLookups();

    const s = _winSize(id, cfg);
    const win = window.open(
      '', 'popout-' + id,
      `width=${s.w},height=${s.h},left=${s.left},top=${s.top},resizable=yes,scrollbars=yes,menubar=no,toolbar=no,location=no,status=no`
    );
    if (!win) { alertDialog('Allow pop-ups for this site, then try again.', { title: 'The browser blocked the pop-out' }); return; }

    const theme = document.body.dataset.theme || 'classic';
    const v = _assetVer();
    win.document.open();
    win.document.write(
      // class="lamplit" and the token/font/base sheets are REQUIRED here. The
      // token block used to live inside table.css, so linking table.css alone
      // was enough; once tokens moved to their own file this window was left
      // with 363 var() references and nothing defining them.
      // The display template (js/lib/template.js) is copied across as it is now.
      '<!DOCTYPE html><html lang="en" class="lamplit"' +
        (document.documentElement.dataset.template ? ' data-template="' + document.documentElement.dataset.template + '"' : '') +
        (document.documentElement.style.getPropertyValue('--fs') ? ' style="--fs:' + Number(document.documentElement.style.getPropertyValue('--fs')) + '"' : '') +
        '><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + cfg.title + '</title>' +
      '<link rel="stylesheet" href="/css/tokens.css' + v + '">' +
      '<link rel="stylesheet" href="/css/templates.css' + v + '">' +
      '<link rel="stylesheet" href="/css/fonts.css' + v + '">' +
      '<link rel="stylesheet" href="/css/base.css' + v + '">' +
      '<link rel="stylesheet" href="/css/table.css' + v + '">' +
      '<link rel="stylesheet" href="/css/table-theme-modern.css' + v + '">' +
      // The HP row, condition list and turn marks (v409; they were unstyled here).
      '<link rel="stylesheet" href="/css/table-ux.css' + v + '">' +
      '<link rel="stylesheet" href="/css/table-sheet-popout.css' + v + '">' +
      // The Cast a Spell button and chat spell cards (js/lib/spell-cast.js, chat-render.js).
      '<link rel="stylesheet" href="/css/spell-cast.css' + v + '">' +
      '<style>' +
        'html,body{margin:0;height:100%;overflow:hidden;background:var(--ink,#080C15);color:var(--bone,#E6EDF7)}' +
        '#po-host{position:fixed;inset:0;display:flex;flex-direction:column}' +
        '#po-host>*{flex:1 1 auto;min-height:0;width:100%!important;max-width:none!important;' +
          'height:auto!important;border:0!important;box-shadow:none!important}' +
        '#po-host>#chat-bar{display:flex;flex-direction:column}' +
        '#po-host #chat-body-wrap{flex:1 1 auto;min-height:0}' +
        '#po-host #chat-log{flex:1 1 auto;min-height:0;height:auto!important;max-height:none!important}' +
        '#po-host .resize-handle-h,#po-host .resize-handle,#po-host #rh-chat,' +
        '#po-host #rh-left,#po-host #rh-right{display:none!important}' +
      '</style></head><body><div id="po-host"></div></body></html>'
    );
    win.document.close();

    // Clone the opener's icon sprite rather than loading icons.js here: an
    // external script inside a document.write'd document blocks the parser,
    // which leaves win.document.body null on the very next line.
    try {
      const sprite = document.querySelector('[data-icon-sprite]');
      if (sprite && win.document.body) {
        win.document.body.insertBefore(win.document.importNode(sprite, true), win.document.body.firstChild);
      }
    } catch {}
    win.document.body.dataset.theme = theme;
    win.document.body.className = document.body.className;
    // The Character/Details pop-out gets the redesigned full-sheet layout. All of
    // its styling is scoped under this class, so the docked panel and the other
    // pop-outs (initiative, chat) are completely unaffected.
    if (id === 'side-panel') win.document.body.classList.add('po-sheet-window');

    // Remember the original slot, then physically move the node into the pop-out.
    const placeholder = document.createComment('popout:' + id);
    node.parentNode.insertBefore(placeholder, node);
    _popouts[id] = { win, placeholder, node, cssText: node.style.cssText, timer: null };

    const host = win.document.getElementById('po-host');
    win.document.adoptNode(node);
    host.appendChild(node);
    node.style.display = '';   // make sure it is visible even if it was toggled off

    _exposeGlobals(win);
    // Feature chips and spell names open their card inside this window too
    // (lookup-card.js, feature-info.js); their styles are injected, not linked.
    try {
      if (typeof lkAttach === 'function') lkAttach(win.document);
      if (typeof _ftStyle === 'function') _ftStyle(win.document);
      if (typeof keyRowsWatch === 'function') keyRowsWatch(win.document);
    } catch {}
    _markBtn(id, true);
    _nudgeLayout();

    // Chat should open scrolled to the newest message (after layout settles).
    if (id === 'chat-bar') {
      setTimeout(() => { const log = node.querySelector('.chat-log'); if (log) log.scrollTop = log.scrollHeight; }, 80);
    }

    // Dock back the instant the window starts closing — the node is still alive
    // in the popup document here, which is far more reliable than re-homing an
    // orphaned node after the close poll notices (that left the panel inert).
    const onClose = () => _dock(id);
    try { win.addEventListener('pagehide', onClose); } catch {}
    try { win.addEventListener('beforeunload', onClose); } catch {}

    // Fallback poll in case pagehide/beforeunload doesn't fire.
    _popouts[id].timer = setInterval(() => {
      const rec = _popouts[id];
      if (rec && rec.win.closed) _dock(id);
    }, 600);
    try { win.focus(); } catch {}
  }

  function _dock(id) {
    const rec = _popouts[id];
    if (!rec) return;
    delete _popouts[id];
    if (rec.timer) clearInterval(rec.timer);

    // Pull the node back into the opener document and restore its exact slot.
    try { document.adoptNode(rec.node); } catch {}
    rec.node.style.cssText = rec.cssText || '';
    if (rec.placeholder && rec.placeholder.parentNode) {
      rec.placeholder.parentNode.replaceChild(rec.node, rec.placeholder);
    } else {
      document.body.appendChild(rec.node);
    }
    try { if (rec.win && !rec.win.closed) rec.win.close(); } catch {}
    _markBtn(id, false);
    _nudgeLayout();
    // Docked chat should show the newest message, not jump back to the top.
    if (id === 'chat-bar') {
      const log = rec.node.querySelector('.chat-log');
      if (log) setTimeout(() => { log.scrollTop = log.scrollHeight; }, 0);
    }
    // Let panels that cache per-token state rebind to the freshly re-homed DOM.
    try { window.dispatchEvent(new CustomEvent('popout-docked', { detail: { id } })); } catch {}
  }

  function togglePopout(id) {
    if (_popouts[id]) _dock(id);
    else _popOut(id);
  }

  // Don't leave orphaned pop-outs behind if the table page is reloaded/closed.
  window.addEventListener('beforeunload', () => {
    for (const id in _popouts) { try { _popouts[id].win.close(); } catch {} }
  });

  window.togglePopout = togglePopout;
  window.dockAllPopouts = function () { for (const id in _popouts) _dock(id); };
  // Lets callers ask before docking — a waiting screen docks the left panel so
  // its pop-out cannot show players what the image is meant to be covering.
  // The popped-out window being used right now, so a question opens there.
  window.popoutActiveDoc = function () { return _popupDocs().find(d => d.hasFocus()) || null; };
  window.isPoppedOut = function (id) { return !!_popouts[id]; };
})();
