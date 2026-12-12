// Written by Irmak Hakman — 2026-12-12 14:33
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

import { weaponAtkStr, weaponDmgStr } from '../../lib/weapon-attack.js';

/**
 * Treasury — the unified item catalogue that replaces the separate loot and
 * shop systems. One record per item; `mode` decides how players reach it:
 *
 *   'hidden' — DM only, invisible to players
 *   'loot'   — free, claimed once per character
 *   'shop'   — for sale while the shop is open
 *
 * An item's tag is the pile it lies in (a chest, a hoard, a merchant). The
 * treasury_piles table holds what belongs to a pile itself: the DM's note.
 *
 * Claiming and buying both produce real inventory items through the same
 * grantItems() helper, so a claimed magic sword carries its stats exactly like
 * a bought one.
 */

const MODES      = new Set(['hidden', 'loot', 'shop']);
const ITEM_TYPES = new Set(['wondrous', 'weapon', 'armor', 'shield', 'potion', 'other']);
const ARMOR_TYPES = new Set(['light', 'medium', 'heavy']);
const TAG_MAX    = 40;
const MAX_ACTIVE_TAGS = 50;

// Accepts an array, a single string, or nothing; returns a clean, deduped list.
function normalizeTags(tags) {
  const list = Array.isArray(tags) ? tags : (tags ? [tags] : []);
  return [...new Set(list.map(t => String(t).trim().slice(0, TAG_MAX)).filter(Boolean))]
    .slice(0, MAX_ACTIVE_TAGS);
}

function objFromRecord(r) {
  let weaponProperties = [];
  try { weaponProperties = JSON.parse(r.weaponPropertiesJson || '[]'); } catch {}
  return {
    id: r.id,
    name: r.name || '',
    tag: r.tag || '',
    mode: MODES.has(r.mode) ? r.mode : 'hidden',
    description: r.description || '',
    descVisible: !!r.descVisible,
    itemType: r.itemType || 'other',
    armorType: r.armorType || 'light',
    acBase: r.acBase ?? 10,
    valueCp: r.valueCp ?? 0,
    quantity: r.quantity ?? 1,
    acBonus: r.acBonus ?? 0,
    initBonus: r.initBonus ?? 0,
    speedBonus: r.speedBonus ?? 0,
    spellAtkBonus: r.spellAtkBonus ?? 0,
    spellDcBonus: r.spellDcBonus ?? 0,
    requiresAttunement: !!r.requiresAttunement,
    weaponAtk: r.weaponAtk || '',
    weaponDmg: r.weaponDmg || '',
    weaponProperties,
    imageUrl: r.imageUrl || '',
    imageThumb: r.imageThumb || '',
    imageMedium: r.imageMedium || '',
    createdAt: r.createdAt || '',
    // What players read instead of the name until the item is identified.
    unidName: r.unidName || '',
    // Charges the item holds (0 = it has none) and whether a long rest refills them.
    charges: Math.max(0, parseInt(r.charges) || 0),
    chargesRecharge: r.chargesRecharge === 'long' ? 'long' : '',
  };
}

// What an unidentified item is called. The DM can give it a second name for
// exactly this ("Dull Iron Ring"); players then see only that, and the real
// name stays on the server until the item is identified. With no second name
// the item keeps its own, flagged with a suffix — an automatic placeholder
// ("Unidentified Weapon") was tried and proved more confusing than useful.
const UNIDENTIFIED_SUFFIX = ' - (unidentified)';
function unidentifiedItemName(name) {
  return `${name || ''}${UNIDENTIFIED_SUFFIX}`;
}
/** The name a player may be shown for this item, in a message or a list. */
function shownName(item) {
  if (item.descVisible) return item.name || '';
  return item.unidName || item.name || '';
}

/**
 * Player-facing projection.
 *
 * Until the DM marks the description visible, the item is UNIDENTIFIED: the
 * player sees its name, what kind of thing it is and — so a shop still works —
 * what it costs and how many are left. Its properties (description, magic
 * bonus, damage dice, weapon properties, AC/init/speed/spell bonuses,
 * attunement) are stripped here on the server rather than hidden in the
 * browser, where they would still be readable in the network payload.
 */
function playerObj(r) {
  const full = objFromRecord(r);
  // The second name is the DM's note; an identified item has no use for it.
  const { unidName, ...o } = full;
  if (o.descVisible) return o;
  return {
    id: o.id,
    unidentified: true,
    // `alias` tells the browser the name is already the stand-in, so it does
    // not add its own "(unidentified)" to it.
    name: unidName || o.name,
    alias: !!unidName,
    mode: o.mode,
    descVisible: false,
    description: '',
    // Visible: name, kind of object, price, stock, and its picture.
    itemType: o.itemType,
    armorType: o.armorType,
    valueCp: o.valueCp,
    quantity: o.quantity,
    imageUrl: o.imageUrl,
    imageThumb: o.imageThumb,
    imageMedium: o.imageMedium,
    // Withheld — sent as neutral defaults so the client renders nothing.
    acBase: 10, acBonus: 0, initBonus: 0, speedBonus: 0,
    spellAtkBonus: 0, spellDcBonus: 0,
    requiresAttunement: false,
    weaponAtk: '', weaponDmg: '', weaponProperties: [],
    charges: 0, chargesRecharge: '',
  };
}

function sanitizeFields(body, { partial }) {
  const out = {};
  const set = (key, value) => { if (value !== undefined) out[key] = value; };
  const num = v => (v === undefined ? undefined : (Number.isFinite(+v) ? +v : 0));

  if (body.name !== undefined) out.name = String(body.name).trim();
  if (body.tag !== undefined) out.tag = String(body.tag).trim().slice(0, TAG_MAX);
  if (body.mode !== undefined) out.mode = MODES.has(body.mode) ? body.mode : 'hidden';
  if (body.description !== undefined) out.description = String(body.description);
  if (body.descVisible !== undefined) out.descVisible = !!body.descVisible;
  if (body.itemType !== undefined) out.itemType = ITEM_TYPES.has(body.itemType) ? body.itemType : 'other';
  if (body.armorType !== undefined) out.armorType = ARMOR_TYPES.has(body.armorType) ? body.armorType : 'light';
  set('acBase', num(body.acBase));
  // A price is never below zero, and stock is a count or -1 for unlimited.
  // A negative price used to pay the buyer for taking the item.
  const vcp = num(body.valueCp);
  set('valueCp', vcp === undefined ? undefined : Math.max(0, Math.trunc(vcp)));
  const qn = num(body.quantity);
  set('quantity', qn === undefined ? undefined : (qn < 0 ? -1 : Math.trunc(qn)));
  set('acBonus', num(body.acBonus));
  set('initBonus', num(body.initBonus));
  set('speedBonus', num(body.speedBonus));
  set('spellAtkBonus', num(body.spellAtkBonus));
  set('spellDcBonus', num(body.spellDcBonus));
  if (body.requiresAttunement !== undefined) out.requiresAttunement = !!body.requiresAttunement;
  if (body.weaponAtk !== undefined) out.weaponAtk = String(body.weaponAtk);
  if (body.weaponDmg !== undefined) out.weaponDmg = String(body.weaponDmg);
  if (body.weaponProperties !== undefined) {
    out.weaponPropertiesJson = JSON.stringify(Array.isArray(body.weaponProperties) ? body.weaponProperties.map(String).slice(0, 20) : []);
  }
  if (body.imageUrl !== undefined) out.imageUrl = String(body.imageUrl);
  if (body.imageThumb !== undefined) out.imageThumb = String(body.imageThumb);
  if (body.imageMedium !== undefined) out.imageMedium = String(body.imageMedium);
  if (body.unidName !== undefined) out.unidName = String(body.unidName).trim().slice(0, 120);
  if (body.charges !== undefined) out.charges = Math.max(0, Math.min(999, parseInt(body.charges) || 0));
  if (body.chargesRecharge !== undefined) out.chargesRecharge = body.chargesRecharge === 'long' ? 'long' : '';

  if (!partial) {
    // Fill the rest with defaults so a create always writes a complete row.
    const defaults = {
      name: '', tag: '', mode: 'hidden', description: '', descVisible: false,
      itemType: 'other', armorType: 'light', acBase: 10, valueCp: 0, quantity: 1,
      acBonus: 0, initBonus: 0, speedBonus: 0, spellAtkBonus: 0, spellDcBonus: 0,
      requiresAttunement: false, weaponAtk: '', weaponDmg: '', weaponPropertiesJson: '[]',
      imageUrl: '', imageThumb: '', imageMedium: '',
      unidName: '', charges: 0, chargesRecharge: '',
    };
    for (const [k, v] of Object.entries(defaults)) if (out[k] === undefined) out[k] = v;
  }
  return out;
}

function itemProps(item) {
  if (Array.isArray(item.weaponProperties)) return item.weaponProperties;
  try { return JSON.parse(item.weaponPropertiesJson || '[]'); } catch { return []; }
}

/**
 * The attack-table row for a weapon: [name, atk, damage, notes], with ATK and
 * damage resolved against this character's STR/DEX, proficiency bonus and the
 * item's magic bonus. Finesse takes the better of STR/DEX; Ammunition uses DEX.
 * Same maths as the sheet page and the save-time refresh (lib/weapon-attack.js).
 */
function weaponRowFor(charData, item, notesStr) {
  const it = { ...item, weaponProperties: itemProps(item) };
  return [item.name, weaponAtkStr(charData, it), weaponDmgStr(charData, it), notesStr];
}

function weaponNotes(item, desc) {
  const props = itemProps(item);
  return [desc, props.length ? props.join(', ') : ''].filter(Boolean).join(' — ');
}

/**
 * Build the character-inventory entries for `qty` copies of a treasury item.
 * Shared by claim (free) and purchase (paid) so both paths produce identical
 * items — this is the behaviour loot never had before the merge.
 *
 * An item the DM has not identified is stored redacted, exactly as it appeared
 * in the treasury: acquiring it must not reveal what browsing it would not.
 * `srcId` ties the copy back to the catalogue so identifyHeldCopies() can fill
 * in the real name and stats when the DM reveals it later.
 *
 * Mutates charData._items / _weapons / _itemIdCounter in place.
 */
function grantItems(charData, item, qty) {
  let items = [];   try { items   = JSON.parse(charData._items   || '[]'); } catch {}
  let weapons = []; try { weapons = JSON.parse(charData._weapons || '[]'); } catch {}
  let idCounter = parseInt(charData._itemIdCounter) || (items.length ? Math.max(...items.map(i => i.id)) : 0);

  const hidden = !item.descVisible;
  const desc = hidden ? '' : (item.description || '');

  for (let i = 0; i < qty; i++) {
    const base = {
      id: ++idCounter,
      srcId: item.id,
      // The suffix is baked into the stored name so the Items tab and the table
      // panel show it without either needing to know about the treasury.
      name: hidden ? (item.unidName || unidentifiedItemName(item.name)) : item.name,
      value: cpToGpStringSafe(item.valueCp ?? 0),
      equipped: false,
      attuned: false,
      requiresAttunement: hidden ? false : !!item.requiresAttunement,
      acBonus: hidden ? 0 : (item.acBonus ?? 0),
      initBonus: hidden ? 0 : (item.initBonus ?? 0),
      speedBonus: hidden ? 0 : (item.speedBonus ?? 0),
      spellAtkBonus: hidden ? 0 : (item.spellAtkBonus ?? 0),
      spellDcBonus: hidden ? 0 : (item.spellDcBonus ?? 0),
      img: item.imageUrl || '',
      imgThumb: item.imageThumb || '',
      // Charges are a property like any other: unknown until identified.
      charges: hidden ? 0 : (parseInt(item.charges) || 0),
      chargesUsed: 0,
      chargesRecharge: hidden ? '' : (item.chargesRecharge || ''),
    };

    if (hidden) {
      // No attack row: the damage dice are part of what is being withheld.
      items.push({
        ...base, unidentified: true,
        itemType: item.itemType || 'other', armorType: item.armorType || 'light',
        acBase: 10, weaponAtk: '', weaponDmg: '', notes: '',
      });
    } else if (item.itemType === 'weapon') {
      const notesStr = weaponNotes(item, desc);
      // The attack row carries the item's id (5th entry), as the sheet's own
      // weapons do, so editing or deleting the item updates that row.
      weapons.push([...weaponRowFor(charData, item, notesStr), base.id]);
      // A plain number, as the sheet's item editor keeps it ("2", not "+2").
      const magicBonus = parseInt(item.weaponAtk) || 0;
      items.push({ ...base, itemType: 'weapon', weaponAtk: magicBonus ? String(magicBonus) : '', weaponDmg: item.weaponDmg || '',
                   weaponProperties: itemProps(item), armorType: 'light', acBase: 10, notes: notesStr });
    } else {
      items.push({ ...base, itemType: item.itemType || 'other', armorType: item.armorType || 'light', acBase: item.acBase ?? 10, notes: desc });
    }
  }

  charData._items = JSON.stringify(items);
  charData._weapons = JSON.stringify(weapons);
  charData._itemIdCounter = idCounter;
}

/**
 * Upgrade every already-granted copy of an item in place when the DM reveals
 * its description. Without this, a player who claimed something unidentified
 * would keep holding a nameless, statless object forever.
 * Returns the ids of characters whose sheets changed.
 */
function identifyHeldCopies(characters, item) {
  const touched = [];
  for (const c of characters) {
    let data = {};
    try { data = JSON.parse(c.dataJson || '{}'); } catch { continue; }
    let its = [];
    try { its = JSON.parse(data._items || '[]'); } catch { continue; }
    const holds = its.filter(i => i && i.srcId === item.id && i.unidentified);
    if (holds.length === 0) continue;
    let weapons = [];
    try { weapons = JSON.parse(data._weapons || '[]'); } catch {}

    for (const held of holds) {
      held.name = item.name;
      held.itemType = item.itemType;
      held.armorType = item.armorType;
      held.acBase = item.acBase ?? 10;
      held.acBonus = item.acBonus ?? 0;
      held.initBonus = item.initBonus ?? 0;
      held.speedBonus = item.speedBonus ?? 0;
      held.spellAtkBonus = item.spellAtkBonus ?? 0;
      held.spellDcBonus = item.spellDcBonus ?? 0;
      held.requiresAttunement = !!item.requiresAttunement;
      held.charges = parseInt(item.charges) || 0;
      held.chargesUsed = 0;
      held.chargesRecharge = item.chargesRecharge || '';
      if (item.itemType === 'weapon') {
        const notesStr = weaponNotes(item, item.description || '');
        held.notes = notesStr;
        const magicBonus = parseInt(item.weaponAtk) || 0;
        held.weaponAtk = magicBonus ? String(magicBonus) : '';
        held.weaponDmg = item.weaponDmg || '';
        held.weaponProperties = itemProps(item);
        weapons.push([...weaponRowFor(data, item, notesStr), held.id]);
      } else {
        held.notes = item.description || '';
      }
      delete held.unidentified;
    }

    data._items = JSON.stringify(its);
    data._weapons = JSON.stringify(weapons);
    touched.push({ char: c, dataJson: JSON.stringify(data) });
  }
  return touched;
}

/**
 * Keep the name on unidentified copies players already hold in step with the
 * catalogue. A copy is stamped with the name it was handed over under, so
 * without this a second name the DM adds (or changes) later would never reach
 * the bags that already hold the item — they would go on showing the real one.
 * Returns the characters whose sheets changed.
 */
function renameHeldCopies(characters, item) {
  const wanted = item.unidName || unidentifiedItemName(item.name);
  const touched = [];
  for (const c of characters) {
    let data = {};
    try { data = JSON.parse(c.dataJson || '{}'); } catch { continue; }
    let its = [];
    try { its = JSON.parse(data._items || '[]'); } catch { continue; }
    let changed = false;
    for (const held of its) {
      if (held && held.srcId === item.id && held.unidentified && held.name !== wanted) {
        held.name = wanted;
        changed = true;
      }
    }
    if (!changed) continue;
    data._items = JSON.stringify(its);
    touched.push({ char: c, dataJson: JSON.stringify(data) });
  }
  return touched;
}

/**
 * The reverse of identifyHeldCopies(), for an item the DM identified by
 * mistake: every identified copy players hold goes back to what grantItems()
 * stores for an unidentified one: the stand-in name, no description, no
 * bonuses, no charges and no attack row. A copy is also taken off and out of
 * attunement, because the bonuses that made it worth wearing are now unknown.
 * Returns the characters whose sheets changed.
 */
function unidentifyHeldCopies(characters, item) {
  const touched = [];
  for (const c of characters) {
    let data = {};
    try { data = JSON.parse(c.dataJson || '{}'); } catch { continue; }
    let its = [];
    try { its = JSON.parse(data._items || '[]'); } catch { continue; }
    const holds = its.filter(i => i && i.srcId === item.id && !i.unidentified);
    if (holds.length === 0) continue;
    let weapons = [];
    try { weapons = JSON.parse(data._weapons || '[]'); } catch {}

    // An identified weapon copy added one attack row under the item's name;
    // take as many such rows back as there are weapon copies.
    let rows = holds.filter(h => h.itemType === 'weapon').length;
    if (rows) weapons = weapons.filter(w => !(rows > 0 && Array.isArray(w) && w[0] === item.name && rows--));

    for (const held of holds) {
      Object.assign(held, {
        name: item.unidName || unidentifiedItemName(item.name),
        unidentified: true,
        equipped: false, attuned: false, requiresAttunement: false,
        acBase: 10, acBonus: 0, initBonus: 0, speedBonus: 0, spellAtkBonus: 0, spellDcBonus: 0,
        weaponAtk: '', weaponDmg: '', weaponProperties: [], notes: '',
        charges: 0, chargesUsed: 0, chargesRecharge: '',
      });
    }

    data._items = JSON.stringify(its);
    data._weapons = JSON.stringify(weapons);
    touched.push({ char: c, dataJson: JSON.stringify(data) });
  }
  return touched;
}

// Local copy so grantItems stays usable without threading ctx through it.
function cpToGpStringSafe(valueCp) {
  if (!valueCp) return '0 gp';
  if (valueCp % 100 === 0) return `${valueCp / 100} gp`;
  return `${(valueCp / 100).toFixed(2)} gp`;
}

export default function register(app, ctx) {
  const {
    ldb, genId,
    masterAuth, charAuth, getCharacter,
    getShopConfig, deductCurrency,
    processImageSizes, deleteUploadFile, readUploadAsBase64, extToMime,
    IMAGE_MIME, MAX_MEDIA_BYTES,
    broadcast,
  } = ctx;

  // ── Storage helpers ─────────────────────────────────────────────────────────
  // Thin names over the campaign database, kept because the routes below read
  // better for them than for the raw ldb calls.
  async function listAll()               { return ldb.listTreasuryItems(); }
  async function getOne(id)              { return ldb.getTreasuryItem(id); }
  async function getMany(ids)            { return ldb.getTreasuryItemsByIds(ids); }
  async function createOne(id, fields)   { return ldb.createTreasuryItem(id, fields); }
  async function updateOne(id, fields)   { return ldb.updateTreasuryItem(id, fields); }
  async function deleteOne(id)           { return ldb.deleteTreasuryItem(id); }
  // ── Free-loot requests ──────────────────────────────────────────────────────
  // A player asks for a piece of free loot; the DM decides who gets it. Nothing
  // reaches an inventory until an approval, so these rows are just intent.
  async function listRequests(status)          { return ldb.listTreasuryRequests(status); }
  async function requestsForItem(itemId, st)   { return ldb.listTreasuryRequestsForItem(itemId, st); }
  async function getRequest(id)                { return ldb.getTreasuryRequest(id); }
  async function createRequest(id, fields)     { return ldb.createTreasuryRequest(id, fields); }
  async function updateRequest(id, fields)     { return ldb.updateTreasuryRequest(id, fields); }
  async function declinePendingFor(itemId, at) { return ldb.declinePendingTreasuryRequests(itemId, at); }

  /**
   * Who has their name on each of these items, as {itemId: [{id, charId, charName}]}.
   * Requests from characters that no longer exist are dropped rather than shown
   * as a ghost name nobody can approve.
   */
  async function pendingByItem(itemIds) {
    const wanted = new Set(itemIds);
    if (wanted.size === 0) return {};
    const rows = (await listRequests('pending')).filter(r => wanted.has(r.itemId));
    if (rows.length === 0) return {};
    const characters = ldb.listCharacters();
    const liveIds = new Set(characters.map(c => c.id));
    const out = {};
    for (const r of rows) {
      if (!liveIds.has(r.charId)) continue;
      (out[r.itemId] ||= []).push({ id: r.id, charId: r.charId, charName: r.charName || '' });
    }
    return out;
  }

  async function claimedIdsFor(charId) {
    return ldb.listClaimedItemIds(charId);
  }

  // Push a newly-revealed item's real name and stats onto every character
  // already holding an unidentified copy, then tell their sheets to refresh.
  async function identifyForEveryone(record) {
    const item = objFromRecord(record);
    const characters = ldb.listCharacters();
    const touched = identifyHeldCopies(characters, item);
    if (touched.length === 0) return;
    for (const { char, dataJson } of touched) ldb.updateCharacter(char.id, { dataJson, name: char.name });
    for (const { char } of touched) broadcast('characters', { action: 'updated', id: char.id });
  }

  // Remove an item's image files from disk. Safe to call when there is no image.
  function dropImageFiles(record) {
    for (const url of [record?.imageUrl, record?.imageThumb, record?.imageMedium]) {
      if (url) deleteUploadFile(url);
    }
  }

  // ── Player view ─────────────────────────────────────────────────────────────
  app.get('/api/treasury', async (req, res) => {
    try {
      const cfg = await getShopConfig();
      const all = await listAll();

      // quantity 0 means the pool is exhausted, same rule as the shop.
      const loot = all.filter(r => r.mode === 'loot' && r.quantity !== 0).map(playerObj);

      let shop = [];
      if (cfg.isOpen) {
        shop = all.filter(r => r.mode === 'shop' && r.quantity !== 0);
        // An empty tag list means the whole shop is open; otherwise only the
        // selected tags are on sale.
        const openTags = cfg.activeTags || [];
        if (openTags.length) shop = shop.filter(r => openTags.includes(r.tag || ''));
        shop = shop
          .map(playerObj)
          // Sorted by the name the player sees, so the order gives nothing away.
          .sort((a, b) => (a.itemType || '').localeCompare(b.itemType || '') || (a.name || '').localeCompare(b.name || ''));
      }

      // Claim history is only disclosed to a caller who proves they are that
      // character; anonymous callers just get an empty list.
      let claimedIds = [];
      const charId = req.headers['x-character-id'];
      if (charId && (await charAuth(charId, req)) === 200) claimedIds = await claimedIdsFor(charId);

      // Who has asked for each piece of loot. Deliberately shown to the whole
      // party: seeing that three people want the same sword is what lets them
      // sort it out before the DM has to.
      const requests = await pendingByItem(loot.map(i => i.id));
      for (const item of loot) item.requesters = requests[item.id] || [];
      const myRequestIds = charId
        ? loot.filter(i => i.requesters.some(r => r.charId === charId)).map(i => i.id)
        : [];

      res.json({
        shopOpen: !!cfg.isOpen,
        activeTag: cfg.activeTag || '',            // legacy single value
        activeTags: cfg.activeTags || [],
        loot, shop, claimedIds, myRequestIds,
      });
    } catch (err) { console.error('GET /api/treasury:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // Description-reveal sync: lets an already-held item pick up a description the
  // DM revealed after the fact.
  app.get('/api/treasury/visibility', async (req, res) => {
    try {
      const all = await listAll();
      const map = {};
      // The description of an unrevealed item is withheld here too — this route
      // is public, so returning it would hand out exactly what the unidentified
      // treatment is meant to keep back.
      for (const r of all) {
        const visible = !!r.descVisible;
        map[r.id] = { descVisible: visible, description: visible ? (r.description || '') : '' };
      }
      res.json(map);
    } catch (err) { console.error('GET /api/treasury/visibility:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── DM catalogue ────────────────────────────────────────────────────────────
  app.get('/api/treasury/all', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const all = await listAll();
      res.json(all.map(objFromRecord));
    } catch (err) { console.error('GET /api/treasury/all:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.get('/api/treasury/status', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const cfg = await getShopConfig();
      res.json({ isOpen: cfg.isOpen, activeTag: cfg.activeTag, activeTags: cfg.activeTags || [] });
    } catch (err) { console.error('GET /api/treasury/status:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/treasury/status', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const isOpen = !!(req.body?.isOpen);
      // The shop can be open for several tags at once. `activeTags` is the
      // current field; a lone `activeTag` is still accepted. Closing clears both.
      const raw = req.body?.activeTags !== undefined ? req.body.activeTags : req.body?.activeTag;
      const activeTags = isOpen ? normalizeTags(raw) : [];
      const activeTag = activeTags[0] || '';
      ldb.setShopConfig(isOpen, activeTags);
      broadcast('treasury', { action: 'statusChanged', isOpen, activeTag, activeTags });
      ctx.notify?.({
        to: 'players', kind: isOpen ? 'shop-open' : 'shop-closed', priority: 'alert',
        title: isOpen ? 'The shop is open' : 'The shop has closed',
        body: isOpen && activeTags.length ? 'Selling: ' + activeTags.join(', ') : '',
        data: { href: '/index.html' },
      });
      res.json({ ok: true, isOpen, activeTag, activeTags });
    } catch (err) { console.error('PUT /api/treasury/status:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/treasury', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const fields = sanitizeFields(req.body || {}, { partial: false });
      if (!fields.name) return res.status(400).json({ error: 'Name required' });
      fields.createdAt = new Date().toISOString();
      const newId = genId();
      await createOne(newId, fields);
      broadcast('treasury', { action: 'created', id: newId });
      res.json({ id: newId, ok: true });
    } catch (err) { console.error('POST /api/treasury:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/treasury/:id', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const existing = await getOne(req.params.id);
      if (!existing) return res.status(404).json({ error: 'Not found' });
      const update = sanitizeFields(req.body || {}, { partial: true });
      if (Object.keys(update).length === 0) return res.status(400).json({ error: 'Nothing to update' });
      // Replacing or clearing the image leaves the old files orphaned otherwise.
      if (update.imageUrl !== undefined && update.imageUrl !== existing.imageUrl) dropImageFiles(existing);
      await updateOne(req.params.id, update);

      // Revealing the description identifies every copy players already hold.
      const revealed = update.descVisible === true && !existing.descVisible;
      if (revealed) await identifyForEveryone({ ...existing, ...update, id: req.params.id });

      // Taking it back hides it again on every copy players hold.
      if (update.descVisible === false && existing.descVisible) {
        const touched = unidentifyHeldCopies(ldb.listCharacters(), objFromRecord({ ...existing, ...update, id: req.params.id }));
        for (const { char, dataJson } of touched) ldb.updateCharacter(char.id, { dataJson, name: char.name });
        for (const { char } of touched) broadcast('characters', { action: 'updated', id: char.id });
      }

      // Still unidentified, but called something else now: rename the copies
      // players hold, so nobody keeps reading a name they should not have.
      const after = objFromRecord({ ...existing, ...update, id: req.params.id });
      if (!after.descVisible && (update.unidName !== undefined || update.name !== undefined)) {
        const touched = renameHeldCopies(ldb.listCharacters(), after);
        for (const { char, dataJson } of touched) ldb.updateCharacter(char.id, { dataJson, name: char.name });
        for (const { char } of touched) broadcast('characters', { action: 'updated', id: char.id, keys: ['_items'] });
      }

      // Anyone queued for an item that has stopped being free loot is told no
      // now, rather than sitting in the DM's queue as an unapprovable row.
      if (existing.mode === 'loot' && update.mode !== undefined && update.mode !== 'loot') {
        await declinePendingFor(req.params.id, new Date().toISOString());
      }

      broadcast('treasury', { action: 'updated', id: req.params.id });
      res.json({ ok: true });
    } catch (err) { console.error('PUT /api/treasury/:id:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // A copy of an item, for the next potion or +1 sword. The copy starts hidden
  // whatever the original was — it is unfinished until the DM has renamed it —
  // and gets its own picture files, because deleting either item deletes that
  // item's files.
  app.post('/api/treasury/:id/duplicate', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const src = await getOne(req.params.id);
      if (!src) return res.status(404).json({ error: 'Not found' });
      const { id: _id, createdAt: _at, imageUrl, imageThumb: _t, imageMedium: _m, ...fields } = src;
      const copy = {
        ...fields,
        name: `${src.name || 'Item'} (copy)`.slice(0, 200),
        mode: 'hidden',
        imageUrl: '', imageThumb: '', imageMedium: '',
        createdAt: new Date().toISOString(),
      };
      if (imageUrl) {
        try {
          const b64 = readUploadAsBase64?.(imageUrl);
          if (b64) {
            const urls = await processImageSizes(extToMime(imageUrl), Buffer.from(b64, 'base64'), 'treasury', genId());
            copy.imageUrl = urls.original; copy.imageThumb = urls.thumb; copy.imageMedium = urls.medium;
          }
        } catch (e) { console.error('duplicate: picture not copied:', e.message); }
      }
      const newId = genId();
      await createOne(newId, copy);
      broadcast('treasury', { action: 'created', id: newId });
      res.json({ ok: true, id: newId });
    } catch (err) { console.error('POST /api/treasury/:id/duplicate:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // Hand an item straight to a character, with no request and whatever mode it
  // is in — the DM deciding at the table. It is built by the same helper as a
  // claim or a purchase, so an unidentified item arrives unidentified. Stock
  // counts down where it is finite but never blocks the DM: giving the last
  // one, or one more than there is, still works.
  app.post('/api/treasury/:id/give', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { charId } = req.body || {};
      const qty = Number(req.body?.quantity ?? 1);
      if (!charId) return res.status(400).json({ error: 'charId required' });
      if (!Number.isInteger(qty) || qty < 1 || qty > 100) return res.status(400).json({ error: 'Invalid quantity' });
      const item = await getOne(req.params.id);
      if (!item) return res.status(404).json({ error: 'Not found' });
      const charRecord = await getCharacter(charId);
      if (!charRecord) return res.status(404).json({ error: 'Character not found' });
      let charData = {};
      try { charData = JSON.parse(charRecord.dataJson || '{}'); } catch {}

      grantItems(charData, objFromRecord(item), qty);
      const now = new Date().toISOString();
      const charName = charData.name || charRecord.name || 'Unknown';
      ldb.updateCharacter(charId, { dataJson: JSON.stringify(charData), name: charRecord.name });
      for (let n = 0; n < qty; n++) {
        ldb.createLootLog(genId(), { charId, charName, itemName: item.name, itemId: item.id, claimedAt: now });
      }

      // Free loot that runs out leaves the pool, exactly as on an approval, and
      // anyone still waiting for it is told no.
      let left = item.quantity;
      let declined = 0;
      if (item.quantity !== -1) {
        left = Math.max(0, item.quantity - qty);
        const gone = left === 0 && item.mode === 'loot';
        ldb.updateTreasuryItem(item.id, gone ? { quantity: 0, mode: 'hidden' } : { quantity: left });
        if (gone) declined = await declinePendingFor(item.id, now);
      }

      broadcast('characters', { action: 'updated', id: charId });
      broadcast('treasury', { action: 'approved', itemId: item.id, charId });
      const given = item.descVisible ? item.name : (item.unidName || 'an unidentified item');
      ctx.notify?.({
        to: charId, kind: 'loot-granted', priority: 'alert',
        title: 'The DM gave you ' + given + (qty > 1 ? ' ×' + qty : ''),
        body: 'It is in your inventory now.',
        data: { href: '/index.html' },
      });
      res.json({ ok: true, quantity: left, declined });
    } catch (err) { console.error('POST /api/treasury/:id/give:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/treasury/:id', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const existing = await getOne(req.params.id);
      if (!existing) return res.status(404).json({ error: 'Not found' });
      await deleteOne(req.params.id);
      await declinePendingFor(req.params.id, new Date().toISOString());
      broadcast('treasury', { action: 'deleted', id: req.params.id });
      // Undo brings the item back as it was. Its image files stay until the
      // undo window ends, so they can come back with it; without an undo
      // registry they go at once, as before. Declined requests stay declined.
      const undoInfo = ctx.undo ? ctx.undo.register({
        campaignId: ctx.currentCampaignId ? ctx.currentCampaignId() : '',
        ownerCharId: '',
        label: `Deleted ${existing.name || 'an item'}`,
        onExpire: () => dropImageFiles(existing),
        run: async () => {
          if (await getOne(existing.id)) return;
          const { id: _id, ...fields } = existing;
          await createOne(existing.id, fields);
          await updateOne(existing.id, fields);   // every column, including ones added later
          broadcast('treasury', { action: 'created', id: existing.id });
        },
      }) : (dropImageFiles(existing), null);
      res.json({ ok: true, ...(undoInfo || {}) });
    } catch (err) { console.error('DELETE /api/treasury/:id:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Bulk operations ─────────────────────────────────────────────────────────
  app.post('/api/treasury/bulk-update-tag', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { ids, tag } = req.body || {};
      if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids array required' });
      const tagStr = tag !== undefined ? String(tag).trim().slice(0, TAG_MAX) : '';
      ldb.bulkUpdateTreasuryTag(ids, tagStr);
      broadcast('treasury', { action: 'bulk-updated' });
      res.json({ ok: true, count: ids.length });
    } catch (err) { console.error('POST /api/treasury/bulk-update-tag:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/treasury/bulk-mode', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { ids, mode } = req.body || {};
      if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids array required' });
      if (!MODES.has(mode)) return res.status(400).json({ error: 'Invalid mode' });
      ldb.bulkUpdateTreasuryMode(ids, mode);
      // Same rule as the single-item edit: leaving the loot pool closes the queue.
      if (mode !== 'loot') {
        const at = new Date().toISOString();
        for (const id of ids) await declinePendingFor(id, at);
      }
      broadcast('treasury', { action: 'bulk-updated' });
      res.json({ ok: true, count: ids.length });
    } catch (err) { console.error('POST /api/treasury/bulk-mode:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/treasury/bulk-delete', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { ids } = req.body || {};
      if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids array required' });
      const rows = await getMany(ids);
      for (const r of rows) dropImageFiles(r);
      ldb.bulkDeleteTreasuryItems(ids);
      {
        const at = new Date().toISOString();
        for (const id of ids) await declinePendingFor(id, at);
      }
      broadcast('treasury', { action: 'bulk-updated' });
      res.json({ ok: true, count: ids.length });
    } catch (err) { console.error('POST /api/treasury/bulk-delete:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Piles ───────────────────────────────────────────────────────────────────
  // A pile is a tag. Its items say which pile they are in; a pile row adds a
  // note and lets a pile exist before anything is put in it. Tags travel in
  // the body, not the path, because a pile can be called anything.
  const pileTag = t => String(t ?? '').trim().slice(0, TAG_MAX);
  const NOTE_MAX = 2000;

  app.get('/api/treasury/piles', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      res.json(ldb.listTreasuryPiles());
    } catch (err) { console.error('GET /api/treasury/piles:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // Make a pile, or change its note. `newTag` renames it, moving its items.
  // POST rather than PUT: PUT /api/treasury/:id above would take the request.
  app.post('/api/treasury/piles', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const tag = pileTag(req.body?.tag);
      if (!tag) return res.status(400).json({ error: 'A pile needs a name' });
      const note = req.body?.note !== undefined ? String(req.body.note).slice(0, NOTE_MAX) : undefined;
      let at = tag;
      if (req.body?.newTag !== undefined) {
        at = pileTag(req.body.newTag);
        if (!at) return res.status(400).json({ error: 'A pile needs a name' });
        if (at !== tag) ldb.renameTreasuryPile(tag, at);
      }
      ldb.upsertTreasuryPile(at, note);
      broadcast('treasury', { action: 'piles' });
      res.json({ ok: true, tag: at });
    } catch (err) { console.error('POST /api/treasury/piles:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // Remove a pile. Its items go to Unsorted, or with deleteItems are deleted.
  app.post('/api/treasury/piles/delete', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const tag = pileTag(req.body?.tag);
      if (!tag) return res.status(400).json({ error: 'tag required' });
      const inPile = (await listAll()).filter(r => (r.tag || '') === tag);
      if (req.body?.deleteItems) {
        for (const r of inPile) dropImageFiles(r);
        ldb.bulkDeleteTreasuryItems(inPile.map(r => r.id));
        const at = new Date().toISOString();
        for (const r of inPile) await declinePendingFor(r.id, at);
        ldb.deleteTreasuryPile(tag);
      } else {
        ldb.renameTreasuryPile(tag, '');
      }
      broadcast('treasury', { action: 'bulk-updated' });
      res.json({ ok: true, count: inPile.length });
    } catch (err) { console.error('POST /api/treasury/piles/delete:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // Hand several items out at once: a whole pile to one character, or split
  // between them. The same rules as one Give, applied per item; each character
  // gets one notification for everything they received.
  app.post('/api/treasury/give-many', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const grants = req.body?.grants;
      if (!Array.isArray(grants) || grants.length === 0 || grants.length > 200) return res.status(400).json({ error: 'grants array required' });
      for (const g of grants) {
        const q = Number(g?.quantity ?? 1);
        if (!g || !g.itemId || !g.charId || !Number.isInteger(q) || q < 1 || q > 100) return res.status(400).json({ error: 'Invalid grant' });
      }
      const items = await getMany([...new Set(grants.map(g => g.itemId))]);
      const itemById = new Map(items.map(i => [i.id, i]));
      const chars = new Map();
      for (const charId of new Set(grants.map(g => g.charId))) {
        const rec = await getCharacter(charId);
        if (!rec) return res.status(404).json({ error: 'Character not found' });
        let data = {}; try { data = JSON.parse(rec.dataJson || '{}'); } catch {}
        chars.set(charId, { rec, data, got: [] });
      }
      if (grants.some(g => !itemById.has(g.itemId))) return res.status(404).json({ error: 'Not found' });

      const now = new Date().toISOString();
      const left = new Map(items.map(i => [i.id, i.quantity]));
      for (const g of grants) {
        const item = itemById.get(g.itemId);
        const c = chars.get(g.charId);
        const qty = Number(g.quantity ?? 1);
        grantItems(c.data, objFromRecord(item), qty);
        const charName = c.data.name || c.rec.name || 'Unknown';
        for (let n = 0; n < qty; n++) ldb.createLootLog(genId(), { charId: g.charId, charName, itemName: item.name, itemId: item.id, claimedAt: now });
        const shown = item.descVisible ? item.name : (item.unidName || 'an unidentified item');
        c.got.push(shown + (qty > 1 ? ' ×' + qty : ''));
        if (left.get(item.id) !== -1) left.set(item.id, Math.max(0, left.get(item.id) - qty));
      }
      let declined = 0;
      for (const item of items) {
        if (item.quantity === -1) continue;
        const q = left.get(item.id);
        const gone = q === 0 && item.mode === 'loot';
        ldb.updateTreasuryItem(item.id, gone ? { quantity: 0, mode: 'hidden' } : { quantity: q });
        if (gone) declined += await declinePendingFor(item.id, now);
      }
      for (const [charId, c] of chars) {
        ldb.updateCharacter(charId, { dataJson: JSON.stringify(c.data), name: c.rec.name });
        broadcast('characters', { action: 'updated', id: charId });
        ctx.notify?.({
          to: charId, kind: 'loot-granted', priority: 'alert',
          title: c.got.length === 1 ? 'The DM gave you ' + c.got[0] : `The DM gave you ${c.got.length} items`,
          body: c.got.length === 1 ? 'It is in your inventory now.' : c.got.join(', '),
          data: { href: '/index.html' },
        });
      }
      broadcast('treasury', { action: 'approved' });
      res.json({ ok: true, count: grants.length, declined });
    } catch (err) { console.error('POST /api/treasury/give-many:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // Bulk text import — one item per blank-line-separated block, first line is
  // the name and the rest is the description. Imports stay hidden until the DM
  // decides how to distribute them.
  app.post('/api/treasury/import', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { text, tag = '', mode = 'hidden' } = req.body || {};
      if (!text) return res.status(400).json({ error: 'Text required' });
      const tagStr = String(tag).trim().slice(0, TAG_MAX);
      const modeStr = MODES.has(mode) ? mode : 'hidden';
      const blocks = String(text).split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
      const rows = [];
      for (const block of blocks) {
        const lines = block.split('\n');
        const name = lines[0].trim();
        if (!name) continue;
        rows.push({
          id: genId(),
          fields: sanitizeFields({
            name,
            description: lines.slice(1).join('\n').trim(),
            tag: tagStr,
            mode: modeStr,
          }, { partial: false }),
        });
      }
      if (rows.length === 0) return res.status(400).json({ error: 'No valid items found' });
      // Stagger createdAt so the imported batch keeps its pasted order.
      const t0 = Date.now();
      rows.forEach((r, i) => { r.fields.createdAt = new Date(t0 + i).toISOString(); });
      ldb.bulkCreateTreasuryItems(rows);
      broadcast('treasury', { action: 'imported' });
      res.json({ ok: true, count: rows.length });
    } catch (err) { console.error('POST /api/treasury/import:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Item image upload ───────────────────────────────────────────────────────
  // Mirrors POST /api/calendar/media, but images only. Returns the three sizes;
  // the client saves them onto the item with a follow-up PUT.
  app.post('/api/treasury/media', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { dataUrl } = req.body || {};
      const m = typeof dataUrl === 'string' && dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
      if (!m) return res.status(400).json({ error: 'Invalid data URL' });
      const mime = m[1];
      if (!IMAGE_MIME.has(mime)) return res.status(400).json({ error: 'Images only (jpeg, png, gif, webp)' });
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > MAX_MEDIA_BYTES) return res.status(413).json({ error: 'Image too large' });
      const urls = await processImageSizes(mime, buf, 'treasury', genId());
      res.json({ url: urls.original, thumb: urls.thumb, medium: urls.medium });
    } catch (err) { console.error('POST /api/treasury/media:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Request free loot ───────────────────────────────────────────────────────
  // Players no longer take free loot: they put their name on it and the DM
  // decides. Nothing here touches an inventory.
  async function requestLoot(req, res) {
    try {
      const { charId, items: wanted } = req.body || {};
      if (!charId || !Array.isArray(wanted) || wanted.length === 0)
        return res.status(400).json({ error: 'charId and items required' });

      const status = await charAuth(charId, req);
      if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });

      const charRecord = await getCharacter(charId);
      if (!charRecord) return res.status(404).json({ error: 'Character not found' });
      let charData = {};
      try { charData = JSON.parse(charRecord.dataJson || '{}'); } catch {}
      const charName = charData.name || charRecord.name || 'Unknown';

      const ids = wanted.map(i => i.id).filter(Boolean);
      const rows = await getMany(ids);
      const byId = {};
      for (const r of rows) byId[r.id] = r;

      // Same claim-once rule as before, read from the grant log so it survives
      // the player editing their own sheet.
      const already = new Set(await claimedIdsFor(charId));
      const mine = new Set((await listRequests('pending')).filter(r => r.charId === charId).map(r => r.itemId));

      const now = new Date().toISOString();
      const made = [];
      for (const id of ids) {
        const item = byId[id];
        // quantity 0 means the pool is spent, so there is nothing left to ask for.
        if (!item || item.mode !== 'loot' || item.quantity === 0) continue;
        if (already.has(id) || mine.has(id)) continue;
        mine.add(id);
        await createRequest(genId(), { itemId: id, charId, charName, status: 'pending', requestedAt: now, decidedAt: '' });
        made.push(item);
      }
      if (made.length === 0) return res.status(400).json({ error: 'Nothing available to request' });

      // The DM is the only one who can act on this, so only the DM is told.
      ctx.notify?.({
        to: 'dm', kind: 'loot-requested', priority: 'alert', actorName: charName,
        title: charName + (made.length === 1 ? ' wants ' + (made[0].descVisible ? made[0].name : 'an unidentified item')
                                             : ' wants ' + made.length + ' items'),
        body: 'Waiting for your approval.',
        data: { href: '/treasury.html' },
      });

      broadcast('treasury', { action: 'requested' });
      res.json({ ok: true, count: made.length });
    } catch (err) { console.error('POST /api/treasury/request:', err); res.status(500).json({ error: 'Server error' }); }
  }

  app.post('/api/treasury/request', requestLoot);
  // The old claim URL now registers a request instead of granting. A client
  // still running cached pre-approval code therefore cannot self-grant; the
  // worst it does is queue a request and show its own success message.
  app.post('/api/treasury/claim', requestLoot);

  app.post('/api/treasury/request/withdraw', async (req, res) => {
    try {
      const { charId, itemId } = req.body || {};
      if (!charId || !itemId) return res.status(400).json({ error: 'charId and itemId required' });

      const status = await charAuth(charId, req);
      if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });

      const open = (await requestsForItem(itemId, 'pending')).filter(r => r.charId === charId);
      if (open.length === 0) return res.status(404).json({ error: 'No pending request' });
      for (const r of open) {
        ldb.deleteTreasuryRequest(r.id);
      }

      broadcast('treasury', { action: 'requested' });
      res.json({ ok: true });
    } catch (err) { console.error('POST /api/treasury/request/withdraw:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── The DM's queue ──────────────────────────────────────────────────────────
  app.get('/api/treasury/requests', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const rows = await listRequests('pending');
      const items = await listAll();
      const byId = {};
      for (const i of items) byId[i.id] = i;
      // An item can be deleted out from under a request; those rows would be
      // un-approvable, so they are not offered.
      const out = rows
        .filter(r => byId[r.itemId])
        .map(r => ({
          id: r.id, itemId: r.itemId, charId: r.charId, charName: r.charName || '',
          requestedAt: r.requestedAt,
          itemName: byId[r.itemId].name || '',
          itemThumb: byId[r.itemId].imageThumb || '',
          mode: byId[r.itemId].mode,
          quantity: byId[r.itemId].quantity,
          descVisible: !!byId[r.itemId].descVisible,
        }));
      res.json(out);
    } catch (err) { console.error('GET /api/treasury/requests:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/treasury/requests/:id/approve', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const reqRow = await getRequest(req.params.id);
      if (!reqRow) return res.status(404).json({ error: 'Request not found' });
      if (reqRow.status !== 'pending') return res.status(409).json({ error: 'Already decided' });

      const item = await getOne(reqRow.itemId);
      if (!item) return res.status(404).json({ error: 'Item no longer exists' });
      if (item.mode !== 'loot' || item.quantity === 0)
        return res.status(409).json({ error: 'Item is no longer free loot' });

      const charRecord = await getCharacter(reqRow.charId);
      if (!charRecord) return res.status(404).json({ error: 'Character not found' });
      let charData = {};
      try { charData = JSON.parse(charRecord.dataJson || '{}'); } catch {}

      // The item is built by the same helper the shop uses, so an approved
      // piece of loot carries identical stats — and an unidentified one stays
      // unidentified in the player's bag.
      grantItems(charData, objFromRecord(item), 1);
      const now = new Date().toISOString();
      const charName = charData.name || charRecord.name || reqRow.charName || 'Unknown';

      // Stock governs how many characters can be given one: -1 is an open offer,
      // a finite count decrements and the item leaves the pool at zero.
      const left = item.quantity === -1 ? -1 : item.quantity - 1;
      const stockUpdate = item.quantity === -1 ? null
        : (left <= 0 ? { quantity: 0, mode: 'hidden' } : { quantity: left });
      const exhausted = item.quantity !== -1 && left <= 0;

      ldb.updateCharacter(reqRow.charId, { dataJson: JSON.stringify(charData), name: charRecord.name });
      if (stockUpdate) ldb.updateTreasuryItem(item.id, stockUpdate);
      ldb.createLootLog(genId(), { charId: reqRow.charId, charName, itemName: item.name, itemId: item.id, claimedAt: now });
      ldb.updateTreasuryRequest(reqRow.id, { status: 'approved', decidedAt: now });

      // Once the last one is handed out there is nothing left to compete for,
      // so everybody still waiting is told no rather than left hanging.
      let declined = 0;
      if (exhausted) declined = await declinePendingFor(item.id, now);

      broadcast('characters', { action: 'updated', id: reqRow.charId });
      broadcast('treasury', { action: 'approved', itemId: item.id, charId: reqRow.charId });

      // The player is somewhere else in the app when this lands, so tell them.
      const given = item.descVisible ? item.name : (item.unidName || 'an unidentified item');
      ctx.notify?.({
        to: reqRow.charId, kind: 'loot-granted', priority: 'alert',
        title: 'The DM gave you ' + given,
        body: 'It is in your inventory now.',
        data: { href: '/index.html' },
      });
      // Everyone who was passed over finds out too, rather than watching the
      // item quietly vanish from their list.
      for (const other of (exhausted ? await requestsForItem(item.id, 'declined') : [])) {
        if (other.charId === reqRow.charId || other.decidedAt !== now) continue;
        ctx.notify?.({
          to: other.charId, kind: 'loot-declined', priority: 'alert',
          // The item's name as this player knows it (v418: the function itself
          // was printed, "function shownName(item) {…} went to someone else").
          title: given.charAt(0).toUpperCase() + given.slice(1) + ' went to someone else',
          body: 'The DM handed it to ' + charName + '.',
          data: { href: '/index.html' },
        });
      }
      res.json({ ok: true, exhausted, declined });
    } catch (err) { console.error('POST /api/treasury/requests/:id/approve:', err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/treasury/requests/:id/decline', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const reqRow = await getRequest(req.params.id);
      if (!reqRow) return res.status(404).json({ error: 'Request not found' });
      if (reqRow.status !== 'pending') return res.status(409).json({ error: 'Already decided' });
      await updateRequest(reqRow.id, { status: 'declined', decidedAt: new Date().toISOString() });
      broadcast('treasury', { action: 'declined', itemId: reqRow.itemId, charId: reqRow.charId });

      const declinedItem = await getOne(reqRow.itemId);
      ctx.notify?.({
        to: reqRow.charId, kind: 'loot-declined', priority: 'alert',
        title: 'The DM turned down your request',
        body: declinedItem && (declinedItem.descVisible || declinedItem.unidName) ? shownName(declinedItem) : 'The item is not yours this time.',
        data: { href: '/index.html' },
      });
      res.json({ ok: true });
    } catch (err) { console.error('POST /api/treasury/requests/:id/decline:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Purchase (paid) ─────────────────────────────────────────────────────────
  app.post('/api/treasury/purchase', async (req, res) => {
    try {
      const { charId, items: cart } = req.body || {};
      if (!charId || !Array.isArray(cart) || cart.length === 0)
        return res.status(400).json({ error: 'charId and items[] required' });

      const authStatus = await charAuth(charId, req);
      if (authStatus !== 200) return res.status(authStatus).json({ error: authStatus === 404 ? 'Character not found' : 'Unauthorized' });

      const cfg = await getShopConfig();
      if (!cfg.isOpen) return res.status(400).json({ error: 'The shop is closed' });

      const charRecord = await getCharacter(charId);
      if (!charRecord) return res.status(404).json({ error: 'Character not found' });
      let charData = {};
      try { charData = JSON.parse(charRecord.dataJson || '{}'); } catch {}

      // The same item on several cart lines counts as one line: stock is
      // checked, and taken, for the total.
      const wanted = new Map();
      for (const { itemId, qty: rawQty = 1 } of cart) {
        // A whole number of copies, 1–1000. Anything else — text, a fraction, zero
        // or a negative count, which would turn the price negative — is refused.
        const qty = Number(rawQty);
        if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return res.status(400).json({ error: 'Invalid quantity' });
        wanted.set(itemId, (wanted.get(itemId) || 0) + qty);
      }

      let totalCp = 0;
      const resolved = [];
      for (const [itemId, qty] of wanted) {
        if (qty > 1000) return res.status(400).json({ error: 'Invalid quantity' });
        const item = await getOne(itemId);
        if (!item) return res.status(400).json({ error: `Item ${itemId} not found` });
        if (item.mode !== 'shop') return res.status(400).json({ error: `"${shownName(item)}" is not for sale` });
        if (item.quantity !== -1 && item.quantity < qty) return res.status(400).json({ error: `Not enough stock for "${shownName(item)}"` });
        totalCp += Math.max(0, item.valueCp ?? 0) * qty;
        resolved.push({ item, qty });
      }

      const cp = parseInt(charData.cp)  || 0;
      const sp = parseInt(charData.sp)  || 0;
      const ep = parseInt(charData.ep)  || 0;
      const gp = parseInt(charData.gp)  || 0;
      const pp = parseInt(charData.pp2) || 0;
      if (cp + sp * 10 + ep * 50 + gp * 100 + pp * 1000 < totalCp)
        return res.status(400).json({ error: 'Insufficient funds' });

      const newCurrency = deductCurrency({ cp, sp, ep, gp, pp }, totalCp);
      for (const { item, qty } of resolved) grantItems(charData, objFromRecord(item), qty);

      charData.cp  = String(newCurrency.cp);
      charData.sp  = String(newCurrency.sp);
      charData.ep  = String(newCurrency.ep);
      charData.gp  = String(newCurrency.gp);
      charData.pp2 = String(newCurrency.pp);

      const charName = charData.name || 'Unknown';
      const now = new Date().toISOString();

      for (const { item, qty } of resolved) {
        if (item.quantity !== -1) ldb.updateTreasuryItem(item.id, { quantity: item.quantity - qty });
        ldb.createPurchaseLog(genId(), { charId, charName, itemName: item.name, itemId: item.id, qty, totalCp: Math.max(0, item.valueCp ?? 0) * qty, purchasedAt: now });
      }
      ldb.updateCharacter(charId, { dataJson: JSON.stringify(charData), name: charRecord.name });

      broadcast('treasury', { action: 'purchase' });
      broadcast('characters', { action: 'updated', id: charId });
      res.json({ ok: true, newCurrency });
    } catch (err) { console.error('POST /api/treasury/purchase:', err); res.status(500).json({ error: 'Transaction failed' }); }
  });

  // ── Merged ledger ───────────────────────────────────────────────────────────
  app.get('/api/treasury/logs', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const claims = ldb.listLootLogs();
      const purchases = ldb.listPurchaseLogs();
      const rows = [
        ...claims.map(r => ({ id: r.id, type: 'claim', charName: r.charName, itemName: r.itemName, itemId: r.itemId || '', qty: 1, totalCp: 0, at: r.claimedAt })),
        ...purchases.map(r => ({ id: r.id, type: 'purchase', charName: r.charName, itemName: r.itemName, itemId: r.itemId || '', qty: r.qty, totalCp: r.totalCp, at: r.purchasedAt })),
      ].sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 500);
      res.json(rows);
    } catch (err) { console.error('GET /api/treasury/logs:', err); res.status(500).json({ error: 'Server error' }); }
  });
}

export { objFromRecord, playerObj, sanitizeFields, grantItems, renameHeldCopies, weaponRowFor, weaponNotes };
