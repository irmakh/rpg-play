// Written by Irmak Hakman — 2026-12-04 02:40
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Scenes on the table (DM, v387) ────────────────────────────────────────────
// The toolbar's Scenes button opens a short list: tap a scene to switch the
// table to it, or "Next scene" for the one after the scene used last. The
// switch itself (and the warning when it would clear tokens) is
// js/lib/scene-switch.js; the scenes are made on the Scenes page.

let _scenesList = [];
let _scenesCurrent = '';

/** btn: the toolbar button it opens under; without one (the phone's More menu) it is a sheet across the bottom. */
async function openScenesMenu(btn) {
  if (!isDM()) return;
  if (document.getElementById('scenes-menu')) { closeScenesMenu(); return; }
  const m = document.createElement('div');
  m.id = 'scenes-menu';
  m.className = 'map-ink';
  m.setAttribute('role', 'menu');
  m.innerHTML = '<div class="scm-hd">Scenes</div><div class="scm-wait">Loading…</div>';
  document.body.appendChild(m);
  _placeScenesMenu(m, btn);
  setTimeout(() => {
    document.addEventListener('mousedown', _scenesOutside, true);
    document.addEventListener('keydown', _scenesKey, true);
  }, 0);
  try {
    const r = await fetch('/api/scenes', { headers: { 'X-Master-Password': masterPw } });
    const d = r.ok ? await r.json() : { scenes: [] };
    _scenesList = d.scenes || [];
    _scenesCurrent = d.currentId || '';
  } catch { _scenesList = []; }
  if (!document.getElementById('scenes-menu')) return;
  _renderScenesMenu(m);
  _placeScenesMenu(m, btn);
}

/** The scene after the one used last (the first, if none was used yet). */
function nextSceneId(list, currentId) {
  if (!list.length) return '';
  const i = list.findIndex(s => s.id === currentId);
  return i < 0 ? list[0].id : (list[i + 1] ? list[i + 1].id : '');
}

function _renderScenesMenu(m) {
  if (!_scenesList.length) {
    m.innerHTML = '<div class="scm-hd">Scenes</div><div class="scm-wait">No scenes yet.</div>'
      + '<a class="scm-item scm-manage" href="/scenes.html">Make scenes ›</a>';
    return;
  }
  const next = nextSceneId(_scenesList, _scenesCurrent);
  m.innerHTML = '<div class="scm-hd">Scenes</div>'
    + _scenesList.map((s, i) => `<button type="button" role="menuitem" class="scm-item${s.id === _scenesCurrent ? ' cur' : ''}" onclick="switchTableScene('${escJs(s.id)}')">${i + 1} · ${esc(s.name || 'Untitled scene')}</button>`).join('')
    + (next ? `<button type="button" role="menuitem" class="scm-item scm-next" onclick="switchTableScene('${escJs(next)}')">Next scene ›</button>` : '')
    + '<a class="scm-item scm-manage" href="/scenes.html">Manage ›</a>';
}

async function switchTableScene(id) {
  const s = _scenesList.find(x => x.id === id);
  closeScenesMenu();
  if (!s || typeof sceneActivate !== 'function') return;
  const r = await sceneActivate(id, s.name || 'Untitled scene', { 'X-Master-Password': masterPw });
  if (r) _scenesCurrent = id;
}

function _placeScenesMenu(m, btn) {
  const sheet = !btn || !btn.getBoundingClientRect || window.innerWidth <= 760;
  m.classList.toggle('scm-sheet', sheet);
  if (sheet) { m.style.left = m.style.top = ''; return; }
  const r = btn.getBoundingClientRect();
  const w = m.offsetWidth, h = m.offsetHeight;
  let top = r.bottom + 4;
  if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
  m.style.left = Math.round(Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8)) + 'px';
  m.style.top = Math.round(top) + 'px';
}

function _scenesOutside(e) {
  const m = document.getElementById('scenes-menu');
  if (m && !m.contains(e.target) && !e.target.closest('#btn-scenes')) closeScenesMenu();
}
function _scenesKey(e) { if (e.key === 'Escape') closeScenesMenu(); }
function closeScenesMenu() {
  document.getElementById('scenes-menu')?.remove();
  document.removeEventListener('mousedown', _scenesOutside, true);
  document.removeEventListener('keydown', _scenesKey, true);
}
