// Written by Irmak Hakman — 2026-12-12 04:16
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The app's own pop-ups, in place of the browser's confirm / alert / prompt,
 * which ignore the template and the text size (v410).
 *
 *   if (!await confirmDialog({ title, message, confirmText: 'Remove', danger: true })) return;
 *   alertDialog('Message not sent.');
 *   const pw = await promptDialog({ title: 'DM password', type: 'password' });   // null when cancelled
 *
 * confirmDialog resolves true on the confirm button and false on Cancel. Escape
 * or a click outside gives `dismissValue` (false unless told otherwise).
 * Messages are plain text; a blank line starts a new paragraph.
 *
 * Self-contained: it brings its own styles, so a page needs nothing but this
 * file. On the table it opens in the popped-out window being used, not behind it.
 */
const _CD_CSS = `
.cd-back{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(4,6,11,.72)}
.cd-box{box-sizing:border-box;width:100%;max-width:calc(440px*var(--fs,1));max-height:90vh;overflow:auto;padding:calc(18px*var(--fs,1));border-radius:calc(10px*var(--fs,1));background:var(--slate,#172036);color:var(--bone,#E6EDF7);border:1px solid var(--rule-hi,#3A4A6B);box-shadow:0 18px 60px rgba(0,0,0,.55);text-align:left}
.cd-title{font-size:calc(17px*var(--fs,1));font-weight:700;line-height:1.3;margin:0 0 calc(8px*var(--fs,1));overflow-wrap:anywhere}
.cd-msg p{font-size:calc(14px*var(--fs,1));line-height:1.5;margin:0 0 calc(8px*var(--fs,1));white-space:pre-line;overflow-wrap:anywhere}
.cd-input{box-sizing:border-box;width:100%;font:inherit;font-size:max(16px,calc(15px*var(--fs,1)));padding:calc(8px*var(--fs,1)) calc(10px*var(--fs,1));border-radius:6px;background:var(--sunken,#0B1120);color:inherit;border:1px solid var(--rule-hi,#3A4A6B)}
.cd-btns{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:calc(8px*var(--fs,1));margin-top:calc(14px*var(--fs,1))}
.cd-btn{font:inherit;font-size:calc(14px*var(--fs,1));font-weight:600;min-height:calc(38px*var(--fs,1));padding:calc(7px*var(--fs,1)) calc(16px*var(--fs,1));border-radius:6px;cursor:pointer;background:var(--slate-hi,#22304D);color:var(--bone,#E6EDF7);border:1px solid var(--rule-hi,#3A4A6B)}
.cd-btn.cd-go{border-color:var(--arc,#E0A93F);box-shadow:inset 0 0 0 1px var(--arc,#E0A93F)}
.cd-btn.cd-go.cd-danger{border-color:var(--blood,#D9525E);box-shadow:inset 0 0 0 1px var(--blood,#D9525E)}
.cd-btn:focus-visible,.cd-input:focus-visible{outline:2px solid var(--arc,#E0A93F);outline-offset:2px}
@media (max-width:760px){.cd-btn{flex:1 1 auto;min-height:44px}}`;

let _cdSeq = 0;

function _cdOpen({ title, message = '', buttons, input = null, dismissValue, focus }) {
  return new Promise(resolve => {
    const doc = (typeof window.popoutActiveDoc === 'function' && window.popoutActiveDoc()) || document;
    const win = doc.defaultView || window;
    const el = (tag, cls, text) => {
      const n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    if (!doc.querySelector('style[data-cd]')) {
      const st = el('style', '', _CD_CSS);
      st.setAttribute('data-cd', '');
      doc.head.appendChild(st);
    }

    const n = ++_cdSeq;
    const back = el('div', 'cd-back');
    const box = el('div', 'cd-box');
    box.setAttribute('role', input ? 'dialog' : 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', `cd-t${n}`);
    const head = el('div', 'cd-title', title);
    head.id = `cd-t${n}`;
    box.appendChild(head);
    const paras = String(message || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    if (paras.length) {
      const msg = el('div', 'cd-msg');
      msg.id = `cd-m${n}`;
      box.setAttribute('aria-describedby', msg.id);
      paras.forEach(p => msg.appendChild(el('p', '', p)));
      box.appendChild(msg);
    }
    let field = null;
    if (input) {
      field = el('input', 'cd-input');
      field.type = input.type || 'text';
      field.value = input.value || '';
      field.autocomplete = 'off';
      field.setAttribute('aria-labelledby', head.id);
      box.appendChild(field);
    }
    const row = el('div', 'cd-btns');
    const made = buttons.map(b => {
      const btn = el('button', 'cd-btn' + (b.go ? ' cd-go' : '') + (b.danger ? ' cd-danger' : ''), b.text);
      btn.type = 'button';
      btn.addEventListener('click', () => done(b.value === undefined ? field.value : b.value));
      row.appendChild(btn);
      return btn;
    });
    box.appendChild(row);
    back.appendChild(box);

    const before = doc.activeElement;
    let closed = false;
    function done(value) {
      if (closed) return;
      closed = true;
      win.removeEventListener('keydown', onKey, true);
      back.remove();
      // Back to where the keyboard was.
      if (before && before.isConnected && before !== doc.body) { try { before.focus({ preventScroll: true }); } catch {} }
      resolve(value);
    }
    // On the window, so it runs before every page shortcut and before the Escape
    // handler of the modal underneath. Keys never reach the page behind.
    function onKey(e) {
      const all = Array.from(doc.querySelectorAll('.cd-back'));
      if (all[all.length - 1] !== back) return;          // another question is on top
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); done(dismissValue); return; }
      if (e.key === 'Enter' && field && e.target === field) { e.preventDefault(); done(field.value); return; }
      if (e.key === 'Tab') {
        const stops = field ? [field, ...made] : made;
        const at = stops.indexOf(doc.activeElement);
        e.preventDefault();
        const to = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
        stops[to].focus();
      }
    }
    win.addEventListener('keydown', onKey, true);
    // Clicks stay in here too: to the page, they would be clicks outside an open menu.
    let pressed = false;
    ['pointerdown', 'mousedown', 'mouseup', 'touchstart'].forEach(t =>
      back.addEventListener(t, e => { if (t === 'pointerdown' || t === 'mousedown') pressed = e.target === back; e.stopPropagation(); }, { passive: true }));
    back.addEventListener('click', e => {
      e.stopPropagation();
      if (e.target === back && pressed) done(dismissValue);
    });

    doc.body.appendChild(back);
    (field || made[focus] || made[0]).focus();
    if (field) field.select();
  });
}

function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'OK', cancelText = 'Cancel', danger = false, dismissValue = false } = {}) {
  return _cdOpen({
    title, message, dismissValue,
    buttons: [{ text: cancelText, value: false }, { text: confirmText, value: true, go: true, danger }],
    focus: 0,   // the safe choice has focus
  });
}

/** A message to read. Resolves once it is closed. */
function alertDialog(message, { title = 'Something went wrong', okText = 'OK' } = {}) {
  return _cdOpen({ title, message, dismissValue: true, buttons: [{ text: okText, value: true, go: true }], focus: 0 });
}

/** One line of text. Resolves to it, or null when cancelled. */
function promptDialog({ title, message = '', value = '', type = 'text', confirmText = 'OK', cancelText = 'Cancel' }) {
  return _cdOpen({
    title, message, input: { value, type }, dismissValue: null,
    buttons: [{ text: cancelText, value: null }, { text: confirmText, go: true }],
  });
}
