// Written by Irmak Hakman — 2026-12-12 05:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Monster stat rendering (same logic as monsters.js) ───────────────────────
let _currentMonsterData = null;

function _plainEntry(s) {
  return String(s || '').replace(/\{@(\w+)\s([^}]*)\}/g, (_, tag, content) => {
    const p = content.split('|');
    switch (tag) {
      case 'hit': return (parseInt(p[0]) >= 0 ? '+' : '') + p[0];
      case 'damage': case 'dice': return p[0];
      case 'dc': return 'DC ' + p[0];
      case 'h': return '\nHit: ';
      case 'atk': case 'atkr': return '';
      case 'recharge': return '(Recharge ' + p[0] + '–6)';
      default: return p[0] || content;
    }
  }).replace(/\{@\w+\}/g, '')
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

/**
 * Pulls a typed damage string out of a 5etools action entry.
 *
 * Stat-block prose reads "…{@h}7 ({@damage 1d10 + 2}) piercing damage plus 3
 * ({@damage 1d6}) fire damage." — the dice are in the tag and the TYPE follows
 * the closing brace. Every tag is captured with its type, so the above becomes
 * "1d10+2 piercing, 1d6 fire" and both parts roll. Previously only the first
 * tag was read and the fire damage was silently dropped.
 *
 * Versatile weapons phrase the ALTERNATIVE as "…slashing damage, or 8
 * ({@damage 1d10 + 3}) slashing damage if used with two hands" — that second
 * tag is a substitute, not an addition, so a tag introduced by "or" is skipped.
 */
function _monsterDamageStr(entryText) {
  const text = String(entryText || '');
  const parts = [];
  const re = /\{@damage\s+([^}]+)\}/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const before = text.slice(Math.max(0, m.index - 24), m.index);
    if (/\bor\b[^.]*\($/i.test(before)) continue;      // versatile alternative
    const dice = m[1].split('|')[0].replace(/\s+/g, '');
    if (!/^\d*d\d+/i.test(dice) && !/^\d+$/.test(dice)) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 48);
    const t = after.match(/^\s*\)?\s*([A-Za-z]+)\s+damage/);
    parts.push(t ? `${dice} ${t[1].toLowerCase()}` : dice);
  }
  if (parts.length) return parts.join(', ');
  const plain = text.match(/\d+d\d+\s*(?:[+-]\s*\d+)?/i);
  return plain ? plain[0].replace(/\s+/g, '') : '';
}

async function rollMonsterDamage(section, idx, dmgStr) {
  const items = (_currentMonsterData && _currentMonsterData[section]) || [];
  const item = items[idx];
  const label = (item ? item.name : '') || 'Damage';
  let description = '';
  if (item) {
    const entryText = [].concat(item.entries || []).join(' ');
    description = _plainEntry(entryText).slice(0, 150);
  }
  rollDamageStr(label + ' Dmg', dmgStr, description);
}

async function useMonsterAction(section, idx) {
  if (!_currentMonsterData) return;
  const items = _currentMonsterData[section] || [];
  const item = items[idx];
  if (!item) return;
  // In combat a stat block's action, bonus action or reaction uses it (v395).
  const tok = typeof turnRollerToken === 'function' ? turnRollerToken() : null;
  if (section === 'legendary') {
    // v399: a legendary action spends what it costs ("Costs 2 Actions") from
    // the monster's legendary actions; asks first when not enough are left.
    const max = tokLegendaryMax(tok);
    const cost = legendaryCost(item.name);
    if (tok && max && inCombatNow()) {
      const why = legendaryProblem(tok.turnUse, cost, max);
      if (why && !await confirmDialog({ title: `Use ${item.name || 'it'} anyway?`, message: why, confirmText: 'Use anyway' })) return;
      turnUseSpend(tok, Array(cost).fill('legendary'));
    }
  } else {
    const keys = tok ? actionTurnCost(section, isTokensTurn(tok)) : [];
    if (!await turnUseAsk(tok, keys, `Use ${item.name || 'it'}`)) return;
    turnUseSpend(tok, keys);
  }
  const sender = (_currentMonsterData.label || _currentMonsterData.name || 'Monster').slice(0, 40);
  const rawText = [].concat(item.entries || []).map(e => {
    if (typeof e === 'string') return _plainEntry(e);
    if (e && e.type === 'list' && Array.isArray(e.items))
      return e.items.map(i => '• ' + _plainEntry(typeof i === 'string' ? i : (i.name || ''))).join('\n');
    return '';
  }).filter(Boolean).join('\n');
  // Shared info-card poster (table-chat.js) — keeps formatting and line breaks
  // identical to the player-action and spell "send to chat" features.
  postChatInfoCard({ name: item.name, text: rawText, sender });
}

// ── Monster spellcasting (DM, v329) ──────────────────────────────────────────
// The monster's spells cast through the shared pop-up (openMonsterSpellCast in
// js/lib/spell-cast.js); each token keeps its own spent uses (tok.spellUses),
// spent by POST /api/table/tokens/:id/cast and given back by the Rest buttons.
let _sideMonsterCast = null;   // { tok, data } of the monster in the panel

function _monsterSpellsHTML(data, tok) {
  if (!isDM() || !tok || !monsterSpellcasting(data).groups.length
      || typeof openMonsterSpellCast !== 'function') return '';
  _sideMonsterCast = { tok, data };
  const rows = monsterSpellUsage(data, tok.spellUses).map(u =>
    `<div class="rp-slot-row${u.left ? '' : ' spent'}"><span class="rp-slot-lvl rp-mon-sp-lbl">${esc(u.label)}</span>`
    + `<span class="rp-slot-count"><b>${u.left}</b> of ${u.max} left</span></div>`).join('');
  return `<div class="rp-cast-bar rp-mon-cast">`
    + `<button type="button" class="spc-open" onclick="openTableMonsterCast()"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-star"></use></svg> Cast a Spell</button>`
    + `</div>`
    + (rows ? `<div class="rp-slot-list">${rows}</div>` : '')
    + `<div class="rp-act-rest">` + sideBtn('Rest', 'restMonsterSpells()', { title: 'This monster gets every spell use back' })
    + sideBtn('Rest all monsters', 'restAllMonsterSpells()', { title: 'Every monster on the table gets its spell uses back' }) + `</div>`;
}

function openTableMonsterCast() {
  const m = _sideMonsterCast;
  if (!m) return;
  const tok = tokens.find(t => t.id === m.tok.id) || m.tok;
  openMonsterSpellCast({
    tokenId: tok.id, data: m.data, spellUses: tok.spellUses,
    headers: () => authHeaders(),
    turn: typeof turnUseCastOpt === 'function' ? turnUseCastOpt(tok) : undefined,
    onDone: (out) => _monsterUsesChanged(tok.id, out && out.spellUses),
  });
}

function _monsterUsesChanged(id, uses) {
  const t = tokens.find(x => x.id === id);
  if (t) t.spellUses = uses || '';
  if (_sideQrollTokenId === id) { _sideQrollTokenId = null; loadSideQroll(); }
}

async function restMonsterSpells() {
  const m = _sideMonsterCast;
  if (!m) return;
  try {
    const r = await fetch(`/api/table/tokens/${encodeURIComponent(m.tok.id)}/spell-rest`, { method: 'POST', headers: authHeaders() });
    if (!r.ok) { showToast('Could not reset the spells.', true); return; }
    _monsterUsesChanged(m.tok.id, '');
    showToast('Spell uses restored.');
  } catch { showToast('Network error.', true); }
}

async function restAllMonsterSpells() {
  if (!await showConfirm('Give every monster on the table all its spell uses back (a long rest)?')) return;
  try {
    const r = await fetch('/api/table/spell-rest', { method: 'POST', headers: authHeaders() });
    if (!r.ok) { showToast('Could not reset the spells.', true); return; }
    const out = await r.json().catch(() => ({}));
    for (const t of tokens) if (t.type === 'monster') t.spellUses = '';
    if (_sideMonsterCast) { _sideQrollTokenId = null; loadSideQroll(); }
    showToast(`Spell uses restored for ${out.rested || 0} monster${out.rested === 1 ? '' : 's'}.`);
  } catch { showToast('Network error.', true); }
}

const _MON_SIZES = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };

/** "Raider Captain, Medium humanoid, CR 3": what stands under a monster's name in the panel. */
function monsterSubtitle(data, tok) {
  const t = data.type;
  const type = typeof t === 'string' ? t : t && typeof t.type === 'string' ? t.type : '';
  const size = [].concat(data.size || []).map(s => _MON_SIZES[s] || s).join('/');
  const cr = data.cr && typeof data.cr === 'object' ? data.cr.cr : data.cr;
  // A labelled monster shows its label as the name; only the DM learns its kind here.
  const kind = isDM() && tok && tok.label ? tok.name.slice(0, tok.name.length - tok.label.length).trimEnd() : '';
  return [kind, [size, type].filter(Boolean).join(' '), cr != null && cr !== '' ? 'CR ' + cr : ''].filter(Boolean).join(', ') || 'Monster';
}

// One action of a stat block (numbers read by js/lib/monster-attack.js): Hit
// and Damage for an attack, Damage for a breath or another effect with a save,
// and Use, which spends it and sends its text to chat (useMonsterAction).
function _monsterActionRow(item, section, idx) {
  const entryText = [].concat(item.entries || []).filter(e => typeof e === 'string').join(' ');
  const bonus = monsterHitBonus(entryText);
  const dmg = monsterDamageText(entryText);
  const name = _plainEntry(item.name || '');
  const use = `useMonsterAction('${section}',${idx})`;
  const dmgBtn = dmg ? sideBtn('Damage', `rollMonsterDamage('${section}',${idx},'${escJs(dmg)}')`, { title: `${name}: ${dmg}` }) : '';
  if (bonus != null) {
    return sideRow(parseEntry(item.name || ''), esc(dmg),
      sideChatBtn(use, name)
      + sideBtn(`Hit <span class="num">${_sideSigned(bonus)}</span>`, `qroll('${escJs(item.name || '')} atk','${bonus}')`, { title: `${name}: roll to hit` })
      + dmgBtn);
  }
  const text = _plainEntry(entryText).replace(/\s+/g, ' ').trim();
  return sideRow(parseEntry(item.name || ''), esc(text.length > 160 ? text.slice(0, 160).replace(/\s+\S*$/, '') + ' …' : text),
    dmgBtn + sideBtn('Use', use, { title: 'Use it and send its text to chat' }));
}

function _monsterEntries(entries) {
  return [].concat(entries || []).map(e => {
    if (typeof e === 'string') return `<p>${parseEntry(e)}</p>`;
    if (e && e.type === 'list' && Array.isArray(e.items)) {
      return '<ul>' + e.items.map(i => `<li>${parseEntry(typeof i === 'string' ? i : (i && i.name) || '')}</li>`).join('') + '</ul>';
    }
    return '';
  }).join('');
}

/** A monster's sections for the Details panel (sidePanes, table-details.js). */
function renderMonsterFullStats(data, tok) {
  const list = (v, key) => [].concat(v || []).map(i => (typeof i === 'string' ? i : [].concat((i && i[key]) || []).join('/'))).filter(Boolean).join(', ');
  const modOf = k => Math.floor(((parseInt(data[k]) || 10) - 10) / 2);
  // parseInt: a text initBonus would otherwise turn the sum into that text.
  const init = _sideSigned(modOf('dex') + (data.initiative && data.initiative.proficiency === true ? getMonsterProfBonus(data.cr) : 0)
    + (parseInt(data.initBonus) || 0));

  _currentMonsterData = { name: data.name || 'Monster', label: tok?.label || '',
    action: data.action || [], bonus: data.bonus || [], reaction: data.reaction || [], legendary: data.legendary || [] };
  const attackHtml = [['action', 'Actions'], ['bonus', 'Bonus Actions'], ['reaction', 'Reactions'], ['legendary', 'Legendary Actions']]
    .map(([section, title]) => {
      const items = _currentMonsterData[section];
      return items.length ? `<div class="rp-flat-hdr">${title}</div>` + items.map((it, i) => _monsterActionRow(it, section, i)).join('') : '';
    }).join('');

  const abilities = [['str', 'STR'], ['dex', 'DEX'], ['con', 'CON'], ['int', 'INT'], ['wis', 'WIS'], ['cha', 'CHA']].map(([k, n]) => {
    const own = data.save && data.save[k], mod = _sideSigned(modOf(k)), save = own ? String(own) : mod;
    return { n, score: parseInt(data[k]) || 10, check: mod, checkClick: `qroll('${n} Check','${mod}')`,
             save, saveClick: `qroll('${n} Save','${escJs(save)}')`, prof: !!own };
  });
  const skills = Object.entries(data.skill && typeof data.skill === 'object' ? data.skill : {}).map(([k, v]) => {
    const name = k.charAt(0).toUpperCase() + k.slice(1);
    return { name, val: String(v), click: `qroll('${escJs(name)}','${escJs(String(v))}')` };
  });
  const ft = v => (typeof v === 'number' || typeof v === 'string' ? v : v && v.number) || 0;
  const sp = data.speed && typeof data.speed === 'object' ? data.speed : {};
  const speed = ['walk', 'fly', 'swim', 'climb', 'burrow'].filter(k => ft(sp[k])).map(k => `${k === 'walk' ? '' : k + ' '}${ft(sp[k])} ft.`).join(', ');
  const facts = sideFactsHTML([
    ['Immune', list(data.immune, 'immune')], ['Resist', list(data.resist, 'resist')], ['Vulnerable', list(data.vulnerable, 'vulnerable')],
    ['Cannot be', list(data.conditionImmune, 'conditionImmune')],
    ['Senses', [[].concat(data.senses || []).join(', '), data.passive ? 'Passive Perception ' + data.passive : ''].filter(Boolean).join(', ')],
    ['Languages', [].concat(data.languages || []).join(', ')], ['Speed', speed],
  ]);
  // The DM opens the whole stat block from Token; an assigned player from here.
  const info = !isDM() && tok?.linkedId
    ? `<div class="rp-act-rest">${sideBtn('Full stat block', `showMonsterInfoModal('${escJs(tok.linkedId)}')`)}</div>` : '';

  return sidePanes([
    { key: 'attack', html: attackHtml },
    { key: 'spells', html: _monsterSpellsHTML(data, tok) },
    { key: 'rolls', html: sideAbilitiesHTML(abilities)
        + sideRollsHTML([{ name: 'Initiative', val: init, click: isDM() ? 'rollMonsterInitiativeFromPanel()' : `qroll('Initiative','${init}')` }, ...skills])
        + facts + info },
    { key: 'features', label: 'Traits', html: (data.trait || []).map(t =>
        `<div class="rp-mon-trait"><div class="rp-mon-trait-name">${parseEntry(t.name || '')}</div>`
        + `<div class="rp-mon-trait-body">${_monsterEntries(t.entries)}</div></div>`).join('') },
  ]);
}

// A monster a token links to that this screen has not loaded yet (an official
// one another DM screen just placed): fetched once and kept in _monsterList.
const _monsterLoading = new Map();
function ensureTableMonster(id) {
  if (!id || !isDM()) return Promise.resolve(null);
  const have = _monsterList.find(m => m.id === id);
  if (have) return Promise.resolve(have);
  if (_monsterLoading.has(id)) return _monsterLoading.get(id);
  const p = (async () => {
    try {
      const r = await fetch(`/api/monsters/${encodeURIComponent(id)}`, { headers: authHeaders() });
      if (!r.ok) return null;
      const mon = await r.json();
      if (!_monsterList.some(m => m.id === id)) _monsterList.push(mon);
      return mon;
    } catch { return null; } finally { _monsterLoading.delete(id); }
  })();
  _monsterLoading.set(id, p);
  return p;
}

// ── Monster info modal (full stat block popup for DM) ─────────────────────────
let _infoModalMonsterId = null;

async function showMonsterInfoModal(linkedId) {
  let mon = _monsterList.find(m => m.id === linkedId);
  if (!mon) {
    try {
      const r = await fetch(`/api/monsters/${linkedId}`, { headers: authHeaders() });
      if (r.ok) { mon = await r.json(); _monsterList.push(mon); }
    } catch {}
  }
  if (!mon) return;
  _infoModalMonsterId = linkedId;
  document.getElementById('monster-info-table-title').textContent = mon.name || 'Monster';
  document.getElementById('monster-info-table-body').innerHTML = renderMonsterStatBlock(mon.data || {});
  document.getElementById('monster-info-modal').style.display = 'flex';
}

function closeMonsterInfoTableModal() {
  document.getElementById('monster-info-modal').style.display = 'none';
  _infoModalMonsterId = null;
}
