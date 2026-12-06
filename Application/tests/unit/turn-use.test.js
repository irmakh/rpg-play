// Written by Irmak Hakman — 2026-12-07 00:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * public/js/lib/turn-use.js: action, bonus action and reaction per turn (v395),
 * and the server's copy of it (lib/turn-use-node.js).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { TurnUse as Node } from '../../lib/turn-use-node.js';

const src = fs.readFileSync(path.resolve(__dirname, '../../public/js/lib/turn-use.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(src + '\n;globalThis.__t = { parseTurnUse, spendTurnUse, spellTurnCost, attackTurnCost, actionTurnCost, turnUseProblems };', ctx);
const T = ctx.__t;
const plain = v => JSON.parse(JSON.stringify(v));

describe('parseTurnUse', () => {
  it('reads JSON text or an object, and fills in every key', () => {
    expect(plain(T.parseTurnUse('{"action":true}'))).toEqual({ action: true, actions: 1, extra: 0, bonus: false, reaction: false, slot: false });
    expect(plain(T.parseTurnUse({ bonus: 1 }))).toEqual({ action: false, actions: 0, extra: 0, bonus: true, reaction: false, slot: false });
  });
  it('treats rubbish as nothing used', () => {
    for (const v of ['', 'nope', null, undefined, '[1]', 5]) {
      expect(plain(T.parseTurnUse(v))).toEqual({ action: false, actions: 0, extra: 0, bonus: false, reaction: false, slot: false });
    }
  });
});

describe('spendTurnUse', () => {
  it('marks keys used, or unused, and ignores unknown ones', () => {
    const a = T.spendTurnUse('{}', ['action', 'slot', 'lair']);
    expect(plain(a)).toEqual({ action: true, actions: 1, extra: 0, bonus: false, reaction: false, slot: true });
    expect(plain(T.spendTurnUse(a, 'action', false)).action).toBe(false);
  });

  it('an extra action (Action Surge) gives a second action to spend', () => {
    let u = T.spendTurnUse('{}', ['action']);                 // first action used
    u = T.spendTurnUse(u, ['extra']);                          // Action Surge
    expect(u.action).toBe(false);
    expect(plain(T.turnUseProblems(u, ['action']))).toEqual([]);
    u = T.spendTurnUse(u, ['action']);
    expect(u.action).toBe(true);
    expect(u.actions).toBe(2);
  });

  it('never counts more actions than there are, nor more than 3 extra', () => {
    let u = T.spendTurnUse('{}', ['action', 'action', 'action']);
    expect(u.actions).toBe(1);
    for (let i = 0; i < 6; i++) u = T.spendTurnUse(u, ['extra']);
    expect(u.extra).toBe(3);
    u = T.spendTurnUse(u, ['extra'], false);
    expect(u.extra).toBe(2);
  });

  it('taking an extra action away keeps the used count inside what is left', () => {
    let u = T.spendTurnUse('{}', ['extra', 'action', 'action']);
    expect(u.actions).toBe(2);
    u = T.spendTurnUse(u, ['extra'], false);
    expect(u.actions).toBe(1);
    expect(u.action).toBe(true);
  });
});

describe('spellTurnCost', () => {
  it('on your turn: the casting time, plus the slot for a slot or pact spell', () => {
    expect(plain(T.spellTurnCost('action', 'slot', true))).toEqual(['action', 'slot']);
    expect(plain(T.spellTurnCost('bonus', 'pact', true))).toEqual(['bonus', 'slot']);
    expect(plain(T.spellTurnCost('bonus', 'free', true))).toEqual(['bonus']);
    expect(plain(T.spellTurnCost('action', 'cantrip', true))).toEqual(['action']);
    expect(plain(T.spellTurnCost('minute', 'slot', true))).toEqual(['action', 'slot']);
  });
  it('off your turn: only the reaction, and the slot does not count', () => {
    expect(plain(T.spellTurnCost('reaction', 'slot', false))).toEqual(['reaction']);
    expect(plain(T.spellTurnCost('action', 'slot', false))).toEqual(['reaction']);
  });
  it('a ritual uses nothing', () => {
    expect(plain(T.spellTurnCost('action', 'ritual', true))).toEqual([]);
  });
});

describe('attack and custom action costs', () => {
  it('an attack: the action on your turn, the reaction off it', () => {
    expect(plain(T.attackTurnCost(true))).toEqual(['action']);
    expect(plain(T.attackTurnCost(false))).toEqual(['reaction']);
  });
  it('a custom action follows its category; "other" and off-turn actions use nothing', () => {
    expect(plain(T.actionTurnCost('bonus', true))).toEqual(['bonus']);
    expect(plain(T.actionTurnCost('action', false))).toEqual([]);
    expect(plain(T.actionTurnCost('reaction', false))).toEqual(['reaction']);
    expect(plain(T.actionTurnCost('other', true))).toEqual([]);
    expect(plain(T.actionTurnCost('legendary', true))).toEqual([]);
  });
});

describe('turnUseProblems', () => {
  it('says what is already spent, one sentence each', () => {
    const p = T.turnUseProblems({ action: true, slot: true }, ['action', 'slot']);
    expect(p).toHaveLength(2);
    expect(p[0]).toMatch(/action is already used/);
    expect(p[1]).toMatch(/spell slot/);
    expect(plain(T.turnUseProblems({ bonus: true }, ['action']))).toEqual([]);
  });
});

describe('the server copy', () => {
  it('gives the same answers as the browser', () => {
    expect(Node.spellTurnCost('bonus', 'slot', true)).toEqual(['bonus', 'slot']);
    expect(Node.parseTurnUse('{"reaction":1}').reaction).toBe(true);
  });
});
