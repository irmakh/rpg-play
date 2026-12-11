// Written by Irmak Hakman — 2026-12-11 15:10
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Wire proficiency checkboxes + derived inputs to recalcAll ─────────────────
document.querySelectorAll('[data-key^="sk-prof-"], [data-key^="sk-exp-"], [data-key^="save-prof-"]').forEach(el => {
  el.addEventListener('change', recalcAll);
});
document.querySelector('[data-key="profbonus"]')?.addEventListener('input', recalcAll);
document.querySelector('[data-key="sp-ability"]')?.addEventListener('input', recalcAll);
document.querySelector('[data-key="init-bonus"]')?.addEventListener('input', recalcAll);
document.querySelector('[data-key="ac-bonus"]')?.addEventListener('input', recalcAll);
document.querySelector('[data-key="speed-bonus"]')?.addEventListener('input', recalcAll);
// Feats such as Alert change initiative (featInitiativeBonus in spell-data.js).
['feats', 'features', 'traits'].forEach(k => document.querySelector(`[data-key="${k}"]`)?.addEventListener('input', recalcAll));
document.querySelector('[data-key="level"]')?.addEventListener('input', () => { recalcProfBonus(); recalcAll(); recalcPreparedCount(); });

// ── Keyboard shortcuts ────────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (document.getElementById('adv-modal').style.display === 'flex') {
    if      (e.key === 'a' || e.key === 'A') { e.preventDefault(); confirmRoll('adv'); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); confirmRoll('norm'); }
    else if (e.key === 'd' || e.key === 'D') { e.preventDefault(); confirmRoll('dis'); }
    else if (e.key === 'Escape') advClose();
    return;
  }
  if (e.key !== 'Escape') return;
  if (document.getElementById('unlock-screen').style.display !== 'none') unlockCancel();
  else if (document.getElementById('pw-modal').style.display !== 'none') pwClose();
  else if (document.getElementById('nc-modal').style.display !== 'none') ncClose();
  else if (document.getElementById('shop-detail-modal').style.display !== 'none') closeShopDetail();
  else if (document.getElementById('item-detail-modal').style.display !== 'none') closeItemDetail();
  else if (document.getElementById('item-modal').style.display !== 'none') closeItemModal();
  else if (document.getElementById('loot-add-modal').style.display !== 'none') closeLootAddModal();
  else if (document.getElementById('media-lightbox')) lightboxClose();
});

document.getElementById('wpn-tbl').addEventListener('input', renderWeaponsSummary);

// Auto-save: any input/change inside the character body schedules a save
const _charBody = document.getElementById('char-body');
if (_charBody) {
  _charBody.addEventListener('input',  scheduleAutoSave);
  _charBody.addEventListener('change', scheduleAutoSave);
}

initRollClickHandlers();
loadCharacterList(true);
// Initiative data loaded on first panel open — panel starts collapsed so no need to fetch upfront
