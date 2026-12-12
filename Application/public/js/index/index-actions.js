// Written by Irmak Hakman — 2026-12-12 14:04
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Actions tab ───────────────────────────────────────────────────────────────
// Aggregates weapon attacks (from the hidden #wpn-tbl, fed by Inventory weapons),
// spells the user has flagged with an action type, and custom actions stored in the
// global `actions` array. Supports limited-use tracking + dice rolls.
//
// Custom action shape:
//   { id, name, category:'action'|'bonus'|'reaction'|'other', description, dice,
//     uses (max, 0 = no tracking), used (current), recharge:'short'|'long'|'' }

const ACT_CAT_LABEL = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', other: 'Other' };

// ── Data readers ────────────────────────────────────────────────────────────────
// Normal/long range of the standard ranged and thrown weapons, by name.
const ACT_WEAPON_RANGES = {
  'hand crossbow': '30/120', 'heavy crossbow': '100/400', 'light crossbow': '80/320',
  'crossbow': '80/320', 'longbow': '150/600', 'shortbow': '80/320', 'sling': '30/120',
  'blowgun': '25/100', 'dart': '20/60', 'dagger': '20/60', 'handaxe': '20/60',
  'javelin': '30/120', 'light hammer': '20/60', 'spear': '20/60', 'trident': '20/60',
  'net': '5/15', 'musket': '40/120', 'pistol': '30/90',
};
const ACT_THROWN_MELEE = /\b(dagger|handaxe|javelin|light hammer|spear|trident)s?\b/;

// A distance written in free text: "120 ft cantrip", "range 150/600", "30 feet".
function _actRangeFromText(text) {
  const m = /(\d+)\s*(?:\/\s*(\d+))?\s*(?:ft\b|ft\.|feet|foot|')/i.exec(String(text || ''));
  return m ? (m[2] ? `${m[1]}/${m[2]} ft.` : `${m[1]} ft.`) : '';
}

// Range of a standard weapon whose name appears in the attack's name (longest match first).
function _actWeaponTableRange(name) {
  const n = String(name || '').toLowerCase();
  const key = Object.keys(ACT_WEAPON_RANGES).sort((a, b) => b.length - a.length)
    .find(k => new RegExp(`\\b${k}s?\\b`).test(n));
  return key ? ACT_WEAPON_RANGES[key] : '';
}

// An attack row's range: its own notes, then a spell of the same name, then the
// linked item's notes, then the standard weapon table, then the weapon's properties.
function _actAttackRange(itemId, name, notes) {
  const fromNotes = _actRangeFromText(notes);
  if (fromNotes) return fromNotes;
  const key = String(name || '').trim().toLowerCase();
  if (key) {
    const sp = (typeof spells !== 'undefined' ? spells : []).find(s => String(s.name || '').trim().toLowerCase() === key);
    if (sp && sp.range) return _actRangeFromText(sp.range) || String(sp.range);
  }
  const it = itemId != null ? (typeof items !== 'undefined' ? items : []).find(i => i.id === itemId) : null;
  const p = (it && it.weaponProperties) || [];
  const fromItem = it ? _actRangeFromText(it.notes) : '';
  if (fromItem) return fromItem;
  const wname = (it && it.name) || name;
  const table = _actWeaponTableRange(wname);
  const ranged = p.includes('Ammunition') || p.includes('Range');
  if (table) {
    // A thrown melee weapon (dagger, spear…) is used in melee or thrown at range.
    const thrownMelee = !ranged && (p.includes('Thrown') || ACT_THROWN_MELEE.test(String(wname).toLowerCase()));
    return thrownMelee ? `${p.includes('Reach') ? 10 : 5} ft. or ${table} ft.` : `${table} ft.`;
  }
  if (p.includes('Reach')) return '10 ft.';
  if (ranged || p.includes('Thrown')) return 'ranged';
  return '5 ft.';
}

function _actCollectAttacks() {
  const rows = [];
  document.querySelectorAll('#wpn-tbl tr:not(:first-child)').forEach(tr => {
    const inp = tr.querySelectorAll('input[type=text], input[type=number]');
    if (inp.length < 3) return;
    const name = (inp[0].value || '').trim();
    if (!name) return;
    const notes = inp[3]?.value || '';
    rows.push({
      name,
      atk: inp[1]?.value || '+0',
      dmg: inp[2]?.value || '',
      notes,
      range: _actAttackRange(tr.dataset.itemId ? parseInt(tr.dataset.itemId) : null, name, notes)
    });
  });
  return rows;
}

// Spells that take an action, a bonus action or a reaction, grouped by which —
// the ones this character can cast now (cantrips, spells needing no slot, and
// prepared spells, or every spell for a character who does not prepare).
function _actCollectSpells() {
  const out = { action: [], bonus: [], reaction: [] };
  const prepares = typeof _spPrepares === 'function' ? _spPrepares() : true;
  for (const sp of (typeof spells !== 'undefined' ? spells : [])) {
    const cat = spellActionCategory(sp);
    if (!cat || !sp.name || !spellIsReady(sp, prepares)) continue;
    out[cat].push(sp);
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  return out;
}

// ── Rendering ───────────────────────────────────────────────────────────────────
function renderActionsTab() {
  const body = document.getElementById('actions-body');
  if (!body) return;
  const filter = _actionFilter || 'all';
  const attacks = _actCollectAttacks();
  const spells = _actCollectSpells();

  // LIMITED USE view: flat list of every custom action that tracks uses.
  if (filter === 'limited') {
    const limited = actions.filter(a => (parseInt(a.uses) || 0) > 0);
    body.innerHTML = limited.length
      ? `<div class="act-section">${limited.map(_actRenderCustom).join('')}</div>`
      : _actEmpty('No limited-use actions yet.');
    return;
  }

  let html = '';
  const showCat = c => filter === 'all' || filter === c;
  const showAttacks = filter === 'all' || filter === 'attack';

  // ACTIONS section (attacks + action spells + custom actions)
  if (showAttacks || showCat('action')) {
    let inner = '';
    if (showAttacks) inner += _actRenderAttacks(attacks);
    if (showCat('action')) {
      inner += _actRenderSpellList(spells.action);
      inner += actions.filter(a => a.category === 'action').map(_actRenderCustom).join('');
    }
    if (inner.trim()) html += `<div class="act-section"><div class="act-section-hdr">Actions</div>${inner}</div>`;
  }

  // BONUS ACTIONS
  if (showCat('bonus')) {
    let inner = _actRenderSpellList(spells.bonus)
      + actions.filter(a => a.category === 'bonus').map(_actRenderCustom).join('');
    if (inner.trim()) html += `<div class="act-section"><div class="act-section-hdr">Bonus Actions</div>${inner}</div>`;
  }

  // REACTIONS
  if (showCat('reaction')) {
    let inner = _actRenderSpellList(spells.reaction)
      + actions.filter(a => a.category === 'reaction').map(_actRenderCustom).join('');
    if (inner.trim()) html += `<div class="act-section"><div class="act-section-hdr">Reactions</div>${inner}</div>`;
  }

  // OTHER
  if (showCat('other')) {
    const inner = actions.filter(a => a.category === 'other').map(_actRenderCustom).join('');
    if (inner.trim()) html += `<div class="act-section"><div class="act-section-hdr">Other</div>${inner}</div>`;
  }

  body.innerHTML = html || _actEmpty('Nothing here yet. Add weapons in Inventory, add spells that take an action on the Spells tab, or click MANAGE CUSTOM.');
}

function _actEmpty(msg) {
  return `<div style="color:var(--ash);font-size:calc(13px * var(--fs, 1));padding:calc(10px*var(--fs, 1)) calc(4px*var(--fs, 1));text-align:center">${esc(msg)}</div>`;
}

function _actRenderAttacks(attacks) {
  if (!attacks.length) return '';
  const rows = attacks.map(w => {
    const n = esc(w.name), a = esc(w.atk || '+0'), d = esc(w.dmg || '—');
    const atkBtn = `<button class="roll-btn" data-name="${n}" data-val="${a}" onclick="rollWeaponAtkVal(this.dataset.name,this.dataset.val)" title="Roll attack"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg></button>`;
    const dmgBtn = w.dmg
      ? `<button class="roll-btn" data-name="${n}" data-val="${esc(w.dmg)}" data-notes="${esc(w.notes)}" onclick="rollWeaponDmgVal(this.dataset.name,this.dataset.val,this.dataset.notes)" title="Roll damage"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg></button>`
      : '';
    return `<tr>
      <td class="act-atk-name">${n}</td>
      <td class="act-atk-range">${esc(w.range)}</td>
      <td class="act-atk-hit"><span>${a}</span>${atkBtn}</td>
      <td class="act-atk-dmg"><span>${d}</span>${dmgBtn}</td>
      <td class="act-atk-notes">${esc(w.notes)}</td>
    </tr>`;
  }).join('');
  return `<div class="tbl-wrap"><table class="act-atk-tbl">
    <tr><th>Attack</th><th>Range</th><th>Hit/DC</th><th>Damage</th><th>Notes</th></tr>${rows}</table></div>`;
}

// A spell here offers Cast and Send to chat, nothing else: its attack and
// damage are rolled from the card Cast posts in chat (v356).
function _actRenderSpellList(list) {
  if (!list || !list.length) return '';
  return list.map(sp => {
    const n = esc(sp.name);
    const lvl = sp.level ? `(${esc(sp.level)})` : '(cantrip)';
    const idLit = esc(JSON.stringify(sp.id));
    const share = sp.id ? `<button class="act-edit-btn" onclick="sheetShareSpell(${idLit})" title="Send ${n} to chat" aria-label="Send ${n} to chat"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-chat"></use></svg></button>` : '';
    return `<div class="act-item act-spell">
      <div class="act-head"><span class="act-name">${n}</span> <span class="act-lvl">${lvl}</span>
        <span class="act-controls">${sp.id && typeof openSheetSpellCast === 'function' ? `<button class="sp-cast-btn" onclick="openSheetSpellCast(${idLit})" title="Cast ${n}">Cast</button>` : ''}${share}</span></div>
      ${sp.notes ? `<div class="act-desc">${esc(sp.notes)}</div>` : ''}
      ${sp.noSlot && sp.uses ? `<div class="act-desc">${esc(sp.uses - sp.used)} of ${esc(sp.uses)} uses left</div>` : ''}
    </div>`;
  }).join('');
}

function _actRenderCustom(a) {
  const n = esc(a.name || 'Action');
  const uses = parseInt(a.uses) || 0;
  const used = Math.min(parseInt(a.used) || 0, uses);
  const dice = (a.dice || '').trim();
  const tag = ACT_CAT_LABEL[a.category] || 'Action';
  // a.id is written into onclick as a JSON literal, HTML-escaped: the DM opens
  // players' sheets too, so nothing from the sheet goes into markup raw.
  const diceBtn = dice
    ? `<button class="roll-btn" data-name="${n}" data-val="${esc(dice)}" onclick="rollDamage(this.dataset.name, this.dataset.val)" title="Roll ${esc(dice)}"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg> ${esc(dice)}</button>`
    : '';
  let usesHtml = '';
  if (uses > 0) {
    let boxes = '';
    for (let i = 0; i < uses; i++) {
      boxes += `<span class="act-box${i < used ? ' used' : ''}" onclick="toggleActionBox(${esc(JSON.stringify(a.id))},${i})" title="${i < used ? 'Restore use' : 'Use'}"></span>`;
    }
    const rechargeLbl = a.recharge === 'short' ? 'Short Rest' : a.recharge === 'long' ? 'Long Rest' : '';
    usesHtml = `<div class="act-uses">${boxes}${rechargeLbl ? `<span class="act-recharge">/ ${rechargeLbl}</span>` : ''}</div>`;
  }
  return `<div class="act-item">
    <div class="act-head">
      <span class="act-name">${n}</span> <span class="act-tag">${esc(tag)}</span>
      <span class="act-controls">${diceBtn}<button class="act-edit-btn" onclick="sheetShareAction(${esc(JSON.stringify(a.id))})" title="Send ${n} to chat" aria-label="Send ${n} to chat"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-chat"></use></svg></button><button class="act-edit-btn" onclick="openActionModal(${esc(JSON.stringify(a.id))})" title="Edit"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-pencil"></use></svg></button></span>
    </div>
    ${a.description ? `<div class="act-desc">${esc(a.description)}</div>` : ''}
    ${usesHtml}
  </div>`;
}

// ── Send to chat (js/lib/chat-cards.js; sheetShareCard in index-dice3d.js) ──────
function sheetShareAction(id) {
  const a = actions.find(x => x && String(x.id) === String(id));
  if (a) sheetShareCard(actionChatCard(a));
}
function sheetShareSpell(id) {
  const sp = (typeof spells !== 'undefined' ? spells : []).find(x => x && String(x.id) === String(id));
  if (sp) sheetShareCard(spellChatCard(sp));
}

// ── Filter chips ──────────────────────────────────────────────────────────────
function setActionFilter(f, btn) {
  _actionFilter = f;
  document.querySelectorAll('#act-filters .act-chip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderActionsTab();
}

// ── Limited-use tracking ──────────────────────────────────────────────────────
function toggleActionBox(id, idx) {
  const a = actions.find(x => x.id === id);
  if (!a) return;
  const prevUsed = Math.min(parseInt(a.used) || 0, parseInt(a.uses) || 0);
  if (idx < prevUsed) {
    a.used = idx;            // clicking a filled box restores down to it
  } else {
    a.used = idx + 1;        // clicking an empty box consumes up to it
    if ((a.dice || '').trim()) rollDamage(a.name || 'Action', a.dice.trim());
  }
  renderActionsTab();
  scheduleAutoSave();
}

function actionRest(type) {
  let changed = 0;
  actions.forEach(a => {
    // Long rest restores both long- and short-recharge uses; short rest only short.
    if (a.recharge === 'short' || (type === 'long' && a.recharge === 'long')) {
      if ((parseInt(a.used) || 0) !== 0) { a.used = 0; changed++; }
    }
  });
  // Items that refill on a long rest come back with it.
  if (typeof restItemCharges === 'function') changed += restItemCharges(type);
  // Spell slots (long rest) and spells' own uses.
  if (typeof restSpells === 'function') changed += restSpells(type);
  renderActionsTab();
  if (changed) scheduleAutoSave();
}

// ── Custom action modal ───────────────────────────────────────────────────────
let _editingActionId = null;

function openActionModal(id) {
  _editingActionId = id;
  const a = id != null ? actions.find(x => x.id === id) : null;
  document.getElementById('act-modal-title').textContent = a ? 'Edit Action' : 'Add Action';
  document.getElementById('am-name').value = a ? (a.name || '') : '';
  document.getElementById('am-category').value = a ? (a.category || 'action') : 'action';
  document.getElementById('am-desc').value = a ? (a.description || '') : '';
  document.getElementById('am-dice').value = a ? (a.dice || '') : '';
  document.getElementById('am-uses').value = a ? (a.uses || 0) : 0;
  document.getElementById('am-recharge').value = a ? (a.recharge || '') : '';
  document.getElementById('am-delete-btn').style.display = a ? 'inline-block' : 'none';
  document.getElementById('action-modal').style.display = 'flex';
  document.getElementById('am-name').focus();
}

function closeActionModal() {
  document.getElementById('action-modal').style.display = 'none';
  _editingActionId = null;
}

function saveActionModal() {
  const name = document.getElementById('am-name').value.trim();
  if (!name) { document.getElementById('am-name').focus(); return; }
  const uses = Math.max(0, parseInt(document.getElementById('am-uses').value) || 0);
  const fields = {
    name,
    category: document.getElementById('am-category').value || 'action',
    description: document.getElementById('am-desc').value.trim(),
    dice: document.getElementById('am-dice').value.trim(),
    uses,
    recharge: document.getElementById('am-recharge').value || ''
  };
  if (_editingActionId != null) {
    const a = actions.find(x => x.id === _editingActionId);
    if (a) { Object.assign(a, fields); a.used = Math.min(parseInt(a.used) || 0, uses); }
  } else {
    actions.push({ id: ++actionIdCounter, used: 0, ...fields });
  }
  closeActionModal();
  renderActionsTab();
  scheduleAutoSave();
}

function deleteActionEntry() {
  if (_editingActionId == null) return;
  const id = _editingActionId;
  const a = actions.find(x => x.id === id);
  showConfirm('Delete ' + (a ? (a.name || 'this action') : 'this action') + '?', () => {
    actions = actions.filter(x => x.id !== id);
    closeActionModal();
    renderActionsTab();
    scheduleAutoSave();
  });
}
