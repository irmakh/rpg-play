// Written by Irmak Hakman — 2026-12-04 01:20
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The rules of a scene (lib/scenes.js, v387): which steps a switch runs and in
 * what order, "leave as it is", and things it refers to that are gone.
 */
import { describe, it, expect } from 'vitest';
import { cleanScene, scenePlan, sceneLoadsMap } from '../../lib/scenes.js';

const ALL = { map: true, playlist: true, screen: true };
const steps = (scene, ex = ALL) => scenePlan(scene, ex).steps.map(s => s.step);

describe('scenePlan', () => {
  it('waiting screen first, then the map, then the music, then players back', () => {
    expect(steps({ waitingMode: 'show', waitingScreenId: 'w', waitingThen: 'back',
      preparedMapId: 'm', musicMode: 'play', playlistId: 'p', trackIndex: 2 }))
      .toEqual(['waiting-show', 'map', 'music-play', 'waiting-back']);
  });

  it('keeps the screen up when the scene says so', () => {
    expect(steps({ waitingMode: 'show', waitingScreenId: 'w', waitingThen: 'keep', preparedMapId: 'm' }))
      .toEqual(['waiting-show', 'map']);
  });

  it('"leave as it is" does nothing for that part', () => {
    expect(steps({ waitingMode: 'leave', musicMode: 'leave', preparedMapId: '' })).toEqual([]);
  });

  it('can stop the music, and bring players back without showing anything', () => {
    expect(steps({ musicMode: 'stop', waitingMode: 'back' })).toEqual(['music-stop', 'waiting-back']);
  });

  it('plays from the chosen track', () => {
    const p = scenePlan({ musicMode: 'play', playlistId: 'p', trackIndex: '3' }, ALL);
    expect(p.steps[0]).toEqual({ step: 'music-play', playlistId: 'p', trackIndex: 3 });
  });

  it('skips what is gone and says so; a missing screen is not taken down either', () => {
    const p = scenePlan({ waitingMode: 'show', waitingScreenId: 'w', waitingThen: 'back',
      preparedMapId: 'm', musicMode: 'play', playlistId: 'p' }, { map: false, playlist: false, screen: false });
    expect(p.steps).toEqual([]);
    expect(p.missing).toEqual(['waiting screen', 'map', 'playlist']);
  });

  it('knows when switching clears the table', () => {
    expect(sceneLoadsMap(scenePlan({ preparedMapId: 'm' }, ALL))).toBe(true);
    expect(sceneLoadsMap(scenePlan({ musicMode: 'stop' }, ALL))).toBe(false);
  });
});

describe('cleanScene', () => {
  it('gives a new scene a name and refuses unknown modes', () => {
    expect(cleanScene({ musicMode: 'loud', waitingMode: 'show', waitingThen: 'later' }))
      .toEqual({ name: 'Untitled scene', musicMode: 'leave', waitingMode: 'show', waitingThen: 'keep' });
  });

  it('an edit only touches what it sends', () => {
    expect(cleanScene({ trackIndex: '-4' }, { id: 's1', name: 'Old' })).toEqual({ trackIndex: 0 });
  });
});
