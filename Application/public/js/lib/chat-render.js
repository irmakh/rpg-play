// Written by Irmak Hakman — 2026-12-12 04:19
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Shared chat rendering ─────────────────────────────────────────────────────
function scrollChatLog() {
  const log = document.getElementById('chat-log');
  if (log) log.scrollTop = log.scrollHeight;
}

/**
 * How a private message is labelled: "Gerion → DM", plus a lock.
 *
 * The server has already decided this entry may be read here, so there is no
 * hiding to do — only making it unmistakable that it was not sent to the room.
 */
function _pmHeaderSuffix(e) {
  if (!e.to) return '';
  const who = e.toName || (e.to === 'dm' ? 'DM' : 'someone');
  return `<span style="font-size:calc(12px * var(--fs, 1));color:var(--arc);font-weight:normal"> 🔒 → ${esc(who)}</span>`;
}

// ── HTML chat messages: what may survive ─────────────────────────────────────
//
// Some messages are posted as HTML (spell cards, group rolls). Until v235 their
// body went into innerHTML exactly as received, and POST /api/chat needed no
// login — so anyone who could reach the server could post
// '<img src=x onerror=…>' and run script in every open tab, the DM's included,
// where the session token sits in sessionStorage. The spell notes inside a card
// come from the character sheet, which its player controls, so even a logged-in
// sender's HTML is not trusted.
//
// Every HTML body now passes through sanitizeChatHtml(): an allowlist of
// formatting tags and attributes, everything else unwrapped to its text or
// dropped with its contents. It runs at RENDER time, so entries already stored
// in the history are made harmless too. SVG is deliberately not allowed — it is
// the classic way past a sanitiser — so spell links lose their two small icons.

const CHAT_HTML_TAGS = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'BR', 'P', 'DIV', 'SPAN',
  'UL', 'OL', 'LI', 'SMALL', 'SUP', 'SUB', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'THEAD',
  'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'BLOCKQUOTE', 'CODE', 'PRE', 'HR']);
// Removed together with everything inside them; any other unknown tag is
// replaced by its (cleaned) children.
const CHAT_HTML_DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'FRAME', 'OBJECT', 'EMBED', 'TEMPLATE',
  'NOSCRIPT', 'SVG', 'MATH', 'TITLE', 'TEXTAREA', 'SELECT', 'OPTION', 'FORM', 'INPUT', 'BUTTON',
  'LINK', 'META', 'BASE', 'AUDIO', 'VIDEO', 'SOURCE', 'IMG', 'PICTURE', 'CANVAS', 'XMP', 'PLAINTEXT']);

/**
 * The value an attribute may keep, or null to remove it. Pure, so it can be
 * tested without a browser (tests/unit/chat-html.test.js).
 */
function chatHtmlAttr(tag, name, value) {
  const n = String(name).toLowerCase();
  const v = String(value ?? '');
  if (n === 'class' || n === 'title') return v;
  if (n === 'style') {
    // Inline layout and colour only. url() fetches, and the rest are the old
    // ways CSS could reach script.
    return /url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:|-moz-binding/i.test(v) ? null : v;
  }
  if ((n === 'colspan' || n === 'rowspan') && /^\d{1,3}$/.test(v)) return v;
  if (tag === 'A' && n === 'href') {
    const h = v.trim();
    // http(s), mailto, an in-page anchor or a same-site path — never javascript:,
    // data: or a protocol-relative '//elsewhere'.
    return /^(https?:|mailto:|#|\/(?!\/))/i.test(h) ? h : null;
  }
  if (tag === 'A' && n === 'target') return v === '_blank' ? '_blank' : null;
  return null;
}

/** An HTML message body with only safe formatting left. */
function sanitizeChatHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
  // DOMParser builds an inert document: nothing in it runs while it is cleaned.
  (function clean(parent) {
    for (const node of [...parent.childNodes]) {
      if (node.nodeType === 3) continue;                          // text
      if (node.nodeType !== 1) { node.remove(); continue; }       // comments etc.
      const tag = node.tagName.toUpperCase();
      if (CHAT_HTML_DROP.has(tag)) { node.remove(); continue; }
      clean(node);
      if (!CHAT_HTML_TAGS.has(tag)) { node.replaceWith(...node.childNodes); continue; }
      for (const attr of [...node.attributes]) {
        const keep = chatHtmlAttr(tag, attr.name, attr.value);
        if (keep === null) node.removeAttribute(attr.name);
        else if (keep !== attr.value) node.setAttribute(attr.name, keep);
      }
      if (tag === 'A' && node.getAttribute('target') === '_blank') node.setAttribute('rel', 'noopener noreferrer');
    }
  })(doc.body);
  return doc.body.innerHTML;
}

function appendChatEntry(e) {
  if (e.dmOnly && (typeof isDM !== 'function' || !isDM())) return;
  const log = document.getElementById('chat-log');
  if (!log) return;
  // One entry, once. A private message can arrive twice — the sender gets it back
  // from its own POST and again on the 'chat-pm' knock.
  if (e.id && log.querySelector(`[data-entry-id="${CSS.escape(String(e.id))}"]`)) return;
  const rawTs = e.timestamp || '';
  const dt = rawTs ? new Date(rawTs + (rawTs.endsWith('Z') ? '' : 'Z')) : new Date();
  const time = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const div = document.createElement('div');

  if (e.id) div.dataset.entryId = e.id;

  if (e.type === 'text') {
    div.className = 'chat-entry chat-text';
    if (e.to) {
      // Inline rather than a class: five pages render chat and they do not share
      // a stylesheet.
      div.style.borderLeft = '2px solid var(--arc)';
      div.style.paddingLeft = '6px';
    }
    // Item 9: messages flagged html:true (e.g. spell descriptions with tool links)
    // render their body as raw HTML; all other text is escaped as before.
    // Both paths preserve line breaks: the escaped path via pre-wrap, the html
    // path by turning newlines in the message into <br> (the body is built as
    // single-line concatenated HTML, so the only newlines are content ones).
    const body = e.html
      ? `<div class="chat-html" data-xl-auto style="word-break:break-word;line-height:1.45">${sanitizeChatHtml(String(e.message || '').replace(/\n/g, '<br>'))}</div>`
      : `<div data-xl-auto style="word-break:break-word;white-space:pre-wrap">${esc(e.message || '')}</div>`;
    div.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:calc(2px*var(--fs, 1))">
      <span class="ce-sender">${esc(e.sender || '?')}${_pmHeaderSuffix(e)}</span>
      <span style="color:var(--ash);font-size:calc(12px * var(--fs, 1))">${time}</span>
    </div>${body}`;
    log.appendChild(div);
    return;
  }

  if (e.type === 'spell') {
    div.className = 'chat-entry chat-spell';
    div.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:calc(2px*var(--fs, 1))">
      <span class="ce-sender">${esc(e.sender || '?')}</span>
      <span style="color:var(--ash);font-size:calc(12px * var(--fs, 1))">${time}</span>
    </div>${chatSpellCardHTML(e)}`;
    log.appendChild(div);
    return;
  }

  if (e.type === 'media') {
    // Server-built, but escaped like any other value that meets markup.
    const url = `/api/shared-media/${encodeURIComponent(e.mediaId)}`;
    let mediaEl = '';
    if (e.mimeType && e.mimeType.startsWith('image/')) {
      const displayUrl = e.mediumUrl || url;
      mediaEl = `<img loading="lazy" src="${esc(displayUrl)}" style="max-width:100%;max-height:calc(200px*var(--fs, 1));width:auto;object-fit:contain;border-radius:calc(4px*var(--fs, 1));margin-top:calc(4px*var(--fs, 1));display:block;cursor:pointer" onclick="lightboxOpen('${escJs(url)}','${escJs(e.mimeType || '')}')">`;
    } else if (e.mimeType && e.mimeType.startsWith('video/')) {
      mediaEl = `<div style="position:relative;max-width:100%;cursor:pointer;overflow:hidden;background:#000;border-radius:calc(4px*var(--fs, 1));margin-top:calc(4px*var(--fs, 1));display:inline-block" onclick="lightboxOpen('${escJs(url)}','${escJs(e.mimeType || '')}')"><video src="${esc(url)}" preload="metadata" muted playsinline style="max-width:100%;max-height:calc(200px*var(--fs, 1));display:block;pointer-events:none"></video><div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:calc(28px * var(--fs, 1));text-shadow:0 2px 8px #000;pointer-events:none">&#9654;</div></div>`;
    } else if (e.mimeType && e.mimeType.startsWith('audio/')) {
      mediaEl = `<audio src="${esc(url)}" controls style="max-width:100%;margin-top:calc(6px*var(--fs, 1));display:block"></audio>`;
    } else {
      mediaEl = `<a href="${esc(url)}" target="_blank" style="display:inline-block;margin-top:calc(6px*var(--fs, 1));padding:calc(4px*var(--fs, 1)) calc(8px*var(--fs, 1));background:var(--slate-hi);border-radius:calc(4px*var(--fs, 1));color:var(--bone);font-size:calc(13px * var(--fs, 1))"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-paperclip"></use></svg> Open file</a>`;
    }
    const cap = e.caption ? `<div style="font-size:calc(12px * var(--fs, 1));color:var(--ash);margin-top:calc(4px*var(--fs, 1))">${esc(e.caption)}</div>` : '';
    div.className = 'chat-entry';
    div.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:calc(4px*var(--fs, 1))">
      <span class="ce-sender">${esc(e.sender || 'DM')} <span style="font-size:calc(12px * var(--fs, 1));color:var(--ash);font-weight:normal">media</span></span>
      <span style="color:var(--ash);font-size:calc(12px * var(--fs, 1))">${time}</span>
    </div>${mediaEl}${cap}`;
    log.appendChild(div);
    return;
  }

  const isNat20 = e.dice && e.dice.match(/d20$/) && e.results && e.results.length === 1 && e.results[0] === 20;
  const isNat1  = e.dice && e.dice.match(/d20$/) && e.results && e.results.length === 1 && e.results[0] === 1;
  const cls = isNat20 ? ' nat20' : isNat1 ? ' nat1' : '';
  const modStr = e.modifier ? (e.modifier > 0 ? `+${e.modifier}` : `${e.modifier}`) : '';
  const multiStr = e.results && e.results.length > 1
    ? ` <span style="font-size:calc(12px * var(--fs, 1));color:var(--ash)">[${e.results.join(', ')}]</span>` : '';
  const labelStr = e.label ? ` — ${esc(e.label)}` : '';
  const natStr = isNat20 ? ' <span style="color:var(--verdigris)"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-star"></use></svg> NAT 20!</span>'
               : isNat1  ? ' <span style="color:var(--blood)"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-skull"></use></svg> NAT 1</span>' : '';
  const descStr = e.description
    ? `<div data-xl-auto style="font-size:calc(12px * var(--fs, 1));color:var(--ash);margin-top:calc(3px*var(--fs, 1));font-style:italic;line-height:1.4;white-space:pre-wrap">${esc(e.description)}</div>`
    : '';
  const partsStr = chatDamageParts(e);
  div.className = `chat-entry${cls}`;
  div.innerHTML = `<div style="display:flex;justify-content:space-between;margin-bottom:calc(2px*var(--fs, 1))">
    <span class="ce-sender">${esc(e.sender || '?')}</span>
    <span style="color:var(--ash);font-size:calc(12px * var(--fs, 1))">${time}</span>
  </div>
  ${partsStr ? '' : `<span style="color:var(--ash);font-size:calc(13px * var(--fs, 1))">${esc(e.dice || '')}${modStr}${labelStr}</span>${multiStr}`}
  ${partsStr}
  <div class="ce-total" style="color:${isNat20 ? 'var(--verdigris)' : isNat1 ? 'var(--blood)' : 'var(--bone)'}">${e.total}${natStr}</div>${descStr}`;
  log.appendChild(div);
}

// ── Spell cards (POST /api/characters/:id/cast) ──────────────────────────────
// The server builds the card; every value is still escaped here, and the
// description (built escaped by spell-data.js) goes through sanitizeChatHtml.
// The Attack and Damage buttons work for the caster and the DM, on pages that
// can roll (the table, the sheet, the console); everyone else sees the text.
const _chatSpellCards = Object.create(null);

/** Who is looking: { dm, charId } from whatever this page knows. */
function _chatViewer() {
  let dm = false, charId = '';
  try { dm = (typeof isDM === 'function' && isDM()) || (typeof indexIsDM === 'function' && indexIsDM()); } catch {}
  try { charId = (typeof indexCharId === 'function' && indexCharId()) || (typeof sessionCharId !== 'undefined' && sessionCharId) || ''; } catch {}
  return { dm: !!dm, charId: String(charId || '') };
}

function _chatCanRollSpell(e) {
  const v = _chatViewer();
  const canRoll = typeof qroll === 'function' || typeof startRoll === 'function' || typeof sQrollRoll === 'function';
  return canRoll && (v.dm || (!!v.charId && v.charId === String(e.charId || '')));
}

function _chatSigned(v) {
  const t = String(v ?? '').trim();
  if (!t) return '+0';
  return /^[+-]/.test(t) ? t : '+' + t;
}

function chatSpellCardHTML(e) {
  const sp = e.spell || {};
  if (e.id) _chatSpellCards[e.id] = e;
  const lvl = sp.level ? `Level ${parseInt(sp.level, 10) || 0}${sp.school ? ' ' + String(sp.school).toLowerCase() : ''}` : `${sp.school || ''} cantrip`.trim();
  const how = sp.mode === 'ritual' ? 'as a ritual'
    : sp.mode === 'free' ? 'without a slot'
    : sp.mode === 'pact' ? `with a pact slot (level ${parseInt(sp.castLevel, 10) || 0})`
    : (sp.castLevel > sp.level ? `at level ${parseInt(sp.castLevel, 10) || 0}` : '');
  const meta = [sp.castText, sp.range, (sp.conc ? 'Concentration, ' : '') + (sp.duration || ''), sp.components]
    .filter(x => x && String(x).trim()).map(esc).join(' · ');
  const can = _chatCanRollSpell(e);
  const id = escJs(e.id || '');
  const btn = (kind, text) => can
    ? `<button type="button" class="cs-btn" onclick="spellCardRoll('${id}','${kind}')">${text}</button>`
    : `<span class="cs-fact">${text}</span>`;
  const fx = [];
  if (e.attack) fx.push(btn('attack', `${e.attack === 'melee' ? 'Melee' : 'Ranged'} attack ${esc(_chatSigned(e.attackBonus))}${e.advantage ? ' (advantage)' : ''}`));
  if (e.save) fx.push(`<span class="cs-fact">DC ${esc(e.saveDc || '?')} ${esc(e.save)} save</span>`);
  if (e.damage) fx.push(btn('damage', `${e.healing ? 'Heal' : 'Damage'} ${esc(e.damage)}${e.damageType && !e.healing ? ' ' + esc(e.damageType) : ''}`));
  const desc = e.desc ? `<details class="cs-desc"><summary>Description</summary><div class="chat-html" data-xl>${sanitizeChatHtml(e.desc)}</div></details>` : '';
  return `<div class="cs-card">
    <div class="cs-title"><span class="cs-name"${sp.name ? ' data-lk="spell" translate="no"' : ''}>${esc(sp.name || 'A spell')}</span> <span class="cs-lvl">${esc(lvl)}${how ? ' · ' + esc(how) : ''}</span></div>
    ${meta ? `<div class="cs-meta">${meta}</div>` : ''}
    ${e.innate || e.innateStarted ? `<div class="cs-meta">Innate Sorcery${e.innateStarted ? ' started (Bonus Action' + (e.innateStarted === 'points' ? ', 2 sorcery points' : '') + ')' : ' active'}${e.innate ? ': +1 spell save DC, advantage on spell attacks' : ''}</div>` : ''}
    ${Array.isArray(e.metamagic) && e.metamagic.length ? `<div class="cs-meta">Metamagic: ${e.metamagic.map(esc).join(', ')}${e.points ? ` (${parseInt(e.points, 10) || 0} sorcery point${e.points == 1 ? '' : 's'})` : ''}</div>` : ''}
    ${fx.length ? `<div class="cs-fx">${fx.join('')}</div>` : ''}
    ${desc}
  </div>`;
}

/** An Attack or Damage button on a spell card: rolls through this page's own dice. */
function spellCardRoll(id, kind) {
  const e = _chatSpellCards[id];
  if (!e) return;
  const name = (e.spell && e.spell.name) || 'Spell';
  if (kind === 'attack') {
    const bonus = _chatSigned(e.attackBonus);
    const label = `${name} (Spell Attack)`;
    // Innate Sorcery (v405): the attack has advantage. Each page's roller is
    // told so for this one roll (disadvantage already chosen cancels it out).
    if (e.advantage) {
      if (typeof qroll === 'function' && typeof diceMode !== 'undefined') {
        const was = diceMode;
        diceMode = was === 'dis' ? 'norm' : 'adv';
        try { qroll(label, bonus); } finally { diceMode = was; }
        return;
      }
      if (typeof startRoll === 'function' && typeof confirmRoll === 'function') { startRoll(label, bonus); return confirmRoll('adv'); }
      if (typeof sQrollRoll === 'function' && typeof sRollMode !== 'undefined') {
        const was = sRollMode;
        sRollMode = was === 'dis' ? 'norm' : 'adv';
        try { sQrollRoll(label, bonus); } finally { sRollMode = was; }
        return;
      }
    }
    if (typeof qroll === 'function') return qroll(label, bonus);
    if (typeof startRoll === 'function') return startRoll(label, bonus);
    if (typeof sQrollRoll === 'function') return sQrollRoll(label, bonus);
    return;
  }
  if (kind === 'damage' && e.damage) {
    const expr = e.damageType && !e.healing ? `${e.damage} ${e.damageType.split('/')[0]}` : e.damage;
    const label = `${name} ${e.healing ? 'Healing' : 'Damage'}`;
    if (typeof rollDamageStr === 'function') return rollDamageStr(label, expr);
    if (typeof rollDamage === 'function') return rollDamage(label, expr);
    if (typeof sRollDamageStr === 'function') return sRollDamageStr(label, e.damage);
  }
}

/**
 * The per-type breakdown of a typed damage roll, e.g.
 *   1d6+3 piercing   7
 *   2d8    fire     10
 * Returns '' for an ordinary roll (and for any entry logged before typed damage
 * existed), in which case the caller keeps the original single-line layout.
 */
function chatDamageParts(e) {
  if (!Array.isArray(e.parts) || !e.parts.length) return '';
  const label = e.label ? `<div class="ce-dmg-label">${esc(e.label)}</div>` : '';
  const rows = e.parts.map(p => {
    const rolls = Array.isArray(p.results) && p.results.length
      ? ` <span class="ce-dmg-rolls">[${p.results.join(', ')}]</span>` : '';
    return `<div class="ce-dmg-row">`
      + `<span class="ce-dmg-dice">${esc(p.dice || '')}${rolls}</span>`
      + `<span class="ce-dmg-type">${esc(p.type || 'generic')}</span>`
      + `<span class="ce-dmg-val">${p.total}</span>`
      + `</div>`;
  }).join('');
  return `${label}<div class="ce-dmg-parts">${rows}</div>`;
}
