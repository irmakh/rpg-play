// Written by Irmak Hakman — 2026-12-12 18:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Unit tests for characterToXML() in index-char.js — the per-character XML export.
 *
 * Verifies the newer character fields added in later sessions survive export:
 *   - every field of a spell object as <spell> attributes and children
 *   - custom actions (_actions / _actionIdCounter) as an <actions> block
 *
 * The companion importer xmlToCharacterData() relies on DOMParser, which is not
 * available in the node test environment, so only the export side (pure string
 * building) is covered here. applyData() tests already verify that [13]/[14] and
 * _actions render correctly once present in the data object.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const ESC_SRC  = readFileSync(resolve(__dirname, '../../public/js/lib/esc.js'), 'utf-8');
const CHAR_SRC = readFileSync(resolve(__dirname, '../../public/js/index/index-char.js'), 'utf-8');
const SPELL_SRC = readFileSync(resolve(__dirname, '../../public/js/lib/spell-data.js'), 'utf-8');

function extractFunction(src, name) {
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
}

// The item-attribute and list-key sets characterToXML reads (v417).
const XML_CONSTS = (CHAR_SRC.match(/const XML_LIST_KEYS[\s\S]*?const XML_ITEM_ATTRS[\s\S]*?\]\);/) || [''])[0];
const FN_SRC = XML_CONSTS + '\n' + extractFunction(CHAR_SRC, 'characterToXML');

function load({ items = [], itemIdCounter = 0 } = {}) {
  const ctx = createContext({
    items: items.map(i => ({ ...i })),
    itemIdCounter,
    // SKILL_AB drives the <skills> loop — index list is irrelevant to these tests.
    SKILL_AB: ['str','dex','con','int','wis','cha','int','wis','cha','dex','wis','cha','cha','int','wis','wis','cha','dex'],
    JSON, String,
  });
  runInContext(ESC_SRC, ctx);
  runInContext(SPELL_SRC, ctx);
  runInContext(FN_SRC,  ctx);
  return ctx.characterToXML;
}

describe('characterToXML — spells', () => {
  it('writes every part of a spell object', () => {
    const characterToXML = load();
    const sp = { id: 'sp-1', name: 'Entangle', level: 1, cast: 'action', castText: '1 Action', range: '90 feet',
                 conc: true, prepared: true, school: 'Conj', v: true, s: true, duration: 'Up to 1 minute',
                 noSlot: true, uses: 1, used: 0, recharge: 'long', source: { kind: 'feat', detail: 'Magic Initiate' } };
    const xml = characterToXML({ _spells: JSON.stringify([sp]) });
    expect(xml).toContain('cast="action"');
    expect(xml).toContain('duration="Up to 1 minute"');
    expect(xml).toContain('noslot="true" always="false" uses="1" used="0" recharge="long" source_kind="feat"');
    expect(xml).toContain('<source>Magic Initiate</source>');
    expect(xml).toContain('<name>Entangle</name>');
  });

  it('converts a pre-v320 array row, taking its "show in Actions" choice', () => {
    const characterToXML = load();
    const spell = ['1', 'Healing Word', '', '60 ft', false, false, '', true,
                   'Evoc', true, false, false, '', 'bonus', 'Instantaneous'];
    const xml = characterToXML({ _spells: JSON.stringify([spell]) });
    expect(xml).toContain('cast="bonus"');
    expect(xml).toContain('prepared="true"');
    expect(xml).toContain('duration="Instantaneous"');
  });

  it('keeps a library spell\'s 5etools text, escaped', () => {
    const characterToXML = load();
    const sp = { name: 'Magic Missile', level: 1, entries: ['A dart deals {@damage 1d4 + 1} <b>Force</b> damage.'] };
    const xml = characterToXML({ _spells: JSON.stringify([sp]) });
    expect(xml).toMatch(/<text>[^<]*\{@damage 1d4 \+ 1\}[^<]*&lt;b&gt;Force/);
  });

  it('says when the character does not prepare spells', () => {
    const characterToXML = load();
    expect(characterToXML({ 'sp-no-prep': true })).toContain('<spells_always_ready>true</spells_always_ready>');
    expect(characterToXML({})).toContain('<spells_always_ready>false</spells_always_ready>');
  });
});

describe('characterToXML — custom actions block', () => {
  it('writes an <actions> block with idCounter and each custom action', () => {
    const characterToXML = load();
    const actions = [
      { id: 1, name: 'Second Wind', category: 'bonus', dice: '1d10+5', uses: 1, used: 0, recharge: 'short', description: 'Regain HP' },
      { id: 2, name: 'Action Surge', category: 'other', dice: '', uses: 1, used: 1, recharge: 'short', description: '' },
    ];
    const xml = characterToXML({ _actions: JSON.stringify(actions), _actionIdCounter: 2 });
    expect(xml).toContain('<actions idCounter="2">');
    expect(xml).toContain('id="1" category="bonus" dice="1d10+5" uses="1" used="0" recharge="short"');
    expect(xml).toContain('<name>Second Wind</name>');
    expect(xml).toContain('id="2" category="other"');
    expect(xml).toContain('<name>Action Surge</name>');
  });

  it('emits an empty <actions> block when the character has no custom actions', () => {
    const characterToXML = load();
    const xml = characterToXML({ _actions: '[]', _actionIdCounter: 0 });
    expect(xml).toContain('<actions idCounter="0">');
    expect(xml).toContain('</actions>');
  });

  it('escapes special characters in action description and name', () => {
    const characterToXML = load();
    const actions = [{ id: 1, name: 'Bite & Claw', category: 'action', description: 'Deal <fire> damage', dice: '', uses: 0, used: 0, recharge: '' }];
    const xml = characterToXML({ _actions: JSON.stringify(actions) });
    expect(xml).toContain('Bite &amp; Claw');
    expect(xml).toContain('<![CDATA[Deal <fire> damage]]>');
  });
});

// ── Regression: fields that used to be dropped by the exporter ────────────────
describe('characterToXML — speed_base survives export', () => {
  it('writes speed_base alongside the computed speed and the bonus', () => {
    const characterToXML = load();
    const xml = characterToXML({ speed: '40 ft', 'speed-base': '30', 'speed-bonus': '10' });
    expect(xml).toContain('<speed>40 ft</speed>');
    expect(xml).toContain('<speed_base>30</speed_base>');
    expect(xml).toContain('<speed_bonus>10</speed_bonus>');
  });

  /**
   * <speed> is the COMPUTED total. Exporting only that made applyData()'s
   * "derive base from speed" fallback treat the total as the base, so speed grew
   * by the bonus on every export/import cycle (30+10: 40 -> 50 -> 60 -> 70).
   * The base must be written as its own element, not folded into the total.
   */
  it('does not conflate the base with the computed total', () => {
    const characterToXML = load();
    const xml = characterToXML({ speed: '40 ft', 'speed-base': '30', 'speed-bonus': '10' });
    expect(xml).not.toContain('<speed_base>40');
  });

  it('still emits speed_base when the character has no bonus', () => {
    const characterToXML = load();
    const xml = characterToXML({ speed: '30 ft', 'speed-base': '30', 'speed-bonus': '0' });
    expect(xml).toContain('<speed_base>30</speed_base>');
  });

  it('emits an empty speed_base rather than omitting it when unset', () => {
    const characterToXML = load();
    expect(characterToXML({ speed: '30 ft' })).toContain('<speed_base></speed_base>');
  });
});

describe('characterToXML — item value survives export', () => {
  const item = {
    id: 1, name: 'Flame Tongue', itemType: 'weapon', value: '500 gp',
    weaponAtk: 1, weaponDmg: '1d8 slashing, 2d6 fire', weaponProperties: ['Versatile'],
    armorType: '', acBase: 10, equipped: true, requiresAttunement: true, attuned: true,
    acBonus: 0, initBonus: 0, speedBonus: 0, spellAtkBonus: 0, spellDcBonus: 0,
    bonuses: [], notes: 'hums faintly',
  };

  it('writes the item value attribute', () => {
    const xml = load({ items: [item] })({});
    expect(xml).toContain('value="500 gp"');
  });

  it('escapes a value containing markup characters', () => {
    const xml = load({ items: [{ ...item, value: '5 "gp" & <rare>' }] })({});
    expect(xml).toContain('value="5 &quot;gp&quot; &amp; &lt;rare&gt;"');
  });

  it('emits an empty value attribute when the item has none', () => {
    const { value, ...noValue } = item;
    expect(load({ items: [noValue] })({})).toContain('value=""');
  });

  it('preserves an empty armorType instead of defaulting it on export', () => {
    expect(load({ items: [item] })({})).toContain('armorType=""');
  });

  it('keeps a multi-type damage string intact', () => {
    expect(load({ items: [item] })({})).toContain('weaponDmg="1d8 slashing, 2d6 fire"');
  });
});

// ── Spell slots 1–9 ───────────────────────────────────────────────────────────
// The sheet, its XML export and the class template used to stop at 6th level,
// so a high-level caster's 7th–9th level slots were never shown or saved.
describe('characterToXML — spell slots', () => {
  it('writes all nine spell levels', () => {
    const characterToXML = load();
    const xml = characterToXML({ 'slot-7-total': '1', 'slot-8-total': '1', 'slot-9-total': '1', 'slot-9-used': '1' });
    expect(xml).toContain('<slot level="7" total="1"');
    expect(xml).toContain('<slot level="8" total="1"');
    expect(xml).toContain('<slot level="9" total="1" used="1"/>');
  });
});

describe('parseCreatorFormat — full-caster spell slots', () => {
  const PCF_SRC = extractFunction(CHAR_SRC, 'parseCreatorFormat');
  function parse(fields) {
    const ctx = createContext({ JSON, String, parseInt, Math, Set, Array });
    runInContext(SPELL_SRC, ctx);
    runInContext(PCF_SRC, ctx);
    const doc = {
      querySelector: sel => (sel in fields ? { textContent: String(fields[sel]) } : null),
      querySelectorAll: () => [],
    };
    return ctx.parseCreatorFormat(doc);
  }
  const slots = d => Array.from({ length: 9 }, (_, i) => d['slot-' + (i + 1) + '-total']);

  it('gives a level 17 wizard one slot of each level 6–9', () => {
    expect(slots(parse({ className: 'Wizard', level1: 17 }))).toEqual(['4','3','3','3','2','1','1','1','1']);
  });

  it('gives a level 20 wizard two 7th-level slots', () => {
    expect(slots(parse({ className: 'Wizard', level1: 20 }))).toEqual(['4','3','3','3','3','2','2','1','1']);
  });

  it('gives a non-caster no slots at any level', () => {
    expect(slots(parse({ className: 'Fighter', level1: 20 }))).toEqual(['0','0','0','0','0','0','0','0','0']);
  });
});

// ── Bug 24 (2026-12-12): parts of the character were not exported ─────────────
// Companions, pact slots, sorcery points, Innate Sorcery, Metamagic, item
// pictures, the unidentified mark and the weapon-to-attack link were lost by an
// export and an "Update it" import.
describe('characterToXML — every part of the character (v417)', () => {
  const data = {
    name: 'Vex', class: 'Sorcerer',
    'pact-slots-total': '2', 'pact-slots-used': '1', 'pact-slot-level': '3',
    'sorc-points': '5', 'sorc-used': '2', 'mm-quickened': true, 'innate-rounds': '7',
    _companions: JSON.stringify([{ id: 'c1', name: 'Imp' }]),
    _weapons: JSON.stringify([['Dagger', '+5', '1d4+3', '', 7]]),
  };
  const xml = load({ items: [{ id: 7, name: 'Dagger', itemType: 'weapon', imageUrl: '/uploads/dagger.png', unidentified: true, unidName: 'Odd blade' }] })(data);
  const extra = JSON.parse(/<rpgplay_data><!\[CDATA\[([\s\S]*?)\]\]><\/rpgplay_data>/.exec(xml)[1]);

  it('carries every other field of the sheet in <rpgplay_data>', () => {
    expect(extra).toMatchObject({
      'pact-slots-total': '2', 'pact-slots-used': '1', 'sorc-points': '5', 'sorc-used': '2',
      'mm-quickened': true, 'innate-rounds': '7', _companions: data._companions,
    });
    // The lists with tags of their own are not written twice.
    expect(extra._weapons).toBeUndefined();
  });

  it('keeps an item\'s picture and unidentified mark', () => {
    const m = /<item extra="([^"]*)"/.exec(xml);
    const fields = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    expect(fields).toEqual({ imageUrl: '/uploads/dagger.png', unidentified: true, unidName: 'Odd blade' });
  });

  it('keeps the link between an attack row and its weapon', () => {
    expect(xml).toContain('<weapon item="7"><name>Dagger</name>');
  });
});

// The importer needs DOMParser, which node lacks: a tiny stand-in document
// answers only the selectors these tests reach.
describe('xmlToCharacterData — reads them back (v417)', () => {
  function fakeEl({ attrs = {}, kids = {}, text = '' } = {}) {
    return {
      textContent: text,
      getAttribute: (a) => (a in attrs ? String(attrs[a]) : null),
      hasAttribute: (a) => a in attrs,
      querySelector: (s) => (kids[s] ? { textContent: kids[s] } : null),
    };
  }
  function importWith({ name = 'Vex', extra, items = [], weapons = [] }) {
    const doc = {
      querySelector: (s) => {
        if (s === 'info > name') return { textContent: name };
        if (s === 'character > rpgplay_data') return extra ? { textContent: JSON.stringify(extra) } : null;
        return null;
      },
      querySelectorAll: (s) => (s === 'items > item' ? items : s === 'weapons > weapon' ? weapons : []),
    };
    const IMPORT_SRC = extractFunction(CHAR_SRC, 'xmlToCharacterData');
    const ctx = createContext({
      DOMParser: function () { this.parseFromString = () => doc; },
      parseCreatorFormat: () => ({}),
      JSON, String, Object, Array, Number, Math, Date, parseInt,
    });
    runInContext(ESC_SRC, ctx);
    runInContext(SPELL_SRC, ctx);
    runInContext(IMPORT_SRC, ctx);
    return ctx.xmlToCharacterData('<character/>');
  }

  it('fills the fields the tags do not carry, and the tags win', () => {
    const d = importWith({ name: 'Vex the Bold', extra: { name: 'Vex', 'sorc-points': '5', _companions: '[{"id":"c1"}]' } });
    expect(d['sorc-points']).toBe('5');
    expect(d._companions).toBe('[{"id":"c1"}]');
    expect(d.name).toBe('Vex the Bold');
  });

  it('reads an item\'s extra fields, and the weapon link', () => {
    const d = importWith({
      items: [fakeEl({ attrs: { id: 7, type: 'weapon', extra: JSON.stringify({ imageUrl: '/u/d.png', unidentified: true, name: 'ignored' }) }, kids: { name: 'Dagger' } })],
      weapons: [fakeEl({ attrs: { item: 7 }, kids: { name: 'Dagger', attack: '+5', damage: '1d4', notes: '' } })],
    });
    const item = JSON.parse(d._items)[0];
    expect(item).toMatchObject({ id: 7, name: 'Dagger', imageUrl: '/u/d.png', unidentified: true });
    expect(JSON.parse(d._weapons)).toEqual([['Dagger', '+5', '1d4', '', 7]]);
  });

  it('reads an older file without <rpgplay_data> as before', () => {
    const d = importWith({});
    expect(d['sorc-points']).toBeUndefined();
  });
});
