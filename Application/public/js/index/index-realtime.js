// Written by Irmak Hakman — 2026-12-12 17:12
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── The open sheet, refreshed from the server ────────────────────────────────
/**
 * Fetch the open character and apply what changed. Field-level when the
 * broadcast names the changed keys: only those fields update, and any field
 * being edited or not yet saved is left alone. `all` (a dropped connection, or
 * updates held during a save) does every field the same careful way; an older
 * broadcast with neither applies the whole sheet.
 */
async function refreshOpenSheet(payload) {
  const id = currentCharId;
  if (!id) return;
  try {
    // The DM's login too (v417): a password-protected character answered 401.
    const res = await fetch(`/api/characters/${id}`, { headers: charAuthHeaders(id) });
    if (!res.ok || id !== currentCharId) return;
    const char = await res.json();
    if (Array.isArray(payload.keys) && payload.keys.length) applyPartial(payload.keys, char.data);
    else if (payload.all) applyPartial(Object.keys(char.data || {}), char.data || {});
    else applyData(char.data);
    document.getElementById('char-title').textContent = char.name || 'Character Sheet';
    renderShopWallet();
  } catch {}
}

// Updates for the open sheet that arrived while it was saving (v417).
let _queuedSheetRefresh = null;
function _queueSheetRefresh(payload) {
  const q = _queuedSheetRefresh && _queuedSheetRefresh.id === payload.id
    ? _queuedSheetRefresh : { id: payload.id, keys: new Set(), all: false };
  if (Array.isArray(payload.keys) && payload.keys.length) payload.keys.forEach(k => q.keys.add(k));
  else q.all = true;
  _queuedSheetRefresh = q;
}
/** Called when a save's quiet period ends (index-char.js). */
function flushQueuedSheetRefresh() {
  const q = _queuedSheetRefresh;
  _queuedSheetRefresh = null;
  if (!q || q.id !== currentCharId) return;
  refreshOpenSheet(q.all ? { all: true } : { keys: [...q.keys] });
}

// ── Real-time updates (connectRealtime in js/lib/realtime.js) ─────────────────
window.addEventListener('load', function startRealtime() {
  const handlers = {
    characters: async (payload) => {
      // Refresh the DM dropdown metadata only (names/locks/new chars). Pass
      // skipLoad=true so this NEVER reloads the open sheet — an unrelated
      // character's edit used to force a full reload of your own sheet here,
      // wiping in-progress edits. The open sheet is refreshed only by the
      // id-matched block below.
      loadCharacterList(true, true);
      if (!currentCharId || payload.id !== currentCharId) return;
      // During a save the sheet's own echo is expected; anything else that
      // comes in then is held and fetched once the save is done (v417: it
      // was dropped, so a given item never showed and could be saved over).
      if (_suppressSSEReload) { _queueSheetRefresh(payload); return; }
      await refreshOpenSheet(payload);
    },
    notification: (payload) => { typeof handleNotification === 'function' && handleNotification(payload); },
    treasury: () => {
      loadTreasuryTab();
      syncLootDescVisibility();
    },
    initiative: async () => {
      try {
        const res = await fetch('/api/initiative', { headers: indexMasterPw() ? { 'X-Master-Password': indexMasterPw() } : {} });
        if (!res.ok) return;
        initData = await res.json();
        renderInitiativeTracker(true);
      } catch {}
    },
    chat: (entry) => {
      appendChatEntry(entry);
      scrollChatLog();
      if (!chatOpen) {
        chatUnread++;
        updateChatBadge();
      }
    },
    // A private message arrives as an id only; chat-pm.js asks the server whether
    // it is ours and renders it if so.
    'chat-pm': (d) => { if (typeof onPrivateChatSignal === 'function') onPrivateChatSignal(d && d.id); },
    'chat-clear': () => {
      document.getElementById('chat-log').innerHTML = '';
    },
    'dice-roll': (d) => {
      if (_selfRollIds.has(d.rollId)) { _selfRollIds.delete(d.rollId); return; }
      // A multi-type damage roll arrives with groups and replays as one grouped
      // overlay; everything else keeps the single-die animation.
      if (Array.isArray(d.groups) && d.groups.length) showDiceGroups(d.groups, d.total, d.label, d.duration);
      else showDiceAnimation(d.sides, d.dieResults || [d.dieResult], d.modifier, d.total, d.label, d.duration, d.usedIdx ?? -1);
    },
    'calendar-updated': () => {
      pcalOnServerUpdate();
    },
    // A handout arriving, or the DM confirming an outcome, changes what this
    // character may read — refetch rather than trusting what is on screen.
    handouts: () => {
      if (typeof loadHandouts === 'function') loadHandouts();
    },
    // The DM imported or removed books of class features: match the names again.
    classFeatures: () => {
      if (typeof ftForget === 'function') { ftForget(); ftRefreshAll(); }
    },
  };
  // What changed while the connection was down never arrived: fetch it now.
  handlers['rt-reconnected'] = () => {
    if (currentCharId) handlers.characters({ id: currentCharId, all: true });
    handlers.initiative();
    if (typeof loadTreasuryTab === 'function') handlers.treasury();
    if (typeof loadHandouts === 'function') loadHandouts();
  };
  connectRealtime(handlers);
});
