// Written by Irmak Hakman — 2026-12-12 06:05
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/** v414: the DM page's overview, the grouped DM menu and the filters of My Monsters. */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const read = f => readFileSync(new URL('../../public/' + f, import.meta.url), 'utf8');
const TAG = '<img src=x onerror=alert(1)>';

function load(...files) {
  const ctx = createContext({ document: { getElementById: () => null }, setTimeout, clearTimeout });
  for (const f of files) runInContext(read(f), ctx);
  return ctx;
}

describe('overview cards', () => {
  const ctx = load('js/lib/esc.js', 'js/dm-overview.js');
  const pc = (o = {}) => ({ id: 'c1', name: 'Mira', onTable: true, ac: '17', hp: 31, hpMax: 44, hpTemp: 0, conditions: [], concentration: '', ...o });

  it('names whose turn it is while combat runs', () => {
    const html = ctx.ovCombatHTML({ entries: [{ id: 'a', name: 'Mira' }, { id: 'b', name: 'Ogre' }], currentId: 'a' }, null);
    expect(html).toContain('Combat is running');
    expect(html).toContain('Mira’s turn, 2 combatants');
  });

  it('says so when no combat runs, and when players see a waiting screen', () => {
    expect(ctx.ovCombatHTML({ entries: [], currentId: '' }, null)).toContain('No combat running');
    expect(ctx.ovCombatHTML(null, { state: { waitingScreenId: 'w1' } })).toContain('Players see a waiting screen');
  });

  it('shows HP, AC, conditions and concentration', () => {
    const html = ctx.ovPartyHTML([pc({ hpTemp: 5, conditions: ['Poisoned'], concentration: 'Bless' })], false);
    expect(html).toContain('31/44');
    expect(html).toContain('+5');
    expect(html).toContain('Poisoned, Concentrating: Bless');
  });

  it('colours low HP, and copes with a sheet that has none', () => {
    expect([ctx.ovHpTone(44, 44), ctx.ovHpTone(20, 44), ctx.ovHpTone(5, 44), ctx.ovHpTone(0, 0)]).toEqual(['ok', 'mid', 'low', '']);
    expect(ctx.ovPartyHTML([pc({ hp: 0, hpMax: 0, ac: '' })], false)).not.toContain('NaN');
  });

  it('shows eight characters until asked for the rest', () => {
    const many = Array.from({ length: 11 }, (_, i) => pc({ id: 'c' + i }));
    expect(ctx.ovPartyHTML(many, false).match(/<li>/g)).toHaveLength(8);
    expect(ctx.ovPartyHTML(many, false)).toContain('Show all 11');
    expect(ctx.ovPartyHTML(many, true).match(/<li>/g)).toHaveLength(11);
  });

  it('offers Give and Decline per request, and never raw markup', () => {
    const html = ctx.ovAsksHTML([{ id: 'q1', charName: TAG, itemName: TAG }]);
    expect(html).toContain("ovDecide('q1','approve',this)");
    expect(html).toContain("ovDecide('q1','decline',this)");
    const all = html + ctx.ovPartyHTML([pc({ name: TAG, ac: TAG, conditions: [TAG], concentration: TAG })], false)
      + ctx.ovCombatHTML({ entries: [{ id: 'a', name: TAG }], currentId: 'a' }, null);
    expect(all).not.toContain('<img');
  });
});

describe('GET /api/party', () => {
  function setup() {
    const { app, ldb } = makeApp();
    const add = (id, name, o, charType) => ldb.createCharacter(id, { name, charType, dataJson: JSON.stringify(o) });
    add('c1', 'Mira', { hpcur: '40', hpmax: '44', ac: '17' }, 'pc');
    add('c2', 'Aldo', { hpcur: '9', hpmax: '12', ac: '13' }, 'pc');
    add('n1', 'Innkeeper', { hpcur: '4', hpmax: '4' }, 'npc');
    return { app, ldb };
  }
  const dm = r => r.set('X-Master-Password', TEST_MASTER_PW);

  it('is for the DM only', async () => {
    expect((await request(setup().app).get('/api/party')).status).toBe(401);
  });

  it('lists player characters with the HP of their sheet', async () => {
    const res = await dm(request(setup().app).get('/api/party'));
    expect(res.status).toBe(200);
    expect(res.body.map(c => [c.name, c.hp, c.hpMax, c.ac, c.onTable])).toEqual([['Aldo', 9, 12, '13', false], ['Mira', 40, 44, '17', false]]);
  });

  it('uses the token where there is one, and puts those first', async () => {
    const { app } = setup();
    const made = await dm(request(app).post('/api/table/tokens')).send({ name: 'Mira', type: 'character', linkedId: 'c1', x: 1, y: 1, hpCurrent: 7, hpMax: 44, conditions: '["Prone"]' });
    expect(made.status).toBe(200);
    const [first] = (await dm(request(app).get('/api/party'))).body;
    expect(first).toMatchObject({ name: 'Mira', onTable: true, hp: 7, hpMax: 44 });
  });
});

describe('DM menu groups', () => {
  const ctx = load('js/lib/dm-nav.js');
  const groups = runInContext('DM_NAV_GROUPS', ctx), pages = runInContext('DM_NAV_PAGES', ctx);

  it('has every page once, DM first', () => {
    const all = pages.map(p => p[0]);
    expect(all[0]).toBe('/dm.html');
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(1 + groups.flatMap(g => [...g[1]]).length);
  });

  it('matches the tiles on the DM page, in the same groups and order', () => {
    const tiles = read('dm.html').split('<h2 class="nav-group-label">').slice(1).map(part => [
      part.slice(0, part.indexOf('<')), [...part.matchAll(/class="nav-title">([^<]*)</g)].map(m => m[1])]);
    expect(tiles).toEqual(groups.map(([t, list]) => [t, [...list].map(p => p[1])]));
  });
});

describe('monster filters', () => {
  // The page script's top level opens the DM gate, so only the functions are run.
  const src = read('js/monsters.js');
  const from = src.indexOf('const MON_SIZES'), to = src.indexOf('function fillMonFilters');
  const typeFn = src.slice(src.indexOf('function getTypeStr'), src.indexOf('function getAcStr'));
  const ctx = createContext({});
  runInContext(typeFn + src.slice(from, to), ctx);
  const elf = { name: 'Elf Scout', cr: '1/4', data: { type: { type: 'humanoid', tags: ['elf'] }, size: ['S', 'M'] } };

  it('reads CR, type and size however they were written', () => {
    expect(ctx.monFacets(elf)).toEqual({ cr: '1/4', type: 'humanoid', sizes: ['S', 'M'] });
    expect(ctx.monFacets({ name: 'x', data: { type: 'Humanoid (elf)', size: 'Large', cr: { cr: '5' } } })).toEqual({ cr: '5', type: 'humanoid', sizes: ['L'] });
    expect(ctx.monFacets({ name: 'x' })).toEqual({ cr: '', type: '', sizes: [] });
  });

  it('combines search and filters', () => {
    const none = { cr: '', type: '', size: '' };
    expect(ctx.monMatches(elf, '', none)).toBe(true);
    expect(ctx.monMatches(elf, 'scout', { cr: '1/4', type: 'humanoid', size: 'S' })).toBe(true);
    expect(ctx.monMatches(elf, 'elf', { ...none, size: 'L' })).toBe(false);
    expect(ctx.monMatches(elf, 'ogre', none)).toBe(false);
  });

  it('sorts fractions before whole numbers', () => {
    expect(['10', '1/2', '2', '1/8', '0'].sort((a, b) => ctx.monCrNum(a) - ctx.monCrNum(b))).toEqual(['0', '1/8', '1/2', '2', '10']);
  });
});
