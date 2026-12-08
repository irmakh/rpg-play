// Written by Irmak Hakman — 2026-12-08 19:05
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * lib/feature-match.js: which imported class feature, feat or trait a line on
 * a character sheet means. Lines are the Character Creator's real ones.
 */
import { describe, it, expect } from 'vitest';
import { normKey, featureKeys, nameList, characterFacts, scoreRow, matchLines } from '../../lib/feature-match.js';

describe('featureKeys', () => {
  it('tries the whole line first, then the name without notes', () => {
    expect(featureKeys('Scholar (Investigation) ✔')).toEqual(['scholar (investigation)', 'scholar', 'investigation']);
    expect(featureKeys('Memorize Spell (one level 1+ spell/Short Rest)')[1]).toBe('memorize spell');
    expect(featureKeys('Spellcasting (Max level 6; 1/Long Rest)')).toContain('spellcasting');
  });

  it('splits "Name: detail" and "Name - detail" both ways', () => {
    expect(featureKeys('Fighting Style: Defense')).toEqual(['fighting style: defense', 'defense', 'fighting style']);
    expect(featureKeys('Weapon Mastery: Longsword (Sap), Handaxe (Vex)')).toContain('weapon mastery');
    expect(featureKeys('Tough - +2 HP per level')).toContain('tough');
  });

  it('drops bullets, check marks and stars; nothing gives nothing', () => {
    expect(featureKeys('• Alert')).toEqual(['alert']);
    expect(featureKeys('  ')).toEqual([]);
    expect(featureKeys(null)).toEqual([]);
  });

  it('spells names one way', () => {
    expect(normKey('  Eldritch   Invocations ')).toBe('eldritch invocations');
    expect(normKey('Hunter’s Mark')).toBe("hunter's mark");
  });
});

describe('nameList and characterFacts', () => {
  it('reads multiclass text', () => {
    expect(nameList('Fighter 5 / Wizard 3')).toEqual(['fighter', 'wizard']);
    expect(nameList('Wizard')).toEqual(['wizard']);
    expect(nameList('')).toEqual([]);
  });

  it('keeps the species without its lineage note', () => {
    const ch = characterFacts({ className: 'Wizard', subclass: 'Illusionist', species: 'Elf (High Elf)', level: '6' });
    expect(ch).toEqual({ classes: ['wizard'], subclasses: ['illusionist'], species: 'elf', level: 6 });
  });
});

const row = (o) => ({ id: o.id || o.name, kind: 'class', name: 'X', source: 'XPHB', className: '', subclass: '', subclassName: '',
  parent: '', level: 0, modern: true, ...o });

describe('matchLines', () => {
  const rows = [
    row({ id: 'sc-wiz', name: 'Spellcasting', className: 'Wizard', level: 1 }),
    row({ id: 'sc-clr', name: 'Spellcasting', className: 'Cleric', level: 1 }),
    row({ id: 'sc-wiz14', name: 'Spellcasting', className: 'Wizard', source: 'PHB', modern: false, level: 1 }),
    row({ id: 'savant-x', kind: 'subclass', name: 'Illusion Savant', className: 'Wizard', subclass: 'Illusionist', level: 3 }),
    row({ id: 'savant-p', kind: 'subclass', name: 'Illusion Savant', className: 'Wizard', subclass: 'Illusion', subclassName: 'School of Illusion', source: 'PHB', modern: false, level: 2 }),
    row({ id: 'alert-x', kind: 'feat', name: 'Alert' }),
    row({ id: 'alert-p', kind: 'feat', name: 'Alert', source: 'PHB', modern: false }),
    row({ id: 'dv-elf', kind: 'species', name: 'Darkvision', parent: 'Elf' }),
    row({ id: 'dv-dwarf', kind: 'species', name: 'Darkvision', parent: 'Dwarf' }),
  ];
  const byKey = new Map();
  for (const r of rows) { const k = normKey(r.name); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(r); }

  it("picks the character's class and the 2024 rules", () => {
    const ch = characterFacts({ className: 'Wizard', subclass: 'Illusionist', level: 6 });
    const out = matchLines(['Spellcasting (Max level 6; 1/Long Rest)', 'Illusion Savant', 'Alert (Background)'], 'features', ch, byKey);
    expect(out.map(o => o.id)).toEqual(['sc-wiz', 'savant-x', 'alert-x']);
    expect(out[0].text).toBe('Spellcasting (Max level 6; 1/Long Rest)');
  });

  it('a 2014 subclass name finds the 2014 feature', () => {
    const ch = characterFacts({ className: 'Wizard', subclass: 'School of Illusion' });
    expect(matchLines(['Illusion Savant'], 'features', ch, byKey)[0].id).toBe('savant-p');
  });

  it("picks the species' own trait", () => {
    expect(matchLines(['Darkvision'], 'traits', characterFacts({ species: 'Dwarf' }), byKey)[0].id).toBe('dv-dwarf');
    expect(matchLines(['Darkvision'], 'traits', characterFacts({ species: 'Elf (Drow)' }), byKey)[0].id).toBe('dv-elf');
  });

  it('leaves unknown names without an id', () => {
    expect(matchLines(['Homemade Thing'], 'feats', characterFacts({}), byKey)).toEqual([{ text: 'Homemade Thing', id: null }]);
  });

  it('a class feature of another class loses to nothing else but still matches when it is the only one', () => {
    const ch = characterFacts({ className: 'Fighter' });
    expect(matchLines(['Spellcasting'], 'features', ch, byKey)[0].id).toMatch(/^sc-/);
    expect(scoreRow(rows[0], 'features', ch)).toBeLessThan(scoreRow(rows[0], 'features', characterFacts({ className: 'Wizard' })));
  });
});
