// Written by Irmak Hakman — 2026-12-12 04:19
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Chat image upload ─────────────────────────────────────────────────────────
function _setChatUploading(thumbObjectUrl) {
  const bar   = document.getElementById('chat-upload-bar');
  const thumb = document.getElementById('chat-upload-thumb');
  const input = document.getElementById('chat-input');
  const send  = document.getElementById('chat-send-btn');
  const label = document.getElementById('chat-img-label');
  if (thumb && thumbObjectUrl) { thumb.src = thumbObjectUrl; thumb.style.display = ''; }
  if (bar)   bar.style.display = '';
  if (input) input.disabled = true;
  if (send)  send.disabled  = true;
  if (label) { label.style.opacity = '0.4'; label.style.pointerEvents = 'none'; }
}

function _clearChatUploading(thumbObjectUrl) {
  const bar   = document.getElementById('chat-upload-bar');
  const thumb = document.getElementById('chat-upload-thumb');
  const input = document.getElementById('chat-input');
  const send  = document.getElementById('chat-send-btn');
  const label = document.getElementById('chat-img-label');
  const fileInput = document.getElementById('chat-img-input');
  if (bar)   bar.style.display = 'none';
  if (thumb) { thumb.src = ''; }
  if (input) input.disabled = false;
  if (send)  send.disabled  = false;
  if (label) { label.style.opacity = ''; label.style.pointerEvents = ''; }
  if (fileInput) fileInput.value = '';
  if (thumbObjectUrl) URL.revokeObjectURL(thumbObjectUrl);
}

// Item 10: when the DM sends an image it is "revealed" as a central modal on every
// client instead of posted inline. Players' images still post inline to chat.
async function uploadChatImage(file, reveal = (typeof isDM === 'function' && isDM())) {
  if (!file || !file.type.startsWith('image/')) return;
  if (file.size > 10 * 1024 * 1024) { alertDialog('The largest size is 10 MB.', { title: 'Image too large' }); return; }
  const thumbUrl = URL.createObjectURL(file);
  _setChatUploading(thumbUrl);
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    // Always send our own credential. Before v233 only the DM's reveal sent one,
    // so a player's inline image went up with no session at all — which the
    // endpoint now refuses. authHeaders() picks the DM or character token for us.
    const headers = authHeaders();
    const res = await fetch('/api/chat/image', {
      method: 'POST',
      headers,
      body: JSON.stringify({ dataUrl, sender: getChatSender(), reveal: !!reveal })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alertDialog(String(err.error || res.status), { title: 'Image not sent' });
    }
  } catch { alertDialog('Check the connection and try again.', { title: 'Image not sent' }); }
  finally { _clearChatUploading(thumbUrl); }
}

function handleChatImageFile(file) {
  if (file) uploadChatImage(file);
}

// ── DM image reveal modal (item 10) ───────────────────────────────────────────
let _imgRevealPos = { x: 0, y: 0 };

function _applyImageRevealPos() {
  const card = document.getElementById('image-reveal-card');
  if (card) card.style.transform = `translate(${_imgRevealPos.x}px, ${_imgRevealPos.y}px)`;
}

function showImageRevealModal(url) {
  if (!url) return;
  const modal = document.getElementById('image-reveal-modal');
  const img   = document.getElementById('image-reveal-img');
  if (!modal || !img) return;
  _imgRevealPos = { x: 0, y: 0 };
  _applyImageRevealPos();
  img.src = url;
  modal.style.display = 'flex';
}
function closeImageRevealModal() {
  const modal = document.getElementById('image-reveal-modal');
  const img   = document.getElementById('image-reveal-img');
  if (modal) modal.style.display = 'none';
  if (img) img.src = '';
}

// Drag the revealed media card around the screen (purely local — never broadcast)
function startImageRevealDrag(e) {
  if (e.target.closest('button')) return; // don't drag when clicking the ✕
  e.preventDefault();
  const card = document.getElementById('image-reveal-card');
  if (!card) return;
  const touch = e.touches ? e.touches[0] : e;
  const startX = touch.clientX, startY = touch.clientY;
  const origX = _imgRevealPos.x, origY = _imgRevealPos.y;
  card.style.cursor = 'grabbing';
  const move = ev => {
    const t = ev.touches ? ev.touches[0] : ev;
    _imgRevealPos.x = origX + (t.clientX - startX);
    _imgRevealPos.y = origY + (t.clientY - startY);
    _applyImageRevealPos();
  };
  const up = () => {
    card.style.cursor = 'grab';
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    window.removeEventListener('touchmove', move);
    window.removeEventListener('touchend', up);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  window.addEventListener('touchmove', move, { passive: false });
  window.addEventListener('touchend', up);
}

function initChatDragDrop() {
  const bar = document.getElementById('chat-bar');
  if (!bar) return;
  let dragCounter = 0;
  bar.addEventListener('dragenter', e => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragCounter++;
    bar.classList.add('chat-drop-over');
  });
  bar.addEventListener('dragleave', () => {
    dragCounter--;
    if (dragCounter <= 0) { dragCounter = 0; bar.classList.remove('chat-drop-over'); }
  });
  bar.addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  bar.addEventListener('drop', e => {
    e.preventDefault();
    dragCounter = 0;
    bar.classList.remove('chat-drop-over');
    const file = e.dataTransfer.files[0];
    if (file) uploadChatImage(file);
  });
}

// ── Chat panel ────────────────────────────────────────────────────────────────
// The toolbar hides the same way the chat collapses: a thin strip stays in its
// place to bring it back. Remembered in this browser, like the panel widths.
function toolbarToggle(show) {
  document.body.classList.toggle('toolbar-hidden', !show);
  try { localStorage.setItem('tbl_toolbarHidden', show ? '0' : '1'); } catch {}
  // Anything sized to the map area re-measures on resize.
  try { window.dispatchEvent(new Event('resize')); } catch {}
  document.getElementById(show ? 'btn-toolbar-hide' : 'toolbar-strip')?.focus();
}
// Only on the map screen: the console loads this file too and has no strip.
try {
  if (document.getElementById('toolbar-strip') && localStorage.getItem('tbl_toolbarHidden') === '1')
    document.body.classList.add('toolbar-hidden');
} catch {}

// The left panel collapses to a strip from its Initiative header, the same way.
// Hiding it from the View menu (toggleLeftPanel) is separate and hides it all.
// `auto` is the panel folding or opening by itself (leftPanelAuto): it neither
// moves the keyboard focus nor changes the remembered choice.
function leftPanelCollapse(collapse, auto) {
  if (!document.getElementById('left-strip')) return;
  if (document.body.classList.contains('lp-collapsed') === collapse) return;
  document.body.classList.toggle('lp-collapsed', collapse);
  document.getElementById('init-hdr')?.setAttribute('aria-expanded', String(!collapse));
  // The View menu's left-panel button says Hide or Show to match.
  if (typeof _setPanelToggleIcon === 'function')
    _setPanelToggleIcon(document.getElementById('btn-leftpanel-toggle'), { open: !collapse, side: 'left' });
  try { window.dispatchEvent(new Event('resize')); } catch {}
  if (auto) return;
  try { localStorage.setItem('tbl_lpCollapsed', collapse ? '1' : '0'); } catch {}
  document.getElementById(collapse ? 'left-strip' : 'init-hdr')?.focus();
}

// Called with the number of initiative entries this viewer can see, each time
// the tracker is drawn. With none the panel folds to its strip; the first roll
// opens it, and emptying the tracker folds it again. In between, the viewer's
// own opening and folding stand.
let _lpInitCount = null;
function leftPanelAuto(n) {
  const prev = _lpInitCount;
  _lpInitCount = n;
  if (n === 0 && (prev === null || prev > 0)) leftPanelCollapse(true, true);
  else if (n > 0 && prev === 0) leftPanelCollapse(false, true);
}
(function () {
  if (!document.getElementById('left-strip')) return;   // the console loads this file too
  try { if (localStorage.getItem('tbl_lpCollapsed') === '1') document.body.classList.add('lp-collapsed'); } catch {}
  // The View menu button starts as "Hide"; once every script is in, match it
  // to how the panel actually starts.
  document.addEventListener('DOMContentLoaded', () => {
    const folded = document.body.classList.contains('lp-collapsed');
    document.getElementById('init-hdr')?.setAttribute('aria-expanded', String(!folded));
    if (typeof _setPanelToggleIcon === 'function')
      _setPanelToggleIcon(document.getElementById('btn-leftpanel-toggle'), { open: !folded, side: 'left' });
  });
  // The strip repeats the initiative "!" so it is not missed while collapsed.
  const badge = document.getElementById('init-badge'), copy = document.getElementById('left-strip-badge');
  if (badge && copy) new MutationObserver(() => { copy.style.display = badge.style.display; })
    .observe(badge, { attributes: true, attributeFilter: ['style'] });
  // Bulk edit lives in this panel: shift-clicking tokens opens it again.
  const bulk = document.getElementById('lp-bulk-section');
  if (bulk) new MutationObserver(() => {
    if (bulk.style.display !== 'none' && document.body.classList.contains('lp-collapsed')) leftPanelCollapse(false);
  }).observe(bulk, { attributes: true, attributeFilter: ['style'] });
})();

// The right panel folds the same way. `auto` = it opened or folded by itself (a
// token selected or deselected): no keyboard focus move.
function rightPanelFold(fold, auto) {
  const sp = document.getElementById('side-panel');
  if (!sp || !document.getElementById('right-strip')) return;
  sp.style.display = '';
  sp.classList.add('rp-open');   // the modern theme's width; folding is rp-collapsed now
  if (document.body.classList.contains('rp-collapsed') !== fold) {
    document.body.classList.toggle('rp-collapsed', fold);
    chatDockSync();
    try { window.dispatchEvent(new Event('resize')); } catch {}
  }
  document.getElementById('rp-hdr')?.setAttribute('aria-expanded', String(!fold));
  if (typeof _setPanelToggleIcon === 'function')
    _setPanelToggleIcon(document.getElementById('btn-sidepanel-toggle'), { open: !fold, side: 'right' });
  if (!auto) document.getElementById(fold ? 'right-strip' : 'rp-hdr')?.focus();
}
// The Details header: folds the panel, and opens it again when only its header
// is showing above the chat.
function rightPanelHdr() {
  if (document.body.classList.contains('rp-collapsed')) rightPanelOpen(); else rightPanelFold(true);
}

// ── Where the chat sits (v409) ───────────────────────────────────────────────
// On a computer the chat shares the right column with Details, so the map keeps
// its full height. Selecting or deselecting a token folds Details only: the chat
// opens and closes by hand (chatToggle). With both closed the column becomes a
// strip with a button for each. "Chat at the bottom" in the View menu, a window
// under 1000px and a phone keep it along the bottom.
const CHAT_RIGHT_MIN = 1000;
function chatAtBottomPref() { try { return localStorage.getItem('tbl_chatPos') === 'bottom'; } catch { return false; } }
function chatDockSync() {
  const col = document.getElementById('right-col');
  if (!col) return;                       // the console loads this file too
  const b = document.body.classList;
  const popped = id => typeof isPoppedOut === 'function' && isPoppedOut(id);
  const right = !chatAtBottomPref() && !b.contains('tbl-phone') && window.innerWidth >= CHAT_RIGHT_MIN;
  const bar = document.getElementById('chat-bar');
  // A popped-out chat is in its own window; it is put in place when it docks.
  if (bar && !popped('chat-bar') && (bar.parentNode === col) !== right) {
    if (right) col.appendChild(bar); else document.getElementById('table-wrap').after(bar);
    scrollChatLog();
  }
  // Reading the newest message? Then keep it in view as the chat changes height.
  const log = document.getElementById('chat-log');
  const atEnd = !!log && log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const rpAway = popped('side-panel'), chatAway = popped('chat-bar');
  const rpShown = !rpAway && !b.contains('rp-collapsed'), chatShown = !chatAway && chatOpen;
  b.toggle('chat-right', right);
  b.toggle('chat-shut', right && !chatOpen);
  b.toggle('rp-away', right && rpAway);
  b.toggle('chat-away', right && chatAway);
  b.toggle('rc-none', right && !rpShown && !chatShown);
  b.toggle('rc-chat-only', right && !rpShown && chatShown);
  document.getElementById('chat-bar-hdr')?.setAttribute('aria-expanded', String(chatOpen));
  if (right && chatShown && atEnd) scrollChatLog();
}
function chatSetAtBottom(on) {
  try { localStorage.setItem('tbl_chatPos', on ? 'bottom' : 'right'); } catch {}
  chatDockSync();
  try { window.dispatchEvent(new Event('resize')); } catch {}
}
if (document.getElementById('right-col')) {
  document.addEventListener('DOMContentLoaded', chatDockSync);
  window.addEventListener('resize', chatDockSync);          // also sent by pop-outs and the phone layout
  window.addEventListener('popout-docked', chatDockSync);
}
// Opened by hand (the strip, the View menu): a player always gets their own
// sheet - this replaced the toolbar's "My sheet" button.
function rightPanelOpen() {
  rightPanelFold(false);
  if (typeof isCharSession === 'function' && isCharSession() && typeof loadOwnCharacterSheet === 'function')
    loadOwnCharacterSheet();
}
// Folded until something opens it, as the panel used to be hidden until then.
if (document.getElementById('right-strip')) {
  document.body.classList.add('rp-collapsed');
  document.addEventListener('DOMContentLoaded', () => rightPanelFold(true, true));
}

function chatToggle() {
  const body = document.getElementById('chat-body-wrap');
  const chev = document.getElementById('chat-chevron');
  if (!body) return;
  chatOpen = !chatOpen;
  body.classList.toggle('open', chatOpen);
  if (chev) chev.textContent = chatOpen ? '▼' : '▲';
  chatDockSync();
  // In the right column the map area changes width with it.
  if (document.body.classList.contains('chat-right')) { try { window.dispatchEvent(new Event('resize')); } catch {} }
  if (chatOpen) {
    chatUnread = 0;
    updateChatBadge();
    scrollChatLog();
  }
}

function updateChatBadge() {
  for (const id of ['chat-badge', 'chat-strip-badge']) {
    const badge = document.getElementById(id);
    if (!badge) continue;
    if (chatUnread > 0) {
      badge.style.display = '';
      badge.textContent = chatUnread > 9 ? '9+' : String(chatUnread);
    } else {
      badge.style.display = 'none';
    }
  }
}

// ── Dice roll helpers ─────────────────────────────────────────────────────────
function getActiveCharLinkedId() {
  const activeTokId = getActiveTurnTokenId() || selectedTokenId;
  const tok = tokens.find(t => t.id === activeTokId);
  if (!tok || tok.type === 'monster') return null;
  return tok.linkedId || null;
}

// Every write below carries this tab's login (authHeaders(), table-auth.js):
// the roll history, the 3D dice and the chat all refuse a stranger since v240.
function _pushRollToChar(charId, entry) {
  if (!charId) return;
  fetch(`/api/characters/${charId}/roll`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(entry)
  }).catch(() => {});
}

// `groups` (optional) carries a multi-type damage roll so every other client
// replays the same grouped overlay. sides/dieResults stay populated from the
// first group, so a client that does not understand groups still animates.
/**
 * Is this roll the DM's, for a token hidden from players? Then it is DM-only
 * everywhere: chat, bell, pop-up and the 3D dice. The token is the one whose
 * panel the roll came from (or the selected one, for a chat /r roll), so a
 * hidden monster's attack, damage, save or check never reaches a player.
 */
function rollIsSecret() {
  if (typeof isDM !== 'function' || !isDM()) return false;
  const id = _sideQrollTokenId || selectedTokenId;
  const tok = id ? tokens.find(t => t.id === id) : null;
  return !!(tok && tok.visible === false);
}

function _broadcastDiceRoll(rollId, sides, dieResults, modifier, total, label, duration, usedIdx = -1, groups = null) {
  fetch('/api/dice/broadcast', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ rollId, sides, dieResults: Array.isArray(dieResults) ? dieResults : [dieResults], modifier, total, label, duration, usedIdx, ...(groups ? { groups } : {}), sender: getChatSender(), ...(rollIsSecret() ? { dmOnly: true } : {}) })
  }).catch(() => {});
}

async function postToChat(payload) {
  try {
    await fetch('/api/chat', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ ...payload, type: 'roll', ...(rollIsSecret() ? { dmOnly: true } : {}) })
    });
  } catch {}
}

function getChatSender() {
  // Players always post under their own character name, regardless of which token
  // is selected. The DM posts as the currently selected token on the table (its
  // side-panel name), falling back to "DM" when nothing is selected.
  if (isCharSession()) {
    if (sessionCharName) return sessionCharName;
    const ownTok = sessionCharId
      ? tokens.find(t => t.linkedId === String(sessionCharId) && t.type !== 'monster')
      : null;
    return ownTok?.name || 'Player';
  }
  if (isDM()) return qrollCharName || 'DM';
  return qrollCharName || 'Table';
}

// Shared "info card" poster — used by the player-action, monster-action, item,
// companion and spell "send to chat" features so they all format and break
// lines identically (chatCardHTML, js/lib/chat-cards.js).
// `text` is treated as plain text (escaped, newlines -> <br>); `html` is used
// as pre-formatted safe HTML (e.g. spell notes). Pass one of them.
function postChatInfoCard({ name, meta, text, html, lk, sender } = {}) {
  const body = chatCardHTML({ name, meta, text, html, lk });
  // The server keeps html:true only from a logged-in sender (v235), so the card
  // carries our credential; without it the card would arrive as escaped text.
  return fetch('/api/chat', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ sender: sender || getChatSender(), type: 'text', message: body, html: true,
      // A hidden monster's action (its Use button) stays with the DM.
      ...(rollIsSecret() ? { dmOnly: true } : {}) })
  }).catch(() => {});
}

async function sendChatInput() {
  const input = document.getElementById('chat-input');
  const text = (input?.value || '').trim();
  if (!text) return;
  input.value = '';
  const roll = parseDiceCommand(text);
  if (roll) {
    // Typed damage — "/dmg 1d6 fire" or "/r 1d6 piercing, 2d8 fire".
    if (roll.damage) {
      const dmg = rollDamageSpec(roll.damage);
      const lbl = roll.crit ? critLabel(roll.expr) : roll.expr;
      const duration = 1000 + Math.random() * 2000;
      const rollId = Math.random().toString(36).slice(2);
      const first = dmg.parts[0];
      _selfRollIds.add(rollId);
      _broadcastDiceRoll(rollId, first.sides || 6, first.rolls.length ? first.rolls : [first.total],
                         first.modifier, dmg.total, lbl, duration, -1, dmg.groups);
      await showDiceGroups(dmg.groups, dmg.total, lbl, duration);
      await postToChat({ sender: getChatSender(), ...dmgChatPayload(dmg, lbl) });
      _pushRollToChar(getActiveCharLinkedId(), { label: lbl, type: 'dmg', detail: dmg.detail, total: dmg.total, isCrit: false, isFail: false, isDamage: true, time: new Date().toISOString() });
      return;
    }
    const { count, sides, modifier, label } = roll;
    const results = Array.from({ length: count }, () => Math.ceil(Math.random() * sides));
    const total = results.reduce((s, r) => s + r, 0) + modifier;
    const duration = 1000 + Math.random() * 2000;
    const rollId = Math.random().toString(36).slice(2);
    const lbl = label || `${count}d${sides}`;
    _selfRollIds.add(rollId);
    _broadcastDiceRoll(rollId, sides, results, modifier, total, lbl, duration);
    await showDiceAnimation(sides, results, modifier, total, lbl, duration);
    await postToChat({ sender: getChatSender(), dice: `${count}d${sides}`, results, modifier, total, label: lbl });
    _pushRollToChar(getActiveCharLinkedId(), { label: lbl, type: 'norm', detail: `${count}d${sides}(${results.join(',')})${modifier !== 0 ? (modifier > 0 ? '+' : '') + modifier : ''}`, total, isCrit: false, isFail: false, isDamage: false, time: new Date().toISOString() });
    return;
  }
  // A recipient turns this into a private message. Either way the post carries
  // our login — the chat refuses a stranger since v240. Everyone is the default.
  const to = typeof chatPmTarget === 'function' ? chatPmTarget() : '';
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: to && typeof chatPmHeaders === 'function' ? chatPmHeaders() : authHeaders(),
      body: JSON.stringify({ sender: getChatSender(), type: 'text', message: text, ...(to ? { to } : {}) })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alertDialog(String(err.error || res.status), { title: 'Message not sent' });
      return;
    }
    // Back to Everyone, so nobody keeps whispering by accident.
    if (to && typeof resetChatRecipient === 'function') resetChatRecipient();
  } catch {}
}

async function quickRoll(sides) {
  const result   = Math.ceil(Math.random() * sides);
  const duration = 1000 + Math.random() * 2000;
  const rollId   = Math.random().toString(36).slice(2);
  _selfRollIds.add(rollId);
  _broadcastDiceRoll(rollId, sides, [result], 0, result, `d${sides}`, duration);
  await showDiceAnimation(sides, [result], 0, result, `d${sides}`, duration);
  await postToChat({ sender: getChatSender(), dice: `1d${sides}`, results: [result], modifier: 0, total: result, label: `d${sides}` });
  _pushRollToChar(getActiveCharLinkedId(), { label: `d${sides}`, type: 'norm', detail: `d${sides}(${result})`, total: result, isCrit: sides === 20 && result === 20, isFail: sides === 20 && result === 1, isDamage: false, time: new Date().toISOString() });
}

async function sendCustomRoll() {
  const count   = Math.max(1, Math.min(20, parseInt(document.getElementById('chat-count')?.value) || 1));
  const sides   = parseInt(document.getElementById('chat-sides')?.value) || 20;
  const mod     = parseInt(document.getElementById('chat-mod')?.value) || 0;
  const label   = document.getElementById('chat-label')?.value?.trim() || `${count}d${sides}`;
  const results = Array.from({ length: count }, () => Math.ceil(Math.random() * sides));
  const total   = results.reduce((s, r) => s + r, 0) + mod;
  const duration = 1000 + Math.random() * 2000;
  const rollId   = Math.random().toString(36).slice(2);
  _selfRollIds.add(rollId);
  _broadcastDiceRoll(rollId, sides, results, mod, total, label, duration);
  await showDiceAnimation(sides, results, mod, total, label, duration);
  await postToChat({ sender: getChatSender(), dice: `${count}d${sides}`, results, modifier: mod, total, label });
  _pushRollToChar(getActiveCharLinkedId(), { label, type: 'norm', detail: `${count}d${sides}(${results.join(',')})${mod !== 0 ? (mod > 0 ? '+' : '') + mod : ''}`, total, isCrit: false, isFail: false, isDamage: false, time: new Date().toISOString() });
}

// ── Dice Roller Modal ─────────────────────────────────────────────────────────
const DICE_ROLLER_TYPES = [4, 6, 8, 10, 12, 20, 100];

function openDiceRollerModal() {
  const tbody = document.getElementById('dice-roller-tbody');
  if (tbody && !tbody.hasChildNodes()) {
    tbody.innerHTML = DICE_ROLLER_TYPES.map(sides => {
      const cells = [1,2,3,4,5,6].map(n =>
        `<td style="padding:calc(2px*var(--fs, 1)) calc(3px*var(--fs, 1));text-align:center"><button class="btn sm" onclick="rollDiceModal(${n},${sides})" style="min-width:calc(28px*var(--fs, 1));font-size:calc(13px * var(--fs, 1))">${n}</button></td>`
      ).join('');
      return `<tr><td style="padding:calc(4px*var(--fs, 1)) calc(6px*var(--fs, 1));color:var(--bone);font-weight:bold;white-space:nowrap">d${sides}</td>${cells}</tr>`;
    }).join('');
  }
  document.getElementById('dice-roller-modal').style.display = 'flex';
}

function closeDiceRollerModal() {
  document.getElementById('dice-roller-modal').style.display = 'none';
}

async function rollDiceModal(count, sides) {
  const results  = Array.from({ length: count }, () => Math.ceil(Math.random() * sides));
  const total    = results.reduce((s, r) => s + r, 0);
  const label    = `${count}d${sides}`;
  const duration = 1000 + Math.random() * 2000;
  const rollId   = Math.random().toString(36).slice(2);
  _selfRollIds.add(rollId);
  _broadcastDiceRoll(rollId, sides, results, 0, total, label, duration);
  await showDiceAnimation(sides, results, 0, total, label, duration);
  await postToChat({ sender: getChatSender(), dice: label, results, modifier: 0, total, label });
  _pushRollToChar(getActiveCharLinkedId(), { label, type: 'norm', detail: `${label}(${results.join(',')})`, total, isCrit: false, isFail: false, isDamage: false, time: new Date().toISOString() });
}

async function diceRollerD20(type) {
  const mod   = parseInt(document.getElementById('dice-roller-mod')?.value) || 0;
  const label = document.getElementById('dice-roller-label')?.value?.trim() || 'd20 roll';
  const r1 = Math.ceil(Math.random() * 20);
  const r2 = Math.ceil(Math.random() * 20);
  const results = type === 'norm' ? [r1] : [r1, r2];
  const picked  = type === 'adv' ? Math.max(r1, r2) : type === 'dis' ? Math.min(r1, r2) : r1;
  const total   = picked + mod;
  const duration = 1000 + Math.random() * 2000;
  const rollId   = Math.random().toString(36).slice(2);
  _selfRollIds.add(rollId);
  _broadcastDiceRoll(rollId, 20, results, mod, total, label, duration);
  await showDiceAnimation(20, results, mod, total, label, duration);
  await postToChat({ sender: getChatSender(), dice: type === 'norm' ? '1d20' : '2d20', results, modifier: mod, total, label });
  _pushRollToChar(getActiveCharLinkedId(), { label, type, detail: `d20(${results.join(',')})${mod !== 0 ? (mod > 0 ? '+' : '') + mod : ''}`, total, isCrit: picked === 20, isFail: picked === 1, isDamage: false, time: new Date().toISOString() });
}
