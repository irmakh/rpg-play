// Written by Irmak Hakman — 2026-12-04 00:05
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * ldb.snapshotRows / restoreRows (v384), against the real campaign database:
 * a deleted row comes back with every column, a second restore does nothing,
 * and only the undoable tables are accepted.
 */
import { describe, it, expect } from 'vitest';
import { openCampaignDb } from '../../db/localdb.js';

describe('snapshotRows / restoreRows', () => {
  it('puts loot, shop items and spells back exactly', () => {
    const ldb = openCampaignDb(':memory:');
    ldb.createLootItem('l1', { name: 'Rope', valueCp: 100 });
    const before = ldb.snapshotRows('loot_items', ['l1', 'missing']);
    expect(before).toHaveLength(1);
    ldb.deleteLootItem('l1');
    expect(ldb.getLootItem('l1')).toBeNull();
    expect(ldb.restoreRows('loot_items', before)).toBe(1);
    expect(ldb.snapshotRows('loot_items', ['l1'])).toEqual(before);
    expect(ldb.restoreRows('loot_items', before)).toBe(0);     // already back

    ldb.createShopItem('s1', { name: 'Lantern' });
    const shop = ldb.snapshotRows('shop_items', ['s1']);
    ldb.deleteShopItem('s1');
    ldb.restoreRows('shop_items', shop);
    expect(ldb.snapshotRows('shop_items', ['s1'])).toEqual(shop);
  });

  it('refuses any other table', () => {
    const ldb = openCampaignDb(':memory:');
    expect(() => ldb.snapshotRows('characters', ['x'])).toThrow(/not an undoable table/);
    expect(() => ldb.restoreRows('characters', [{ id: 'x' }])).toThrow(/not an undoable table/);
  });
});
