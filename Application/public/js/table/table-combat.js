// Written by Irmak Hakman — 2026-12-12 16:05
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Combat bookkeeping on the table (v360) ───────────────────────────────────
// Condition durations and concentration (server/routes/combat.js).
//
// Prompts: cards over the map, under the turn banner, for whoever controls the
// token (its player; the DM sees every token's, so they can answer for
// anyone):
//   "Goblin #1's turn: Poisoned has 2 rounds left"  Decrease now / At end of turn / Disregard
//   "Mira took 14 damage while concentrating on Bless. CON save DC 10"  Roll CON save / Drop
// They come from the token data itself (condTimers.ask, concChecks), so every
// screen shows the same thing and an answer on one clears it on all.
//
// The right panel lists each active condition with its rounds, and the
// concentration spell with a Drop button.

function tokTimers(tok) {
  try { const v = JSON.parse((tok && tok.condTimers) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function tokConcChecks(tok) {
  try { const v = JSON.parse((tok && tok.concChecks) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

function _combatCanAnswer(tok) {
  return isDM() || isMyToken(tok);
}

async function _combatPost(tokId, path, body) {
  try {
    const r = await fetch(`/api/table/tokens/${encodeURIComponent(tokId)}/${path}`, {
      method: 'POST', headers: authHeaders(), body: JSON.stringify(body || {}),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) { showToast(out.error || 'That did not go through.', true); return null; }
    return out;
  } catch { showToast('Connection error.', true); return null; }
}

// ── Prompts ──────────────────────────────────────────────────────────────────
let _combatPromptKey = '';

function renderCombatPrompts() {
  const cards = [];
  for (const tok of tokens) {
    if (!_combatCanAnswer(tok)) continue;
    const name = tokDisplayName(tok) || tok.name || 'Token';
    const conds = parseConditions(tok.conditions);
    for (const [cond, t] of Object.entries(tokTimers(tok))) {
      if (!t || !t.ask || !conds.includes(cond)) continue;
      cards.push({ key: `ask|${tok.id}|${cond}|${t.rounds}`, html:
        `<div class="cbt-card" data-tok="${esc(tok.id)}">
          <div class="cbt-text"><b>${esc(name)}'s turn:</b> ${esc(cond)} has ${t.rounds} round${t.rounds === 1 ? '' : 's'} left.</div>
          <div class="cbt-btns">
            <button type="button" class="cbt-btn go" onclick="combatAnswer('${escJs(tok.id)}','${escJs(cond)}','now')">Decrease now</button>
            <button type="button" class="cbt-btn" onclick="combatAnswer('${escJs(tok.id)}','${escJs(cond)}','end')">At end of turn</button>
            <button type="button" class="cbt-btn ghost" onclick="combatAnswer('${escJs(tok.id)}','${escJs(cond)}','skip')">Disregard</button>
          </div>
        </div>` });
    }
    const checks = tokConcChecks(tok);
    if (tok.concentration && checks.length) {
      const c = checks[0];
      const more = checks.length > 1 ? ` (${checks.length - 1} more after this)` : '';
      cards.push({ key: `conc|${tok.id}|${checks.length}|${c.dc}`, html:
        `<div class="cbt-card conc" data-tok="${esc(tok.id)}">
          <div class="cbt-text"><b>${esc(name)} took ${c.damage} damage</b> while concentrating on ${esc(tok.concentration)}.
            <span class="cbt-sub">Constitution save, DC ${c.dc}${more}</span></div>
          <div class="cbt-btns">
            <button type="button" class="cbt-btn go" onclick="combatRollConc('${escJs(tok.id)}')">Roll CON save</button>
            <button type="button" class="cbt-btn ghost" onclick="combatDropConc('${escJs(tok.id)}')">Drop concentration</button>
          </div>
        </div>` });
    }
  }
  const key = cards.map(c => c.key).join('#');
  if (key === _combatPromptKey) return;
  _combatPromptKey = key;
  let host = document.getElementById('combat-prompts');
  if (!cards.length) { if (host) host.hidden = true; return; }
  if (!host) {
    host = document.createElement('div');
    host.id = 'combat-prompts';
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
    window.addEventListener('resize', _placeCombatPrompts);
  }
  host.innerHTML = cards.map(c => c.html).join('');
  host.hidden = false;
  _placeCombatPrompts();
}

// Over the map, below the turn banner when it shows.
function _placeCombatPrompts() {
  const host = document.getElementById('combat-prompts');
  const area = document.getElementById('canvas-area');
  if (!host || host.hidden || !area) return;
  const r = area.getBoundingClientRect();
  const banner = document.getElementById('turn-banner');
  // On a phone the banner sits at the bottom (v377); then the prompts keep the top.
  const bb = banner && !banner.hidden ? banner.getBoundingClientRect() : null;
  const below = bb && bb.top < r.top + r.height / 2 ? bb.bottom + 8 : r.top + 10;
  host.style.top = Math.round(below) + 'px';
  host.style.left = Math.round(r.left + r.width / 2) + 'px';
}

async function combatAnswer(tokId, cond, choice) {
  const out = await _combatPost(tokId, 'condition-ask', { condition: cond, choice });
  // Close the question at once from the answer, without waiting for the
  // token-updated broadcast that follows.
  if (out && out.condTimers) {
    const tok = tokens.find(t => t.id === tokId);
    const fields = { condTimers: JSON.stringify(out.condTimers) };
    if (tok && out.ended && out.ended.length) fields.conditions = JSON.stringify(parseConditions(tok.conditions).filter(c => !out.ended.includes(c)));
    patchToken(tokId, fields);
    renderTokens();
    if (selectedTokenId === tokId && tok && typeof _refreshHpPanel === 'function') _refreshHpPanel(tok);
  } else if (out && out.already) {
    const tok = tokens.find(t => t.id === tokId);
    const timers = tokTimers(tok);
    if (timers[cond]) { timers[cond].ask = false; patchToken(tokId, { condTimers: JSON.stringify(timers) }); renderCombatPrompts(); }
  }
  if (out && out.ended && out.ended.length) {
    const tok = tokens.find(t => t.id === tokId);
    showToast(`${out.ended.join(', ')} ended on ${tok ? tokDisplayName(tok) || tok.name : 'the token'}.`);
  }
}

async function combatDropConc(tokId) {
  await _combatPost(tokId, 'concentration', { spell: '' });
}

// The CON button among the conditions: mark the token as concentrating (on
// "a spell", when it was not set by casting one), or drop it. Updated on the
// spot; the server's token-updated confirms it for everyone.
async function toggleConcentration(tokId) {
  const tok = tokens.find(t => t.id === tokId);
  if (!tok) return;
  const spell = tok.concentration ? '' : 'a spell';
  const out = await _combatPost(tokId, 'concentration', { spell });
  if (!out) return;
  patchToken(tokId, { concentration: spell, concChecks: '[]' });
  renderTokens();
  if (selectedTokenId === tokId && typeof _refreshHpPanel === 'function') _refreshHpPanel(tokens.find(t => t.id === tokId));
}

// The CON save, rolled through the table's normal dice (animation, chat, the
// Normal/Adv/Dis toggle), then reported so the server keeps or ends the spell.
async function combatRollConc(tokId) {
  const tok = tokens.find(t => t.id === tokId);
  if (!tok) return;
  const c = tokConcChecks(tok)[0];
  if (!c) return;
  const mod = await _tokenConSave(tok);
  const name = tokDisplayName(tok) || tok.name || 'Token';
  rollPending = {
    label: `${name}: Concentration (CON save, DC ${c.dc})`,
    modifier: mod,
    sender: tok.type === 'companion' && typeof companionSender === 'function' ? companionSender(tok) : undefined,
    dmOnlyChat: !tok.visible && isDM() ? true : undefined,
    afterRoll: async (total) => {
      const out = await _combatPost(tokId, 'conc-check', { total });
      if (!out || out.already) return;
      showToast(out.passed
        ? `${name} keeps concentrating on ${out.spell} (${total} vs DC ${out.dc}).`
        : `${name} lost concentration on ${out.spell} (${total} vs DC ${out.dc}).`, !out.passed);
    },
  };
  // Ask mode asks for advantage or disadvantage, as every other roll does (v416).
  // A page without the pop-up (the console) rolls normally.
  if (diceMode === 'ask' && typeof _showAdvModal === 'function' && document.getElementById('adv-modal')) {
    _showAdvModal(rollPending.label);
    return;
  }
  confirmRoll(diceMode === 'ask' ? 'norm' : diceMode);
}

// The token's Constitution save bonus: the sheet's for a character, the stat
// block's for a monster or companion (its proficient save, else its CON mod).
async function _tokenConSave(tok) {
  const modOf = (score) => Math.floor(((parseInt(score) || 10) - 10) / 2);
  const num = (v) => parseInt(String(v == null ? '' : v).replace(/[^0-9\-+]/g, '')) || 0;
  try {
    if ((tok.type === 'character' || tok.type === 'npc') && tok.linkedId) {
      const r = await fetch(`/api/characters/${encodeURIComponent(tok.linkedId)}/qroll`, { headers: authHeaders() });
      if (r.ok) { const c = await r.json(); return num((c.data || {})['save-con']); }
    }
    if (tok.type === 'companion') {
      const d = companionOf(tok);
      return d.save && d.save.con ? num(d.save.con) : modOf(d.con);
    }
    if (tok.type === 'monster' && tok.linkedId && typeof ensureTableMonster === 'function') {
      const mon = await ensureTableMonster(tok.linkedId);
      let d = {};
      try { d = mon ? (mon.data || JSON.parse(mon.dataJson || '{}')) : {}; } catch {}
      return d.save && d.save.con ? num(d.save.con) : modOf(d.con);
    }
  } catch {}
  return 0;
}

// ── The right panel: rounds per condition, and concentration ────────────────
// Called by _refreshHpPanel (table-hppanel.js) for a token the viewer edits.
function renderCombatPanel(tok) {
  const box = document.getElementById('hp-cond-timers');
  if (!box) return;
  const conds = parseConditions(tok.conditions);
  const timers = tokTimers(tok);
  // v412: one chip each, with the rounds left inside and ✕ to take it off.
  const off = (label, call) => `<button type="button" class="cbt-off" onclick="${call}" aria-label="${esc(label)}" title="${esc(label)}"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-close"></use></svg></button>`;
  const rows = conds.map(c => {
    const t = timers[c];
    return `<span class="cbt-chip"><span class="cbt-chip-n">${esc(c)}</span>`
      + `<input type="number" min="0" max="999" class="cbt-rounds" value="${t ? t.rounds : ''}" placeholder="∞"`
      + ` aria-label="${esc(c)}: rounds left (empty for no limit)" title="Rounds left; empty: until removed"`
      + ` onchange="combatSetRounds('${escJs(tok.id)}','${escJs(c)}', this.value)">`
      + off(`Remove ${c}`, `toggleCondition('${escJs(c)}')`) + `</span>`;
  }).join('');
  const conc = tok.concentration
    ? `<span class="cbt-chip conc"><span class="cbt-chip-n">Concentrating: ${esc(tok.concentration)}</span>`
      + off('Stop concentrating', `combatDropConc('${escJs(tok.id)}')`) + `</span>`
    : '';
  // v395: used this turn, editable by whoever controls the token.
  const pips = typeof turnUsePipsHTML === 'function' ? turnUsePipsHTML(tok, { edit: _combatCanAnswer(tok) }) : '';
  const turnRow = document.getElementById('hp-turn-row');
  if (turnRow) { turnRow.innerHTML = pips; turnRow.hidden = !pips; }
  box.innerHTML = rows + conc;
  box.hidden = !rows && !conc;
}

async function combatSetRounds(tokId, cond, value) {
  const n = Math.max(0, parseInt(value) || 0);
  await _combatPost(tokId, 'condition-timer', { condition: cond, rounds: n });
}

// ── News from the server ─────────────────────────────────────────────────────
// token-updated may say a condition ran out or concentration ended.
function combatNewsFromUpdate(d) {
  const tok = d && d.token;
  if (!tok || !_combatCanAnswer(tok)) return;
  const name = tokDisplayName(tok) || tok.name || 'Token';
  if (Array.isArray(d.condEnded) && d.condEnded.length) {
    if (typeof notifToast === 'function') notifToast({ kind: 'condition', title: `${d.condEnded.join(', ')} ended on ${name}`, ms: 6000 });
  }
  if (d.concEnded && !tok.concentration) {
    if (typeof notifToast === 'function') notifToast({ kind: 'condition', title: `${name} is no longer concentrating on ${d.concEnded}`, ms: 6000 });
  }
}

// ── Action, bonus action, reaction (v395) ────────────────────────────────────
// What each token has used this turn (js/lib/turn-use.js; the server clears it
// when the token's turn starts). Shown as A · BA · R pips on the turn banner,
// the token panel, the hover card and the initiative list. Casting a spell,
// attacking and using a custom action spend them; the controller can tick them
// by hand for everything else (Dash, Help, Shove...). A spent one only makes
// the table ask first - never refuses.

function inCombatNow() { return !!(initData && initData.currentId); }

/** How many legendary actions a monster token's stat block gives (v399); 0 for none or unknown. */
function tokLegendaryMax(tok) {
  if (!tok || tok.type !== 'monster' || !tok.linkedId || typeof _monsterList === 'undefined') return 0;
  const mon = _monsterList.find(m => m.id === tok.linkedId);
  if (!mon) {
    // The DM's monster list loads on demand: fetch this one once, then redraw.
    if (isDM() && typeof ensureTableMonster === 'function' && !_tuMonsterAsked.has(tok.linkedId)) {
      _tuMonsterAsked.add(tok.linkedId);
      ensureTableMonster(tok.linkedId).then(m => {
        if (!m || !legendaryMax(m.data || {})) return;
        renderTokens();
        if (typeof renderInitiativeTracker === 'function') renderInitiativeTracker();
        const sel = tokens.find(t => t.id === selectedTokenId);
        if (sel && typeof renderCombatPanel === 'function') renderCombatPanel(sel);
      });
    }
    return 0;
  }
  return typeof legendaryMax === 'function' ? legendaryMax(mon.data || {}) : 0;
}
const _tuMonsterAsked = new Set();   // monster ids already fetched for their legendary actions
function tokTurnUse(tok) { return parseTurnUse(tok && tok.turnUse); }
function isTokensTurn(tok) { return inCombatNow() && !!tok && tok.initiativeId === initData.currentId; }
/** Who sees a token's pips: the same people who see its HP. */
function turnUseVisible(tok) {
  return inCombatNow() && !!tok && (isDM() || tok.type !== 'monster' || !!tok.assignedCharId);
}

/**
 * The pips. o.edit: buttons that toggle (the DM, or the token's controller);
 * o.small: the compact form for lists. The slot marker shows only once a slot
 * spell was cast this turn.
 */
function turnUsePipsHTML(tok, o = {}) {
  if (!turnUseVisible(tok)) return '';
  const u = tokTurnUse(tok);
  const id = escJs(tok.id);
  const pip = (key, label, name, used, act) => {
    const tip = `${name}: ${used ? 'used' : 'available'}${o.edit ? ' (click to change)' : ''}`;
    return o.edit
      ? `<button type="button" class="tu-pip${used ? ' used' : ''}" aria-pressed="${used}" title="${tip}" aria-label="${tip}" onclick="event.stopPropagation();turnUseToggle('${id}','${key}',${!used})">${label}</button>`
      : `<span class="tu-pip${used ? ' used' : ''}" title="${tip}">${label}</span>`;
  };
  // One A per action: the usual one plus any extra granted this turn (v395:
  // Action Surge, Haste). Clicking a used one gives the last used action back.
  let acts = '';
  for (let i = 0; i < 1 + u.extra; i++) {
    acts += pip('action', 'A', i ? `Extra action ${i}` : 'Action', i < u.actions);
  }
  let more = '';
  if (o.edit) {
    if (u.extra < TURN_USE_MAX_EXTRA) more += `<button type="button" class="tu-pip tu-add" title="Extra action this turn (Action Surge, Haste...)" aria-label="Add an extra action this turn" onclick="event.stopPropagation();turnUseToggle('${id}','extra',true)">+</button>`;
    if (u.extra > 0) more += `<button type="button" class="tu-pip tu-add" title="Take the extra action away" aria-label="Remove an extra action" onclick="event.stopPropagation();turnUseToggle('${id}','extra',false)">&minus;</button>`;
  }
  // v399: a monster with legendary actions gets one dot per action, filled as
  // they are spent; they come back when its own turn starts.
  const lMax = tokLegendaryMax(tok);
  let legend = '';
  if (lMax) {
    const left = lMax - Math.min(u.legendary, lMax);
    if (o.small) {
      legend = `<span class="tu-pip tu-la${left ? '' : ' used'}" title="Legendary actions: ${left} of ${lMax} left">LA ${left}/${lMax}</span>`;
    } else {
      let dots = '';
      for (let i = 0; i < lMax; i++) {
        const used = i < u.legendary;
        const tip = `Legendary action ${i + 1}: ${used ? 'used' : 'available'}${o.edit ? ' (click to change)' : ''}`;
        dots += o.edit
          ? `<button type="button" class="tu-dot${used ? ' used' : ''}" aria-pressed="${used}" title="${tip}" aria-label="${tip}" onclick="event.stopPropagation();turnUseToggle('${id}','legendary',${!used})"></button>`
          : `<span class="tu-dot${used ? ' used' : ''}" title="${tip}"></span>`;
      }
      legend = `<span class="tu-la-group" title="Legendary actions: ${left} of ${lMax} left this round"><span class="tu-la-lbl">LA</span>${dots}</span>`;
    }
  }
  const pips = acts + more
    + pip('bonus', TURN_USE_SHORT.bonus, TURN_USE_NAME.bonus, u.bonus)
    + pip('reaction', TURN_USE_SHORT.reaction, TURN_USE_NAME.reaction, u.reaction)
    + legend;
  const slot = u.slot ? `<span class="tu-slot" title="A spell slot was used this turn (only one per turn)">slot</span>` : '';
  return `<span class="tu-pips${o.small ? ' small' : ''}" role="group" aria-label="Used this turn">${pips}${slot}</span>`;
}

function _turnUseLocal(tok, use) {
  tok.turnUse = JSON.stringify(use);
  renderTokens();
  if (typeof renderInitiativeTracker === 'function') renderInitiativeTracker();
  if (tok.id === selectedTokenId && typeof renderCombatPanel === 'function') renderCombatPanel(tok);
}

/** Tick one pip by hand (used = true spends it, false gives it back; 'extra' adds or removes an action). */
async function turnUseToggle(tokId, key, used) {
  const tok = tokens.find(t => t.id === tokId);
  if (!tok || !_combatCanAnswer(tok) || !inCombatNow()) return;
  if (typeof used !== 'boolean') used = !tokTurnUse(tok)[key];
  _turnUseLocal(tok, spendTurnUse(tok.turnUse, [key], used));
  await _combatPost(tokId, 'turn-use', { key, used });
}

/**
 * Before doing something that uses `keys`: resolves true to go ahead. When
 * something is already spent, asks "...anyway?" first. Outside combat always true.
 */
async function turnUseAsk(tok, keys, what) {
  if (!tok || !inCombatNow() || !keys || !keys.length) return true;
  const problems = turnUseProblems(tok.turnUse, keys);
  return !problems.length || confirmDialog({ title: `${what} anyway?`, message: problems.join('\n'), confirmText: 'Go ahead' });
}

/** Mark `keys` used (combat only, the token's controller or the DM). */
function turnUseSpend(tok, keys) {
  if (!tok || !inCombatNow() || !keys || !keys.length || !_combatCanAnswer(tok)) return;
  _turnUseLocal(tok, spendTurnUse(tok.turnUse, keys, true));
  _combatPost(tok.id, 'turn-use', { keys, used: true });
}

/** The token the right panel rolls for: the one it shows, or the player's own. */
function turnRollerToken() {
  if (typeof _sideQrollTokenId !== 'undefined' && _sideQrollTokenId && _sideQrollTokenId !== SIDE_SELF) {
    return tokens.find(t => t.id === _sideQrollTokenId) || null;
  }
  if (isCharSession() && sessionCharId) {
    return tokens.find(t => (t.type === 'character' || t.type === 'npc') && String(t.linkedId || '') === String(sessionCharId)) || null;
  }
  return null;
}

/** The `turn` option for the Cast a Spell pop-up (js/lib/spell-cast.js). */
function turnUseCastOpt(tok) {
  if (!tok || !inCombatNow()) return undefined;
  return { use: () => tokTurnUse(tokens.find(t => t.id === tok.id) || tok), onTurn: () => isTokensTurn(tokens.find(t => t.id === tok.id) || tok) };
}
