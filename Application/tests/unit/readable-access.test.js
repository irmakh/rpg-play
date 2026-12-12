// Written by Irmak Hakman — 2026-12-12 04:24
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// Readability and access rules of v410, checked over every page, style and
// script, so a later change cannot quietly break them.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, relative } from 'path';

const ROOT = fileURLToPath(new URL('../../public/', import.meta.url));
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = walk(ROOT).filter(f => /\.(css|html|js)$/.test(f) && !/\.min\.|[\\/]vendor[\\/]/.test(f))
  .map(f => ({ name: relative(ROOT, f).replace(/\\/g, '/'), text: readFileSync(f, 'utf8').replace(/\r\n/g, '\n') }));
const pages = files.filter(f => f.name.endsWith('.html'));
const scripts = files.filter(f => f.name.endsWith('.js'));

describe('text size', () => {
  it('is never set under 12px', () => {
    const bad = [];
    for (const f of files) {
      for (const m of f.text.matchAll(/font-size:\s*(?:calc\(\s*)?([\d.]+)px/g)) {
        // 6px is the star that marks a saved skill: a mark, not text.
        if (+m[1] < 12 && +m[1] !== 6) bad.push(`${f.name}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('tick boxes', () => {
  it('are at least 24px everywhere', () => {
    const css = files.find(f => f.name === 'css/base.css').text;
    expect(css).toMatch(/input\[type=radio\]\{min-width:calc\(24px\*var\(--fs, 1\)\);min-height:calc\(24px/);
  });

  it('every skill and save name ticks its own box', () => {
    const html = pages.find(f => f.name === 'index.html').text;
    const rows = [...html.matchAll(/<div class="sk-row"><input type="checkbox" id="([^"]+)"[\s\S]*?<label for="([^"]+)">/g)];
    expect(rows.length).toBe(24);
    for (const r of rows) expect(r[2]).toBe(r[1]);
  });
});

describe('field names', () => {
  it('every field on every page has one', () => {
    const bad = [];
    for (const p of pages) {
      const forIds = new Set([...p.text.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)].map(m => m[1]));
      // Fields inside a <label> take its text.
      const loose = p.text.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<label\b(?:(?!<\/label>)[\s\S])*<\/label>/g, '');
      for (const m of loose.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)) {
        const t = m[0];
        if (/type="(hidden|file|submit|button)"/.test(t) || /aria-label(ledby)?=|title=/.test(t)) continue;
        const id = (t.match(/\bid="([^"]+)"/) || [])[1];
        if (!forIds.has(id)) bad.push(`${p.name}: ${t.slice(0, 110)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('pop-ups', () => {
  // Comments out, then any call to the browser's own boxes.
  const CALL = /(?:^|[^.\w$])(?:window\.)?(?:confirm|alert|prompt)\(/;
  const code = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

  it('are the app\'s own, not the browser\'s', () => {
    const bad = files.filter(f => /\.(js|html)$/.test(f.name) && f.name !== 'js/lib/modal-guard.js' && CALL.test(code(f.text)));
    expect(bad.map(f => f.name)).toEqual([]);
  });

  it('every page that can ask loads the dialog script', () => {
    const asks = new Set(scripts.filter(f => /\b(confirmDialog|alertDialog|promptDialog)\(/.test(code(f.text)) && f.name !== 'js/lib/confirm-dialog.js').map(f => '/' + f.name));
    expect(asks.size).toBeGreaterThan(15);
    for (const p of pages) {
      const uses = [...p.text.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
      if (uses.some(u => asks.has(u)) || /\bconfirmDialog\(/.test(p.text)) expect(uses, p.name).toContain('/js/lib/confirm-dialog.js');
    }
  });

  it('every answer is waited for', () => {
    const bad = [];
    for (const f of files) {
      for (const line of code(f.text).split('\n')) {
        if (/\b(confirmDialog|promptDialog|turnUseAsk)\(/.test(line) && !/await |return |function |Promise|=> |\|\| confirmDialog/.test(line)) bad.push(`${f.name}: ${line.trim().slice(0, 100)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('the console map screen', () => {
  it('loads what the shared map code needs, and guards what it leaves out', () => {
    const html = pages.find(f => f.name === 'console/table-console.html').text;
    expect(html).toContain('/js/lib/token-labels.js');
    for (const n of ['js/table/table-main.js', 'js/table/table-realtime.js']) {
      const t = files.find(f => f.name === n).text;
      for (const m of t.matchAll(/^.*\bapplyMapNotes\(.*$/gm)) expect(m[0]).toContain("typeof applyMapNotes === 'function'");
    }
  });
});
