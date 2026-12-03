// Written by Irmak Hakman — 2026-12-03 23:05
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── On-the-fly translation (v373) ─────────────────────────────────────────────
// Translates chosen parts of a page into Turkish while they are on screen, using
// the translator built into desktop Chrome and Edge (the `Translator` API). It
// runs on this computer: no server, no account, no key, and nothing is stored —
// translations live in this page's memory and are gone on refresh.
//
// Pages opt parts in by attribute; nothing else is touched:
//   data-xl       a block that gets a small flag button; tap it to translate,
//                 tap again for the English (spells, monster traits and actions,
//                 items, handouts, adventure logs)
//   data-xl-auto  a block translated as soon as it appears (chat); its flag
//                 button shows the English
//   translate="no" inside either: left alone (spell and creature names, dice)
//
// It is switched on per device in Preferences (prefs.js). Where the browser has
// no Translator, the switch is greyed out and no buttons appear.
//
// The helpers down to the "On the page" marker are pure, and
// tests/unit/translate.test.js runs that slice on its own.

const XL_PREF = 'translateLang';
const XL_SOURCE = 'en';
const XL_LANGS = { tr: { name: 'Türkçe', show: 'Türkçe’ye çevir (Translate to Turkish)', back: 'Show the English' } };

// Abbreviations that must stay as they are on a stat line.
const XL_KEEP = new Set(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA', 'AC', 'HP', 'DC', 'CR', 'XP', 'GP', 'SP', 'CP', 'EP', 'PP', 'DM', 'NPC']);

/** Is this piece of text worth sending? Words yes; numbers, dice and stat abbreviations no. */
function xlWorthTranslating(s) {
  const t = String(s || '').trim();
  if (!t) return false;
  if (XL_KEEP.has(t.replace(/[.:,;]$/, ''))) return false;
  if (/^[\s\d+\-−–—×x*/().,:;%dD]*$/.test(t)) return false;   // 2d6+3, (12), +5, 30 ft is kept
  return /\p{L}{2,}/u.test(t);
}

/** "  text\n" → ['  ', 'text', '\n'], so only the words go out and the spacing stays. */
function xlSplitSpace(s) {
  const m = String(s).match(/^(\s*)([\s\S]*?)(\s*)$/);
  return [m[1], m[2], m[3]];
}

/**
 * The translator turns line breaks into spaces, so text goes out a line at a
 * time: each line is { text, send, lead, core, trail }, line breaks and blank
 * lines are { text, send: false }, and joining every `text` gives back the input.
 */
function xlLineParts(s) {
  return String(s).split(/(\r?\n)/).filter(p => p !== '').map(p => {
    if (/^\r?\n$/.test(p)) return { text: p, send: false };
    const [lead, core, trail] = xlSplitSpace(p);
    return { text: p, send: xlWorthTranslating(core), lead, core, trail };
  });
}

/** Text that is already Turkish is not sent through an English→Turkish model. */
function xlLooksTurkish(s) {
  return /[çğıöşüÇĞİÖŞÜ]/.test(String(s || ''));
}

// ── On the page ──────────────────────────────────────────────────────────────

function xlSupported() {
  return typeof self !== 'undefined' && 'Translator' in self;
}

function xlLang() {
  try { const v = localStorage.getItem(XL_PREF); return XL_LANGS[v] ? v : ''; } catch { return ''; }
}

function xlOn() { return xlSupported() && !!xlLang(); }

function xlSetLang(lang) {
  try { lang ? localStorage.setItem(XL_PREF, lang) : localStorage.removeItem(XL_PREF); } catch {}
  if (lang) {
    // Switching it on is a click, which is what Chrome needs to start the
    // one-time download of the language model.
    xlTranslator().catch(() => {});
    xlScan();
  } else {
    xlTurnOff();
  }
}

const _xlCache = new Map();           // `${lang}|${text}` → translated text
const _xlWanted = new Set();          // blocks the reader asked for, by their English text
let _xlMaker = null, _xlMakerLang = '';

/** One translator per page, created on first use. */
function xlTranslator() {
  const lang = xlLang();
  if (!lang || !xlSupported()) return Promise.reject(new Error('Translation is not available here'));
  if (_xlMaker && _xlMakerLang === lang) return _xlMaker;
  _xlMakerLang = lang;
  _xlMaker = self.Translator.create({ sourceLanguage: XL_SOURCE, targetLanguage: lang })
    .catch(err => { _xlMaker = null; throw err; });
  return _xlMaker;
}

/** Ready without a download? Then a block may be translated without a click. */
async function xlReady() {
  try {
    const lang = xlLang();
    if (!lang) return false;
    if (_xlMaker && _xlMakerLang === lang) return true;
    return (await self.Translator.availability({ sourceLanguage: XL_SOURCE, targetLanguage: lang })) === 'available';
  } catch { return false; }
}

async function xlText(text) {
  const key = xlLang() + '|' + text;
  if (_xlCache.has(key)) return _xlCache.get(key);
  const t = await (await xlTranslator()).translate(text);
  _xlCache.set(key, t);
  return t;
}

function _xlSkip(node, block) {
  for (let el = node.parentElement; el && el !== block; el = el.parentElement) {
    // A tappable spell or item name stays as written so it can be looked up.
    if (el.getAttribute('translate') === 'no' || el.hasAttribute('data-lk')
      || (el.classList && (el.classList.contains('lk-card') || el.classList.contains('lk-card-detail'))) || /^(INPUT|TEXTAREA|SELECT|SCRIPT|STYLE|CODE|BUTTON)$/.test(el.tagName)) return true;
  }
  return false;
}

/** The block's text pieces worth translating, each with its English. */
function _xlPieces(block) {
  if (!block._xlPieces) {
    const out = [];
    const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!_xlSkip(n, block) && xlWorthTranslating(n.nodeValue)) out.push([n, n.nodeValue]);
    }
    block._xlPieces = out;
  }
  return block._xlPieces;
}

function _xlKey(block) {
  return block.dataset.xlKey || '';
}

async function xlTranslateBlock(block) {
  const btn = block.querySelector(':scope > .xl-flag');
  if (btn) btn.classList.add('busy');
  try {
    await Promise.all(_xlPieces(block).map(async ([node, orig]) => {
      const out = await Promise.all(xlLineParts(orig).map(p =>
        p.send ? xlText(p.core).then(t => p.lead + t + p.trail) : p.text));
      if (block.dataset.xlState === 'on') node.nodeValue = out.join('');
    }));
  } catch {
    _xlShowEnglish(block);
    if (btn) btn.title = 'Could not translate. Chrome may still be downloading Turkish; try again in a moment.';
  } finally {
    if (btn) btn.classList.remove('busy');
  }
}

function _xlShowEnglish(block) {
  block.dataset.xlState = '';
  for (const [node, orig] of block._xlPieces || []) node.nodeValue = orig;
  const btn = block.querySelector(':scope > .xl-flag');
  if (btn) { btn.classList.remove('on'); btn.title = XL_LANGS[xlLang()]?.show || 'Translate'; }
}

function xlToggle(btn) {
  const block = btn.parentElement;
  if (!block) return;
  if (block.dataset.xlState === 'on') {
    _xlWanted.delete(_xlKey(block));
    _xlShowEnglish(block);
    return;
  }
  _xlWanted.add(_xlKey(block));
  _xlOnState(block);
  xlTranslateBlock(block);
}

function _xlOnState(block) {
  block.dataset.xlState = 'on';
  const btn = block.querySelector(':scope > .xl-flag');
  if (btn) { btn.classList.add('on'); btn.title = XL_LANGS[xlLang()]?.back || 'Show the English'; }
}

// Turkish flag emoji. Windows has no flag emoji and shows the letters "TR".
const XL_FLAG = '🇹🇷';

function _xlAddButton(block) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'xl-flag';
  b.setAttribute('translate', 'no');
  b.title = XL_LANGS[xlLang()]?.show || 'Translate';
  b.setAttribute('aria-label', b.title);
  b.textContent = XL_FLAG;
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); xlToggle(b); });
  block.insertBefore(b, block.firstChild);
}

/** Give every new opted-in block its button; translate the ones already asked for. */
async function xlScan() {
  if (!xlOn() || typeof document === 'undefined') return;
  _xlStyle();
  const fresh = document.querySelectorAll('[data-xl]:not([data-xl-ready]), [data-xl-auto]:not([data-xl-ready])');
  if (!fresh.length) return;
  let ready = null;
  for (const block of fresh) {
    block.dataset.xlReady = '1';
    if (!_xlPieces(block).length) continue;
    block.dataset.xlKey = block.textContent.trim().slice(0, 500);
    _xlAddButton(block);
    const auto = block.hasAttribute('data-xl-auto') && !xlLooksTurkish(block.dataset.xlKey);
    // A re-rendered block the reader had translated stays translated.
    if (auto || _xlWanted.has(block.dataset.xlKey)) {
      if (ready === null) ready = await xlReady();
      if (ready) { _xlOnState(block); xlTranslateBlock(block); }
    }
  }
}

function xlTurnOff() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('[data-xl-ready]').forEach(block => {
    _xlShowEnglish(block);
    block.querySelector(':scope > .xl-flag')?.remove();
    delete block.dataset.xlReady;
    delete block.dataset.xlKey;
    block._xlPieces = null;
  });
}

function _xlStyle() {
  if (document.getElementById('xl-style')) return;
  const st = document.createElement('style');
  st.id = 'xl-style';
  st.textContent = [
    '.xl-flag{float:right;display:inline-flex;align-items:center;justify-content:center;margin:0 0 4px 8px;padding:1px 4px;',
    '  font-size:calc(13px*var(--fs, 1));line-height:1.2;font-style:normal;font-weight:normal;color:var(--bone,#e6edf7);',
    '  background:transparent;border:1px solid var(--rule-hi,#ffffff33);',
    '  border-radius:4px;cursor:pointer;opacity:.55;transition:opacity .12s,border-color .12s;white-space:nowrap}',
    '.xl-flag:hover,.xl-flag:focus-visible{opacity:1;border-color:var(--bone,#e6edf7)}',
    '.xl-flag.on{opacity:1;border-color:var(--arc,#e0a93f);box-shadow:0 0 0 1px var(--arc,#e0a93f)}',
    '.xl-flag.busy{animation:xl-pulse 1s ease-in-out infinite}',
    '@keyframes xl-pulse{0%,100%{opacity:1}50%{opacity:.3}}',
  ].join('\n');
  document.head.appendChild(st);
}

if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; xlScan(); }, 60);
  };
  document.addEventListener('DOMContentLoaded', () => {
    if (!xlSupported()) return;
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    later();
  });
}
