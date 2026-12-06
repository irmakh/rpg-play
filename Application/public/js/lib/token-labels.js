// Written by Irmak Hakman — 2026-12-06 20:40
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Where token names go on a crowded map (v393) ─────────────────────────────
// A name used to hang under its token at full size, up to 10em wide and wrapped
// onto several lines, in a layer above every token - so on a busy map it sat
// right on top of the token in the square below. This decides, for each label,
// whether it shows in full, shrinks to one line, moves beside the token, or
// hides (the HP bar stays).
//
//   layoutTokenLabels(items, obstacles, mode) -> { [id]: { show, side } }
//     items      [{ id, box:{x,y,w,h}, full:{w,h}, compact:{w,h}, gap, pinned }]
//                box     the token's square, in map pixels
//                full    the label's size shown in full; compact: on one line
//                gap     space between the token's edge and the label below it
//                        (the HP bar sits in it)
//                pinned  always in full: selected, whose turn it is
//     obstacles  [{ id, x, y, w, h }] tokens a label must not cover (its own
//                token is skipped by id)
//     mode       'auto' | 'always' | 'hover'
//     show       'full' | 'compact' | 'none'
//     side       'below' | 'above' | 'right' | 'left'
//
// Pinned labels are placed first and may cover things - you never lose who is
// selected or whose turn it is. Every other label takes the first spot that
// covers no other token and no label already placed.

const TOKEN_LABEL_MODES = ['auto', 'always', 'hover'];

/** The box a label of size {w,h} takes when put on `side` of token box `b`. */
function tokenLabelRect(b, size, side, gap) {
  const g = gap || 0;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  if (side === 'above') return { x: cx - size.w / 2, y: b.y - 2 - size.h, w: size.w, h: size.h };
  if (side === 'right') return { x: b.x + b.w + 2, y: cy - size.h / 2, w: size.w, h: size.h };
  if (side === 'left')  return { x: b.x - 2 - size.w, y: cy - size.h / 2, w: size.w, h: size.h };
  return { x: cx - size.w / 2, y: b.y + b.h + g, w: size.w, h: size.h };
}

function _tlOverlap(a, b) {
  // A pixel of touching is not covering: labels butted up against a token's
  // edge are fine.
  return a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
}

function layoutTokenLabels(items, obstacles, mode) {
  const out = {};
  const list = Array.isArray(items) ? items : [];
  const obs = Array.isArray(obstacles) ? obstacles : [];
  const m = TOKEN_LABEL_MODES.includes(mode) ? mode : 'auto';
  const placed = [];
  const order = list.filter(it => it.pinned).concat(list.filter(it => !it.pinned));
  for (const it of order) {
    if (m === 'always' || it.pinned) {
      out[it.id] = { show: 'full', side: 'below' };
      placed.push(tokenLabelRect(it.box, it.full, 'below', it.gap));
      continue;
    }
    if (m === 'hover') { out[it.id] = { show: 'none', side: 'below' }; continue; }
    const tries = [['full', 'below'], ['compact', 'below'], ['compact', 'above'], ['compact', 'right'], ['compact', 'left']];
    let got = null;
    for (const [show, side] of tries) {
      const r = tokenLabelRect(it.box, show === 'full' ? it.full : it.compact, side, it.gap);
      if (obs.some(o => o.id !== it.id && _tlOverlap(r, o))) continue;
      if (placed.some(p => _tlOverlap(r, p))) continue;
      got = { show, side, r };
      break;
    }
    if (got) { out[it.id] = { show: got.show, side: got.side }; placed.push(got.r); }
    else out[it.id] = { show: 'none', side: 'below' };
  }
  return out;
}
