// Written by Irmak Hakman — 2026-12-14 19:42
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The size and place of a DM note on the table: the map menu that shows it
 * (table-map.js, table-notes.js) and its editor.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/js/table');
/** One top-level function of a page script, by name (they end in a "}" at column 0). */
function fn(file, name) {
  const m = readFileSync(resolve(dir, file), 'utf8').match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, 'm'));
  if (!m) throw new Error(`${name} not found in ${file}`);
  return new Function(`${m[0]}; return ${name};`)();
}
const mapMenuPos = fn('table-map.js', 'mapMenuPos');
const noteMenuWidths = fn('table-notes.js', 'noteMenuWidths');
const noteEditorHeight = fn('table-notes.js', 'noteEditorHeight');

describe('mapMenuPos', () => {
  it('opens right of the click', () => {
    expect(mapMenuPos(300, 200, 240, 100, 1600, 900, false)).toEqual({ left: 308, top: 190 });
  });
  it('never leaves the screen, wherever the click is', () => {
    for (const [vw, vh] of [[1920, 1080], [1366, 768], [390, 844]])
      for (const flip of [true, false])
        for (const [cx, cy] of [[0, 0], [vw, 0], [0, vh], [vw, vh], [vw / 2, vh / 2]]) {
          const w = Math.min(600, vw - 16), h = vh * 0.72;
          const p = mapMenuPos(cx, cy, w, h, vw, vh, flip);
          expect(p.left).toBeGreaterThanOrEqual(8);
          expect(p.top).toBeGreaterThanOrEqual(8);
          expect(p.left + w).toBeLessThanOrEqual(vw - 8);
          expect(p.top + h).toBeLessThanOrEqual(vh - 8);
        }
  });
  it('puts a note left of the click when only that side has room', () => {
    expect(mapMenuPos(1500, 300, 500, 400, 1600, 900, true).left).toBe(992);
    expect(mapMenuPos(1500, 300, 500, 400, 1600, 900, false).left).toBe(1092);
  });
});

describe('noteMenuWidths', () => {
  it('goes from narrow to wide and stays under half a wide screen', () => {
    const w = noteMenuWidths(1920, 1);
    expect(w).toEqual([300, 400, 500, 600, 700]);
    for (const vw of [800, 1366, 1920]) for (const fs of [1, 1.2, 1.5]) expect(Math.max(...noteMenuWidths(vw, fs))).toBeLessThan(vw / 2);
  });
  it('is the width of the screen on a phone', () => {
    expect(noteMenuWidths(390, 1.2)).toEqual([374]);
  });
});

describe('noteEditorHeight', () => {
  it('follows the text and leaves room for the title and the buttons', () => {
    expect(noteEditorHeight(40, 900, 1)).toBe(110);
    expect(noteEditorHeight(350, 900, 1)).toBe(350);
    expect(noteEditorHeight(3000, 900, 1)).toBe(522);
    expect(noteEditorHeight(3000, 600, 1.2)).toBe(240);
  });
});
