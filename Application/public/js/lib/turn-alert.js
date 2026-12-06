// Written by Irmak Hakman — 2026-12-07 00:50
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Your turn: arrival alert and condition reminders (v377) ──────────────────
// Shared by the table (table-initiative.js) and the sheet (index-initiative.js),
// which each draw their own "Your turn" banner. This adds what happens when the
// turn ARRIVES: the banner pulses, the phone vibrates (where the browser can;
// iPhones cannot), and a background tab's title flashes until you come back.
//
// On the table the banner also lists the conditions on your token, each with a
// short reminder of what it does (COND_REMINDERS, below). The sheet does not
// know token conditions, so it shows the banner without them.
//
// The helpers down to the "On the page" marker are pure, and
// tests/unit/turn-alert.test.js runs that slice on its own.

// Short reminders, written for this app (not rulebook text). [one line, fuller]
const COND_REMINDERS = {
  Blinded:       ['Your attacks have disadvantage; attacks against you have advantage.',
                  'You can\'t see, and you automatically fail any check that needs sight. Attack rolls against you have advantage, and yours have disadvantage.'],
  Charmed:       ['You can\'t attack whoever charmed you.',
                  'You can\'t attack the charmer or target them with harmful abilities or magic, and they have advantage on social checks with you.'],
  Deafened:      ['You can\'t hear.',
                  'You can\'t hear, and you automatically fail any check that needs hearing.'],
  Exhaustion:    ['Penalties that grow with each level.',
                  'Each level of exhaustion makes things harder, and the highest level is fatal. Ask the DM which exhaustion rules this table uses and what your level is.'],
  Fly:           ['You are in the air.',
                  'You are flying. If you are knocked prone or your speed drops to 0, you fall, unless you can hover.'],
  Frightened:    ['Disadvantage while you can see what scares you; you can\'t move closer to it.',
                  'While the source of your fear is in sight you have disadvantage on ability checks and attack rolls, and you can\'t willingly move closer to it.'],
  Grappled:      ['Your speed is 0.',
                  'Your speed is 0 and can\'t be increased. It ends if the grappler is incapacitated or something moves you out of their reach.'],
  Incapacitated: ['You can\'t take actions or reactions.',
                  'You can\'t take actions or reactions.'],
  Invisible:     ['Your attacks have advantage; attacks against you have disadvantage.',
                  'You can\'t be seen without magic or a special sense. Attack rolls against you have disadvantage, and yours have advantage.'],
  Paralyzed:     ['You can\'t move, speak or act; hits within 5 ft are critical.',
                  'You are incapacitated and can\'t move or speak. You automatically fail Strength and Dexterity saves, attacks against you have advantage, and a hit from within 5 feet is a critical hit.'],
  Petrified:     ['Turned to stone: you can\'t move or act.',
                  'You are turned to stone: incapacitated, unable to move or speak, and unaware of your surroundings. You resist all damage and automatically fail Strength and Dexterity saves; attacks against you have advantage.'],
  Poisoned:      ['Disadvantage on attack rolls and ability checks.',
                  'You have disadvantage on attack rolls and ability checks.'],
  Prone:         ['Disadvantage on your attacks; standing up costs half your speed.',
                  'You can only crawl, and standing up costs half your speed. Your attacks have disadvantage. Melee attacks against you have advantage; ranged attacks against you have disadvantage.'],
  Restrained:    ['Speed 0; your attacks and Dexterity saves have disadvantage.',
                  'Your speed is 0. Your attack rolls and Dexterity saves have disadvantage, and attacks against you have advantage.'],
  Stunned:       ['You can\'t move or act; attacks against you have advantage.',
                  'You are incapacitated, can\'t move, and can barely speak. You automatically fail Strength and Dexterity saves, and attacks against you have advantage.'],
  Unconscious:   ['Out cold: you drop what you hold; hits within 5 ft are critical.',
                  'You are incapacitated, can\'t move or speak, drop whatever you hold and fall prone. You automatically fail Strength and Dexterity saves, attacks against you have advantage, and a hit from within 5 feet is a critical hit.'],
};

/**
 * The reminder lines for a token: one per condition it has, in the order it
 * has them. `timers` is the token's condTimers ({ Poisoned: { rounds: 2 } }).
 */
function turnCondItems(conds, timers) {
  const t = timers && typeof timers === 'object' ? timers : {};
  return (Array.isArray(conds) ? conds : []).filter(c => typeof c === 'string' && c).map(name => {
    const r = COND_REMINDERS[name] || ['', ''];
    const rounds = parseInt(t[name] && t[name].rounds, 10);
    return { name, rounds: rounds > 0 ? rounds : 0, short: r[0], long: r[1] };
  });
}

/** "2 rounds", "1 round", or '' when the condition has no timer. */
function turnRoundsLabel(n) {
  return n > 0 ? `${n} round${n === 1 ? '' : 's'}` : '';
}

/**
 * The conditions as small chips on one line (v396): "PSN 2", "PRN". Each chip
 * opens its reminder in a little pop-up under it; opening one closes the
 * others. `abbrev` maps a condition to its short name (the table's
 * COND_ABBREV); without it the first three letters are used.
 */
function turnCondChipsHTML(items, abbrev) {
  if (!items || !items.length) return '';
  const e = typeof esc === 'function' ? esc : (s => String(s));
  const ab = abbrev && typeof abbrev === 'object' ? abbrev : {};
  return '<span class="tb-chips">' + items.map(it => {
    const short = ab[it.name] || String(it.name).slice(0, 3).toUpperCase();
    const rl = turnRoundsLabel(it.rounds);
    const text = it.long || it.short || '';
    return `<span class="tb-chip-wrap"><button type="button" class="tb-chip" translate="no" `
      + `title="${e(it.name)}${rl ? ', ' + e(rl) + ' left' : ''}" aria-expanded="false" `
      + `onclick="event.stopPropagation();turnChipToggle(this)">${e(short)}${it.rounds > 0 ? ' ' + it.rounds : ''}</button>`
      + `<span class="tb-pop" data-xl><b translate="no">${e(it.name)}</b>${rl ? ` · <span class="tb-rounds">${e(rl)}</span>` : ''}`
      + (text ? `<span class="tb-pop-text">${e(text)}</span>` : '') + '</span></span>';
  }).join('') + '</span>';
}

/** The title shown in a background tab, alternating with the page's own. */
function turnFlashTitle(name) {
  return '⚔️ Your turn' + (name ? ', ' + name : '');
}

// ── On the page ──────────────────────────────────────────────────────────────

function prefVibrateTurn() {
  try { return localStorage.getItem('vibrateTurn') !== '0'; } catch { return true; }
}

let _turnWasMine = false;
let _turnFlash = null;     // { timer, title }

/**
 * Call on every banner update with whether it is now your turn. The alert runs
 * only on the change from "not mine" to "mine", never on a redraw.
 */
function turnAlertUpdate(mine, banner, name) {
  if (mine && !_turnWasMine) _turnArrive(banner, name);
  if (!mine) _turnFlashStop();
  _turnWasMine = !!mine;
}

// ── Folding the banner out of the way (v396) ─────────────────────────────────
// The banner arrives open, then folds to a small "Your turn · End turn" pill a
// few seconds later, when you click the map, or with its fold button. Clicking
// the pill opens it again (and it folds again after a while). End turn works
// in both states.
const TURN_FOLD_MS = 6000;
let _turnFoldTimer = null;

function turnBannerFold(banner, fold) {
  const el = banner || (typeof document !== 'undefined' && document.getElementById('turn-banner'));
  if (!el) return;
  clearTimeout(_turnFoldTimer);
  el.classList.toggle('folded', !!fold);
  if (!fold) _turnFoldTimer = setTimeout(() => turnBannerFold(el, true), TURN_FOLD_MS);
  if (fold) el.querySelectorAll('.tb-chip-wrap.open').forEach(c => c.classList.remove('open'));
}

/** Wire a banner once: a click on it while folded opens it. */
function turnBannerWire(banner) {
  if (!banner || banner.dataset.tbWired) return;
  banner.dataset.tbWired = '1';
  banner.addEventListener('click', e => {
    if (!banner.classList.contains('folded')) return;
    if (e.target.closest('.turn-banner-end')) return;
    turnBannerFold(banner, false);
  });
}

/** A condition chip: opens its reminder, closes any other. Keeps the banner open meanwhile. */
function turnChipToggle(btn) {
  const wrap = btn && btn.parentNode;
  if (!wrap) return;
  const box = wrap.closest('.turn-banner');
  const open = !wrap.classList.contains('open');
  if (box) box.querySelectorAll('.tb-chip-wrap.open').forEach(c => { c.classList.remove('open'); c.firstChild.setAttribute('aria-expanded', 'false'); });
  wrap.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', String(open));
  if (open) clearTimeout(_turnFoldTimer);
  else if (box) turnBannerFold(box, false);
}

function _turnArrive(banner, name) {
  _turnStyle();
  if (banner) {
    // Arrives open, folds out of the way a few seconds later (v396).
    turnBannerWire(banner);
    turnBannerFold(banner, false);
    banner.classList.remove('tb-arrive');
    void banner.offsetWidth;            // restart the animation
    banner.classList.add('tb-arrive');
    setTimeout(() => banner.classList.remove('tb-arrive'), 2600);
  }
  if (prefVibrateTurn() && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate([180, 90, 180]); } catch {}
  }
  if (typeof document !== 'undefined' && document.hidden) _turnFlashStart(name);
}

function _turnFlashStart(name) {
  if (_turnFlash) return;
  const title = document.title;
  const alt = turnFlashTitle(name);
  let on = false;
  _turnFlash = { title, timer: setInterval(() => { on = !on; document.title = on ? alt : title; }, 1000) };
  document.title = alt;
}

function _turnFlashStop() {
  if (!_turnFlash) return;
  clearInterval(_turnFlash.timer);
  document.title = _turnFlash.title;
  _turnFlash = null;
}

/** The conditions block for the banner, or '' when there are none. */
function turnCondHTML(items) {
  if (!items || !items.length) return '';
  const e = typeof esc === 'function' ? esc : (s => String(s));
  return '<div class="tb-conds" data-xl>' + items.map(it => {
    const rl = turnRoundsLabel(it.rounds);
    return `<div class="tb-cond" role="button" tabindex="0" onclick="this.classList.toggle('open')" `
      + `onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.classList.toggle('open')}">`
      + `<b translate="no">${e(it.name)}</b>${rl ? ` · <span class="tb-rounds">${e(rl)}</span>` : ''}`
      + (it.short ? `<span class="tb-short">${e(it.short)}</span>` : '')
      + (it.long && it.long !== it.short ? `<span class="tb-long">${e(it.long)}</span>` : '')
      + '</div>';
  }).join('') + '</div>';
}

function _turnStyle() {
  if (typeof document === 'undefined' || document.getElementById('turn-alert-style')) return;
  const st = document.createElement('style');
  st.id = 'turn-alert-style';
  st.textContent = [
    '.turn-banner{flex-direction:column;align-items:stretch}',
    '.turn-banner .tb-top{display:flex;align-items:center;gap:calc(12px*var(--fs, 1))}',
    '.turn-banner .tb-top b{flex:1}',
    '.tb-conds{border-top:1px solid var(--rule-hi);margin-top:calc(8px*var(--fs, 1));padding-top:calc(7px*var(--fs, 1));display:grid;gap:calc(6px*var(--fs, 1));max-width:calc(420px*var(--fs, 1))}',
    '.tb-cond{font-size:calc(12px*var(--fs, 1));color:var(--ash);cursor:pointer;line-height:1.4}',
    '.tb-cond b{color:var(--bone);font-size:calc(12.5px*var(--fs, 1))}',
    '.tb-rounds{color:var(--arc);font-weight:600}',
    '.tb-short,.tb-long{display:block}',
    '.tb-long{display:none}',
    '.tb-cond.open .tb-long{display:block}',
    '.tb-cond.open .tb-short{display:none}',
    '.tb-cond:focus-visible{outline:2px solid var(--arc);outline-offset:2px;border-radius:3px}',
    // v396: one line of chips, each opening its reminder; the banner folds to a pill.
    '.tb-chips{display:inline-flex;flex-wrap:wrap;gap:calc(4px*var(--fs, 1))}',
    '.tb-chip-wrap{position:relative;display:inline-block}',
    '.tb-chip{font:inherit;font-size:calc(11px*var(--fs, 1));font-weight:bold;line-height:1.3;padding:calc(2px*var(--fs, 1)) calc(6px*var(--fs, 1));border-radius:calc(4px*var(--fs, 1));border:0;background:rgba(255,140,0,.92);color:#000;cursor:pointer}',
    '.tb-chip:focus-visible{outline:2px solid var(--bone);outline-offset:1px}',
    '.tb-pop{display:none;position:absolute;top:calc(100% + 6px);left:0;z-index:2;width:max-content;max-width:min(calc(300px*var(--fs, 1)),80vw);padding:calc(8px*var(--fs, 1)) calc(10px*var(--fs, 1));border-radius:calc(6px*var(--fs, 1));background:var(--slate);border:1px solid var(--rule-hi);box-shadow:0 6px 18px #0009;font-size:calc(12px*var(--fs, 1));color:var(--ash);line-height:1.4;font-weight:normal;white-space:normal}',
    '.tb-pop b{color:var(--bone)}',
    '.tb-pop-text{display:block;margin-top:3px}',
    '.tb-chip-wrap.open .tb-pop{display:block}',
    '.tb-fold{background:transparent;border:1px solid var(--rule-hi);color:var(--ash);border-radius:calc(5px*var(--fs, 1));width:calc(28px*var(--fs, 1));height:calc(28px*var(--fs, 1));padding:0;font:inherit;font-size:calc(14px*var(--fs, 1));line-height:1;cursor:pointer;flex:none}',
    '.tb-fold:hover{color:var(--bone);border-color:var(--arc)}',
    '.turn-banner.folded{cursor:pointer;padding:calc(4px*var(--fs, 1)) calc(6px*var(--fs, 1)) calc(4px*var(--fs, 1)) calc(10px*var(--fs, 1))}',
    '.turn-banner.folded .tb-who,.turn-banner.folded .tb-chips,.turn-banner.folded .tu-pips,.turn-banner.folded .tb-fold,.turn-banner.folded .tb-conds{display:none}',
    '.turn-banner.folded .tb-top b{flex:none;font-size:calc(13px*var(--fs, 1))}',
    '.turn-banner.folded .turn-banner-end{min-height:calc(28px*var(--fs, 1))}',
    '.turn-banner.tb-arrive{animation:tb-pulse .8s ease-out 3}',
    '@keyframes tb-pulse{0%{box-shadow:0 0 0 0 var(--arc),0 6px 20px #0008}100%{box-shadow:0 0 0 14px transparent,0 6px 20px #0008}}',
  ].join('\n');
  document.head.appendChild(st);
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) _turnFlashStop(); });
  document.addEventListener('DOMContentLoaded', _turnStyle);
}
