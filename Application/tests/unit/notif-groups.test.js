// Written by Irmak Hakman — 2026-12-03 21:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Unit tests for the bell's v378 helpers in js/lib/notifications.js: which
 * rows are important, how the Rolls & chat tab folds runs of one kind, and the
 * counts it falls back to when the server sends none.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/lib/notifications.js'), 'utf-8');

const ctx = createContext({ console, document: { addEventListener() {}, querySelectorAll: () => [] } });
runInContext(SRC + `
;globalThis.__n = { notifIsImportant, notifGroupFeed, notifGroupLabel, _notifTakeCounts,
  counts: () => ({ unread: _notifUnread, important: _notifImportant, feed: _notifFeed }) };`, ctx);
const N = ctx.__n;

const row = (rowId, kind, over = {}) => ({ rowId, kind, priority: 'feed', title: kind + ' ' + rowId, seen: false, count: 1, ...over });

describe('notifIsImportant', () => {
  it('is true for alerts only', () => {
    expect(N.notifIsImportant(row('1', 'your-turn', { priority: 'alert' }))).toBe(true);
    expect(N.notifIsImportant(row('2', 'dice'))).toBe(false);
    expect(N.notifIsImportant(null)).toBe(false);
  });
});

describe('notifGroupFeed', () => {
  it('folds runs of one kind and keeps the order', () => {
    const g = N.notifGroupFeed([row('1', 'dice'), row('2', 'dice'), row('3', 'chat'), row('4', 'dice')]);
    expect(g.map(x => [x.kind, x.items.length])).toEqual([['dice', 2], ['chat', 1], ['dice', 1]]);
  });

  it('gives each group a key that differs between runs of the same kind', () => {
    const g = N.notifGroupFeed([row('1', 'dice'), row('2', 'chat'), row('3', 'dice')]);
    expect(g[0].key).not.toBe(g[2].key);
  });

  it('returns nothing for nothing', () => {
    expect(N.notifGroupFeed([])).toEqual([]);
  });
});

describe('notifGroupLabel', () => {
  it('counts events folded into a row', () => {
    expect(N.notifGroupLabel('dice', [row('1', 'dice', { count: 10 }), row('2', 'dice')])).toBe('11 rolls');
  });

  it('uses singular and kind words', () => {
    expect(N.notifGroupLabel('chat', [row('1', 'chat')])).toBe('1 chat message');
    expect(N.notifGroupLabel('music', [row('1', 'music'), row('2', 'music')])).toBe('2 music changes');
    expect(N.notifGroupLabel('weird', [row('1', 'weird'), row('2', 'weird')])).toBe('2 updates');
  });
});

describe('_notifTakeCounts', () => {
  it('takes the server counts when given', () => {
    N._notifTakeCounts({ unread: 5, important: 2, feed: 3, items: [] });
    expect(N.counts()).toEqual({ unread: 5, important: 2, feed: 3 });
  });

  it('counts from the list when an older server sends only the total', () => {
    N._notifTakeCounts({ unread: 3, items: [
      row('1', 'your-turn', { priority: 'alert' }), row('2', 'dice'), row('3', 'dice', { seen: true }), row('4', 'chat'),
    ] });
    expect(N.counts()).toEqual({ unread: 3, important: 1, feed: 2 });
  });
});
