// Written by Irmak Hakman — 2026-12-12 05:07
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Side panel Quick Roll ─────────────────────────────────────────────────────
let _sideCharId = null; // character ID currently displayed in the side panel
let _sideAllSpells = []; // the displayed char's spells, as spell objects (js/lib/spell-data.js)
let _sidePrepares = true; // whether that character prepares spells (sheet's "no preparing" box off)

const _ABILITY_LABELS = ['STR','DEX','CON','INT','WIS','CHA'];
const _ABILITY_KEYS   = ['str','dex','con','int','wis','cha'];

function _abilityModStr(score) {
  const n = parseInt(score);
  if (isNaN(n) || n === 0) return null;
  const mod = Math.floor((n - 10) / 2);
  return { score: n, mod: mod >= 0 ? '+' + mod : '' + mod };
}

function renderSideCharacter() {
  const d = qrollData || {};
  const initMod = (parseInt(d['init']) || 0) + (parseInt(d['init-bonus']) || 0);
  const initBonusStr = initMod >= 0 ? '+' + initMod : '' + initMod;

  // Equipped-item ability-check bonuses (saves/skills already baked into the
  // saved sk-*/save-* values this panel reads). Applied on top of the score mod.
  let _itemBonuses = null;
  try { _itemBonuses = aggregateItemBonuses(JSON.parse(d['_items'] || '[]')); } catch {}
  const abilities = _ABILITY_KEYS.map((k, i) => {
    const raw = d[k] || d[k + '-score'] || d[k + '-val'] || null;
    if (!raw) return null;
    const parsed = _abilityModStr(raw);
    if (!parsed) return null;
    const cb = _itemBonuses ? (_itemBonuses.checks[k] || 0) : 0;
    if (cb) {
      const n = (parseInt(String(parsed.mod).replace(/[^-\d]/g, '')) || 0) + cb;
      parsed.mod = (n >= 0 ? '+' : '') + n;
    }
    return { name: _ABILITY_LABELS[i], ...parsed };
  });

  const pb = d['prof-bonus'] || d['pb'] || d['proficiency'];
  const pp = d['passive-perception'] || d['pp'];
  const spDC = d['sp-dc'];

  // Spell slots (levels 1-9)
  const spellSlots = [];
  for (let i = 1; i <= 9; i++) {
    const total = parseInt(d['slot-' + i + '-total']) || 0;
    if (total > 0) spellSlots.push({ level: i, total, used: parseInt(d['slot-' + i + '-used']) || 0 });
  }

  // Spells, as objects (old sheets' arrays are converted). Keep the full list
  // for the Actions sections, which reference spells by their index in
  // _sideAllSpells; "ready" spells are what the character can cast now.
  _sideAllSpells = parseSpellList(d['_spells']);
  _sidePrepares = spellPrepares(d);
  const preparedSpells = _sideAllSpells.filter(s => spellIsReady(s, _sidePrepares));
  const canEdit = isDM() || isCharSession();
  let weapons = [];
  try { weapons = JSON.parse(d['_weapons'] || '[]'); } catch {}

  _sideSpells = preparedSpells;
  // Cast a Spell: the DM, or the player on their own character (the server
  // checks the same). Shown when the character has a spell ready to cast.
  const canCast = _sideMayCast() && preparedSpells.length > 0;
  const castBar = canCast
    ? `<div class="rp-cast-bar"><button type="button" class="spc-open" onclick="openTableSpellCast()">${_sideIcon('star')} Cast a Spell</button></div>`
    : '';
  // Slots are clickable for whoever may edit (table-utils.js).
  const resources = spellSlotsHTML(spellSlots, canEdit) + _sideClassPoolsHTML(d, canEdit);
  const spellsHtml = castBar + resources + _sideSpellListHTML();

  // ── Attack: weapons, then everything that takes an action, bonus action or
  // reaction. Weapons only: a spell's attack and damage are rolled from its
  // card in chat after Cast (v356).
  const weaponRows = weapons.filter(r => r && r[0]).map(r => {
    const [wName, wAtk, wDmg, wNote] = [r[0], r[1] || '+0', r[2] || '', r[3] || ''];
    const note = wNote ? `,'${escJs(wNote)}'` : '';
    return sideRow(esc(wName), esc([wDmg, wNote].filter(Boolean).join(' · ')),
      sideBtn(`Hit <span class="num">${esc(wAtk)}</span>`, `qroll('${escJs(wName)} Atk','${escJs(wAtk)}','${escJs(wDmg)}'${note})`, { title: `${wName}: roll to hit` })
      + (wDmg ? sideBtn('Damage', `rollDamageStr('${escJs(wName)} Dmg','${escJs(wDmg)}'${note})`, { title: `${wName}: ${wDmg}` }) : ''));
  }).join('');
  const restHtml = _sideRestHTML(d, canEdit, !!resources);
  const attackHtml = (weaponRows || `<div class="rp-tab-empty">No weapons on the sheet.</div>`)
    + _sideActionsHTML(d, canEdit) + (spellsHtml ? '' : restHtml);

  // ── Rolls: a check and a save per ability, initiative and skills ──
  const rollsHtml = sideAbilitiesHTML(abilities.map((a, i) => {
      const n = _ABILITY_LABELS[i], save = d[`save-${SAVE_KEYS[i]}`] || '+0';
      return { n, score: a && a.score, check: a && a.mod, checkClick: a ? `qroll('${n} Check','${escJs(a.mod)}')` : '',
               save, saveClick: `qroll('${escJs(SAVE_NAMES[i])} Save','${escJs(save)}')` };
    }))
    + sideRollsHTML([{ name: 'Initiative', val: initBonusStr, click: 'rollInitiativeFromPanel()' },
        ...SKILL_NAMES.map((name, i) => {
          const val = d[`sk-${i}`] || '+0';
          return { name, val, click: `qroll('${escJs(name)}','${escJs(val)}')` };
        })])
    + sideFactsHTML([['Passive Perception', pp], ['Spell save DC', spDC],
        ['Proficiency bonus', pb != null && !isNaN(parseInt(pb)) ? _sideSigned(parseInt(pb)) : pb]]);

  // ── Features (v400), with the companions of a character that has some ──
  const hasFeatures = typeof ftPaneHTML === 'function';
  let hasCompanions = false;
  try { hasCompanions = JSON.parse(d['_companions'] || '[]').length > 0; } catch {}
  const featuresHtml = (hasFeatures ? ftPaneHTML(d) : '')
    + (hasCompanions && typeof sideCompanionsPane === 'function'
      ? `<div class="rp-flat-hdr">Companions</div>` + sideCompanionsPane(d, _sideCharId || '', canEdit) : '');
  // The chips turn into links once the server has matched them.
  if (hasFeatures) setTimeout(() => ftFill(document.getElementById('rp-tab-features')?.querySelector('[data-ft-root]'), d), 0);

  return sidePanes([
    { key: 'attack', html: attackHtml },
    { key: 'spells', html: spellsHtml && spellsHtml + restHtml },
    { key: 'rolls', html: rollsHtml },
    { key: 'items', html: _buildSidePanelItems(d, canEdit) },
    { key: 'features', html: featuresHtml },
    // For a player their own handouts, for the DM the same character's plus
    // the controls to hand out and resolve.
    typeof renderSideHandoutsPane === 'function' && {
      key: 'handouts', html: renderSideHandoutsPane(_sideCharId),
      badge: typeof sideHandoutBadge === 'function' && _sideCharId ? sideHandoutBadge(_sideCharId) : 0,
    },
  ]);
}

/** Casting for the character in the panel: the DM, or its own player. */
function _sideMayCast() {
  return !!_sideCharId && (isDM() || (isCharSession() && _sideCharId === sessionCharId))
    && typeof openSpellCast === 'function';
}

// Every spell the character can cast now, by level.
function _sideSpellListHTML() {
  const byLevel = new Map();
  _sideAllSpells.forEach((s, idx) => {
    if (!s || !spellIsReady(s, _sidePrepares)) return;
    const lvl = parseInt(s.level) || 0;
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl).push(_renderSidePanelSpell(s, idx));
  });
  return [...byLevel.keys()].sort((a, b) => a - b).map(l =>
    `<div class="rp-flat-hdr">${l ? 'Level ' + l : 'Cantrips'}</div>${byLevel.get(l).join('')}`).join('');
}

// ── Spellbook filter ──────────────────────────────────────────────────────────
// Which spells the book shows. Kept while the panel moves from one character to
// the next; the search text is cleared when it does.
let _sideSpellFilter = 'prepared';
let _sideSpellQuery  = '';

function setSideSpellFilter(f) { _sideSpellFilter = f; _applySideSpellFilter(); }
function setSideSpellQuery(q)  { _sideSpellQuery = q;  _applySideSpellFilter(); }

// Show and hide rows in place rather than rebuilding the panel, so typing in
// the search box never loses the cursor.
function _applySideSpellFilter() {
  const root = document.getElementById('rp-sb');
  if (!root) return;
  let any = false;
  root.querySelectorAll('.rp-sb-group').forEach(group => {
    let shown = 0;
    group.querySelectorAll('.rp-sb-row').forEach(row => {
      const show = spellShown(_sideAllSpells[parseInt(row.dataset.idx)], _sideSpellFilter, _sideSpellQuery, _sidePrepares);
      row.style.display = show ? '' : 'none';
      if (show) shown++;
    });
    group.style.display = shown ? '' : 'none';
    const n = group.querySelector('.rp-sb-n');
    if (n) n.textContent = shown;
    if (shown) any = true;
  });
  root.querySelectorAll('.rp-sb-f').forEach(b => b.classList.toggle('on', b.dataset.f === _sideSpellFilter));
  const none = root.querySelector('.rp-sb-none');
  if (none) none.style.display = any ? 'none' : '';
}

function clickSpellSlotPip(level, pipIndex) {
  if (!qrollData || !_sideCharId) return;
  const totalKey = `slot-${level}-total`;
  const usedKey  = `slot-${level}-used`;
  const total = parseInt(qrollData[totalKey]) || 0;
  const used  = parseInt(qrollData[usedKey])  || 0;
  const avail = total - used;
  // pipIndex < avail → it's an available pip → use one slot
  // pipIndex >= avail → it's a used pip → restore one slot
  const newUsed = pipIndex < avail ? Math.min(total, used + 1) : Math.max(0, used - 1);
  if (newUsed === used) return;
  qrollData[usedKey] = newUsed;
  const content = document.getElementById('side-qroll-content');
  if (content) content.innerHTML = renderSideCharacter();
  updateSpellSlot(level, newUsed);
}

async function updateSpellSlot(level, used) {
  if (!_sideCharId) return;
  try {
    await fetch(`/api/characters/${_sideCharId}/spell-slot`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ level, used })
    });
  } catch {}
}

// ── Items (wear / unwear) ─────────────────────────────────────────────────────
function _sideItemChip(it) {
  if (it.itemType === 'armor') return `<span class="rp-item-chip">AC ${parseInt(it.acBase) || 10}</span>`;
  const ac = parseInt(it.acBonus) || 0;
  if (ac) return `<span class="rp-item-chip">AC${ac > 0 ? '+' : ''}${ac}</span>`;
  return '';
}

// Coins as the sheet holds them (pp2 is platinum: "pp" is passive perception).
function _sideWallet(d) {
  const n = k => Math.max(0, parseInt(d[k]) || 0);
  return { pp: n('pp2'), gp: n('gp'), ep: n('ep'), sp: n('sp'), cp: n('cp') };
}

// The coins line at the top of the Items tab, with Give for whoever may hand
// this character's things over (its player or the DM).
function _sideCoinsHtml(d, canGive) {
  const w = _sideWallet(d);
  const shown = ['pp', 'gp', 'ep', 'sp', 'cp'].filter(k => w[k]).map(k => `<span class="rp-coin"><b>${w[k]}</b> ${k.toUpperCase()}</span>`).join('');
  const any = Object.values(w).some(Boolean);
  return `<div class="rp-coins-row"><span class="rp-coins">${shown || '<span class="rp-coins-none">No coins</span>'}</span>`
    + (canGive && any ? `<button type="button" class="btn sm rp-give-coins" onclick="sideGiveCoins()">Give coins</button>` : '')
    + `</div>`;
}

/** Who may give this character's items and coins away: its own player, or the DM. */
function _sideCanGive() {
  return !!_sideCharId && (isDM() || (isCharSession() && _sideCharId === sessionCharId))
    && typeof openGiveDialog === 'function';
}

function _sideItemById(itemId) {
  let its = [];
  try { its = JSON.parse((qrollData && qrollData._items) || '[]'); } catch {}
  return its.find(x => x && x.id === itemId) || null;
}

function sideShareItem(itemId) {
  const it = _sideItemById(itemId);
  if (it) postChatInfoCard(itemChatCard(it));
}

function sideGiveItem(itemId) {
  const it = _sideItemById(itemId);
  if (!it || !_sideCanGive()) return;
  openGiveDialog({
    fromId: _sideCharId, item: it, headers: authHeaders(), onDone: _sideGiveDone,
  });
}

function sideGiveCoins() {
  if (!qrollData || !_sideCanGive()) return;
  openGiveDialog({
    fromId: _sideCharId, wallet: _sideWallet(qrollData), headers: authHeaders(), onDone: _sideGiveDone,
  });
}

// What was given, with Undo for 15 seconds. The 'characters' update that
// follows a give or its undo repaints this panel.
function _sideGiveDone(r) {
  if (typeof notifUndoToast === 'function') {
    notifUndoToast({ kind: 'gift', title: `Gave ${r.to} ${r.given}` }, r, { headers: authHeaders() });
  } else if (typeof showToast === 'function') {
    showToast(`Gave ${r.given} to ${r.to}.`);
  }
}

function _buildSidePanelItems(d, canEdit) {
  let its = [];
  try { its = JSON.parse(d['_items'] || '[]'); } catch {}
  const canGive = _sideCanGive();
  const coins = _sideCoinsHtml(d, canGive);
  if (!its.length) return coins + `<div class="rp-tab-empty">No items.</div>`;
  const cells = its.map(it => {
    const worn = !!it.equipped;
    const attrs = canEdit
      // The id comes from the sheet's own item list: written as a JSON literal
      // (number or string, as stored) and HTML-escaped for the attribute.
      ? ` onclick="clickEquipItem(${esc(JSON.stringify(it.id))})" style="cursor:pointer" title="${worn ? 'Worn — click to remove' : 'Click to wear'}"`
      : '';
    // Charges: how many are left, and a Use button for whoever may edit. The
    // button stops the click so using an item does not also wear or remove it.
    const max = Math.max(0, parseInt(it.charges) || 0);
    const left = Math.max(0, max - Math.min(max, parseInt(it.chargesUsed) || 0));
    const charge = max
      ? `<span class="rp-item-chip rp-item-charges${left ? '' : ' empty'}" title="Charges left">⚡${left}/${max}</span>`
        + (canEdit && left
          ? `<span class="rp-mon-use-btn rp-item-use" onclick="event.stopPropagation();clickUseItem(${esc(JSON.stringify(it.id))})" title="Use one charge">Use</span>`
          : '')
      : '';
    return `<div class="rp-item-cell${worn ? ' worn' : ''}${max ? ' has-charges' : ''}"${attrs}>`
      + `<span class="rp-item-box${worn ? ' on' : ''}"></span>`
      // The treasury's picture, if it has one; a click shows it full size
      // instead of wearing the item.
      + (it.imgThumb || it.img
        ? `<img class="rp-item-thumb" src="${esc(it.imgThumb || it.img)}" alt="" loading="lazy" title="Show the picture"`
          + ` onclick="event.stopPropagation();lightboxOpen('${escJs(it.img || it.imgThumb)}', 'image/*')">`
        : '')
      + `<span class="rp-item-name">${esc(it.name || 'Item')}</span>${_sideItemChip(it)}${charge}`
      + (canEdit ? _chatShareBtn(`sideShareItem(${esc(JSON.stringify(it.id))})`, it.name) : '')
      + (canGive
        ? `<span class="rp-share-btn rp-give-btn" role="button" tabindex="0" onclick="event.stopPropagation();sideGiveItem(${esc(JSON.stringify(it.id))})"`
          + ` onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}"`
          + ` title="Give ${esc(it.name || 'this item')} to someone" aria-label="Give ${esc(it.name || 'this item')} to someone"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-hand"></use></svg></span>`
        : '')
      + `</div>`;
  }).join('');
  // With buttons on each item the cells go one to a row, or the names would
  // have no room left beside them.
  return coins
    + `<div class="rp-flat-hdr">Items${canEdit ? ' <span style="font-size:calc(12px * var(--fs, 1));opacity:.5;font-weight:normal;letter-spacing:0">(click to wear / remove)</span>' : ''}</div>`
    + `<div class="rp-item-grid${canEdit ? ' rp-item-list' : ''}">${cells}</div>`;
}

// Spend one charge of an item: shown at once, saved through the server (which
// clamps it), and announced in chat like an action's Use button.
async function clickUseItem(itemId) {
  if (!qrollData || !_sideCharId) return;
  let its = [];
  try { its = JSON.parse(qrollData._items || '[]'); } catch { return; }
  const it = its.find(x => x && x.id === itemId);
  if (!it) return;
  const max = Math.max(0, parseInt(it.charges) || 0);
  const used = Math.min(max, parseInt(it.chargesUsed) || 0);
  if (!max || used >= max) return;
  it.chargesUsed = used + 1;
  qrollData._items = JSON.stringify(its);
  const content = document.getElementById('side-qroll-content');
  if (content) content.innerHTML = renderSideCharacter();
  const charId = _sideCharId;
  try {
    const res = await fetch(`/api/characters/${charId}/item-charges`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ itemId, used: it.chargesUsed }),
    });
    if (!res.ok) throw new Error('refused');
    // What the item does goes with it, as a spell's card carries its text;
    // cut to fit the chat's 4000 characters for a formatted message.
    const notes = String(it.notes || '').trim();
    const text = notes.length > 2400 ? notes.slice(0, 2400).replace(/\s+\S*$/, '') + ' …' : notes;
    postChatInfoCard({ name: it.name || 'Item', meta: ['Uses a charge', `${max - it.chargesUsed} of ${max} left`], text });
  } catch {
    showToast('Could not use that item.', true);
    if (_sideCharId === charId) { _sideQrollTokenId = null; loadSideQroll(); }   // show what is really saved
  }
}

function clickEquipItem(itemId) {
  if (!qrollData || !_sideCharId) return;
  let its = [];
  try { its = JSON.parse(qrollData._items || '[]'); } catch { return; }
  const it = its.find(x => x && x.id === itemId);
  if (!it) return;
  it.equipped = !it.equipped;             // optimistic toggle; server recomputes AC/speed
  qrollData._items = JSON.stringify(its);
  const content = document.getElementById('side-qroll-content');
  if (content) content.innerHTML = renderSideCharacter();
  _syncEquip(itemId, it.equipped);
}

/**
 * Persist a wear/unwear toggle and adopt the stats the server recomputed.
 *
 * The optimistic toggle above only moves the tick. Everything the item feeds -
 * AC, speed, initiative, and (via recalcDerived) saves, skills and passive
 * perception - is the server's answer, so the sheet is refetched on success
 * rather than guessed at. A failure has to be visible: this used to swallow
 * every error, which left the tick showing a change the server had refused.
 */
async function _syncEquip(itemId, equipped) {
  if (!_sideCharId) return;
  const charId = _sideCharId;
  let ok = false;
  try {
    const r = await fetch(`/api/characters/${charId}/equip`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ itemId, equipped })
    });
    ok = r.ok;
    if (!ok && typeof showToast === 'function') {
      showToast(r.status === 401 ? 'Not allowed to change this sheet.' : 'Could not save that item.', true);
    }
  } catch {
    if (typeof showToast === 'function') showToast('Connection error.', true);
  }
  // The panel may have moved on to another character while this was in flight.
  if (_sideCharId !== charId) return;
  // Either way the sheet is now out of step with the server - on success the
  // derived stats changed, on failure the tick is a lie. Refetching settles both.
  _reloadSideSheet();
}

/**
 * Repaint whatever the right panel is showing, from the server.
 *
 * Two different things can be up: a token's sheet (keyed by token id) or the
 * player's own tokenless sheet (keyed by SIDE_SELF, which is not a token id and
 * so cannot be found in `tokens` - the reason the plain loadSideQroll() reset
 * does not work for it).
 */
function _reloadSideSheet() {
  if (_sideQrollTokenId === SIDE_SELF) { loadOwnCharacterSheet(); return; }
  _sideQrollTokenId = null;
  loadSideQroll();
}

// ── Actions (Actions / Bonus / Reactions / Other) ─────────────────────────────
const _RP_ACT_CATS = [['action', 'Actions'], ['bonus', 'Bonus Actions'], ['reaction', 'Reactions'], ['other', 'Other']];

function _sideActions(d) {
  try { const a = JSON.parse(d['_actions'] || '[]'); return Array.isArray(a) ? a.filter(Boolean) : []; } catch { return []; }
}

// The character's own actions under a heading per kind.
function _sideActionsHTML(d, canEdit) {
  const acts = _sideActions(d);
  return _RP_ACT_CATS.map(([key, label]) => {
    const mine = acts.filter(a => a.category === key);
    return mine.length ? `<div class="rp-flat-hdr">${label}</div>` + mine.map(a => _renderSidePanelCustom(a, canEdit)).join('') : '';
  }).join('');
}

// Short and Long rest, when there is something a rest gives back. They sit with
// the spells, or under Attack for a character without any.
function _sideRestHTML(d, canEdit, hasSlots) {
  const limited = hasSlots || _sideActions(d).some(a => (parseInt(a.uses) || 0) > 0)
    || _sideAllSpells.some(s => s.noSlot && s.uses > 0);
  if (!canEdit || !limited) return '';
  return `<div class="rp-act-rest">`
    + sideBtn(_sideIcon('refresh') + ' Short rest', "tableActionRest('short')", { title: 'Restore short-rest uses' })
    + sideBtn(_sideIcon('refresh') + ' Long rest', "tableActionRest('long')", { title: 'Restore short- and long-rest uses' })
    + `</div>`;
}

// A spell: its name, what it takes, Cast (for whoever may cast for this
// character) and Send to chat. Its attack and damage are rolled from the card
// Cast posts, so the row has no roll buttons of its own (v356).
const _SIDE_CAST_TIME = { action: 'Action', bonus: 'Bonus action', reaction: 'Reaction' };
function _renderSidePanelSpell(s, idx) {
  const name = s.name || '?';
  const sub = [_SIDE_CAST_TIME[spellActionCategory(s)] || '', s.conc ? 'concentration' : '', s.ritual ? 'ritual' : ''].filter(Boolean).join(', ');
  return sideRow(esc(name), esc(sub),
    sideChatBtn(`postSpellInfoFromAll(${idx})`, name)
    + (_sideMayCast() && s.id ? sideBtn('Cast', `openTableSpellCast('${escJs(s.id)}')`, { title: `Cast ${name}` }) : ''));
}

// The small "send to chat" icon used on items and companions.
function _chatShareBtn(onclick, name) {
  return `<span class="rp-share-btn" role="button" tabindex="0" onclick="event.stopPropagation();${onclick}"`
    + ` onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}"`
    + ` title="Send ${esc(name || '')} to chat" aria-label="Send ${esc(name || '')} to chat"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-chat"></use></svg></span>`;
}

function _renderSidePanelCustom(a, canEdit) {
  const n = esc(a.name || 'Action');
  const dice = (a.dice || '').trim();
  const uses = parseInt(a.uses) || 0;
  const used = Math.min(parseInt(a.used) || 0, uses);
  const diceBtn = dice
    ? `<button type="button" class="rp-b" data-name="${n}" data-dice="${esc(dice)}" onclick="rollDamageStr(this.dataset.name, this.dataset.dice)" title="Roll ${esc(dice)}">Roll <span class="num">${esc(dice)}</span></button>`
    : '';
  let usesHtml = '';
  if (uses > 0) {
    let boxes = '';
    for (let i = 0; i < uses; i++) {
      // a.id as a JSON literal, HTML-escaped — see clickEquipItem above.
      const click = canEdit ? ` onclick="clickActionBox(${esc(JSON.stringify(a.id))},${i})" style="cursor:pointer"` : '';
      boxes += `<span class="rp-act-box${i < used ? ' used' : ''}"${click} title="${i < used ? 'Used' : 'Available'}"></span>`;
    }
    const rl = a.recharge === 'short' ? 'Short Rest' : a.recharge === 'long' ? 'Long Rest' : '';
    usesHtml = `<div class="rp-act-uses">${boxes}${rl ? `<span class="rp-act-recharge">/ ${rl}</span>` : ''}</div>`;
  }
  // "Use" — posts the action's details to chat (mirrors the monster Use button).
  const useBtn = sideBtn('Use', `useCharacterAction('${escJs(a.id)}')`, { title: 'Send details to chat' });
  return `<div class="rp-act-item">`
    + `<div class="rp-act-head"><span class="rp-act-name">${n}</span><span class="rp-row-b">${diceBtn}${useBtn}</span></div>`
    + (a.description ? `<div class="rp-act-desc">${esc(a.description)}</div>` : '')
    + usesHtml
    + `</div>`;
}

// Post a character custom action's details to chat (name, category, dice, uses,
// description) — the player-action equivalent of useMonsterAction. Works the
// same in the docked right panel and the popped-out sheet (same render path).
async function useCharacterAction(id) {
  const d = qrollData || {};
  let acts = [];
  try { acts = JSON.parse(d._actions || '[]'); } catch {}
  const a = acts.find(x => x && String(x.id) === String(id));
  if (!a) return;
  // In combat it uses the action, bonus action or reaction it is filed under (v395).
  const tok = turnRollerToken();
  const keys = tok ? actionTurnCost(a.category, isTokensTurn(tok)) : [];
  if (!await turnUseAsk(tok, keys, `Use ${a.name || 'it'}`)) return;
  turnUseSpend(tok, keys);
  postChatInfoCard(actionChatCard(a));   // js/lib/chat-cards.js, as the sheet posts it
}

function clickActionBox(actionId, idx) {
  if (!qrollData || !_sideCharId) return;
  let arr;
  try { arr = JSON.parse(qrollData._actions || '[]'); } catch { return; }
  const a = arr.find(x => x && x.id === actionId);
  if (!a) return;
  const uses = parseInt(a.uses) || 0;
  const used = Math.min(parseInt(a.used) || 0, uses);
  let newUsed;
  if (idx < used) {
    newUsed = idx;                 // clicking a filled box restores down to it
  } else {
    newUsed = idx + 1;             // clicking an empty box consumes up to it
    if ((a.dice || '').trim()) rollDamageStr(a.name || 'Action', a.dice.trim());
  }
  if (newUsed === used) return;
  a.used = newUsed;
  qrollData._actions = JSON.stringify(arr);
  const content = document.getElementById('side-qroll-content');
  if (content) content.innerHTML = renderSideCharacter();
  updateActionUse(actionId, newUsed);
}

async function updateActionUse(actionId, used) {
  if (!_sideCharId) return;
  try {
    await fetch(`/api/characters/${_sideCharId}/action-use`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ actionId, used })
    });
  } catch {}
}

async function tableActionRest(type) {
  if (!qrollData || !_sideCharId) return;
  let arr;
  try { arr = JSON.parse(qrollData._actions || '[]'); } catch { arr = []; }
  arr.forEach(a => {
    if (a && (a.recharge === 'short' || (type === 'long' && a.recharge === 'long'))) a.used = 0;
  });
  qrollData._actions = JSON.stringify(arr);
  // The server refills long-rest items too; show it at once.
  if (type === 'long') {
    let its = [];
    try { its = JSON.parse(qrollData._items || '[]'); } catch {}
    its.forEach(i => { if (i && i.chargesRecharge === 'long') i.chargesUsed = 0; });
    qrollData._items = JSON.stringify(its);
    for (let i = 1; i <= 9; i++) if (qrollData[`slot-${i}-used`] !== undefined) qrollData[`slot-${i}-used`] = '0';
    if (qrollData['sorc-used'] !== undefined) qrollData['sorc-used'] = '0';
    if (qrollData['innate-used'] !== undefined) qrollData['innate-used'] = '0';
  }
  // Innate Sorcery lasts a minute: any rest ends it (the server does the same).
  if (qrollData['innate-on']) { qrollData['innate-on'] = ''; qrollData['innate-rounds'] = '0'; }
  if (qrollData['pact-used'] !== undefined) qrollData['pact-used'] = '0';
  // Spells' own uses, as the server does it (routes/characters.js action-rest).
  const sps = parseSpellList(qrollData._spells);
  sps.forEach(s => { if (s.used && (s.recharge === 'short' || (type === 'long' && (s.recharge === 'long' || spellIsArcanum(s, qrollData))))) s.used = 0; });
  if (qrollData._spells !== undefined) qrollData._spells = JSON.stringify(sps);
  const content = document.getElementById('side-qroll-content');
  if (content) content.innerHTML = renderSideCharacter();
  try {
    await fetch(`/api/characters/${_sideCharId}/action-rest`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ type })
    });
  } catch {}
}

// ── Warlock pact slots and Sorcerer sorcery points (v325) ─────────────────────
// Drawn like the spell slots above them. Pact slots can be used and restored
// by click, as slots can; sorcery points are shown (Font of Magic is on the sheet).
function _sideClassPoolsHTML(d, canEdit) {
  const pact = spellPactFrom(d);
  const sorc = spellSorcFrom(d);
  if (!pact && !sorc) return '';
  let rows = '';
  if (pact) {
    const pips = Array.from({ length: pact.total }, (_, j) => {
      const open = j < pact.left;
      return `<span class="rp-slot-pip${open ? '' : ' used'}" title="${open ? 'Available' : 'Used'}${canEdit ? (open ? ' — click to use' : ' — click to restore') : ''}"`
        + (canEdit ? ` onclick="clickPactPip(${j})"` : '') + `></span>`;
    }).join('');
    rows += `<div class="rp-slot-row${pact.left ? '' : ' spent'}${canEdit ? ' can-edit' : ''}"><span class="rp-slot-lvl">Pact (${pact.level})</span>`
      + `<span class="rp-slot-pips">${pips}</span><span class="rp-slot-count"><b>${pact.left}</b> of ${pact.total} left</span></div>`;
  }
  if (sorc) {
    rows += `<div class="rp-slot-row${sorc.left ? '' : ' spent'}"><span class="rp-slot-lvl">Sorcery</span>`
      + `<span class="rp-slot-pips"></span><span class="rp-slot-count"><b>${sorc.left}</b> of ${sorc.max} points</span></div>`;
    rows += _sideInnateHTML(d, canEdit);
  }
  return `<div class="rp-flat-hdr">${pact && sorc ? 'Pact Magic &amp; Sorcery' : pact ? 'Pact Magic' : 'Sorcery Points'}</div><div class="rp-slot-list">${rows}</div>`;
}

// Innate Sorcery (v406): uses left or rounds left, with Start (a Bonus Action)
// or End (costs nothing). Rules in spell-data.js; the server spends the use.
function _sideInnateHTML(d, canEdit) {
  const inn = typeof spellInnateFrom === 'function' ? spellInnateFrom(d) : null;
  if (!inn) return '';
  const can = spellInnateStart(d, 0);
  const btn = (action, label, title, off) => !canEdit ? ''
    : `<span class="qroll-val rp-sb-cast${off ? ' off' : ''}" role="button" tabindex="0" title="${esc(title)}"`
      + (off ? ' aria-disabled="true"' : ` onclick="event.stopPropagation();tableInnateAction('${action}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}"`)
      + `>${label}</span>`;
  const text = inn.active
    ? `<b>Active</b>${inn.rounds ? ` · ${inn.rounds} round${inn.rounds === 1 ? '' : 's'} left` : ''}`
    : `<b>${inn.left}</b> of ${inn.max} uses${inn.incarnate && !inn.left ? ` · or ${inn.points} points` : ''}`;
  return `<div class="rp-slot-row${inn.active || can.can ? '' : ' spent'}"><span class="rp-slot-lvl" title="+1 spell save DC and advantage on spell attacks for your Sorcerer spells, for 1 minute">Innate</span>`
    + `<span class="rp-slot-pips"></span><span class="rp-slot-count">${text}</span>`
    + (inn.active ? btn('end', 'End', 'End Innate Sorcery now (costs nothing)')
                  : btn('start', 'Start', can.can ? 'Bonus Action: start Innate Sorcery for 1 minute' : can.reason, !can.can))
    + `</div>`;
}

async function tableInnateAction(action) {
  if (!_sideCharId || !qrollData) return;
  const charId = _sideCharId;
  try {
    const res = await fetch(`/api/characters/${encodeURIComponent(charId)}/innate`, {
      method: 'POST', headers: authHeaders(), body: JSON.stringify({ action }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) { if (typeof showToast === 'function') showToast(out.error || 'Innate Sorcery could not change.', true); return; }
    if (_sideCharId !== charId || !qrollData) return;
    Object.assign(qrollData, out.data || {});
    const content = document.getElementById('side-qroll-content');
    if (content) content.innerHTML = renderSideCharacter();
  } catch { if (typeof showToast === 'function') showToast('Network error.', true); }
}

function clickPactPip(pipIndex) {
  if (!qrollData || !_sideCharId) return;
  const pact = spellPactFrom(qrollData);
  if (!pact) return;
  const newUsed = pipIndex < pact.left ? Math.min(pact.total, pact.used + 1) : Math.max(0, pact.used - 1);
  if (newUsed === pact.used) return;
  qrollData['pact-used'] = String(newUsed);
  const content = document.getElementById('side-qroll-content');
  if (content) content.innerHTML = renderSideCharacter();
  updateSpellSlot('pact', newUsed);
}

// ── Cast a Spell (js/lib/spell-cast.js) ──────────────────────────────────────
// Opens the pop-up for the character in the panel. The server spends the slot
// or use and posts the spell card; the panel takes the changed keys at once
// rather than waiting for the live update.
function openTableSpellCast(spellId) {
  if (!_sideCharId || !qrollData || typeof openSpellCast !== 'function') return;
  const charId = _sideCharId;
  openSpellCast({
    charId, data: qrollData, spellId,
    headers: () => authHeaders(),
    turn: turnUseCastOpt(turnRollerToken()),
    onDone: (out) => {
      if (_sideCharId !== charId || !qrollData) return;
      Object.assign(qrollData, (out && out.data) || {});
      const content = document.getElementById('side-qroll-content');
      if (content) content.innerHTML = renderSideCharacter();
    },
  });
}

// Post an action-flagged spell to chat (indexes into _sideAllSpells).
function postSpellInfoFromAll(idx) { _postSpellInfo(_sideAllSpells[idx]); }

// Marks the right panel as showing the signed-in player's OWN sheet rather than
// a token's. Not a token id, so it can never collide with one.
const SIDE_SELF = '__self__';

/**
 * Show the signed-in character's sheet with no token involved.
 *
 * The right panel is otherwise driven entirely by a selected token, so a player
 * whose character is not on the map — between scenes, or before the DM places
 * them — had no way to reach their own sheet at all. That is most obvious on a
 * waiting screen, where there is no map to click in the first place.
 */
async function loadOwnCharacterSheet() {
  const content = document.getElementById('side-qroll-content');
  if (!content || !isCharSession()) return false;

  _sideViewInitId = null;
  selectedTokenId = null;
  if (_sideQrollTokenId !== SIDE_SELF) { _sideSpellQuery = ''; _sideActiveTab = 'attack'; }
  _sidePrevTokenId = SIDE_SELF;
  _sideQrollTokenId = SIDE_SELF;

  const subtitleEl = document.getElementById('rp-subtitle');
  try {
    const headers = sessionCharPw ? { 'X-Character-Password': sessionCharPw } : {};
    const r = await fetch(`/api/characters/${sessionCharId}/qroll`, { headers });
    if (!r.ok) return false;
    const char = await r.json();
    qrollCharName = char.name || sessionCharName || 'Character';
    qrollData = char.data || {};
    _sideCharId = sessionCharId;
    if (subtitleEl) subtitleEl.textContent = _sideSubtitleFor(qrollData);
    content.innerHTML = renderSideCharacter();
    _showOwnSheetChrome();
    _loadOwnPortrait();
    if (typeof loadSideHandouts === 'function') loadSideHandouts(_sideCharId);
    return true;
  } catch { return false; }
}

/**
 * The header portrait, with no token to take it from.
 *
 * openHpPanel() reads tok.portraitThumb, which does not exist here — but a
 * player can always read their own media, so the portrait comes from the
 * character instead. Fired without blocking the sheet: the stats matter more
 * than the picture, and the crest placeholder is already showing meanwhile.
 */
async function _loadOwnPortrait() {
  const img = document.getElementById('rp-portrait-img');
  const ph  = document.getElementById('rp-portrait-ph');
  if (!img || !ph || !sessionCharId) return;
  const forCharId = sessionCharId;
  try {
    const headers = sessionCharPw ? { 'X-Character-Password': sessionCharPw } : {};
    const r = await fetch(`/api/characters/${forCharId}/media`, { headers });
    if (!r.ok) return;
    const media = await r.json();
    const p = Array.isArray(media) ? media.find(m => m.isPortrait) : null;
    const url = p && (p.thumbUrl || p.mediumUrl || p.dataUrl);
    // The player may have switched to a token while this was in flight.
    if (!url || _sideQrollTokenId !== SIDE_SELF || sessionCharId !== forCharId) return;
    img.src = url;
    img.style.display = '';
    ph.style.display = 'none';
  } catch {}
}

// The panel header is built for a token: portrait, live HP/AC/Speed, conditions,
// damage controls. With no token there is nothing to fill those with, and
// leaving the previous token's numbers up would be worse than hiding them — so
// the whole token-only block is hidden by the `rp-selfsheet` class, which
// openHpPanel() removes again the moment a real token is selected. A class
// rather than inline styles, so nothing has to remember to unhide each one.
function _showOwnSheetChrome() {
  const details = document.getElementById('rp-token-details');
  const placeholder = document.getElementById('rp-placeholder');
  if (details) { details.style.display = ''; details.classList.add('rp-selfsheet'); }
  sideTokenAccess(false);   // no token to change
  if (placeholder) placeholder.style.display = 'none';

  const nameEl = document.getElementById('hp-panel-name');
  if (nameEl) {
    const main = document.createElement('span');
    main.className = 'rp-name-main';   // up to three lines, as for a token (table.css)
    main.textContent = qrollCharName || '';
    nameEl.replaceChildren(main);
  }
  _fillOwnSheetStats();
  // No token portrait to show; fall back to the placeholder crest.
  const img = document.getElementById('rp-portrait-img');
  const ph  = document.getElementById('rp-portrait-ph');
  if (img) img.style.display = 'none';
  if (ph)  ph.style.display = '';
  for (const id of ['hp-edit-label-btn', 'hp-del-btn']) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }
  const sp = document.getElementById('side-panel');
  if (sp) { sp.style.display = ''; sp.classList.add('rp-open'); }
  if (typeof rightPanelFold === 'function') rightPanelFold(false, true);
}

/**
 * Fill the HP / AC / Speed row from the character, with no token to read.
 *
 * _refreshHpPanel() does this from a token; here the same three readouts come
 * off the sheet itself (hpcur/hpmax/hptemp/ac/speed, all returned by qroll), so
 * wearing a item that changes AC or speed shows up in the same place a token
 * user would see it.
 */
function _fillOwnSheetStats() {
  const d = qrollData || {};
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  const max = parseInt(d.hpmax) || 0;
  const cur = parseInt(d.hpcur) || 0;
  const temp = parseInt(d.hptemp) || 0;
  set('hp-cur-display', cur);
  set('hp-max-display', max);
  const curEl = document.getElementById('hp-cur-display');
  if (curEl) curEl.style.color = typeof hpBarColor === 'function'
    ? hpBarColor(max > 0 ? Math.max(0, Math.min(1, cur / max)) : 0)
    : 'var(--verdigris)';
  _hpBarSync(max > 0 ? Math.max(0, Math.min(1, cur / max)) : 0);
  const tempWrap = document.getElementById('hp-temp-display-wrap');
  if (tempWrap) tempWrap.style.display = temp > 0 ? '' : 'none';
  set('hp-temp-display', temp);

  set('hp-ac-display', (d.ac !== undefined && d.ac !== '') ? d.ac : '—');
  // recalcDerived() stores speed as "35 ft"; the unit is already in the markup.
  const spd = String(d.speed ?? '').replace(/[^0-9]/g, '');
  set('rp-speed-val', spd || 30);
}

function _sideSubtitleFor(d) {
  const race = d.race || d['race-name'] || '';
  const cls  = d.class || d['class-name'] || d['class-1'] || '';
  const sub  = d.subclass || d['subclass-1'] || '';
  const lvl  = d.level || d['total-level'] || d['char-level'] || '';
  const parts = [];
  if (race) parts.push(race);
  if (cls) {
    const clsPart = sub ? `${cls} (${sub})` : cls;
    parts.push(lvl ? `${clsPart} ${lvl}` : clsPart);
  } else if (lvl) {
    parts.push(`Level ${lvl}`);
  }
  return parts.join(' · ');
}

/** Toolbar button: open my own sheet, with or without a token, any time. */
async function loadSideQroll() {
  const content = document.getElementById('side-qroll-content');
  if (!content) return;

  // Priority: selected token on map → initiative row click → active turn token
  let targetId = selectedTokenId || null;
  if (!targetId && _sideViewInitId) {
    const viewEntry = initData.entries?.find(e => e.id === _sideViewInitId);
    if (viewEntry) {
      const viewTok = _findInitToken(viewEntry);
      targetId = viewTok?.id || null;
    } else {
      _sideViewInitId = null; // entry no longer exists
    }
  }
  // The player asked for their own sheet, and nothing has been deliberately
  // picked since. Only a real choice - a token click (selectedTokenId) or an
  // initiative row (_sideViewInitId), both resolved above - replaces it. The
  // active-turn fallback below must NOT: loadOwnCharacterSheet() clears
  // selectedTokenId, so during combat every SSE tick that calls this (initiative
  // events, active-token HP changes, character updates) would otherwise slam the
  // sheet shut a moment after the button was pressed.
  if (!targetId && _sideQrollTokenId === SIDE_SELF) return;

  // Following the turn: only to a token this viewer may open. A player whose
  // panel shows their own sheet would otherwise see it emptied every time the
  // turn passed to someone else's token or a monster (v356). The panel stays
  // on what it showed; the turn's own token comes back the moment it is theirs.
  let keepPanel = false;
  if (!targetId) {
    const turnId = getActiveTurnTokenId() || null;
    const turnTok = turnId ? tokens.find(t => t.id === turnId) : null;
    if (turnTok && !isDM() && !isMyToken(turnTok)) {
      const prev = _sidePrevTokenId && _sidePrevTokenId !== SIDE_SELF
        ? tokens.find(t => t.id === _sidePrevTokenId) : null;
      if (prev && isMyToken(prev)) targetId = prev.id;
      else keepPanel = true;
    } else {
      targetId = turnId;
    }
  }
  // Parked on a waiting screen there is no map to click and often no combat, so
  // fall back to the player's own character — the panel beside the image is the
  // whole reason it stays visible, and it must not open empty. Their token is
  // preferred when they have one (it carries live HP and conditions), but a
  // player with no token on the map still gets their sheet.
  if (!targetId && !isDM() && isCharSession()
      && typeof isWaitingScreenActive === 'function' && isWaitingScreenActive()) {
    const mine = tokens.find(t => isMyToken(t));
    if (mine) targetId = mine.id;
    else return void loadOwnCharacterSheet();
  }
  // Nothing of theirs to follow: leave the panel exactly as it is, and put the
  // marker of what it shows back (the caller cleared it to force a refresh).
  if (!targetId && keepPanel) { _sideQrollTokenId = _sidePrevTokenId; return; }

  if (targetId === _sideQrollTokenId) return; // already rendered (data unchanged)
  // Only reset section/tab state when switching to a genuinely different token
  if (targetId !== _sidePrevTokenId) { _sideSpellQuery = ''; _sideActiveTab = 'attack'; }
  _sidePrevTokenId = targetId;
  _sideQrollTokenId = targetId;

  const activeTok = targetId ? tokens.find(t => t.id === targetId) : null;
  if (!activeTok) { content.innerHTML = sideBlank(''); qrollCharName = ''; qrollData = null; _sideCharId = null; return; }

  const subtitleEl = document.getElementById('rp-subtitle');

  if (activeTok.type === 'monster') {
    qrollCharName = (activeTok.label) ? activeTok.label : tokDisplayName(activeTok);
    qrollData = null; _sideCharId = null;
    const canSeeMonsterStats = isDM() || isMyToken(activeTok);
    if (canSeeMonsterStats && activeTok.linkedId) {
      if (isDM()) {
        // DM: use cached full list
        if (_monsterList.length === 0) {
          try {
            const r = await fetch('/api/monsters?linked=1', { headers: authHeaders() });
            if (r.ok) _monsterList = await r.json();
          } catch {}
        }
        // An official monster placed after the list was loaded is fetched on its own.
        const mon = _monsterList.find(m => m.id === activeTok.linkedId) || await ensureTableMonster(activeTok.linkedId);
        if (mon) {
          const md = mon.data || {};
          if (subtitleEl) subtitleEl.textContent = monsterSubtitle(md, activeTok);
          content.innerHTML = renderMonsterFullStats(md, activeTok);
          return;
        }
      } else {
        // Assigned player: fetch this specific monster by ID
        try {
          const r = await fetch(`/api/monsters/${activeTok.linkedId}`, { headers: authHeaders() });
          if (r.ok) {
            const mon = await r.json();
            const md = mon.data || {};
            if (subtitleEl) subtitleEl.textContent = monsterSubtitle(md, activeTok);
            content.innerHTML = renderMonsterFullStats(md, activeTok);
            return;
          }
        } catch {}
      }
    }
    // Other players — no stat block shown, subtitle placeholder
    if (subtitleEl) subtitleEl.textContent = 'Monster';
    content.innerHTML = sideBlank(canSeeMonsterStats ? 'This token has no stat block.' : '');
    return;
  }

  // A player's companion: its attacks and notes, for its owner and the DM.
  if (activeTok.type === 'companion') {
    qrollCharName = activeTok.name;
    qrollData = null; _sideCharId = null;
    if (subtitleEl) subtitleEl.textContent = 'Companion';
    content.innerHTML = isMyToken(activeTok) && typeof renderCompanionPanel === 'function'
      ? renderCompanionPanel(activeTok) : sideBlank('');
    return;
  }

  // Character / NPC / custom token
  if (!isMyToken(activeTok)) {
    // Another player's character — no sheet access
    qrollCharName = tokDisplayName(activeTok);
    qrollData = null; _sideCharId = null;
    if (subtitleEl) subtitleEl.textContent = '';
    content.innerHTML = sideBlank('');
    return;
  }
  if (activeTok.linkedId) {
    try {
      const url = isDM()
        ? `/api/characters/${activeTok.linkedId}`
        : `/api/characters/${activeTok.linkedId}/qroll`;
      const headers = isDM() ? { 'X-Character-Password': masterPw } : sessionCharPw ? { 'X-Character-Password': sessionCharPw } : {};
      const r = await fetch(url, { headers });
      if (r.ok) {
        const char = await r.json();
        qrollCharName = char.name || activeTok.name;
        qrollData = char.data || {};
        _sideCharId = activeTok.linkedId;
        if (subtitleEl) subtitleEl.textContent = _sideSubtitleFor(qrollData);
        content.innerHTML = renderSideCharacter();
        // Fills the Handouts tab and its badge without blocking the sheet.
        if (typeof loadSideHandouts === 'function') loadSideHandouts(_sideCharId);
        return;
      }
    } catch {}
  }
  qrollCharName = activeTok.name;
  qrollData = null; _sideCharId = null;
  if (subtitleEl) subtitleEl.textContent = '';
  content.innerHTML = sideBlank('This token has no character sheet.');
}

// Item 2: rolls fire immediately using the persistent diceMode toggle — no modal.
// Item 3: weapon attacks pass weaponDmg/weaponNote so confirmRoll can offer a
// Miss / Roll Damage prompt once the attack die settles.
function qroll(label, modifier, weaponDmg = null, weaponNote = '') {
  rollPending = {
    label,
    modifier: parseInt(String(modifier).replace(/[^0-9\-+]/g,'')) || 0,
    weaponDmg: weaponDmg || null,
    weaponNote: weaponNote || ''
  };
  // "Ask" mode: show the per-roll Normal/Adv/Dis modal instead of rolling now.
  if (diceMode === 'ask') { _showAdvModal(label); return; }
  confirmRoll(diceMode);
}

// Item 2: persistent dice-mode toggle (Normal / Adv / Dis / Ask) shown under the name.
function setDiceMode(mode) {
  if (!['norm', 'adv', 'dis', 'ask'].includes(mode)) mode = 'norm';
  diceMode = mode;
  document.querySelectorAll('#rp-dice-mode .dm-seg').forEach(b =>
    b.classList.toggle('active', b.dataset.mode === mode));
}

// "Ask" mode helper: open the advantage modal (Advantage/Normal/Disadvantage)
// for the pending roll. confirmRoll() reads rollPending, which the caller set.
function _showAdvModal(label) {
  const lbl = document.getElementById('adv-label');
  if (lbl) lbl.textContent = label || 'Roll';
  const modal = document.getElementById('adv-modal');
  if (modal) modal.style.display = 'flex';
}

// Item 3: after a weapon attack roll, prompt for Miss (close) or Roll Damage.
// `sender` names who rolled when it is not the player themselves (a companion).
// A natural 20 turns the prompt into a critical hit: the Crit button leads and
// the label says so. Crit stays offered on any hit for features that crit on
// less (Champion 19–20) or auto-crit (a paralysed target in reach).
function showWeaponDmgPrompt(atkLabel, dmg, note, sender = null, nat20 = false) {
  const wName = String(atkLabel).replace(/ Atk$/i, '').replace(/ atk$/i, '');
  _pendingWeaponDmg = { wName, dmg, note: note || '', sender };
  const el = document.getElementById('weapon-dmg-prompt');
  if (!el) return;
  const lbl = document.getElementById('weapon-dmg-prompt-label');
  if (lbl) lbl.textContent = nat20 ? `${wName}: critical hit!` : `${wName} hit?`;
  el.classList.toggle('is-crit', nat20);
  document.getElementById('weapon-dmg-btn-hit')?.classList.toggle('primary', !nat20);
  document.getElementById('weapon-dmg-btn-crit')?.classList.toggle('primary', nat20);
  el.style.display = 'flex';
}
function weaponDmgMiss() {
  _pendingWeaponDmg = null;
  setCritArmed(false);
  const el = document.getElementById('weapon-dmg-prompt');
  if (el) el.style.display = 'none';
}
function weaponDmgRoll(crit = false) {
  const w = _pendingWeaponDmg;
  _pendingWeaponDmg = null;
  const el = document.getElementById('weapon-dmg-prompt');
  if (el) el.style.display = 'none';
  if (w && w.dmg) rollDamageStr(`${w.wName} Dmg`, w.dmg, w.note || '', w.sender, crit);
  else setCritArmed(false);
}

// The "next damage roll is a crit" switch in the dice popover. A natural 20 on
// an attack turns it on by itself; the next damage roll uses it up.
function setCritArmed(on) {
  _critArmed = !!on;
  const sw = document.getElementById('btn-crit-next');
  if (sw) { sw.classList.toggle('on', _critArmed); sw.setAttribute('aria-checked', String(_critArmed)); }
}
function toggleCritArmed() { setCritArmed(!_critArmed); }

// Item 9: clicking a spell name posts it to chat rendered as raw HTML (so links
// in the notes are clickable). Always posts, even with an empty description.

function _postSpellInfo(s) {
  if (!s) return;
  postChatInfoCard(spellChatCard(s));   // js/lib/chat-cards.js, as the sheet posts it
}

function postSpellInfoFromPanel(idx) { _postSpellInfo(_sideSpells[idx]); }

// Rolls a damage string, which may carry several typed parts ("1d6 piercing,
// 2d8 fire"). Every part rolls at once and shares one grouped overlay; the
// single-part case goes down the same path and looks exactly as it did.
// `crit` null means "use the armed crit" (nat 20 or the Crit switch); a crit
// doubles the dice, not the modifiers. Any damage roll uses the arm up.
async function rollDamageStr(label, dmgStr, description = '', sender = null, crit = null) {
  if (crit == null) crit = _critArmed;
  setCritArmed(false);
  const dmg = parseDamage(dmgStr, crit);
  if (!dmg) return;
  if (crit) label = critLabel(label);
  const { total, groups } = dmg;
  const first     = dmg.parts[0];
  const duration  = 1000 + Math.random() * 2000;
  const rollId    = Math.random().toString(36).slice(2);
  _selfRollIds.add(rollId);
  _broadcastDiceRoll(rollId, first.sides || 6, first.rolls.length ? first.rolls : [first.total],
                     first.modifier, total, label, duration, -1, groups);
  await showDiceGroups(groups, total, label, duration);
  await postToChat({ sender: sender || getChatSender(), ...dmgChatPayload(dmg, label, description ? { description } : {}) });
  _pushRollToChar(getActiveCharLinkedId(), { label, type: 'dmg', detail: dmg.detail, total, isCrit: false, isFail: false, isDamage: true, time: new Date().toISOString() });
}

function rollInitiativeFromPanel() {
  const d = qrollData || {};
  // init = dex mod + item bonuses; init-bonus = manual bonus — always add both
  const modifier = (parseInt(d['init']) || 0) + (parseInt(d['init-bonus']) || 0);
  // Roll for the character whose sheet is displayed in THIS side panel.
  // Derive the charId from the live panel token (_sideQrollTokenId is set
  // synchronously) rather than _sideCharId, which is only assigned after an
  // async fetch and can briefly lag behind the displayed token.
  const panelTok = _sideQrollTokenId ? tokens.find(t => t.id === _sideQrollTokenId) : null;
  const charId = (panelTok && panelTok.type !== 'monster') ? (panelTok.linkedId || _sideCharId || '') : (_sideCharId || '');
  const name   = qrollCharName || panelTok?.name || '';
  rollPending = {
    label: 'Initiative',
    modifier,
    afterRoll: charId ? async (total) => {
      try {
        const hdrs = { 'Content-Type': 'application/json' };
        if (masterPw) hdrs['X-Master-Password'] = masterPw;
        else if (sessionCharPw) hdrs['X-Character-Password'] = sessionCharPw;
        await fetch('/api/initiative/entries', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({ charId, name, roll: total })
        });
      } catch {}
    } : null
  };
  // "Ask" mode: prompt for Normal/Adv/Dis; otherwise roll with the persistent mode.
  if (diceMode === 'ask') { _showAdvModal('Initiative'); return; }
  confirmRoll(diceMode);
}

// ── Advantage modal (advClose in js/lib/dice-engine.js) ──────────────────────
async function confirmRoll(type) {
  if (!rollPending) return;
  // Only adv and dis roll two dice; anything else ('ask' passed on by mistake)
  // is a normal roll, never two dice with the second ignored.
  if (type !== 'adv' && type !== 'dis') type = 'norm';
  document.getElementById('adv-modal').style.display = 'none';
  const { label, modifier, afterRoll, dmOnlyChat, skipDiceBroadcast, weaponDmg, weaponNote, sender } = rollPending;
  rollPending = null;
  // An attack uses the action on your turn, the reaction off it (v395). Never
  // asked: Extra Attack and Multiattack make several attacks in one action.
  if (isAttackLabel(label)) {
    const tok = turnRollerToken();
    if (tok) turnUseSpend(tok, attackTurnCost(isTokensTurn(tok)));
  }
  const charId = getActiveCharLinkedId();
  const r1 = Math.ceil(Math.random() * 20);
  const r2 = Math.ceil(Math.random() * 20);
  const used = type === 'adv' ? Math.max(r1, r2) : type === 'dis' ? Math.min(r1, r2) : r1;
  const total = used + modifier;
  const chatLabel = type === 'adv' ? `${label} (Adv)` : type === 'dis' ? `${label} (Dis)` : label;
  const duration  = 1000 + Math.random() * 2000;
  const rollId    = Math.random().toString(36).slice(2);
  // For adv/dis show both dice; usedIdx identifies the kept die
  const dieResults = type !== 'norm' ? [r1, r2] : [r1];
  const usedIdx    = type === 'adv' ? (r2 > r1 ? 1 : 0) : type === 'dis' ? (r2 < r1 ? 1 : 0) : 0;
  if (!skipDiceBroadcast) {
    _selfRollIds.add(rollId);
    _broadcastDiceRoll(rollId, 20, dieResults, modifier, total, chatLabel, duration, usedIdx);
  }
  await showDiceAnimation(20, dieResults, modifier, total, chatLabel, duration, usedIdx);
  await postToChat({ sender: sender || getChatSender(), dice: '1d20', results: [used], modifier, total, label: chatLabel, ...(dmOnlyChat ? { dmOnly: true } : {}) });
  const detail = type !== 'norm' ? `d20(${r1}, ${r2} → ${used})${modifier !== 0 ? (modifier > 0 ? ' + ' : ' − ') + Math.abs(modifier) : ''}` : `d20(${r1})${modifier !== 0 ? (modifier > 0 ? ' + ' : ' − ') + Math.abs(modifier) : ''}`;
  _pushRollToChar(charId, { label: chatLabel, type, detail, total, isCrit: used === 20, isFail: used === 1, isDamage: false, time: new Date().toISOString() });
  if (afterRoll) afterRoll(total);
  // Every attack roll decides the crit afresh: a natural 20 arms it for the
  // damage that follows (monster rows roll damage from a separate click).
  if (isAttackLabel(label)) {
    setCritArmed(used === 20);
    if (used === 20 && !(weaponDmg && document.getElementById('weapon-dmg-prompt'))) showToast('Critical hit! The next damage roll doubles its dice.');
  }
  // Item 3: weapon attack → offer Miss / Roll Damage now that the die has settled.
  if (weaponDmg) showWeaponDmgPrompt(label, weaponDmg, weaponNote, sender, used === 20);
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('image-reveal-modal')?.style.display === 'flex') { closeImageRevealModal(); return; }
  if (e.key === 'Escape' && document.getElementById('media-lightbox')) { lightboxClose(); return; }
  if (e.key === 'Escape' && placementState) { exitPlacementMode(); return; }
  if (e.key === 'Escape' && currentTool === 'draw') {
    if (drawSubMode === 'select' && selectedShapeId) {
      selectedShapeId = null; shapeEditState = null;
      oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
      if (typeof updateDrawSelectionUI === 'function') updateDrawSelectionUI();
      return;
    }
    drawingState = null; selectedShapeId = null; shapeEditState = null;
    oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); setTool('move'); return;
  }
  if (e.key === 'Escape' && currentTool === 'note') {
    if (typeof cancelNoteDrag === 'function' && cancelNoteDrag()) return;
    setTool('move'); return;
  }
  if (e.key === 'Escape' && currentTool === 'multi') { multiSelectState = null; oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); return; }
  if (document.getElementById('dice-roller-modal').style.display === 'flex') {
    if (e.key === 'Escape') { closeDiceRollerModal(); return; }
  }
  if (document.getElementById('monster-info-modal').style.display === 'flex') {
    if (e.key === 'Escape') { closeMonsterInfoTableModal(); return; }
  }
  if (document.getElementById('adv-modal').style.display === 'flex') {
    if      (e.key === 'a' || e.key === 'A') { e.preventDefault(); confirmRoll('adv'); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); confirmRoll('norm'); }
    else if (e.key === 'd' || e.key === 'D') { e.preventDefault(); confirmRoll('dis'); }
    else if (e.key === 'Escape') advClose();
    return;
  }
  // Don't intercept keys while typing in an input
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (e.key === 'Escape' && selectedTokenId) {
    selectedTokenId = null;
    renderTokens();
    _sideQrollTokenId = null;
    if (!initData.currentId) loadSideQroll();
    return;
  }
  if (selectedTokenId) {
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();
      moveSelectedToken(e.key);
    } else if (e.key === 'Delete' && isDM()) {
      e.preventDefault();
      deleteSelectedToken();
    }
  }
  if (currentTool === 'draw' && drawSubMode === 'select' && selectedShapeId) {
    if (e.key === 'Delete') { e.preventDefault(); deleteSelectedShape(); }
  }
});

// When the right panel docks back from a pop-out window, force a clean rebind to
// the currently-selected token so live SSE updates / item wear-toggle work again
// without needing to reselect (loadSideQroll's early-return is bypassed via reset).
window.addEventListener('popout-docked', e => {
  if (e.detail && e.detail.id === 'side-panel' && typeof loadSideQroll === 'function') {
    _sideQrollTokenId = null;
    loadSideQroll();
  }
});
