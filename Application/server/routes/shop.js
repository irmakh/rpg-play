// Written by Irmak Hakman — 2026-12-12 14:33
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)
import { registerDeleteUndo } from '../../lib/undo.js';

import { weaponAtkStr, weaponDmgStr } from '../../lib/weapon-attack.js';

export default function register(app, ctx) {
  const {
    ldb, genId,
    masterAuth, charAuth, getCharacter,
    getShopConfig, shopObjFromRecord, deductCurrency, cpToGpString,
    broadcast,
  } = ctx;

  app.get('/api/shop', async (req, res) => {
    try {
      const cfg = await getShopConfig();
      if (!cfg.isOpen) return res.json({ isOpen: false, items: [] });
      let items = ldb.listShopItems().filter(r => r.quantity !== 0);
      if (cfg.activeTag) items = items.filter(r => (r.tag || '') === cfg.activeTag);
      items.sort((a, b) => (a.itemType || '').localeCompare(b.itemType || '') || (a.name || '').localeCompare(b.name || ''));
      res.json({ isOpen: true, activeTag: cfg.activeTag, items: items.map(shopObjFromRecord) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.get('/api/shop/status', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const cfg = await getShopConfig();
      res.json({ isOpen: cfg.isOpen, activeTag: cfg.activeTag });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/shop/status', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const isOpen = !!(req.body?.isOpen);
      const activeTag = isOpen ? String(req.body?.activeTag || '').trim().slice(0, 40) : '';
      ldb.setShopConfig(isOpen, activeTag);
      broadcast('shop', { action: 'statusChanged', isOpen, activeTag });
      res.json({ ok: true, isOpen, activeTag });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.get('/api/shop/all', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      res.json(ldb.listShopItems()
        .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
        .map(shopObjFromRecord));
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/shop', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const {
        name, itemType = 'wondrous', armorType = 'light', acBase = 10,
        valueCp = 0, quantity = 1, acBonus = 0, initBonus = 0, speedBonus = 0,
        spellAtkBonus = 0, spellDcBonus = 0,
        requiresAttunement = false, notes = '', weaponAtk = '', weaponDmg = '', weaponProperties = [], tag = ''
      } = req.body || {};
      if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name required' });
      const newId = genId();
      const fields = {
        name: String(name).trim(), itemType, armorType,
        acBase: +acBase, valueCp: Math.max(0, Math.trunc(+valueCp || 0)), quantity: +quantity < 0 ? -1 : Math.trunc(+quantity || 0),
        acBonus: +acBonus, initBonus: +initBonus, speedBonus: +speedBonus,
        spellAtkBonus: +spellAtkBonus, spellDcBonus: +spellDcBonus,
        requiresAttunement: !!requiresAttunement, notes: String(notes),
        weaponAtk: String(weaponAtk), weaponDmg: String(weaponDmg),
        weaponPropertiesJson: JSON.stringify(Array.isArray(weaponProperties) ? weaponProperties.map(String).slice(0, 20) : []),
        tag: String(tag).trim().slice(0, 40),
        createdAt: new Date().toISOString()
      };
      ldb.createShopItem(newId, fields);
      broadcast('shop', { action: 'created', id: newId });
      res.json({ id: newId, ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/shop/:id', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const existing = ldb.getShopItem(req.params.id);
      if (!existing) return res.status(404).json({ error: 'Not found' });
      const { name, itemType, armorType, acBase, valueCp, quantity, acBonus, initBonus, speedBonus, spellAtkBonus, spellDcBonus, requiresAttunement, notes, weaponAtk, weaponDmg, weaponProperties, tag } = req.body || {};
      const update = {};
      if (name !== undefined)               update.name = String(name).trim();
      if (itemType !== undefined)           update.itemType = itemType;
      if (armorType !== undefined)          update.armorType = armorType;
      if (acBase !== undefined)             update.acBase = +acBase;
      if (valueCp !== undefined)            update.valueCp = Math.max(0, Math.trunc(+valueCp || 0));
      if (quantity !== undefined)           update.quantity = +quantity < 0 ? -1 : Math.trunc(+quantity || 0);
      if (acBonus !== undefined)            update.acBonus = +acBonus;
      if (initBonus !== undefined)          update.initBonus = +initBonus;
      if (speedBonus !== undefined)         update.speedBonus = +speedBonus;
      if (spellAtkBonus !== undefined)      update.spellAtkBonus = +spellAtkBonus;
      if (spellDcBonus !== undefined)       update.spellDcBonus = +spellDcBonus;
      if (requiresAttunement !== undefined) update.requiresAttunement = !!requiresAttunement;
      if (notes !== undefined)              update.notes = String(notes);
      if (weaponAtk !== undefined)          update.weaponAtk = String(weaponAtk);
      if (weaponDmg !== undefined)          update.weaponDmg = String(weaponDmg);
      if (weaponProperties !== undefined)   update.weaponPropertiesJson = JSON.stringify(Array.isArray(weaponProperties) ? weaponProperties.map(String).slice(0, 20) : []);
      if (tag !== undefined)                update.tag = String(tag).trim().slice(0, 40);
      if (Object.keys(update).length === 0) return res.status(400).json({ error: 'Nothing to update' });
      ldb.updateShopItem(req.params.id, update);
      broadcast('shop', { action: 'updated', id: req.params.id });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/shop/:id', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const existing = ldb.getShopItem(req.params.id);
      if (!existing) return res.status(404).json({ error: 'Not found' });
      const rows = ldb.snapshotRows('shop_items', [req.params.id]);
      ldb.deleteShopItem(req.params.id);
      broadcast('shop', { action: 'deleted', id: req.params.id });
      const undoInfo = registerDeleteUndo(ctx, {
        table: 'shop_items', rows, label: `Deleted "${existing.name || 'the item'}"`,
        after: () => broadcast('shop', { action: 'bulk-updated' }),
      });
      res.json({ ok: true, ...(undoInfo || {}) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST /api/shop/bulk-delete { ids } — several at once, with one undo (v384).
  app.post('/api/shop/bulk-delete', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 2000).map(String) : [];
      if (!ids.length) return res.status(400).json({ error: 'ids array required' });
      const rows = ldb.snapshotRows('shop_items', ids);
      for (const r of rows) ldb.deleteShopItem(r.id);
      broadcast('shop', { action: 'bulk-updated' });
      const undoInfo = registerDeleteUndo(ctx, {
        table: 'shop_items', rows,
        label: `Deleted ${rows.length} item${rows.length !== 1 ? 's' : ''}`,
        after: () => broadcast('shop', { action: 'bulk-updated' }),
      });
      res.json({ ok: true, count: rows.length, ...(undoInfo || {}) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/shop/bulk-update-tag', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { ids, tag } = req.body || {};
      if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids array required' });
      const tagStr = tag !== undefined ? String(tag).trim().slice(0, 40) : '';
      ldb.bulkUpdateShopTag(ids, tagStr);
      broadcast('shop', { action: 'bulk-updated' });
      res.json({ ok: true, count: ids.length });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/shop/purchase', async (req, res) => {
    try {
      const { charId, items: cart } = req.body || {};
      if (!charId || !Array.isArray(cart) || cart.length === 0)
        return res.status(400).json({ error: 'charId and items[] required' });

      const authStatus = await charAuth(charId, req);
      if (authStatus !== 200) return res.status(authStatus).json({ error: authStatus === 404 ? 'Character not found' : 'Unauthorized' });

      const charRecord = await getCharacter(charId);
      if (!charRecord) return res.status(404).json({ error: 'Character not found' });
      let charData = {};
      try { charData = JSON.parse(charRecord.dataJson || '{}'); } catch {}

      let totalCp = 0;
      const resolvedItems = [];
      for (const { shopItemId, qty = 1 } of cart) {
        const shopItem = ldb.getShopItem(shopItemId);
        if (!shopItem) return res.status(400).json({ error: `Shop item ${shopItemId} not found` });
        if (shopItem.quantity !== -1 && shopItem.quantity < qty) return res.status(400).json({ error: `Not enough stock for "${shopItem.name}"` });
        totalCp += (shopItem.valueCp ?? 0) * qty;
        resolvedItems.push({ shopItem, qty });
      }

      const cp = parseInt(charData.cp)  || 0;
      const sp = parseInt(charData.sp)  || 0;
      const ep = parseInt(charData.ep)  || 0;
      const gp = parseInt(charData.gp)  || 0;
      const pp = parseInt(charData.pp2) || 0;
      if (cp + sp * 10 + ep * 50 + gp * 100 + pp * 1000 < totalCp)
        return res.status(400).json({ error: 'Insufficient funds' });

      const newCurrency = deductCurrency({ cp, sp, ep, gp, pp }, totalCp);

      let items = []; try { items = JSON.parse(charData._items || '[]'); } catch {}
      let idCounter = parseInt(charData._itemIdCounter) || (items.length ? Math.max(...items.map(i => i.id)) : 0);
      let weapons = []; try { weapons = JSON.parse(charData._weapons || '[]'); } catch {}

      for (const { shopItem, qty } of resolvedItems) {
        let props = []; try { props = JSON.parse(shopItem.weaponPropertiesJson || '[]'); } catch {}
        for (let i = 0; i < qty; i++) {
          if (shopItem.itemType === 'weapon') {
            // Same maths as the sheet page (lib/weapon-attack.js). The row carries
            // the item's id (5th entry) so it follows later STR / DEX / level changes.
            const wItem = { weaponAtk: shopItem.weaponAtk, weaponDmg: shopItem.weaponDmg, weaponProperties: props };
            const magicBonus = parseInt(shopItem.weaponAtk) || 0;
            const propsStr = props.length ? props.join(', ') : '';
            const notesStr = [shopItem.notes, propsStr].filter(Boolean).join(' — ');
            const id = ++idCounter;
            weapons.push([shopItem.name, weaponAtkStr(charData, wItem), weaponDmgStr(charData, wItem), notesStr, id]);
            const rawAtk = magicBonus !== 0 ? (magicBonus > 0 ? '+' : '') + magicBonus : '';
            items.push({ id, name: shopItem.name, itemType: 'weapon', weaponAtk: rawAtk, weaponDmg: shopItem.weaponDmg || '', weaponProperties: props, armorType: 'light', acBase: 10, value: cpToGpString(shopItem.valueCp ?? 0), equipped: false, requiresAttunement: !!shopItem.requiresAttunement, attuned: false, acBonus: shopItem.acBonus ?? 0, initBonus: shopItem.initBonus ?? 0, speedBonus: shopItem.speedBonus ?? 0, notes: notesStr });
          } else {
            items.push({ id: ++idCounter, name: shopItem.name, itemType: shopItem.itemType, armorType: shopItem.armorType, acBase: shopItem.acBase ?? 10, value: cpToGpString(shopItem.valueCp ?? 0), equipped: false, requiresAttunement: !!shopItem.requiresAttunement, attuned: false, acBonus: shopItem.acBonus ?? 0, initBonus: shopItem.initBonus ?? 0, speedBonus: shopItem.speedBonus ?? 0, notes: shopItem.notes || '' });
          }
        }
      }

      charData._items = JSON.stringify(items);
      charData._weapons = JSON.stringify(weapons);
      charData._itemIdCounter = idCounter;
      charData.cp  = String(newCurrency.cp);
      charData.sp  = String(newCurrency.sp);
      charData.ep  = String(newCurrency.ep);
      charData.gp  = String(newCurrency.gp);
      charData.pp2 = String(newCurrency.pp);

      const charName = charData.name || 'Unknown';
      for (const { shopItem, qty } of resolvedItems) {
        if (shopItem.quantity !== -1) ldb.updateShopItem(shopItem.id, { quantity: shopItem.quantity - qty });
        ldb.createPurchaseLog(genId(), { charId, charName, itemName: shopItem.name, qty, totalCp: (shopItem.valueCp ?? 0) * qty, purchasedAt: new Date().toISOString() });
      }
      ldb.updateCharacter(charId, { dataJson: JSON.stringify(charData), name: charRecord.name });

      broadcast('shop', { action: 'purchase' });
      broadcast('characters', { action: 'updated', id: charId });
      res.json({ ok: true, newCurrency });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Transaction failed' }); }
  });

  app.get('/api/shop/logs', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      res.json(ldb.listPurchaseLogs().map(r => ({ id: r.id, charId: r.charId, charName: r.charName, itemName: r.itemName, qty: r.qty, totalCp: r.totalCp, purchasedAt: r.purchasedAt })));
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });
}
