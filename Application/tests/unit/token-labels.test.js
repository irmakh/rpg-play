// Written by Irmak Hakman — 2026-12-06 21:15
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * public/js/lib/token-labels.js: where token names go on a crowded map (v393).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import vm from 'vm';

const src = fs.readFileSync(path.resolve(__dirname, '../../public/js/lib/token-labels.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(src + '\n;globalThis.__t = { layoutTokenLabels, tokenLabelRect, TOKEN_LABEL_MODES };', ctx);
const { layoutTokenLabels, tokenLabelRect, TOKEN_LABEL_MODES } = ctx.__t;

// A 50px grid: token squares are 46px, 2px in from the cell edge.
const CS = 50;
function tok(id, gx, gy, opts = {}) {
  const box = { x: gx * CS + 2, y: gy * CS + 2, w: 46, h: 46 };
  return {
    id, box, gap: 8, pinned: !!opts.pinned,
    full: opts.full || { w: 90, h: 24 },
    compact: opts.compact || { w: 46, h: 12 },
  };
}
const obstaclesOf = items => items.map(i => ({ id: i.id, x: i.box.x, y: i.box.y, w: i.box.w, h: i.box.h + 6 }));
const run = (items, mode = 'auto') => layoutTokenLabels(items, obstaclesOf(items), mode);

describe('tokenLabelRect', () => {
  const b = { x: 100, y: 100, w: 46, h: 46 };
  it('puts a label centred under the token, past the gap', () => {
    expect(tokenLabelRect(b, { w: 60, h: 12 }, 'below', 8)).toEqual({ x: 93, y: 154, w: 60, h: 12 });
  });
  it('puts it above, right or left', () => {
    expect(tokenLabelRect(b, { w: 60, h: 12 }, 'above', 8)).toEqual({ x: 93, y: 86, w: 60, h: 12 });
    expect(tokenLabelRect(b, { w: 60, h: 12 }, 'right', 8)).toEqual({ x: 148, y: 117, w: 60, h: 12 });
    expect(tokenLabelRect(b, { w: 60, h: 12 }, 'left', 8)).toEqual({ x: 38, y: 117, w: 60, h: 12 });
  });
});

describe('layoutTokenLabels', () => {
  it('knows the three modes', () => {
    expect(Array.from(TOKEN_LABEL_MODES)).toEqual(['auto', 'always', 'hover']);
  });

  it('shows a lone token\'s name in full, below', () => {
    expect(run([tok('a', 2, 2)])).toEqual({ a: { show: 'full', side: 'below' } });
  });

  it('squeezes a name that would cover the token next to the square below', () => {
    // b sits diagonally below-right: the 90px full label reaches it, a 46px one does not.
    const out = run([tok('a', 2, 2), tok('b', 3, 3)]);
    expect(out.a).toEqual({ show: 'compact', side: 'below' });
  });

  it('moves a name above when a token stands right below', () => {
    const out = run([tok('a', 2, 2), tok('b', 2, 3)]);
    expect(out.a).toEqual({ show: 'compact', side: 'above' });
  });

  it('hides a name with no free side, keeping it off every other token', () => {
    const items = [tok('m', 2, 2), tok('n', 2, 1), tok('s', 2, 3), tok('e', 3, 2), tok('w', 1, 2)];
    expect(run(items).m).toEqual({ show: 'none', side: 'below' });
  });

  it('never puts two labels on top of each other', () => {
    // Side by side: the first takes the space below in full, so the second's
    // full label would overlap it and must squeeze.
    const out = run([tok('a', 2, 2), tok('b', 3, 2)]);
    expect(out.a).toEqual({ show: 'full', side: 'below' });
    expect(out.b.show).not.toBe('full');
  });

  it('always shows a pinned name in full, whatever it covers', () => {
    const items = [tok('m', 2, 2, { pinned: true }), tok('s', 2, 3)];
    expect(run(items).m).toEqual({ show: 'full', side: 'below' });
  });

  it('places pinned labels first, so the others make room for them', () => {
    // b comes first in the list, but a is pinned and claims the space.
    const items = [tok('b', 3, 2), tok('a', 2, 2, { pinned: true })];
    const out = run(items);
    expect(out.a).toEqual({ show: 'full', side: 'below' });
    expect(out.b.show).not.toBe('full');
  });

  it('"always" shows every name in full, as before', () => {
    const out = run([tok('a', 2, 2), tok('b', 2, 3)], 'always');
    expect(out).toEqual({ a: { show: 'full', side: 'below' }, b: { show: 'full', side: 'below' } });
  });

  it('"hover" hides every name but the pinned ones', () => {
    const out = run([tok('a', 2, 2, { pinned: true }), tok('b', 6, 6)], 'hover');
    expect(out).toEqual({ a: { show: 'full', side: 'below' }, b: { show: 'none', side: 'below' } });
  });

  it('treats an unknown mode as auto', () => {
    expect(run([tok('a', 2, 2), tok('b', 2, 3)], 'bogus').a.side).toBe('above');
  });

  it('ignores a token that is not an obstacle (a monster under fog, for a player)', () => {
    const items = [tok('a', 2, 2), tok('b', 2, 3)];
    const out = layoutTokenLabels(items, obstaclesOf(items).filter(o => o.id !== 'b'), 'auto');
    expect(out.a).toEqual({ show: 'full', side: 'below' });
  });

  it('copes with empty input', () => {
    expect(layoutTokenLabels([], [], 'auto')).toEqual({});
    expect(layoutTokenLabels(null, null)).toEqual({});
  });
});
