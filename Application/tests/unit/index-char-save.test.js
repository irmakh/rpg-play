// Written by Irmak Hakman — 2026-12-12 17:20
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bugs 15–18 (2026-12-12), the character sheet's save and live refresh:
 *  15  an edit waiting for its autosave was lost when the DM opened another character
 *  16  updates from others that arrived during a save were dropped
 *  17  the DM's live refresh of a password-protected character sent no login (401)
 *  18  the NPC template fetch sent no login either
 * The real functions from index-char.js and index-realtime.js run in a vm
 * with a recording fetch.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CHAR = readFileSync(resolve(__dirname, '../../public/js/index/index-char.js'), 'utf-8');
const RT = readFileSync(resolve(__dirname, '../../public/js/index/index-realtime.js'), 'utf-8');

function extract(src, name) {
  const m = new RegExp(`(?:async\\s+)?function ${name}\\s*\\(`).exec(src);
  if (!m) throw new Error(`${name} not found`);
  let depth = 0, i = src.indexOf('{', src.indexOf(')', m.index));
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) break;
  }
  return src.slice(m.index, i + 1);
}

const SRC = [
  ...['charAuthHeaders', 'flushAutoSave', 'autoSaveCharacter', 'loadCharacter'].map(n => extract(CHAR, n)),
  'let _queuedSheetRefresh = null;',
  ...['refreshOpenSheet', '_queueSheetRefresh', 'flushQueuedSheetRefresh'].map(n => extract(RT, n)),
].join('\n');

function load({ current = 'A', dom = {}, saved = {}, patchOk = true, dmPw = 'dm-pw', charPw = {} } = {}) {
  const calls = [], timers = [], applied = [];
  const select = { value: current };
  const ctx = createContext({
    currentCharId: current,
    charPasswords: { ...charPw },
    charHasPassword: {}, charTypes: {},
    _lastSavedData: { ...saved },
    _suppressSSEReload: false,
    _autoSaveTimer: null, _saveRetryTimer: null, _saveFailed: false, statusTimer: null,
    collectData: () => ({ ...dom }),
    indexMasterPw: () => dmPw,
    indexCharId: () => null,
    setStatus: () => {}, _showSaveFailed: () => {},
    hideUnlockScreen: () => {}, showLoading: () => {}, hideLoading: () => {}, showUnlockScreen: () => {},
    _applyChar: async (c) => { ctx.currentCharId = c.id; },
    applyPartial: (keys, d) => applied.push({ keys, d }),
    applyData: (d) => applied.push({ all: true, d }),
    renderShopWallet: () => {},
    clearTimeout: () => {},
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    document: {
      getElementById: (id) => (id === 'char-select' ? select : { textContent: '', className: '' }),
      querySelector: () => null,
    },
    fetch: async (url, opts = {}) => {
      calls.push({ url, method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body, keepalive: !!opts.keepalive });
      if (opts.method === 'PATCH') return { ok: patchOk, status: patchOk ? 200 : 500, json: async () => ({ name: 'A' }) };
      const id = url.split('/').pop();
      return { ok: true, status: 200, json: async () => ({ id, name: id, data: { hpcur: '9', name: id } }) };
    },
    JSON, Object, Array, Set, String,
  });
  runInContext(SRC, ctx);
  return { ctx, calls, timers, applied, select };
}

describe('switching character (bug 15)', () => {
  it('saves the waiting edit of the open character before opening another', async () => {
    const { ctx, calls } = load({ dom: { hpcur: '12' }, saved: { hpcur: '20' } });
    await ctx.loadCharacter('B');
    expect(calls.map(c => `${c.method} ${c.url}`)).toEqual(['PATCH /api/characters/A', 'GET /api/characters/B']);
    expect(JSON.parse(calls[0].body)).toEqual({ patch: { hpcur: '12' } });
    expect(ctx.currentCharId).toBe('B');
  });

  it('stays on the character when that save fails, so the edit is not lost', async () => {
    const { ctx, calls, select } = load({ dom: { hpcur: '12' }, saved: { hpcur: '20' }, patchOk: false });
    select.value = 'B';
    await ctx.loadCharacter('B');
    expect(calls.map(c => c.method)).toEqual(['PATCH']);
    expect(ctx.currentCharId).toBe('A');
    expect(select.value).toBe('A');
  });

  it('sends nothing extra when there is no waiting edit', async () => {
    const { ctx, calls } = load({ dom: { hpcur: '20' }, saved: { hpcur: '20' } });
    await ctx.loadCharacter('B');
    expect(calls.map(c => c.method)).toEqual(['GET']);
  });

  it('can save while the page closes', async () => {
    const { ctx, calls } = load({ dom: { hpcur: '12' }, saved: { hpcur: '20' } });
    await ctx.flushAutoSave({ keepalive: true });
    expect(calls[0]).toMatchObject({ method: 'PATCH', keepalive: true });
  });

  it('the pagehide listener is in place', () => {
    expect(CHAR).toMatch(/addEventListener\('pagehide'[^\n]*flushAutoSave\(\{ keepalive: true \}\)/);
  });
});

describe('updates during a save (bug 16)', () => {
  it('are held and fetched once the save is done, keys merged', async () => {
    const { ctx, calls, applied } = load();
    ctx._queueSheetRefresh({ id: 'A', keys: ['hpcur'] });
    ctx._queueSheetRefresh({ id: 'A', keys: ['_items'] });
    ctx.flushQueuedSheetRefresh();
    await new Promise(r => setImmediate(r));
    expect(calls.map(c => `${c.method} ${c.url}`)).toEqual(['GET /api/characters/A']);
    expect(applied).toEqual([{ keys: ['hpcur', '_items'], d: { hpcur: '9', name: 'A' } }]);
  });

  it('an update without keys becomes a careful apply of every field', async () => {
    const { ctx, applied } = load();
    ctx._queueSheetRefresh({ id: 'A' });
    ctx.flushQueuedSheetRefresh();
    await new Promise(r => setImmediate(r));
    expect(applied[0].keys).toEqual(['hpcur', 'name']);
  });

  it('drops what was held for a character no longer open', async () => {
    const { ctx, calls } = load();
    ctx._queueSheetRefresh({ id: 'A', keys: ['hpcur'] });
    ctx.currentCharId = 'B';
    ctx.flushQueuedSheetRefresh();
    expect(calls).toEqual([]);
  });

  it('the save\'s quiet period ends by fetching what was held', async () => {
    const { ctx, timers } = load({ dom: { hpcur: '12' }, saved: { hpcur: '20' } });
    let flushed = 0;
    ctx.flushQueuedSheetRefresh = () => { flushed++; };
    await ctx.autoSaveCharacter();
    const quiet = timers.find(t => t.ms === 1500);
    quiet.fn();
    expect(ctx._suppressSSEReload).toBe(false);
    expect(flushed).toBe(1);
  });
});

describe('the DM\'s login (bugs 17, 18)', () => {
  it('the live refresh sends the DM\'s login for a password-protected character', async () => {
    const { ctx, calls } = load();
    await ctx.refreshOpenSheet({ keys: ['hpcur'] });
    expect(calls[0].headers['X-Character-Password']).toBe('dm-pw');
  });

  it('a character\'s own session wins over the DM\'s', () => {
    const { ctx } = load({ charPw: { A: 'rpgs_tok' } });
    expect(ctx.charAuthHeaders('A')['X-Character-Password']).toBe('rpgs_tok');
  });

  it('the NPC template fetch uses the same login', () => {
    expect(CHAR).toMatch(/fetch\(`\/api\/characters\/\$\{templateId\}`, \{ headers: charAuthHeaders\(templateId\) \}\)/);
  });
});

// Bug 23 (2026-12-12): the sheet cleared itself even when the server refused the delete.
describe('deleting from the sheet (bug 23)', () => {
  function loadDelete(status) {
    const calls = [], statuses = [];
    const ctx = createContext({
      currentCharId: 'A', charPasswords: {}, charHasPassword: {},
      indexMasterPw: () => 'dm-pw',
      showConfirm: (msg, fn) => { ctx._confirmRun = fn(); },
      setStatus: (m, err) => statuses.push({ m, err }),
      clearSheet: () => calls.push('clear'), showNoCharScreen: () => calls.push('none'),
      loadCharacterList: async () => calls.push('list'),
      notifUndoToast: (n, info) => calls.push('undo:' + info.undoId),
      document: { getElementById: () => ({ selectedIndex: 0, options: [{ textContent: 'Mira' }] }) },
      fetch: async () => ({ ok: status === 200, status, json: async () => (status === 200 ? { ok: true, undoId: 'u1' } : { error: 'Wrong password' }) }),
      JSON, Object,
    });
    runInContext(extract(CHAR, 'charAuthHeaders') + '\n' + extract(CHAR, 'deleteCharacter'), ctx);
    return { ctx, calls, statuses };
  }

  it('keeps the sheet when the server refuses, and says why', async () => {
    const { ctx, calls, statuses } = loadDelete(401);
    ctx.deleteCharacter();
    await ctx._confirmRun;
    expect(ctx.currentCharId).toBe('A');
    expect(calls).toEqual([]);
    expect(statuses[0]).toEqual({ m: 'Not deleted: Wrong password', err: true });
  });

  it('clears the sheet and offers Undo when the delete went through', async () => {
    const { ctx, calls } = loadDelete(200);
    ctx.deleteCharacter();
    await ctx._confirmRun;
    expect(ctx.currentCharId).toBe(null);
    expect(calls).toEqual(['clear', 'none', 'list', 'undo:u1']);
  });
});
