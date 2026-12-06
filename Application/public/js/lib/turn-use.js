// Written by Irmak Hakman — 2026-12-07 02:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Action, bonus action and reaction, per turn (v395) ───────────────────────
// What a token has used since its turn last started, stored on the table token
// as JSON in table_tokens.turnUse: { action, bonus, reaction, slot } (booleans;
// `slot` = a spell was cast with a spell slot this turn - 2024 rules allow only
// one). The server clears it when the token's turn starts, and for everyone
// when combat starts or ends.
//
// One file for the browser and the server (lib/turn-use-node.js runs it in a
// sandbox), so the warning the table shows and what the server spends never
// disagree. Pure: no DOM, no fetch. tests/unit/turn-use.test.js.
//
// Nothing is ever blocked: a spent action only makes the table ask first.

const TURN_USE_KEYS = ['action', 'bonus', 'reaction', 'slot'];
const TURN_USE_SHORT = { action: 'A', bonus: 'BA', reaction: 'R' };
const TURN_USE_NAME = { action: 'Action', bonus: 'Bonus action', reaction: 'Reaction' };

// Extra actions this turn (Action Surge, Haste...): added by hand with the "+"
// beside the pips, gone when the turn starts again. At most this many.
const TURN_USE_MAX_EXTRA = 3;

const _tuInt = (n, max) => Math.max(0, Math.min(max, parseInt(n, 10) || 0));

// Legendary actions (v399): how many a monster has spent since its own turn
// started - which is exactly when the rules give them back, so the turn reset
// that clears everything else clears these too. Never more than this.
const TURN_USE_MAX_LEGENDARY = 9;

/**
 * The stored value (JSON text or object) as
 *   { action, actions, extra, bonus, reaction, slot }
 * actions: how many actions were used; extra: extra actions granted this turn;
 * action: true once every action (1 + extra) is used. Older values that only
 * stored action: true read as one action used.
 */
function parseTurnUse(v) {
  let o = v;
  if (typeof o === 'string') { try { o = JSON.parse(o || '{}'); } catch { o = {}; } }
  if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
  const extra = _tuInt(o.extra, TURN_USE_MAX_EXTRA);
  const actions = o.actions !== undefined ? _tuInt(o.actions, 1 + extra) : (o.action ? 1 : 0);
  return { action: actions >= 1 + extra, actions, extra, bonus: !!o.bonus, reaction: !!o.reaction, slot: !!o.slot,
    legendary: _tuInt(o.legendary, TURN_USE_MAX_LEGENDARY) };
}

/**
 * `use` with `keys` marked used (or given back, with on = false). A new object.
 * 'action' uses (or gives back) one action; 'extra' grants (or takes away) an
 * extra action for this turn.
 */
function spendTurnUse(use, keys, on) {
  const out = parseTurnUse(use);
  const up = on !== false;
  for (const k of [].concat(keys || [])) {
    if (k === 'extra') out.extra = _tuInt(out.extra + (up ? 1 : -1), TURN_USE_MAX_EXTRA);
    else if (k === 'action') out.actions = out.actions + (up ? 1 : -1);
    else if (k === 'legendary') out.legendary = _tuInt(out.legendary + (up ? 1 : -1), TURN_USE_MAX_LEGENDARY);
    else if (TURN_USE_KEYS.includes(k)) out[k] = up;
  }
  out.actions = _tuInt(out.actions, 1 + out.extra);
  out.action = out.actions >= 1 + out.extra;
  return out;
}

/**
 * What casting a spell uses. cast: the spell's casting time ('action',
 * 'bonus', 'reaction', anything else counts as an action); mode: how it is
 * cast ('slot', 'pact', 'free', 'ritual', 'cantrip'); onTurn: is it the
 * caster's own turn.
 * A ritual takes ten minutes more - not something done in a round, so free.
 * Off your turn the only way to cast is your reaction (a reaction spell, or a
 * readied one), and a slot spent then does not count against your own turn.
 */
function spellTurnCost(cast, mode, onTurn) {
  if (mode === 'ritual') return [];
  if (!onTurn) return ['reaction'];
  const kind = cast === 'bonus' || cast === 'reaction' ? cast : 'action';
  return (mode === 'slot' || mode === 'pact') ? [kind, 'slot'] : [kind];
}

/** A weapon or monster attack: the action on your turn, the reaction off it (an opportunity attack). */
function attackTurnCost(onTurn) {
  return onTurn ? ['action'] : ['reaction'];
}

/** A custom action from the sheet, by its category ('action'|'bonus'|'reaction'|'other'). */
function actionTurnCost(category, onTurn) {
  if (category === 'reaction') return ['reaction'];
  if (!onTurn) return [];
  return category === 'action' || category === 'bonus' ? [category] : [];
}

/** Why `keys` would go over what is left this turn: one sentence each, [] when all is well. */
function turnUseProblems(use, keys) {
  const u = parseTurnUse(use);
  const out = [];
  for (const k of [].concat(keys || [])) {
    if (!u[k]) continue;
    if (k === 'slot') out.push('A spell has already been cast with a spell slot this turn (only one is allowed).');
    else out.push(`The ${TURN_USE_NAME[k].toLowerCase()} is already used this turn.`);
  }
  return out;
}

/**
 * How many legendary actions a stat block gives, 0 for none (v399): its
 * legendaryActions number, else the "can take N legendary actions" in its
 * header text, else the usual 3 - as long as it has any legendary actions.
 */
function legendaryMax(data) {
  if (!data || !Array.isArray(data.legendary) || !data.legendary.length) return 0;
  const n = parseInt(data.legendaryActions, 10);
  if (n > 0) return Math.min(n, TURN_USE_MAX_LEGENDARY);
  const head = [].concat(data.legendaryHeader || []).map(h => typeof h === 'string' ? h : '').join(' ');
  const m = head.match(/take (\d+) legendary actions?/i);
  return m ? Math.min(parseInt(m[1], 10), TURN_USE_MAX_LEGENDARY) : 3;
}

/** What one legendary action costs: "Wing Attack (Costs 2 Actions)" is 2, anything else 1. */
function legendaryCost(name) {
  const m = String(name || '').match(/costs?\s+(\d+)\s+actions?/i);
  return m ? Math.max(1, parseInt(m[1], 10)) : 1;
}

/** Why spending `cost` would go over `max`, or '' when there is enough left. */
function legendaryProblem(use, cost, max) {
  const left = Math.max(0, max - parseTurnUse(use).legendary);
  if (!max || cost <= left) return '';
  return left ? `Only ${left} legendary action${left === 1 ? '' : 's'} left this round (this one costs ${cost}).`
              : 'No legendary actions left until its next turn.';
}
