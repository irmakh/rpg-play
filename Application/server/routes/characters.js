// Written by Irmak Hakman — 2026-12-12 14:36
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

import { clientIp } from '../../lib/login-guard.js';
import { SpellData as SD } from '../../lib/spell-data-node.js';
import { moveItem, moveCoins, coinsLabel, GiveError } from '../../lib/give.js';
import { weaponRowFor } from './treasury.js';
import { profBonusForLevel, refreshWeaponRows } from '../../lib/weapon-attack.js';
import { UndoError } from '../../lib/undo.js';
import { speedFt } from '../../lib/speed.js';

export default function register(app, ctx) {
  const {
    ldb, genId,
    masterAuth, charAuth, sessionAuth, getCharacter,
    hashPasswordAsync, verifyPasswordAsync, checkDmPassword,
    sessions, setupTickets, loginGuard, audit, auth, currentCampaignId, TRUST_PROXY,
    processImageSizes, saveUploadFile, deleteUploadFile,
    IMAGE_MIME, ALLOWED_MIME, MAX_MEDIA_BYTES,
    broadcast, path,
  } = ctx;

  app.get('/api/characters', async (req, res) => {
    try {
      res.json(ldb.listCharacters()
        .map(c => ({ id: c.id, name: c.name || 'Unnamed', has_password: !!c.passwordHash, char_type: c.charType || 'pc' }))
        .sort((a, b) => a.name.localeCompare(b.name)));
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // The DM page's Party card (v414): each player character's HP, AC and
  // conditions in one small answer. On the table the token is the live copy,
  // so its HP wins over the sheet's, as it does in the turn order.
  app.get('/api/party', (req, res) => {
    if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const int = v => parseInt(v, 10) || 0;
      const tokens = ldb.listTableTokens().filter(t => t.type === 'character' && t.linkedId);
      res.json(ldb.listCharacters().filter(c => (c.charType || 'pc') !== 'npc').map(c => {
        let d = {}, conditions = [];
        try { d = JSON.parse(c.dataJson || '{}') || {}; } catch {}
        const tok = tokens.find(t => t.linkedId === c.id);
        try { conditions = JSON.parse((tok && tok.conditions) || '[]'); } catch {}
        const live = tok && int(tok.hpMax) > 0;
        return {
          id: c.id, name: c.name || 'Unnamed', onTable: !!tok, ac: String(d.ac ?? ''),
          hp: live ? int(tok.hpCurrent) : int(d.hpcur), hpMax: live ? int(tok.hpMax) : int(d.hpmax),
          hpTemp: live ? int(tok.hpTemp) : int(d.hptemp),
          conditions: Array.isArray(conditions) ? conditions.filter(x => typeof x === 'string') : [],
          concentration: String((tok && tok.concentration) || ''),
        };
      }).sort((a, b) => b.onTable - a.onTable || a.name.localeCompare(b.name)));
    } catch (err) { console.error('GET /api/party:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // The quick-roll stats the table and console show for any token's character
  // (skills, saves, attacks, HP). Players read other characters' through this,
  // so it is not limited to the character itself — but since v240 it needs a
  // login to this campaign.
  app.get('/api/characters/:id/qroll', async (req, res) => {
    if (!sessionAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const char = await getCharacter(req.params.id);
      if (!char) return res.status(404).json({ error: 'Not found' });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      const SKILL_KEYS  = Array.from({ length: 18 }, (_, i) => `sk-${i}`);
      const SAVE_KEYS   = ['save-str','save-dex','save-con','save-int','save-wis','save-cha'];
      const ABILITY_KEYS = ['str','dex','con','int','wis','cha'];
      // hpcur/hpmax/hptemp and speed are here for the table's tokenless "My sheet"
      // view, which has no token to read live HP / speed off and would otherwise
      // render those stats blank.
      // sp-no-prep: the character does not prepare spells, so every spell is ready.
      const STAT_KEYS   = ['init','init-bonus','sp-atk','ac','prof-bonus','pb','proficiency','passive-perception','pp','sp-dc','speed','hpcur','hpmax','hptemp','sp-no-prep',
                           // Warlock pact slots, Sorcerer points and the Metamagic it knows (v325)
                           'pact-slots','pact-level','pact-used','sorc-points','sorc-used', ...SD.spellMetamagicList().map(m => 'mm-' + m.key),
                           'innate-used','innate-on','innate-rounds',   // Innate Sorcery (v405)
                           // Coins, for the Items tab's coins line and Give coins (v356). pp2 is platinum.
                           'cp','sp','ep','gp','pp2'];
      const META_KEYS   = ['race','race-name','class','class-name','class-1','subclass','subclass-1','level','total-level','char-level',
                           // The Features tab (v400): its three cards, and species to match the traits (v401)
                           'species','features','feats','traits'];
      const SLOT_KEYS   = Array.from({ length: 9 }, (_, i) => [`slot-${i+1}-total`,`slot-${i+1}-used`]).flat();
      const qroll = {};
      for (const k of [...SKILL_KEYS, ...SAVE_KEYS, ...ABILITY_KEYS, ...STAT_KEYS, ...META_KEYS, ...SLOT_KEYS]) {
        if (data[k] !== undefined) qroll[k] = data[k];
      }
      if (data['_weapons'] !== undefined) qroll['_weapons'] = data['_weapons'];
      if (data['_spells']  !== undefined) qroll['_spells']  = data['_spells'];
      if (data['_actions'] !== undefined) qroll['_actions'] = data['_actions'];
      if (data['_items']   !== undefined) qroll['_items']   = data['_items'];
      // Familiars and summons, for the table's Companions tab (Summon buttons).
      if (data['_companions'] !== undefined) qroll['_companions'] = data['_companions'];
      res.json({ id: char.id, name: char.name, data: qroll });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.patch('/api/characters/:id/spell-slot', async (req, res) => {
    try {
      const charId = req.params.id;
      if (!masterAuth(req)) {
        const status = await charAuth(charId, req);
        if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });
      }
      const { level, used } = req.body || {};
      if (!level || used === undefined) return res.status(400).json({ error: 'level and used required' });
      // A Warlock's pact slots are their own pool.
      if (level === 'pact') {
        const char = await getCharacter(charId);
        if (!char) return res.status(404).json({ error: 'Not found' });
        let data = {};
        try { data = JSON.parse(char.dataJson || '{}'); } catch {}
        data['pact-used'] = String(Math.max(0, Math.min(parseInt(used) || 0, parseInt(data['pact-slots']) || 0)));
        ldb.updateCharacter(charId, { dataJson: JSON.stringify(data) });
        broadcast('characters', { action: 'updated', id: charId, keys: ['pact-used'] });
        return res.json({ ok: true, used: parseInt(data['pact-used']) });
      }
      // A spell level is 1–9; anything else would write an arbitrary slot-…-used key.
      if (!/^[1-9]$/.test(String(level))) return res.status(400).json({ error: 'level must be 1–9' });
      const char = await getCharacter(charId);
      if (!char) return res.status(404).json({ error: 'Not found' });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      data[`slot-${level}-used`] = Math.max(0, Math.min(parseInt(used) || 0, parseInt(data[`slot-${level}-total`]) || 0));
      const dataJson = JSON.stringify(data);
      ldb.updateCharacter(charId, { dataJson });
      broadcast('characters', { action: 'updated', id: charId });
      res.json({ ok: true, used: data[`slot-${level}-used`] });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // Update the spent-uses count of a single custom action (Actions tab limited use).
  app.patch('/api/characters/:id/action-use', async (req, res) => {
    try {
      const charId = req.params.id;
      if (!masterAuth(req)) {
        const status = await charAuth(charId, req);
        if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });
      }
      const { actionId, used } = req.body || {};
      if (actionId === undefined || used === undefined) return res.status(400).json({ error: 'actionId and used required' });
      const char = await getCharacter(charId);
      if (!char) return res.status(404).json({ error: 'Not found' });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      let acts = [];
      try { acts = JSON.parse(data._actions || '[]'); } catch {}
      const a = acts.find(x => x && x.id === actionId);
      if (!a) return res.status(404).json({ error: 'Action not found' });
      const max = parseInt(a.uses) || 0;
      a.used = Math.max(0, Math.min(parseInt(used) || 0, max));
      data._actions = JSON.stringify(acts);
      const dataJson = JSON.stringify(data);
      ldb.updateCharacter(charId, { dataJson });
      broadcast('characters', { action: 'updated', id: charId });
      res.json({ ok: true, used: a.used });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // Spend or restore an item's charges: `used` is how many are gone, clamped to
  // what the item holds. The table panel uses this; the character sheet saves
  // its own item list.
  app.patch('/api/characters/:id/item-charges', async (req, res) => {
    try {
      const charId = req.params.id;
      if (!masterAuth(req)) {
        const status = await charAuth(charId, req);
        if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });
      }
      const { itemId, used } = req.body || {};
      if (itemId === undefined || used === undefined) return res.status(400).json({ error: 'itemId and used required' });
      const char = await getCharacter(charId);
      if (!char) return res.status(404).json({ error: 'Not found' });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      let its = [];
      try { its = JSON.parse(data._items || '[]'); } catch {}
      const it = its.find(x => x && x.id === itemId);
      if (!it) return res.status(404).json({ error: 'Item not found' });
      const max = Math.max(0, parseInt(it.charges) || 0);
      if (!max) return res.status(400).json({ error: 'This item has no charges' });
      it.chargesUsed = Math.max(0, Math.min(parseInt(used) || 0, max));
      data._items = JSON.stringify(its);
      ldb.updateCharacter(charId, { dataJson: JSON.stringify(data) });
      broadcast('characters', { action: 'updated', id: charId, keys: ['_items'] });
      res.json({ ok: true, used: it.chargesUsed, charges: max });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // Reset spent uses on a rest. type 'short' restores short-recharge actions;
  // 'long' restores both long- and short-recharge actions. Spells follow the
  // same rule for their own uses (a feat's free casting), and a long rest also
  // empties every spell-slot level's "used" count.
  app.post('/api/characters/:id/action-rest', async (req, res) => {
    try {
      const charId = req.params.id;
      if (!masterAuth(req)) {
        const status = await charAuth(charId, req);
        if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });
      }
      const type = (req.body && req.body.type) === 'long' ? 'long' : 'short';
      const char = await getCharacter(charId);
      if (!char) return res.status(404).json({ error: 'Not found' });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      let acts = [];
      try { acts = JSON.parse(data._actions || '[]'); } catch {}
      acts.forEach(a => {
        if (a && (a.recharge === 'short' || (type === 'long' && a.recharge === 'long'))) a.used = 0;
      });
      data._actions = JSON.stringify(acts);
      // A long rest also refills the items that say it does.
      if (type === 'long') {
        let its = [];
        try { its = JSON.parse(data._items || '[]'); } catch {}
        its.forEach(i => { if (i && i.chargesRecharge === 'long') i.chargesUsed = 0; });
        data._items = JSON.stringify(its);
        for (let i = 1; i <= 9; i++) if (data[`slot-${i}-used`] !== undefined) data[`slot-${i}-used`] = '0';
        if (data['sorc-used'] !== undefined) data['sorc-used'] = '0';
        if (data['innate-used'] !== undefined) data['innate-used'] = '0';   // Innate Sorcery uses (v405)
      }
      // Pact slots come back on any rest.
      if (data['pact-used'] !== undefined) data['pact-used'] = '0';
      // Innate Sorcery lasts a minute: any rest ends it.
      if (data['innate-on']) { data['innate-on'] = ''; data['innate-rounds'] = '0'; }
      // Spells' own uses. Only spell objects carry them; a sheet still holding
      // the pre-v320 array rows has none, and is left exactly as it is.
      if (data._spells !== undefined) {
        let sps = null;
        try { sps = JSON.parse(data._spells || '[]'); } catch {}
        if (Array.isArray(sps)) {
          let changed = false;
          for (const sp of sps) {
            if (sp && !Array.isArray(sp) && typeof sp === 'object' && sp.used
                && (sp.recharge === 'short' || (type === 'long' && (sp.recharge === 'long'
                    // a Mystic Arcanum is back after a long rest
                    || SD.spellIsArcanum(SD.normalizeSpell(sp), data))))) {
              sp.used = 0; changed = true;
            }
          }
          if (changed) data._spells = JSON.stringify(sps);
        }
      }
      const dataJson = JSON.stringify(data);
      ldb.updateCharacter(charId, { dataJson });
      broadcast('characters', { action: 'updated', id: charId });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // Recompute the stats that depend on equipped items — mirrors recalcAll() in
  // public/js/index/index-calc.js so wear/unwear from the table matches the sheet.
  const _SP_ABIL = { strength:'str', str:'str', dexterity:'dex', dex:'dex', constitution:'con', con:'con',
    intelligence:'int', int:'int', wisdom:'wis', wis:'wis', charisma:'cha', cha:'cha' };
  function _abilMod(score) { return Math.floor(((parseInt(score) || 10) - 10) / 2); }
  function _signed(n) { return (n >= 0 ? '+' : '') + n; }
  function recalcDerived(data) {
    let items = [];
    try { items = JSON.parse(data._items || '[]'); } catch {}
    const equipped = items.filter(i => i && i.equipped);
    const dexMod = _abilMod(data.dex);
    const prof = parseInt(data.profbonus) || 0;

    // Initiative = DEX mod + equipped item init bonuses + feats such as Alert
    // (featInitiativeBonus, shared with the sheet through spell-data.js)
    const initItem = equipped.reduce((s, i) => s + (parseInt(i.initBonus) || 0), 0);
    const initFeat = SD.featInitiativeBonus(data, prof).bonus;
    data.init = _signed(dexMod + initItem + initFeat);

    // Speed = base + equipped item speed bonuses + manual bonus
    const spdItem = equipped.reduce((s, i) => s + (parseInt(i.speedBonus) || 0), 0);
    const spdManual = parseInt(data['speed-bonus']) || 0;
    // Base speed must come from speed-base only. NEVER fall back to parsing
    // data.speed — it already has the previous item bonus baked in, so doing so
    // makes unequip not subtract the bonus and re-equip accumulate it. Default to
    // 30 when speed-base is missing/empty, mirroring index-calc.js recalcAll().
    const spdBase = (data['speed-base'] !== undefined && data['speed-base'] !== '')
      ? speedFt(data['speed-base'])
      : 30;
    // A base of 0 stays 0, and the total never goes below 0 (v417).
    data.speed = Math.max(0, spdBase + spdItem + spdManual) + ' ft';

    // AC = equipped armor (by type) + DEX mod + flat item bonuses + manual bonus
    const armor = equipped.find(i => i.itemType === 'armor');
    let baseAC;
    if (!armor) baseAC = 10 + dexMod;
    else if (armor.armorType === 'heavy') baseAC = (parseInt(armor.acBase) || 10);
    else if (armor.armorType === 'medium') baseAC = (parseInt(armor.acBase) || 10) + Math.min(2, dexMod);
    else baseAC = (parseInt(armor.acBase) || 10) + dexMod;
    const flatBonus = equipped.reduce((s, i) => s + (parseInt(i.acBonus) || 0), 0);
    const manualAcBonus = parseInt(data['ac-bonus']) || 0;
    data.ac = baseAC + flatBonus + manualAcBonus;

    // Spellcasting DC / attack / modifier (+ equipped item bonuses)
    const spKey = _SP_ABIL[String(data['sp-ability'] || '').toLowerCase().trim()];
    if (spKey) {
      const spMod = _abilMod(data[spKey]);
      const spAtkItem = equipped.reduce((s, i) => s + (parseInt(i.spellAtkBonus) || 0), 0);
      const spDcItem  = equipped.reduce((s, i) => s + (parseInt(i.spellDcBonus)  || 0), 0);
      data['sp-dc']  = 8 + prof + spMod + spDcItem;
      data['sp-atk'] = _signed(prof + spMod + spAtkItem);
      data['sp-mod'] = _signed(spMod);
    }

    // Saving throws / skills / passive perception (+ equipped item bonuses).
    // Mirrors aggregateItemBonuses() + the save/skill formulas in index-calc.js.
    // Ability-check bonuses are applied live on the table from _items, so they
    // are not stored here.
    const SKILL_AB  = ['dex','wis','int','str','cha','int','wis','cha','int','wis','int','wis','cha','cha','int','dex','dex','wis'];
    const SAVE_KEYS = ['str','dex','con','int','wis','cha'];
    const truthy = v => v === true || v === 'true' || v === 1 || v === '1';
    const saveBon = { str:0, dex:0, con:0, int:0, wis:0, cha:0 };
    const skillBon = {};
    for (let i = 0; i < 18; i++) skillBon[i] = 0;
    for (const it of equipped) {
      if (!Array.isArray(it.bonuses)) continue;
      for (const b of it.bonuses) {
        const v = parseInt(b && b.value) || 0;
        if (!v || !b || !b.target) continue;
        const tg = b.target;
        if (tg === 'save-all')               SAVE_KEYS.forEach(k => saveBon[k] += v);
        else if (tg.indexOf('save-')  === 0) { const k = tg.slice(5);           if (k in saveBon)  saveBon[k]  += v; }
        else if (tg === 'skill-all')         { for (let i = 0; i < 18; i++) skillBon[i] += v; }
        else if (tg.indexOf('skill-') === 0) { const i = parseInt(tg.slice(6)); if (i >= 0 && i < 18) skillBon[i] += v; }
      }
    }
    for (const s of SAVE_KEYS) {
      data['save-' + s] = _signed(_abilMod(data[s]) + (truthy(data['save-prof-' + s]) ? prof : 0) + (saveBon[s] || 0));
    }
    for (let i = 0; i < 18; i++) {
      const mult = truthy(data['sk-exp-' + i]) ? 2 : (truthy(data['sk-prof-' + i]) ? 1 : 0);
      data['sk-' + i] = _signed(_abilMod(data[SKILL_AB[i]]) + prof * mult + (skillBon[i] || 0));
    }
    // 10 + the whole Perception bonus, Expertise included (v417).
    data.pp = 10 + _abilMod(data.wis) + prof * (truthy(data['sk-exp-11']) ? 2 : (truthy(data['sk-prof-11']) ? 1 : 0)) + (skillBon[11] || 0);

    return data;
  }

  // Work the derived values (AC, speed, initiative, saves, skills, passive
  // perception, spell DC/attack) out again on every save, so a DEX or item change
  // from outside the sheet page (Character Creator, an API PATCH, a DM edit)
  // reaches the stored data and the table tokens. Keys named in `keep` are left
  // as sent: the sheet page works the same values out itself and stays the author.
  // A character with no DEX (a blank NPC sheet) is left alone. `prev` is the
  // stored data before this save: a level change that brings no proficiency
  // bonus of its own moves the bonus, as typing the level on the sheet does.
  // Attack rows linked to weapon items follow too (lib/weapon-attack.js).
  // Returns the keys whose stored value changed.
  function applyDerived(data, keep = [], prev = {}) {
    if (data.dex === undefined || data.dex === null || String(data.dex).trim() === '') return [];
    const before = { ...data };
    if (String(data.level ?? '') !== String(prev.level ?? '')
        && String(data.profbonus ?? '') === String(prev.profbonus ?? '')) {
      const p = profBonusForLevel(data.level);
      if (p !== null) data.profbonus = String(p);
    }
    recalcDerived(data);
    const weapons = refreshWeaponRows(data);
    if (weapons !== null) data._weapons = weapons;
    const changed = [];
    for (const k of Object.keys(data)) {
      if (keep.includes(k)) { data[k] = before[k]; continue; }
      if (String(before[k] ?? '') !== String(data[k] ?? '')) changed.push(k);
    }
    return changed;
  }

  // Push HP / AC / speed from a character's data onto its linked table tokens and
  // broadcast token-updated. Shared by PUT (full save) and PATCH (partial save).
  async function syncLinkedTokens(charId, data) {
    try {
      const linkedTokens = ldb.getLinkedTokens(charId);
      if (linkedTokens.length === 0) return;
      // A blank Max HP leaves each token's maximum as it is (v417: it set the
      // token to 0/0). Current HP is capped by whichever maximum applies.
      const maxRaw = parseInt(data.hpmax);
      const hasMax = Number.isFinite(maxRaw);
      const newHpCurRaw = Math.max(0, parseInt(data.hpcur) || 0);
      // Prefer the already-computed data.speed (index recalcAll() bakes in
      // base + item + manual bonuses). Only when it's absent, derive it from
      // speed-base + equipped item bonuses + manual bonus (base defaults 30).
      let newSpeed;
      if (data.speed !== undefined && data.speed !== '') {
        newSpeed = speedFt(data.speed);
      } else {
        let charItems = [];
        try { charItems = JSON.parse(data['_items'] || '[]'); } catch {}
        const itemSpeedBonus = charItems.filter(i => i.equipped).reduce((s, i) => s + (parseInt(i.speedBonus) || 0), 0);
        const base = (data['speed-base'] !== undefined && data['speed-base'] !== '')
          ? speedFt(data['speed-base']) : 30;
        newSpeed = Math.max(0, base + itemSpeedBonus + (parseInt(data['speed-bonus']) || 0));
      }
      const newHpTemp = Math.max(0, parseInt(data.hptemp) || 0);
      // data.ac holds the computed total (base + items + bonus). Sync it to the
      // token so the table HP panel / initiative tracker reflect AC live over SSE.
      const newAc = data.ac != null && data.ac !== '' ? (parseInt(data.ac) || null) : null;
      const baseFields = { hpTemp: newHpTemp, speed: newSpeed };
      if (newAc != null) baseFields.ac = newAc;
      for (const t of linkedTokens) {
        const max = hasMax ? Math.max(0, maxRaw) : (parseInt(t.hpMax) || 0);
        const updFields = { ...baseFields, hpCurrent: max > 0 || hasMax ? Math.min(newHpCurRaw, max) : newHpCurRaw };
        if (hasMax) updFields.hpMax = max;
        // Damage taken on the sheet asks a concentrating token for its save too.
        const fields = { ...updFields, ...(ctx.combatFieldsFor?.(t, updFields) || {}) };
        ldb.updateTableToken(t.id, fields);
        // A hidden token goes to the DM (and its owner) only, like every other
        // token change; this sent a hidden NPC's whole token to the players.
        const payload = { action: 'token-updated', token: { ...t, ...fields }, ...(ctx.concEndedNote?.(t, fields) || {}) };
        if (typeof ctx.broadcastToken === 'function') ctx.broadcastToken({ ...t, ...fields }, payload);
        else broadcast('table', payload);
      }
    } catch (syncErr) { console.error('token sync:', syncErr); }
  }

  // Wear / unwear an inventory item from the table side panel.
  app.patch('/api/characters/:id/equip', async (req, res) => {
    try {
      const charId = req.params.id;
      if (!masterAuth(req)) {
        const status = await charAuth(charId, req);
        if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });
      }
      const { itemId, equipped } = req.body || {};
      if (itemId === undefined) return res.status(400).json({ error: 'itemId required' });
      const char = await getCharacter(charId);
      if (!char) return res.status(404).json({ error: 'Not found' });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      let items = [];
      try { items = JSON.parse(data._items || '[]'); } catch {}
      const it = items.find(x => x && x.id === itemId);
      if (!it) return res.status(404).json({ error: 'Item not found' });
      it.equipped = (equipped === undefined) ? !it.equipped : !!equipped;
      data._items = JSON.stringify(items);
      recalcDerived(data);
      const dataJson = JSON.stringify(data);
      ldb.updateCharacter(charId, { dataJson });
      broadcast('characters', { action: 'updated', id: charId });

      // Sync the recomputed AC / speed to any linked table tokens.
      try {
        const linkedTokens = ldb.getLinkedTokens(charId);
        if (linkedTokens.length > 0) {
          const updFields = {};
          const acN = parseInt(data.ac); if (!isNaN(acN)) updFields.ac = acN;
          if (data.speed !== undefined && data.speed !== '') updFields.speed = speedFt(data.speed);
          if (Object.keys(updFields).length) {
            for (const t of linkedTokens) { ldb.updateTableToken(t.id, updFields); { const p = { action: 'token-updated', token: { ...t, ...updFields } }; if (typeof ctx.broadcastToken === 'function') ctx.broadcastToken(p.token, p); else broadcast('table', p); } }
          }
        }
      } catch (syncErr) { console.error('equip token sync:', syncErr); }

      res.json({ ok: true, equipped: it.equipped, ac: data.ac, speed: data.speed, init: data.init });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // Give one inventory item, or coins, to another character (lib/give.js).
  // Only the giver's own player or the DM may do it. For a character with a
  // password that is exactly what charAuth checks; one with no password is open
  // to anyone through charAuth, so then the caller must BE that character (or
  // the DM). The receiver need not agree: it is handed over at the table, as
  // the DM's Give is.
  app.post('/api/characters/:id/give', async (req, res) => {
    try {
      const fromId = String(req.params.id);
      const fromRec = await getCharacter(fromId);
      if (!fromRec) return res.status(404).json({ error: 'Not found' });
      const caller = auth.callerFor(req, fromId);
      const isDm = masterAuth(req) || caller.isDm;
      const isSelf = fromRec.passwordHash ? (await charAuth(fromId, req)) === 200 : caller.isSelf;
      if (!isDm && !isSelf) return res.status(401).json({ error: 'Unauthorized' });
      const { to, itemId, coins } = req.body || {};
      const toId = to == null ? '' : String(to);
      if (!toId) return res.status(400).json({ error: 'Choose who to give it to' });
      if (toId === fromId) return res.status(400).json({ error: 'Choose someone else to give it to' });
      const giveItem = itemId !== undefined && itemId !== null && itemId !== '';
      if (giveItem === !!coins) return res.status(400).json({ error: 'Give either an item or coins' });

      const toRec = await getCharacter(toId);
      if (!toRec) return res.status(404).json({ error: 'That character is not in this campaign' });
      let from = {}, dest = {};
      try { from = JSON.parse(fromRec.dataJson || '{}'); } catch {}
      try { dest = JSON.parse(toRec.dataJson || '{}'); } catch {}

      let what;
      let wasEquipped = false;
      let movedId = null, movedCoins = null, origItem = null;
      try {
        if (giveItem) {
          try { origItem = JSON.parse(from._items || '[]').find(x => x && String(x.id) === String(itemId)) || null; } catch {}
          const r = moveItem(from, dest, itemId, (data, it) => weaponRowFor(data, it, it.notes || ''));
          what = r.item.name || 'an item';
          wasEquipped = r.wasEquipped;
          movedId = r.item.id;
        } else {
          movedCoins = moveCoins(from, dest, coins);
          what = coinsLabel(movedCoins);
        }
      } catch (e) {
        if (e instanceof GiveError) return res.status(e.status).json({ error: e.message });
        throw e;
      }
      // Taking off a worn item changes the giver's AC, speed and initiative.
      if (wasEquipped) recalcDerived(from);

      ldb.updateCharacter(fromId, { dataJson: JSON.stringify(from), name: fromRec.name });
      ldb.updateCharacter(toId, { dataJson: JSON.stringify(dest), name: toRec.name });
      if (wasEquipped) await syncLinkedTokens(fromId, from);
      broadcast('characters', { action: 'updated', id: fromId });
      broadcast('characters', { action: 'updated', id: toId });

      const fromName = from.name || fromRec.name || 'Someone';
      const toName = dest.name || toRec.name || 'someone';
      // Undo: the same hand-over the other way, while the receiver still has it.
      // The giver gets a worn item back worn, as it was.
      const undoInfo = ctx.undo ? ctx.undo.register({
        campaignId: ctx.currentCampaignId ? ctx.currentCampaignId() : '',
        ownerCharId: isDm ? '' : fromId,
        label: `Gave ${toName} ${what}`,
        run: async () => {
          const f = await getCharacter(fromId), t = await getCharacter(toId);
          if (!f || !t) throw new UndoError(410, 'One of the characters is gone');
          let fd = {}, td = {};
          try { fd = JSON.parse(f.dataJson || '{}'); } catch {}
          try { td = JSON.parse(t.dataJson || '{}'); } catch {}
          let backWorn = false;
          try {
            if (giveItem) {
              const back = moveItem(td, fd, movedId, (data, it) => weaponRowFor(data, it, it.notes || ''));
              if (origItem && (origItem.equipped || origItem.attuned)) {
                const items = JSON.parse(fd._items || '[]');
                const it = items.find(x => x && String(x.id) === String(back.item.id));
                if (it) { it.equipped = !!origItem.equipped; it.attuned = !!origItem.attuned; backWorn = !!origItem.equipped; }
                fd._items = JSON.stringify(items);
              }
            } else {
              moveCoins(td, fd, movedCoins);
            }
          } catch (e) {
            if (e instanceof GiveError) throw new UndoError(409, `${toName} no longer has ${what}`);
            throw e;
          }
          if (backWorn) recalcDerived(fd);
          ldb.updateCharacter(fromId, { dataJson: JSON.stringify(fd), name: f.name });
          ldb.updateCharacter(toId, { dataJson: JSON.stringify(td), name: t.name });
          if (backWorn) await syncLinkedTokens(fromId, fd);
          broadcast('characters', { action: 'updated', id: fromId });
          broadcast('characters', { action: 'updated', id: toId });
          ctx.notify?.({
            to: toId, kind: 'gift', priority: 'alert', actorName: fromName,
            title: `${fromName}'s gift was undone`,
            body: `${what} went back to ${fromName}.`,
            data: { href: '/index.html' },
          });
        },
      }) : null;
      ctx.notify?.({
        to: toId, kind: 'gift', priority: 'alert', actorName: fromName,
        title: `${fromName} gave you ${what}`,
        body: giveItem ? 'It is in your inventory now.' : 'Added to your coins.',
        data: { href: '/index.html' },
      });
      // The DM hears of every hand-over, unless they made it themselves.
      if (!isDm) {
        ctx.notify?.({
          to: 'dm', kind: 'gift', priority: 'feed', actorName: fromName,
          title: `${fromName} gave ${toName} ${what}`,
          // The DM can undo a player's hand-over from this notification.
          data: { href: '/table.html', ...(undoInfo || {}) },
        });
      }
      res.json({ ok: true, given: what, to: toName, ...(undoInfo || {}) });
    } catch (err) { console.error('POST /api/characters/:id/give:', err); res.status(500).json({ error: 'Server error' }); }
  });

  // Adds a roll to a character's roll history. The table records a roll for
  // whichever character has the turn, which may not be the roller's own, so any
  // login to this campaign may write it (v240) — not a stranger.
  app.post('/api/characters/:id/roll', async (req, res) => {
    if (!sessionAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const { label, type, detail, total, isCrit, isFail, isDamage, time } = req.body || {};
      if (total === undefined) return res.status(400).json({ error: 'total required' });
      const char = await getCharacter(req.params.id);
      if (!char) return res.status(404).json({ error: 'Not found' });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      let hist = [];
      try { hist = JSON.parse(data._rollHistory || '[]'); } catch {}
      hist.unshift({ label: label || '', type: type || 'norm', detail: detail || '', total, isCrit: !!isCrit, isFail: !!isFail, isDamage: !!isDamage, time: time || new Date().toISOString() });
      if (hist.length > 100) hist.pop();
      data._rollHistory = JSON.stringify(hist);
      const dataJson = JSON.stringify(data);
      ldb.updateCharacter(req.params.id, { dataJson });
      broadcast('characters', { action: 'updated', id: req.params.id });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.get('/api/characters/:id', async (req, res) => {
    try {
      const char = await getCharacter(req.params.id);
      if (!char) return res.status(404).json({ error: 'Not found' });
      if ((await charAuth(char.id, req)) !== 200) return res.status(401).json({ locked: true });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      res.json({ id: char.id, name: char.name, data });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // DM-only. Until v233 this was the one write on a character that asked for
  // nothing at all — its PUT/PATCH/DELETE neighbours have always used charAuth —
  // so anyone who could reach the server could add characters to any campaign.
  // A new player still needs no account: the DM creates the character and the
  // player sets their own password on first login, through the existing
  // no-password setup step on the campaign picker.
  app.post('/api/characters', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { name, char_type, password } = req.body;
      if (name == null || typeof name === 'object' || !String(name).trim()) return res.status(400).json({ error: 'Name required' });
      const type = char_type === 'npc' ? 'npc' : 'pc';
      const hash = password ? await hashPasswordAsync(password) : '';
      const newId = genId();
      const fields = { name: String(name).trim(), dataJson: '{}', charType: type, passwordHash: hash, createdAt: new Date().toISOString() };
      ldb.createCharacter(newId, fields);
      broadcast('characters', { action: 'created', id: newId });
      res.json({ id: newId, name: String(name).trim(), char_type: type, has_password: !!password });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/characters/:id', async (req, res) => {
    try {
      const char = await getCharacter(req.params.id);
      if (!char) return res.status(404).json({ error: 'Not found' });
      if ((await charAuth(char.id, req)) !== 200) return res.status(401).json({ error: 'Wrong password' });
      const { data } = req.body || {};
      // The sheet is an object of fields. Text or a list here used to replace
      // the whole sheet, renaming the character "Unnamed".
      if (!data || typeof data !== 'object' || Array.isArray(data)) return res.status(400).json({ error: 'Data required' });
      const name = String(data.name ?? '').trim() || char.name || 'Unnamed';
      let prev = {};
      try { prev = JSON.parse(char.dataJson || '{}'); } catch {}
      applyDerived(data, [], prev);
      ldb.updateCharacter(req.params.id, { name, dataJson: JSON.stringify(data) });
      broadcast('characters', { action: 'updated', id: req.params.id });

      await syncLinkedTokens(req.params.id, data);

      res.json({ ok: true, name });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // Partial save: merge only the supplied keys into the stored data instead of
  // replacing the whole document. This is what autosave uses so two people
  // editing different fields of the same character don't clobber each other.
  // The broadcast carries `keys` so other open sheets apply just those fields.
  app.patch('/api/characters/:id', async (req, res) => {
    try {
      const charId = req.params.id;
      const char = await getCharacter(charId);
      if (!char) return res.status(404).json({ error: 'Not found' });
      if ((await charAuth(char.id, req)) !== 200) return res.status(401).json({ error: 'Wrong password' });
      const patch = req.body && req.body.patch;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch))
        return res.status(400).json({ error: 'patch object required' });
      let data = {};
      try { data = JSON.parse(char.dataJson || '{}'); } catch {}
      const prev = { ...data };
      const sent = Object.keys(patch);
      for (const k of sent) data[k] = patch[k];
      const keys = [...new Set([...sent, ...applyDerived(data, sent, prev)])];
      // A character made blank (no template) has its name only in the column, not
      // in the data, so the first autosave of anything renamed it "Unnamed".
      const name = String(data.name ?? '').trim() || char.name || 'Unnamed';
      ldb.updateCharacter(charId, { name, dataJson: JSON.stringify(data) });
      broadcast('characters', { action: 'updated', id: charId, keys });

      // Only touch linked tokens when the patch could have changed HP/AC/speed.
      // `keys` includes worked-out values, so a DEX change reaches the token's AC.
      const SYNC_KEYS = ['hpcur','hpmax','hptemp','speed','speed-base','speed-bonus','ac','ac-bonus','_items'];
      if (keys.some(k => SYNC_KEYS.includes(k))) await syncLinkedTokens(charId, data);

      res.json({ ok: true, name });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  /**
   * Set, change or remove a character's password.
   *
   *   has a password   the current password (or the DM's), typed — throttled
   *                    like a login, since it is a password check — or a DM
   *                    session, which needs no typing
   *   has none yet     the setup ticket the login form issued after its captcha,
   *                    or a DM session. Claiming works as it always has for a
   *                    person; a script can no longer do it without the captcha.
   *
   * Every OTHER session of the character ends, so a changed password locks out
   * whoever knew the old one. The caller's own session is kept. A caller with no
   * session yet (the first-password flow) gets one back, so the player is not
   * asked to solve a second captcha.
   */
  app.put('/api/characters/:id/password', async (req, res) => {
    try {
      const char = await getCharacter(req.params.id);
      if (!char) return res.status(404).json({ error: 'Not found' });
      const { current_password, new_password, setupTicket } = req.body || {};
      const campaignId = currentCampaignId() || '';
      const ip = clientIp(req, TRUST_PROXY);
      const account = `char:${campaignId}:${char.id}`;
      const { session: caller, isDm: callerIsDm, isSelf: callerIsChar } = auth.callerFor(req, char.id);
      const who = { role: callerIsDm ? 'dm' : 'character', charId: char.id, charName: char.name || '' };

      if (char.passwordHash) {
        if (!callerIsDm) {
          const lock = loginGuard.check(ip, account);
          if (lock.locked) {
            res.setHeader('Retry-After', String(lock.retryAfterSec));
            return res.status(429).json({ error: 'Too many attempts. Try again later.', code: 'LOCKED', retryAfter: lock.retryAfterSec });
          }
          const ok = !!current_password && (
            await verifyPasswordAsync(current_password, char.passwordHash)
            || await checkDmPassword(current_password, campaignId));
          if (!ok) {
            loginGuard.fail(ip, account);
            audit?.record({ ...who, kind: 'password-change-fail', campaignId, ip, userAgent: req.headers['user-agent'] });
            return res.status(401).json({ error: 'Wrong current password' });
          }
          loginGuard.succeed(ip, account);
        }
      } else if (!callerIsDm) {
        if (!setupTickets.consume(setupTicket, campaignId, char.id)) {
          return res.status(403).json({ error: 'Please log in again to choose a password.', code: 'SETUP_TICKET' });
        }
      }

      const newHash = new_password ? await hashPasswordAsync(new_password) : '';
      ldb.updateCharacter(char.id, { passwordHash: newHash });
      sessions.revokeCharacter(campaignId, char.id, callerIsChar ? caller.tokenHash : '');

      const kind = !new_password ? 'password-removed' : (char.passwordHash ? 'password-changed' : 'password-set');
      audit?.record({ ...who, kind, campaignId, ip, userAgent: req.headers['user-agent'] });
      if (!callerIsDm && typeof ctx.notify === 'function') {
        const verb = { 'password-removed': 'removed', 'password-changed': 'changed', 'password-set': 'set' }[kind];
        ctx.notify({ to: 'dm', kind: 'security', priority: 'feed',
          title: 'Character password', body: `${char.name || 'A character'}'s password was ${verb}.` });
      }

      const out = { ok: true, has_password: !!new_password };
      if (new_password && !callerIsDm && !callerIsChar) {
        const s = sessions.create({ campaignId, role: 'character', charId: char.id, charName: char.name || '', ip, userAgent: req.headers['user-agent'],
          remember: req.body?.remember === true });   // the console app's lasting login (lib/sessions.js)
        Object.assign(out, { token: s.token, expiresAt: s.expiresAt, role: 'character', characterId: char.id, characterName: char.name });
      }
      res.json(out);
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/characters/:id', async (req, res) => {
    try {
      const char = await getCharacter(req.params.id);
      if (!char) return res.status(404).json({ error: 'Not found' });
      if ((await charAuth(char.id, req)) !== 200) return res.status(401).json({ error: 'Wrong password' });
      const id = String(req.params.id);
      const isDm = masterAuth(req);

      // Everything that belongs to the character goes with it (v417): its
      // tokens and the companions assigned to it, their initiative entries
      // and its own, and its pictures. Kept for Undo; the picture files are
      // deleted only when the undo runs out.
      const toks = ldb.listTableTokens().filter(t =>
        ((t.type === 'character' || t.type === 'npc') && String(t.linkedId || '') === id)
        || (t.type === 'companion' && String(t.assignedCharId || '') === id));
      const entryIds = new Set(ldb.listInitEntries().filter(e => String(e.charId || '') === id).map(e => e.id));
      for (const t of toks) if (t.initiativeId) entryIds.add(t.initiativeId);
      const media = ldb.listMedia(id);
      const snap = {
        characters: ldb.snapshotRows('characters', [id]),
        table_tokens: ldb.snapshotRows('table_tokens', toks.map(t => t.id)),
        initiative_entries: ldb.snapshotRows('initiative_entries', [...entryIds]),
      };

      // The turn moves on if it was one of theirs, as removing an entry does.
      const before = ldb.getInitState().currentId || '';
      let nextId = '';
      if (before && entryIds.has(before)) {
        const entries = ldb.listInitEntries();
        const idx = entries.findIndex(e => e.id === before);
        const remaining = entries.filter(e => !entryIds.has(e.id));
        if (remaining.length) {
          for (let k = 1; k <= entries.length; k++) {
            const e = entries[(idx + k) % entries.length];
            if (!entryIds.has(e.id)) { nextId = e.id; break; }
          }
        }
      }

      for (const t of toks) { ldb.deleteTableToken(t.id); broadcast('table', { action: 'token-removed', id: t.id }); }
      for (const eid of entryIds) ldb.deleteInitEntry(eid);
      for (const m of media) ldb.deleteMedia(m.id);
      ldb.deleteCharacter(id);
      if (before && entryIds.has(before)) {
        ldb.setInitState(nextId);
        if (nextId) ctx.beginTurn?.(before, nextId);
      }
      if (entryIds.size) broadcast('initiative', { action: 'updated' });
      broadcast('characters', { action: 'deleted', id });

      const dropFiles = () => {
        for (const m of media) { deleteUploadFile(m.dataUrl); deleteUploadFile(m.thumbUrl); deleteUploadFile(m.mediumUrl); }
      };
      const undoInfo = ctx.undo ? ctx.undo.register({
        campaignId: ctx.currentCampaignId ? ctx.currentCampaignId() : '',
        ownerCharId: isDm ? '' : id,
        label: `Deleted ${char.name || 'a character'}`,
        onExpire: dropFiles,
        run: async () => {
          for (const table of ['characters', 'initiative_entries', 'table_tokens']) ldb.restoreRows(table, snap[table]);
          for (const m of media) if (!ldb.getMediaById(m.id)) ldb.createMedia(m.id, { ...m, isPortrait: m.isPortrait ? 1 : 0 });
          if (before && entryIds.has(before) && (ldb.getInitState().currentId || '') === nextId) ldb.setInitState(before);
          for (const t of snap.table_tokens) {
            const back = ldb.getTableToken(t.id);
            if (back) ctx.broadcastToken ? ctx.broadcastToken(back, { action: 'token-added', token: back }) : broadcast('table', { action: 'token-added', token: back });
          }
          if (snap.initiative_entries.length) broadcast('initiative', { action: 'updated' });
          broadcast('characters', { action: 'created', id });
        },
      }) : null;
      if (!undoInfo) dropFiles();
      res.json({ ok: true, ...(undoInfo || {}) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // A character's tokens on the map show its portrait. After the portrait
  // changes - a new one, another picture chosen, or the portrait deleted - they
  // take the current one live (ctx.refreshLinkedPortraits, server/routes/table.js).
  function refreshTokenPortraits(charId) {
    const p = ldb.listMedia(charId).find(r => r.isPortrait);
    ctx.refreshLinkedPortraits?.(charId, p ? p.dataUrl : null, p ? (p.thumbUrl || null) : null);
  }

  // ── Media ──────────────────────────────────────────────────────────────────
  app.get('/api/characters/:id/media', async (req, res) => {
    try {
      const charId = req.params.id;
      const status = await charAuth(charId, req);
      if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });
      res.json(ldb.listMedia(charId).map(r => ({ id: r.id, name: r.originalName, mimeType: r.mimeType, dataUrl: r.dataUrl, thumbUrl: r.thumbUrl || '', mediumUrl: r.mediumUrl || '', isPortrait: !!r.isPortrait, createdAt: r.createdAt })));
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.post('/api/characters/:id/media', async (req, res) => {
    try {
      const charId = req.params.id;
      const status = await charAuth(charId, req);
      if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });

      const { dataUrl, originalName, isPortrait } = req.body || {};
      if (typeof dataUrl !== 'string' || typeof originalName !== 'string')
        return res.status(400).json({ error: 'dataUrl and originalName required' });

      const mimeMatch = dataUrl.match(/^data:([a-zA-Z0-9][a-zA-Z0-9!\-#$&^_.+]+\/[a-zA-Z0-9][a-zA-Z0-9!\-#$&^_.+]+);base64,([A-Za-z0-9+/=]+)$/);
      if (!mimeMatch) return res.status(400).json({ error: 'Invalid data URL' });
      const mimeType = mimeMatch[1].toLowerCase();
      if (!ALLOWED_MIME.has(mimeType)) return res.status(400).json({ error: 'File type not allowed' });
      if (Math.ceil(mimeMatch[2].length * 0.75) > MAX_MEDIA_BYTES) return res.status(413).json({ error: 'File too large (max 25 MB)' });
      if (isPortrait && !mimeType.startsWith('image/')) return res.status(400).json({ error: 'Portrait must be an image' });

      const safeName = path.basename(originalName).replace(/[^\w.\-]/g, '_').slice(0, 200) || 'file';
      const newId = genId();

      let fileUrl, thumbUrl = '', mediumUrl = '';
      if (IMAGE_MIME.has(mimeType)) {
        const buffer = Buffer.from(mimeMatch[2], 'base64');
        const urls = await processImageSizes(mimeType, buffer, 'characters', newId);
        fileUrl = urls.original; thumbUrl = urls.thumb; mediumUrl = urls.medium;
      } else {
        fileUrl = saveUploadFile('characters', newId, mimeType, mimeMatch[2]);
      }

      if (isPortrait) {
        const oldRows = ldb.listMedia(charId);
        const oldPortrait = oldRows.find(r => r.isPortrait);
        if (oldPortrait) {
          deleteUploadFile(oldPortrait.dataUrl);
          deleteUploadFile(oldPortrait.thumbUrl);
          deleteUploadFile(oldPortrait.mediumUrl);
        }
        ldb.setPortrait(charId, '');
      }
      ldb.createMedia(newId, { charId, originalName: safeName, mimeType, dataUrl: fileUrl, thumbUrl, mediumUrl, isPortrait: !!isPortrait, createdAt: new Date().toISOString() });
      if (isPortrait) { ldb.setPortrait(charId, newId); refreshTokenPortraits(charId); }
      res.json({ id: newId, name: safeName, mimeType, isPortrait: !!isPortrait, thumbUrl, mediumUrl });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST /api/characters/:id/companion-portrait { dataUrl, replace } — the picture
  // for one of the character's companions (sheet → Companions). Only stored and
  // sized here; the sheet keeps the URLs in its _companions list. `replace` is
  // the picture it had, deleted when it is one of this character's companions'.
  app.post('/api/characters/:id/companion-portrait', async (req, res) => {
    try {
      const charId = req.params.id;
      const status = await charAuth(charId, req);
      if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });
      const { dataUrl, replace } = req.body || {};
      const mimeMatch = typeof dataUrl === 'string' && dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
      if (!mimeMatch || !IMAGE_MIME.has(mimeMatch[1].toLowerCase())) return res.status(400).json({ error: 'Image data URL required' });
      if (Math.ceil(mimeMatch[2].length * 0.75) > MAX_MEDIA_BYTES) return res.status(413).json({ error: 'File too large (max 25 MB)' });
      const prefix = `cmp-${String(charId).replace(/[^A-Za-z0-9_-]/g, '')}-`;
      let urls;
      try {
        urls = await processImageSizes(mimeMatch[1].toLowerCase(), Buffer.from(mimeMatch[2], 'base64'),
                                       'companions', prefix + Date.now().toString(36));
      } catch { return res.status(400).json({ error: 'That file is not a picture that can be read' }); }
      if (typeof replace === 'string' && replace.includes('/companions/' + prefix)) {
        const base = replace.replace(/(_thumb|_medium)?\.[a-z0-9]+$/i, '');
        for (const f of [replace, base + '_thumb.webp', base + '_medium.webp']) deleteUploadFile(f);
      }
      res.json({ ok: true, portrait: urls.original, portraitThumb: urls.thumb });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.get('/api/characters/:id/portrait', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      let portrait = null, portraitThumb = null;
      const p = ldb.listMedia(req.params.id).find(r => r.isPortrait);
      if (p) { portrait = p.dataUrl; portraitThumb = p.thumbUrl || null; }
      res.json({ portrait, portraitThumb });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.put('/api/characters/:id/media/:mid/portrait', async (req, res) => {
    try {
      const charId = req.params.id;
      const mediaId = req.params.mid;
      const status = await charAuth(charId, req);
      if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });

      const target = ldb.getMediaById(mediaId);
      if (!target || target.charId !== charId) return res.status(404).json({ error: 'Media not found' });
      if (!target.mimeType.startsWith('image/')) return res.status(400).json({ error: 'Portrait must be an image' });
      ldb.setPortrait(charId, mediaId);
      refreshTokenPortraits(charId);
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  app.delete('/api/characters/:id/media/:mid', async (req, res) => {
    try {
      const charId = req.params.id;
      const mediaId = req.params.mid;
      const status = await charAuth(charId, req);
      if (status !== 200) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Unauthorized' });
      const m = ldb.getMediaById(mediaId);
      if (!m || m.charId !== charId) return res.status(404).json({ error: 'Media not found' });
      deleteUploadFile(m.dataUrl);
      deleteUploadFile(m.thumbUrl);
      deleteUploadFile(m.mediumUrl);
      ldb.deleteMedia(mediaId);
      if (m.isPortrait) refreshTokenPortraits(charId);
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });
}
