// Written by Irmak Hakman — 2026-12-12 16:08
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bug 12 (2026-12-12): with dice set to Ask, a concentration save rolled
 * normally instead of asking for advantage or disadvantage like every other
 * roll. Runs combatRollConc from js/table/table-combat.js in a vm with stubs.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/table/table-combat.js'), 'utf-8');

function extract(name) {
  const m = new RegExp(`(?:async\\s+)?function ${name}\\s*\\(`).exec(SRC);
  if (!m) throw new Error(`${name} not found`);
  let depth = 0, i = SRC.indexOf('{', m.index);
  for (; i < SRC.length; i++) {
    if (SRC[i] === '{') depth++;
    else if (SRC[i] === '}' && --depth === 0) break;
  }
  return SRC.slice(m.index, i + 1);
}

function load({ diceMode, hasModal = true }) {
  const calls = { modal: [], confirm: [] };
  const ctx = createContext({
    diceMode,
    rollPending: null,
    tokens: [{ id: 't1', name: 'Mira', type: 'character', visible: true }],
    tokConcChecks: () => [{ dc: 12, damage: 20 }],
    _tokenConSave: async () => 3,
    tokDisplayName: (t) => t.name,
    isDM: () => false,
    _showAdvModal: (label) => calls.modal.push(label),
    confirmRoll: (mode) => calls.confirm.push(mode),
    document: { getElementById: (id) => (id === 'adv-modal' && hasModal ? {} : null) },
  });
  runInContext(extract('combatRollConc'), ctx);
  return { ctx, calls };
}

describe('combatRollConc', () => {
  it('asks for advantage or disadvantage in Ask mode', async () => {
    const { ctx, calls } = load({ diceMode: 'ask' });
    await ctx.combatRollConc('t1');
    expect(calls.modal).toEqual(['Mira: Concentration (CON save, DC 12)']);
    expect(calls.confirm).toEqual([]);
  });

  it('rolls at once in the other modes', async () => {
    const { ctx, calls } = load({ diceMode: 'adv' });
    await ctx.combatRollConc('t1');
    expect(calls.confirm).toEqual(['adv']);
    expect(calls.modal).toEqual([]);
  });

  it('rolls normally in Ask mode on a page without the pop-up', async () => {
    const { ctx, calls } = load({ diceMode: 'ask', hasModal: false });
    await ctx.combatRollConc('t1');
    expect(calls.confirm).toEqual(['norm']);
  });
});
