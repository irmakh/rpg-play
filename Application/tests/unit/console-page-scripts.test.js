// Written by Irmak Hakman — 2026-12-12 15:00
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bugs 3–5 (2026-12-12): the console map pages share the table's scripts but
 * did not load every helper those scripts call. A visible map item threw
 * "drawMapItemText is not defined" during start-up, drawings never showed
 * (areaColor / renderAreaShape), and rolls and music could throw too.
 *
 * This reads each console page's real <script> list and fails when a loaded
 * script calls a top-level function that is only defined in a script the page
 * does not load, unless that call is guarded with `typeof name`.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const FN = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm;

// Calls the scan reports that are not real: a local function of the same name,
// or a call guarded with `typeof` on an earlier line.
const NOT_REAL = new Set([
  'loadCharacters', 'loadCampaigns', // local functions inside console-login.js
  'saveMap',                         // local function inside console-gamepad.js
  'logout',                          // local functions inside auth-ui.js and console-login.js
  'sQrollRoll', 'qroll',             // chat-render.js checks typeof on the line before
  '_hoModalLoad',                    // only after typeof handoutModalIsOpen === 'function'
  'renderSideHandoutsPane',          // typeof check on the line before
]);

function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? (e.name === 'vendor' ? [] : walk(path.join(d, e.name)))
      : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
}

function missingCalls(page) {
  const html = fs.readFileSync(path.join(PUB, page), 'utf8');
  const loaded = [...html.matchAll(/src="(\/js\/[^"?]+)"/g)].map(m => path.join(PUB, m[1].slice(1)));
  const definedSomewhere = new Set();
  for (const f of walk(path.join(PUB, 'js'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(FN)) definedSomewhere.add(m[1]);
  const onPage = new Set();
  for (const f of loaded) {
    if (!fs.existsSync(f)) continue;
    const s = fs.readFileSync(f, 'utf8');
    for (const m of s.matchAll(FN)) onPage.add(m[1]);
    for (const m of s.matchAll(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) onPage.add(m[1]);
  }
  const out = [];
  for (const f of loaded) {
    if (!fs.existsSync(f)) continue;
    fs.readFileSync(f, 'utf8').split('\n').forEach((ln, i) => {
      if (/^\s*(\/\/|\*)/.test(ln)) return;
      for (const m of ln.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
        const n = m[1];
        if (onPage.has(n) || !definedSomewhere.has(n) || NOT_REAL.has(n) || ln.includes('typeof ' + n)) continue;
        out.push(`${n} (${path.relative(PUB, f).split(path.sep).join('/')}:${i + 1})`);
      }
    });
  }
  return out;
}

describe('console map pages load every helper their scripts call', () => {
  for (const page of ['console/table-console.html', 'console/table-secondary.html']) {
    it(page, () => {
      expect(missingCalls(page)).toEqual([]);
    });
  }

  it('the console map page loads the map item, drawing and combat helpers', () => {
    const html = fs.readFileSync(path.join(PUB, 'console/table-console.html'), 'utf8');
    for (const s of ['/js/lib/map-item-text.js', '/js/table/table-areas.js', '/js/table/table-combat.js', '/js/lib/turn-use.js'])
      expect(html).toContain(`src="${s}"`);
  });
});
