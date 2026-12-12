// Written by Irmak Hakman — 2026-12-12 05:09
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Companions ────────────────────────────────────────────────────────────────
// Familiars, summons and beasts a player built on their sheet (Companions tab,
// js/index/index-companions.js) and puts on the map from here. A companion
// token is type 'companion', belongs to its player (assignedCharId) and carries
// the stats it was summoned with in tok.companion (JSON) - its attacks, notes
// and how it takes its turn. Its owner runs it like the DM runs a monster:
// HP, conditions, name, picture, hidden or not, dismiss (table-hppanel.js).

function isCompanion(tok) { return !!tok && tok.type === 'companion'; }

/** The stats a companion token was summoned with. */
function companionOf(tok) {
  try { return JSON.parse((tok && tok.companion) || '{}') || {}; } catch { return {}; }
}

/** A companion's own rolls go to chat as "Owl (Arwil)". */
function companionSender(tok) {
  const owner = (typeof _charList !== 'undefined' ? _charList : []).find(c => c.id === tok.assignedCharId);
  const ownerName = owner ? owner.name : (isCharSession() && tok.assignedCharId === sessionCharId ? sessionCharName : '');
  const s = ownerName ? `${tok.name} (${ownerName})` : tok.name;
  return s.length > 40 ? tok.name.slice(0, 40) : s;
}

function _cmpSigned(n) {
  const v = parseInt(n) || 0;
  return (v >= 0 ? '+' : '') + v;
}

/** The right panel for a companion token: what it rolls, and its notes. */
function renderCompanionPanel(tok) {
  const c = companionOf(tok);
  const id = escJs(tok.id);
  const own = c.initMode === 'own';
  const inTracker = !!(tok.initiativeId && (initData.entries || []).some(e => e.id === tok.initiativeId));
  const attacks = Array.isArray(c.attacks) ? c.attacks : [];
  const atkHtml = attacks.length
    ? attacks.map((a, i) => {
        const hit = a.toHit !== '' && a.toHit != null ? _cmpSigned(a.toHit) : '';
        return sideRow(esc(a.name || 'Attack'), esc(a.damage || ''),
          (hit ? sideBtn(`Hit <span class="num">${esc(hit)}</span>`, `companionAttack('${id}',${i})`, { title: `${a.name || 'Attack'}: roll to hit` }) : '')
          + (a.damage ? sideBtn('Damage', `companionDamage('${id}',${i})`, { title: `${a.name || 'Attack'}: ${a.damage}` }) : ''));
      }).join('')
    : `<div class="rp-tab-empty">No attacks. Add them on the character sheet.</div>`;

  const sb = c.statBlock && typeof c.statBlock === 'object' ? c.statBlock : null;
  const block = sb ? _cmpBlock(sb, tok) : { actions: '', abilities: '', skills: [], facts: '', traits: '', line: '' };
  const init = own ? [{ name: inTracker ? 'Initiative (roll again)' : 'Initiative', val: _cmpSigned(c.initBonus), click: `rollCompanionInitiative('${id}')` }] : [];
  return sidePanes([
    { key: 'attack', html: atkHtml + block.actions },
    { key: 'rolls', html: block.abilities + sideRollsHTML([...init, ...block.skills])
        + (own ? '' : sideFactsHTML([['Turn', "acts on its owner's turn"]])) + block.facts },
    { key: 'features', label: 'About', html: (block.line ? `<div class="cmp-block-line">${block.line}</div>` : '')
        + (c.notes ? `<div class="rp-flat-hdr">Notes</div><div class="cmp-notes">${esc(c.notes)}</div>` : '') + block.traits
        + sideFactsHTML([['Size', `${parseInt(tok.tokenSize) || 1} cell${(parseInt(tok.tokenSize) || 1) === 1 ? '' : 's'} wide`]])
        + `<div class="rp-act-rest">${sideBtn(_sideIcon('chat') + ' Send to chat', `shareCompanionToken('${id}')`)}</div>` },
  ]);
}

// ── A companion made from a monster: its full stat block ──────────────────────
// A summon spell keeps the monster's stat block on the companion (statBlock,
// lib/summon.js), so its panel reads like a monster's: what it is, abilities
// and saves to roll, skills, its other actions, traits and senses. Everything shown is escaped: the block is the player's sheet data.
const _CMP_ABIL = [['str', 'STR'], ['dex', 'DEX'], ['con', 'CON'], ['int', 'INT'], ['wis', 'WIS'], ['cha', 'CHA']];

function _cmpMod(score) {
  const m = Math.floor(((parseInt(score) || 10) - 10) / 2);
  return (m >= 0 ? '+' : '') + m;
}
function _cmpText(entries) {
  return [].concat(entries || []).map(e => {
    if (typeof e === 'string') return `<p>${parseEntry(e)}</p>`;
    if (e && Array.isArray(e.items)) return '<ul>' + e.items.map(i => `<li>${parseEntry(typeof i === 'string' ? i : (i && (i.name || i.entry)) || '')}</li>`).join('') + '</ul>';
    if (e && Array.isArray(e.entries)) return _cmpText(e.entries);
    return '';
  }).join('');
}
function _cmpList(v, key) {
  return [].concat(v || []).map(i => (typeof i === 'string' ? i : [].concat((i && i[key]) || []).join('/'))).filter(Boolean).join(', ');
}

function _cmpBlock(sb, tok) {
  const id = escJs(tok.id);
  const SZ = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };
  const type = typeof sb.type === 'string' ? sb.type : (sb.type && typeof sb.type.type === 'string' ? sb.type.type : '');
  const cr = sb.cr && typeof sb.cr === 'object' ? sb.cr.cr : sb.cr;
  const sp = sb.speed && typeof sb.speed === 'object' ? sb.speed : {};
  const ft = v => (typeof v === 'number' ? v : v && typeof v.number === 'number' ? v.number : 0);
  const speed = [ft(sp.walk) ? ft(sp.walk) + ' ft.' : '', ...['fly', 'swim', 'climb', 'burrow'].map(k => (ft(sp[k]) ? `${k} ${ft(sp[k])} ft.` : ''))]
    .filter(Boolean).join(', ');
  const what = [[].concat(sb.size || []).map(x => SZ[x] || x).join('/'), type].filter(Boolean).join(' ');
  const line = [what, cr != null && cr !== '' ? 'CR ' + cr : '', speed].filter(Boolean).map(x => esc(String(x))).join(' · ');

  const abilities = sideAbilitiesHTML(_CMP_ABIL.map(([k, n]) => {
    const own = sb.save && sb.save[k], mod = _cmpMod(sb[k]), save = own ? String(own) : mod;
    return { n, score: parseInt(sb[k]) || 10, check: mod, checkClick: `companionCheck('${id}','${n} Check','${mod}')`,
             save, saveClick: `companionCheck('${id}','${n} Save','${escJs(save)}')`, prof: !!own };
  }));
  const skills = Object.entries(sb.skill && typeof sb.skill === 'object' ? sb.skill : {}).map(([k, v]) => {
    const name = k.charAt(0).toUpperCase() + k.slice(1);
    return { name, val: String(v), click: `companionCheck('${id}','${escJs(name)}','${escJs(String(v))}')` };
  });

  // Its attacks are listed as the companion's own; the rest of its actions here.
  const isAttack = a => /\{@(?:hit|atk|atkr)\b/i.test(JSON.stringify((a && a.entries) || ''));
  const group = (items, title) => {
    const list = [].concat(items || []).filter(x => x && typeof x === 'object');
    if (!list.length) return '';
    return `<div class="rp-flat-hdr">${title}</div>` + list.map(t =>
      `<div class="rp-mon-trait"><div class="rp-mon-trait-name">${parseEntry(t.name || '')}</div>`
      + `<div class="rp-mon-trait-body">${_cmpText(t.entries)}</div></div>`).join('');
  };
  return {
    line, abilities, skills,
    actions: group([].concat(sb.action || []).filter(a => !isAttack(a)), 'Actions') + group(sb.bonus, 'Bonus Actions') + group(sb.reaction, 'Reactions'),
    traits: group(sb.trait, 'Traits'),
    facts: sideFactsHTML([
      ['Immune', _cmpList(sb.immune, 'immune')], ['Resist', _cmpList(sb.resist, 'resist')],
      ['Vulnerable', _cmpList(sb.vulnerable, 'vulnerable')], ['Cannot be', _cmpList(sb.conditionImmune, 'conditionImmune')],
      ['Senses', [[].concat(sb.senses || []).join(', '), sb.passive ? 'Passive Perception ' + sb.passive : ''].filter(Boolean).join(', ')],
      ['Languages', [].concat(sb.languages || []).join(', ')],
    ]),
  };
}

/** An ability check, save or skill from a companion's stat block. */
function companionCheck(tokId, label, mod) {
  const tok = tokens.find(t => t.id === tokId);
  if (!tok || !isMyToken(tok)) return;
  _cmpRoll({ label, modifier: parseInt(String(mod).replace(/[^0-9+-]/g, '')) || 0, sender: companionSender(tok) });
}

function _cmpRoll(pending) {
  rollPending = pending;
  if (diceMode === 'ask') { _showAdvModal(pending.label); return; }
  confirmRoll(diceMode);
}

function companionAttack(tokId, idx) {
  const tok = tokens.find(t => t.id === tokId);
  const a = tok && (companionOf(tok).attacks || [])[idx];
  if (!a || !isMyToken(tok)) return;
  const label = `${a.name || 'Attack'} Atk`;
  if (a.toHit === '' || a.toHit == null) {
    // Damage only (a breath, a save-for-half): nothing to hit with.
    if (a.damage) rollDamageStr(`${a.name || 'Attack'} Dmg`, a.damage, '', companionSender(tok));
    return;
  }
  _cmpRoll({ label, modifier: parseInt(a.toHit) || 0, weaponDmg: a.damage || null, weaponNote: '', sender: companionSender(tok) });
}

function companionDamage(tokId, idx) {
  const tok = tokens.find(t => t.id === tokId);
  const a = tok && (companionOf(tok).attacks || [])[idx];
  if (!a || !a.damage || !isMyToken(tok)) return;
  rollDamageStr(`${a.name || 'Attack'} Dmg`, a.damage, '', companionSender(tok));
}

/** A companion with its own turn rolls into the tracker as its own row. */
function rollCompanionInitiative(tokId) {
  const tok = tokens.find(t => t.id === tokId);
  if (!tok || !isMyToken(tok)) return;
  _cmpRoll({
    label: 'Initiative',
    modifier: parseInt(companionOf(tok).initBonus) || 0,
    sender: companionSender(tok),
    afterRoll: async (total) => {
      try {
        const r = await fetch(`/api/table/companions/${encodeURIComponent(tokId)}/initiative`, {
          method: 'POST', headers: authHeaders(), body: JSON.stringify({ roll: total }),
        });
        if (!r.ok) showToast('Could not add it to initiative.', true);
      } catch { showToast('Connection error.', true); }
    },
  });
}

async function dismissCompanion(tokId) {
  const tok = tokens.find(t => t.id === tokId);
  if (!tok || !isMyToken(tok)) return;
  // Asked first (v385), and still Undo on the notice.
  const ok = await confirmDialog({ title: `Dismiss ${tok.name}?`, message: 'It leaves the map; it stays on your sheet.', confirmText: 'Dismiss', danger: true });
  if (!ok) return;
  if (selectedTokenId === tokId) { selectedTokenId = null; if (typeof closeHpPanel === 'function') closeHpPanel(); }
  _tokQ.run(async () => {
    try {
      const r = await fetch(`/api/table/tokens/${encodeURIComponent(tokId)}`, { method: 'DELETE', headers: authHeaders() });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) { showToast(body.error || 'Could not dismiss it.', true); return; }
      if (typeof notifUndoToast === 'function') {
        notifUndoToast({ kind: 'info', title: `Dismissed ${tok.name}` }, body, { headers: authHeaders() });
      }
    } catch { showToast('Connection error.', true); }
  });
}

/**
 * The Companions tab of a character in the right panel: each companion with
 * a Summon button (for its player and the DM) and how many are on the map.
 */
function sideCompanionsPane(d, charId, canSummon) {
  let list = [];
  try { list = JSON.parse(d['_companions'] || '[]'); } catch {}
  if (!Array.isArray(list) || !list.length) {
    return `<div class="rp-tab-empty">No companions. Add familiars and summons on the character sheet (Companions tab).</div>`;
  }
  return list.map(c => {
    const onMap = tokens.filter(t => isCompanion(t) && t.assignedCharId === charId && companionOf(t).id === c.id).length;
    const img = c.portraitThumb || c.portrait;
    const meta = [`HP ${parseInt(c.hpMax) || 0}`, c.ac !== '' && c.ac != null ? `AC ${c.ac}` : '', `${parseInt(c.speed) || 0} ft`,
                  c.initMode === 'own' ? 'own turn' : 'shares turn'].filter(Boolean).join(' · ');
    return `<div class="cmp-side-row">`
      + (img ? `<img class="cmp-side-img" src="${esc(img)}" alt="">` : `<span class="cmp-side-img cmp-side-ph" aria-hidden="true">🐾</span>`)
      + `<div class="cmp-side-main"><div class="cmp-side-name">${esc(c.name || 'Companion')}</div>`
      + `<div class="cmp-side-meta">${esc(meta)}${onMap ? ` · <b>${onMap} on map</b>` : ''}</div></div>`
      + (canSummon && typeof _chatShareBtn === 'function' ? _chatShareBtn(`sideShareCompanion('${escJs(c.id)}')`, c.name) : '')
      + (canSummon ? `<button class="btn sm" onclick="summonCompanion('${escJs(charId)}','${escJs(c.id)}')">Summon</button>` : '')
      + `</div>`;
  }).join('');
}

/** Send one of the panel character's companions to chat (js/lib/chat-cards.js). */
function sideShareCompanion(companionId) {
  let list = [];
  try { list = JSON.parse((qrollData && qrollData._companions) || '[]'); } catch {}
  const c = Array.isArray(list) ? list.find(x => x && x.id === companionId) : null;
  if (c) postChatInfoCard(companionChatCard(c));
}

/** A companion token's panel: send what it is to chat, under its own name. */
function shareCompanionToken(tokId) {
  const tok = tokens.find(t => t.id === tokId);
  if (!tok || !isMyToken(tok)) return;
  const c = companionOf(tok);
  postChatInfoCard({ ...companionChatCard({ ...c, name: tok.name }), sender: companionSender(tok) });
}

async function summonCompanion(charId, companionId) {
  try {
    const r = await fetch('/api/table/companions/summon', {
      method: 'POST', headers: authHeaders(), body: JSON.stringify({ charId, companionId }),
    });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      showToast(e.error || 'Could not summon it.', true);
      return;
    }
    // The token arrives on the 'token-added' event like any other; repaint
    // the panel so the "on map" count catches up.
    setTimeout(() => { _sideQrollTokenId = null; loadSideQroll(); }, 400);
  } catch { showToast('Connection error.', true); }
}
