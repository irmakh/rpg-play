// Written by Irmak Hakman — 2026-12-07 00:55
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Unit tests for the pure half of js/lib/turn-alert.js: the condition
 * reminders shown in the "Your turn" banner, and the background-tab title.
 * The list of conditions comes from the real js/lib/dnd-data.js, so a
 * condition added there without a reminder fails here.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = p => readFileSync(resolve(__dirname, '../../public', p), 'utf-8');

const SRC = read('js/lib/turn-alert.js');
const MARK = '// ── On the page';
if (!SRC.includes(MARK)) throw new Error('turn-alert.js: "On the page" marker not found');

const ctx = createContext({ console });
runInContext(read('js/lib/dnd-data.js') + '\n;globalThis.__conds = CONDITIONS;', ctx);
runInContext(SRC.slice(0, SRC.indexOf(MARK))
  + '\n;globalThis.__t = { COND_REMINDERS, turnCondItems, turnRoundsLabel, turnFlashTitle, turnCondChipsHTML };', ctx);
const T = ctx.__t;

describe('COND_REMINDERS', () => {
  it('has a short and a fuller reminder for every condition the table tracks', () => {
    for (const c of ctx.__conds) {
      const r = T.COND_REMINDERS[c];
      expect(r, c).toBeTruthy();
      expect(r[0].length, c).toBeGreaterThan(5);
      expect(r[1].length, c).toBeGreaterThanOrEqual(r[0].length);
    }
  });
});

describe('turnCondItems', () => {
  it('lists conditions in order with their reminder and rounds', () => {
    const items = T.turnCondItems(['Poisoned', 'Prone'], { Poisoned: { rounds: 2 } });
    expect(items.map(i => i.name)).toEqual(['Poisoned', 'Prone']);
    expect(items[0].rounds).toBe(2);
    expect(items[1].rounds).toBe(0);
    expect(items[0].short).toBe(T.COND_REMINDERS.Poisoned[0]);
  });

  it('keeps a condition it has no reminder for, with empty text', () => {
    const [it0] = T.turnCondItems(['Hexed'], {});
    expect(it0).toMatchObject({ name: 'Hexed', short: '', long: '', rounds: 0 });
  });

  it('copes with missing or broken input', () => {
    expect(T.turnCondItems(null, null)).toEqual([]);
    expect(T.turnCondItems(['', 5, 'Prone'], 'x').map(i => i.name)).toEqual(['Prone']);
    expect(T.turnCondItems(['Prone'], { Prone: { rounds: 'abc' } })[0].rounds).toBe(0);
  });
});

describe('labels', () => {
  it('says round or rounds, or nothing', () => {
    expect(T.turnRoundsLabel(1)).toBe('1 round');
    expect(T.turnRoundsLabel(3)).toBe('3 rounds');
    expect(T.turnRoundsLabel(0)).toBe('');
  });

  it('builds the background-tab title', () => {
    expect(T.turnFlashTitle('Mira')).toBe('⚔️ Your turn, Mira');
    expect(T.turnFlashTitle('')).toBe('⚔️ Your turn');
  });
});

describe('turnCondChipsHTML (v396)', () => {
  const items = () => T.turnCondItems(['Poisoned', 'Prone'], { Poisoned: { rounds: 2 } });

  it('is empty without conditions', () => {
    expect(T.turnCondChipsHTML([])).toBe('');
    expect(T.turnCondChipsHTML(null)).toBe('');
  });

  it('makes one chip per condition, with the short name and the rounds left', () => {
    const html = T.turnCondChipsHTML(items(), { Poisoned: 'PSN', Prone: 'PRN' });
    expect((html.match(/class="tb-chip"/g) || []).length).toBe(2);
    expect(html).toContain('>PSN 2</button>');
    expect(html).toContain('>PRN</button>');
    expect(html).toContain('2 rounds');
  });

  it('falls back to the first three letters', () => {
    expect(T.turnCondChipsHTML(items())).toContain('>POI 2</button>');
  });

  it('puts the reminder in the pop-up', () => {
    const html = T.turnCondChipsHTML(items());
    expect(html).toContain('class="tb-pop"');
    expect(html).toContain(T.COND_REMINDERS.Prone[1].slice(0, 20).replace(/'/g, '&#39;').slice(0, 10));
  });
});
