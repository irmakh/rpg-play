// Written by Irmak Hakman — 2026-12-12 04:03
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// Where the chat sits on the table screen (v409), and the Details panel's order.
// The rule that matters: selecting or deselecting a token never closes the chat.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { createContext, runInContext } from 'vm';

const read = f => readFileSync(new URL('../../public/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const JS = read('js/table/table-chat.js');
const HTML = read('table.html');

function load({ width = 1440, bottom = false, phone = false, open = true } = {}) {
  const cls = new Set(phone ? ['tbl-phone'] : []);
  const mk = id => ({
    id, style: {}, dataset: {}, textContent: '', parentNode: null, attrs: {}, clientHeight: 100, scrollHeight: 100, scrollTop: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute(k, v) { this.attrs[k] = v; }, focus() {}, addEventListener() {},
    appendChild(n) { n.parentNode = this; }, after(n) { n.parentNode = body; },
  });
  const body = mk('body');
  body.classList = {
    add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c),
    toggle(c, on) { if (on === undefined) on = !cls.has(c); on ? cls.add(c) : cls.delete(c); return on; },
  };
  const els = {};
  ['right-col', 'chat-bar', 'table-wrap', 'side-panel', 'right-strip', 'rp-hdr', 'chat-body-wrap', 'chat-chevron',
    'chat-badge', 'chat-strip-badge', 'chat-bar-hdr', 'chat-log'].forEach(id => { els[id] = mk(id); });
  els['chat-bar'].parentNode = body;
  const store = bottom ? { tbl_chatPos: 'bottom' } : {};
  const popped = new Set();
  const ctx = createContext({
    console, Event: class {}, URL, MutationObserver: class { observe() {} },
    localStorage: { getItem: k => store[k] ?? null, setItem(k, v) { store[k] = v; } },
    document: { body, getElementById: id => els[id] || null, querySelector: () => null, addEventListener() {} },
    innerWidth: width, addEventListener() {}, dispatchEvent() {},
    chatOpen: open, chatUnread: 0, scrollChatLog() {}, isPoppedOut: id => popped.has(id),
  });
  ctx.window = ctx;
  runInContext(JS, ctx);
  ctx.chatDockSync();
  return { ctx, els, body, popped, store, has: c => cls.has(c), right: () => els['chat-bar'].parentNode === els['right-col'] };
}

describe('the chat in the right column', () => {
  it('stays open, taking the column, when no token is selected', () => {
    const t = load();
    expect(t.right()).toBe(true);
    expect(t.has('rp-collapsed')).toBe(true);
    expect(t.has('rc-chat-only')).toBe(true);
    expect(t.has('rc-none')).toBe(false);
  });

  it('selecting and deselecting a token leaves it open, or closed', () => {
    for (const open of [true, false]) {
      const t = load({ open });
      t.ctx.rightPanelFold(false, true);
      expect(t.ctx.chatOpen).toBe(open);
      expect(t.has('rc-chat-only')).toBe(false);
      expect(t.has('rc-none')).toBe(false);
      t.ctx.rightPanelFold(true, true);
      expect(t.ctx.chatOpen).toBe(open);
      expect(t.has('rc-chat-only')).toBe(open);
      expect(t.has('rc-none')).toBe(!open);
    }
  });

  it('closing it with nothing selected leaves only the strips, and the strip opens it', () => {
    const t = load();
    t.ctx.chatToggle();
    expect(t.has('rc-none')).toBe(true);
    t.ctx.chatToggle();
    expect(t.has('rc-chat-only')).toBe(true);
  });

  it('the strip counts new messages with the header', () => {
    const t = load({ open: false });
    t.ctx.chatUnread = 12;
    t.ctx.updateChatBadge();
    expect(t.els['chat-strip-badge'].textContent).toBe('9+');
    expect(t.els['chat-badge'].textContent).toBe('9+');
    t.ctx.chatUnread = 0;
    t.ctx.updateChatBadge();
    expect(t.els['chat-strip-badge'].style.display).toBe('none');
  });

  it('sits along the bottom by choice, in a narrow window and on a phone', () => {
    for (const o of [{ bottom: true }, { width: 999 }, { width: 1200, phone: true }]) {
      const t = load(o);
      expect(t.right()).toBe(false);
      for (const c of ['chat-right', 'rc-none', 'rc-chat-only', 'chat-shut']) expect(t.has(c), c).toBe(false);
    }
  });

  it('moves between the two places from the View menu, and remembers it', () => {
    const t = load();
    t.ctx.chatSetAtBottom(true);
    expect(t.right()).toBe(false);
    expect(t.store.tbl_chatPos).toBe('bottom');
    t.ctx.chatSetAtBottom(false);
    expect(t.right()).toBe(true);
  });

  it('popped out, it is not moved and leaves the column to Details', () => {
    const t = load();
    t.popped.add('chat-bar');
    t.els['chat-bar'].parentNode = null;
    t.ctx.chatDockSync();
    expect(t.els['chat-bar'].parentNode).toBe(null);
    expect(t.has('chat-away')).toBe(true);
    expect(t.has('rc-none')).toBe(true);
    t.ctx.rightPanelFold(false, true);
    expect(t.has('rc-none')).toBe(false);
  });
});

describe('the Details panel order', () => {
  it('pins HP, conditions and the turn marks above the sections', () => {
    const at = ['id="rp-top"', 'id="hp-cur-display"', 'id="hp-turn-row"', 'id="hp-amount"', 'id="hp-cond-timers"', 'id="hp-cond-add"', 'id="hp-conditions-grid"', 'id="rp-rail"', 'id="rp-body"', 'id="side-qroll-content"', 'id="rp-tab-token"']
      .map(s => HTML.indexOf(s));
    expect(at.every(i => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});
