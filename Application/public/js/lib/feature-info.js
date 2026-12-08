// Written by Irmak Hakman — 2026-12-08 18:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Class features, feats and species traits you can open (v400) ─────────────
// A sheet keeps these as plain text (the Character Creator writes them, or the
// player types them). This file shows each name as a chip:
//   - a name that matches a class feature, feat or trait imported from the
//     books into the campaign (Spells page > Class features & feats) opens the
//     book's text in the tap-to-read card of lookup-card.js;
//   - a feat with its own description on the sheet (a homemade feat, written
//     "Name*homemade" with the description between dashed lines) opens that;
//   - anything else is a plain chip.
//
// The Feats text is read exactly as the Character Creator reads it
// (its public/js/lib/feattext.js and featLines() in rules/adopt.js):
//   feat1
//   feat2*homemade
//   -----------
//   requirements
//   description
//   -----------
//   feat3
// Lines outside dashed sections are names; a dashed section is the description
// of the name above it. Without dashed lines it is one name per line, a comma
// list split when the line has no colon, "Alert (Background)" naming Alert.
//
// The Class Features text keeps the Character Creator's lines whole, except
// "Species traits: A, B, C", which becomes one chip per trait.
//
// Used by the sheet page (index.html: the three cards, with Edit to type),
// the table screen's Features tab (table-panel.js) and the console's Features
// pane (console/panel-sheet.js). The matching is the server's
// (POST /api/class-features/resolve, lib/feature-match.js): it knows the
// character's class, subclass and species.
//
// The helpers down to the "On the page" marker are pure, and
// tests/unit/feature-info.test.js runs that slice on its own.

const FT_CARDS = [['features', 'Class Features'], ['feats', 'Feats'], ['traits', 'Species Traits']];
const FT_MAX = 150;
const FT_SEP = /^\s*-{3,}\s*$/;
const FT_HOMEMADE = /\s*\*\s*homemade\s*$/i;

// "feat2*homemade" -> "feat2"; "Ability Score Improvement (int+2)" -> "Ability Score Improvement".
function ftCleanName(s) {
  const n = String(s || '').trim()
    .replace(/^[•*–—·-]+\s*/, '')
    .replace(FT_HOMEMADE, '').replace(/\*+$/, '').replace(/\s*[✔✓☑✅]+\s*$/, '')
    .replace(/\s*\([^)]*\)\s*$/, '').trim();
  return n.length <= 80 ? n : '';
}

/** A line that reads like a feat name, not like description text. */
function ftLooksLikeName(line) {
  const s = String(line || '').trim();
  if (!s || s.length > 60 || FT_SEP.test(s)) return false;
  if (/prerequisite/i.test(s)) return false;
  if (/^(origin|general|fighting style|epic boon)( feat)?\b/i.test(s) && /feat|\(/i.test(s)) return false;
  const core = s.replace(/\s*\([^)]*\)\s*$/, '').replace(FT_HOMEMADE, '');
  if (!core || /[.!?;:,]$/.test(core) || core.includes(': ')) return false;
  if (core.split(/\s+/).length > 7) return false;
  if (/^[+\-−]/.test(core)) return false;
  if (/^(you|your|when|if|as|this|the|a|an|once|while)\b/i.test(core) && core.split(/\s+/).length > 3) return false;
  return true;
}

/** The dashed layout: { style: 'sections' | 'lines', feats: [{ line, name, description }] } (feats [] for 'lines'). */
function ftParseFeatText(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  if (!lines.some(l => FT_SEP.test(l))) return { style: 'lines', feats: [] };
  const feats = [];
  let cur = null, inSection = false, implicit = false;
  const add = l => { if (cur) cur.body.push(l); };
  for (const raw of lines) {
    const l = raw.trim();
    if (FT_SEP.test(l)) {
      if (inSection) { inSection = false; implicit = false; continue; }
      if (implicit) { implicit = false; continue; }
      inSection = true;
      continue;
    }
    if (inSection) { add(l); continue; }
    if (!l) { if (implicit) add(''); continue; }
    if (ftLooksLikeName(l)) {
      cur = { line: l, name: ftCleanName(l), body: [] };
      feats.push(cur);
      implicit = false;
    } else if (cur) {
      add(l);
      implicit = true;
    }
  }
  return {
    style: 'sections',
    feats: feats.map(f => ({ line: f.line, name: f.name, description: f.body.join('\n').replace(/\n{3,}/g, '\n\n').trim() })),
  };
}

/** One line of a Feats text -> the feat's name, or '' when the line reads like description. */
function ftFeatName(line) {
  let s = String(line || '').trim().replace(/^[•\-*–—·]+\s*/, '');
  s = s.replace(FT_HOMEMADE, '').replace(/\s*[✔✓☑✅]+\s*$/, '');
  s = s.replace(/\s*\([^)]*\)\s*$/, '');
  s = s.split(/\s*:\s+|\s+[–—-]\s+/)[0].trim();
  if (!s || s.length > 50 || s.split(/\s+/).length > 6 || /[.!?]$/.test(s)) return '';
  return s;
}

/** A chip's label: the line without its bullet and "*homemade" mark. */
function _ftLabel(line) {
  return String(line || '').trim().replace(/^[•*–—·-]+\s*/, '').replace(FT_HOMEMADE, '').trim();
}

/**
 * The Feats text as chips: [{ text, label, description, homemade }]. text is
 * the name the server looks up. A line that reads like description, not a
 * name, belongs to the feat above it.
 */
function ftFeatItems(text) {
  const parsed = ftParseFeatText(text);
  let out;
  if (parsed.style === 'sections') {
    out = parsed.feats.filter(f => f.name).map(f => ({
      text: f.name, label: _ftLabel(f.line) || f.name, description: f.description, homemade: FT_HOMEMADE.test(f.line),
    }));
  } else {
    out = [];
    for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const parts = line.includes(',') && !line.includes(':') ? line.split(',').map(p => p.trim()).filter(Boolean) : [line];
      for (const p of parts) {
        const name = ftFeatName(p);
        if (name) out.push({ text: name, label: _ftLabel(p) || name, description: '', homemade: FT_HOMEMADE.test(p) });
        else if (out.length) out[out.length - 1].description = (out[out.length - 1].description + '\n' + p).trim();
      }
    }
  }
  return out.slice(0, FT_MAX);
}

/**
 * Class Features or Species Traits text as chips: [{ text, label }]. One per
 * line, a comma list split when the line has no colon; the Character
 * Creator's "Species traits: A, B" line gives one chip per trait.
 */
function ftLineItems(text) {
  const out = [];
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim().replace(/^[•*–—·-]+\s+/, '');
    if (!line || FT_SEP.test(line)) continue;
    const sp = line.match(/^species traits?\s*:\s*(.+)$/i);
    if (sp) {
      for (const t of sp[1].split(',').map(s => s.trim()).filter(Boolean)) out.push({ text: t, label: t });
      continue;
    }
    const parts = line.includes(',') && !line.includes(':') ? line.split(',').map(p => p.trim()).filter(Boolean) : [line];
    for (const p of parts) out.push({ text: p, label: p });
  }
  return out.slice(0, FT_MAX);
}

/** Each card's chips for one character's sheet data. */
function ftItems(d) {
  const x = d || {};
  return { features: ftLineItems(x.features), feats: ftFeatItems(x.feats), traits: ftLineItems(x.traits) };
}

/** What the server is asked for one character's sheet data. */
function ftRequest(d, items) {
  const x = d || {};
  const it = items || ftItems(x);
  return {
    className: String(x.class ?? ''), subclass: String(x.subclass ?? ''),
    species: String(x.species ?? x.race ?? ''), level: parseInt(x.level, 10) || 0,
    cards: { features: it.features.map(i => i.text), feats: it.feats.map(i => i.text), traits: it.traits.map(i => i.text) },
  };
}

function _ftEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * One card's chips. items from ftItems(); matches: the server's answer for
 * that card ([{ id, name }], same order), or null before it arrives.
 * A homemade feat with a description opens that description; otherwise a
 * book match opens the book's text, and a description on the sheet is the
 * fallback. The description card is lookup-card.js's "card" kind: the text
 * sits, hidden, right after the chip.
 */
function ftChipsHTML(items, matches, emptyText) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return emptyText ? `<span class="ft-empty">${_ftEsc(emptyText)}</span>` : '';
  return list.map((it, i) => {
    const m = Array.isArray(matches) ? matches[i] : null;
    const label = _ftEsc(it.label || it.text);
    const own = it.description ? String(it.description).trim() : '';
    if (own && (it.homemade || !(m && m.id))) {
      return `<button type="button" class="ft-chip ft-has${it.homemade ? ' ft-home' : ''}" data-lk="card">${label}</button>`
        + `<span class="lk-card-detail" hidden><span class="lk-card-meta">${it.homemade ? 'Homemade feat' : 'From this sheet'}</span>`
        + `<span class="lk-card-desc">${_ftEsc(own).replace(/\n/g, '<br>')}</span></span>`;
    }
    if (m && m.id) {
      return `<button type="button" class="ft-chip ft-has" data-lk="feature" data-lk-id="${_ftEsc(m.id)}" data-lk-name="${_ftEsc(m.name || it.text)}" title="Read ${_ftEsc(m.name || it.text)}">${label}</button>`;
    }
    return `<span class="ft-chip${it.homemade ? ' ft-home' : ''}">${label}</span>`;
  }).join('');
}

// ── On the page ──────────────────────────────────────────────────────────────

const _ft = { cache: new Map() };

function _ftHeaders() {
  if (typeof notifHeaders === 'function') return notifHeaders();
  if (typeof _lkHeaders === 'function') return _lkHeaders();
  return {};
}

/** Forget every answer (a book was imported or removed). */
function ftForget() { _ft.cache.clear(); }

/**
 * The server's matches for this sheet data: { features, feats, traits }, each
 * [{ text, id, name, kind }] in the order of ftItems(); null when there is no
 * answer (nothing to look up, or the request failed).
 */
function ftResolve(d, items) {
  const req = ftRequest(d, items);
  const body = JSON.stringify(req);
  if (_ft.cache.has(body)) return _ft.cache.get(body);
  const plain = null;
  const hasLines = FT_CARDS.some(([c]) => req.cards[c].length);
  if (!hasLines) return Promise.resolve(plain);
  if (_ft.cache.size > 40) _ft.cache.clear();
  const p = fetch('/api/class-features/resolve', {
    method: 'POST', headers: { ..._ftHeaders(), 'Content-Type': 'application/json' }, body,
  }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(res => {
    // A failed request is not kept: the next view asks again.
    if (!res) { _ft.cache.delete(body); return plain; }
    return res;
  });
  _ft.cache.set(body, p);
  return p;
}

/**
 * A pane listing all three cards (the table's and the console's Features tab).
 * The chips start plain and turn into links when ftFill() has the answer.
 */
function ftPaneHTML(d, emptyText) {
  const items = ftItems(d);
  const secs = FT_CARDS.filter(([c]) => items[c].length).map(([c, label]) =>
    `<div class="ft-sec"><div class="ft-sec-h">${label}</div><div class="ft-chips" data-ft-fill="${c}">${ftChipsHTML(items[c], null)}</div></div>`);
  _ftStyle();
  return `<div class="ft-pane" data-ft-root>${secs.length ? secs.join('') : `<div class="ft-empty">${_ftEsc(emptyText || 'No class features, feats or traits on this sheet.')}</div>`}</div>`;
}

/** Turns the chips under root ([data-ft-fill] elements) into links for this sheet data. */
async function ftFill(root, d) {
  if (!root) return;
  root._ftData = d;
  const items = ftItems(d);
  const res = await ftResolve(d, items);
  if (root._ftData !== d) return;          // a newer fill started meanwhile
  const els = [...root.querySelectorAll('[data-ft-fill]')];
  if (root.dataset && root.dataset.ftFill) els.unshift(root);
  els.forEach(el => {
    const c = el.dataset.ftFill;
    el.innerHTML = ftChipsHTML(items[c], res ? res[c] : null, el.dataset.ftEmpty || '');
  });
}

/** Fills every pane on the page again (after ftForget()). */
function ftRefreshAll() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('[data-ft-root]').forEach(r => { if (r._ftData) { const d = r._ftData; r._ftData = null; ftFill(r, d); } });
  if (typeof ftSheetRefresh === 'function') ftSheetRefresh();
}

// ── The sheet page's three cards (index.html) ────────────────────────────────
// Each card's textarea stays the field the sheet saves; beside it a chip view
// shows the same lines. Edit switches to the textarea, Done back to the chips.
// An empty card opens on the textarea, ready to type into.

const _ftEditing = new Set();
let _ftSheetTimer = null;

function _ftSheetValue(key) {
  const el = document.querySelector(`[data-key="${key}"]`);
  return el ? el.value : '';
}

function ftSheetInit() {
  if (typeof document === 'undefined') return;
  let any = false;
  for (const [card] of FT_CARDS) {
    const ta = document.querySelector(`textarea[data-key="${card}"]`);
    if (!ta || ta.dataset.ftReady) continue;
    ta.dataset.ftReady = '1';
    any = true;
    const view = document.createElement('div');
    view.className = 'ft-chips ft-view';
    view.dataset.ftRoot = '';
    view.dataset.ftFill = card;
    view.dataset.ftEmpty = 'Nothing yet.';
    ta.parentNode.insertBefore(view, ta);
    const head = ta.closest('.card') && ta.closest('.card').querySelector('.ct');
    if (head) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ft-edit';
      b.dataset.ftEdit = card;
      b.onclick = () => ftSheetToggle(card);
      head.appendChild(b);
    }
    ta.addEventListener('change', ftSheetRefresh);
    ta.addEventListener('blur', ftSheetRefresh);
  }
  if (!any) return;
  for (const k of ['class', 'subclass', 'species', 'level']) {
    const el = document.querySelector(`[data-key="${k}"]`);
    if (el) el.addEventListener('change', ftSheetRefresh);
  }
  _ftStyle();
  ftSheetRefresh();
}

function ftSheetToggle(card) {
  if (_ftEditing.has(card)) _ftEditing.delete(card); else _ftEditing.add(card);
  _ftSheetPaint();
  if (_ftEditing.has(card)) document.querySelector(`textarea[data-key="${card}"]`)?.focus();
  else ftSheetRefresh();
}

/** Show chips or textarea per card, as the Edit buttons say. */
function _ftSheetPaint() {
  for (const [card] of FT_CARDS) {
    const ta = document.querySelector(`textarea[data-key="${card}"]`);
    if (!ta || !ta.dataset.ftReady) continue;
    const view = ta.previousElementSibling;
    const empty = !ta.value.trim();
    const showText = _ftEditing.has(card) || empty;
    ta.style.display = showText ? '' : 'none';
    if (view && view.classList.contains('ft-view')) view.style.display = showText ? 'none' : '';
    const b = document.querySelector(`.ft-edit[data-ft-edit="${card}"]`);
    if (b) { b.textContent = _ftEditing.has(card) ? 'Done' : 'Edit'; b.style.display = empty && !_ftEditing.has(card) ? 'none' : ''; }
  }
}

/** Re-read the sheet's fields and redraw the chips (called after the sheet loads or changes). */
function ftSheetRefresh() {
  if (typeof document === 'undefined') return;
  clearTimeout(_ftSheetTimer);
  _ftSheetTimer = setTimeout(() => {
    const d = {};
    for (const k of ['class', 'subclass', 'species', 'level', 'features', 'feats', 'traits']) d[k] = _ftSheetValue(k);
    _ftSheetPaint();
    document.querySelectorAll('.ft-view[data-ft-root]').forEach(v => ftFill(v, d));
  }, 120);
}

/** The chips' look, in this document or a pop-out window's (table-popout.js). */
function _ftStyle(doc) {
  doc = doc || (typeof document !== 'undefined' ? document : null);
  if (!doc || doc.getElementById('ft-style')) return;
  const st = doc.createElement('style');
  st.id = 'ft-style';
  st.textContent = [
    '.ft-chips{display:flex;flex-wrap:wrap;gap:5px}',
    '.ft-view{min-height:calc(28px*var(--fs,1))}',
    '.ft-chip{display:inline-flex;align-items:center;max-width:100%;padding:3px 9px;border-radius:999px;font:inherit;',
    '  font-size:calc(12px*var(--fs,1));line-height:1.35;color:var(--bone,#e6edf7);background:var(--slate,#141b2b);',
    '  border:1px solid var(--rule-hi,#ffffff22);text-align:left;overflow-wrap:anywhere}',
    'button.ft-chip{cursor:pointer;border-color:var(--arc-line,#e0a93f66)}',
    'button.ft-chip:hover,button.ft-chip:focus-visible{color:var(--arc,#e0a93f);border-color:var(--arc,#e0a93f);outline:none}',
    '.ft-chip.lk-link{text-decoration:none}',
    'span.ft-chip{color:var(--ash,#8c9ab3);border-style:dashed}',
    '.ft-empty{color:var(--ash,#8c9ab3);font-size:calc(12px*var(--fs,1))}',
    '.ft-edit{float:right;background:none;border:1px solid var(--rule-hi,#ffffff22);color:var(--ash,#8c9ab3);border-radius:6px;',
    '  font:inherit;font-size:calc(11px*var(--fs,1));padding:0 8px;cursor:pointer;text-transform:none;letter-spacing:0}',
    '.ft-edit:hover{color:var(--arc,#e0a93f);border-color:var(--arc,#e0a93f)}',
    '.ft-sec{margin:0 0 10px}',
    '.ft-sec-h{font-size:calc(11px*var(--fs,1));text-transform:uppercase;letter-spacing:.06em;color:var(--ash,#8c9ab3);margin:0 0 5px}',
    '@media (max-width:760px){.ft-chip{padding:7px 12px;font-size:calc(13px*var(--fs,1))}.ft-edit{padding:4px 12px}}',
  ].join('\n');
  doc.head.appendChild(st);
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', ftSheetInit);
}
