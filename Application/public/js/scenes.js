// Written by Irmak Hakman — 2026-12-04 01:40
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Scenes page (DM, v387) ────────────────────────────────────────────────────
// One card per scene: what it switches the table to (map, music, waiting
// screen), Go, Edit, delete; drag the cards to reorder. The switch itself is
// js/lib/scene-switch.js, shared with the table's Scenes button.

const masterPw = sessionStorage.getItem('dmMasterPw') || sessionStorage.getItem('tableMasterPw') || '';
const H = () => ({ 'Content-Type': 'application/json', 'X-Master-Password': masterPw });

let scenes = [];
let currentId = '';
let maps = [], playlists = [], screens = [];
let editingId = null;
const _mapThumbs = new Map();   // map id → blob: URL (the image route needs the DM header)

// ── Load ──────────────────────────────────────────────────────────────────────
async function getJson(url) {
  const r = await fetch(url, { headers: H() });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}

async function load() {
  try {
    const [s, m, p, w] = await Promise.all([
      getJson('/api/scenes'), getJson('/api/prepared-maps'), getJson('/api/playlists'), getJson('/api/waiting-screens'),
    ]);
    scenes = s.scenes || []; currentId = s.currentId || '';
    maps = Array.isArray(m) ? m : (m.maps || []);
    playlists = Array.isArray(p) ? p : (p.playlists || []);
    screens = w.screens || [];
  } catch {
    document.getElementById('sc-grid').innerHTML = '<div class="empty">Could not load scenes.</div>';
    return;
  }
  render();
}

const byId = (list, id) => list.find(x => x.id === id) || null;

/** The tracks of a playlist, by name, in order (GET /api/playlists gives them). */
function trackNames(pl) {
  return (pl && Array.isArray(pl.sounds) ? pl.sounds : []).filter(t => t && typeof t === 'object').map(t => t.name || 'Track');
}

// ── What a card says ─────────────────────────────────────────────────────────
function mapLine(s) {
  if (!s.preparedMapId) return ['🗺 Leave the map as it is', false];
  const m = byId(maps, s.preparedMapId);
  return m ? [`🗺 ${m.name || 'Untitled map'}`, false] : ['🗺 Map not found', true];
}
function musicLine(s) {
  if (s.musicMode === 'stop') return ['🎵 Stop the music', false];
  if (s.musicMode !== 'play' || !s.playlistId) return ['🎵 Leave the music as it is', false];
  const pl = byId(playlists, s.playlistId);
  if (!pl) return ['🎵 Playlist not found', true];
  const t = trackNames(pl)[s.trackIndex || 0];
  return [`🎵 ${pl.name || 'Playlist'} · from ${t ? `“${t}”` : `track ${(s.trackIndex || 0) + 1}`}`, false];
}
function waitLine(s) {
  if (s.waitingMode === 'back') return ['⏸ Bring players back from a waiting screen', false];
  if (s.waitingMode !== 'show' || !s.waitingScreenId) return ['⏸ No waiting screen', false];
  const w = byId(screens, s.waitingScreenId);
  if (!w) return ['⏸ Waiting screen not found', true];
  return [`⏸ ${w.name || 'Waiting screen'}, then ${s.waitingThen === 'back' ? 'bring players back' : 'it stays up'}`, false];
}

function render() {
  const grid = document.getElementById('sc-grid');
  if (!scenes.length) {
    grid.innerHTML = '<div class="empty">No scenes yet.<br>Make one with + New Scene: pick a map, music and a waiting screen.</div>';
    return;
  }
  grid.innerHTML = scenes.map((s, i) => {
    const id = escJs(s.id);
    const lines = [mapLine(s), musicLine(s), waitLine(s)]
      .map(([t, gone]) => `<div class="sc-line${gone ? ' sc-gone' : ''}">${esc(t)}</div>`).join('');
    const w = s.waitingMode === 'show' ? byId(screens, s.waitingScreenId) : null;
    const img = w && (w.imageThumb || w.imageMedium) ? w.imageThumb || w.imageMedium : (_mapThumbs.get(s.preparedMapId) || '');
    return `
      <div class="card sc-card${s.id === currentId ? ' active' : ''}" draggable="true" data-id="${esc(s.id)}">
        <div class="sc-thumb">
          ${img ? `<img src="${esc(img)}" alt="">` : ''}
          <span class="sc-num">${i + 1}</span>
          ${s.id === currentId ? '<span class="sc-now">NOW</span>' : ''}
        </div>
        <div class="sc-body">
          <b><span class="sc-drag" title="Drag to reorder" aria-hidden="true">⠿</span> ${esc(s.name || 'Untitled scene')}</b>
          ${lines}
        </div>
        <div class="card-actions">
          <button class="btn primary" onclick="goScene('${id}')"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-play"></use></svg> Go</button>
          <button class="btn" onclick="openSceneEditor('${id}')"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-pencil"></use></svg> Edit</button>
          <button class="btn danger" onclick="removeScene('${id}')" title="Delete scene" aria-label="Delete scene"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-trash"></use></svg></button>
        </div>
      </div>`;
  }).join('');
  _wireDrag(grid);
  _loadMapThumbs();
}

/** Map pictures for cards without a waiting screen image; fetched once each. */
async function _loadMapThumbs() {
  const want = [...new Set(scenes.map(s => s.preparedMapId).filter(id => id && !_mapThumbs.has(id) && byId(maps, id)))];
  if (!want.length) return;
  for (const id of want) {
    _mapThumbs.set(id, '');
    try {
      const r = await fetch('/api/prepared-maps/' + encodeURIComponent(id) + '/image', { headers: H() });
      if (r.ok) _mapThumbs.set(id, URL.createObjectURL(await r.blob()));
    } catch {}
  }
  render();
}

// ── Go ────────────────────────────────────────────────────────────────────────
async function goScene(id) {
  const s = byId(scenes, id);
  if (!s) return;
  const r = await sceneActivate(id, s.name || 'Untitled scene', { 'X-Master-Password': masterPw });
  if (r) { currentId = id; render(); }
}

// ── New, edit, delete ────────────────────────────────────────────────────────
async function newScene() {
  try {
    const r = await fetch('/api/scenes', { method: 'POST', headers: H(), body: JSON.stringify({ name: 'New scene' }) });
    if (!r.ok) return;
    const { scene } = await r.json();
    scenes.push(scene);
    render();
    openSceneEditor(scene.id);
  } catch {}
}

const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(label)}</option>`;

function openSceneEditor(id) {
  const s = byId(scenes, id);
  if (!s) return;
  editingId = id;
  document.getElementById('sc-name').value = s.name || '';
  document.getElementById('sc-map').innerHTML = opt('', 'Leave the map as it is', !s.preparedMapId)
    + maps.map(m => opt(m.id, m.name || 'Untitled map', m.id === s.preparedMapId)).join('');
  const musicVal = s.musicMode === 'play' && s.playlistId ? 'pl:' + s.playlistId : s.musicMode === 'stop' ? 'stop' : 'leave';
  document.getElementById('sc-music').innerHTML = opt('leave', 'Leave the music as it is', musicVal === 'leave')
    + opt('stop', 'Stop the music', musicVal === 'stop')
    + playlists.map(p => opt('pl:' + p.id, 'Play “' + (p.name || 'Playlist') + '”', musicVal === 'pl:' + p.id)).join('');
  const waitVal = s.waitingMode === 'show' && s.waitingScreenId ? 'ws:' + s.waitingScreenId : s.waitingMode === 'back' ? 'back' : 'leave';
  document.getElementById('sc-wait').innerHTML = opt('leave', 'Leave it as it is', waitVal === 'leave')
    + opt('back', 'Bring players back (no screen)', waitVal === 'back')
    + screens.map(w => opt('ws:' + w.id, 'Show “' + (w.name || 'Untitled') + '”', waitVal === 'ws:' + w.id)).join('');
  document.getElementById('sc-then').value = s.waitingThen === 'keep' ? 'keep' : 'back';
  _syncEditor(s.trackIndex || 0);
  document.getElementById('sc-modal').style.display = 'flex';
  document.getElementById('sc-name').focus();
}

/** The track list follows the playlist; "Then" only matters with a screen. */
function _syncEditor(trackIndex) {
  const mv = document.getElementById('sc-music').value;
  const pl = mv.startsWith('pl:') ? byId(playlists, mv.slice(3)) : null;
  const names = trackNames(pl);
  document.getElementById('sc-track-row').style.display = pl ? '' : 'none';
  document.getElementById('sc-track').innerHTML = (names.length ? names : ['Track 1'])
    .map((n, i) => opt(String(i), `${i + 1}. ${n}`, i === trackIndex)).join('');
  document.getElementById('sc-then-row').style.display = document.getElementById('sc-wait').value.startsWith('ws:') ? '' : 'none';
}

function closeSceneEditor() {
  document.getElementById('sc-modal').style.display = 'none';
  editingId = null;
}

async function saveScene() {
  if (!editingId) return;
  const mv = document.getElementById('sc-music').value;
  const wv = document.getElementById('sc-wait').value;
  const body = {
    name: document.getElementById('sc-name').value,
    preparedMapId: document.getElementById('sc-map').value,
    musicMode: mv.startsWith('pl:') ? 'play' : mv,
    playlistId: mv.startsWith('pl:') ? mv.slice(3) : '',
    trackIndex: parseInt(document.getElementById('sc-track').value, 10) || 0,
    waitingMode: wv.startsWith('ws:') ? 'show' : wv,
    waitingScreenId: wv.startsWith('ws:') ? wv.slice(3) : '',
    waitingThen: document.getElementById('sc-then').value,
  };
  try {
    const r = await fetch('/api/scenes/' + encodeURIComponent(editingId), { method: 'PUT', headers: H(), body: JSON.stringify(body) });
    if (!r.ok) return;
    const { scene } = await r.json();
    scenes = scenes.map(s => s.id === scene.id ? scene : s);
    closeSceneEditor();
    render();
  } catch {}
}

async function removeScene(id) {
  const s = byId(scenes, id);
  // Asked first, and still Undo on the notice.
  if (!s || !await confirmDialog({ title: 'Delete scene?', message: `“${s.name || 'Untitled scene'}” will be deleted. Its map, music and waiting screen stay.`, confirmText: 'Delete', danger: true })) return;
  try {
    const r = await fetch('/api/scenes/' + encodeURIComponent(id), { method: 'DELETE', headers: H() });
    if (!r.ok) return;
    const info = await r.json().catch(() => ({}));
    await load();
    if (typeof notifUndoToast === 'function') {
      notifUndoToast({ kind: 'info', title: `Deleted “${s.name || 'the scene'}”` }, info, { headers: H(), onUndone: load });
    }
  } catch {}
}

// ── Drag to reorder ──────────────────────────────────────────────────────────
let _dragId = null;
function _wireDrag(grid) {
  grid.querySelectorAll('.sc-card').forEach(card => {
    card.addEventListener('dragstart', (e) => {
      _dragId = card.dataset.id;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', _dragId); } catch {}
    });
    card.addEventListener('dragend', () => {
      _dragId = null;
      grid.querySelectorAll('.sc-card').forEach(c => c.classList.remove('dragging', 'drop-before', 'drop-after'));
    });
    card.addEventListener('dragover', (e) => {
      if (!_dragId || card.dataset.id === _dragId) return;
      e.preventDefault();
      const r = card.getBoundingClientRect();
      const after = e.clientX > r.left + r.width / 2;
      card.classList.toggle('drop-after', after);
      card.classList.toggle('drop-before', !after);
    });
    card.addEventListener('dragleave', () => card.classList.remove('drop-before', 'drop-after'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      const after = card.classList.contains('drop-after');
      card.classList.remove('drop-before', 'drop-after');
      if (_dragId && _dragId !== card.dataset.id) _moveScene(_dragId, card.dataset.id, after);
    });
  });
}

async function _moveScene(id, targetId, after) {
  const moving = byId(scenes, id);
  const rest = scenes.filter(s => s.id !== id);
  let at = rest.findIndex(s => s.id === targetId);
  if (after) at += 1;
  rest.splice(at, 0, moving);
  scenes = rest;
  render();
  try {
    await fetch('/api/scenes/order', { method: 'POST', headers: H(), body: JSON.stringify({ ids: scenes.map(s => s.id) }) });
  } catch {}
}

// ── Wiring ────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('sc-music').addEventListener('change', () => _syncEditor(0));
  document.getElementById('sc-wait').addEventListener('change', () => _syncEditor(parseInt(document.getElementById('sc-track').value, 10) || 0));
  document.getElementById('sc-modal').addEventListener('mousedown', (e) => { if (e.target.id === 'sc-modal') closeSceneEditor(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('sc-modal').style.display !== 'none') closeSceneEditor();
  });
  if (typeof connectRealtime === 'function') {
    connectRealtime({ scenes: () => { if (!editingId && !_dragId) load(); } });
  }
  load();
});
