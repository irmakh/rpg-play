// Written by Irmak Hakman — 2026-12-03 21:15
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The connection bar (v378) in js/lib/realtime.js: when it appears, what it
 * says, and the Try now button that reconnects without waiting.
 *
 * Timers are queued by hand so a test decides when 2 or 3 seconds pass. The
 * bar's drawing (_rtBarRender) is replaced on the context to record what would
 * be shown; calls inside realtime.js look it up at call time, so they see it.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/lib/realtime.js'), 'utf-8');

function load() {
  const timers = [];
  const sockets = [];
  class FakeWebSocket { constructor(url) { this.url = url; sockets.push(this); } }
  const store = new Map([['rpgSession', JSON.stringify({ role: 'character', characterId: 'c1', charPw: 'rpgs_x' })]]);
  const ctx = createContext({
    console, URLSearchParams, URL, JSON,
    setTimeout(fn, ms) { const t = { fn, ms, done: false }; timers.push(t); return t; },
    clearTimeout(t) { if (t) t.done = true; },
    WebSocket: FakeWebSocket,
    fetch: async () => ({ json: async () => ({ dbProvider: 'localdb' }) }),
    location: { pathname: '/table.html', host: 't.test', protocol: 'http:', search: '', replace() {}, reload() {} },
    sessionStorage: { getItem: k => store.get(k) ?? null, removeItem: k => store.delete(k) },
    document: { cookie: '', addEventListener() {}, querySelectorAll: () => [], getElementById: () => null },
  });
  ctx.window = ctx;
  // let/const at the top of a script are not properties of the context, so the
  // connection state and the message table are reached through this.
  runInContext(SRC + '\n;globalThis.__rt = { setState: v => { _rtConnState = v; }, RT_BAR };', ctx);
  const shown = [];
  ctx._rtBarRender = kind => shown.push(kind);
  /** Run every pending timer of this length once. */
  const pass = ms => timers.filter(t => !t.done && t.ms === ms).forEach(t => { t.done = true; t.fn(); });
  return { ctx, timers, sockets, shown, pass };
}

describe('connection bar', () => {
  it('shows nothing for a drop shorter than 2 seconds', () => {
    const { ctx, shown } = load();
    ctx._rtBarUpdate('reconnecting');
    ctx.__rt.setState('live');
    ctx._rtBarUpdate('live');
    expect(shown).toEqual([]);
  });

  it('shows amber after 2 seconds, then green when the connection is back', () => {
    const { ctx, shown, pass } = load();
    ctx.__rt.setState('reconnecting');
    ctx._rtBarUpdate('reconnecting');
    pass(2000);
    expect(shown).toEqual(['reconnecting']);
    ctx.__rt.setState('live');
    ctx._rtBarUpdate('live');
    expect(shown.at(-1)).toBe('back');
    pass(3000);
    expect(shown.at(-1)).toBe(null);
  });

  it('turns red when the drop becomes offline while showing', () => {
    const { ctx, shown, pass } = load();
    ctx.__rt.setState('reconnecting');
    ctx._rtBarUpdate('reconnecting');
    pass(2000);
    ctx.__rt.setState('offline');
    ctx._rtBarUpdate('offline');
    expect(shown).toEqual(['reconnecting', 'offline']);
  });

  it('has an honest offline message: nothing is queued', () => {
    const { ctx } = load();
    expect(ctx.__rt.RT_BAR.offline[1]).toContain('may not reach the others');
  });
});

describe('Try now', () => {
  it('reconnects at once instead of waiting 3 seconds', async () => {
    const { ctx, sockets, timers } = load();
    await ctx.connectRealtime({});
    expect(sockets).toHaveLength(1);
    sockets[0].onclose({ code: 1006 });
    const retry = timers.find(t => t.ms === 3000 && !t.done);
    expect(retry).toBeTruthy();
    ctx.rtRetryNow();
    expect(sockets).toHaveLength(2);
    expect(retry.done).toBe(true);     // the scheduled attempt will not run as well
  });

  it('does nothing when no attempt is waiting', () => {
    const { ctx, sockets } = load();
    ctx.rtRetryNow();
    expect(sockets).toHaveLength(0);
  });
});
