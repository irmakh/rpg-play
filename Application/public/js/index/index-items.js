// Written by Irmak Hakman — 2026-12-12 04:43
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Equipment & Items ─────────────────────────────────────────────────────────
const ITEM_WEAPON_PROPS = ['Ammunition','Finesse','Heavy','Light','Loading','Range','Reach','Thrown','Two-Handed','Versatile'];

let editingItemId = null;
let detailItemId  = null;

function openItemModal(id) {
  editingItemId = id;
  document.getElementById('item-modal-title').textContent = id === null ? 'Add Item' : 'Edit Item';
  if (id === null) {
    document.getElementById('im-name').value = '';
    document.getElementById('im-type').value = 'wondrous';
    document.getElementById('im-armor-type').value = 'light';
    document.getElementById('im-ac-base').value = '10';
    document.getElementById('im-value').value = '';
    document.getElementById('im-equipped').checked = true;
    document.getElementById('im-req-attune').checked = false;
    document.getElementById('im-attuned').checked = false;
    document.getElementById('im-ac-bonus').value = '0';
    document.getElementById('im-init-bonus').value = '0';
    document.getElementById('im-speed-bonus').value = '0';
    document.getElementById('im-sp-atk-bonus').value = '0';
    document.getElementById('im-sp-dc-bonus').value = '0';
    document.getElementById('im-weapon-atk').value = '0';
    document.getElementById('im-weapon-dmg').value = '';
    initItemPropsGrid(); setSelectedItemProps([]);
    setItemBonusRows([]);
    document.getElementById('im-charges').value = '0';
    document.getElementById('im-charges-left').value = '0';
    document.getElementById('im-charges-long').checked = false;
    document.getElementById('im-notes').value = '';
  } else {
    const item = items.find(i => i.id === id);
    if (!item) return;
    document.getElementById('im-name').value = item.name;
    document.getElementById('im-type').value = item.itemType === 'item' ? 'wondrous' : item.itemType;
    document.getElementById('im-armor-type').value = item.armorType || 'light';
    document.getElementById('im-ac-base').value = item.acBase || 10;
    document.getElementById('im-value').value = item.value || '';
    document.getElementById('im-equipped').checked = item.equipped;
    document.getElementById('im-req-attune').checked = item.requiresAttunement;
    document.getElementById('im-attuned').checked = item.attuned;
    document.getElementById('im-ac-bonus').value = item.acBonus || 0;
    document.getElementById('im-init-bonus').value = item.initBonus || 0;
    document.getElementById('im-speed-bonus').value = item.speedBonus || 0;
    document.getElementById('im-sp-atk-bonus').value = item.spellAtkBonus || 0;
    document.getElementById('im-sp-dc-bonus').value = item.spellDcBonus || 0;
    // Treasury copies given before v335 hold the bonus as "+2", which a number field shows as blank.
    document.getElementById('im-weapon-atk').value = parseInt(item.weaponAtk) || 0;
    document.getElementById('im-weapon-dmg').value = item.weaponDmg || '';
    initItemPropsGrid(); setSelectedItemProps(item.weaponProperties || []);
    setItemBonusRows(item.bonuses || []);
    document.getElementById('im-charges').value = itemChargesMax(item);
    document.getElementById('im-charges-left').value = itemChargesLeft(item);
    document.getElementById('im-charges-long').checked = item.chargesRecharge === 'long';
    document.getElementById('im-notes').value = item.notes || '';
  }
  itemTypeChange();
  itemAttuneChange();
  // "From book…" is for adding only; it starts folded each time.
  document.getElementById('im-book-wrap').style.display = id === null ? '' : 'none';
  document.getElementById('im-book-panel').style.display = 'none';
  document.getElementById('item-modal').style.display = 'flex';
  setTimeout(() => document.getElementById('im-name').focus(), 50);
}

function closeItemModal() {
  document.getElementById('item-modal').style.display = 'none';
  editingItemId = null;
}

// ── From book…: mundane items from the campaign's imported books ─────────────
// GET /api/book-items/mundane lists only the catalogue's mundane items (rope,
// a longsword, chain mail); the server never hands a player a magic item here.
// Picking one fills this form; the player can change anything, then Save.
let _imBookTimer = null;

function toggleItemBookPicker() {
  const panel = document.getElementById('im-book-panel');
  const open = panel.style.display === 'none';
  panel.style.display = open ? '' : 'none';
  if (open) { itemBookSearch(); setTimeout(() => document.getElementById('im-book-q').focus(), 30); }
}

function itemBookSearchSoon() {
  clearTimeout(_imBookTimer);
  _imBookTimer = setTimeout(itemBookSearch, 250);
}

async function itemBookSearch() {
  const list = document.getElementById('im-book-list');
  const q = document.getElementById('im-book-q').value.trim();
  try {
    const res = await fetch(`/api/book-items/mundane?limit=40&q=${encodeURIComponent(q)}`, { headers: sheetAuthHeaders() });
    if (!res.ok) { list.innerHTML = '<div class="im-book-hint">Could not load the items.</div>'; return; }
    const { rows, total } = await res.json();
    if (!rows.length) {
      list.innerHTML = `<div class="im-book-hint">${q ? 'No mundane item by that name.' : 'No mundane items yet: your DM imports books in the Treasury (Books…).'}</div>`;
      return;
    }
    list.innerHTML = rows.map(r => `<button type="button" class="im-book-row" role="option" onclick="pickItemFromBook(${esc(JSON.stringify(r.id))})">
        ${esc(r.name)}<span>${esc(r.bookName || r.source)}</span></button>`).join('')
      + (total > rows.length ? `<div class="im-book-hint">${total - rows.length} more: type to narrow it down.</div>` : '');
  } catch {
    list.innerHTML = '<div class="im-book-hint">Network error.</div>';
  }
}

/** "15 gp" from copper pieces, as the treasury gives an item (blank for none). */
function _imValueFromCp(cp) {
  cp = parseInt(cp, 10) || 0;
  if (!cp) return '';
  if (cp % 100 === 0) return `${cp / 100} gp`;
  if (cp % 10 === 0) return `${cp / 10} sp`;
  return `${cp} cp`;
}

async function pickItemFromBook(id) {
  try {
    const res = await fetch(`/api/book-items/mundane/${encodeURIComponent(id)}`, { headers: sheetAuthHeaders() });
    if (!res.ok) { setStatus('Could not load that item.', true); return; }
    const { fields: f } = await res.json();
    const set = (elId, v) => { const el = document.getElementById(elId); if (el) el.value = v; };
    set('im-name', f.name || '');
    set('im-type', ['armor', 'shield', 'weapon', 'potion', 'wondrous', 'other'].includes(f.itemType) ? f.itemType : 'other');
    set('im-armor-type', f.armorType || 'light');
    set('im-ac-base', f.acBase || 10);
    set('im-value', _imValueFromCp(f.valueCp));
    set('im-ac-bonus', f.itemType === 'shield' ? (parseInt(f.acBonus, 10) || 2) : 0);
    set('im-weapon-atk', 0);
    set('im-weapon-dmg', f.weaponDmg || '');
    initItemPropsGrid(); setSelectedItemProps(f.weaponProperties || []);
    set('im-charges', 0); set('im-charges-left', 0);
    document.getElementById('im-req-attune').checked = false;
    document.getElementById('im-attuned').checked = false;
    set('im-notes', f.description || '');
    itemTypeChange();
    itemAttuneChange();
    document.getElementById('im-book-panel').style.display = 'none';
  } catch {
    setStatus('Network error.', true);
  }
}

// Everything an item holds comes from the sheet (the player's own, or an
// import), so every value below is escaped where it meets markup — ids go into
// onclick as HTML-escaped JSON literals, keeping number or string as stored.
function initItemPropsGrid() {
  const grid = document.getElementById('im-props-grid');
  if (!grid || grid.childElementCount > 0) return;
  grid.innerHTML = ITEM_WEAPON_PROPS.map(p =>
    `<label style="display:flex;align-items:center;gap:calc(5px*var(--fs, 1));cursor:pointer;font-size:calc(12px * var(--fs, 1))">
      <input type="checkbox" id="iw-prop-${p.replace(/[^a-zA-Z]/g,'').toLowerCase()}" value="${p}" onchange="onItemPropChange()" style="width:calc(13px*var(--fs, 1));height:calc(13px*var(--fs, 1));accent-color:var(--bone)">
      ${p}</label>`
  ).join('');
}

// ── Generic item bonuses (saves / skills / ability checks) ────────────────────
function _bonusTargetOptionsHtml(selected) {
  // Guard against a stale/missing dnd-data.js so the +Add Bonus button still
  // adds a (currently empty) row rather than throwing and doing nothing.
  const groups = typeof ITEM_BONUS_GROUPS !== 'undefined' ? ITEM_BONUS_GROUPS : [];
  return groups.map(g =>
    `<optgroup label="${g.label}">` +
    g.opts.map(([v, l]) => `<option value="${v}"${v === selected ? ' selected' : ''}>${esc(l)}</option>`).join('') +
    `</optgroup>`
  ).join('');
}

function addBonusRow(target = 'save-str', value = 1) {
  const list = document.getElementById('im-bonus-list');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'im-bonus-row';
  row.style.cssText = 'display:flex;gap:calc(6px*var(--fs, 1));margin-bottom:calc(4px*var(--fs, 1));align-items:center';
  row.innerHTML =
    `<select class="im-bonus-target" style="flex:1;font-size:calc(12px * var(--fs, 1))">${_bonusTargetOptionsHtml(target)}</select>`
    + `<input type="number" class="im-bonus-value" value="${parseInt(value) || 0}" style="width:calc(64px*var(--fs, 1))">`
    + `<button type="button" class="del-btn" onclick="removeBonusRow(this)"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-close"></use></svg></button>`;
  list.appendChild(row);
}

function removeBonusRow(btn) {
  const row = btn.closest('.im-bonus-row');
  if (row) row.remove();
}

function setItemBonusRows(bonuses) {
  const list = document.getElementById('im-bonus-list');
  if (list) list.innerHTML = '';
  (bonuses || []).forEach(b => addBonusRow(b.target, b.value));
}

function getItemBonusRows() {
  const rows = [];
  document.querySelectorAll('#im-bonus-list .im-bonus-row').forEach(r => {
    const target = r.querySelector('.im-bonus-target')?.value;
    const value  = parseInt(r.querySelector('.im-bonus-value')?.value) || 0;
    if (target && value) rows.push({ target, value });
  });
  return rows;
}

function getSelectedItemProps() {
  return ITEM_WEAPON_PROPS.filter(p => {
    const el = document.getElementById('iw-prop-' + p.replace(/[^a-zA-Z]/g,'').toLowerCase());
    return el && el.checked;
  });
}

function setSelectedItemProps(props) {
  ITEM_WEAPON_PROPS.forEach(p => {
    const el = document.getElementById('iw-prop-' + p.replace(/[^a-zA-Z]/g,'').toLowerCase());
    if (el) el.checked = Array.isArray(props) && props.includes(p);
  });
  updateItemPropsLimit();
}

function onItemPropChange() {
  const selected = getSelectedItemProps();
  if (selected.length > 3) {
    document.getElementById('iw-prop-' + selected[selected.length - 1].replace(/[^a-zA-Z]/g,'').toLowerCase()).checked = false;
  }
  updateItemPropsLimit();
}

function updateItemPropsLimit() {
  const selected = getSelectedItemProps();
  const atMax = selected.length >= 3;
  const counter = document.getElementById('im-props-count');
  if (counter) counter.textContent = `(${selected.length}/3)`;
  ITEM_WEAPON_PROPS.forEach(p => {
    const el = document.getElementById('iw-prop-' + p.replace(/[^a-zA-Z]/g,'').toLowerCase());
    if (el) el.disabled = atMax && !el.checked;
  });
}

function calcWeaponAtkStr(magicBonus, props) {
  const strMod = getMod('str'), dexMod = getMod('dex');
  const prof = parseInt(document.querySelector('[data-key="profbonus"]')?.value) || 0;
  const abilityMod = props.includes('Finesse') ? Math.max(strMod, dexMod)
                   : props.includes('Ammunition') ? dexMod : strMod;
  const total = prof + abilityMod + magicBonus;
  return (total >= 0 ? '+' : '') + total;
}

/**
 * Applies the ability + magic bonus to a weapon's damage string.
 *
 * The string may list several typed parts ("1d6 piercing, 2d8 fire"). The bonus
 * belongs to the WEAPON's own damage, so it lands on the first part only —
 * a flaming sword adds Strength to the slashing, not to the fire.
 */
function calcWeaponDmgStr(magicBonus, dmgRaw, props) {
  const strMod = getMod('str'), dexMod = getMod('dex');
  const abilityMod = props.includes('Finesse') ? Math.max(strMod, dexMod)
                   : props.includes('Ammunition') ? dexMod : strMod;
  const raw = (dmgRaw || '1d4').trim();
  const dmgBonus = abilityMod + magicBonus;
  if (dmgBonus === 0) return raw;

  const spec = typeof parseDamageSpec === 'function' ? parseDamageSpec(raw) : null;
  if (!spec) return raw;   // unparseable — leave the user's text alone

  return spec.parts.map((p, i) => {
    const mod = p.modifier + (i === 0 ? dmgBonus : 0);
    const modStr = mod === 0 ? '' : (mod > 0 ? '+' : '') + mod;
    const dice = p.sides ? `${p.count}d${p.sides}${modStr}` : String(p.flat + (i === 0 ? dmgBonus : 0));
    return p.type === DMG_GENERIC ? dice : `${dice} ${p.type}`;
  }).join(', ');
}

function syncWeaponItemToAttacks(item) {
  const props = item.weaponProperties || [];
  const magic = parseInt(item.weaponAtk) || 0;
  const atkStr = calcWeaponAtkStr(magic, props);
  const dmgStr = calcWeaponDmgStr(magic, item.weaponDmg, props);
  const notes = item.notes || '';
  const existing = document.querySelector(`#wpn-tbl tr[data-item-id="${item.id}"]`);
  if (existing) {
    const inp = existing.querySelectorAll('input[type=text], input[type=number]');
    if (inp[0]) inp[0].value = item.name;
    if (inp[1]) inp[1].value = atkStr;
    if (inp[2]) inp[2].value = dmgStr;
    if (inp[3]) inp[3].value = notes;
  } else {
    const tbl = document.getElementById('wpn-tbl');
    const tr = document.createElement('tr');
    tr.dataset.itemId = item.id;
    tr.innerHTML = `<td><input type="text" aria-label="Weapon name" value="${esc(item.name)}"></td><td><div style="display:flex;align-items:center;gap:calc(2px*var(--fs, 1))"><input type="text" aria-label="Attack bonus" value="${esc(atkStr)}" style="width:calc(46px*var(--fs, 1))"><button class="roll-btn" onclick="rollWeaponAtk(this)" title="Roll attack"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg></button></div></td><td><div style="display:flex;align-items:center;gap:calc(2px*var(--fs, 1))"><input type="text" aria-label="Damage" value="${esc(dmgStr)}"><button class="roll-btn" onclick="rollWeaponDmg(this)" title="Roll damage"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-dice"></use></svg></button></div></td><td><input type="text" aria-label="Notes" value="${esc(notes)}"></td><td><button class="del-btn" onclick="delRow(this)"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-close"></use></svg></button></td>`;
    tbl.appendChild(tr);
  }
  renderWeaponsSummary();
}

// Called from recalcAll(): attack rows linked to a weapon item (data-item-id)
// follow STR / DEX / proficiency, like AC follows DEX. Only the attack and
// damage cells change; the name, notes and rows added by hand stay as they are.
// The damage is left alone when the item has no damage dice of its own.
function refreshWeaponAttacks() {
  let changed = false;
  for (const item of items) {
    if (!item || item.itemType !== 'weapon' || item.unidentified) continue;
    const row = document.querySelector(`#wpn-tbl tr[data-item-id="${item.id}"]`);
    if (!row) continue;
    const inp = row.querySelectorAll('input[type=text], input[type=number]');
    const props = item.weaponProperties || [];
    const magic = parseInt(item.weaponAtk) || 0;
    const set = (el, v) => {
      if (!el || el === document.activeElement || el.value === v) return;
      el.value = v; changed = true;
    };
    set(inp[1], calcWeaponAtkStr(magic, props));
    if (String(item.weaponDmg || '').trim()) set(inp[2], calcWeaponDmgStr(magic, item.weaponDmg, props));
  }
  if (changed && typeof renderWeaponsSummary === 'function') renderWeaponsSummary();
}

function itemTypeChange() {
  const t = document.getElementById('im-type').value;
  const isArmor = t === 'armor';
  const isWeapon = t === 'weapon';
  document.getElementById('im-armor-type-wrap').style.display = isArmor ? 'block' : 'none';
  document.getElementById('im-ac-base-wrap').style.display = isArmor ? 'block' : 'none';
  document.getElementById('im-weapon-fields').style.display = isWeapon ? 'block' : 'none';
  if (isWeapon) initItemPropsGrid();
  if (t === 'shield' && parseInt(document.getElementById('im-ac-bonus').value) === 0) {
    document.getElementById('im-ac-bonus').value = '2';
  }
}

function itemAttuneChange() {
  const reqAttune = document.getElementById('im-req-attune').checked;
  document.getElementById('im-attune-wrap').style.display = reqAttune ? 'block' : 'none';
  if (!reqAttune) document.getElementById('im-attuned').checked = false;
}

function saveItemModal() {
  const name = document.getElementById('im-name').value.trim();
  if (!name) { document.getElementById('im-name').focus(); return; }
  const itemType = document.getElementById('im-type').value;
  const item = {
    id: editingItemId !== null ? editingItemId : ++itemIdCounter,
    name,
    itemType,
    weaponAtk: itemType === 'weapon' ? (parseInt(document.getElementById('im-weapon-atk').value) || 0) : 0,
    weaponDmg: itemType === 'weapon' ? document.getElementById('im-weapon-dmg').value.trim() : '',
    weaponProperties: itemType === 'weapon' ? getSelectedItemProps() : [],
    armorType: document.getElementById('im-armor-type').value,
    acBase: parseInt(document.getElementById('im-ac-base').value) || 10,
    value: document.getElementById('im-value').value.trim(),
    equipped: document.getElementById('im-equipped').checked,
    requiresAttunement: document.getElementById('im-req-attune').checked,
    attuned: document.getElementById('im-attuned').checked,
    acBonus: parseInt(document.getElementById('im-ac-bonus').value) || 0,
    initBonus: parseInt(document.getElementById('im-init-bonus').value) || 0,
    speedBonus: parseInt(document.getElementById('im-speed-bonus').value) || 0,
    spellAtkBonus: parseInt(document.getElementById('im-sp-atk-bonus').value) || 0,
    spellDcBonus: parseInt(document.getElementById('im-sp-dc-bonus').value) || 0,
    bonuses: getItemBonusRows(),
    notes: document.getElementById('im-notes').value
  };
  // Charges are stored as how many it holds and how many are gone.
  item.charges = Math.max(0, Math.min(999, parseInt(document.getElementById('im-charges').value) || 0));
  const left = Math.max(0, Math.min(item.charges, parseInt(document.getElementById('im-charges-left').value) || 0));
  item.chargesUsed = item.charges - left;
  item.chargesRecharge = item.charges && document.getElementById('im-charges-long').checked ? 'long' : '';
  if (editingItemId !== null) {
    const idx = items.findIndex(i => i.id === editingItemId);
    // Keep what the form does not show (where the item came from, its picture,
    // whether it is still unidentified) — the form used to drop them on save.
    if (idx >= 0) items[idx] = Object.assign({}, items[idx], item); else items.push(item);
  } else {
    items.push(item);
  }
  if (item.itemType === 'weapon') syncWeaponItemToAttacks(item);
  closeItemModal();
  renderItems();
  renderWeaponsSummary();
  renderEquippedItemsSummary();
  recalcAll();
  scheduleAutoSave();
}

// ── Charges ───────────────────────────────────────────────────────────────────
function itemChargesMax(item)  { return Math.max(0, parseInt(item && item.charges) || 0); }
function itemChargesLeft(item) {
  const max = itemChargesMax(item);
  return Math.max(0, max - Math.min(max, parseInt(item && item.chargesUsed) || 0));
}

// An item's text for a chat card: what it does, cut to fit the chat's 4000
// characters for a formatted message (escaping and <br> make it longer).
function itemChatText(item) {
  const t = String((item && item.notes) || '').trim();
  return t.length > 2400 ? t.slice(0, 2400).replace(/\s+\S*$/, '') + ' …' : t;
}

// Spend one charge and tell the table, with what the item does — as a spell's card does.
function useItemCharge(id) {
  const item = items.find(i => i.id === id);
  if (!item || itemChargesLeft(item) <= 0) return;
  item.chargesUsed = (parseInt(item.chargesUsed) || 0) + 1;
  renderItems();
  scheduleAutoSave();
  const who = getChatSender();
  postToChat({
    sender: who, type: 'text', html: true,
    message: `<strong>${esc(item.name)}</strong><div style="font-size:calc(12px * var(--fs, 1));opacity:.7;margin-top:1px">`
      + `${esc(who)} uses a charge · ${itemChargesLeft(item)} of ${itemChargesMax(item)} left</div>`
      + (itemChatText(item) ? `<div style="margin-top:calc(4px*var(--fs, 1))">${esc(itemChatText(item)).replace(/\n/g, '<br>')}</div>` : ''),
  });
}

function refillItemCharges(id) {
  const item = items.find(i => i.id === id);
  if (!item || !itemChargesMax(item)) return;
  item.chargesUsed = 0;
  renderItems();
  scheduleAutoSave();
}

// A long rest refills the items that say it does. Called from actionRest().
function restItemCharges(type) {
  if (type !== 'long') return 0;
  let changed = 0;
  items.forEach(i => {
    if (i && i.chargesRecharge === 'long' && (parseInt(i.chargesUsed) || 0) !== 0) { i.chargesUsed = 0; changed++; }
  });
  if (changed) renderItems();
  return changed;
}

function toggleItemEquipped(id) {
  const item = items.find(i => i.id === id);
  if (item) { item.equipped = !item.equipped; renderItems(); renderWeaponsSummary(); renderEquippedItemsSummary(); recalcAll(); scheduleAutoSave(); }
  // The row moved to the other group: keep the keyboard on its tick box.
  if (item) [...document.querySelectorAll('#items-body .item-chk')].find(c => c.dataset.item === String(id))?.focus({ preventScroll: true });
}

// ── The row's ⋯ menu (v411): Send to chat, Edit, Delete ───────────────────────
let _itemMenu = null;   // { box, btn }

function closeItemMenu(refocus) {
  if (!_itemMenu) return;
  const { box, btn } = _itemMenu;
  _itemMenu = null;
  box.remove();
  btn.setAttribute('aria-expanded', 'false');
  document.removeEventListener('pointerdown', _itemMenuOutside, true);
  document.removeEventListener('keydown', _itemMenuKey, true);
  window.removeEventListener('scroll', _itemMenuScroll, true);
  if (refocus) btn.focus({ preventScroll: true });
}
function _itemMenuOutside(e) {
  if (_itemMenu && !_itemMenu.box.contains(e.target) && !_itemMenu.btn.contains(e.target)) closeItemMenu(false);
}
function _itemMenuScroll(e) { if (_itemMenu && !_itemMenu.box.contains(e.target)) closeItemMenu(false); }
function _itemMenuKey(e) {
  if (!_itemMenu) return;
  const all = [..._itemMenu.box.querySelectorAll('button')];
  const at = all.indexOf(document.activeElement);
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeItemMenu(true); }
  else if (e.key === 'Tab') closeItemMenu(true);
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
  }
}

function openItemMenu(id, btn) {
  const again = _itemMenu && _itemMenu.btn === btn;
  closeItemMenu(false);
  const item = items.find(i => i.id === id);
  if (again || !item) return;
  const box = document.createElement('div');
  box.className = 'tpl-pop item-menu';
  box.setAttribute('role', 'menu');
  box.setAttribute('aria-label', item.name || 'Item');
  for (const [icon, label, run, danger] of [
    ['chat', 'Send to chat', () => sheetShareItem(id)],
    ['pencil', 'Edit', () => openItemModal(id)],
    ['trash', 'Delete…', () => askDeleteItem(id), true],
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tpl-item' + (danger ? ' danger' : '');
    b.setAttribute('role', 'menuitem');
    b.innerHTML = `<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-${icon}"></use></svg><span>${label}</span>`;
    b.onclick = () => { closeItemMenu(true); run(); };
    box.append(b);
  }
  document.body.append(box);
  const r = btn.getBoundingClientRect();
  box.style.left = Math.max(8, Math.min(r.right - box.offsetWidth, window.innerWidth - box.offsetWidth - 8)) + 'px';
  box.style.top = (r.bottom + 4 + box.offsetHeight > window.innerHeight - 8 ? Math.max(8, r.top - box.offsetHeight - 4) : r.bottom + 4) + 'px';
  btn.setAttribute('aria-expanded', 'true');
  _itemMenu = { box, btn };
  box.querySelector('button').focus({ preventScroll: true });
  document.addEventListener('pointerdown', _itemMenuOutside, true);
  document.addEventListener('keydown', _itemMenuKey, true);
  window.addEventListener('scroll', _itemMenuScroll, true);
}

// Deleting an item had no question until v411.
async function askDeleteItem(id) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  const ok = await confirmDialog({ title: 'Delete item?', message: `Delete "${item.name}" from this sheet? This cannot be undone.`, confirmText: 'Delete', danger: true });
  if (ok) deleteItem(id);
}

function deleteItem(id) {
  const wpnRow = document.querySelector(`#wpn-tbl tr[data-item-id="${id}"]`);
  if (wpnRow) wpnRow.remove();
  items = items.filter(i => i.id !== id);
  renderItems();
  renderWeaponsSummary();
  renderEquippedItemsSummary();
  recalcAll();
  scheduleAutoSave();
}

// ── Send to chat, and giving to another character ─────────────────────────────
function sheetShareItem(id) {
  const item = items.find(i => i.id === id);
  if (item) sheetShareCard(itemChatCard(item));   // js/lib/chat-cards.js
}

// The server moves what it has stored, so edits still waiting for the
// autosave go first. Afterwards the sheet reloads itself: an update arriving
// right after our own save is otherwise ignored for a moment (_suppressSSEReload)
// and the given item would stay on screen, to be saved back on the next edit.
async function _sheetFlushSave() {
  clearTimeout(_autoSaveTimer);
  try { await autoSaveCharacter(); } catch {}
}
async function _sheetReloadAfterGive(r) {
  try {
    const res = await fetch(`/api/characters/${currentCharId}`, { headers: sheetAuthHeaders() });
    if (res.ok) {
      const char = await res.json();
      applyData(char.data || {});
      if (typeof renderShopWallet === 'function') renderShopWallet();
    }
  } catch {}
  if (!r) return;
  // A notice with Undo for 15 seconds; without the notice script, the status line.
  if (typeof notifUndoToast === 'function') {
    notifUndoToast({ kind: 'gift', title: `Gave ${r.to} ${r.given}` }, r,
      { headers: sheetAuthHeaders(), onUndone: () => _sheetReloadAfterGive(null) });
  } else {
    setStatus(`Gave ${r.given} to ${r.to}`, false);
  }
}

async function sheetGiveItem(id) {
  const item = items.find(i => i.id === id);
  if (!item || !currentCharId || typeof openGiveDialog !== 'function') return;
  await _sheetFlushSave();
  openGiveDialog({ fromId: currentCharId, item, headers: sheetAuthHeaders(), onDone: _sheetReloadAfterGive });
}

async function sheetGiveCoins() {
  if (!currentCharId || typeof openGiveDialog !== 'function') return;
  await _sheetFlushSave();
  const n = k => Math.max(0, parseInt(document.querySelector(`[data-key="${k}"]`)?.value) || 0);
  const wallet = { pp: n('pp2'), gp: n('gp'), ep: n('ep'), sp: n('sp'), cp: n('cp') };
  if (!Object.values(wallet).some(Boolean)) { setStatus('No coins to give', true); return; }
  openGiveDialog({ fromId: currentCharId, wallet, headers: sheetAuthHeaders(), onDone: _sheetReloadAfterGive });
}

function openItemDetail(id) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  detailItemId = id;
  document.getElementById('item-detail-title').textContent = item.name;
  const typeLabel = item.itemType === 'armor' ? `${item.armorType} armor`
                  : item.itemType === 'shield' ? 'Shield'
                  : item.itemType === 'weapon' ? 'Weapon'
                  : item.itemType === 'wondrous' || item.itemType === 'item' ? 'Wondrous / Magic Item'
                  : item.itemType === 'potion' ? 'Potion / Consumable'
                  : 'Other';
  const rows = [['Type', typeLabel]];
  if (item.value) rows.push(['Value', item.value]);
  if (item.itemType === 'armor') rows.push(['Base AC', item.acBase]);
  if (item.itemType === 'weapon') {
    const magic = parseInt(item.weaponAtk) || 0;
    if (magic) rows.push(['Magic Bonus', (magic > 0 ? '+' : '') + magic]);
    if (item.weaponDmg) rows.push(['Damage', item.weaponDmg]);
    if ((item.weaponProperties || []).length) rows.push(['Properties', item.weaponProperties.join(', ')]);
  }
  if (item.acBonus)    rows.push(['AC Bonus',         (item.acBonus   > 0 ? '+' : '') + item.acBonus]);
  if (item.initBonus)  rows.push(['Initiative Bonus', (item.initBonus > 0 ? '+' : '') + item.initBonus]);
  if (item.speedBonus) rows.push(['Speed Bonus',      (item.speedBonus > 0 ? '+' : '') + item.speedBonus + ' ft']);
  if (item.spellAtkBonus) rows.push(['Spell Atk Bonus', (item.spellAtkBonus > 0 ? '+' : '') + item.spellAtkBonus]);
  if (item.spellDcBonus)  rows.push(['Spell DC Bonus',  (item.spellDcBonus  > 0 ? '+' : '') + item.spellDcBonus]);
  (item.bonuses || []).forEach(b => {
    if (b && b.value) rows.push([itemBonusTargetLabel(b.target), (b.value > 0 ? '+' : '') + b.value]);
  });
  if (itemChargesMax(item)) {
    rows.push(['Charges', `${itemChargesLeft(item)} of ${itemChargesMax(item)} left`
      + (item.chargesRecharge === 'long' ? ' · refills on a long rest' : '')]);
  }
  rows.push(['Equipped', item.equipped ? 'Yes' : 'No']);
  if (item.requiresAttunement) rows.push(['Attuned', item.attuned ? 'Yes' : 'No']);
  let html = `<table style="width:100%;border-collapse:collapse;font-size:calc(12px * var(--fs, 1))">` +
    rows.map(([k, v]) => `<tr><td style="padding:calc(4px*var(--fs, 1)) calc(6px*var(--fs, 1));color:var(--ash);width:42%">${esc(k)}</td><td style="padding:calc(4px*var(--fs, 1)) calc(6px*var(--fs, 1));font-weight:bold">${esc(String(v))}</td></tr>`).join('') +
    `</table>`;
  // Items claimed or bought from the treasury carry the DM's picture.
  if (item.img || item.imgThumb) {
    html = `<img class="item-detail-img" src="${esc(item.img || item.imgThumb)}" alt=""
      onclick="lightboxOpen('${escJs(item.img || item.imgThumb)}', 'image/*')" title="Show full size">` + html;
  }
  if (item.notes) html += `<div style="margin-top:calc(10px*var(--fs, 1))"><div class="lbl" style="margin-bottom:calc(4px*var(--fs, 1))">Notes</div><div style="font-size:calc(12px * var(--fs, 1));white-space:pre-wrap;line-height:1.5">${esc(item.notes)}</div></div>`;
  document.getElementById('item-detail-body').innerHTML = html;
  document.getElementById('item-detail-modal').style.display = 'flex';
}

function closeItemDetail() {
  document.getElementById('item-detail-modal').style.display = 'none';
  detailItemId = null;
}

function editFromDetail() {
  const id = detailItemId;
  closeItemDetail();
  openItemModal(id);
}

/** Does the item match the search box: its name, kind or notes. */
function itemMatches(item, q) {
  if (!q) return true;
  return [item.name, item.itemType, item.itemType === 'armor' ? item.armorType : '', item.notes]
    .some(v => String(v || '').toLowerCase().includes(q));
}

function renderItems() {
  const body = document.getElementById('items-body');
  if (!body) return;
  closeItemMenu(false);
  if (items.length === 0) {
    body.innerHTML = '<div class="items-empty">No items yet. Press "+ Add item" to begin.</div>';
    return;
  }

  const equipped = items.filter(i => i.equipped);
  const totalAC = equipped.reduce((s, i) => s + (parseInt(i.acBonus) || 0), 0);
  const totalInit = equipped.reduce((s, i) => s + (parseInt(i.initBonus) || 0), 0);
  const totalSpeed = equipped.reduce((s, i) => s + (parseInt(i.speedBonus) || 0), 0);
  const armorItem = equipped.find(i => i.itemType === 'armor');

  let summaryParts = [];
  if (armorItem) summaryParts.push(`${armorItem.name} (base ${armorItem.acBase})`);
  if (totalAC !== 0) summaryParts.push(`AC ${totalAC > 0 ? '+' : ''}${totalAC}`);
  if (totalInit !== 0) summaryParts.push(`Init ${totalInit > 0 ? '+' : ''}${totalInit}`);
  if (totalSpeed !== 0) summaryParts.push(`Spd ${totalSpeed > 0 ? '+' : ''}${totalSpeed} ft`);

  const rowHtml = item => {
    const typeLabel = item.itemType === 'armor' ? `${item.armorType} armor`
                   : item.itemType === 'shield' ? 'shield'
                   : item.itemType === 'weapon' ? 'weapon'
                   : item.itemType === 'wondrous' || item.itemType === 'item' ? 'wondrous'
                   : item.itemType === 'potion' ? 'potion'
                   : 'other';
    const bonusParts = [];
    if (item.itemType === 'armor') bonusParts.push(`AC${item.acBase}`);
    if (item.acBonus) bonusParts.push(`AC${item.acBonus > 0 ? '+' : ''}${item.acBonus}`);
    if (item.initBonus) bonusParts.push(`Init${item.initBonus > 0 ? '+' : ''}${item.initBonus}`);
    if (item.speedBonus) bonusParts.push(`Spd${item.speedBonus > 0 ? '+' : ''}${item.speedBonus}`);
    if (item.spellAtkBonus) bonusParts.push(`SpAtk${item.spellAtkBonus > 0 ? '+' : ''}${item.spellAtkBonus}`);
    if (item.spellDcBonus) bonusParts.push(`SpDC${item.spellDcBonus > 0 ? '+' : ''}${item.spellDcBonus}`);
    const nBonus = (item.bonuses || []).filter(b => b && b.value).length;
    if (nBonus) bonusParts.push(`✦${nBonus}`);
    const bonusStr = bonusParts.join(' ');
    const attuneStr = item.attuned ? ' 🔮' : '';
    const equippedStyle = item.equipped ? 'color:var(--arc-hi);font-weight:bold' : 'color:var(--ash)';
    const valueStr = item.value ? ` · <span style="color:var(--arc)">${esc(item.value)}</span>` : '';
    // An unidentified item under the DM's stand-in name carries no marker in
    // the name itself, so it gets one here.
    const unidStr = item.unidentified && !/\(unidentified\)\s*$/.test(item.name || '')
      ? ' <span class="item-unid" title="Its properties are unknown until the DM identifies it">unidentified</span>' : '';
    const max = itemChargesMax(item), left = itemChargesLeft(item);
    const idLit = esc(JSON.stringify(item.id));
    const chargeStr = max
      ? `<span class="item-charges${left ? '' : ' empty'}" title="Charges left">⚡ ${left}/${max}</span>`
        + `<button class="char-btn item-use" ${left ? '' : 'disabled'} onclick="useItemCharge(${idLit})" title="Use one charge">Use</button>`
        + (left < max ? `<button class="char-btn item-use" onclick="refillItemCharges(${idLit})" title="Restore every charge">Refill</button>` : '')
      : '';

    return `<div class="item-row">
      <input type="checkbox" class="item-chk" data-item="${esc(String(item.id))}" ${item.equipped ? 'checked' : ''} onchange="toggleItemEquipped(${idLit})" title="Equipped" aria-label="${esc(item.name)}: equipped">
      ${item.imgThumb || item.img ? `<img class="item-thumb" src="${esc(item.imgThumb || item.img)}" alt="" loading="lazy" onclick="openItemDetail(${idLit})">` : ''}
      <span class="item-name" style="${equippedStyle};cursor:pointer" onclick="openItemDetail(${idLit})">${esc(item.name)}${attuneStr}${unidStr}</span>
      <span class="item-meta">${esc(typeLabel)}${bonusStr ? ' · ' + esc(bonusStr) : ''}${valueStr}</span>
      ${chargeStr}
      <button type="button" class="char-btn item-give" onclick="sheetGiveItem(${idLit})" title="Give ${esc(item.name)} to another character">Give</button>
      <button type="button" class="char-btn item-more" onclick="openItemMenu(${idLit},this)" aria-haspopup="menu" aria-expanded="false" title="Send to chat, edit or delete" aria-label="More for ${esc(item.name)}"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-more"></use></svg></button>
    </div>`;
  };

  const q = (document.getElementById('items-search')?.value || '').trim().toLowerCase();
  const shown = items.filter(it => itemMatches(it, q));
  const group = (title, list) => list.length
    ? `<h3 class="item-group">${title} <span>${list.length}</span></h3>${list.map(rowHtml).join('')}` : '';
  const rows = group('Equipped', shown.filter(i => i.equipped)) + group('Carried', shown.filter(i => !i.equipped))
    || `<div class="items-empty">No item matches “${esc(q)}”.</div>`;

  const summary = summaryParts.length > 0
    ? `<div style="font-size:calc(12px * var(--fs, 1));color:var(--ash);margin-top:calc(6px*var(--fs, 1));padding-top:calc(4px*var(--fs, 1));border-top:1px solid var(--rule)"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-bolt"></use></svg> Equipped: ${esc(summaryParts.join(' · '))}</div>`
    : '';

  body.innerHTML = rows + summary;
}

function renderWeaponsSummary() {
  // The Main-tab "Weapons & Attacks" summary card was removed. Weapon attacks now
  // live on the Actions tab; any weapon change re-renders that tab's display.
  if (typeof renderActionsTab === 'function') renderActionsTab();
}

function renderEquippedItemsSummary() {
  const el = document.getElementById('main-items-summary');
  if (!el) return;
  const equipped = items.filter(i => i.equipped);
  if (equipped.length === 0) {
    el.innerHTML = '<div style="color:var(--ash);font-size:calc(13px * var(--fs, 1));padding:calc(4px*var(--fs, 1)) 0">No equipped items — add them in the Inventory tab.</div>';
    return;
  }
  const html = equipped.map(item => {
    const typeLabel = item.itemType === 'armor' ? `${item.armorType} armor`
                    : item.itemType === 'shield' ? 'shield'
                    : item.itemType === 'weapon' ? 'weapon'
                    : item.itemType === 'potion' ? 'potion'
                    : 'wondrous';
    const chips = [];
    if (item.itemType === 'armor') chips.push(`<span style="background:var(--rule-hi);padding:1px calc(5px*var(--fs, 1));border-radius:calc(3px*var(--fs, 1));font-size:calc(12px * var(--fs, 1))">Base AC ${esc(item.acBase)}</span>`);
    if (item.acBonus)    chips.push(`<span style="background:var(--rule-hi);padding:1px calc(5px*var(--fs, 1));border-radius:calc(3px*var(--fs, 1));font-size:calc(12px * var(--fs, 1))">AC ${item.acBonus > 0 ? '+' : ''}${esc(item.acBonus)}</span>`);
    if (item.initBonus)  chips.push(`<span style="background:var(--rule-hi);padding:1px calc(5px*var(--fs, 1));border-radius:calc(3px*var(--fs, 1));font-size:calc(12px * var(--fs, 1))">Init ${item.initBonus > 0 ? '+' : ''}${esc(item.initBonus)}</span>`);
    if (item.speedBonus) chips.push(`<span style="background:var(--rule-hi);padding:1px calc(5px*var(--fs, 1));border-radius:calc(3px*var(--fs, 1));font-size:calc(12px * var(--fs, 1))">Speed ${item.speedBonus > 0 ? '+' : ''}${esc(item.speedBonus)} ft</span>`);
    if (item.spellAtkBonus) chips.push(`<span style="background:var(--rule-hi);padding:1px calc(5px*var(--fs, 1));border-radius:calc(3px*var(--fs, 1));font-size:calc(12px * var(--fs, 1))">Spell Atk ${item.spellAtkBonus > 0 ? '+' : ''}${esc(item.spellAtkBonus)}</span>`);
    if (item.spellDcBonus)  chips.push(`<span style="background:var(--rule-hi);padding:1px calc(5px*var(--fs, 1));border-radius:calc(3px*var(--fs, 1));font-size:calc(12px * var(--fs, 1))">Spell DC ${item.spellDcBonus > 0 ? '+' : ''}${esc(item.spellDcBonus)}</span>`);
    (item.bonuses || []).forEach(b => {
      if (b && b.value) chips.push(`<span style="background:var(--rule-hi);padding:1px calc(5px*var(--fs, 1));border-radius:calc(3px*var(--fs, 1));font-size:calc(12px * var(--fs, 1))">${esc(itemBonusTargetLabel(b.target))} ${b.value > 0 ? '+' : ''}${esc(b.value)}</span>`);
    });
    const attuneStr = item.attuned ? ' 🔮' : '';
    const notesSnip = item.notes ? `<div style="font-size:calc(12px * var(--fs, 1));color:var(--ash);margin-top:calc(2px*var(--fs, 1))">${esc(item.notes.slice(0,80))}${item.notes.length > 80 ? '…' : ''}</div>` : '';
    return `<div style="display:flex;align-items:flex-start;gap:calc(6px*var(--fs, 1));padding:calc(4px*var(--fs, 1)) 0;border-bottom:1px solid var(--rule)">
      <div style="flex:1;min-width:0">
        <span style="font-weight:bold;color:var(--arc-hi);cursor:pointer" onclick="showTab('inventory',document.querySelector('.tab[onclick*=inventory]'));openItemDetail(${esc(JSON.stringify(item.id))})">${esc(item.name)}${attuneStr}</span>
        <span style="color:var(--ash);font-size:calc(12px * var(--fs, 1));margin-left:calc(4px*var(--fs, 1))">${esc(typeLabel)}</span>
        ${chips.length ? `<div style="display:flex;flex-wrap:wrap;gap:calc(3px*var(--fs, 1));margin-top:calc(3px*var(--fs, 1))">${chips.join('')}</div>` : ''}
        ${notesSnip}
      </div>
    </div>`;
  }).join('');
  el.innerHTML = html;
}
