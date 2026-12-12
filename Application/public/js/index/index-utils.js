// Written by Irmak Hakman — 2026-12-12 04:43
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Ability score helpers ─────────────────────────────────────────────────────
function getMod(stat) {
  const score = parseInt(document.querySelector(`[data-key="${stat}"]`)?.value) || 10;
  return Math.floor((score - 10) / 2);
}
function fmt(n) { return (n >= 0 ? '+' : '') + n; }

// ── Status display ────────────────────────────────────────────────────────────
let statusTimer = null;
function setStatus(msg, isError) {
  const el = document.getElementById('save-status');
  el.textContent = msg;
  el.className = isError ? 'error' : (msg ? 'info' : '');
  clearTimeout(statusTimer);
  if (msg) statusTimer = setTimeout(() => { el.textContent = ''; el.className = ''; }, 2500);
}

// ── Loading overlay ───────────────────────────────────────────────────────────
function showLoading(msg = 'Loading…') {
  document.getElementById('loading-label').textContent = msg;
  document.getElementById('loading-overlay').classList.add('active');
}
function hideLoading() {
  document.getElementById('loading-overlay').classList.remove('active');
}

// ── Generic alert / confirm modals ────────────────────────────────────────────
function showAlert(msg) {
  document.getElementById('alert-msg').textContent = msg;
  document.getElementById('alert-modal').style.display = 'flex';
}
function closeAlert() {
  document.getElementById('alert-modal').style.display = 'none';
}

let confirmCallback = null;
function showConfirm(msg, onConfirm) {
  document.getElementById('confirm-msg').textContent = msg;
  confirmCallback = onConfirm;
  document.getElementById('confirm-modal').style.display = 'flex';
}
function closeConfirm() {
  document.getElementById('confirm-modal').style.display = 'none';
  confirmCallback = null;
}
function acceptConfirm() {
  const cb = confirmCallback;
  closeConfirm();
  if (cb) cb();
}

// ── Tab switching ─────────────────────────────────────────────────────────────
function showTab(name, el) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.remove('active');
    // roving tabindex: only the selected tab is in the tab order, so Tab moves
    // past the tablist instead of through all ten buttons
    t.setAttribute('aria-selected', 'false');
    t.setAttribute('tabindex', '-1');
  });
  document.getElementById('tab-' + name).classList.add('active');
  el.classList.add('active');
  el.setAttribute('aria-selected', 'true');
  el.setAttribute('tabindex', '0');
  if (name === 'treasury') loadTreasuryTab();
  if (name === 'handouts' && typeof loadHandouts === 'function') loadHandouts();
  if (name === 'calendar') pcalLoad();
  if (name === 'actions' && typeof renderActionsTab === 'function') renderActionsTab();
  // On a phone Chat and Initiative are pages of their own: showing a tab leaves them.
  if (typeof phoneClosePanels === 'function' && isPhoneView()) phoneClosePanels();
  if (typeof syncPhoneNav === 'function') syncPhoneNav(name);
}


// Arrow-key navigation for the sheet's tablist, per the WAI-ARIA tabs pattern.
// Left/Right move and activate, Home/End jump to the ends. Hidden tabs (the
// DM-only ones) are skipped so arrowing never lands on something invisible.
// Guarded: the unit tests evaluate this file inside a vm context whose document
// stub has no addEventListener, and an unguarded top-level call throws there.
if (typeof document !== 'undefined' && document.addEventListener) {
document.addEventListener('keydown', function (e) {
  const tab = e.target.closest && e.target.closest('.tabs [role="tab"]');
  if (!tab) return;
  const keys = { ArrowRight: 1, ArrowLeft: -1, Home: 'first', End: 'last' };
  if (!(e.key in keys)) return;
  const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')]
    .filter(t => t.offsetParent !== null);
  if (!tabs.length) return;
  const move = keys[e.key];
  let next;
  if (move === 'first') next = tabs[0];
  else if (move === 'last') next = tabs[tabs.length - 1];
  else next = tabs[(tabs.indexOf(tab) + move + tabs.length) % tabs.length];
  e.preventDefault();
  next.focus();
  next.click();
});
}

// ── Persistent vitals ────────────────────────────────────────────────────────
// Mirrors the real HP/AC/Speed inputs (which stay the single source of truth,
// inside the Combat card) and writes back through them, so the existing
// delegated autosave on #char-body persists the change with no new save path.
function _vitEl(key) { return document.querySelector('[data-key="' + key + '"]'); }

function syncVitals() {
  const box = document.getElementById('vitals');
  if (!box) return;
  const cur = parseInt(_vitEl('hpcur')?.value, 10);
  const max = parseInt(_vitEl('hpmax')?.value, 10);
  const tmp = parseInt(_vitEl('hptemp')?.value, 10) || 0;
  if (isNaN(cur) && isNaN(max)) { box.hidden = true; return; }
  box.hidden = false;

  const ring = document.getElementById('vitals-ring');
  // v408: temporary hit points are shown beside the total, not added into it,
  // the same as on the table.
  const hp = isNaN(cur) ? 0 : cur;
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((hp / max) * 100))) : 100;
  ring.style.setProperty('--hp', pct);
  ring.toggleAttribute('data-hurt', pct <= 50 && hp > 0);
  if (hp <= 0) ring.setAttribute('data-state', 'down'); else ring.removeAttribute('data-state');

  document.getElementById('vitals-hp').textContent = isNaN(cur) ? '-' : String(hp);
  document.getElementById('vitals-hpmax').textContent = max > 0 ? 'of ' + max : '';
  const tmpEl = document.getElementById('vitals-temp');
  if (tmpEl) tmpEl.textContent = tmp > 0 ? '+' + tmp + ' temp' : '';
  const ac = _vitEl('ac')?.value, sp = _vitEl('speed')?.value;
  document.getElementById('vitals-ac').textContent = ac || '-';
  document.getElementById('vitals-speed').textContent = sp || '-';
}

// sign: -1 damage, +1 healing. Temp HP soaks damage first, as 5e expects.
function vitalsApply(sign) {
  const amtEl = document.getElementById('vitals-amt');
  let amt = Math.abs(parseInt(amtEl.value, 10));
  if (!amt || isNaN(amt)) { amtEl.focus(); return; }
  const curEl = _vitEl('hpcur'), tmpEl = _vitEl('hptemp');
  if (!curEl) return;
  const before = { cur: curEl.value, tmp: tmpEl ? tmpEl.value : '' };
  let cur = parseInt(curEl.value, 10) || 0;
  const max = parseInt(_vitEl('hpmax')?.value, 10) || 0;

  if (sign < 0) {
    let tmp = parseInt(tmpEl?.value, 10) || 0;
    if (tmp > 0) {
      const soaked = Math.min(tmp, amt);
      tmp -= soaked; amt -= soaked;
      tmpEl.value = String(tmp);
      tmpEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    cur = Math.max(0, cur - amt);
  } else {
    cur = max > 0 ? Math.min(max, cur + amt) : cur + amt;
  }
  curEl.value = String(cur);
  // bubbles so the delegated autosave listener on #char-body picks it up
  curEl.dispatchEvent(new Event('input', { bubbles: true }));
  amtEl.value = '';
  syncVitals();
  _vitalsUndoNotice(before);
}

// "-7" / "+5" / "20" from the amount box (js/lib/combat-rules.js parseHpEntry).
function vitalsApplyEntry(entry) {
  if (!entry) return;
  const amtEl = document.getElementById('vitals-amt');
  if (entry.mode !== 'set') { amtEl.value = String(entry.n); vitalsApply(entry.mode === 'dmg' ? -1 : 1); return; }
  const curEl = _vitEl('hpcur'), tmpEl = _vitEl('hptemp');
  if (!curEl) return;
  const before = { cur: curEl.value, tmp: tmpEl ? tmpEl.value : '' };
  const max = parseInt(_vitEl('hpmax')?.value, 10) || 0;
  curEl.value = String(max > 0 ? Math.min(max, entry.n) : entry.n);
  curEl.dispatchEvent(new Event('input', { bubbles: true }));
  amtEl.value = '';
  syncVitals();
  _vitalsUndoNotice(before);
}

// "HP 24 → 17" with Undo for 15 seconds, refused if HP changed again since.
function _vitalsUndoNotice(before) {
  if (typeof notifUndoToast !== 'function') return;
  const curEl = _vitEl('hpcur'), tmpEl = _vitEl('hptemp');
  if (!curEl) return;
  const after = { cur: curEl.value, tmp: tmpEl ? tmpEl.value : '' };
  if (after.cur === before.cur && after.tmp === before.tmp) return;
  const d = (parseInt(after.cur) || 0) - (parseInt(before.cur) || 0);
  const t = (parseInt(after.tmp) || 0) - (parseInt(before.tmp) || 0);
  const parts = [];
  if (d) parts.push(`${d > 0 ? '+' : ''}${d} HP`);
  if (t) parts.push(`${t > 0 ? '+' : ''}${t} temp`);
  notifUndoToast({ kind: d < 0 || t < 0 ? 'damage' : 'healing', title: parts.join(', '), body: `HP ${after.cur || 0}` }, null, {
    undo: async () => {
      if (curEl.value !== after.cur || (tmpEl && tmpEl.value !== after.tmp)) throw new Error('HP changed again, so it was not undone');
      if (tmpEl) { tmpEl.value = before.tmp; tmpEl.dispatchEvent(new Event('input', { bubbles: true })); }
      curEl.value = before.cur;
      curEl.dispatchEvent(new Event('input', { bubbles: true }));
      syncVitals();
      return `HP is back to ${before.cur || 0}`;
    },
  });
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('input', function (e) {
    if (e.target.matches && e.target.matches('[data-key="hpcur"],[data-key="hpmax"],[data-key="hptemp"],[data-key="ac"],[data-key="speed"]')) syncVitals();
  });
  // Enter in the amount box: "-7" damages, "+5" heals, "20" sets HP (the
  // same as the table's HP box, js/lib/combat-rules.js). A bare number with no
  // sign still damages when the page has no combat-rules.js.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.target.id !== 'vitals-amt') return;
    e.preventDefault();
    const entry = typeof parseHpEntry === 'function' ? parseHpEntry(e.target.value) : null;
    if (entry) vitalsApplyEntry(entry);
    else vitalsApply(-1);
  });
}
