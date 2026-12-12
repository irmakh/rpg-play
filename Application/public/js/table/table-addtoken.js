// Written by Irmak Hakman — 2026-12-12 14:25
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Add Token Modal ───────────────────────────────────────────────────────────
function openAddTokenModal() {
  if (_addTokenBusy) return;
  _pendingTokenLinkedId = null;
  _pendingTokenType = null;
  const s = document.getElementById('tok-monster-search');
  if (s) s.value = '';
  switchTokenTab('chars');
  document.getElementById('add-token-modal').style.display = 'flex';
}
function closeAddTokenModal() {
  document.getElementById('add-token-modal').style.display = 'none';
}

function switchTokenTab(tab) {
  // A pick on one tab never carries over to another (a character id must not
  // become a monster token, nor one of your monsters an official one).
  if (tab !== _pendingTokenTab) { _pendingTokenLinkedId = null; _pendingTokenType = null; }
  _pendingTokenTab = tab;
  const monsterTab = tab === 'monsters' || tab === 'official';
  ['chars','monsters','official','custom'].forEach(t => {
    document.getElementById(`tok-tab-${t}`).style.display = t === tab ? '' : 'none';
    document.getElementById(`tabBtn-${t}`)?.classList.toggle('active', t === tab);
  });
  const idRow = document.getElementById('tok-identifier-row');
  if (idRow) {
    idRow.style.display = monsterTab ? 'flex' : 'none';
    const idIn = document.getElementById('tok-identifier');
    if (!monsterTab) idIn.value = '';
    idIn.disabled = false;
    idIn.placeholder = 'A, B, #1 … (auto if blank)';
  }
  const searchWrap = document.getElementById('tok-monster-search-wrap');
  if (searchWrap) searchWrap.style.display = monsterTab ? '' : 'none';
  if (monsterTab) {
    const s = document.getElementById('tok-monster-search');
    if (s) {
      s.value = '';
      s.placeholder = tab === 'official' ? 'Search 3rd Party monsters…' : 'Search monsters…';
      setTimeout(() => s.focus(), 60);
    }
    filterMonsterList('');
  }
}

function _monsterRowHtml(m) {
  const portrait = m.data?.portraitThumb || m.data?.portrait;
  const thumb = portrait
    ? `<img loading="lazy" src="${esc(portrait)}" style="width:calc(30px*var(--fs, 1));height:calc(30px*var(--fs, 1));border-radius:50%;object-fit:cover;border:1px solid var(--rule-hi);flex-shrink:0">`
    : `<div style="width:calc(30px*var(--fs, 1));height:calc(30px*var(--fs, 1));border-radius:50%;background:var(--slate-hi);border:1px solid var(--rule-hi);flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:calc(12px * var(--fs, 1));color:var(--ash)">?</div>`;
  return `<div class="qroll-row" onclick="selectTokenMonster('${escJs(m.id)}','${escJs(m.name)}')"
       style="padding:calc(5px*var(--fs, 1)) calc(10px*var(--fs, 1));border-bottom:1px solid var(--rule);display:flex;align-items:center;gap:calc(8px*var(--fs, 1))">
    ${thumb}
    <span style="flex:1">${esc(m.name)}</span>
    <span style="font-size:calc(12px * var(--fs, 1));color:var(--ash)">CR ${esc(m.cr||'?')}</span>
    <button onclick="event.stopPropagation();uploadMonsterPortrait('${escJs(m.id)}')"
            style="background:none;border:none;cursor:pointer;font-size:calc(14px * var(--fs, 1));padding:0 calc(2px*var(--fs, 1));opacity:.6"
            title="Upload portrait"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-camera"></use></svg></button>
  </div>`;
}

function filterMonsterList(query) {
  if (_pendingTokenTab === 'official') { filterOfficialList(query); return; }
  const list = document.getElementById('tok-monsters-list');
  if (!list) return;
  const q = (query || '').trim().toLowerCase();
  // The DM's own monsters; official ones (loaded for tokens already on the
  // table) are found through the server search below instead.
  const own = _monsterList.filter(m => !m.official);
  const filtered = q ? own.filter(m => m.name.toLowerCase().includes(q)) : own;
  list.innerHTML = (filtered.length > 0
    ? filtered.map(_monsterRowHtml).join('')
    : `<div style="padding:calc(10px*var(--fs, 1));font-size:calc(13px * var(--fs, 1));color:var(--ash)">${q ? 'No monsters match your search.' : 'No monsters found.'}</div>`);
}

// The Official tab: monsters from the imported books, searched on the server.
function filterOfficialList(query) {
  const box = document.getElementById('tok-official-list');
  if (!box || typeof OfficialMonsters === 'undefined') return;
  OfficialMonsters.searchInto(query, () => authHeaders(), html => {
    box.innerHTML = html || '<div class="om-note">No 3rd Party monsters match. Books are imported on the Monsters page.</div>';
    const row = _pendingTokenLinkedId && box.querySelector(`[data-mid="${CSS.escape(_pendingTokenLinkedId)}"]`);
    if (row) row.style.background = 'var(--wash)';
  }, 'pickOfficialTokenMonster', { hint: 'Type 2 or more letters to search the 3rd Party monsters.' });
}

// An official monster from the search: loaded in full, then picked like the
// DM's own (the token links to it by its id).
async function pickOfficialTokenMonster(id, el) {
  const mon = await OfficialMonsters.get(id, () => authHeaders());
  if (!mon) { showToast('Could not load that monster.', true); return; }
  if (!_monsterList.some(m => m.id === id)) _monsterList.push(mon);
  selectTokenMonster(id, mon.name, el);
}

async function populateAddTokenModal(chars) {
  // Characters tab
  const charTab = document.getElementById('tok-tab-chars');
  if (charTab && chars.length > 0) {
    charTab.innerHTML = chars.map(c => `
      <div class="qroll-row" onclick="selectTokenChar('${escJs(c.id)}','${escJs(c.name)}','${escJs(c.char_type||'character')}')"
           style="padding:calc(6px*var(--fs, 1)) calc(10px*var(--fs, 1));border-bottom:1px solid var(--rule)">
        <span>${esc(c.name)}</span>
        <span style="font-size:calc(12px * var(--fs, 1));color:var(--ash)">${c.char_type === 'npc' ? 'NPC' : 'PC'}</span>
      </div>`).join('');
  } else if (charTab) {
    charTab.innerHTML = '<div style="padding:calc(10px*var(--fs, 1));font-size:calc(13px * var(--fs, 1));color:var(--ash)">No characters found.</div>';
  }

  // Monsters tab (load on demand)
  if (isDM()) {
    try {
      const mRes = await fetch('/api/monsters?linked=1', { headers: { 'X-Master-Password': masterPw } });
      if (mRes.ok) {
        _monsterList = await mRes.json();
        filterMonsterList('');
      }
    } catch {}
  }
}

async function uploadMonsterPortrait(monsterId) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const res = await fetch(`/api/monsters/${monsterId}/portrait`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
          body: JSON.stringify({ dataUrl: e.target.result })
        });
        if (!res.ok) { showToast('Upload failed.', true); return; }
        // Update local cache so the thumbnail updates immediately
        const mon = _monsterList.find(m => m.id === monsterId);
        if (mon) { if (!mon.data) mon.data = {}; mon.data.portrait = e.target.result; }
        const s = document.getElementById('tok-monster-search');
        filterMonsterList(s ? s.value : '');
        showToast('Portrait saved.');
      } catch { showToast('Upload failed.', true); }
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

function selectTokenChar(charId, charName, charType) {
  _pendingTokenLinkedId = charId;
  _pendingTokenType = charType === 'npc' ? 'npc' : 'character';
  // highlight selected
  document.querySelectorAll('#tok-tab-chars .qroll-row').forEach(r => r.style.background = '');
  event.currentTarget.style.background = 'var(--wash)';
}

function selectTokenMonster(monsterId, monsterName, el) {
  _pendingTokenLinkedId = monsterId;
  _pendingTokenType = 'monster';
  document.querySelectorAll('#tok-tab-monsters .qroll-row, #tok-tab-official .qroll-row').forEach(r => r.style.background = '');
  const row = el || (window.event && window.event.currentTarget);
  if (row && row.style) row.style.background = 'var(--wash)';
  // A unique monster is called by its name, so there is no identifier to type.
  const unique = !!_monsterList.find(m => m.id === monsterId)?.data?.unique;
  const idIn = document.getElementById('tok-identifier');
  if (idIn) {
    idIn.disabled = unique;
    idIn.placeholder = unique ? 'Unique: uses its name' : 'A, B, #1 … (auto if blank)';
    if (unique) idIn.value = '';
  }
}

// One token of a unique monster on the table at a time.
function uniqueMonsterOnTable(monsterId) {
  return tokens.some(t => t.type === 'monster' && t.linkedId === monsterId);
}

async function submitAddToken() {
  const tab = _pendingTokenTab;
  let payload;
  const cs = tableState.cellSize || 50;
  const { w, h } = getCanvasSize();
  const centerX = Math.floor((w / 2 - (tableState.offsetX||0)) / cs);
  const centerY = Math.floor((h / 2 - (tableState.offsetY||0)) / cs);

  const tokenSize = parseInt(document.getElementById('tok-size-sel')?.value) || 1;

  if (tab === 'custom') {
    const name = document.getElementById('custom-tok-name')?.value?.trim();
    if (!name) { showToast('Name is required.', true); return; }
    payload = {
      name, type: 'custom',
      hpCurrent: parseInt(document.getElementById('custom-tok-hp')?.value) || 10,
      hpMax: parseInt(document.getElementById('custom-tok-hp')?.value) || 10,
      speed: parseInt(document.getElementById('custom-tok-speed')?.value) || 30,
      color: document.getElementById('custom-tok-color')?.value || '#888888',
      tokenSize, x: centerX, y: centerY
    };
  } else if (tab === 'chars' && _pendingTokenLinkedId) {
    // Fetch char data for HP/speed
    const char = _charList.find(c => c.id === _pendingTokenLinkedId);
    const name = char?.name || 'Character';
    let hpMax = 10, hpCur = 10, hpTemp = 0, speed = 30, charAc = null;
    try {
      const res = await fetch(`/api/characters/${_pendingTokenLinkedId}`, {
        headers: masterPw ? { 'X-Character-Password': masterPw } : {}
      });
      if (res.ok) {
        const cdata = await res.json();
        hpMax = parseInt(cdata.data?.hpmax) || 10;
        hpCur = parseInt(cdata.data?.hpcur) || hpMax;
        hpTemp = Math.max(0, parseInt(cdata.data?.hptemp) || 0);
        const rawAc = cdata.data?.ac; charAc = rawAc != null && rawAc !== '' ? (parseInt(rawAc) || null) : null;
        if (cdata.data?.['speed-base'] !== undefined) {
          // speed-base is raw; add equipped item bonuses
          let charItems = [];
          try { charItems = JSON.parse(cdata.data?.['_items'] || '[]'); } catch {}
          const itemSpeedBonus = charItems.filter(i => i.equipped)
            .reduce((s, i) => s + (parseInt(i.speedBonus) || 0), 0);
          speed = (parseInt(String(cdata.data['speed-base']).replace(/[^0-9]/g,'')) || 30) + itemSpeedBonus;
        } else {
          // Older character — data.speed already includes bonuses
          speed = parseInt(String(cdata.data?.speed || '30').replace(/[^0-9]/g,'')) || 30;
        }
      }
    } catch {}
    // Fetch portrait (DM only — non-DMs won't have masterPw but portrait is stored on token anyway)
    let portrait = null, portraitThumb = null;
    if (masterPw) {
      try {
        const pRes = await fetch(`/api/characters/${_pendingTokenLinkedId}/portrait`, {
          headers: { 'X-Master-Password': masterPw }
        });
        if (pRes.ok) { const pd = await pRes.json(); portrait = pd.portrait || null; portraitThumb = pd.portraitThumb || null; }
      } catch {}
    }
    const initEntry = initData.entries.find(e => e.charId === _pendingTokenLinkedId);
    payload = {
      name, type: _pendingTokenType || 'character', linkedId: _pendingTokenLinkedId,
      hpCurrent: hpCur, hpMax, hpTemp, speed, ac: charAc,
      color: _pendingTokenType === 'npc' ? '#E0A93F' : '#E6EDF7',   // --arc / --bone
      initiativeId: initEntry?.id || '',
      portrait, portraitThumb,
      tokenSize, x: centerX, y: centerY
    };
  } else if ((tab === 'monsters' || tab === 'official') && _pendingTokenLinkedId) {
    const mon = _monsterList.find(m => m.id === _pendingTokenLinkedId);
    const baseName = mon?.name || 'Monster';
    const unique = !!mon?.data?.unique;
    if (unique && uniqueMonsterOnTable(_pendingTokenLinkedId)) {
      showToast(`${baseName} is unique and is already on the table.`, true);
      return;
    }
    let identifier = unique ? baseName : document.getElementById('tok-identifier')?.value?.trim();
    if (!identifier) {
      // Generate a random letter + digit, e.g. "A3", "K7"
      const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      identifier = letters[Math.floor(Math.random() * letters.length)]
                 + (Math.floor(Math.random() * 9) + 1);
    }
    const name = unique ? baseName : monsterTokenName(baseName, identifier);
    const mData = mon?.data || {};
    const hp = mData.hp?.average || mData.hp || 10;
    const spd = mData.speed?.walk || (typeof mData.speed === 'string' ? parseInt(mData.speed) : null) || 30;
    const rawAc = [].concat(mData.ac || [])[0];
    const monAc = typeof rawAc === 'number' ? rawAc : (rawAc?.ac ?? null);
    payload = {
      name, type: 'monster', linkedId: _pendingTokenLinkedId,
      hpCurrent: hp, hpMax: hp, speed: spd, ac: monAc,
      color: '#cc3333',
      initiativeId: '', // always empty → server creates a new entry per monster using the identifier name
      portrait: mon?.data?.portrait || null,
      portraitThumb: mon?.data?.portraitThumb || null,
      label: identifier, // shown to players instead of the full monster name
      tokenSize, x: centerX, y: centerY
    };
  } else {
    showToast('Select a character or monster first, or fill in custom fields.', true);
    return;
  }

  closeAddTokenModal();
  enterPlacementMode(payload);
}

async function clearAllTokens() {
  if (!await showConfirm('Remove all tokens and clear initiative?')) return;
  try {
    await fetch('/api/table/clear', { method: 'POST', headers: { 'X-Master-Password': masterPw } });
  } catch { showToast('Failed to clear tokens.', true); }
}
