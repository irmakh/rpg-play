// Written by Irmak Hakman — 2026-12-04 01:20
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Scenes (v387): what the table switches to in one go — a prepared map, music,
 * a waiting screen. Each of the three can also be left as it is.
 *
 * Pure rules, so they are tested on their own (tests/unit/scenes.test.js);
 * server/routes/scenes.js does the steps with the same functions the Prepare
 * Map, Music and Waiting Screens buttons use.
 */

export const MUSIC_MODES = ['leave', 'play', 'stop'];
export const WAITING_MODES = ['leave', 'show', 'back'];
export const WAITING_THEN = ['keep', 'back'];

const pick = (v, list, dflt) => (list.includes(v) ? v : dflt);

/**
 * The fields a POST or PUT may set, cleaned. `prev` is the scene being edited
 * (so a PUT that leaves a field out keeps it).
 */
export function cleanScene(body, prev = {}) {
  const b = body || {};
  const has = k => Object.prototype.hasOwnProperty.call(b, k);
  const out = {};
  if (has('name') || !prev.id) out.name = String(b.name ?? '').trim().slice(0, 80) || 'Untitled scene';
  if (has('preparedMapId')) out.preparedMapId = String(b.preparedMapId || '').slice(0, 80);
  if (has('musicMode')) out.musicMode = pick(b.musicMode, MUSIC_MODES, 'leave');
  if (has('playlistId')) out.playlistId = String(b.playlistId || '').slice(0, 80);
  if (has('trackIndex')) out.trackIndex = Math.max(0, Math.min(9999, parseInt(b.trackIndex, 10) || 0));
  if (has('waitingMode')) out.waitingMode = pick(b.waitingMode, WAITING_MODES, 'leave');
  if (has('waitingScreenId')) out.waitingScreenId = String(b.waitingScreenId || '').slice(0, 80);
  if (has('waitingThen')) out.waitingThen = pick(b.waitingThen, WAITING_THEN, 'keep');
  return out;
}

/**
 * The steps to switch to `scene`, in order, and what it refers to that no
 * longer exists. `exists` says whether its map, playlist and screen are there.
 *
 * Order matters: the waiting screen goes up FIRST, so players never watch a
 * half-loaded map; it comes down LAST, once the map is in place.
 */
export function scenePlan(scene, exists = {}) {
  const s = scene || {};
  const steps = [];
  const missing = [];

  const showing = s.waitingMode === 'show' && !!s.waitingScreenId;
  if (showing) {
    if (exists.screen) steps.push({ step: 'waiting-show', id: s.waitingScreenId });
    else missing.push('waiting screen');
  }

  if (s.preparedMapId) {
    if (exists.map) steps.push({ step: 'map', id: s.preparedMapId });
    else missing.push('map');
  }

  if (s.musicMode === 'play' && s.playlistId) {
    if (exists.playlist) steps.push({ step: 'music-play', playlistId: s.playlistId, trackIndex: Math.max(0, parseInt(s.trackIndex, 10) || 0) });
    else missing.push('playlist');
  } else if (s.musicMode === 'stop') {
    steps.push({ step: 'music-stop' });
  }

  if (s.waitingMode === 'back' || (showing && exists.screen && s.waitingThen === 'back')) {
    steps.push({ step: 'waiting-back' });
  }
  return { steps, missing };
}

/** Does switching to this scene clear the table (tokens and initiative)? */
export function sceneLoadsMap(plan) {
  return (plan && plan.steps || []).some(st => st.step === 'map');
}
