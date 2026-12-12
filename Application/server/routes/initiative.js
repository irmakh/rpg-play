// Written by Irmak Hakman — 2026-12-12 14:36
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)
import { registerDeleteUndo } from '../../lib/undo.js';

import { provenCharId } from '../../lib/caller.js';

export default function register(app, ctx) {
  const { ldb, genId, masterAuth, charAuth, sessionAuth, broadcast } = ctx;

  // GET /api/initiative — fetch all entries + current state
  app.get('/api/initiative', async (req, res) => {
    try {
      const all     = ldb.listInitEntries();
      const state   = ldb.getInitState();
      const currentId = state?.currentId || '';
      // Before combat starts, the monsters the DM is lining up are prep — the
      // table page has always hidden them from players (table-initiative.js),
      // but this returned them to anyone. The same rule now applies here (v237):
      // a player sees monster entries once combat is running, or one assigned
      // to a player; the DM sees everything.
      let entries = all;
      if (!masterAuth(req) && !currentId) {
        const assigned = new Set(ldb.listTableTokens()
          .filter(t => t.initiativeId && t.assignedCharId).map(t => t.initiativeId));
        entries = entries.filter(e => !e.monsterId || assigned.has(e.id));
      }
      // A hidden token is left off the map for the others — a companion its
      // player hid, or an NPC or monster the DM has not revealed — so its row in
      // the tracker is too. An entry is kept while any of its tokens is shown.
      // Only a token's owner, proven by their login, and the DM still get it.
      if (!masterAuth(req)) {
        const cid = String(req.headers['x-character-id'] || '');
        const me = cid && (await charAuth(cid, req)) === 200 ? cid : '';
        const owner = t => t.assignedCharId || (t.type !== 'monster' ? t.linkedId : '') || '';
        const toks = ldb.listTableTokens().filter(t => t.initiativeId);
        const shown = new Set(toks.filter(t => t.visible || (me && owner(t) === me)).map(t => t.initiativeId));
        const secret = new Set(toks.filter(t => !shown.has(t.initiativeId)).map(t => t.initiativeId));
        if (secret.size) entries = entries.filter(e => !secret.has(e.id));
      }
      // Players never get a monster's real name (v416): its token's identifier,
      // or "Creature 1", "Creature 2"… for one with none. The browser used to
      // hide it by showing the last word, which gave away "Dragon".
      if (!masterAuth(req)) {
        const toks = ldb.listTableTokens();
        entries = entries.map(e => {
          if (!e.monsterId) return e;
          const t = toks.find(x => x.initiativeId === e.id && String(x.label || '').trim());
          return { ...e, name: t ? String(t.label).trim() : ctx.creatureName(e.id, all), masked: true };
        });
      }
      res.json({ entries, currentId });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  /**
   * "Creature N" for a monster with no identifier. N counts the monster entries
   * and tokens that have none, in a fixed order, so every screen numbers alike.
   * `id` is an initiative entry id or a token id.
   */
  ctx.creatureName = (id, entries = ldb.listInitEntries()) => {
    const toks = ldb.listTableTokens();
    const labelled = new Set(toks.filter(t => t.initiativeId && String(t.label || '').trim()).map(t => t.initiativeId));
    const ids = [];
    for (const e of entries) if (e.monsterId && !labelled.has(e.id)) ids.push(e.id);
    for (const t of toks) {
      if (t.type !== 'monster' || String(t.label || '').trim()) continue;
      if (!(t.initiativeId && ids.includes(t.initiativeId))) ids.push(t.id);
    }
    let i = ids.indexOf(id);
    if (i < 0) { const t = toks.find(x => x.id === id); if (t && t.initiativeId) i = ids.indexOf(t.initiativeId); }
    return `Creature ${i >= 0 ? i + 1 : 1}`;
  };

  // An initiative roll is a whole number in a sane range; a name is non-blank
  // text. Text, nothing or a fraction for a roll was stored as NaN before.
  const rollOf = v => {
    if (v === null || v === '' || typeof v === 'boolean' || Array.isArray(v)) return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= -99 && n <= 999 ? n : null;
  };
  const nameOf = v => (typeof v === 'string' || typeof v === 'number') ? String(v).trim().slice(0, 80) : '';

  // POST /api/initiative/entries — add or upsert an initiative entry
  // - monsters: require DM auth
  // - players (charId, no monsterId): DM or matching character auth
  // - does NOT touch currentId (mid-combat adds keep current turn)
  app.post('/api/initiative/entries', async (req, res) => {
    try {
      const { name, roll, charId, monsterId } = req.body || {};
      if (!nameOf(name) || roll === undefined) return res.status(400).json({ error: 'name and roll required' });
      if (rollOf(roll) === null) return res.status(400).json({ error: 'Invalid roll' });

      const isMaster = masterAuth(req);

      if (monsterId) {
        if (!isMaster) return res.status(401).json({ error: 'Unauthorized' });
      } else if (charId) {
        if (!isMaster) {
          const status = await charAuth(charId, req);
          if (status !== 200) return res.status(status).json({ error: 'Unauthorized' });
        }
      }

      // Upsert by charId: one entry per character. Matches ONLY this character's
      // entry (non-empty charId), so it can never update another combatant's row.
      let entryId = null;
      if (charId) {
        const existing = ldb.getInitEntryByCharId(String(charId));
        if (existing) entryId = existing.id;
      }

      if (entryId) {
        ldb.updateInitEntry(entryId, { roll: rollOf(roll), name: nameOf(name) });
        if (charId) _linkTokenToInitEntry(entryId, String(charId));
      } else {
        entryId = genId();
        const fields = {
          name: nameOf(name),
          roll: rollOf(roll),
          charId: charId || '',
          monsterId: monsterId || '',
          createdAt: new Date().toISOString()
        };
        ldb.createInitEntry(entryId, fields);
        if (charId) _linkTokenToInitEntry(entryId, String(charId));
      }

      broadcast('initiative', { action: 'updated' });
      res.json({ id: entryId, ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // PATCH /api/initiative/entries/:id — general update (name and/or roll), DM only
  app.patch('/api/initiative/entries/:id', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const { name, roll } = req.body || {};
      const update = {};
      if (name !== undefined) {
        if (!nameOf(name)) return res.status(400).json({ error: 'Invalid name' });
        update.name = nameOf(name);
      }
      if (roll !== undefined) {
        if (rollOf(roll) === null) return res.status(400).json({ error: 'Invalid roll' });
        update.roll = rollOf(roll);
      }
      if (Object.keys(update).length === 0) return res.status(400).json({ error: 'No fields to update' });
      ldb.updateInitEntry(req.params.id, update);
      broadcast('initiative', { action: 'updated' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // PATCH /api/initiative/entries/:id/roll — update roll value for an entry
  app.patch('/api/initiative/entries/:id/roll', async (req, res) => {
    try {
      const { roll } = req.body || {};
      if (roll === undefined) return res.status(400).json({ error: 'roll required' });
      if (rollOf(roll) === null) return res.status(400).json({ error: 'Invalid roll' });

      const entry = ldb.getInitEntry(req.params.id);
      if (!entry) return res.status(404).json({ error: 'Not found' });

      // Monsters: DM only. Player entries (no monsterId): anyone can update their own roll.
      const isMaster = masterAuth(req);
      if (!isMaster && entry.monsterId) return res.status(401).json({ error: 'Unauthorized' });

      ldb.updateInitEntry(req.params.id, { roll: rollOf(roll) });
      broadcast('initiative', { action: 'updated' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // DELETE /api/initiative/entries/:id — remove an entry; auto-advance if it was the active turn
  app.delete('/api/initiative/entries/:id', async (req, res) => {
    try {
      const isMaster = masterAuth(req);
      const entry = ldb.getInitEntry(req.params.id);
      if (!entry) return res.status(404).json({ error: 'Not found' });

      if (!isMaster) {
        if (!entry.charId) return res.status(401).json({ error: 'Unauthorized' });
        const status = await charAuth(entry.charId, req);
        if (status !== 200) return res.status(status).json({ error: 'Unauthorized' });
      }

      const state = ldb.getInitState();
      const wasCurrentTurn = state.currentId === req.params.id;
      let nextId = null;
      if (wasCurrentTurn) {
        const entries = ldb.listInitEntries();
        const idx = entries.findIndex(e => e.id === req.params.id);
        const remaining = entries.filter(e => e.id !== req.params.id);
        if (remaining.length > 0) nextId = remaining[idx % remaining.length]?.id || remaining[0].id;
      }
      const rows = ldb.snapshotRows('initiative_entries', [req.params.id]);
      ldb.deleteInitEntry(req.params.id);
      if (wasCurrentTurn) ldb.setInitState(nextId || '');
      // The next creature's turn starts as it does on Next (v416).
      if (wasCurrentTurn && nextId) ctx.beginTurn(req.params.id, nextId);
      broadcast('initiative', { action: 'updated' });
      // Undo (v384) brings the entry back, and its turn if nobody has moved on.
      const undoInfo = registerDeleteUndo(ctx, {
        table: 'initiative_entries', rows, ownerCharId: isMaster ? '' : (entry.charId || ''),
        label: `Removed ${entry.name || 'an entry'} from initiative`,
        after: () => {
          if (wasCurrentTurn && (ldb.getInitState().currentId || '') === (nextId || '')) ldb.setInitState(entry.id);
          broadcast('initiative', { action: 'updated' });
        },
      });
      res.json({ ok: true, ...(undoInfo || {}) });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST /api/initiative/start — DM starts combat; sets currentId to highest-roll entry
  app.post('/api/initiative/start', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      const entries = ldb.listInitEntries();
      const state   = ldb.getInitState();
      if (entries.length === 0) return res.status(400).json({ error: 'No initiative entries' });
      const firstId = entries[0].id;
      ldb.setInitState(firstId);
      ctx.clearTurnUse?.();   // a fresh fight: nobody has used anything yet (v395)
      _resetAllMovedFt();     // nor moved: movement before the fight does not count (v416)
      ctx.onTurnChange?.('', firstId);
      broadcast('initiative', { action: 'start' });
      ctx.notify?.({
        to: 'players', kind: 'combat-started', priority: 'alert',
        title: 'Combat has started', body: 'Initiative is rolling.',
        data: { href: '/table.html' },
      });
      notifyTurn(entries.find(e => e.id === firstId));
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // Whose turn an entry is: the character it was rolled for, or the player a
  // token in it belongs to (their character's token, or a companion assigned
  // to them). Same rule as the console's "End my turn" (sIsMyToken).
  function entryControlledBy(entry, charId) {
    if (!entry || !charId) return false;
    if (entry.charId && String(entry.charId) === charId) return true;
    return ldb.getTableTokensByInitId(entry.id).some(t =>
      String(t.assignedCharId || '') === charId || (t.type === 'character' && String(t.linkedId || '') === charId));
  }

  // POST /api/initiative/next — advance to next turn; resets movedFt for incoming token.
  // The DM moves the turn on at any time. A player ends only their own turn:
  // the button shows for them alone, and the server checks it too, so nobody
  // can skip someone else's turn.
  app.post('/api/initiative/next', async (req, res) => {
    if (!sessionAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const entries = ldb.listInitEntries();
      const state   = ldb.getInitState();
      if (entries.length === 0) return res.json({ ok: true });
      if (!masterAuth(req)) {
        const current = state?.currentId ? entries.find(e => e.id === state.currentId) : null;
        if (!entryControlledBy(current, await provenCharId(req, ctx))) {
          return res.status(403).json({ error: 'Only the DM, or the player whose turn it is, can end the turn' });
        }
      }
      const idx    = state?.currentId ? entries.findIndex(e => e.id === state.currentId) : -1;
      const nextId = entries[(idx + 1) % entries.length].id;
      ldb.setInitState(nextId);
      ctx.beginTurn(state?.currentId || '', nextId);
      broadcast('initiative', { action: 'next' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST /api/initiative/prev — go to previous turn; resets movedFt for incoming token.
  // The DM's alone: a player ends their own turn, but never steps back.
  app.post('/api/initiative/prev', async (req, res) => {
    if (!sessionAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
    if (!masterAuth(req)) return res.status(403).json({ error: 'Only the DM can go back a turn' });
    try {
      const entries = ldb.listInitEntries();
      const state   = ldb.getInitState();
      if (entries.length === 0) return res.json({ ok: true });
      const idx    = state?.currentId ? entries.findIndex(e => e.id === state.currentId) : 0;
      const prevId = entries[(idx - 1 + entries.length) % entries.length].id;
      ldb.setInitState(prevId);
      _resetMovedFt(prevId);
      ctx.onTurnChange?.(state?.currentId || '', prevId, { rewind: true });
      broadcast('initiative', { action: 'prev' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST /api/initiative/end — DM ends combat; clears currentId
  app.post('/api/initiative/end', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      ldb.setInitState('');
      ctx.clearTurnUse?.();
      ctx.endInnateAll?.();   // Innate Sorcery ends with the fight (v405)
      broadcast('initiative', { action: 'end' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST /api/initiative/clear — DM clears all entries and resets state
  app.post('/api/initiative/clear', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      ldb.clearInitEntries();
      ldb.setInitState('');
      ctx.clearTurnUse?.();
      ctx.endInnateAll?.();
      broadcast('initiative', { action: 'clear' });
      res.json({ ok: true });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // POST /api/initiative/cleanup — DM utility: remove orphaned monster entries
  app.post('/api/initiative/cleanup', async (req, res) => {
    try {
      if (!masterAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
      let removed = 0;
      for (const e of ldb.listOrphanMonsterInitEntries()) { ldb.deleteInitEntry(e.id); removed++; }
      broadcast('initiative', { action: 'updated' });
      res.json({ ok: true, removed });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
  });

  // ── Private helpers ───────────────────────────────────────────────────────────

  // A token change goes out through table.js's broadcastToken, which keeps a
  // hidden token to the DM and its owner. A plain broadcast sent it to everyone.
  function _sendToken(tok, payload) {
    if (typeof ctx.broadcastToken === 'function') ctx.broadcastToken(tok, payload);
    else if (tok && tok.visible) broadcast('table', payload);
    else broadcast('table', payload, undefined, { dmOnly: true });
  }

  // Link map tokens for a character to the given initiative entry
  function _linkTokenToInitEntry(entryId, charId) {
    if (!charId || !entryId) return;
    try {
      const toks = ldb.listTableTokens().filter(t => t.linkedId === charId && t.type !== 'monster');
      for (const tok of toks) {
        ldb.updateTableToken(tok.id, { initiativeId: entryId });
        _sendToken(tok, { action: 'token-updated', token: { ...tok, initiativeId: entryId } });
      }
    } catch {}
  }

  /**
   * Tell whoever is up that it is their turn. Only entries tied to a character
   * reach anyone — a goblin's turn belongs to the DM, who is watching the
   * tracker anyway.
   */
  function notifyTurn(entry) {
    if (!entry || !entry.charId) return;
    ctx.notify?.({
      to: entry.charId, kind: 'your-turn', priority: 'alert',
      title: "It's your turn", body: entry.name ? entry.name + ' is up.' : 'You are up in initiative.',
      data: { href: '/table.html' },
    });
  }

  /**
   * A creature's turn begins (v416): its movement comes back, the start-of-turn
   * steps run (action economy, condition timers, Innate Sorcery) and its player
   * is told. Next uses it, and so does removing the creature whose turn it was
   * (its entry here, or its token in server/routes/table.js).
   */
  ctx.beginTurn = (prevId, nextId) => {
    if (!nextId) return;
    _resetMovedFt(nextId);
    ctx.onTurnChange?.(prevId || '', nextId);
    notifyTurn(ldb.getInitEntry(nextId));
  };

  // Every token's movement back to 0 — a new fight.
  function _resetAllMovedFt() {
    try {
      for (const t of ldb.listTableTokens()) {
        if (!t.movedFt) continue;
        ldb.updateTableToken(t.id, { movedFt: 0 });
        _sendToken(t, { action: 'token-updated', token: { ...t, movedFt: 0 } });
      }
    } catch {}
  }

  // Reset movedFt to 0 for all tokens linked to the given initiative entry
  async function _resetMovedFt(entryId) {
    try {
      for (const t of ldb.getTableTokensByInitId(entryId)) {
        ldb.updateTableToken(t.id, { movedFt: 0 });
        _sendToken(t, { action: 'token-updated', token: { ...t, movedFt: 0 } });
      }
    } catch {}
  }
}
