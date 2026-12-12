// Written by Irmak Hakman — 2026-12-12 05:31
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/** js/lib/monster-attack.js: the to-hit bonus and damage in a monster's action text. Invented texts. */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const PUB = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/js');
const ctx = createContext({});
for (const f of ['lib/monster-attack.js', 'lib/dice-engine.js']) runInContext(readFileSync(resolve(PUB, f), 'utf-8'), ctx);
const read = t => [ctx.monsterHitBonus(t), ctx.monsterDamageText(t)];

describe('attacks', () => {
  it.each([
    ['Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Bludgeoning damage.', 4, '1d6+2 bludgeoning'],
    ['Melee or Ranged Attack Roll: +6, reach 5 ft. or range 120 ft. Hit: 16 (3d8 + 3) Force damage.', 6, '3d8+3 force'],
    ['Melee Attack Roll: −1, reach 5 ft. Hit: 2 (1d4 − 1) Slashing damage.', -1, '1d4-1 slashing'],
    ['Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 7 (1d8 + 3) slashing damage.', 5, '1d8+3 slashing'],
    ['{@atk mw} {@hit 4} to hit, reach 5 ft. {@h}7 ({@damage 1d10 + 2}) piercing damage.', 4, '1d10+2 piercing'],
    ['{@atkr m} {@hit7}, reach 5 ft. {@h}{@damage 1d8 + 8}  Piercing damage.', 7, '1d8+8 piercing'],
    ['Melee Attack Roll: +5. Hit: 10 (2d6 + 3) Slashing damage plus 4 (1d8) Radiant damage.', 5, '2d6+3 slashing, 1d8 radiant'],
    ['Melee Attack Roll: +3. Hit: 3 (1d4 + 1) Slashing damage plus 1 Necrotic damage.', 3, '1d4+1 slashing, 1 necrotic'],
    ['Melee Attack Roll: +3. Hit: 1 Piercing damage.', 3, '1 piercing'],
    ['Melee Attack Roll: +3. Hit: 7 (1d8 + 3) Piercing damage. plus 9 (2d8) Fire damage.', 3, '1d8+3 piercing, 2d8 fire'],
    ['Melee Attack Roll: +3. Hit: 9 (1d6 + 5) Slashing plus 10 (3d6) Poison damage.', 3, '1d6+5 slashing, 3d6 poison'],
    ['Ranged Attack Roll: +5. Hit: 6 (1d6 + 3) damage of a type chosen by the thrower: Acid or Cold.', 5, '1d6+3'],
    ['Melee Attack Roll: +5. Hit: 38 (5d12 + 6) Acid or Necrotic damage.', 5, '5d12+6'],
  ])('%s', (text, hit, dmg) => {
    expect(read(text)).toEqual([hit, dmg]);
    expect(ctx.parseDamageSpec(dmg)).toBeTruthy();
  });

  it('leaves out damage that depends on something else', () => {
    expect(read('Melee Attack Roll: +6. Hit: 9 (2d4 + 4) Bludgeoning damage. If it charged, the target takes an extra 5 (2d4) Bludgeoning damage.')[1]).toBe('2d4+4 bludgeoning');
    expect(read('{@hit 5} to hit. {@h}7 ({@damage 1d8 + 3}) slashing damage, or 8 ({@damage 1d10 + 3}) slashing damage if used with two hands.')[1]).toBe('1d8+3 slashing');
  });
});

describe('damage without an attack roll', () => {
  it.each([
    ['Constitution Saving Throw: DC 13, each creature in a 15-foot Cone. Failure: 18 (4d8) Cold damage. Success: Half damage.', '4d8 cold'],
    ['{@actSave wis} {@dc 15}, each creature. {@actSaveFail} 38 ({@damage 7d10}) Psychic damage. {@actSaveSuccess} Half damage.', '7d10 psychic'],
    ['Failure: 36 (8d8) Bludgeoning damage, and it falls. Success or Failure: the grapple ends.', '8d8 bludgeoning'],
  ])('%s', (text, dmg) => expect(read(text)).toEqual([null, dmg]));

  it.each([
    'The thug makes two Mace attacks.',
    'It regains 2d8 Hit Points.',
    'The damage it takes is reduced by {@dice 1d10 + 4}. If the damage is reduced to 0, it catches the missile.',
    'It casts one of these spells (spell save {@dc 15}): {@spell Ray of Frost} (3d8).',
    'One ray at random. 1: Failure: 10 (3d6) Fire damage. 2: Failure: 13 (3d8) Cold damage.',
    '', null,
  ])('nothing to roll: %s', text => expect(read(text)).toEqual([null, '']));
});
