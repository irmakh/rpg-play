// Written by Irmak Hakman — 2026-12-12 03:42
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// v408: every DM page has one name. The menu bar's name is the one; the tile on
// the DM page and the browser tab title have to say the same.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const read = f => readFileSync(new URL('../../public/' + f, import.meta.url), 'utf8');
const nav = read('js/lib/dm-nav.js');
const PAGES = [...nav.matchAll(/\['\/([\w-]+\.html)', '([^']+)'\]/g)].map(m => [m[1], m[2]]);
const dm = read('dm.html');

describe('page names', () => {
  it('finds the menu', () => expect(PAGES.length).toBe(14));

  // "DM" and "Characters" open pages titled for what they show (the DM Panel,
  // one character's sheet), so only their tiles are compared.
  it.each(PAGES.filter(([f]) => !['dm.html', 'index.html'].includes(f)))('%s: the browser tab says "%s"', (file, name) => {
    expect(read(file).match(/<title>([^<]*)<\/title>/)[1]).toMatch(new RegExp('^' + name));
  });

  it.each(PAGES.filter(([f]) => new RegExp('href="/?' + f + '" class="nav-link"').test(dm)))('%s: the DM page tile says "%s"', (file, name) => {
    const tile = dm.slice(dm.search(new RegExp('href="/?' + file + '" class="nav-link"')));
    expect(tile.match(/nav-title">([^<]*)</)[1]).toBe(name);
  });
});
