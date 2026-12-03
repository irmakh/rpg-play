// Written by Irmak Hakman — 2026-12-03 18:22
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Unit tests for the pure half of js/lib/translate.js — what decides which
 * text is sent to the browser's translator and how its spacing survives.
 *
 * Only the slice above the "On the page" marker is run; the rest needs a
 * browser with the Translator API.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/lib/translate.js'), 'utf-8');
const MARK = '// ── On the page';
if (!SRC.includes(MARK)) throw new Error('translate.js: "On the page" marker not found');

const ctx = createContext({ console });
runInContext(SRC.slice(0, SRC.indexOf(MARK))
  + '\n;globalThis.__t = { xlWorthTranslating, xlSplitSpace, xlLineParts, xlLooksTurkish, XL_LANGS };', ctx);
const T = ctx.__t;

describe('xlWorthTranslating', () => {
  it('sends sentences and words', () => {
    expect(T.xlWorthTranslating('The dragon breathes fire.')).toBe(true);
    expect(T.xlWorthTranslating('Multiattack')).toBe(true);
    expect(T.xlWorthTranslating('30 ft.')).toBe(true);
    expect(T.xlWorthTranslating('1/day')).toBe(true);
  });

  it('keeps numbers, dice and modifiers as they are', () => {
    for (const s of ['12', '+5', '2d6+3', '(1d8 + 2)', '–', '10 × 2', '  ', '']) {
      expect(T.xlWorthTranslating(s), s).toBe(false);
    }
  });

  it('keeps stat abbreviations', () => {
    for (const s of ['STR', 'DEX', 'AC', 'HP', 'DC', 'CR', 'DC:']) {
      expect(T.xlWorthTranslating(s), s).toBe(false);
    }
  });

  it('skips single letters', () => {
    expect(T.xlWorthTranslating('a')).toBe(false);
    expect(T.xlWorthTranslating(' x ')).toBe(false);
  });
});

describe('xlSplitSpace', () => {
  it('separates the words from the spacing around them', () => {
    expect([...T.xlSplitSpace('  hit points\n')]).toEqual(['  ', 'hit points', '\n']);
    expect([...T.xlSplitSpace('word')]).toEqual(['', 'word', '']);
  });

  it('keeps line breaks inside the text', () => {
    expect([...T.xlSplitSpace('one\ntwo ')]).toEqual(['', 'one\ntwo', ' ']);
  });

  it('reassembles to the original', () => {
    for (const s of [' a b ', '\n\nx', 'y\t', '']) expect(T.xlSplitSpace(s).join('')).toBe(s);
  });
});

describe('xlLooksTurkish', () => {
  it('spots Turkish letters', () => {
    expect(T.xlLooksTurkish('Ejderha ateş püskürtüyor')).toBe(true);
    expect(T.xlLooksTurkish('IŞIK')).toBe(true);
  });

  it('lets English through', () => {
    expect(T.xlLooksTurkish('The dragon breathes fire')).toBe(false);
    expect(T.xlLooksTurkish('')).toBe(false);
  });
});

describe('XL_LANGS', () => {
  it('offers Turkish', () => {
    expect(T.XL_LANGS.tr.name).toBe('Türkçe');
  });
});

describe('xlLineParts', () => {
  const text = 'Recommended party level: 3\n\nSpring, 1492 DR.\nChoices:\n- Talk to him\n    Success: it works\n';

  it('gives back the input exactly when joined', () => {
    expect(T.xlLineParts(text).map(p => p.text).join('')).toBe(text);
  });

  it('sends each line on its own and never a line break', () => {
    const sent = T.xlLineParts(text).filter(p => p.send).map(p => p.core);
    expect(sent).toEqual(['Recommended party level: 3', 'Spring, 1492 DR.', 'Choices:', '- Talk to him', 'Success: it works']);
  });

  it('keeps the indentation in front of a line', () => {
    const p = T.xlLineParts('    Success: it works').find(x => x.send);
    expect(p.lead).toBe('    ');
  });

  it('handles Windows line breaks and lines that are only numbers', () => {
    const parts = T.xlLineParts('One line\r\n12\r\nTwo line');
    expect(parts.map(p => p.text).join('')).toBe('One line\r\n12\r\nTwo line');
    expect(parts.filter(p => p.send).map(p => p.core)).toEqual(['One line', 'Two line']);
  });
});
