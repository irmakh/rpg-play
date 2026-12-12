// Written by Irmak Hakman — 2026-12-12 15:40
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Cast a Spell pop-up ───────────────────────────────────────────────────────
// One pop-up for the character sheet and the table (and the table's pop-out,
// which runs this page's code). It lists the spells the character can cast
// now; one that cannot be cast — no slot of its level or higher left, or its
// own uses spent — is greyed and cannot be chosen. Choosing a spell shows how
// to cast it: its own free use, a slot level (empty levels greyed, the lowest
// open one picked), or as a ritual. Cast sends POST /api/characters/:id/cast;
// the server spends the slot and posts the spell card to chat.
//
//   openSpellCast({ charId, data, headers, onDone, spellId })
//   openMonsterSpellCast({ tokenId, data, spellUses, headers, onDone })   (DM, v329)
//     data     the character's data (the sheet's collectData() / the table's qrollData)
//     headers  () => fetch headers carrying the session
//     onDone   (result) => void — result.data holds the keys the server changed
//     spellId  optional: open with this spell chosen
//     turn     optional, the table in combat (v395): { use: () => turn use, onTurn: () => bool }.
//              The pick shows what the cast uses (js/lib/turn-use.js) and Cast
//              asks first when that is already spent. Never blocks.
//
// Needs js/lib/spell-data.js. Styles: css/spell-cast.css.

const SPC_FILTERS = [['all', 'All'], ['action', 'Action'], ['bonus', 'Bonus'], ['reaction', 'Reaction'], ['ritual', 'Ritual']];
let _spc = null;   // { opts, spells, rows, filter, query, sel, option, busy }

function _spcEl() {
  let ov = document.getElementById('spc-overlay');
  if (ov) return ov;
  ov = document.createElement('div');
  ov.id = 'spc-overlay';
  ov.className = 'spc-overlay';
  ov.style.display = 'none';
  ov.innerHTML = `<div class="spc-box" role="dialog" aria-modal="true" aria-labelledby="spc-title">
    <div class="spc-hdr"><span id="spc-title">Cast a Spell</span>
      <button type="button" class="spc-x" onclick="closeSpellCast()" aria-label="Close">&times;</button></div>
    <div class="spc-tools">
      <div class="spc-chips" id="spc-chips" role="group" aria-label="Casting time"></div>
      <input type="search" id="spc-q" class="spc-q" placeholder="Find a spell…" aria-label="Find a spell" oninput="_spcQuery(this.value)">
    </div>
    <div class="spc-body">
      <div class="spc-list" id="spc-list"></div>
      <div class="spc-pick" id="spc-pick"></div>
    </div>
  </div>`;
  ov.addEventListener('mousedown', e => { if (e.target === ov) closeSpellCast(); });
  document.body.appendChild(ov);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && ov.style.display !== 'none') closeSpellCast();
  });
  return ov;
}

function openSpellCast(opts) {
  const data = (opts && opts.data) || {};
  const spells = parseSpellList(data._spells);
  const prepares = spellPrepares(data);
  // Ready spells, plus rituals that are not prepared (castable only as a
  // ritual, and listed only under the Ritual filter).
  const rows = spells.filter(s => s.name)
    .map(s => ({ s, how: spellCastOptions(s, data) }))
    .filter(r => spellIsReady(r.s, prepares) || r.how.ritualOnly)
    .sort((a, b) => a.s.level - b.s.level || a.s.name.localeCompare(b.s.name));
  _spcShow(opts, data, rows);
}

/**
 * A monster token's spells (DM). The stat block decides what it can cast and
 * the token's spellUses what is left (monsterSpellRows in spell-data.js); the
 * campaign's spell library fills in each spell's text when it has it.
 */
let _spcLib = null, _spcLibAt = 0;
async function openMonsterSpellCast(opts) {
  if (!_spcLib || Date.now() - _spcLibAt > 5 * 60 * 1000) {
    try {
      const r = await fetch('/api/spells', { headers: (opts.headers && opts.headers()) || {} });
      _spcLib = r.ok ? await r.json() : [];
      _spcLibAt = Date.now();
    } catch { _spcLib = _spcLib || []; }
  }
  const byName = new Map();
  for (const row of _spcLib) {
    const k = String(row.name || '').toLowerCase();
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(row);
  }
  const ORDER = ['XPHB', 'PHB'];
  const findLib = (name, source) => {
    const list = byName.get(String(name || '').toLowerCase()) || [];
    if (!list.length) return null;
    const rank = r => (source && r.source === source ? -1 : (ORDER.indexOf(r.source) + 1 || ORDER.length + 1));
    return [...list].sort((a, b) => rank(a) - rank(b))[0];
  };
  const rows = monsterSpellRows(opts.data, opts.spellUses, findLib);
  _spcShow({
    ...opts,
    monster: true,
    url: `/api/table/tokens/${encodeURIComponent(opts.tokenId)}/cast`,
    body: (r, o) => ({ spellId: r.s.id, useKey: o.useKey, mode: o.mode, slotLevel: o.mode === 'slot' ? o.level : undefined }),
  }, (() => {
    // The stat block's own numbers, for the preview line (attack, DC, cantrip scaling).
    const sc = monsterSpellcasting(opts.data);
    return { 'sp-atk': sc.hit, 'sp-dc': sc.dc, level: String(sc.casterLevel || '') };
  })(), rows);
}

function _spcShow(opts, data, rows) {
  _spc = { opts, data, rows, filter: 'all', query: '', sel: -1, option: null, busy: false, meta: new Set(), innate: false };
  const ov = _spcEl();
  const title = document.getElementById('spc-title');
  if (title) title.textContent = opts.monster ? 'Cast a Spell (monster)' : 'Cast a Spell';
  document.getElementById('spc-q').value = '';
  if (opts.spellId) {
    const i = rows.findIndex(r => r.s.id === opts.spellId);
    if (i >= 0 && rows[i].how.castable) _spcPick(i, true);
  }
  _spcRender();
  ov.style.display = 'flex';
  setTimeout(() => document.getElementById('spc-q')?.focus(), 30);
}

function closeSpellCast() {
  const ov = document.getElementById('spc-overlay');
  if (ov) ov.style.display = 'none';
  _spc = null;
}

function _spcQuery(q) { if (_spc) { _spc.query = q; _spcRenderList(); } }
function _spcFilter(f) { if (_spc) { _spc.filter = f; _spcRender(); } }

function _spcShown(r) {
  const f = _spc.filter;
  if (r.how.ritualOnly && f !== 'ritual') return false;
  if (f === 'ritual' && !r.s.ritual) return false;
  if (f !== 'all' && f !== 'ritual' && r.s.cast !== f) return false;
  const q = _spc.query.trim().toLowerCase();
  return !q || r.s.name.toLowerCase().includes(q);
}

function _spcRender() {
  document.getElementById('spc-chips').innerHTML = SPC_FILTERS.map(([k, l]) =>
    `<button type="button" class="spc-chip${_spc.filter === k ? ' on' : ''}" onclick="_spcFilter('${k}')">${l}</button>`).join('');
  _spcRenderList();
  _spcRenderPick();
}

function _spcRenderList() {
  const list = document.getElementById('spc-list');
  if (!_spc.rows.length) {
    list.innerHTML = _spc.opts.monster
      ? '<div class="spc-empty">This monster has no spells in its stat block.</div>'
      : '<div class="spc-empty">No spells ready to cast. Prepare spells on the Spells tab of the character sheet.</div>';
    return;
  }
  let html = '', last = null, any = false;
  _spc.rows.forEach((r, i) => {
    if (!_spcShown(r)) return;
    any = true;
    const head = _spc.opts.monster ? r.group.label : r.s.level;
    if (head !== last) {
      last = head;
      html += `<div class="spc-lvl">${_spc.opts.monster ? _spEsc(head) : (head === 0 ? 'Cantrips' : 'Level ' + head)}</div>`;
    }
    const off = !r.how.castable;
    const cast = r.s.cast === 'bonus' ? 'Bonus' : r.s.cast === 'reaction' ? 'Reaction' : r.s.cast === 'action' ? 'Action' : (r.s.castText || 'Other');
    html += `<button type="button" class="spc-row${off ? ' off' : ''}${i === _spc.sel ? ' sel' : ''}"`
      + (off ? ` disabled title="${_spEsc(r.how.reason)}"` : ` onclick="_spcPick(${i})"`) + `>`
      + `<span class="spc-name">${_spEsc(r.s.name)}</span>`
      + `<span class="spc-tag spc-${_spEsc(r.s.cast)}">${_spEsc(cast)}</span>`
      + (r.s.conc ? '<span class="spc-flag" title="Concentration">C</span>' : '')
      + (r.s.ritual ? '<span class="spc-flag" title="Ritual">R</span>' : '')
      + (off ? `<span class="spc-why">${_spEsc(r.how.reason)}</span>` : '')
      + (r.how.ritualOnly ? '<span class="spc-why spc-ritual-only">not prepared</span>' : '')
      + `</button>`;
  });
  list.innerHTML = any ? html : '<div class="spc-empty">No spells match.</div>';
}

function _spcPick(i, quiet) {
  if (!_spc || !_spc.rows[i] || !_spc.rows[i].how.castable) return;
  _spc.sel = i;
  _spc.option = _spc.rows[i].how.best;
  _spc.meta = new Set();
  _spc.innate = false;
  if (!quiet) { _spcRenderList(); _spcRenderPick(); }
}

function _spcChoose(j) {
  const r = _spc && _spc.rows[_spc.sel];
  if (!r || !r.how.options[j] || !r.how.options[j].available) return;
  _spc.option = r.how.options[j];
  _spcRenderPick();
}

// Metamagic (Sorcerer): toggling an option that the points left cannot pay for
// does nothing; the server checks the same.
function _spcMetaToggle(key) {
  if (!_spc) return;
  if (_spc.meta.has(key)) _spc.meta.delete(key);
  else {
    const m = spellKnownMetamagic(_spc.data).find(x => x.key === key);
    const sorc = spellSorcFrom(_spc.data);
    if (!m || !sorc || _spcMetaCost() + _spcInnatePoints() + m.cost > sorc.left) return;
    _spc.meta.add(key);
  }
  _spcRenderPick();
}
function _spcMetaCost() {
  return spellKnownMetamagic(_spc.data).filter(m => _spc.meta.has(m.key)).reduce((n, m) => n + m.cost, 0);
}
function _spcMetaHTML() {
  const known = spellKnownMetamagic(_spc.data);
  const sorc = spellSorcFrom(_spc.data);
  if (!known.length || !sorc) return '';
  const cost = _spcMetaCost() + _spcInnatePoints();
  const left = sorc.left - cost;
  return `<div class="spc-meta"><div class="spc-meta-h">Metamagic <span>${left} of ${sorc.max} sorcery points left${cost ? ` (spending ${cost})` : ''}</span></div>`
    + known.map(m => {
      const on = _spc.meta.has(m.key);
      const can = on || m.cost <= left;
      return `<label class="spc-opt${can ? '' : ' off'}"><input type="checkbox" ${on ? 'checked' : ''} ${can ? `onchange="_spcMetaToggle('${m.key}')"` : 'disabled'}>`
        + `<span>${_spEsc(m.name)} (${m.cost})</span></label>`;
    }).join('') + `</div>`;
}

// Innate Sorcery (Sorcerer, v405): started with this cast as a Bonus Action,
// or already active. While active the Sorcerer's spells get +1 to their save DC
// and advantage on their attack rolls (spellInnateBonus in spell-data.js); the
// server applies the same and remembers the uses.
function _spcInnate() { return !_spc.opts.monster && typeof spellInnateFrom === 'function' ? spellInnateFrom(_spc.data) : null; }
function _spcInnatePoints() {
  if (!_spc || !_spc.innate) return 0;
  const inn = _spcInnate();
  return inn && !inn.active && !inn.left ? inn.points : 0;
}
function _spcInnateToggle() {
  if (!_spc) return;
  if (!_spc.innate && !spellInnateStart(_spc.data, _spcMetaCost()).can) return;
  _spc.innate = !_spc.innate;
  _spcRenderPick();
}
/** End Innate Sorcery early from the cast window (POST /api/characters/:id/innate). */
async function _spcInnateEnd() {
  if (!_spc || _spc.busy || !_spc.opts.charId) return;
  const err = document.getElementById('spc-err');
  try {
    const res = await fetch(`/api/characters/${encodeURIComponent(_spc.opts.charId)}/innate`, {
      method: 'POST', body: JSON.stringify({ action: 'end' }),
      headers: { 'Content-Type': 'application/json', ...((_spc.opts.headers && _spc.opts.headers()) || {}) },
    });
    const out = await res.json().catch(() => ({}));
    if (!_spc) return;
    if (!res.ok) { if (err) err.textContent = out.error || 'Innate Sorcery could not end.'; return; }
    Object.assign(_spc.data, out.data || { 'innate-on': '', 'innate-rounds': '0' });
    _spcRenderPick();
  } catch { if (err) err.textContent = 'Network error.'; }
}
function _spcInnateHTML(s) {
  const inn = _spcInnate();
  if (!inn) return '';
  const mine = spellIsSorcererSpell(s, _spc.data);
  const fx = mine ? '+1 spell save DC and advantage on the spell attack' : 'not a Sorcerer spell, so no benefit to this one';
  if (inn.active) {
    return `<div class="spc-meta spc-innate on"><div class="spc-meta-h">Innate Sorcery active <span>${inn.rounds ? inn.rounds + ' round' + (inn.rounds === 1 ? '' : 's') + ' left' : ''}</span></div>`
      + `<div class="spc-innate-fx">${_spEsc(fx)}</div>`
      + `<button type="button" class="spc-innate-end" onclick="_spcInnateEnd()" title="End Innate Sorcery now (costs nothing)">End Innate Sorcery</button></div>`;
  }
  const st = spellInnateStart(_spc.data, _spcMetaCost());
  const pay = st.payWith === 'points' || (_spc.innate && !inn.left) ? `${inn.points} sorcery points` : `${inn.left} of ${inn.max} uses left`;
  const can = st.can || _spc.innate;
  return `<div class="spc-meta spc-innate"><label class="spc-opt${can ? '' : ' off'}"><input type="checkbox" ${_spc.innate ? 'checked' : ''} ${can ? 'onchange="_spcInnateToggle()"' : 'disabled'}>`
    + `<span>Start Innate Sorcery (Bonus Action, ${_spEsc(pay)})</span></label>`
    + (can ? `<div class="spc-innate-fx">For 1 minute: ${_spEsc(fx)}.</div>` : `<div class="spc-innate-fx">${_spEsc(st.reason)}</div>`)
    + `</div>`;
}

function _spcRenderPick() {
  const box = document.getElementById('spc-pick');
  const r = _spc.rows[_spc.sel];
  if (!r) { box.innerHTML = '<div class="spc-empty">Choose a spell.</div>'; return; }
  const s = r.s;
  const opt = _spc.option;
  const meta = [spellLevelLabel(s.level) + (s.school ? ' ' + spellSchoolName(s.school).toLowerCase() : ''),
                s.castText || spellCastLabel(s), s.range, (s.conc ? 'Concentration, ' : '') + s.duration]
    .filter(Boolean).map(_spEsc).join(' · ');
  const options = r.how.options.map((o, j) =>
    `<label class="spc-opt${o.available ? '' : ' off'}">`
    + `<input type="radio" name="spc-opt" ${o === opt ? 'checked' : ''} ${o.available ? `onchange="_spcChoose(${j})"` : 'disabled'}>`
    + `<span>${_spEsc(o.label)}</span></label>`).join('');
  const lv = opt ? (opt.mode === 'slot' || opt.mode === 'pact' ? opt.level : s.level) : s.level;
  const charLevel = parseInt(_spc.data.level || _spc.data['total-level'], 10) || 1;
  const info = spellCastInfo(s, null, lv, charLevel);
  const inn = _spcInnate();
  const boost = typeof spellInnateBonus === 'function' ? spellInnateBonus(s, _spc.data, (inn && inn.active) || _spc.innate) : { dc: 0, advantage: false };
  const dcNum = parseInt(_spc.data['sp-dc'], 10);
  const dc = boost.dc && Number.isFinite(dcNum) ? String(dcNum + boost.dc) : (_spc.data['sp-dc'] || '?');
  const fx = [
    info.attack ? `${info.attack === 'melee' ? 'Melee' : 'Ranged'} spell attack ${_spEsc(_spc.data['sp-atk'] || '')}${boost.advantage ? ' with advantage' : ''}` : '',
    info.save ? `DC ${_spEsc(dc)} ${_spEsc(info.save)} save` : '',
    info.damage ? `${info.healing ? 'Healing' : 'Damage'} ${_spEsc(info.damage)}${info.damageType && !info.healing ? ' ' + _spEsc(info.damageType) : ''}` : '',
  ].filter(Boolean).join(' · ');
  box.innerHTML = `<div class="spc-sel-name">${_spEsc(s.name)}</div>
    <div class="spc-sel-meta">${meta}</div>
    ${s.source && (s.source.kind || s.source.detail) ? `<div class="spc-sel-src">${_spEsc(spellSourceLabel(s.source))}</div>` : ''}
    ${_spcDetails(s)}
    <div class="spc-opts" role="radiogroup" aria-label="How to cast it">${options}</div>
    ${fx ? `<div class="spc-fx">${fx}</div>` : ''}
    ${opt && opt.mode !== 'ritual' ? _spcMetaHTML() : ''}
    ${_spcInnateHTML(s)}
    ${_spcTurnHTML(s, opt)}
    <div class="spc-err" id="spc-err" role="alert"></div>
    <button type="button" class="spc-go" id="spc-go" onclick="_spcCast()" ${opt ? '' : 'disabled'}>Cast ${_spEsc(s.name)}${opt && (opt.mode === 'slot' || opt.mode === 'pact') && opt.level > s.level ? ' at level ' + opt.level : ''}${opt && opt.mode === 'ritual' ? ' as a ritual' : ''}</button>`;
}

/** What this cast uses of the turn, in combat on the table (v395); '' otherwise. */
function _spcTurnCost(s, opt) {
  const t = _spc && _spc.opts.turn;
  if (!t || !opt || typeof spellTurnCost !== 'function') return null;
  // Quickened Spell makes it a bonus action (v416).
  const keys = spellTurnCost(_spc.meta && _spc.meta.has('quickened') ? 'bonus' : s.cast, opt.mode, !!t.onTurn());
  // Starting Innate Sorcery takes the bonus action too.
  if (_spc.innate && !keys.includes('bonus')) keys.push('bonus');
  return { keys, problems: turnUseProblems(t.use(), keys) };
}
function _spcTurnHTML(s, opt) {
  const c = _spcTurnCost(s, opt);
  if (!c || !c.keys.length) return '';
  const names = c.keys.map(k => k === 'slot' ? "this turn's spell slot" : 'your ' + TURN_USE_NAME[k].toLowerCase());
  const uses = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
  return `<div class="spc-turn${c.problems.length ? ' warn' : ''}">Uses ${_spEsc(uses)}.`
    + c.problems.map(p => `<span>${_spEsc(p)}</span>`).join('') + `</div>`;
}

/** The spell's text under its casting time and range: components, description, notes. */
function _spcDetails(s) {
  const comp = spellComponentsLabel(s);
  const desc = spellDescHTML(s);
  if (!comp && !desc && !s.notes) return '';
  return `<div class="spc-desc" data-xl>`
    + (comp ? `<div class="spc-comp">Components: ${_spEsc(comp)}</div>` : '')
    + desc
    + (s.notes ? `<div class="spc-notes">${_spEsc(s.notes)}</div>` : '')
    + `</div>`;
}

async function _spcCast() {
  if (!_spc || _spc.busy) return;
  const r = _spc.rows[_spc.sel];
  const o = _spc.option;
  if (!r || !o) return;
  // Already used this turn: ask, never refuse (v395).
  const tc = _spcTurnCost(r.s, o);
  if (tc && tc.problems.length) {
    const asked = _spc;
    if (!await confirmDialog({ title: `Cast ${r.s.name} anyway?`, message: tc.problems.join('\n'), confirmText: 'Cast anyway' })) return;
    if (_spc !== asked || _spc.busy) return;   // closed or cast while it was asking
  }
  _spc.busy = true;
  const btn = document.getElementById('spc-go');
  const err = document.getElementById('spc-err');
  if (btn) btn.disabled = true;
  const headers = { 'Content-Type': 'application/json', ...((_spc.opts.headers && _spc.opts.headers()) || {}) };
  try {
    const url = _spc.opts.url || `/api/characters/${encodeURIComponent(_spc.opts.charId)}/cast`;
    const body = _spc.opts.body ? _spc.opts.body(r, o)
      : { spellId: r.s.id, name: r.s.name, level: r.s.level, mode: o.mode, slotLevel: o.mode === 'slot' ? o.level : undefined,
          metamagic: o.mode === 'ritual' ? [] : [..._spc.meta], innate: !!_spc.innate };
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (err) err.textContent = out.error || 'The spell could not be cast.';
      if (btn) btn.disabled = false;
      _spc.busy = false;
      return;
    }
    const done = _spc.opts.onDone;
    const sumOpts = _spc.opts;
    closeSpellCast();
    if (typeof done === 'function') done(out);
    if (out.summon) _spcSummon(out.summon, sumOpts);
  } catch {
    if (err) err.textContent = 'Network error.';
    if (btn) btn.disabled = false;
    if (_spc) _spc.busy = false;
  }
}

// ── Summon spells (lib/summon.js on the server) ───────────────────────────────
// A summon spell's cast comes back with `summon`: the creature it added to the
// companions, the campaign monsters to pick from, or none that fit. A pick
// goes to POST /api/characters/:id/summon, and its result reaches the page
// through the same onDone as the cast, so the sheet takes the new companion.
let _spcSum = null;   // { summon, opts, busy }

function _spcSumEl() {
  let ov = document.getElementById('spc-sum-overlay');
  if (ov) return ov;
  ov = document.createElement('div');
  ov.id = 'spc-sum-overlay';
  ov.className = 'spc-overlay';
  ov.style.display = 'none';
  ov.innerHTML = `<div class="spc-box spc-sum-box" role="dialog" aria-modal="true" aria-labelledby="spc-sum-title">
    <div class="spc-hdr"><span id="spc-sum-title">Summon</span>
      <button type="button" class="spc-x" onclick="closeSpellSummon()" aria-label="Close">&times;</button></div>
    <div class="spc-sum-body" id="spc-sum-body"></div>
  </div>`;
  ov.addEventListener('mousedown', e => { if (e.target === ov) closeSpellSummon(); });
  document.body.appendChild(ov);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && ov.style.display !== 'none') closeSpellSummon();
  });
  return ov;
}

function closeSpellSummon() {
  const ov = document.getElementById('spc-sum-overlay');
  if (ov) ov.style.display = 'none';
  _spcSum = null;
}

function _spcSummon(summon, opts) {
  _spcSum = { summon, opts, busy: false, query: '' };
  const ov = _spcSumEl();
  document.getElementById('spc-sum-title').textContent = summon.spell || 'Summon';
  _spcSumRender();
  ov.style.display = 'flex';
  setTimeout(() => (ov.querySelector('.spc-sum-q') || ov.querySelector('.spc-go'))?.focus(), 30);
}

function _spcSumRender() {
  const box = document.getElementById('spc-sum-body');
  if (!box || !_spcSum) return;
  const s = _spcSum.summon;
  if (s.added) {
    box.innerHTML = `<p class="spc-sum-msg"><b>${_spEsc(s.added.name)}</b> ${s.added.updated ? 'was updated in' : 'was added to'} the companions.</p>`
      + `<p class="spc-sum-hint">Put it on the map from the Companions tab on the table.</p>`
      + `<button type="button" class="spc-go" onclick="closeSpellSummon()">OK</button>`;
    return;
  }
  if (s.none || !(s.candidates || []).length) {
    box.innerHTML = `<p class="spc-sum-msg">Cannot find a suitable monster.</p>`
      + `<button type="button" class="spc-go" onclick="closeSpellSummon()">OK</button>`;
    return;
  }
  const q = _spcSum.query.trim().toLowerCase();
  const list = s.candidates.map((c, i) => ({ c, i })).filter(({ c }) => !q || c.name.toLowerCase().includes(q));
  const stat = c => [c.cr !== '' ? 'CR ' + c.cr : '', c.type, c.hp ? 'HP ' + c.hp : '', c.ac ? 'AC ' + c.ac : '', c.speed ? c.speed + ' ft' : '', c.source]
    .filter(Boolean).map(_spEsc).join(' · ');
  const search = s.candidates.length > 8
    ? `<input type="search" class="spc-q spc-sum-q" placeholder="Find a creature…" aria-label="Find a creature" value="${_spEsc(_spcSum.query)}" oninput="_spcSumQuery(this.value)">` : '';
  box.innerHTML = `<p class="spc-sum-msg">Which creature does ${_spEsc(s.spell)} summon?</p>${search}`
    + `<div class="spc-sum-list" id="spc-sum-list">`
    + (list.length ? list.map(({ c, i }) => `<button type="button" class="spc-sum-row" onclick="_spcSumPick(${i})" ${_spcSum.busy ? 'disabled' : ''}>`
        + (c.portraitThumb ? `<img src="${_spEsc(c.portraitThumb)}" alt="" loading="lazy">` : '<span class="spc-sum-ph" aria-hidden="true">🐾</span>')
        + `<span class="spc-sum-txt"><span class="spc-sum-name">${_spEsc(c.name)}</span><span class="spc-sum-stat">${stat(c)}</span></span></button>`).join('')
      : '<div class="spc-empty">No creature by that name.</div>')
    + `</div><div class="spc-err" id="spc-sum-err" role="alert"></div>`;
}

function _spcSumQuery(v) {
  if (!_spcSum) return;
  _spcSum.query = v;
  _spcSumRender();
  const q = document.querySelector('.spc-sum-q');
  if (q) { q.focus(); q.setSelectionRange(v.length, v.length); }
}

async function _spcSumPick(i) {
  if (!_spcSum || _spcSum.busy) return;
  const s = _spcSum.summon, c = s.candidates[i], opts = _spcSum.opts;
  if (!c) return;
  _spcSum.busy = true;
  document.querySelectorAll('.spc-sum-row').forEach(b => { b.disabled = true; });
  const err = document.getElementById('spc-sum-err');
  try {
    const res = await fetch(`/api/characters/${encodeURIComponent(opts.charId)}/summon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...((opts.headers && opts.headers()) || {}) },
      body: JSON.stringify({ spellId: s.spellId, castLevel: s.castLevel, monsterId: c.id }),
    });
    const out = await res.json().catch(() => ({}));
    if (!_spcSum) return;
    if (!res.ok) {
      _spcSum.busy = false;
      _spcSumRender();
      const e2 = document.getElementById('spc-sum-err');
      if (e2) e2.textContent = out.error || 'The creature could not be added.';
      return;
    }
    if (typeof opts.onDone === 'function') opts.onDone(out);
    _spcSum.summon = out.summon || { spell: s.spell, added: { name: c.name } };
    _spcSum.busy = false;
    _spcSumRender();
  } catch {
    if (!_spcSum) return;
    _spcSum.busy = false;
    _spcSumRender();
    const e2 = document.getElementById('spc-sum-err');
    if (e2) e2.textContent = 'Network error.';
  }
}
