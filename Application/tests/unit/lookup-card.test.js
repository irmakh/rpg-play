// Written by Irmak Hakman — 2026-12-03 21:50
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Unit tests for the pure half of js/lib/lookup-card.js: how a tapped name is
 * matched to a spell or item, and how a book item's entries become text.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/lib/lookup-card.js'), 'utf-8');
const MARK = '// ── On the page';
if (!SRC.includes(MARK)) throw new Error('lookup-card.js: "On the page" marker not found');

const ctx = createContext({ console });
runInContext(SRC.slice(0, SRC.indexOf(MARK)) + '\n;globalThis.__l = { lkNormName, lkIndex, lkEntriesText };', ctx);
const L = ctx.__l;

describe('lkNormName', () => {
  it('ignores case, spacing and curly apostrophes', () => {
    expect(L.lkNormName('  Melf’s   Acid Arrow ')).toBe("melf's acid arrow");
    expect(L.lkNormName("MELF'S ACID ARROW")).toBe("melf's acid arrow");
  });

  it('drops a ritual or concentration marker and footnote stars', () => {
    expect(L.lkNormName('Detect Magic (ritual)')).toBe('detect magic');
    expect(L.lkNormName('Bless (C)')).toBe('bless');
    expect(L.lkNormName('Fireball*')).toBe('fireball');
  });

  it('keeps other brackets, which can be part of a name', () => {
    expect(L.lkNormName('Potion of Healing (greater)')).toBe('potion of healing (greater)');
  });

  it('copes with nothing', () => {
    expect(L.lkNormName(null)).toBe('');
  });
});

describe('lkIndex', () => {
  it('finds rows by any spelling of their name; the first of two wins', () => {
    const m = L.lkIndex([{ name: 'Fireball', src: 'PHB' }, { name: 'fireball', src: 'XPHB' }, { name: '' }], r => r.name);
    expect(m.get('fireball').src).toBe('PHB');
    expect(m.size).toBe(1);
  });

  it('accepts a missing list', () => {
    expect(L.lkIndex(null, r => r.name).size).toBe(0);
  });
});

describe('lkEntriesText', () => {
  it('turns strings, tags, lists and named sub-entries into paragraphs', () => {
    const t = L.lkEntriesText([
      'You regain {@dice 2d4 + 2} hit points.',
      { type: 'list', items: ['One {@item Rope|PHB}', { name: 'Two' }] },
      { type: 'entries', name: 'Curse', entries: ['It bites.'] },
    ]);
    expect(t).toBe('You regain 2d4 + 2 hit points.\n\n• One Rope\n• Two\n\nCurse.\n\nIt bites.');
  });

  it('is empty for nothing', () => {
    expect(L.lkEntriesText(undefined)).toBe('');
  });
});
