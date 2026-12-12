// Written by Irmak Hakman — 2026-12-12 16:42
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Unit tests for table-utils.js pure / near-pure functions.
 *
 * table-utils.js is a classic browser script (no ESM exports, uses global
 * variables). We load it into a Node vm context so we test the real
 * production code — not a copy — with controlled global state injected.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(
  resolve(__dirname, '../../public/js/table/table-utils.js'),
  'utf-8'
);

// Run the script in a fresh vm context with the given globals injected.
// Returns an object whose keys are the function names defined in the script.
function load({ masterPw = '', tokens = [], initData = { entries: [], currentId: null } } = {}) {
  // Minimal DOM stubs — only what the script accesses at define time (none),
  // plus what showToast/showConfirm touch at call time (we don't call those here).
  const ctx = createContext({
    masterPw,
    tokens,
    initData,
    // getActiveTurnTokenId() resolves the active entry then finds its token via
    // _findInitToken (defined in table-realtime.js). Inject a faithful copy so the
    // unit test exercises the real resolution path. It closes over the same `tokens`.
    _findInitToken: (e) =>
      tokens.find(t => t.initiativeId === e.id)
      || (e.charId ? tokens.find(t => t.linkedId === e.charId && t.type !== 'monster') : null)
      || (!e.monsterId ? tokens.find(t => t.name === e.name && t.type !== 'monster') : null)
      || null,
    document: {
      getElementById: () => ({
        style: {}, textContent: '', display: '',
        addEventListener: () => {}, removeEventListener: () => {},
      }),
    },
    clearTimeout: () => {},
    setTimeout: () => 0,
    console,
  });
  runInContext(SRC, ctx);
  return {
    parseConditions:      ctx.parseConditions,
    initials:             ctx.initials,
    tokDisplayName:       ctx.tokDisplayName,
    tokenRingColor:       ctx.tokenRingColor,
    hpBarColor:           ctx.hpBarColor,
    tokenLabelMetrics:    ctx.tokenLabelMetrics,
    mapTextPx:            ctx.mapTextPx,
    dragDistanceLabel:    ctx.dragDistanceLabel,
    getActiveTurnTokenId: ctx.getActiveTurnTokenId,
    isDM:                 ctx.isDM,
  };
}

// ── parseConditions ───────────────────────────────────────────────────────────
describe('parseConditions', () => {
  const { parseConditions } = load();

  it('returns [] for null', () => {
    expect(parseConditions(null)).toEqual([]);
  });

  it('returns [] for undefined', () => {
    expect(parseConditions(undefined)).toEqual([]);
  });

  it('returns [] for empty string', () => {
    expect(parseConditions('')).toEqual([]);
  });

  it('passes an array through unchanged', () => {
    const arr = ['poisoned', 'stunned'];
    expect(parseConditions(arr)).toBe(arr);
  });

  it('parses a valid JSON array string', () => {
    expect(parseConditions('["poisoned","blinded"]')).toEqual(['poisoned', 'blinded']);
  });

  it('parses an empty JSON array string', () => {
    expect(parseConditions('[]')).toEqual([]);
  });

  it('returns [] for malformed JSON', () => {
    expect(parseConditions('{not valid')).toEqual([]);
  });

  it('returns [] for a plain non-JSON string', () => {
    expect(parseConditions('poisoned')).toEqual([]);
  });
});

// ── initials ──────────────────────────────────────────────────────────────────
describe('initials', () => {
  const { initials } = load();

  it('returns first 4 chars for a single short word', () => {
    expect(initials('Aria')).toBe('Aria');
  });

  it('caps single word at 4 characters', () => {
    expect(initials('Thoradin')).toBe('Thor');
  });

  it('returns first 3 chars of the first word for multi-word names', () => {
    expect(initials('Aria Swiftfoot')).toBe('Ari');
  });

  it('returns first 3 chars for three-word names', () => {
    expect(initials('Aria the Swift')).toBe('Ari');
  });

  it('handles leading/trailing spaces', () => {
    expect(initials('  Aria  ')).toBe('Aria');
  });

  it('returns ? for empty string', () => {
    expect(initials('')).toBe('?');
  });

  it('returns ? for null', () => {
    expect(initials(null)).toBe('?');
  });

  it('handles a single 1-character name', () => {
    expect(initials('A')).toBe('A');
  });
});

// ── isDM ──────────────────────────────────────────────────────────────────────
describe('isDM', () => {
  it('returns true when masterPw is set', () => {
    const { isDM } = load({ masterPw: 'secret' });
    expect(isDM()).toBe(true);
  });

  it('returns false when masterPw is empty string', () => {
    const { isDM } = load({ masterPw: '' });
    expect(isDM()).toBe(false);
  });
});

// ── tokDisplayName ────────────────────────────────────────────────────────────
describe('tokDisplayName', () => {
  describe('as DM (masterPw set)', () => {
    const { tokDisplayName } = load({ masterPw: 'secret' });

    it('returns the identifier (label) for a monster — full name shows only in the right-panel sheet', () => {
      // Monsters are always masked on the token display, even for the DM; the full
      // type/name is revealed in the right-panel character sheet, not here.
      expect(tokDisplayName({ type: 'monster', name: 'Goblin A3', label: 'A3' })).toBe('A3');
    });

    it('returns full name for a character', () => {
      expect(tokDisplayName({ type: 'character', name: 'Aria Swiftfoot' })).toBe('Aria Swiftfoot');
    });

    it('returns full name for an NPC', () => {
      expect(tokDisplayName({ type: 'npc', name: 'Innkeeper Bob' })).toBe('Innkeeper Bob');
    });
  });

  describe('as player (no masterPw)', () => {
    const { tokDisplayName } = load({ masterPw: '' });

    it('returns the label for a monster that has a label', () => {
      expect(tokDisplayName({ type: 'monster', name: 'Goblin A3', label: 'A3' })).toBe('A3');
    });

    // Bug 14 (v416): the last word of the name gave away "Dragon".
    it('shows "Creature" for a monster with no label, never part of its name', () => {
      expect(tokDisplayName({ type: 'monster', name: 'Goblin A3', label: '' })).toBe('Creature');
      expect(tokDisplayName({ type: 'monster', name: 'Orc Brute B1' })).toBe('Creature');
    });

    it('takes "Creature N" from the initiative row the server masked', () => {
      const { tokDisplayName: shown } = load({ masterPw: '', initData: {
        entries: [{ id: 'e1', name: 'Creature 2', monsterId: 'm1', masked: true }], currentId: null } });
      expect(shown({ type: 'monster', name: 'Adult Red Dragon', initiativeId: 'e1' })).toBe('Creature 2');
    });

    it('returns the full name for a character', () => {
      expect(tokDisplayName({ type: 'character', name: 'Aria Swiftfoot' })).toBe('Aria Swiftfoot');
    });

    it('returns the full name for an NPC', () => {
      expect(tokDisplayName({ type: 'npc', name: 'Innkeeper Bob' })).toBe('Innkeeper Bob');
    });

    it('handles a monster with a single-word name and no label', () => {
      expect(tokDisplayName({ type: 'monster', name: 'Dragon' })).toBe('Creature');
    });
  });
});

// ── dragDistanceLabel ─────────────────────────────────────────────────────────
describe('dragDistanceLabel says how far a dragged token has gone', () => {
  const { dragDistanceLabel } = load();

  it('counts the turn\'s movement down during a fight', () => {
    expect(dragDistanceLabel(10, 30, 30, false)).toEqual({ text: '10ft  (20ft left)', tone: 'ok' });
    expect(dragDistanceLabel(30, 30, 30, false)).toEqual({ text: '30ft  (0ft left)', tone: 'ok' });
  });

  it('turns red once the turn\'s movement is overspent', () => {
    expect(dragDistanceLabel(25, 30, 15, false)).toEqual({ text: '25ft  (10ft over)', tone: 'over' });
  });

  it('shows the plain distance outside a fight', () => {
    expect(dragDistanceLabel(20, 30, Infinity, true)).toEqual({ text: '20 ft', tone: 'ok' });
  });

  it('only warns, never blocks, past the creature\'s speed outside a fight', () => {
    expect(dragDistanceLabel(30, 30, Infinity, true).tone).toBe('ok');
    expect(dragDistanceLabel(35, 30, Infinity, true).tone).toBe('warn');
  });

  it('assumes 30 ft when the token has no speed', () => {
    expect(dragDistanceLabel(35, 0, Infinity, true).tone).toBe('warn');
  });
});

// ── tokenLabelMetrics ─────────────────────────────────────────────────────────
describe('tokenLabelMetrics sizes a token label from the grid', () => {
  const { tokenLabelMetrics } = load();

  it('leaves a default 50px grid exactly as it was (9px name, 4px bar)', () => {
    expect(tokenLabelMetrics(50, 1)).toEqual({ font: 9, bar: 4 });
  });

  it('never goes below the old size on a small grid', () => {
    expect(tokenLabelMetrics(30, 1)).toEqual({ font: 9, bar: 4 });
  });

  it('grows the name in step with the cell size', () => {
    expect(tokenLabelMetrics(100, 1).font).toBe(18);
    expect(tokenLabelMetrics(150, 1).font).toBe(27);
  });

  it('grows a larger creature\'s name, but slower than the token', () => {
    const one = tokenLabelMetrics(50, 1).font;
    const four = tokenLabelMetrics(50, 4).font;
    expect(four).toBe(18);
    expect(four).toBeLessThan(one * 4);
  });

  it('caps the name so a huge token on a huge grid stays sane', () => {
    expect(tokenLabelMetrics(150, 4).font).toBe(40);
  });

  it('falls back to defaults for missing or bad input', () => {
    expect(tokenLabelMetrics(undefined, undefined)).toEqual({ font: 9, bar: 4 });
    expect(tokenLabelMetrics(0, 0)).toEqual({ font: 9, bar: 4 });
  });
});

// ── tokenRingColor / hpBarColor ───────────────────────────────────────────────
// These draw to a canvas, so they must return LITERAL hex - ctx.fillStyle
// cannot take a var(). That means they hand-mirror tokens.css, and the thing
// worth protecting is not any particular colour but that the mirror stays in
// sync. Pinning the hex here broke on the last palette change and told us
// nothing; reading the tokens catches real drift on every future one.
const TOKENS_CSS = readFileSync(
  resolve(__dirname, '../../public/css/tokens.css'), 'utf-8'
);

function token(name) {
  const m = new RegExp('--' + name + ':\s*(#[0-9A-Fa-f]{6})').exec(TOKENS_CSS);
  if (!m) throw new Error('token --' + name + ' not found in tokens.css');
  return m[1].toUpperCase();
}

describe('tokenRingColor mirrors the design tokens', () => {
  const { tokenRingColor } = load();

  it('a character is NEUTRAL - the ring carries state, not the token', () => {
    expect(tokenRingColor('character').toUpperCase()).toBe(token('bone'));
  });

  it('a monster carries the damage colour', () => {
    expect(tokenRingColor('monster').toUpperCase()).toBe(token('blood'));
  });

  it('an npc carries the accent', () => {
    expect(tokenRingColor('npc').toUpperCase()).toBe(token('arc'));
  });

  it('an unknown type falls back to the dim ink', () => {
    expect(tokenRingColor('custom').toUpperCase()).toBe(token('ash-dim'));
    expect(tokenRingColor(undefined).toUpperCase()).toBe(token('ash-dim'));
  });
});

describe('hpBarColor mirrors the design tokens, and steps at the right points', () => {
  const { hpBarColor } = load();

  it('healthy at and above half', () => {
    expect(hpBarColor(1.0).toUpperCase()).toBe(token('verdigris'));
    expect(hpBarColor(0.5).toUpperCase()).toBe(token('verdigris'));
  });

  // Green, then yellow, then red: the middle step used to be a second red,
  // so a bar went straight from green to red at half.
  it('hurt below half, down to a quarter, is the amber accent', () => {
    expect(hpBarColor(0.49).toUpperCase()).toBe(token('arc'));
    expect(hpBarColor(0.25).toUpperCase()).toBe(token('arc'));
  });

  it('critical below a quarter, and never past it', () => {
    expect(hpBarColor(0.24).toUpperCase()).toBe(token('blood'));
    expect(hpBarColor(0).toUpperCase()).toBe(token('blood'));
    expect(hpBarColor(-0.1).toUpperCase()).toBe(token('blood'));
  });

  it('the three steps are distinct colours', () => {
    const set = new Set([hpBarColor(1), hpBarColor(0.3), hpBarColor(0.1)]);
    expect(set.size).toBe(3);
  });
});

// ── getActiveTurnTokenId ──────────────────────────────────────────────────────
describe('getActiveTurnTokenId', () => {
  it('returns null when currentId is null', () => {
    const { getActiveTurnTokenId } = load({
      initData: { entries: [], currentId: null },
      tokens: [{ id: 'tok-1', initiativeId: 'init-1' }],
    });
    expect(getActiveTurnTokenId()).toBeNull();
  });

  it('returns null when currentId is empty string', () => {
    const { getActiveTurnTokenId } = load({
      initData: { entries: [], currentId: '' },
      tokens: [{ id: 'tok-1', initiativeId: 'init-1' }],
    });
    expect(getActiveTurnTokenId()).toBeNull();
  });

  it('returns the token id when a token matches currentId', () => {
    const { getActiveTurnTokenId } = load({
      // currentId points at an initiative entry; the token links to it via initiativeId.
      initData: { entries: [{ id: 'init-1', charId: '', monsterId: 'm1' }], currentId: 'init-1' },
      tokens: [
        { id: 'tok-A', initiativeId: 'init-2' },
        { id: 'tok-B', initiativeId: 'init-1' },
      ],
    });
    expect(getActiveTurnTokenId()).toBe('tok-B');
  });

  it('returns null when no token matches currentId', () => {
    const { getActiveTurnTokenId } = load({
      initData: { entries: [], currentId: 'init-99' },
      tokens: [
        { id: 'tok-A', initiativeId: 'init-1' },
        { id: 'tok-B', initiativeId: 'init-2' },
      ],
    });
    expect(getActiveTurnTokenId()).toBeNull();
  });

  it('returns null when token list is empty', () => {
    const { getActiveTurnTokenId } = load({
      initData: { entries: [], currentId: 'init-1' },
      tokens: [],
    });
    expect(getActiveTurnTokenId()).toBeNull();
  });

  it('returns first matching token when multiple tokens share the same initiativeId', () => {
    const { getActiveTurnTokenId } = load({
      initData: { entries: [{ id: 'init-1', charId: '', monsterId: 'm1' }], currentId: 'init-1' },
      tokens: [
        { id: 'tok-A', initiativeId: 'init-1' },
        { id: 'tok-B', initiativeId: 'init-1' },
      ],
    });
    expect(getActiveTurnTokenId()).toBe('tok-A');
  });
});

// ── mapTextPx ─────────────────────────────────────────────────────────────────
describe('mapTextPx sizes the distances written on the map', () => {
  const { mapTextPx } = load();

  it('is bigger than the old fixed 13px on a default grid at 100%', () => {
    expect(mapTextPx(50, 100)).toBe(18);
  });

  it('stays at least 18 screen pixels when zoomed out', () => {
    expect(mapTextPx(50, 50) * 0.5).toBeGreaterThanOrEqual(18);
  });

  it('is a third of a square on a large grid', () => {
    expect(mapTextPx(100, 100)).toBe(36);
  });

  it('caps a huge grid and falls back to defaults for bad input', () => {
    expect(mapTextPx(400, 100)).toBe(96);
    expect(mapTextPx(undefined, undefined)).toBe(18);
    expect(mapTextPx(0, 0)).toBe(18);
  });
});

// ── showToast → the one notification pop-up ──────────────────────────────────
describe('showToast', () => {
  function loadWith(extra) {
    const shown = { bar: null };
    const ctx = createContext({
      document: { getElementById: () => ({ style: {}, set textContent(v) { shown.bar = v; } }) },
      clearTimeout: () => {}, setTimeout: () => 0, console, ...extra,
    });
    runInContext(SRC, ctx);
    return { showToast: ctx.showToast, shown };
  }

  it('hands the message to the notification pop-up when there is one', () => {
    const calls = [];
    const { showToast, shown } = loadWith({ notifToast: (n) => calls.push(n) });
    showToast('Rolled DEX Save for 3 tokens.');
    showToast('Connection error.', true);
    expect(calls).toEqual([
      { kind: 'info', title: 'Rolled DEX Save for 3 tokens.' },
      { kind: 'error', title: 'Connection error.' },
    ]);
    expect(shown.bar).toBeNull();          // the old bar stayed out of it
  });

  it('falls back to the old bar on a page without notifications', () => {
    const { showToast, shown } = loadWith({});
    showToast('Saved.');
    expect(shown.bar).toBe('Saved.');
  });
});
