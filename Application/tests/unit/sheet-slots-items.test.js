// Written by Irmak Hakman — 2026-12-12 05:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The character sheet's slot dots, item groups and phone bar (v411).
 * The functions are cut out of the page scripts and run against small stubs.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const PUB = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');
const read = p => readFileSync(resolve(PUB, p), 'utf-8').replace(/\r\n/g, '\n');
/** A top-level function: from its first line to the first "}" at column 0. */
const fn = (src, name) => {
  const a = src.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  if (a < 0) throw new Error(`${name} not found - was it renamed?`);
  const line = src.slice(a, src.indexOf('\n', a));
  return line.endsWith('}') ? line : src.slice(a, src.indexOf('\n}', a) + 2);
};

describe('spell slot dots', () => {
  const src = read('js/index/index-spells.js');
  function sheet(values, warlock = false) {
    const box = { innerHTML: '' };
    const v = { ...values };
    const calls = [];
    const ctx = createContext({
      SLOT_DOTS_MAX: 20, v, calls, esc: s => String(s), _spClassData: () => ({}),
      spellCasterFlags: () => ({ warlock }),
      _num: k => parseInt(v[k], 10) || 0, _setNum: (k, n) => { v[k] = String(n); },
      renderSpells: () => calls.push('render'), scheduleAutoSave: () => calls.push('save'),
      document: { getElementById: () => box, querySelector: () => null },
    });
    runInContext(['slotRows', 'renderSlotDots', 'tapSlot'].map(n => fn(src, n)).join('\n'), ctx);
    return { ctx, box, v, calls };
  }

  it('shows only the levels that have slots', () => {
    const s = sheet({ 'slot-1-total': 4, 'slot-1-used': 1, 'slot-2-total': 0, 'slot-3-total': 2 });
    expect(s.ctx.slotRows().map(r => [r.name, r.total, r.left])).toEqual([['Level 1', 4, 3], ['Level 3', 2, 2]]);
    s.ctx.renderSlotDots();
    expect(s.box.innerHTML.match(/class="slot-dot/g)).toHaveLength(6);
    expect(s.box.innerHTML.match(/slot-dot on/g)).toHaveLength(5);
  });

  it('spends a ready slot, gives back a spent one, and saves both', () => {
    const s = sheet({ 'slot-1-total': 4, 'slot-1-used': 1 });
    s.ctx.tapSlot('slot-1-used', 0);
    expect(s.v['slot-1-used']).toBe('2');
    s.ctx.tapSlot('slot-1-used', 3);
    expect(s.v['slot-1-used']).toBe('1');
    expect(s.calls).toEqual(['render', 'save', 'render', 'save']);
  });

  it('never goes under zero or over the total', () => {
    const s = sheet({ 'slot-1-total': 2, 'slot-1-used': 9 });
    s.ctx.tapSlot('slot-1-used', 0);
    expect(s.v['slot-1-used']).toBe('1');
    s.ctx.tapSlot('slot-1-used', 1);
    s.ctx.tapSlot('slot-1-used', 1);
    expect(s.v['slot-1-used']).toBe('1');
  });

  it('adds pact slots for a Warlock only', () => {
    const d = { 'pact-slots': 2, 'pact-level': 3, 'pact-used': 1 };
    expect(sheet(d, true).ctx.slotRows()).toEqual([{ name: 'Pact, level 3', total: 2, usedKey: 'pact-used', left: 1 }]);
    expect(sheet(d, false).ctx.slotRows()).toEqual([]);
  });

  it('says what to do when there are none', () => {
    const s = sheet({});
    s.ctx.renderSlotDots();
    expect(s.box.innerHTML).toContain('Edit slots');
  });

  it('follows a slot spent on the map', () => {
    expect(read('js/index/index-char.js')).toMatch(/\^\(sorc-\|innate-\|slot-\|pact-\)/);
  });
});

describe('item list', () => {
  const src = read('js/index/index-items.js');
  function list(items, q = '', answer = true) {
    const els = { 'items-body': { innerHTML: '' }, 'items-search': { value: q } };
    const deleted = [];
    const ctx = createContext({
      items, deleted, esc: s => String(s), closeItemMenu() {}, itemChargesMax: () => 0, itemChargesLeft: () => 0,
      confirmDialog: async o => { ctx.asked = o; return answer; }, deleteItem: id => deleted.push(id),
      document: { getElementById: id => els[id] || null },
    });
    runInContext(['itemMatches', 'renderItems', 'askDeleteItem'].map(n => fn(src, n)).join('\n'), ctx);
    ctx.renderItems();
    return { ctx, html: els['items-body'].innerHTML, deleted };
  }
  const ITEMS = [
    { id: 1, name: 'Rope', itemType: 'other', notes: '50 feet of hemp' },
    { id: 2, name: 'Chain Mail', itemType: 'armor', armorType: 'heavy', acBase: 16, equipped: true },
  ];

  it('puts equipped items first, under their own heading', () => {
    const { html } = list(ITEMS);
    const at = t => html.indexOf(t);
    expect(at('Equipped <span>1')).toBeGreaterThan(-1);
    expect(at('Equipped <span>1')).toBeLessThan(at('Chain Mail'));
    expect(at('Chain Mail')).toBeLessThan(at('Carried <span>1'));
    expect(at('Carried <span>1')).toBeLessThan(at('Rope'));
  });

  it('searches names, kinds and notes', () => {
    expect(list(ITEMS, 'HEMP').html).toContain('Rope');
    expect(list(ITEMS, 'hemp').html).not.toContain('Carried <span>2');
    expect(list(ITEMS, 'heavy').html).not.toContain('Rope');
    expect(list(ITEMS, 'zzz').html).toContain('No item matches');
  });

  it('has no Delete button on the row, only Give and the menu', () => {
    const { html } = list(ITEMS);
    expect(html).not.toMatch(/deleteItem\(|askDeleteItem\(/);
    expect(html.match(/sheetGiveItem\(/g)).toHaveLength(2);
    expect(html.match(/openItemMenu\(/g)).toHaveLength(2);
  });

  it('asks before it deletes', async () => {
    const no = list(ITEMS, '', false);
    await no.ctx.askDeleteItem(1);
    expect(no.ctx.asked.message).toContain('Rope');
    expect(no.deleted).toEqual([]);
    const yes = list(ITEMS);
    await yes.ctx.askDeleteItem(1);
    expect(yes.deleted).toEqual([1]);
  });
});

describe('phone bar', () => {
  const src = read('js/index/index-play.js');
  function phone(chatOpen, collapsed) {
    const btns = ['main', 'spells', 'inventory', 'chat', 'more'].map(pn => ({
      dataset: { pn }, on: false, classList: { toggle(_, v) { this.o.on = v; } }, setAttribute() {},
    }));
    btns.forEach(b => { b.classList.o = b; });
    const ctx = createContext({
      chatOpen, initTrackerCollapsed: collapsed, calls: [], PN_MAIN: ['main', 'spells', 'inventory'],
      chatToggle() { ctx.chatOpen = !ctx.chatOpen; ctx.calls.push('chat'); },
      initTogglePanel() { ctx.initTrackerCollapsed = !ctx.initTrackerCollapsed; ctx.calls.push('init'); },
      closePhoneMore() {}, document: { querySelectorAll: () => btns },
    });
    runInContext(['_phonePanel', 'phoneClosePanels', 'phoneNavChat', 'syncPhoneNav'].map(n => fn(src, n)).join('\n'), ctx);
    return { ctx, on: () => btns.filter(b => b.on).map(b => b.dataset.pn) };
  }

  it('lights Chat while chat is open, More for Initiative, else the page', () => {
    for (const [chat, collapsed, want] of [[true, true, 'chat'], [false, false, 'more'], [false, true, 'spells']]) {
      const p = phone(chat, collapsed);
      p.ctx.syncPhoneNav('spells');
      expect(p.on()).toEqual([want]);
    }
  });

  it('closes whichever panel is open when a page is chosen', () => {
    const a = phone(true, true); a.ctx.phoneClosePanels(); expect(a.ctx.calls).toEqual(['chat']);
    const b = phone(false, false); b.ctx.phoneClosePanels(); expect(b.ctx.calls).toEqual(['init']);
    const c = phone(false, true); c.ctx.phoneClosePanels(); expect(c.ctx.calls).toEqual([]);
  });

  it('does not close chat when Chat is tapped again', () => {
    const p = phone(true, true);
    p.ctx.phoneNavChat();
    expect(p.ctx.chatOpen).toBe(true);
  });
});
