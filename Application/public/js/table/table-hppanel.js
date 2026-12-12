// Written by Irmak Hakman — 2026-12-12 05:14
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── HP Panel ──────────────────────────────────────────────────────────────────
async function openHpPanel(tok) {
  // Characters may only open the panel for their own token
  if (!isDM() && !isMyToken(tok)) { closeHpPanel(); return; }
  selectedTokenId = tok.id;
  _hpPanelAc = tok.ac != null ? tok.ac : null;

  // Show right panel token details
  // A real token takes over from the tokenless "my sheet" view, so drop that
  // marker and let the token-only chrome (HP, AC, conditions) show again.
  document.getElementById('rp-token-details')?.classList.remove('rp-selfsheet');
  const details = document.getElementById('rp-token-details');
  const placeholder = document.getElementById('rp-placeholder');
  if (details) details.style.display = '';
  if (placeholder) placeholder.style.display = 'none';
  const sp = document.getElementById('side-panel');
  if (sp) { sp.style.display = ''; sp.classList.add('rp-open'); sp.scrollTop = 0; }
  const body = document.getElementById('rp-body');
  if (body) body.scrollTop = 0;
  if (typeof rightPanelFold === 'function') rightPanelFold(false, true);

  _refreshHpPanel(tok);

  // Trigger character/monster sheet load
  _sideQrollTokenId = null;
  loadSideQroll();

  if (tok.linkedId) {
    try {
      if (tok.type === 'monster' && tok.ac == null) {
        // Fallback for old monster tokens placed before AC was stored on the token (DM only)
        if (isDM()) {
          const r = await fetch(`/api/monsters/${tok.linkedId}`, { headers: { 'X-Master-Password': masterPw } });
          if (r.ok) {
            const m = await r.json();
            const ac = [].concat((m.data || {}).ac || [])[0];
            _hpPanelAc = typeof ac === 'number' ? ac : (ac && ac.ac != null ? ac.ac : null);
          }
        }
      } else if (tok.type !== 'monster') {
        // Characters/NPCs: always fetch real-time via the qroll endpoint (AC can
        // change). It needs a login since v240, hence authHeaders().
        const r = await fetch(`/api/characters/${tok.linkedId}/qroll`, { headers: authHeaders() });
        if (r.ok) {
          const c = await r.json();
          const ac = (c.data || {}).ac;
          _hpPanelAc = ac != null && ac !== '' ? (parseInt(ac) || null) : null;
          // Cache AC on the token so initiative panel can display it
          const liveTok = tokens.find(t => t.id === tok.id);
          if (liveTok && _hpPanelAc != null) { liveTok.ac = _hpPanelAc; renderInitiativeTracker(); }
        }
      }
    } catch {}
  }
  // Only update if the same token is still selected
  if (selectedTokenId === tok.id) {
    const acEl = document.getElementById('hp-ac-display');
    if (acEl) acEl.textContent = _hpPanelAc != null ? _hpPanelAc : '—';
  }
}
function closeHpPanel() {
  const details = document.getElementById('rp-token-details');
  const placeholder = document.getElementById('rp-placeholder');
  if (details) details.style.display = 'none';
  if (placeholder) placeholder.style.display = '';
  _hpPanelAc = null;
  // Folds to its strip rather than vanishing (rightPanelFold, table-chat.js).
  // (The console loads this file too and has no strip: its panel just closes.)
  if (document.getElementById('right-strip') && typeof rightPanelFold === 'function') rightPanelFold(true, true);
  else document.getElementById('side-panel')?.classList.remove('rp-open');
}
// The hit point bar and its colour, from 0 to 1.
function _hpBarSync(pct) {
  const bar = document.getElementById('hp-bar-fill');
  if (bar) { bar.style.width = Math.round(pct * 100) + '%'; bar.style.background = hpBarColor(pct); }
}

function _refreshHpPanel(tok) {
  const v412 = !!document.getElementById('rp-rail');   // the table screen; the console keeps its own panel
  setTimeout(_hpPreview, 0);   // after patchToken: the preview reads the token's new HP
  const hpPct = (tok.hpMax || 0) > 0 ? Math.max(0, Math.min(1, (tok.hpCurrent || 0) / tok.hpMax)) : 0;
  // Prefer the token's live AC (kept current by SSE token-updated) over the cache
  // fetched on panel open, so AC changes on the character sheet refresh in real time.
  if (tok.ac != null) _hpPanelAc = tok.ac;
  const acEl = document.getElementById('hp-ac-display');
  if (acEl) acEl.textContent = _hpPanelAc != null ? _hpPanelAc : '—';

  // Portrait in right panel header
  const rpImg = document.getElementById('rp-portrait-img');
  const rpPh  = document.getElementById('rp-portrait-ph');
  const portrait = tok.portraitThumb || tok.portrait || '';
  if (rpImg && rpPh) {
    if (portrait) {
      rpImg.src = portrait; rpImg.style.display = ''; rpPh.style.display = 'none';
    } else {
      rpImg.style.display = 'none'; rpPh.style.display = '';
      rpPh.innerHTML = tok.type === 'monster' ? '🐉' : tok.type === 'companion' ? '🐾' : '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-swords"></use></svg>';
    }
  }

  // Speed stat
  const speedVal = document.getElementById('rp-speed-val');
  if (speedVal) speedVal.textContent = tok.speed || 30;

  // The name wraps onto up to two lines (.rp-name-main, table.css). For the DM
  // a labelled monster leads with its player-facing identifier; its kind starts
  // the line underneath (monsterSubtitle, table-monsters.js).
  const hpNameEl = document.getElementById('hp-panel-name');
  if (isDM() && tok.type === 'monster' && tok.label) {
    const baseName = tok.name.slice(0, tok.name.length - tok.label.length).trimEnd() || tok.name;
    hpNameEl.innerHTML = `<span class="rp-name-main">${esc(tok.label)}</span>` + (v412 ? '' : `<span class="rp-name-type">${esc(baseName)}</span>`);
  } else {
    hpNameEl.innerHTML = `<span class="rp-name-main">${esc(tokDisplayName(tok))}</span>`;
  }
  const canEdit = isDM() || isMyToken(tok);
  // A player runs their own companion (table-companions.js) as the DM runs a
  // monster: dismiss, rename, picture, hide, its own initiative.
  const ownCompanion = tok.type === 'companion' && isMyToken(tok);
  sideTokenAccess(isDM() || ownCompanion);
  const delBtn = document.getElementById('hp-del-btn');
  if (delBtn) {
    if (v412) delBtn.textContent = tok.type === 'companion' ? 'Dismiss' : 'Remove';
    delBtn.style.display = isDM() || ownCompanion ? '' : 'none';
    delBtn.title = tok.type === 'companion' ? 'Dismiss companion' : 'Delete token';
  }
  const editLabelBtn = document.getElementById('hp-edit-label-btn');
  if (editLabelBtn) {
    editLabelBtn.style.display = isDM() || ownCompanion ? '' : 'none';
    editLabelBtn.title = tok.type === 'companion' ? 'Rename' : 'Edit identifier';
  }
  // HP change inputs — visible only to editors
  const hpEditArea = document.getElementById('hp-edit-area');
  if (hpEditArea) hpEditArea.style.display = canEdit ? '' : 'none';
  const labelRow = document.getElementById('hp-label-row');
  const labelInput = document.getElementById('hp-label-input');
  if (labelRow && !v412) labelRow.style.display = 'none';
  // In the Token section the box is always there; not refilled while typed in.
  else if (labelInput && (labelInput.dataset.tok !== tok.id || labelInput.ownerDocument.activeElement !== labelInput)) {
    labelInput.dataset.tok = tok.id;
    labelInput.value = tok.type === 'companion' ? tok.name : tok.label || '';
  }
  const curEl = document.getElementById('hp-cur-display');
  curEl.textContent = tok.hpCurrent || 0;
  curEl.style.color = hpBarColor(hpPct);
  _hpBarSync(hpPct);
  document.getElementById('hp-max-display').textContent = tok.hpMax || 0;
  const temp = tok.hpTemp || 0;
  const tempWrap = document.getElementById('hp-temp-display-wrap');
  tempWrap.style.display = temp > 0 ? '' : 'none';
  document.getElementById('hp-temp-display').textContent = temp;
  const tempInput = document.getElementById('hp-temp-input');
  if (tempInput) tempInput.value = temp;
  // Visibility toggle — DM only
  const visRow = document.getElementById('hp-vis-row');
  const visBtn = document.getElementById('hp-vis-btn');
  if (visRow && visBtn) {
    if (isDM() || ownCompanion) {
      visRow.style.display = '';
      const isVisible = tok.visible !== false;
      const who = isDM() ? 'players' : 'the others';
      visBtn.innerHTML = isVisible ? `<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye"></use></svg> Visible to ${who}` : `<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye-off"></use></svg> Hidden from ${who}`;
      const visLbl = document.getElementById('hp-vis-lbl');
      if (visLbl) {
        visLbl.textContent = isDM() ? 'Players can see it' : 'The others can see it';
        visBtn.textContent = isVisible ? 'Visible' : 'Hidden';
        visBtn.setAttribute('aria-pressed', String(isVisible));
      } else visBtn.style.background = isVisible ? 'var(--verdigris)' : 'var(--blood)';
      if (!visLbl) { visBtn.style.color = 'var(--ink)'; visBtn.style.border = 'none'; }
    } else {
      visRow.style.display = 'none';
    }
  }
  // Conditions grid — all editors
  const condGrid = document.getElementById('hp-conditions-grid');
  if (condGrid) {
    const active = parseConditions(tok.conditions);
    // v409, the table screen: active conditions are listed by name with their
    // rounds (renderCombatPanel) and this grid, with full names, opens from
    // "Add condition". The console has no such button and keeps the short grid.
    const full = _condPickerSync(tok.id);
    condGrid.innerHTML = '';
    for (const c of CONDITIONS) {
      const btn = document.createElement('button');
      btn.className = 'cond-btn' + (active.includes(c) ? ' active' : '');
      btn.type = 'button';
      btn.textContent = full ? c : COND_ABBREV[c];
      btn.title = c;
      btn.setAttribute('aria-pressed', active.includes(c) ? 'true' : 'false');
      btn.onclick = () => toggleCondition(c);
      condGrid.appendChild(btn);
    }
    // Concentration is kept apart from the conditions (combat.js): casting a
    // concentration spell sets it, and damage asks for the CON save. This
    // button shows it and lets it be set or dropped by hand.
    const con = document.createElement('button');
    con.className = 'cond-btn cond-conc' + (tok.concentration ? ' active' : '');
    con.type = 'button';
    con.textContent = full ? 'Concentration' : 'CON';
    con.title = tok.concentration ? `Concentrating on ${tok.concentration}. Click to drop it.` : 'Concentration (click to mark)';
    con.setAttribute('aria-pressed', tok.concentration ? 'true' : 'false');
    con.onclick = () => toggleConcentration(tok.id);
    condGrid.appendChild(con);
  }
  if (typeof renderCombatPanel === 'function') renderCombatPanel(tok);
  // Roll Initiative — DM, all token types; a companion's owner, for one that
  // takes its own turn (one that shares its owner's turn has no row).
  const initRow = document.getElementById('hp-init-row');
  const initBtn = document.getElementById('hp-init-btn');
  const statRow = document.getElementById('hp-stat-row');
  if (statRow) statRow.style.display = isDM() && tok.type === 'monster' && tok.linkedId ? '' : 'none';
  if (initRow && initBtn) {
    const companionTurn = tok.type === 'companion' && companionOf(tok).initMode === 'own';
    if (isDM() || (ownCompanion && companionTurn)) {
      initRow.style.display = '';
      const labelBtn = document.getElementById('hp-init-label-btn');
      if (labelBtn) labelBtn.innerHTML = '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-pencil"></use></svg> '
        + (tok.type === 'companion' ? 'Rename' : 'Edit Identifier');
      const hasEntry = !!initData.entries.find(e => e.id === tok.initiativeId);
      if (v412) {
        const sub = document.getElementById('hp-init-sub');
        if (tok.type === 'companion' && !companionTurn) initRow.style.display = 'none';   // it shares its owner's turn
        if (sub) sub.textContent = hasEntry ? 'In the turn order' : 'Not in the turn order';
        initBtn.textContent = hasEntry ? 'Roll again' : 'Roll';
      } else if (tok.type === 'companion' && !companionTurn) {
        initBtn.innerHTML = '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg> Shares its owner\'s turn';
      } else if (tok.type === 'monster') {
        initBtn.innerHTML = '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg> Roll Monster Initiative';
      } else {
        initBtn.innerHTML = hasEntry ? '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg> Reroll Initiative' : '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg> Roll Initiative';
      }
    } else {
      initRow.style.display = 'none';
    }
  }
  // Token portrait upload — DM on monster tokens, and a companion's owner
  const portraitRow = document.getElementById('hp-portrait-row');
  const portraitPreview = document.getElementById('hp-portrait-preview');
  const portraitResetBtn = document.getElementById('hp-portrait-reset-btn');
  if (portraitRow) {
    if ((isDM() && (tok.type === 'monster' || tok.type === 'companion')) || ownCompanion) {
      portraitRow.style.display = '';
      const img = tok.portraitThumb || tok.portrait || '';
      if (img && portraitPreview) { portraitPreview.src = img; portraitPreview.style.display = ''; }
      else if (portraitPreview) { portraitPreview.src = ''; portraitPreview.style.display = 'none'; }
      if (portraitResetBtn) portraitResetBtn.style.display = tok.customPortrait ? '' : 'none';
    } else {
      portraitRow.style.display = 'none';
    }
  }
  // Token assignment — DM only
  const assignRow = document.getElementById('hp-assign-row');
  const assignSel = document.getElementById('hp-assign-sel');
  const unassignBtn = document.getElementById('hp-unassign-btn');
  if (assignRow && assignSel) {
    if (isDM()) {
      assignRow.style.display = '';
      const currentAssign = tok.assignedCharId || (tok.type !== 'monster' ? tok.linkedId : '');
      assignSel.innerHTML = '<option value="">(Unassigned)</option>' +
        // Escaped (v235): names are typed by players, and this panel is the DM's.
        _charList.map(c => `<option value="${esc(c.id)}"${currentAssign === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
      if (unassignBtn) unassignBtn.style.display = tok.assignedCharId ? '' : 'none';
    } else {
      assignRow.style.display = 'none';
    }
  }
}

function openTokenPortraitUpload() {
  document.getElementById('hp-portrait-input')?.click();
}

function onTokenPortraitChosen(input) {
  const file = input.files[0];
  if (!file) return;
  input.value = '';
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok) return;
  const reader = new FileReader();
  reader.onload = async e => {
    const dataUrl = e.target.result;
    const preview = document.getElementById('hp-portrait-preview');
    if (preview) { preview.src = dataUrl; preview.style.display = ''; }
    // Also update header portrait
    const rpImg = document.getElementById('rp-portrait-img');
    const rpPh  = document.getElementById('rp-portrait-ph');
    if (rpImg) { rpImg.src = dataUrl; rpImg.style.display = ''; }
    if (rpPh) rpPh.style.display = 'none';
    try {
      const res = await fetch(`/api/table/tokens/${tok.id}/portrait`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ dataUrl })
      });
      if (!res.ok) { showToast('Portrait upload failed.', true); return; }
      const data = await res.json();
      patchToken(tok.id, { portrait: data.portrait, portraitThumb: data.portraitThumb, customPortrait: 1 });
      renderTokens();
      const resetBtn = document.getElementById('hp-portrait-reset-btn');
      if (resetBtn) resetBtn.style.display = '';
    } catch { showToast('Connection error.', true); }
  };
  reader.readAsDataURL(file);
}

async function removeTokenCustomPortrait() {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok || !(isDM() || (tok.type === 'companion' && isMyToken(tok)))) return;
  try {
    const res = await fetch(`/api/table/tokens/${tok.id}/portrait`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ dataUrl: '' })
    });
    if (!res.ok) { showToast('Failed to reset portrait.', true); return; }
    const data = await res.json();
    patchToken(tok.id, { portrait: data.portrait, portraitThumb: data.portraitThumb, customPortrait: 0 });
    renderTokens();
    const newPortrait = data.portraitThumb || data.portrait || '';
    const preview = document.getElementById('hp-portrait-preview');
    if (preview) {
      if (newPortrait) { preview.src = newPortrait; preview.style.display = ''; }
      else { preview.src = ''; preview.style.display = 'none'; }
    }
    // Also update header portrait
    const rpImg = document.getElementById('rp-portrait-img');
    const rpPh  = document.getElementById('rp-portrait-ph');
    if (rpImg && rpPh) {
      if (newPortrait) { rpImg.src = newPortrait; rpImg.style.display = ''; rpPh.style.display = 'none'; }
      else { rpImg.style.display = 'none'; rpPh.style.display = ''; rpPh.textContent = '🐉'; }
    }
    const resetBtn = document.getElementById('hp-portrait-reset-btn');
    if (resetBtn) resetBtn.style.display = 'none';
  } catch { showToast('Connection error.', true); }
}

async function toggleTokenVisibility() {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok || !(isDM() || (tok.type === 'companion' && isMyToken(tok)))) return;
  await _putHp({ visible: tok.visible === false });
}

function openEditLabel() {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok || !(isDM() || (tok.type === 'companion' && isMyToken(tok)))) return;
  const input = document.getElementById('hp-label-input');
  // A companion has no identifier: the box renames it.
  if (input) input.value = tok.type === 'companion' ? tok.name : tok.label || '';
  const row = document.getElementById('hp-label-row');
  if (row) row.style.display = '';
  setSideTab('token');
  setTimeout(() => input?.focus(), 30);
}

function cancelEditLabel() {
  const row = document.getElementById('hp-label-row');
  if (row && !document.getElementById('rp-rail')) { row.style.display = 'none'; return; }
  const input = document.getElementById('hp-label-input');
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (input && tok) { input.blur(); input.value = tok.type === 'companion' ? tok.name : tok.label || ''; }
}

// The "Full stat block" button of the Token section.
function openSelectedStatBlock() {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (tok && tok.linkedId) showMonsterInfoModal(tok.linkedId);
}

async function saveEditLabel() {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok) return;
  const newLabel = (document.getElementById('hp-label-input')?.value || '').trim();
  if (!newLabel) return;
  if (tok.type === 'companion') {
    if (!isMyToken(tok)) return;
    const name = newLabel.slice(0, 60);
    try {
      const res = await fetch(`/api/table/tokens/${tok.id}`, {
        method: 'PUT', headers: authHeaders(), body: JSON.stringify({ name }),
      });
      if (!res.ok) return showToast('Failed to rename.', true);
      patchToken(tok.id, { name });
      cancelEditLabel();
      _refreshHpPanel({ ...tok, name });
      renderTokens();
      _sideQrollTokenId = null;
      loadSideQroll();
    } catch { showToast('Connection error.', true); }
    return;
  }
  if (!isDM()) return;
  const baseName = tok.label ? tok.name.slice(0, tok.name.length - tok.label.length).trimEnd() : tok.name;
  const newName = baseName ? `${baseName} ${newLabel}` : newLabel;
  try {
    const res = await fetch(`/api/table/tokens/${tok.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
      body: JSON.stringify({ name: newName, label: newLabel }),
    });
    if (!res.ok) return showToast('Failed to update identifier.', true);
    patchToken(tok.id, { name: newName, label: newLabel });
    cancelEditLabel();
    _refreshHpPanel({ ...tok, name: newName, label: newLabel });
    renderTokens();
    _sideQrollTokenId = null;
    loadSideQroll();
  } catch { showToast('Connection error.', true); }
}

function rollTokenInitiative() {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok) return;
  if (tok.type === 'companion') {
    if (companionOf(tok).initMode === 'own') rollCompanionInitiative(tok.id);
    return;
  }
  if (!isDM()) return;
  if (tok.type === 'monster') {
    openGroupInitModal(tok, null);
  } else {
    _startCharInitRoll(tok);
  }
}

function rollMonsterInitiativeFromPanel() {
  if (!isDM()) return;
  const panelTok = _sideQrollTokenId ? tokens.find(t => t.id === _sideQrollTokenId) : null;
  if (!panelTok || panelTok.type !== 'monster') return;
  _startMonsterInitRoll(panelTok);
}

function _startMonsterInitRoll(tok) {
  const initBonus = _groupInitDexMod(tok);
  const existingEntry = initData.entries.find(e => e.id === tok.initiativeId);
  const tokId = tok.id, tokName = tok.name, tokLinkedId = tok.linkedId, tokInitId = tok.initiativeId;
  rollPending = {
    label: 'Initiative',
    modifier: initBonus,
    dmOnlyChat: true,
    skipDiceBroadcast: true,
    afterRoll: async (total) => {
      try {
        if (existingEntry) {
          const res = await fetch(`/api/initiative/entries/${tokInitId}/roll`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
            body: JSON.stringify({ roll: total })
          });
          if (!res.ok) return showToast('Failed to update initiative.', true);
        } else {
          const res = await fetch('/api/initiative/entries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
            body: JSON.stringify({ name: tokName, roll: total, monsterId: tokLinkedId || '' })
          });
          if (!res.ok) return showToast('Failed to add initiative entry.', true);
          const data = await res.json();
          if (data.id) {
            await fetch(`/api/table/tokens/${tokId}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
              body: JSON.stringify({ initiativeId: data.id })
            });
            patchToken(tokId, { initiativeId: data.id });
          }
        }
        const updatedTok = tokens.find(t => t.id === tokId);
        if (updatedTok && selectedTokenId === tokId) _refreshHpPanel(updatedTok);
      } catch { showToast('Connection error.', true); }
    }
  };
  // Ask mode asks here too: passing 'ask' straight on rolled two dice (v395 fix).
  if (diceMode === 'ask') { _showAdvModal('Initiative'); return; }
  confirmRoll(diceMode); // item 2: persistent dice mode
}

// Roll initiative for a player/NPC character token (not a monster).
// Always POSTs charId + name: the server upserts by charId (one entry per character)
// and re-links the map token so the entry shows the correct portrait / HP / AC.
function _startCharInitRoll(tok) {
  const tokId = tok.id, tokCharId = tok.linkedId || '';
  const d = qrollData && _sideQrollTokenId === tokId ? qrollData : {};
  const initBonus = (parseInt(d['init']) || 0) + (parseInt(d['init-bonus']) || 0);
  rollPending = {
    label: 'Initiative',
    modifier: initBonus,
    dmOnlyChat: true,
    skipDiceBroadcast: true,
    afterRoll: async (total) => {
      try {
        const res = await fetch('/api/initiative/entries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
          body: JSON.stringify({ name: tok.name, roll: total, charId: tokCharId })
        });
        if (!res.ok) return showToast('Failed to roll initiative.', true);
        const updatedTok = tokens.find(t => t.id === tokId);
        if (updatedTok && selectedTokenId === tokId) _refreshHpPanel(updatedTok);
      } catch { showToast('Connection error.', true); }
    }
  };
  // Ask mode asks here too: passing 'ask' straight on rolled two dice (v395 fix).
  if (diceMode === 'ask') { _showAdvModal('Initiative'); return; }
  confirmRoll(diceMode); // item 2: persistent dice mode
}

let _groupInitTok = null;
let _groupInitTokenIds = [];
let _groupInitMode = 'merged';
let _groupInitRollType = 'normal';

function _groupInitDexMod(tok) {
  if (!tok || !tok.linkedId) return 0;
  const mon = _monsterList.find(m => m.id === tok.linkedId);
  if (!mon) return 0;
  const d = mon.data || {};
  const dexMod = d.dex ? Math.floor((parseInt(d.dex) - 10) / 2) : 0;
  let bonus = dexMod;
  if (d.initiative && d.initiative.proficiency) bonus += getMonsterProfBonus(d.cr);
  if (d.initBonus) bonus += d.initBonus;
  return bonus;
}

function setGroupInitMode(mode) {
  _groupInitMode = mode;
  _updateGroupInitUI();
}

function setGroupInitRollType(type) {
  _groupInitRollType = type;
  _updateGroupInitUI();
}

function _updateGroupInitUI() {
  for (const m of ['merged', 'individual']) {
    const btn = document.getElementById(`group-init-btn-${m}`);
    if (!btn) continue;
    const active = _groupInitMode === m;
    btn.style.background = active ? 'var(--bone)' : '';
    btn.style.color = active ? 'var(--ink)' : '';
    btn.style.borderColor = active ? 'var(--bone)' : '';
  }
  for (const t of ['normal', 'adv', 'dis']) {
    const btn = document.getElementById(`group-init-btn-${t}`);
    if (!btn) continue;
    const active = _groupInitRollType === t;
    btn.style.background = active ? 'var(--bone)' : '';
    btn.style.color = active ? 'var(--ink)' : '';
    btn.style.borderColor = active ? 'var(--bone)' : '';
  }
}

function openGroupInitModal(tok, forcedTokenIds) {
  if (!isDM()) return;
  let targetIds;
  if (forcedTokenIds != null) {
    targetIds = [...forcedTokenIds];
  } else if (tok && tok.linkedId) {
    targetIds = tokens.filter(t => t.linkedId === tok.linkedId && t.type === 'monster').map(t => t.id);
  } else {
    targetIds = tok ? [tok.id] : [];
  }
  if (!targetIds.length) return;

  _groupInitTok = tok || tokens.find(t => t.id === targetIds[0]);
  _groupInitTokenIds = targetIds;
  _groupInitMode = 'merged';
  _groupInitRollType = 'normal';

  const desc = document.getElementById('group-init-desc');
  if (desc) {
    if (forcedTokenIds != null) {
      desc.textContent = `${targetIds.length} monster${targetIds.length !== 1 ? 's' : ''} selected.`;
    } else if (tok) {
      const baseName = tok.label ? tok.name.slice(0, tok.name.length - tok.label.length).trimEnd() : tok.name;
      desc.textContent = targetIds.length === 1
        ? `Rolling for ${baseName}.`
        : `${targetIds.length} ${baseName} on the map.`;
    }
  }

  const modeRow = document.getElementById('group-init-mode-row');
  if (modeRow) modeRow.style.display = targetIds.length > 1 ? '' : 'none';

  _updateGroupInitUI();
  document.getElementById('group-init-modal').style.display = 'flex';
}

function rollBulkInitiative() {
  if (!isDM() || bulkTokenIds.size === 0) return;
  const monsterToks = [...bulkTokenIds]
    .map(id => tokens.find(t => t.id === id))
    .filter(t => t && t.type === 'monster');
  if (monsterToks.length === 0) { showToast('No monster tokens selected.', true); return; }
  openGroupInitModal(monsterToks[0], monsterToks.map(t => t.id));
}

function closeMonsterGroupInitModal() {
  document.getElementById('group-init-modal').style.display = 'none';
  _groupInitTok = null;
  _groupInitTokenIds = [];
}

async function confirmGroupInitRoll() {
  const mode = _groupInitMode;
  const rollType = _groupInitRollType;
  const tokenIds = [..._groupInitTokenIds];
  closeMonsterGroupInitModal();
  if (!isDM()) return;

  const targetToks = tokenIds.map(id => tokens.find(t => t.id === id)).filter(Boolean);
  if (!targetToks.length) return;

  // Roll a d20 (honouring adv/dis) and return the kept value + a dice-detail string.
  const rollOne = () => {
    const r1 = Math.ceil(Math.random() * 20);
    const r2 = Math.ceil(Math.random() * 20);
    const used = rollType === 'adv' ? Math.max(r1, r2) : rollType === 'dis' ? Math.min(r1, r2) : r1;
    const dicePart = rollType !== 'normal' ? `${r1}/${r2}→${used}` : `${used}`;
    return { used, dicePart };
  };
  const mkRow = (name, used, bonus, dicePart) => ({
    name, total: used + bonus, isCrit: used === 20, isFail: used === 1,
    detail: `d20(${dicePart}) ${bonus >= 0 ? '+' + bonus : bonus}`,
  });

  const rows = [];
  if (mode === 'merged') {
    // One shared d20 + reference token's dex mod → same total for all
    const refTok = _groupInitTok || targetToks[0];
    const bonus = _groupInitDexMod(refTok);
    const { used, dicePart } = rollOne();
    const roll = used + bonus;
    for (const tok of targetToks) await _applyMonsterInitRoll(tok, roll);
    for (const tok of targetToks) rows.push(mkRow(tokDisplayName(tok), used, bonus, dicePart));
  } else {
    // Individual: separate d20 + each token's own dex mod
    for (const tok of targetToks) {
      const bonus = _groupInitDexMod(tok);
      const { used, dicePart } = rollOne();
      await _applyMonsterInitRoll(tok, used + bonus);
      rows.push(mkRow(tokDisplayName(tok), used, bonus, dicePart));
    }
  }

  // Post all results to chat in one message (same format as group check / save).
  const rtLabel = rollType === 'adv' ? ' (Adv)' : rollType === 'dis' ? ' (Dis)' : '';
  // DM-only, like a single token's initiative from its panel: players see the
  // order in the tracker, not each monster's die.
  _postGroupRolls(`Initiative${rtLabel}${mode === 'merged' ? ' · group' : ''}`, rows, { dmOnly: true });

  const selTok = tokens.find(t => t.id === selectedTokenId);
  if (selTok && tokenIds.includes(selectedTokenId)) _refreshHpPanel(selTok);
}

async function _applyMonsterInitRoll(tok, roll) {
  const existingEntry = initData.entries.find(e => e.id === tok.initiativeId);
  try {
    if (existingEntry) {
      await fetch(`/api/initiative/entries/${tok.initiativeId}/roll`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
        body: JSON.stringify({ roll })
      });
    } else {
      const res = await fetch('/api/initiative/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
        body: JSON.stringify({ name: tok.name, roll, monsterId: tok.linkedId || '' })
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.id) {
        await fetch(`/api/table/tokens/${tok.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
          body: JSON.stringify({ initiativeId: data.id })
        });
        patchToken(tok.id, { initiativeId: data.id });
      }
    }
  } catch {}
}

function updateHpPanel(tok) {
  if (selectedTokenId !== tok.id) return;
  _refreshHpPanel(tok);
}

function _putHp(fields) {
  // Capture the id now; selectedTokenId may change before the queue runs.
  _putTokenFields(selectedTokenId, fields);
}

// Optimistic update of one token, then the PUT through the token queue.
function _putTokenFields(id, fields) {
  const tok = tokens.find(t => t.id === id);
  if (tok) {
    patchToken(id, fields);
    if (selectedTokenId === id) _refreshHpPanel({ ...tok, ...fields });
    if ('conditions' in fields) renderTokens();
  }
  _tokQ.run(async () => {
    try {
      await fetch(`/api/table/tokens/${id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(fields)
      });
    } catch {}
  });
}

// ── Undo for HP and conditions ───────────────────────────────────────────────
// These need no server help: the page sets the old values back. It refuses
// when the token changed again in between, so an undo never wipes out
// somebody else's later change.
function _hpChangeNotice(tok, before, after) {
  if (typeof notifUndoToast !== 'function') return;
  const name = tokDisplayName(tok) || tok.name || 'token';
  const d = (after.hpCurrent ?? before.hpCurrent) - before.hpCurrent;
  const t = (after.hpTemp ?? before.hpTemp) - before.hpTemp;
  const parts = [];
  if (d) parts.push(`${d > 0 ? '+' : ''}${d} HP`);
  if (t) parts.push(`${t > 0 ? '+' : ''}${t} temp`);
  if (!parts.length) return;
  const id = tok.id;
  notifUndoToast(
    { kind: d < 0 || t < 0 ? 'damage' : 'healing', title: `${name}: ${parts.join(', ')}`,
      body: `HP ${after.hpCurrent ?? before.hpCurrent} / ${tok.hpMax || 0}` },
    null,
    { undo: async () => {
      const now = tokens.find(x => x.id === id);
      if (!now) throw new Error(`${name} is no longer on the map`);
      if ((now.hpCurrent || 0) !== (after.hpCurrent ?? before.hpCurrent)
          || (now.hpTemp || 0) !== (after.hpTemp ?? before.hpTemp)) {
        throw new Error(`${name}'s HP changed again, so it was not undone`);
      }
      _putTokenFields(id, { hpCurrent: before.hpCurrent, hpTemp: before.hpTemp });
      return `${name} is back to ${before.hpCurrent} HP`;
    } });
}

function _conditionRemovedNotice(tok, name) {
  if (typeof notifUndoToast !== 'function') return;
  const who = tokDisplayName(tok) || tok.name || 'token';
  const id = tok.id;
  notifUndoToast({ kind: 'condition', title: `Removed ${name} from ${who}` }, null, {
    undo: async () => {
      const now = tokens.find(x => x.id === id);
      if (!now) throw new Error(`${who} is no longer on the map`);
      const active = parseConditions(now.conditions);
      if (active.includes(name)) return `${who} already has ${name}`;
      _putTokenFields(id, { conditions: JSON.stringify([...active, name]) });
      return `${name} is back on ${who}`;
    },
  });
}

// The "Add condition" list: open or closed for the token it was opened on, so
// several can be ticked in a row; another token starts with it closed.
let _condPickerTok = null;
function _condPickerSync(tokId) {
  const btn = document.getElementById('hp-cond-add');
  if (!btn) return false;
  if (_condPickerTok && _condPickerTok !== tokId) _condPickerTok = null;
  const open = _condPickerTok === tokId;
  const grid = document.getElementById('hp-conditions-grid');
  if (grid) grid.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? 'Close the list' : '+ Condition';
  return true;
}
function toggleCondPicker() {
  if (!selectedTokenId) return;
  _condPickerTok = _condPickerTok === selectedTokenId ? null : selectedTokenId;
  _condPickerSync(selectedTokenId);
}

function toggleCondition(name) {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok) return;
  const active = parseConditions(tok.conditions);
  const removing = active.includes(name);
  const next = removing ? active.filter(c => c !== name) : [...active, name];
  const condStr = JSON.stringify(next);
  // Optimistic update — immediate
  patchToken(selectedTokenId, { conditions: condStr });
  _refreshHpPanel({ ...tok, conditions: condStr });
  renderTokens();
  if (removing) _conditionRemovedNotice(tok, name);
  // Network — queued
  const id = selectedTokenId;
  _tokQ.run(async () => {
    try {
      await fetch(`/api/table/tokens/${id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ conditions: condStr })
      });
    } catch {}
  });
}

async function saveTokenAssignment() {
  if (!isDM()) return;
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok) return;
  const newAssignedCharId = document.getElementById('hp-assign-sel')?.value || '';
  try {
    const res = await fetch(`/api/table/tokens/${tok.id}`, {
      method: 'PUT',
      headers: dmHeaders(),
      body: JSON.stringify({ assignedCharId: newAssignedCharId }),
    });
    if (!res.ok) { showToast('Failed to assign token.', true); return; }
    patchToken(tok.id, { assignedCharId: newAssignedCharId });
    _refreshHpPanel({ ...tok, assignedCharId: newAssignedCharId });
    renderTokens();
  } catch { showToast('Connection error.', true); }
}

async function unassignToken() {
  if (!isDM()) return;
  const sel = document.getElementById('hp-assign-sel');
  if (sel) sel.value = '';
  await saveTokenAssignment();
}

// The Dmg / Heal buttons use the number in the box as an amount, whatever
// sign it was typed with. Enter in the box reads the sign instead (below).
function applyHpChange(mode) {
  const m = /\d+/.exec(document.getElementById('hp-amount').value || '');
  const amount = m ? parseInt(m[0], 10) : 0;
  if (amount === 0) { document.getElementById('hp-amount').focus(); return; }
  _applyHpEntryToSelected({ mode: mode === 'dmg' ? 'dmg' : 'heal', n: amount });
}

// One HP change to the selected token, with Undo and the concentration check.
function _applyHpEntryToSelected(entry) {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok || !entry) return;
  const before = { hpCurrent: tok.hpCurrent || 0, hpTemp: tok.hpTemp || 0 };
  const r = applyHpEntry({ ...before, hpMax: tok.hpMax || 0 }, entry);
  const after = entry.mode === 'dmg' ? { hpCurrent: r.hpCurrent, hpTemp: r.hpTemp } : { hpCurrent: r.hpCurrent };
  _putHp(after);
  _hpChangeNotice(tok, before, after);
  if (r.damage > 0 && typeof concentrationCheckAfterDamage === 'function') concentrationCheckAfterDamage(tok, r.damage);
  const box = document.getElementById('hp-amount');
  if (box) { box.value = ''; _hpPreview(true); }
}

// Quick-set buttons: fill the amount field without applying — user then clicks Dmg/Heal.
function setHpAmount(n) {
  const el = document.getElementById('hp-amount');
  if (el) { el.value = n; _hpPreview(false); }
}

// Under the box, what Enter would do: "Enter: 7 damage → 20 HP (temp 3 → 0)".
// `done`: a change was just applied, so the helper closes until the next key or click.
function _hpPreview(done) {
  const out = document.getElementById('hp-preview');
  const box = document.getElementById('hp-amount');
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!out || !box) return;
  if (done !== undefined) box.toggleAttribute('data-done', done === true);
  const raw = box.value.trim();
  if (!raw) { out.textContent = 'Type −7 for damage, +5 to heal, 20 to set HP, then Enter.'; out.classList.remove('bad'); return; }
  const entry = parseHpEntry(raw);
  if (!entry || !tok) { out.textContent = 'Use −7, +5 or 20.'; out.classList.add('bad'); return; }
  out.classList.remove('bad');
  const before = { hpCurrent: tok.hpCurrent || 0, hpTemp: tok.hpTemp || 0, hpMax: tok.hpMax || 0 };
  const r = applyHpEntry(before, entry);
  const what = entry.mode === 'dmg' ? `${entry.n} damage` : entry.mode === 'heal' ? `heal ${entry.n}` : `set to ${entry.n}`;
  const temp = r.hpTemp !== before.hpTemp ? ` (temp ${before.hpTemp} → ${r.hpTemp})` : '';
  out.textContent = `Enter: ${what} → ${r.hpCurrent} HP${temp}`;
}
// "Temp": the number in the box becomes the temporary hit points; 0 clears them.
function applyHpTemp() {
  const box = document.getElementById('hp-amount');
  const tok = tokens.find(t => t.id === selectedTokenId);
  const m = /\d+/.exec(box?.value || '');
  if (!tok || !m) { box?.focus(); return; }
  const before = { hpCurrent: tok.hpCurrent || 0, hpTemp: tok.hpTemp || 0 };
  const hpTemp = parseInt(m[0], 10);
  _putHp({ hpTemp });
  _hpChangeNotice(tok, before, { hpTemp });
  box.value = '';
  _hpPreview(true);
}
async function applyTempHp() {
  const val = Math.max(0, parseInt(document.getElementById('hp-temp-input').value) || 0);
  const tok = tokens.find(t => t.id === selectedTokenId);
  const before = tok ? { hpCurrent: tok.hpCurrent || 0, hpTemp: tok.hpTemp || 0 } : null;
  _putHp({ hpTemp: val });
  if (tok) _hpChangeNotice(tok, before, { hpTemp: val });
}

// Enter in the box: "-7" damages, "+5" heals, "20" sets HP (js/lib/combat-rules.js).
document.getElementById('hp-amount')?.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const entry = parseHpEntry(e.target.value);
  if (entry) _applyHpEntryToSelected(entry);
  else _hpPreview(false);
});
document.getElementById('hp-amount')?.addEventListener('input', _hpPreview);
document.getElementById('hp-amount')?.addEventListener('focus', _hpPreview);
document.getElementById('hp-amount')?.addEventListener('click', _hpPreview);

// ── Bulk selection (DM only) ──────────────────────────────────────────────────
function clearBulkSelection() {
  bulkTokenIds.clear();
  renderBulkPanel();
  renderTokens();
}

function bulkDeselectToken(id) {
  bulkTokenIds.delete(id);
  renderBulkPanel();
  renderTokens();
}

// The left panel is always there now (v288): with no initiative it sits folded
// to its Initiative strip, and opening it says none has been rolled yet. It
// used to vanish entirely outside combat and bulk edit.
function updateLeftPanelVisibility() {
  const lp = document.getElementById('left-panel');
  if (!lp) return;
  lp.classList.add('lp-open');
}

function renderBulkPanel() {
  const section = document.getElementById('lp-bulk-section');
  if (!section) return;
  if (bulkTokenIds.size === 0 || !isDM()) {
    section.style.display = 'none';
    updateLeftPanelVisibility();
    return;
  }
  section.style.display = '';
  const selected = [...bulkTokenIds].map(id => tokens.find(t => t.id === id)).filter(Boolean);
  document.getElementById('bulk-count').textContent = `${selected.length} token${selected.length !== 1 ? 's' : ''} selected`;

  const namesList = document.getElementById('bulk-names-list');
  if (namesList) {
    namesList.innerHTML = selected.map(tok =>
      `<span style="font-size:calc(12px * var(--fs, 1));background:var(--slate-hi);border:1px solid #00e5ff44;border-radius:calc(2px*var(--fs, 1));padding:1px calc(5px*var(--fs, 1));cursor:pointer;display:inline-flex;align-items:center;gap:calc(3px*var(--fs, 1))" onclick="bulkDeselectToken('${escJs(tok.id)}')" title="Remove from selection">${esc(tokDisplayName(tok))} <span style="color:var(--ash);font-size:calc(12px * var(--fs, 1))"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-close"></use></svg></span></span>`
    ).join('');
  }

  const condGrid = document.getElementById('bulk-conditions-grid');
  if (condGrid) {
    condGrid.innerHTML = '';
    for (const c of CONDITIONS) {
      const count = selected.filter(tok => parseConditions(tok.conditions).includes(c)).length;
      const isAll = count === selected.length && count > 0;
      const isSome = count > 0 && !isAll;
      const btn = document.createElement('button');
      btn.className = 'cond-btn' + (isAll ? ' active' : isSome ? ' partial' : '');
      btn.textContent = COND_ABBREV[c];
      btn.title = c + (count > 0 ? ` (${count}/${selected.length})` : '');
      btn.onclick = () => bulkToggleCondition(c);
      condGrid.appendChild(btn);
    }
  }

  const initRow = document.getElementById('bulk-init-row');
  if (initRow) {
    const hasMonsters = selected.some(t => t.type === 'monster');
    initRow.style.display = hasMonsters ? '' : 'none';
  }
  updateLeftPanelVisibility();
}

function applyBulkHpChange(mode) {
  if (bulkTokenIds.size === 0) return;
  const amount = Math.max(0, parseInt(document.getElementById('bulk-amount').value) || 0);
  if (amount === 0) return;
  const changes = [];   // { id, before, after } for the one Undo below
  for (const id of bulkTokenIds) {
    const tok = tokens.find(t => t.id === id);
    if (!tok) continue;
    const before = { hpCurrent: tok.hpCurrent || 0, hpTemp: tok.hpTemp || 0 };
    let fields;
    if (mode === 'dmg') {
      let remaining = amount;
      const newTemp = Math.max(0, (tok.hpTemp || 0) - remaining);
      remaining = Math.max(0, remaining - (tok.hpTemp || 0));
      fields = { hpCurrent: Math.max(0, (tok.hpCurrent || 0) - remaining), hpTemp: newTemp };
    } else {
      fields = { hpCurrent: Math.min(tok.hpMax || 0, (tok.hpCurrent || 0) + amount) };
    }
    patchToken(id, fields);
    changes.push({ id, before, after: { hpCurrent: fields.hpCurrent, hpTemp: fields.hpTemp ?? before.hpTemp } });
    const tid = id, f = fields;
    _tokQ.run(async () => {
      try { await fetch(`/api/table/tokens/${tid}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(f) }); } catch {}
    });
  }
  renderTokens();
  const selTok = tokens.find(t => t.id === selectedTokenId);
  if (selTok && bulkTokenIds.has(selectedTokenId)) _refreshHpPanel(selTok);
  if (changes.length && typeof notifUndoToast === 'function') {
    const n = changes.length;
    notifUndoToast({ kind: mode === 'dmg' ? 'damage' : 'healing',
      title: `${mode === 'dmg' ? `${amount} damage` : `Healed ${amount}`} on ${n} token${n === 1 ? '' : 's'}` }, null, {
      undo: async () => {
        // Each token goes back unless it changed again since.
        let back = 0;
        for (const c of changes) {
          const now = tokens.find(x => x.id === c.id);
          if (!now || (now.hpCurrent || 0) !== c.after.hpCurrent || (now.hpTemp || 0) !== c.after.hpTemp) continue;
          _putTokenFields(c.id, c.before);
          back++;
        }
        if (!back) throw new Error('Their HP changed again, so nothing was undone');
        return back === n ? '' : `${back} of ${n} put back; the others changed again`;
      },
    });
  }
}

function applyBulkQuickDmg(n) { document.getElementById('bulk-amount').value = n; applyBulkHpChange('dmg'); }
function applyBulkQuickHeal(n) { document.getElementById('bulk-amount').value = n; applyBulkHpChange('heal'); }

// Bulk show/hide selected tokens from players (DM only).
function bulkSetVisibility(visible) {
  if (!isDM() || bulkTokenIds.size === 0) return;
  for (const id of bulkTokenIds) {
    const tok = tokens.find(t => t.id === id);
    if (!tok) continue;
    patchToken(id, { visible });
    const tid = id;
    _tokQ.run(async () => {
      try { await fetch(`/api/table/tokens/${tid}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ visible }) }); } catch {}
    });
  }
  renderTokens();
  renderBulkPanel();
  const selTok = tokens.find(t => t.id === selectedTokenId);
  if (selTok && bulkTokenIds.has(selectedTokenId)) _refreshHpPanel(selTok);
}

function bulkToggleCondition(name) {
  if (bulkTokenIds.size === 0) return;
  const selected = [...bulkTokenIds].map(id => tokens.find(t => t.id === id)).filter(Boolean);
  const count = selected.filter(tok => parseConditions(tok.conditions).includes(name)).length;
  const addToAll = count < selected.length;
  for (const tok of selected) {
    const active = parseConditions(tok.conditions);
    const next = addToAll
      ? (active.includes(name) ? active : [...active, name])
      : active.filter(c => c !== name);
    const condStr = JSON.stringify(next);
    patchToken(tok.id, { conditions: condStr });
    const tid = tok.id;
    _tokQ.run(async () => {
      try { await fetch(`/api/table/tokens/${tid}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ conditions: condStr }) }); } catch {}
    });
  }
  renderTokens();
  renderBulkPanel();
  const selTok = tokens.find(t => t.id === selectedTokenId);
  if (selTok && bulkTokenIds.has(selectedTokenId)) _refreshHpPanel(selTok);
}

// ── Group ability check / saving throw (DM, multi-selected tokens) ────────────
// Every selected token rolls its own d20 + its own bonus; results post to chat.
let _groupCheckKind = 'check';      // 'check' | 'save'
let _groupCheckAbility = 1;         // 0=STR .. 5=CHA (default DEX)
let _groupCheckRollType = 'normal'; // 'normal' | 'adv' | 'dis'
const _GC_ABILITY_KEYS   = ['str','dex','con','int','wis','cha'];
const _GC_ABILITY_LABELS = ['STR','DEX','CON','INT','WIS','CHA'];

function openGroupCheckModal(kind) {
  if (!isDM() || bulkTokenIds.size === 0) return;
  _groupCheckKind = (kind === 'save') ? 'save' : 'check';
  _groupCheckRollType = 'normal';
  const sel = [...bulkTokenIds].map(id => tokens.find(t => t.id === id)).filter(Boolean);
  const titleEl = document.getElementById('group-check-title');
  if (titleEl) titleEl.innerHTML = _groupCheckKind === 'save' ? '🛡 Group Saving Throw' : '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg> Group Ability Check';
  const descEl = document.getElementById('group-check-desc');
  if (descEl) descEl.textContent = `${sel.length} token${sel.length !== 1 ? 's' : ''} will roll individually.`;
  _updateGroupCheckUI();
  document.getElementById('group-check-modal').style.display = 'flex';
}

function closeGroupCheckModal() {
  const m = document.getElementById('group-check-modal');
  if (m) m.style.display = 'none';
}

function setGroupCheckAbility(i)  { _groupCheckAbility = i; _updateGroupCheckUI(); }
function setGroupCheckRollType(t) { _groupCheckRollType = t; _updateGroupCheckUI(); }

function _updateGroupCheckUI() {
  for (let i = 0; i < 6; i++) {
    const btn = document.getElementById('group-check-ab-' + i);
    if (!btn) continue;
    const active = _groupCheckAbility === i;
    btn.style.background  = active ? 'var(--bone)' : '';
    btn.style.color       = active ? 'var(--ink)' : '';
    btn.style.borderColor = active ? 'var(--bone)' : '';
  }
  for (const t of ['normal', 'adv', 'dis']) {
    const btn = document.getElementById('group-check-rt-' + t);
    if (!btn) continue;
    const active = _groupCheckRollType === t;
    btn.style.background  = active ? 'var(--bone)' : '';
    btn.style.color       = active ? 'var(--ink)' : '';
    btn.style.borderColor = active ? 'var(--bone)' : '';
  }
}

// Resolve a token's d20 bonus for the chosen ability + kind.
// Monsters read from _monsterList (save object → ability mod fallback); player
// tokens fetch /api/characters/:id/qroll. Returns an integer, or null if unknown.
async function _tokenCheckBonus(tok, abIdx, kind) {
  const abKey = _GC_ABILITY_KEYS[abIdx];
  const parseBonus = v => parseInt(String(v).replace(/[^0-9\-+]/g, '')) || 0;
  if (tok.type === 'monster') {
    const mon = _monsterList.find(m => m.id === tok.linkedId);
    const d = (mon && mon.data) || {};
    const score = parseInt(d[abKey]);
    const mod = isNaN(score) ? 0 : Math.floor((score - 10) / 2);
    if (kind === 'save') {
      const sv = d.save && d.save[abKey];
      return (sv !== undefined && sv !== null && sv !== '') ? parseBonus(sv) : mod;
    }
    return mod;
  }
  if (!tok.linkedId) return null;
  try {
    const res = await fetch(`/api/characters/${tok.linkedId}/qroll`, { headers: authHeaders() });
    if (!res.ok) return null;
    const j = await res.json();
    const d = j.data || {};
    if (kind === 'save') return parseBonus(d['save-' + abKey]);
    const score = parseInt(d[abKey]);
    return isNaN(score) ? 0 : Math.floor((score - 10) / 2);
  } catch { return null; }
}

async function confirmGroupCheckRoll() {
  if (!isDM() || bulkTokenIds.size === 0) { closeGroupCheckModal(); return; }
  const abIdx = _groupCheckAbility, kind = _groupCheckKind, rollType = _groupCheckRollType;
  const sel = [...bulkTokenIds].map(id => tokens.find(t => t.id === id)).filter(Boolean);
  closeGroupCheckModal();
  if (!sel.length) return;

  const abLabel   = _GC_ABILITY_LABELS[abIdx];
  const kindLabel = kind === 'save' ? 'Save' : 'Check';
  const rtLabel   = rollType === 'adv' ? ' (Adv)' : rollType === 'dis' ? ' (Dis)' : '';

  const rows = [];
  for (const tok of sel) {
    const bonus = await _tokenCheckBonus(tok, abIdx, kind);
    const r1 = Math.ceil(Math.random() * 20);
    const r2 = Math.ceil(Math.random() * 20);
    const used = rollType === 'adv' ? Math.max(r1, r2) : rollType === 'dis' ? Math.min(r1, r2) : r1;
    const name = tokDisplayName(tok);
    const hidden = tok.visible === false;
    if (bonus === null) {
      rows.push({ name, total: null, hidden });
    } else {
      const dicePart = rollType !== 'normal' ? `${r1}/${r2}→${used}` : `${used}`;
      const bonusStr = bonus >= 0 ? `+${bonus}` : `${bonus}`;
      rows.push({ name, total: used + bonus, detail: `d20(${dicePart}) ${bonusStr}`, isCrit: used === 20, isFail: used === 1, hidden });
    }
  }
  // Visible tokens' results are public; a hidden token's name and result go in
  // a second message only the DM sees, so the roll does not reveal it.
  const shown  = rows.filter(r => !r.hidden);
  const hidden = rows.filter(r => r.hidden);
  if (shown.length)  _postGroupRolls(`${abLabel} ${kindLabel}${rtLabel}`, shown);
  if (hidden.length) _postGroupRolls(`${abLabel} ${kindLabel}${rtLabel} · hidden tokens`, hidden, { dmOnly: true });
  // No separate "Rolled …" message: the roll's own notification pops up for
  // the DM too, with every result in it.
}

// One chat message for a group roll (initiative, check, save): a heading and a
// row per token, highest first. Rows are { name, total|null, detail, isCrit,
// isFail }; a null total is a token whose bonus is unknown.
//
// It posts as the DM, not as getChatSender(): that is the token open in the
// side panel, so the whole group's roll used to arrive under the first selected
// token's name. The notice makes the bell treat it as dice like any other roll:
// a line per token ("Goblin 15 (DEX Save)"), each one counted ("DM rolled 3 times").
function _postGroupRolls(heading, rows, { dmOnly = false } = {}) {
  rows.sort((a, b) => (b.total ?? -999) - (a.total ?? -999));
  const count = `${rows.length} roll${rows.length !== 1 ? 's' : ''}`;
  let html = `<strong>${esc(heading)} — ${count}</strong>`;
  html += `<div style="margin-top:calc(4px*var(--fs, 1));display:flex;flex-direction:column;gap:calc(2px*var(--fs, 1))">`;
  for (const r of rows) {
    if (r.total === null) {
      html += `<div style="display:flex;justify-content:space-between;gap:calc(10px*var(--fs, 1));opacity:.5"><span>${esc(r.name)}</span><span>—</span></div>`;
    } else {
      const color = r.isCrit ? 'var(--verdigris)' : r.isFail ? 'var(--blood)' : 'inherit';
      html += `<div style="display:flex;justify-content:space-between;gap:calc(10px*var(--fs, 1));align-items:baseline">`
        + `<span>${esc(r.name)}</span>`
        + `<span><span style="font-size:calc(12px * var(--fs, 1));opacity:.55">${esc(r.detail)}</span> <strong style="color:${color};font-size:calc(14px * var(--fs, 1))">${r.total}</strong></span></div>`;
    }
  }
  html += `</div>`;
  const notice = { label: heading, rolls: rows.map(r => ({ name: r.name, total: r.total })) };
  // Credential attached: html:true is honoured only from a logged-in sender (v235).
  fetch('/api/chat', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ sender: 'DM', type: 'text', message: html, html: true, notice, ...(dmOnly ? { dmOnly: true } : {}) })
  }).catch(() => {});
}
