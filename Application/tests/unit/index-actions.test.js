// Written by Irmak Hakman — 2026-12-12 14:04
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Unit tests for the pure logic in index-actions.js:
 *   _actAttackRange — derives an attack's range from its item's weapon properties
 *   setActionFilter — sets the active filter + toggles chip classes
 *   toggleActionBox — limited-use consume/restore (+ auto-roll on consume)
 *   actionRest      — short/long rest recharge reset
 *
 * Functions are extracted by brace-matching and run in a fresh vm context with
 * stubbed globals, mirroring the pattern in index-char-data.test.js.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/index/index-actions.js'), 'utf-8');

function extractFunctions(src, ...names) {
  return names.map(name => {
    const re = new RegExp(`function ${name}\\s*\\([^)]*\\)\\s*\\{`);
    const m  = re.exec(src);
    if (!m) throw new Error(`Function "${name}" not found — was it renamed?`);
    let depth = 0, i = m.index;
    while (i < src.length) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) break; }
      i++;
    }
    return src.slice(m.index, i + 1);
  }).join('\n');
}

// The weapon range table and thrown-weapon pattern the range helpers read.
const RANGE_CONSTS = (SRC.match(/const ACT_WEAPON_RANGES[\s\S]*?\n};\nconst ACT_THROWN_MELEE[^\n]*\n/) || [''])[0];
const FN_SRC = RANGE_CONSTS + extractFunctions(SRC, '_actRangeFromText', '_actWeaponTableRange', '_actAttackRange', 'setActionFilter', 'toggleActionBox', 'actionRest');

function load({ actions = [], items = [], spells = [], filter = 'all', chips = [] } = {}) {
  const rollCalls = [];
  const ctx = createContext({
    actions:        actions.map(a => ({ ...a })),
    items:          items.map(i => ({ ...i })),
    spells:         spells.map(s => ({ ...s })),
    _actionFilter:  filter,
    rollDamage:     (label, expr) => rollCalls.push({ label, expr }),
    renderActionsTab: () => {},
    scheduleAutoSave: () => {},
    document: {
      querySelectorAll(sel) {
        if (sel === '#act-filters .act-chip') return chips;
        return [];
      },
    },
    parseInt, Math, String, Object, RegExp,
  });
  runInContext(FN_SRC, ctx);
  return {
    ctx,
    rollCalls,
    _actAttackRange: ctx._actAttackRange,
    setActionFilter: ctx.setActionFilter,
    toggleActionBox: ctx.toggleActionBox,
    actionRest:      ctx.actionRest,
    get actions()      { return ctx.actions; },
    get actionFilter() { return ctx._actionFilter; },
  };
}

// ── _actAttackRange ───────────────────────────────────────────────────────────
describe('_actAttackRange', () => {
  it('returns 10 ft. for a weapon with the Reach property', () => {
    const r = load({ items: [{ id: 1, weaponProperties: ['Reach'] }] });
    expect(r._actAttackRange(1)).toBe('10 ft.');
  });

  it('returns "ranged" for Ammunition or Thrown weapons', () => {
    const r = load({ items: [{ id: 1, weaponProperties: ['Ammunition'] }, { id: 2, weaponProperties: ['Thrown'] }] });
    expect(r._actAttackRange(1)).toBe('ranged');
    expect(r._actAttackRange(2)).toBe('ranged');
  });

  it('defaults to 5 ft. for a plain melee weapon', () => {
    const r = load({ items: [{ id: 1, weaponProperties: [] }] });
    expect(r._actAttackRange(1)).toBe('5 ft.');
  });

  it('defaults to 5 ft. when no itemId / item is given', () => {
    const r = load();
    expect(r._actAttackRange(null)).toBe('5 ft.');
    expect(r._actAttackRange(999)).toBe('5 ft.');
  });

  // Bug 1 (2026-12-12): unlinked rows always showed 5 ft. and ignored their notes.
  it('reads the range from an unlinked row\'s own notes (Fire Bolt "120 ft cantrip")', () => {
    const r = load();
    expect(r._actAttackRange(null, 'Fire Bolt', '120 ft cantrip')).toBe('120 ft.');
    expect(r._actAttackRange(null, 'Shot', 'range 80/320 feet')).toBe('80/320 ft.');
  });

  it('uses the range of a spell with the same name when the notes give none', () => {
    const r = load({ spells: [{ name: 'Fire Bolt', range: '120 feet' }] });
    expect(r._actAttackRange(null, 'fire bolt', '')).toBe('120 ft.');
  });

  it('knows the standard ranged weapons typed in by hand', () => {
    const r = load();
    expect(r._actAttackRange(null, 'Longbow', '')).toBe('150/600 ft.');
    expect(r._actAttackRange(null, 'Heavy Crossbow', '')).toBe('100/400 ft.');
    expect(r._actAttackRange(null, 'Hand Crossbow +1', '')).toBe('30/120 ft.');
  });

  it('gives a linked ranged weapon its distance, not 5 ft. or "ranged"', () => {
    const r = load({ items: [
      { id: 1, name: 'Longbow', weaponProperties: ['Range'] },
      { id: 2, name: 'Shortbow', weaponProperties: ['Ammunition', 'Two-Handed'] },
      { id: 3, name: 'Dagger', weaponProperties: ['Finesse', 'Light', 'Thrown'] },
    ] });
    expect(r._actAttackRange(1, 'Longbow', '')).toBe('150/600 ft.');
    expect(r._actAttackRange(2, 'Shortbow', '')).toBe('80/320 ft.');
    expect(r._actAttackRange(3, 'Dagger', '')).toBe('5 ft. or 20/60 ft.');
  });

  it('shows 5 ft. for a "Range" weapon only when nothing else is known — as "ranged"', () => {
    const r = load({ items: [{ id: 1, name: 'Odd Thing', weaponProperties: ['Range'] }] });
    expect(r._actAttackRange(1, 'Odd Thing', '')).toBe('ranged');
  });

  it('does not take a plain melee weapon for a thrown one', () => {
    const r = load({ items: [{ id: 1, name: 'Longsword', weaponProperties: ['Versatile'] }] });
    expect(r._actAttackRange(1, 'Longsword', '')).toBe('5 ft.');
  });
});

// ── setActionFilter ───────────────────────────────────────────────────────────
describe('setActionFilter', () => {
  it('updates the active filter value', () => {
    const r = load({ filter: 'all' });
    r.setActionFilter('bonus', null);
    expect(r.actionFilter).toBe('bonus');
  });

  it('toggles the active class onto the clicked chip and off the others', () => {
    const mk = () => {
      const cls = new Set(['active']);
      return { classList: { add: c => cls.add(c), remove: c => cls.delete(c), has: c => cls.has(c) }, _cls: cls };
    };
    const a = mk(), b = mk();
    const r = load({ chips: [a, b] });
    r.setActionFilter('attack', b);
    expect(a._cls.has('active')).toBe(false);
    expect(b._cls.has('active')).toBe(true);
  });
});

// ── toggleActionBox ───────────────────────────────────────────────────────────
describe('toggleActionBox', () => {
  it('consumes a use by clicking the first empty box', () => {
    const r = load({ actions: [{ id: 1, uses: 3, used: 0 }] });
    r.toggleActionBox(1, 0);     // click box index 0 → used = 1
    expect(r.actions[0].used).toBe(1);
  });

  it('consumes up to the clicked box index', () => {
    const r = load({ actions: [{ id: 1, uses: 3, used: 0 }] });
    r.toggleActionBox(1, 2);     // click box index 2 → used = 3
    expect(r.actions[0].used).toBe(3);
  });

  it('restores by clicking a filled box', () => {
    const r = load({ actions: [{ id: 1, uses: 3, used: 3 }] });
    r.toggleActionBox(1, 1);     // click filled box index 1 → used = 1
    expect(r.actions[0].used).toBe(1);
  });

  it('auto-rolls the dice when consuming a use', () => {
    const r = load({ actions: [{ id: 1, name: 'Second Wind', uses: 3, used: 0, dice: '1d10+8' }] });
    r.toggleActionBox(1, 0);
    expect(r.rollCalls).toHaveLength(1);
    expect(r.rollCalls[0].expr).toBe('1d10+8');
  });

  it('does NOT roll dice when restoring a use', () => {
    const r = load({ actions: [{ id: 1, name: 'Second Wind', uses: 3, used: 3, dice: '1d10+8' }] });
    r.toggleActionBox(1, 1);     // restore
    expect(r.rollCalls).toHaveLength(0);
  });

  it('does nothing for an unknown action id', () => {
    const r = load({ actions: [{ id: 1, uses: 3, used: 0 }] });
    expect(() => r.toggleActionBox(99, 0)).not.toThrow();
    expect(r.actions[0].used).toBe(0);
  });
});

// ── actionRest ────────────────────────────────────────────────────────────────
describe('actionRest', () => {
  const seed = () => [
    { id: 1, recharge: 'short', uses: 2, used: 2 },
    { id: 2, recharge: 'long',  uses: 1, used: 1 },
    { id: 3, recharge: '',      uses: 2, used: 1 },
  ];

  it('short rest resets only short-recharge actions', () => {
    const r = load({ actions: seed() });
    r.actionRest('short');
    expect(r.actions.find(a => a.id === 1).used).toBe(0);
    expect(r.actions.find(a => a.id === 2).used).toBe(1);
    expect(r.actions.find(a => a.id === 3).used).toBe(1);
  });

  it('long rest resets both short- and long-recharge actions', () => {
    const r = load({ actions: seed() });
    r.actionRest('long');
    expect(r.actions.find(a => a.id === 1).used).toBe(0);
    expect(r.actions.find(a => a.id === 2).used).toBe(0);
    expect(r.actions.find(a => a.id === 3).used).toBe(1);
  });
});
