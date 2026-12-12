// Written by Irmak Hakman — 2026-12-12 05:18
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The Details panel (v412): which section shows, which buttons the strip has,
 * and that the fixed markup in table.html still carries the ids the scripts fill.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const PUB = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');
const read = rel => readFileSync(resolve(PUB, rel), 'utf-8');
const SRC = read('js/table/table-details.js');

/** A strip whose buttons exist once the script writes them, and nothing else. */
function boot(withRail = true) {
  const els = {};
  const mkEl = () => ({
    dataset: {}, attrs: {}, hidden: false, scrollTop: 50, textContent: '',
    setAttribute(k, v) { this.attrs[k] = v; },
    querySelector() { return (this.badge ||= { hidden: true, textContent: '' }); },
  });
  if (withRail) {
    const rail = mkEl();
    let html = '';
    rail.writes = 0;
    Object.defineProperty(rail, 'innerHTML', {
      get: () => html,
      set(v) {
        html = v; rail.writes++;
        for (const k of Object.keys(els)) if (k.startsWith('rp-tabbtn-')) delete els[k];
        for (const [, id] of v.matchAll(/id="(rp-tabbtn-[a-z]+)"/g)) els[id] = mkEl();
      },
    });
    els['rp-rail'] = rail;
    els['rp-body'] = mkEl();
  }
  const ctx = createContext({
    document: { getElementById: id => els[id] || null },
    esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    seen: 0,
  });
  runInContext(SRC + '\nfunction sideHandoutsMarkSeen(){ seen++; }', ctx);
  return { ctx, els };
}
const keys = els => [...els['rp-rail'].innerHTML.matchAll(/id="rp-tabbtn-([a-z]+)"/g)].map(m => m[1]);
const current = els => Object.keys(els).filter(k => els[k].attrs?.['aria-current'] === 'true');
const shown = html => [...html.matchAll(/id="rp-tab-([a-z]+)" class="rp-tab-pane">/g)].map(m => m[1]);

const SHEET = ['attack', 'spells', 'rolls', 'items', 'features', 'handouts'].map(key => ({ key, html: `<p>${key}</p>` }));

describe('Details panel sections', () => {
  let ctx, els;
  beforeEach(() => { ({ ctx, els } = boot()); });

  it('opens on Attack and shows one section at a time', () => {
    const html = ctx.sidePanes(SHEET);
    expect(keys(els)).toEqual(SHEET.map(s => s.key));
    expect(shown(html)).toEqual(['attack']);
    expect(current(els)).toEqual(['rp-tabbtn-attack']);
  });

  it('leaves out sections without content', () => {
    ctx.sidePanes([{ key: 'attack', html: 'x' }, { key: 'spells', html: '' }, null, { key: 'rolls', html: 'y' }]);
    expect(keys(els)).toEqual(['attack', 'rolls']);
  });

  it('keeps the chosen section for the next token, and falls back when it has none', () => {
    ctx.sidePanes(SHEET);
    ctx.setSideTab('items');
    expect(els['rp-body'].scrollTop).toBe(0);
    expect(shown(ctx.sidePanes(SHEET))).toEqual(['items']);
    expect(shown(ctx.sidePanes([{ key: 'attack', html: 'x' }, { key: 'rolls', html: 'y' }]))).toEqual(['attack']);
    expect(shown(ctx.sidePanes(SHEET))).toEqual(['items']);
  });

  it('ignores a section that does not exist', () => {
    ctx.sidePanes(SHEET);
    ctx.setSideTab('combat');
    expect(shown(ctx.sidePanes(SHEET))).toEqual(['attack']);
  });

  it('has Token only for who may change the token', () => {
    ctx.sidePanes(SHEET);
    expect(keys(els)).not.toContain('token');
    ctx.sideTokenAccess(true);
    expect(keys(els).at(-1)).toBe('token');
    ctx.sideTokenAccess(false);
    expect(keys(els)).not.toContain('token');
  });

  it('without a sheet shows the reason as text, and Token for the DM', () => {
    ctx.sideTokenAccess(true);
    expect(ctx.sideBlank('<b>No sheet</b>')).toBe('<div class="rp-tab-empty">&lt;b&gt;No sheet&lt;/b&gt;</div>');
    expect(keys(els)).toEqual(['token']);
    expect(current(els)).toEqual(['rp-tabbtn-token']);
  });

  it('does not rebuild the strip when the sections are the same', () => {
    ctx.sidePanes(SHEET);
    ctx.sidePanes(SHEET);
    ctx.setSideTab('rolls');
    expect(els['rp-rail'].writes).toBe(1);
  });

  it('counts unread handouts and marks them read when opened', () => {
    ctx.sidePanes(SHEET.map(s => s.key === 'handouts' ? { ...s, badge: 3 } : s));
    const n = els['rp-tabbtn-handouts'].badge;
    expect([n.hidden, n.textContent]).toEqual([false, 3]);
    ctx.sideRailBadge('handouts', 0);
    expect(n.hidden).toBe(true);
    ctx.setSideTab('handouts');
    expect(ctx.seen).toBe(1);
  });

  it('only returns markup where there is no strip (the console page)', () => {
    const c = boot(false).ctx;
    expect(shown(c.sidePanes(SHEET))).toEqual(['attack']);
  });
});

describe('table.html has what the panel scripts fill', () => {
  const html = read('table.html');
  it.each(['rp-top', 'hp-amount', 'hp-preview', 'hp-turn-row', 'hp-cond-timers', 'hp-cond-add', 'hp-conditions-grid',
    'rp-rail', 'rp-body', 'side-qroll-content', 'rp-tab-token', 'hp-init-sub', 'hp-del-btn'])('#%s, once', id => {
    expect(html.split(`id="${id}"`).length - 1).toBe(1);
  });

  it('loads table-details.js before the scripts that use it', () => {
    for (const page of ['table.html', 'console/table-console.html']) {
      const p = read(page);
      expect(p.indexOf('table-details.js')).toBeGreaterThan(0);
      expect(p.indexOf('table-details.js')).toBeLessThan(p.indexOf('table-panel.js'));
    }
  });
});
