// Written by Irmak Hakman — 2026-12-03 21:00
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
  + '\n;globalThis.__t = { COND_REMINDERS, turnCondItems, turnRoundsLabel, turnFlashTitle };', ctx);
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
