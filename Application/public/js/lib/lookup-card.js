// Written by Irmak Hakman — 2026-12-08 17:15
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Tap a name to read it (v380) ──────────────────────────────────────────────
// Spell and item names in chat spell cards and monster stat blocks become
// tappable; a tap opens a small card with the spell's facts and description,
// or the item's, and the 🇹🇷 button (translate.js) on the text.
//
// Pages opt names in by attribute:
//   data-lk="spell"  (or "item"), with the name as the element's text, or in
//   data-lk-name when the text is something else.
//   data-lk="feature" with data-lk-id: a class feature, feat or species trait
//   imported from the books (feature-info.js makes these chips, v400).
//
// Where the text comes from:
//   spells   GET /api/spells, the campaign's library; every signed-in user may
//            read it. Fetched once per page, kept in memory.
//   items    the DM: the treasury, then the imported book items.
//            a player: only items in their own inventory, which the server has
//            already redacted when unidentified, so a card can never show more
//            than their sheet does. Names they do not hold stay plain text.
//   features GET /api/class-features/:id, one entry; every signed-in user may
//            read them. Kept in memory once fetched.
//
// The helpers down to the "On the page" marker are pure, and
// tests/unit/lookup-card.test.js runs that slice on its own.

/** One spelling for comparing names: case, curly quotes, "(ritual)" and markers ignored. */
function lkNormName(s) {
  return String(s || '')
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/\s*\((?:ritual|r|concentration|c)\)\s*$/i, '')
    .replace(/[*†‡]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** name → row, the first row winning when two share a name. */
function lkIndex(rows, nameOf) {
  const m = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const k = lkNormName(nameOf(r));
    if (k && !m.has(k)) m.set(k, r);
  }
  return m;
}

/** A 5etools-style entries list as plain paragraphs (strings and simple lists). */
function lkEntriesText(entries) {
  const out = [];
  const strip = s => String(s).replace(/\{@\w+\s([^}|]*)[^}]*\}/g, '$1').replace(/\{@\w+\}/g, '');
  (function walk(list) {
    for (const e of Array.isArray(list) ? list : []) {
      if (typeof e === 'string') out.push(strip(e));
      else if (e && Array.isArray(e.items)) out.push(e.items.map(i => '• ' + strip(typeof i === 'string' ? i : (i && (i.entry || i.name)) || '')).join('\n'));
      else if (e && Array.isArray(e.entries)) { if (e.name) out.push(strip(e.name) + '.'); walk(e.entries); }
    }
  })(entries);
  return out.filter(Boolean).join('\n\n');
}

// ── On the page ──────────────────────────────────────────────────────────────

// cards: one card per document — the table's character panel can be popped out
// into its own window (table-popout.js), and a card opens beside its name there.
const _lk = { spells: null, items: null, book: new Map(), features: new Map(), cards: new Map() };

function _lkSession() {
  try { return JSON.parse(sessionStorage.getItem('rpgSession') || 'null') || {}; } catch { return {}; }
}
function _lkIsDM() { return _lkSession().role === 'dm'; }
function _lkHeaders() {
  if (typeof notifHeaders === 'function') return notifHeaders();
  const s = _lkSession();
  if (s.role === 'dm') return { 'X-Master-Password': s.masterPw || '' };
  const h = {};
  if (s.characterId) h['X-Character-Id'] = s.characterId;
  if (s.charPw) h['X-Character-Password'] = s.charPw;
  return h;
}
async function _lkJson(url) {
  const r = await fetch(url, { headers: _lkHeaders() });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

function lkSpells() {
  if (!_lk.spells) {
    _lk.spells = _lkJson('/api/spells').then(rows => lkIndex(rows, r => r.name)).catch(() => { _lk.spells = null; return new Map(); });
  }
  return _lk.spells;
}

/** DM: every treasury item. Player: their own inventory. */
function lkItems() {
  if (!_lk.items) {
    const s = _lkSession();
    const load = _lkIsDM()
      ? _lkJson('/api/treasury/all').then(rows => lkIndex(rows, r => r.name))
      : s.characterId
        ? _lkJson('/api/characters/' + encodeURIComponent(s.characterId)).then(c => {
            let its = [];
            try { its = JSON.parse((c && c.data && c.data._items) || '[]'); } catch {}
            return lkIndex(its, i => i.name);
          })
        : Promise.resolve(new Map());
    _lk.items = load.catch(() => { _lk.items = null; return new Map(); });
  }
  return _lk.items;
}

/** DM only: an imported book item by exact name, when the treasury has none. */
async function _lkBookItem(name) {
  const k = lkNormName(name);
  if (_lk.book.has(k)) return _lk.book.get(k);
  let hit = null;
  try {
    // The search gives names only ({ rows, total }); the item itself has the text.
    const res = await _lkJson('/api/book-items?limit=20&q=' + encodeURIComponent(name));
    const row = ((res && res.rows) || []).find(r => lkNormName(r.name) === k);
    if (row) hit = await _lkJson('/api/book-items/' + encodeURIComponent(row.id));
  } catch {}
  _lk.book.set(k, hit);
  return hit;
}

// ── Making names tappable ────────────────────────────────────────────────────
async function lkScan() {
  if (typeof document === 'undefined' || !_lkSession().role) return;
  // A spell, item or companion shared to chat (chat-cards.js) carries its own
  // details, hidden, right after the name; the chat keeps classes, not data-*.
  document.querySelectorAll('.lk-card:not([data-lk])').forEach(el => {
    if (el.nextElementSibling && el.nextElementSibling.classList.contains('lk-card-detail')) el.dataset.lk = 'card';
  });
  const fresh = document.querySelectorAll('[data-lk]:not([data-lk-ready])');
  if (!fresh.length) return;
  _lkStyle();
  let held = null;
  for (const el of fresh) {
    el.dataset.lkReady = '1';
    const kind = el.dataset.lk;
    if (kind === 'item' && !_lkIsDM()) {
      // A player's names are tappable only for items they hold.
      if (!held) held = await lkItems();
      if (!held.has(lkNormName(el.dataset.lkName || el.textContent))) continue;
    }
    if (kind !== 'spell' && kind !== 'item' && kind !== 'card' && kind !== 'feature') continue;
    el.classList.add('lk-link');
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    if (kind === 'feature') continue;      // a chip: it has its own look and title
    el.title = kind === 'spell' ? 'Read this spell' : kind === 'item' ? 'Read this item'
      : el.classList.contains('lk-card-companion') ? 'Read this companion' : 'Read this';
  }
}

function _lkTarget(e) {
  const t = e.target && e.target.closest ? e.target.closest('.lk-link, .ft-chip[data-lk]') : null;
  return t && t.dataset.lk ? t : null;
}

async function lkOpen(el) {
  const kind = el.dataset.lk;
  const name = (el.dataset.lkName || el.textContent || '').trim();
  const doc = el.ownerDocument || document;
  lkClose();
  _lkStyle(doc);
  const card = _lkCard(doc);
  card.innerHTML = `<div class="lk-head"><b>${_lkEsc(name)}</b><button type="button" class="lk-x" aria-label="Close">✕</button></div><div class="lk-body lk-wait">Loading…</div>`;
  card.hidden = false;
  _lkPlace(card, el);
  card.querySelector('.lk-x').onclick = lkClose;
  let html = '';
  try {
    html = kind === 'card' ? _lkSharedHTML(el, name)
      : kind === 'feature' ? await _lkFeatureHTML(el.dataset.lkId, name)
      : kind === 'spell' ? await _lkSpellHTML(name) : await _lkItemHTML(name);
  } catch { html = ''; }
  if (card.hidden) return;
  card.innerHTML = html || `<div class="lk-head"><b>${_lkEsc(name)}</b><button type="button" class="lk-x" aria-label="Close">✕</button></div>`
    + `<div class="lk-body lk-none">${kind === 'spell' ? 'Not in this campaign’s spell library.' : kind === 'feature' ? 'This is no longer in the campaign’s imported books.' : kind === 'card' ? 'No details were shared.' : 'No description found for this item.'}</div>`;
  card.querySelector('.lk-x').onclick = lkClose;
  _lkPlace(card, el);
}

function lkClose() {
  for (const c of _lk.cards.values()) c.hidden = true;
}

async function _lkSpellHTML(name) {
  const row = (await lkSpells()).get(lkNormName(name));
  if (!row || typeof spellFrom5e !== 'function') return '';
  const s = spellFrom5e(row.data, row.id);
  const school = typeof spellSchoolName === 'function' ? spellSchoolName(s.school) : (s.school || '');
  const sub = (s.level === 0 ? `${school} cantrip` : `Level ${s.level} ${String(school).toLowerCase()}`) + (s.ritual ? ' (ritual)' : '');
  const facts = [
    ['Casting time', s.castText || (typeof spellCastLabel === 'function' ? spellCastLabel(s) : '')],
    ['Range', s.range],
    ['Duration', (s.conc ? 'Concentration, ' : '') + (s.duration || '')],
    ['Components', typeof spellComponentsLabel === 'function' ? spellComponentsLabel(s) : ''],
  ].filter(([, v]) => v && String(v).trim());
  const desc = typeof spellDescHTML === 'function' ? spellDescHTML(s) : '';
  return _lkHead(s.name || name)
    + `<div class="lk-sub">${_lkEsc(sub)}</div>`
    + (facts.length ? `<dl class="lk-facts">${facts.map(([k, v]) => `<dt>${_lkEsc(k)}</dt><dd>${_lkEsc(v)}</dd>`).join('')}</dl>` : '')
    + (desc ? `<div class="lk-body" data-xl>${desc}</div>` : '');
}

const LK_TYPES = { weapon: 'Weapon', armor: 'Armor', shield: 'Shield', potion: 'Potion', wondrous: 'Wondrous item', item: 'Wondrous item', other: 'Item' };

async function _lkItemHTML(name) {
  const it = (await lkItems()).get(lkNormName(name));
  if (it) {
    const meta = [LK_TYPES[it.itemType] || 'Item'];
    if (it.unidentified || it.descVisible === false) meta.push('Unidentified');
    else if (it.requiresAttunement) meta.push('Requires attunement');
    const text = it.unidentified || it.descVisible === false ? '' : (it.description || it.notes || '');
    return _lkHead(it.name || name) + `<div class="lk-sub">${_lkEsc(meta.join(' · '))}</div>`
      + (text ? `<div class="lk-body lk-pre" data-xl>${_lkEsc(text)}</div>` : '');
  }
  if (!_lkIsDM()) return '';
  const b = await _lkBookItem(name);
  if (!b) return '';
  const d = b.data || {};
  const meta = [b.kind ? String(b.kind).replace(/^./, c => c.toUpperCase()) : 'Item', d.rarity && d.rarity !== 'none' ? d.rarity : '',
    d.reqAttune ? 'Requires attunement' : '', b.source || d.source || ''].filter(Boolean);
  const text = lkEntriesText(d.entries);
  return _lkHead(b.name || name) + `<div class="lk-sub">${_lkEsc(meta.join(' · '))}</div>`
    + (text ? `<div class="lk-body lk-pre" data-xl>${_lkEsc(text)}</div>` : '');
}

const LK_FEAT_CATS = { O: 'Origin feat', G: 'General feat', FS: 'Fighting Style feat', 'FS:P': 'Fighting Style feat', 'FS:R': 'Fighting Style feat',
  EB: 'Epic Boon feat', D: 'Dragonmark feat', DG: 'Dark Gift' };

/** The line under a feature's name: what it is, from which class or species, at what level. */
function lkFeatureSub(f) {
  const x = f || {};
  const d = x.data || {};
  const lvl = x.level ? ` · Level ${x.level}` : '';
  let what = '';
  if (x.kind === 'class') what = `${x.className || 'Class'} feature${lvl}`;
  else if (x.kind === 'subclass') what = `${x.subclassName || x.subclass || 'Subclass'} (${x.className || ''}) feature${lvl}`;
  else if (x.kind === 'feat') what = LK_FEAT_CATS[d.category] || 'Feat';
  else if (x.kind === 'optional') what = x.parent || 'Option';
  else if (x.kind === 'species') what = `${x.parent || 'Species'} trait`;
  return [what, d.prerequisite ? `Prerequisite: ${d.prerequisite}` : '', x.source || ''].filter(Boolean).join(' · ');
}

async function _lkFeatureHTML(id, name) {
  if (!id) return '';
  if (!_lk.features.has(id)) {
    _lk.features.set(id, _lkJson('/api/class-features/' + encodeURIComponent(id)).catch(() => { _lk.features.delete(id); return null; }));
  }
  const f = await _lk.features.get(id);
  if (!f) return '';
  const entries = (f.data && f.data.entries) || [];
  const body = typeof spellTextHTML === 'function'
    ? `<div class="lk-body" data-xl>${spellTextHTML(entries)}</div>`
    : `<div class="lk-body lk-pre" data-xl>${_lkEsc(lkEntriesText(entries))}</div>`;
  return _lkHead(f.name || name) + `<div class="lk-sub">${_lkEsc(lkFeatureSub(f))}</div>` + body;
}

/** A card shared to chat: the details it carries (already sanitised by the chat). */
function _lkSharedHTML(el, name) {
  const d = el.nextElementSibling;
  if (!d || !d.classList.contains('lk-card-detail')) return '';
  const meta = d.querySelector('.lk-card-meta');
  const desc = d.querySelector('.lk-card-desc');
  return _lkHead(name)
    + (meta ? `<div class="lk-sub">${_lkEsc(meta.textContent)}</div>` : '')
    + (desc ? `<div class="lk-body" data-xl>${desc.innerHTML}</div>` : '');
}

function _lkHead(name) {
  return `<div class="lk-head"><b>${_lkEsc(name)}</b><button type="button" class="lk-x" aria-label="Close">✕</button></div>`;
}

function _lkEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function _lkCard(doc = document) {
  const had = _lk.cards.get(doc);
  if (had && had.isConnected) return had;
  const c = doc.createElement('div');
  c.id = 'lk-card';
  c.setAttribute('role', 'dialog');
  c.setAttribute('aria-label', 'Description');
  c.hidden = true;
  doc.body.appendChild(c);
  _lk.cards.set(doc, c);
  return c;
}

/** Beside the name on a computer; across the bottom on a phone. */
function _lkPlace(card, el) {
  const window = (el.ownerDocument && el.ownerDocument.defaultView) || globalThis;
  if (window.innerWidth <= 760) { card.classList.add('lk-sheet'); card.style.left = card.style.top = ''; return; }
  card.classList.remove('lk-sheet');
  const r = el.getBoundingClientRect();
  const w = card.offsetWidth || 360, h = card.offsetHeight || 240;
  let left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
  let top = r.bottom + 6;
  if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
  card.style.left = Math.round(left) + 'px';
  card.style.top = Math.round(top) + 'px';
}

function _lkStyle(doc = document) {
  if (doc.getElementById('lk-style')) return;
  const st = doc.createElement('style');
  st.id = 'lk-style';
  st.textContent = [
    '.lk-link{cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px;text-decoration-color:var(--arc,#e0a93f)}',
    '.lk-link:hover,.lk-link:focus-visible{color:var(--arc,#e0a93f);outline:none}',
    '#lk-card{position:fixed;z-index:6000;width:min(380px,calc(100vw - 16px));max-height:min(70vh,520px);overflow-y:auto;',
    '  background:var(--ink,#080c15);color:var(--bone,#e6edf7);border:1px solid var(--arc-line,#e0a93f66);border-radius:10px;',
    '  box-shadow:0 16px 40px #000d;padding:12px 14px;font-size:calc(12.5px*var(--fs,1));line-height:1.5;font-style:normal;font-weight:normal;text-align:left}',
    '#lk-card[hidden]{display:none}',
    '#lk-card.lk-sheet{left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));width:auto;top:auto;max-height:60vh}',
    '.lk-head{display:flex;align-items:center;gap:8px;position:sticky;top:-12px;background:inherit;padding-top:2px}',
    '.lk-head b{flex:1;font-size:calc(15px*var(--fs,1))}',
    '.lk-x{background:none;border:0;color:var(--ash,#8c9ab3);font-size:16px;cursor:pointer;min-width:32px;min-height:32px}',
    '.lk-sub{color:var(--ash,#8c9ab3);font-style:italic;margin:1px 0 8px}',
    '.lk-facts{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;margin:0 0 8px;font-size:calc(12px*var(--fs,1))}',
    '.lk-facts dt{color:var(--ash,#8c9ab3)}',
    '.lk-facts dd{margin:0}',
    '.lk-body p{margin:0 0 6px}',
    '.lk-body ul{margin:0 0 6px;padding-left:18px}',
    '.lk-body table{border-collapse:collapse;margin:0 0 8px;font-size:calc(11.5px*var(--fs,1))}',
    '.lk-body th,.lk-body td{border:1px solid var(--rule-hi,#ffffff22);padding:2px 6px;text-align:left}',
    '.lk-pre{white-space:pre-wrap}',
    '.lk-wait,.lk-none{color:var(--ash,#8c9ab3)}',
    '@media (max-width:760px){.lk-x{min-width:44px;min-height:44px}}',
  ].join('\n');
  doc.head.appendChild(st);
}

/**
 * Listens for taps on names in this document: the page's own, and a pop-out
 * window's (table-popout.js calls this for the window it opens). One listener
 * for every name, in the capture phase so a click on a name inside a clickable
 * row (a chat card, a stat block) opens the card only.
 */
function lkAttach(doc) {
  if (!doc || doc._lkAttached) return;
  doc._lkAttached = true;
  doc.addEventListener('click', (e) => {
    const t = _lkTarget(e);
    if (t) { e.preventDefault(); e.stopPropagation(); lkOpen(t); return; }
    const card = _lk.cards.get(doc);
    if (!card || card.hidden) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (!path.includes(card) && e.target.isConnected) lkClose();
  }, true);
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') lkClose();
    else if ((e.key === 'Enter' || e.key === ' ') && _lkTarget(e)) { e.preventDefault(); lkOpen(_lkTarget(e)); }
  });
}

if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; lkScan(); }, 80);
  };
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    later();
  });
  lkAttach(document);
}
