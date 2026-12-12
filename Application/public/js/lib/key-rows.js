// Written by Irmak Hakman — 2026-12-12 04:18
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Keyboard access to everything that reacts to a click (v410).
 *
 * Many rows (initiative, spells, calendar days, skill rolls) are a <div>, <td>
 * or <span> with an onclick, which Tab skips. This makes each one a Tab stop
 * and lets Enter or Space do what a click does. Rows drawn later are picked up
 * as they appear. Nothing looks different until Tab reaches one.
 *
 * Left alone: real buttons and links, rows that already handle the keyboard,
 * and the dark area behind a window (a click there only closes it).
 */
(function () {
  const ROWS = ':is(div,span,td,tr,li,img)[onclick]:not([tabindex])';

  // Backdrops: by id or class, or by what the handler does.
  function isBackdrop(el) {
    if (/(^|-)(modal|overlay|lightbox|bg|back)$/.test(el.id) || el.classList.contains('modal-overlay')) return true;
    const code = el.getAttribute('onclick') || '';
    return /^\s*if\s*\(\s*!?\s*event\.target/.test(code) || /^\s*event\.stopPropagation\(\);?\s*$/.test(code);
  }

  function scan(root) {
    root.querySelectorAll(ROWS).forEach(el => {
      if (isBackdrop(el)) return;
      el.setAttribute('tabindex', '0');
      el.setAttribute('data-krow', '');
      // A table cell or a list item keeps its own role, or the table falls apart.
      if (!el.hasAttribute('role') && !/^(TD|TR|LI)$/.test(el.tagName)) el.setAttribute('role', 'button');
    });
  }

  // After a click with the mouse the row has focus too, but Space must still
  // mean what it means on that page. Only focus that came from the keyboard counts.
  let byKey = false;

  function onKey(e) {
    if (e.key === 'Tab') { byKey = true; return; }
    if ((e.key !== 'Enter' && e.key !== ' ') || !byKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target;
    if (!el || !el.hasAttribute || !el.hasAttribute('data-krow')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    const doc = el.ownerDocument, code = el.getAttribute('onclick');
    el.click();
    // The click often redraws the list. Put the keyboard back on the same row.
    [0, 400].forEach(ms => setTimeout(() => {
      if (el.isConnected || (doc.activeElement && doc.activeElement !== doc.body)) return;
      const again = [...doc.querySelectorAll('[onclick]')].find(x => x.getAttribute('onclick') === code);
      if (again) { scan(doc); again.focus({ preventScroll: true }); }
    }, ms));
  }

  /** Start on a document; the table calls it for each popped-out window too. */
  function watch(doc) {
    if (!doc || !doc.body || doc.body.hasAttribute('data-krows')) return;
    doc.body.setAttribute('data-krows', '');
    const st = doc.createElement('style');
    st.textContent = '[data-krow]:focus{outline:none}[data-krow]:focus-visible{outline:2px solid var(--arc,#E0A93F)!important;outline-offset:-2px}';
    doc.head.appendChild(st);
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('pointerdown', () => { byKey = false; }, true);
    let due = false;
    const again = () => {
      if (due) return;
      due = true;
      setTimeout(() => { due = false; scan(doc); }, 60);
    };
    new MutationObserver(again).observe(doc.body, { childList: true, subtree: true });
    scan(doc);
  }

  window.keyRowsWatch = watch;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => watch(document));
  else watch(document);
})();
