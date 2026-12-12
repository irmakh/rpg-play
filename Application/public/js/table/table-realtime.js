// Written by Irmak Hakman — 2026-12-12 14:52
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Real-time updates (connectRealtime in js/lib/realtime.js) ────────────────
function startSSE() {
  connectRealtime({
    // The DM imported or removed books of class features: match the names again.
    classFeatures: () => { if (typeof ftForget === 'function') { ftForget(); ftRefreshAll(); } },
    table: (d) => {
      switch (d.action) {
        case 'map-updated':
          showMapLoadingOverlay();
          fetchAll(); break;
        case 'state-updated':
          fetchAll(); break;
        case 'token-added':
          if (!tokens.find(t => t.id === d.token.id)) tokens.push(d.token);
          if (d.token.type === 'monster' && d.token.linkedId && typeof ensureTableMonster === 'function') ensureTableMonster(d.token.linkedId);
          renderTokens(); break;
        case 'token-moved': {
          // Record the pre-move position for Undo so any client can revert a move
          // another player just made. Skip our own echo (local pos already == new).
          const prev = tokens.find(t => t.id === d.id);
          if (prev && (prev.x !== d.x || prev.y !== d.y)) {
            recordTokenMove(d.id, prev.x || 0, prev.y || 0, prev.movedFt || 0);
          }
          patchToken(d.id, { x: d.x, y: d.y, movedFt: d.movedFt });
          renderTokens(); break;
        }
        case 'token-updated': {
          if (typeof combatNewsFromUpdate === 'function') combatNewsFromUpdate(d);
          const prevU = tokens.find(t => t.id === d.token.id);
          if (prevU && (prevU.x !== d.token.x || prevU.y !== d.token.y)) {
            recordTokenMove(d.token.id, prevU.x || 0, prevU.y || 0, prevU.movedFt || 0);
          }
          replaceToken(d.token); renderTokens();
          // Initiative HP bars read token HP first — keep them live on any token change.
          renderInitiativeTracker();
          if (selectedTokenId === d.token.id) updateHpPanel(d.token);
          // Refresh side qroll if it was the active token (HP changed), or if a
          // monster in the panel spent or got back spell uses (another DM screen).
          if (d.token.id === getActiveTurnTokenId()
              || (d.token.id === _sideQrollTokenId && prevU && (prevU.spellUses || '') !== (d.token.spellUses || ''))) {
            _sideQrollTokenId = null; loadSideQroll();
          }
          break;
        }
        case 'token-removed':
          if (_dragPendingTimer && dragState?.tokenId === d.id) {
            clearTimeout(_dragPendingTimer); _dragPendingTimer = null;
          }
          if (dragState?.tokenId === d.id) {
            dragState = null; oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
          }
          if (selectedTokenId === d.id) { selectedTokenId = null; closeHpPanel(); }
          tokens = tokens.filter(t => t.id !== d.id);
          if (lastTokenMove?.tokenId === d.id) { lastTokenMove = null; }
          updateUndoButton();
          renderTokens(); break;
        case 'tokens-cleared':
          if (_dragPendingTimer) { clearTimeout(_dragPendingTimer); _dragPendingTimer = null; }
          dragState = null; oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
          selectedTokenId = null; closeHpPanel();
          tokens = []; lastTokenMove = null; updateUndoButton(); renderTokens(); break;
        case 'fog-updated':
          applyFogRegions(d.fogRegions); break;
        case 'items-updated':
          applyHiddenItems(d.hiddenItems); break;
        case 'notes-updated':   // sent to the DM alone
          if (typeof applyMapNotes === 'function') applyMapNotes(d.mapNotes); break;
        case 'ping':
          renderPing(d.x, d.y, d.color); break;
        case 'image-reveal':
          showImageRevealModal(d.mediumUrl || d.url); break;
      }
    },
    // The DM parked or un-parked the table. Guarded like the other optional
    // handlers so a page that does not load table-waiting.js is unaffected.
    'waiting-screen': (d) => {
      if (typeof applyWaitingScreen === 'function') applyWaitingScreen(d && d.active);
    },
    'rt-reconnected': () => refreshAfterReconnect(),
    initiative: async (d) => {
      const prevCurrentId = initData.currentId;
      await fetchInitiative();
      // Item 7: turn advances (next/prev) must NOT hijack the side panel away from
      // what the user manually clicked. Only release the manual view selection when
      // combat itself starts/ends/clears. 'next'/'prev'/'updated' keep the selection,
      // so the panel only auto-follows the active turn when the user hasn't picked a
      // combatant to watch.
      if (['start', 'end', 'clear'].includes(d?.action)) {
        _sideViewInitId = null;
      }
      // Only invalidate the side panel cache if the active turn actually changed
      if (initData.currentId !== prevCurrentId) _sideQrollTokenId = null;
      // v396: the turn moved on - open its token as a click would, if this
      // device asked for that (Preferences). Before the redraws below, which
      // then find the panel already showing it.
      if (initData.currentId && initData.currentId !== prevCurrentId && typeof turnAutoSelect === 'function') turnAutoSelect();
      renderInitiativeTracker();
      updateInitiativeButton();
      renderTokens();
      loadSideQroll();
      // Ping the newly active token's map position
      const activeTokId = getActiveTurnTokenId();
      const activeTok = activeTokId ? tokens.find(t => t.id === activeTokId) : null;
      if (activeTok) renderTurnPing(activeTok.x || 0, activeTok.y || 0);
    },
    characters: async (d) => {
      if (d.action !== 'updated') return;
      // Reload side panel data if the changed character is linked to the token
      // currently shown in the panel (selected/viewed) or the active-turn token.
      // The tokenless "my sheet" view is keyed by SIDE_SELF, not a token id, so
      // it is invisible to the token lookup below and used to sit stale forever
      // - wearing an item changed AC on the server and nothing on screen.
      if (_sideQrollTokenId === SIDE_SELF) {
        if (d.id === _sideCharId) loadOwnCharacterSheet();
      } else {
        const sideTok   = _sideQrollTokenId ? tokens.find(t => t.id === _sideQrollTokenId) : null;
        const activeTok = tokens.find(t => t.id === getActiveTurnTokenId());
        if (sideTok?.linkedId === d.id || activeTok?.linkedId === d.id) {
          _sideQrollTokenId = null;
          loadSideQroll();
        }
      }
      // If the changed character is in initiative, re-fetch its HP/AC so the
      // tracker reflects sheet edits live (AC comes from this cache, not the token).
      const inInitiative = (initData.entries || []).some(e =>
        e.charId === d.id || _findInitToken(e)?.linkedId === d.id);
      if (inInitiative) _fetchInitCharData();
    },
    chat: (entry) => {
      if (entry.dmOnly && (typeof isDM !== 'function' || !isDM())) return;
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
    'chat-delete': (d) => {
      const div = document.querySelector(`[data-entry-id="${CSS.escape(d.id)}"]`);
      if (div) div.remove();
    },
    drawing: (d) => {
      if (d.action === 'add') {
        if (!drawings.find(s => s.id === d.shape.id)) drawings.push(d.shape);
        renderDrawings();
      } else if (d.action === 'preview') {
        // Show another client's in-progress shape on the overlay canvas
        if (currentTool !== 'draw') renderDrawPreview(d.shape);
      } else if (d.action === 'update') {
        const idx = drawings.findIndex(s => s.id === d.shape.id);
        if (idx !== -1) drawings[idx] = d.shape;
        renderDrawings();
      } else if (d.action === 'remove') {
        if (selectedShapeId === d.id) {
          selectedShapeId = null; shapeEditState = null;
          oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
          if (typeof updateDrawSelectionUI === 'function') updateDrawSelectionUI();
        }
        drawings = drawings.filter(s => s.id !== d.id);
        renderDrawings();
      } else if (d.action === 'clear') {
        selectedShapeId = null; shapeEditState = null;
        drawings = [];
        renderDrawings();
        oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        if (typeof updateDrawSelectionUI === 'function') updateDrawSelectionUI();
      }
    },
    'dice-roll': (d) => {
      if (_selfRollIds.has(d.rollId)) { _selfRollIds.delete(d.rollId); return; }
      // A multi-type damage roll arrives with groups and replays as one grouped
      // overlay; everything else keeps the single-die animation.
      if (Array.isArray(d.groups) && d.groups.length) showDiceGroups(d.groups, d.total, d.label, d.duration);
      else showDiceAnimation(d.sides, d.dieResults || [d.dieResult], d.modifier, d.total, d.label, d.duration, d.usedIdx ?? -1);
    },
    monsters: (d) => {
      // A copy of an official monster made on the Monsters page: pickable at once.
      if (d.action === 'created' && d.id && !_monsterList.some(m => m.id === d.id)) {
        _monsterList.push({ id: d.id, name: d.name, cr: d.cr, data: d.data || {} });
        return;
      }
      if (d.action === 'portrait-updated') {
        // Update local cache so the modal thumbnail is correct immediately
        const mon = _monsterList.find(m => m.id === d.id);
        if (mon) { if (!mon.data) mon.data = {}; mon.data.portrait = d.portrait; mon.data.portraitThumb = d.portraitThumb || null; }
        // If the add-token modal is open, refresh its monster tab
        const modal = document.getElementById('add-token-modal');
        if (modal && modal.style.display !== 'none') populateAddTokenModal(_charList);
      } else if (d.action === 'updated') {
        const mon = _monsterList.find(m => m.id === d.id);
        if (mon) { mon.name = d.name; mon.cr = d.cr; mon.data = d.data || {}; }
        // Refresh side panel if it's showing a token linked to this monster
        const sideTok = _sideQrollTokenId ? tokens.find(t => t.id === _sideQrollTokenId) : null;
        if (sideTok?.linkedId === d.id) { _sideQrollTokenId = null; loadSideQroll(); }
        // Refresh stat block modal if it's open for this monster
        const infoModal = document.getElementById('monster-info-modal');
        if (infoModal && infoModal.style.display !== 'none' && _infoModalMonsterId === d.id) {
          document.getElementById('monster-info-table-title').textContent = d.name || 'Monster';
          document.getElementById('monster-info-table-body').innerHTML = renderMonsterStatBlock(d.data || {});
        }
      }
    },
    notification: (d) => { typeof handleNotification === 'function' && handleNotification(d); },
    sound: (d) => { if (typeof handleSoundEvent === 'function') handleSoundEvent(d); },
    // DM rolled/set weather or moved the campaign date — refresh the toolbar widget.
    handouts: () => {
      // Covers hand-out, outcome confirmation and recall alike; the server
      // decides what this character may now see.
      if (typeof loadTableHandouts === 'function') loadTableHandouts();
      // Keep the right-panel tab in step — this is how a DM sees a roll land.
      if (typeof loadSideHandouts === 'function' && _sideCharId) loadSideHandouts(_sideCharId);
      // And the hand-out dialog, which is where a DM watches checks land.
      if (typeof handoutModalIsOpen === 'function' && handoutModalIsOpen()) _hoModalLoad();
    },
    'calendar-updated': () => { if (typeof loadTableWeather === 'function') loadTableWeather(); },
  });
}

function patchToken(id, fields) {
  const tok = tokens.find(t => t.id === id);
  if (tok) Object.assign(tok, fields);
}
function replaceToken(newTok) {
  const idx = tokens.findIndex(t => t.id === newTok.id);
  if (idx >= 0) tokens[idx] = newTok;
  else tokens.push(newTok);
}

// ── Map image loading ─────────────────────────────────────────────────────────
// Normally the map is just an <img src="/api/table/map">, which redirects to the
// file's static URL. While a waiting screen is up that static URL is closed on
// the server, because leaving it open would make the whole feature cosmetic —
// so the DM fetches the bytes with their password instead and renders a blob.
// An <img src> can never send a header, which is precisely why players can't.
let _mapBlobUrl = null;
function releaseMapBlob() {
  if (_mapBlobUrl) { try { URL.revokeObjectURL(_mapBlobUrl); } catch {} _mapBlobUrl = null; }
}

async function loadMapInto(img) {
  releaseMapBlob();
  if (!isWaitingScreenActive()) {
    img.src = '/api/table/map?' + Date.now();     // unchanged everyday path
    return;
  }
  if (!isDM()) { img.src = ''; img.style.display = 'none'; return; }
  try {
    const r = await fetch('/api/table/map', { headers: authHeaders() });
    if (!r.ok) { img.src = ''; return; }
    _mapBlobUrl = URL.createObjectURL(await r.blob());
    img.src = _mapBlobUrl;
  } catch { img.src = ''; }
}

// ── After a dropped connection ───────────────────────────────────────────────
// Whatever changed while the light was amber or red never arrived, so fetch
// the table again. The map image is only reloaded when the map itself
// changed; tokens, fog, items, notes and initiative always are.
async function refreshAfterReconnect() {
  try {
    const res = await fetch('/api/table', { headers: authHeaders() });
    if (!res.ok) return;
    const { state, tokens: tok } = await res.json();
    const mapChanged = !tableState || !!state.hasMap !== !!tableState.hasMap
      || state.mapWidth !== tableState.mapWidth || state.mapHeight !== tableState.mapHeight;
    if (mapChanged) { await fetchAll(); }
    else {
      tableState = state;
      tokens = tok;
      applyFogRegions(state.fogRegions || []);
      applyHiddenItems(state.hiddenItems || []);
      if (typeof applyMapNotes === 'function') applyMapNotes(state.mapNotes || []);
      renderFog();
      renderItems();
      renderTokens();
    }
    await fetchInitiative();
    renderInitiativeTracker();
    updateInitiativeButton();
    loadSideQroll();
  } catch (err) { console.error(err); }
}

// ── Data fetching ─────────────────────────────────────────────────────────────
async function fetchAll() {
  try {
    // Authenticated: while a waiting screen is up the server decides what this
    // caller may see, and it can only do that if it knows who is asking. A
    // player gets no map and only their own token; the DM gets everything.
    const res = await fetch('/api/table', { headers: authHeaders() });
    if (!res.ok) return;
    const { state, tokens: tok } = await res.json();
    tableState = state;
    tokens = tok;
    const { w, h } = getCanvasSize();
    resizeCanvases(w, h);
    if (tableState.hasMap) {
      mapImg.onload  = hideMapLoadingOverlay;
      mapImg.onerror = hideMapLoadingOverlay;
      await loadMapInto(mapImg);
      mapImg.style.display = '';
    } else {
      hideMapLoadingOverlay();
      releaseMapBlob();
      mapImg.src = '';
      mapImg.style.display = 'none';
    }
    applyFogRegions(state.fogRegions || []);
    applyHiddenItems(state.hiddenItems || []);
    if (typeof applyMapNotes === 'function') applyMapNotes(state.mapNotes || []);
    renderGrid();
    renderFog();
    renderItems();
    renderDrawings();
    renderTokens();
  } catch (err) { console.error(err); }
}

// Finds the map token for an initiative entry using all available links.
// No cache lookups — uses live tokens array only.
function _findInitToken(e) {
  return tokens.find(t => t.initiativeId === e.id)
    || (e.charId ? tokens.find(t => t.linkedId === e.charId && t.type !== 'monster') : null)
    || (!e.monsterId ? tokens.find(t => t.name === e.name && t.type !== 'monster') : null)
    || null;
}

async function fetchInitiative() {
  try {
    // With our credential: the server hides pre-combat monsters (and hidden tokens) from anyone else (v237).
    const res = await fetch('/api/initiative', { headers: authHeaders() });
    if (!res.ok) return;
    initData = await res.json();
    _fetchInitCharData();
  } catch {}
}

// Fetches HP/AC directly from character API for each player initiative entry.
// Fires in the background — re-renders initiative when done.
async function _fetchInitCharData() {
  const playerEntries = (initData.entries || []).filter(e => !e.monsterId);
  if (!playerEntries.length) { _initCharData = {}; return; }
  const next = {};
  await Promise.all(playerEntries.map(async (e) => {
    const tok = _findInitToken(e);
    const charId = e.charId || tok?.linkedId || '';
    if (!charId || tok?.type === 'monster') return;
    try {
      // qroll needs a login since v240.
      const r = await fetch(`/api/characters/${charId}/qroll`, { headers: authHeaders() });
      if (!r.ok) return;
      const c = await r.json();
      const d = c.data || {};
      const rawCur = parseInt(d.hpcur), rawMax = parseInt(d.hpmax);
      next[e.id] = {
        hpCurrent: isNaN(rawCur) ? null : rawCur,
        hpMax:     isNaN(rawMax) ? null : rawMax,
        ac:        d.ac != null && d.ac !== '' ? (parseInt(d.ac) || null) : null,
      };
    } catch {}
  }));
  _initCharData = next;
  renderInitiativeTracker();
}
