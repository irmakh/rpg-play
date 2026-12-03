// Written by Irmak Hakman — 2026-12-04 01:40
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The table's scene list (v387): which scene "Next scene" picks, and the
 * one-line notice after a switch.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = f => readFileSync(resolve(__dirname, '../../public/js/', f), 'utf-8');
const ctx = createContext({});
runInContext(read('lib/scene-switch.js') + '\n' + read('table/table-scenes.js'), ctx);

describe('nextSceneId', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('is the one after the scene used last', () => expect(ctx.nextSceneId(list, 'a')).toBe('b'));
  it('is the first when none was used yet', () => expect(ctx.nextSceneId(list, '')).toBe('a'));
  it('is nothing after the last one', () => expect(ctx.nextSceneId(list, 'c')).toBe(''));
  it('copes with no scenes', () => expect(ctx.nextSceneId([], 'a')).toBe(''));
});

describe('sceneDoneText', () => {
  it('says what happened, in order', () => {
    expect(ctx.sceneDoneText(['waiting-show', 'map', 'music-play', 'waiting-back'], []))
      .toBe('waiting screen up · map loaded · music started · players back');
  });
  it('names what was not found', () => {
    expect(ctx.sceneDoneText(['music-stop'], ['map'])).toBe('music stopped — not found: map');
  });
  it('says when there was nothing to do', () => {
    expect(ctx.sceneDoneText([], [])).toBe('Nothing to change');
  });
});
