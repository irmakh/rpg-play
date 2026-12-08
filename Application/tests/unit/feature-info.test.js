// Written by Irmak Hakman — 2026-12-08 19:25
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The pure half of js/lib/feature-info.js: how a sheet's Class Features,
 * Feats and Species Traits text becomes chips. The Feats reading is the
 * Character Creator's (its public/js/lib/feattext.js and featLines()), so
 * these cases follow the user's own format from there.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/lib/feature-info.js'), 'utf-8');
const MARK = '// ── On the page';
if (!SRC.includes(MARK)) throw new Error('feature-info.js: "On the page" marker not found');

const ctx = createContext({ console });
runInContext(SRC.slice(0, SRC.indexOf(MARK))
  + '\n;globalThis.__f = { ftFeatItems, ftLineItems, ftItems, ftRequest, ftChipsHTML, ftFeatName, ftParseFeatText };', ctx);
const F = ctx.__f;
const plain = v => JSON.parse(JSON.stringify(v));

describe('ftFeatItems: the Feats text', () => {
  it("reads the Character Creator's lines: Name (where it came from)", () => {
    const items = plain(F.ftFeatItems('Magic Initiate (Wizard) ✔\nAlert (Background)\nTough (Level 4)'));
    expect(items.map(i => i.text)).toEqual(['Magic Initiate', 'Alert', 'Tough']);
    expect(items.map(i => i.label)).toEqual(['Magic Initiate (Wizard) ✔', 'Alert (Background)', 'Tough (Level 4)']);
  });

  it("reads the dashed format: homemade feats carry their description", () => {
    const text = [
      'Alert',
      'Lucky Charm*homemade',
      '-----------',
      'Prerequisite: Level 4+',
      'Once per day you may reroll a d20.',
      '-----------',
      'Tough',
    ].join('\n');
    const items = plain(F.ftFeatItems(text));
    expect(items.map(i => i.text)).toEqual(['Alert', 'Lucky Charm', 'Tough']);
    expect(items[1]).toEqual({ text: 'Lucky Charm', label: 'Lucky Charm', homemade: true,
      description: 'Prerequisite: Level 4+\nOnce per day you may reroll a d20.' });
    expect(items[0].homemade).toBe(false);
  });

  it('description written without opening dashes still belongs to the feat above', () => {
    const items = plain(F.ftFeatItems('Sharp Eye*homemade\nYou notice hidden doors more easily.\n-----------\nAlert'));
    expect(items.map(i => i.text)).toEqual(['Sharp Eye', 'Alert']);
    expect(items[0].description).toBe('You notice hidden doors more easily.');
  });

  it('splits a comma list only when the line has no colon', () => {
    expect(plain(F.ftFeatItems('Alert, Tough, Lucky')).map(i => i.text)).toEqual(['Alert', 'Tough', 'Lucky']);
    expect(plain(F.ftFeatItems('Tough: +2 HP per level, more at higher levels')).map(i => i.text)).toEqual(['Tough']);
  });

  it('a sentence line under a name is its description, not a chip', () => {
    const items = plain(F.ftFeatItems('Alert\nYou gain a bonus to initiative and cannot be surprised.'));
    expect(items).toHaveLength(1);
    expect(items[0].description).toMatch(/^You gain/);
  });

  it('copes with nothing', () => {
    expect(plain(F.ftFeatItems(''))).toEqual([]);
    expect(plain(F.ftFeatItems(null))).toEqual([]);
  });
});

describe('ftLineItems: Class Features and Species Traits', () => {
  it("keeps the Character Creator's feature lines whole", () => {
    const items = plain(F.ftLineItems('Spellcasting (Max level 6; 1/Long Rest)\nWeapon Mastery: Longsword (Sap), Handaxe (Vex)'));
    expect(items.map(i => i.text)).toEqual(['Spellcasting (Max level 6; 1/Long Rest)', 'Weapon Mastery: Longsword (Sap), Handaxe (Vex)']);
  });

  it('turns "Species traits: A, B" into one chip per trait', () => {
    expect(plain(F.ftLineItems('Species traits: Resourceful, Skillful, Versatile\nArcane Recovery')).map(i => i.text))
      .toEqual(['Resourceful', 'Skillful', 'Versatile', 'Arcane Recovery']);
  });

  it('drops bullets and blank lines; splits a plain comma list', () => {
    expect(plain(F.ftLineItems('• Darkvision\n\n- Fey Ancestry, Trance')).map(i => i.text)).toEqual(['Darkvision', 'Fey Ancestry', 'Trance']);
  });
});

describe('ftRequest', () => {
  it('sends the names and the character facts', () => {
    const req = plain(F.ftRequest({ class: 'Wizard', subclass: 'Illusionist', species: 'Human', level: '6',
      features: 'Arcane Recovery', feats: 'Alert (Background)', traits: '' }));
    expect(req).toEqual({ className: 'Wizard', subclass: 'Illusionist', species: 'Human', level: 6,
      cards: { features: ['Arcane Recovery'], feats: ['Alert'], traits: [] } });
  });
});

describe('ftChipsHTML', () => {
  const items = [
    { text: 'Alert', label: 'Alert (Background)' },
    { text: 'Lucky Charm', label: 'Lucky Charm', homemade: true, description: 'Reroll <one> d20.' },
    { text: 'Mystery', label: 'Mystery' },
  ];

  it('a book match opens the book; a homemade feat opens its own text; the rest is plain', () => {
    const html = F.ftChipsHTML(items, [{ id: 'cf-1', name: 'Alert' }, { id: 'cf-2', name: 'Lucky Charm' }, { id: null }]);
    expect(html).toContain('data-lk="feature" data-lk-id="cf-1"');
    expect(html).toContain('>Alert (Background)</button>');
    expect(html).not.toContain('cf-2');                                    // homemade wins over a same-named book feat
    expect(html).toContain('data-lk="card">Lucky Charm</button><span class="lk-card-detail" hidden>');
    expect(html).toContain('Reroll &lt;one&gt; d20.');                    // escaped
    expect(html).toContain('<span class="ft-chip">Mystery</span>');
  });

  it('before the answer: plain chips, described feats already open', () => {
    const html = F.ftChipsHTML(items, null);
    expect(html).not.toContain('data-lk="feature"');
    expect(html).toContain('data-lk="card"');
  });

  it('escapes labels and shows the empty text', () => {
    expect(F.ftChipsHTML([{ text: '<b>x</b>' }], null)).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(F.ftChipsHTML([], null, 'Nothing yet.')).toBe('<span class="ft-empty">Nothing yet.</span>');
  });
});
