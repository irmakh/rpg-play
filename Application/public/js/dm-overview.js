// Written by Irmak Hakman — 2026-12-12 05:50
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── The DM page's overview (v414) ────────────────────────────────────────────
// Three cards above the page links: the running combat, the party's HP and
// conditions, and the loot requests with Give and Decline. Read from the same
// data the table and the Treasury use, and redrawn when that changes (dm.js
// connects the live events to ovSoon).

const OV_PARTY_MAX = 8;         // a long campaign keeps old characters around
let _ov = { init: null, table: null, party: null, asks: null };
let _ovAllParty = false, _ovTimer = null;

function ovHpTone(hp, max) {
  if (!(max > 0)) return '';
  const p = hp / max;
  return p <= 0.25 ? 'low' : p <= 0.5 ? 'mid' : 'ok';
}

/** The combat line: whose turn it is and how many take part, or that none runs. */
function ovCombatHTML(init, table) {
  const entries = (init && init.entries) || [];
  const on = !!(init && init.currentId);
  const cur = on ? entries.find(e => e.id === init.currentId) : null;
  const n = entries.length;
  const parked = table && table.state && table.state.waitingScreenId;
  const line = on
    ? [cur ? `${cur.name}’s turn` : '', `${n} combatant${n === 1 ? '' : 's'}`].filter(Boolean).join(', ')
    : n ? `${n} in the turn order, ready to start` : 'Start one from the table’s turn order.';
  return `<div class="ov-combat-t"><h2>${on ? 'Combat is running' : 'No combat running'}</h2><p>${esc(line)}</p>`
    + (parked ? '<p class="ov-parked">Players see a waiting screen.</p>' : '')
    + `</div><a class="btn primary" href="/table.html">Open table</a>`;
}

function ovPartyHTML(rows, all) {
  if (!rows) return '<p class="ov-empty">Could not load the party.</p>';
  if (!rows.length) return '<p class="ov-empty">No characters yet. <a href="/index.html">Add characters</a></p>';
  const shown = all ? rows : rows.slice(0, OV_PARTY_MAX);
  return '<ul class="ov-party">' + shown.map(c => {
    const pct = c.hpMax > 0 ? Math.max(0, Math.min(100, Math.round(c.hp / c.hpMax * 100))) : 0;
    const marks = [...c.conditions, c.concentration ? `Concentrating: ${c.concentration}` : ''].filter(Boolean);
    const ac = c.ac !== '' ? `AC ${esc(c.ac)}` : '';
    return `<li><a class="ov-name" href="/index.html?char=${encodeURIComponent(c.id)}" title="Open the sheet">${esc(c.name)}</a>`
      + `<span class="ov-bar ${ovHpTone(c.hp, c.hpMax)}" aria-hidden="true"><i style="width:${pct}%"></i></span>`
      + `<span class="ov-hp">${c.hpMax > 0 ? `${c.hp}/${c.hpMax}` : '–'}${c.hpTemp > 0 ? ` <small>+${c.hpTemp}</small>` : ''}<span class="sr-only"> hit points</span></span>`
      + `<span class="ov-more">${ac}${marks.length ? `${ac ? ' · ' : ''}<b>${marks.map(esc).join(', ')}</b>` : ''}</span></li>`;
  }).join('') + '</ul>'
    + (rows.length > OV_PARTY_MAX
      ? `<button type="button" class="btn sm" onclick="ovToggleParty()">${all ? 'Show fewer' : `Show all ${rows.length}`}</button>` : '');
}

function ovAsksHTML(asks) {
  if (!asks) return '<p class="ov-empty">Could not load the requests.</p>';
  if (!asks.length) return '<p class="ov-empty">Nobody is waiting for an answer.</p>';
  return asks.slice(0, 5).map(r => `<div class="ov-ask"><p>${esc(r.charName || 'Someone')} asks for <b>${esc(r.itemName)}</b></p>`
    + `<button type="button" class="btn success" onclick="ovDecide('${escJs(String(r.id))}','approve',this)">Give</button> `
    + `<button type="button" class="btn" onclick="ovDecide('${escJs(String(r.id))}','decline',this)">Decline</button></div>`).join('')
    + (asks.length > 5 ? `<p><a href="/treasury.html">${asks.length - 5} more in the Treasury</a></p>` : '');
}

function _ovDraw() {
  const put = (id, html) => {
    const el = document.getElementById(id);
    if (!el || el._ovHtml === html) return;    // unchanged: the keyboard focus stays where it is
    el._ovHtml = html;
    el.classList.remove('ov-empty');
    el.innerHTML = html;
  };
  put('ov-combat', ovCombatHTML(_ov.init, _ov.table));
  put('ov-party-list', ovPartyHTML(_ov.party, _ovAllParty));
  put('ov-asks', ovAsksHTML(_ov.asks));
}

function ovToggleParty() { _ovAllParty = !_ovAllParty; _ovDraw(); }

async function loadOverview() {
  if (!masterPw || !document.getElementById('ov-combat')) return;
  const get = async (url) => {
    try { const r = await fetch(url, { headers: { 'X-Master-Password': masterPw } }); return r.ok ? await r.json() : null; } catch { return null; }
  };
  const [init, table, party, asks] = await Promise.all(
    [get('/api/initiative'), get('/api/table'), get('/api/party'), get('/api/treasury/requests')]);
  _ov = { init, table, party, asks };
  _ovDraw();
}

/** A live change: several often come together, so they share one reload. */
function ovSoon() {
  clearTimeout(_ovTimer);
  _ovTimer = setTimeout(loadOverview, 400);
}

async function ovDecide(id, action, btn) {
  const row = btn && btn.closest('.ov-ask');
  const lock = on => { if (row) for (const b of row.querySelectorAll('button')) b.disabled = on; };
  lock(true);
  try {
    const r = await fetch(`/api/treasury/requests/${encodeURIComponent(id)}/${action}`, { method: 'POST', headers: { 'X-Master-Password': masterPw } });
    if (r.status === 401) { handleUnauth(); return; }
    const out = await r.json().catch(() => ({}));
    if (!r.ok) showStatus(out.error || 'That did not work.', true);
    else if (action !== 'approve') showStatus('Declined.');
    else showStatus(out.exhausted
      ? `Handed over. That was the last one${out.declined ? `, so ${out.declined} other request${out.declined === 1 ? ' was' : 's were'} declined` : ''}.`
      : 'Handed over.');
  } catch { showStatus('Network error.', true); }
  lock(false);
  await loadOverview();
}
