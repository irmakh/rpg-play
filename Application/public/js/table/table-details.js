// Written by Irmak Hakman — 2026-12-12 05:07
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── The Details panel: named buttons down the side (v412) ────────────────────
// HP, conditions and the turn marks stay pinned on top (#rp-top, table.html).
// Below them a strip of buttons (#rp-rail) picks ONE section to show in
// #rp-body: Attack, Spells, Rolls, Items, Features, Handouts and Token.
//
// The sheet's sections come from renderSideCharacter (table-panel.js),
// renderMonsterFullStats (table-monsters.js) and renderCompanionPanel
// (table-companions.js), all through sidePanes(). Token is fixed markup in
// table.html, filled by _refreshHpPanel (table-hppanel.js).
//
// The console page loads this file too, without a strip: everything here then
// only returns markup.

const SIDE_TABS = {
  attack:   ['Attack',   'swords'],
  spells:   ['Spells',   'star'],
  rolls:    ['Rolls',    'dice'],
  items:    ['Items',    'bag'],
  features: ['Features', 'book'],
  handouts: ['Handouts', 'document'],
  token:    ['Token',    'target'],
};

let _sideActiveTab = 'attack';   // the section asked for; another shows when this token lacks it
let _sideSections = [];          // [{ key, label, badge }] of the sheet in the panel
let _sideTokenOn = false;        // the viewer may change this token (DM, or a companion's owner)

function _sideIcon(name) {
  return `<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
}

function _sideRailList() {
  return _sideTokenOn ? [..._sideSections, { key: 'token' }] : _sideSections;
}
function _sideShownTab() {
  const list = _sideRailList();
  const hit = list.find(s => s.key === _sideActiveTab) || list[0];
  return hit ? hit.key : '';
}

/**
 * The sections of one sheet, as markup for #side-qroll-content; those without
 * content are left out. Also redraws the strip, so a caller only sets innerHTML.
 * list: [{ key, label?, badge?, html }]
 */
function sidePanes(list) {
  const on = list.filter(s => s && s.html);
  _sideSections = on.map(({ key, label, badge }) => ({ key, label, badge }));
  sideRailDraw();
  const shown = _sideShownTab();
  return on.map(s => `<div id="rp-tab-${s.key}" class="rp-tab-pane"${s.key === shown ? '' : ' hidden'}>${s.html}</div>`).join('');
}

/** No sheet to show: a line of text, and only Token on the strip. */
function sideBlank(msg) {
  _sideSections = [];
  sideRailDraw();
  return msg ? `<div class="rp-tab-empty">${esc(msg)}</div>` : '';
}

/** Whether the Token section is there for the token in the panel. */
function sideTokenAccess(on) {
  if (_sideTokenOn === !!on) return;
  _sideTokenOn = !!on;
  sideRailDraw();
}

// Rebuilt only when the set of sections changes, so a click or a live update
// never takes the keyboard focus off a button.
function sideRailDraw() {
  const rail = document.getElementById('rp-rail');
  if (!rail) return;
  const list = _sideRailList();
  const sig = list.map(s => s.key + ':' + (s.label || '')).join('|');
  if (rail.dataset.sig !== sig) {
    rail.dataset.sig = sig;
    rail.innerHTML = list.map(s => {
      const [label, icon] = SIDE_TABS[s.key];
      return `<button type="button" id="rp-tabbtn-${s.key}" onclick="setSideTab('${s.key}')">${_sideIcon(icon)}`
        + `<span>${esc(s.label || label)}</span><b class="rp-rail-n" hidden></b></button>`;
    }).join('');
  }
  rail.hidden = !list.length;
  _sideRailSync();
}

function _sideRailSync() {
  const shown = _sideShownTab();
  for (const key of Object.keys(SIDE_TABS)) {
    const pane = document.getElementById('rp-tab-' + key);
    if (pane) pane.hidden = key !== shown;
    const btn = document.getElementById('rp-tabbtn-' + key);
    if (btn) btn.setAttribute('aria-current', String(key === shown));
  }
  for (const s of _sideSections) sideRailBadge(s.key, s.badge);
}

/** The count on a strip button (handouts not read yet); 0 hides it. */
function sideRailBadge(key, n) {
  const s = _sideSections.find(x => x.key === key);
  if (s) s.badge = n;
  const el = document.getElementById('rp-tabbtn-' + key)?.querySelector('.rp-rail-n');
  if (!el) return;
  el.hidden = !n;
  el.textContent = n || '';
}

function setSideTab(name) {
  if (!SIDE_TABS[name]) return;
  _sideActiveTab = name;
  // Opening Handouts counts as reading whatever is currently readable.
  if (name === 'handouts' && typeof sideHandoutsMarkSeen === 'function') sideHandoutsMarkSeen();
  _sideRailSync();
  const body = document.getElementById('rp-body');
  if (body) body.scrollTop = 0;
}

// ── Rows shared by characters, monsters and companions ───────────────────────
// Everything passed as *Html is markup the caller has escaped already.

/** A button in the panel. onclick: handler code, its values through escJs. */
function sideBtn(labelHtml, onclick, o = {}) {
  return `<button type="button" class="rp-b${o.cls ? ' ' + o.cls : ''}" onclick="${onclick}"`
    + (o.title ? ` title="${esc(o.title)}"` : '') + (o.aria ? ` aria-label="${esc(o.aria)}"` : '')
    + `>${labelHtml}</button>`;
}

/** A row: a name, a smaller line under it, its buttons at the right. */
function sideRow(nameHtml, subHtml, btnsHtml) {
  return `<div class="rp-row"><div class="rp-row-n"><b>${nameHtml}</b>${subHtml ? `<small>${subHtml}</small>` : ''}</div>`
    + (btnsHtml ? `<div class="rp-row-b">${btnsHtml}</div>` : '') + `</div>`;
}

/** The small "send to chat" button. */
function sideChatBtn(onclick, name) {
  return sideBtn(_sideIcon('chat'), onclick, { cls: 'ico', title: `Send ${name || 'this'} to chat`, aria: `Send ${name || 'this'} to chat` });
}

function _sideSigned(n) { return (n >= 0 ? '+' : '') + n; }

/**
 * The six abilities, a check and a save in one cell each.
 * list: [{ n, score, check, checkClick, save, saveClick, prof }]; a missing
 * check or save shows as a dash.
 */
function sideAbilitiesHTML(list) {
  const cell = (what, a, val, click) => (val == null || val === ''
    ? `<button type="button" disabled>${what}<b>–</b></button>`
    : `<button type="button" onclick="${click}" title="${esc(`${a.n} ${what.toLowerCase()} (d20${val})`)}${what === 'Save' && a.prof ? ', proficient' : ''}">`
      + `${what}<b>${esc(val)}</b></button>`);
  return `<div class="rp-flat-hdr">Abilities</div><div class="rp-abl">` + list.map(a =>
    `<div class="rp-abl-c"><div><b>${esc(a.n)}</b> ${esc(a.score ?? '')}</div><span>`
    + cell('Check', a, a.check, a.checkClick)
    + cell('Save', a, a.save, a.saveClick).replace('<button', a.prof ? '<button class="prof"' : '<button')
    + `</span></div>`).join('') + `</div>`;
}

/** Initiative and the skills, one to a row. list: [{ name, val, click }] */
function sideRollsHTML(list) {
  if (!list.length) return '';
  return `<div class="rp-flat-hdr">Initiative and skills</div><div class="rp-rolls">` + list.map(r =>
    `<button type="button" onclick="${r.click}"><span>${esc(r.name)}</span><b>${esc(r.val)}</b></button>`).join('') + `</div>`;
}

/** Facts with nothing to click: [[label, value]], empty ones left out. */
function sideFactsHTML(list) {
  const rows = list.filter(([, v]) => v != null && v !== '');
  return rows.length ? `<div class="rp-facts">` + rows.map(([l, v]) => `<div><b>${esc(l)}</b> ${esc(String(v))}</div>`).join('') + `</div>` : '';
}
