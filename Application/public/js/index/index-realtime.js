// Written by Irmak Hakman — 2026-12-08 17:20
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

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
      if (currentCharId && payload.id === currentCharId && !_suppressSSEReload) {
        try {
          const headers = {};
          if (charPasswords[currentCharId]) headers['X-Character-Password'] = charPasswords[currentCharId];
          const res = await fetch(`/api/characters/${currentCharId}`, { headers });
          if (res.ok) {
            const char = await res.json();
            // Field-level apply when the broadcast names the changed keys — only
            // those fields update, and any field you're editing is left alone.
            // Fall back to a full apply for full saves / older broadcasts.
            if (Array.isArray(payload.keys) && payload.keys.length) applyPartial(payload.keys, char.data);
            // After a dropped connection: every field, but still skipping the
            // ones being edited, so a reconnect never wipes what you typed.
            else if (payload.all) applyPartial(Object.keys(char.data || {}), char.data || {});
            else applyData(char.data);
            document.getElementById('char-title').textContent = char.name || 'Character Sheet';
            renderShopWallet();
          }
        } catch {}
      }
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
