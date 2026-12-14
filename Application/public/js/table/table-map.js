// Written by Irmak Hakman — 2026-12-14 19:42
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Map loading overlay ───────────────────────────────────────────────────────
function showMapLoadingOverlay() {
  const el = document.getElementById('map-loading-overlay');
  if (el) el.style.display = 'flex';
}
function hideMapLoadingOverlay() {
  const el = document.getElementById('map-loading-overlay');
  if (el) el.style.display = 'none';
}

// ── Canvas setup ──────────────────────────────────────────────────────────────
const canvasArea    = document.getElementById('canvas-area');
const canvasWrap    = document.getElementById('canvas-content-wrap');
const gridCanvas    = document.getElementById('grid-canvas');
const fogCanvas     = document.getElementById('fog-canvas');
const overlayCanvas = document.getElementById('overlay-canvas');
const drawingCanvas = document.getElementById('drawing-canvas');
const tokenLayer      = document.getElementById('token-layer');
const tokenLayerBg    = document.getElementById('token-layer-bg');
const tokenLabelLayer = document.getElementById('token-label-layer');
const mapImg        = document.getElementById('map-img');
const gCtx = gridCanvas.getContext('2d');
const fCtx = fogCanvas.getContext('2d');
const itemsCanvas = document.getElementById('items-canvas');
const iCtx = itemsCanvas ? itemsCanvas.getContext('2d') : null;
const oCtx = overlayCanvas.getContext('2d');
const dCtx = drawingCanvas.getContext('2d');

function resizeCanvases(w, h) {
  const W = Math.max(w, 600);
  const H = Math.max(h, 400);
  gridCanvas.width = W; gridCanvas.height = H;
  fogCanvas.width = W; fogCanvas.height = H;
  if (itemsCanvas) { itemsCanvas.width = W; itemsCanvas.height = H; }
  drawingCanvas.width = W; drawingCanvas.height = H;
  overlayCanvas.width = W; overlayCanvas.height = H;
  tokenLayer.style.width = W + 'px';
  tokenLayer.style.height = H + 'px';
  tokenLayerBg.style.width = W + 'px';
  tokenLayerBg.style.height = H + 'px';
  if (mapImg) {
    mapImg.style.width = W + 'px';
    mapImg.style.height = H + 'px';
  }
  centerMap();
}

function getCanvasSize() {
  const cs = tableState.cellSize || 50;
  const w = tableState.mapWidth || cs * 30;
  const h = tableState.mapHeight || cs * 20;
  return { w: Math.max(w, 600), h: Math.max(h, 400) };
}

// ── Grid rendering ────────────────────────────────────────────────────────────
function renderGrid(highlightCells) {
  const { w, h } = getCanvasSize();
  const cs = tableState.cellSize || 50;
  const ox = tableState.offsetX || 0;
  const oy = tableState.offsetY || 0;
  gCtx.clearRect(0, 0, w, h);

  // Highlight reachable cells
  if (highlightCells && highlightCells.size > 0) {
    gCtx.fillStyle = 'rgba(100,220,100,0.15)';
    for (const key of highlightCells) {
      const [cx, cy] = key.split(',').map(Number);
      gCtx.fillRect(ox + cx * cs, oy + cy * cs, cs, cs);
    }
    gCtx.strokeStyle = 'rgba(100,220,100,0.4)';
    gCtx.lineWidth = 1;
    for (const key of highlightCells) {
      const [cx, cy] = key.split(',').map(Number);
      gCtx.strokeRect(ox + cx * cs + 0.5, oy + cy * cs + 0.5, cs - 1, cs - 1);
    }
  }

  // Grid lines
  gCtx.strokeStyle = 'rgba(255,255,255,0.45)';
  gCtx.lineWidth = 1;
  const startX = (ox % cs + cs) % cs;
  for (let x = startX; x <= w; x += cs) {
    gCtx.beginPath(); gCtx.moveTo(x, 0); gCtx.lineTo(x, h); gCtx.stroke();
  }
  const startY = (oy % cs + cs) % cs;
  for (let y = startY; y <= h; y += cs) {
    gCtx.beginPath(); gCtx.moveTo(0, y); gCtx.lineTo(w, y); gCtx.stroke();
  }
}

// ── Token rendering ───────────────────────────────────────────────────────────
function tokenToPixel(col, row) {
  const cs = tableState.cellSize || 50;
  return {
    x: (tableState.offsetX || 0) + col * cs + cs / 2,
    y: (tableState.offsetY || 0) + row * cs + cs / 2
  };
}

function canvasToGrid(canvasX, canvasY) {
  const cs = tableState.cellSize || 50;
  return {
    x: Math.floor((canvasX - (tableState.offsetX || 0)) / cs),
    y: Math.floor((canvasY - (tableState.offsetY || 0)) / cs)
  };
}

function getCanvasPos(e) {
  // Measure from the content wrapper's own rect: getBoundingClientRect already
  // reflects scroll position, the scale() transform, AND the inline-block line-box
  // gap. Measuring from #canvas-area instead assumed the wrapper sat at its (0,0),
  // which was off by the inline-block gap (~10px) and shifted every click.
  const rect = canvasWrap.getBoundingClientRect();
  const scale = zoomPct / 100;
  return {
    x: (e.clientX - rect.left) / scale,
    y: (e.clientY - rect.top)  / scale
  };
}

// ── Zoom ──────────────────────────────────────────────────────────────────────
function applyZoom(pct) {
  zoomPct = Math.max(50, Math.min(200, pct));
  const scale = zoomPct / 100;
  if (canvasWrap) {
    canvasWrap.style.transform = `scale(${scale})`;
    canvasWrap.style.transformOrigin = 'top left';
  }
  centerMap();
  const slider = document.getElementById('slider-zoom');
  if (slider) slider.value = zoomPct;
  const lbl = document.getElementById('zoom-val');
  if (lbl) lbl.textContent = zoomPct + '%';
  renderItems();   // item and note text keeps a readable size on screen at any zoom
  if (drawings.some(s => s.type === 'area')) renderDrawings();   // so does an area's size label
}

// A map smaller than the map area sits in its middle, not stuck to the top-left
// corner; one larger than it starts at the edge and scrolls as before. Done with
// margins on the scaled wrapper, so getCanvasPos() (which measures the wrapper)
// and the scroll range both follow without further changes.
function centerMap() {
  if (!canvasWrap || !canvasArea) return;
  // The canvases hold the map's real size (resizeCanvases sets them all alike).
  const w = overlayCanvas.width, h = overlayCanvas.height;
  const scale = zoomPct / 100;
  // The wrapper is an inline-block, so it sits a line-box gap below the top;
  // take that off, or a map that just fits would get a scrollbar.
  const gapX = canvasWrap.offsetLeft - (parseFloat(canvasWrap.style.marginLeft) || 0);
  const gapY = canvasWrap.offsetTop  - (parseFloat(canvasWrap.style.marginTop)  || 0);
  const padX = Math.max(0, Math.floor((canvasArea.clientWidth  - w * scale) / 2 - gapX));
  const padY = Math.max(0, Math.floor((canvasArea.clientHeight - h * scale) / 2 - gapY));
  canvasWrap.style.marginLeft = padX + 'px';
  canvasWrap.style.marginTop  = padY + 'px';
}
if (typeof ResizeObserver === 'function' && canvasArea) new ResizeObserver(() => centerMap()).observe(canvasArea);
document.getElementById('slider-zoom')?.addEventListener('input', e => applyZoom(parseInt(e.target.value) || 100));
document.getElementById('btn-zoom-in')?.addEventListener('click',  () => applyZoom(zoomPct + 10));
document.getElementById('btn-zoom-out')?.addEventListener('click', () => applyZoom(zoomPct - 10));

// ── Fog rendering ─────────────────────────────────────────────────────────────
function renderFog() {
  const { w, h } = getCanvasSize();
  fCtx.clearRect(0, 0, w, h);
  const cs = tableState.cellSize || 50;
  const ox = tableState.offsetX || 0, oy = tableState.offsetY || 0;
  for (const r of fogRegions) {
    const px = ox + r.x * cs, py = oy + r.y * cs, pw = r.w * cs, ph = r.h * cs;
    if (r.visible) {
      if (isDM()) {
        fCtx.fillStyle = 'rgba(0,200,100,0.1)';
        fCtx.fillRect(px, py, pw, ph);
        // Label on revealed region (DM only)
        if (r.label) {
          fCtx.font = 'bold 11px Segoe UI';
          fCtx.textAlign = 'center';
          fCtx.textBaseline = 'middle';
          fCtx.shadowColor = '#000'; fCtx.shadowBlur = 3;
          fCtx.fillStyle = 'rgba(0,200,100,0.85)';
          fCtx.fillText(r.label, px + pw / 2, py + ph / 2);
          fCtx.shadowBlur = 0; fCtx.textBaseline = 'alphabetic';
        }
      }
    } else {
      fCtx.fillStyle = isDM() ? 'rgba(0,0,0,0.45)' : '#000';
      fCtx.fillRect(px, py, pw, ph);
      // Label only for DM on hidden regions
      if (r.label && isDM()) {
        fCtx.font = 'bold 11px Segoe UI';
        fCtx.textAlign = 'center';
        fCtx.textBaseline = 'middle';
        fCtx.shadowColor = '#000'; fCtx.shadowBlur = 3;
        fCtx.fillStyle = 'rgba(140,158,255,0.9)';
        fCtx.fillText(r.label, px + pw / 2, py + ph / 2);
        fCtx.shadowBlur = 0; fCtx.textBaseline = 'alphabetic';
      }
    }
  }
}

function applyFogRegions(regions) {
  fogRegions = Array.isArray(regions) ? regions : [];
  renderFog();
}

async function revealFogRegion(regionId) {
  try {
    const res = await fetch(`/api/table/fog/${regionId}/reveal`, { method: 'POST', headers: { 'X-Master-Password': masterPw } });
    if (!res.ok) showToast('Failed to reveal region.', true);
  } catch { showToast('Connection error.', true); }
}

async function hideFogRegion(regionId) {
  try {
    const res = await fetch(`/api/table/fog/${regionId}/hide`, { method: 'POST', headers: { 'X-Master-Password': masterPw } });
    if (!res.ok) showToast('Failed to hide region.', true);
  } catch { showToast('Connection error.', true); }
}

// ── Hidden Items rendering ─────────────────────────────────────────────────────
const ITEM_ICONS = { trap: '⚠', chest: '◈', door: '▭', note: '✎', other: '◉' };

function renderItems() {
  if (!iCtx) return;
  const { w, h } = getCanvasSize();
  iCtx.clearRect(0, 0, w, h);
  const cs = tableState.cellSize || 50;
  const ox = tableState.offsetX || 0, oy = tableState.offsetY || 0;
  for (const item of hiddenItems) {
    if (!isDM() && !item.visible) continue;
    const iw = (item.w || 1) * cs, ih = (item.h || 1) * cs;
    const px = ox + item.x * cs, py = oy + item.y * cs;
    if (item.visible) {
      iCtx.fillStyle = isDM() ? 'rgba(0,200,100,0.2)' : 'rgba(0,200,100,0.15)';
      iCtx.strokeStyle = 'rgba(0,200,100,0.85)';
    } else {
      iCtx.fillStyle = 'rgba(220,60,60,0.2)';
      iCtx.strokeStyle = 'rgba(220,60,60,0.85)';
    }
    iCtx.fillRect(px, py, iw, ih);
    iCtx.lineWidth = 1.5;
    iCtx.setLineDash([4, 3]);
    iCtx.strokeRect(px, py, iw, ih);
    iCtx.setLineDash([]);
    // Icon and label sized to the cell and the zoom (js/lib/map-item-text.js).
    drawMapItemText(iCtx, {
      x: px, y: py, iw, ih, w: item.w, h: item.h, cellPx: cs, zoom: zoomPct / 100,
      icon: ITEM_ICONS[item.type] || '?',
      iconColour: item.visible ? 'rgba(255,255,255,0.95)' : 'rgba(255,190,190,0.98)',
      label: isDM() ? item.label : '',
      labelColour: 'rgba(255,210,120,0.98)',
    });
  }
  if (typeof drawMapNotes === 'function') drawMapNotes(iCtx);
}

function applyHiddenItems(items) {
  hiddenItems = Array.isArray(items) ? items : [];
  renderItems();
}


async function revealItem(itemId) {
  try {
    const res = await fetch(`/api/table/items/${itemId}/reveal`, { method: 'POST', headers: { 'X-Master-Password': masterPw } });
    if (!res.ok) showToast('Failed to reveal item.', true);
  } catch { showToast('Connection error.', true); }
}

async function hideItem(itemId) {
  try {
    const res = await fetch(`/api/table/items/${itemId}/hide`, { method: 'POST', headers: { 'X-Master-Password': masterPw } });
    if (!res.ok) showToast('Failed to hide item.', true);
  } catch { showToast('Connection error.', true); }
}

// ── Map context menu (click fog region / hidden item to reveal/hide) ──────────
let _mapCtxMenu = null;

function _dismissMapCtxMenu() {
  if (_mapCtxMenu) { _mapCtxMenu.remove(); _mapCtxMenu = null; }
}

/**
 * Where a map menu of size w x h goes for a click at cx, cy: right of the
 * click, pushed back inside the screen. With `flip` (a note, which can be wide)
 * it goes to the left of the click when only that side has room, so it does not
 * cover what was clicked.
 */
function mapMenuPos(cx, cy, w, h, vw, vh, flip) {
  const right = cx + 8, left = cx - 8 - w;
  const x = flip && right + w > vw - 8 && left >= 8 ? left : right;
  return {
    left: Math.max(8, Math.min(x, vw - w - 8)),
    top:  Math.max(8, Math.min(cy - 10, vh - h - 8)),
  };
}

function _showMapCtxMenu(cx, cy, html) {
  _dismissMapCtxMenu();
  const div = document.createElement('div');
  // Position is per-click, so it stays inline; everything else is in table.css
  // (.mctx) so the menu uses the same border token as the rest of the app -
  // this used to hardcode a blue rgba(140,158,255,.4) hairline of its own.
  div.className = 'mctx';
  div.style.cssText = 'position:fixed;z-index:9999';
  div.innerHTML = html;
  document.body.appendChild(div);
  _mapCtxMenu = div;
  const hasNote = typeof fitNoteMenu === 'function' && fitNoteMenu(div);
  const place = () => {
    const p = mapMenuPos(cx, cy, div.offsetWidth || 160, div.offsetHeight || 90, window.innerWidth, window.innerHeight, hasNote);
    div.style.left = p.left + 'px';
    div.style.top  = p.top + 'px';
  };
  place();
  // A note grows when its translation arrives; keep it on the screen then too.
  if (hasNote && window.ResizeObserver) new ResizeObserver(place).observe(div);
  const dismiss = e => { if (!div.contains(e.target)) { _dismissMapCtxMenu(); document.removeEventListener('pointerdown', dismiss, true); } };
  setTimeout(() => document.addEventListener('pointerdown', dismiss, true), 10);
}

/** One fog region in the map menu: what it is, who can see it, and the switch. */
function _mctxFogBody(r) {
  return `<div class="mctx-kind">Fog Region</div>`
    + `<div class="mctx-name">${esc(r.label || 'Region')}</div>`
    + `<div class="mctx-state" style="color:${r.visible ? 'var(--verdigris)' : 'var(--ash)'}">`
    +   (r.visible
        ? '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye"></use></svg> Revealed to players'
        : '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye-off"></use></svg> Hidden from players')
    + `</div>`
    + (r.visible
      ? `<button class="btn sm mctx-go" onclick="_dismissMapCtxMenu();hideFogRegion('${escJs(r.id)}')"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye-off"></use></svg> Hide Region</button>`
      : `<button class="btn sm mctx-go mctx-reveal" onclick="_dismissMapCtxMenu();revealFogRegion('${escJs(r.id)}')"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye"></use></svg> Reveal Region</button>`);
}

/** One hidden item in the map menu. */
function _mctxItemBody(item) {
  const ico = ITEM_ICONS[item.type] || '?';
  return `<div class="mctx-kind">${ico} Hidden Item</div>`
    + `<div class="mctx-name">${esc(item.label || 'Item')}</div>`
    + (item.description ? `<div class="mctx-desc" data-xl>${esc(item.description)}</div>` : '')
    + `<div class="mctx-state" style="color:${item.visible ? 'var(--verdigris)' : 'var(--blood)'}">`
    +   (item.visible
        ? '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye"></use></svg> Revealed to players'
        : '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye-off"></use></svg> Hidden from players')
    + `</div>`
    + (item.visible
      ? `<button class="btn sm mctx-go" onclick="_dismissMapCtxMenu();hideItem('${escJs(item.id)}')"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye-off"></use></svg> Hide Item</button>`
      : `<button class="btn sm mctx-go mctx-reveal" onclick="_dismissMapCtxMenu();revealItem('${escJs(item.id)}')"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-eye"></use></svg> Reveal Item</button>`);
}

/**
 * Everything the DM can act on at one map cell, topmost first.
 *
 * Fog regions and hidden items overlap freely - a trapped chest inside a fogged
 * room is the normal case, and regions are often nested. This used to return on
 * the FIRST fog region it hit and never looked at items at all once one matched,
 * so anything underneath was simply unreachable from the map. Every layer under
 * the cursor is collected instead, and the menu lists them all.
 *
 * Order follows what is painted on top: the items canvas sits above the fog
 * canvas (z-index 7 vs 5), and within each, later entries are drawn over
 * earlier ones - so both lists are walked back to front.
 */
function _mapLayersAt(gx, gy, px, py) {
  // DM notes are drawn above everything else on the items canvas.
  const layers = (px === undefined || typeof noteLayersAt !== 'function') ? [] : noteLayersAt(px, py);
  for (let i = hiddenItems.length - 1; i >= 0; i--) {
    const it = hiddenItems[i];
    const iw = it.w || 1, ih = it.h || 1;
    if (gx >= it.x && gx < it.x + iw && gy >= it.y && gy < it.y + ih) {
      layers.push({ kind: 'item', body: () => _mctxItemBody(it) });
    }
  }
  for (let i = fogRegions.length - 1; i >= 0; i--) {
    const r = fogRegions[i];
    if (gx >= r.x && gx < r.x + r.w && gy >= r.y && gy < r.y + r.h) {
      layers.push({ kind: 'fog', body: () => _mctxFogBody(r) });
    }
  }
  return layers;
}

canvasArea.addEventListener('click', e => {
  if (!isDM() || currentTool !== 'move') return;
  if (e.target.closest('.token')) return; // token click — handled separately
  const pos = getCanvasPos(e);
  const grid = canvasToGrid(pos.x, pos.y);

  const layers = _mapLayersAt(grid.x, grid.y, pos.x, pos.y);
  if (!layers.length) { _dismissMapCtxMenu(); return; }

  // One layer keeps the plain single-subject menu it has always had; only a
  // genuine stack gets the count and the dividers.
  const html = layers.length === 1
    ? layers[0].body()
    : `<div class="mctx-count">${layers.length} layers here</div>`
      + `<div class="mctx-stack">`
      + layers.map(l => `<div class="mctx-layer">${l.body()}</div>`).join('')
      + `</div>`;

  _showMapCtxMenu(e.clientX, e.clientY, html);
});

// ── Token rendering ───────────────────────────────────────────────────────────
function renderTokens() {
  // Remove old token divs from both layers
  tokenLayer.querySelectorAll('.token').forEach(el => el.remove());
  tokenLayerBg.querySelectorAll('.token').forEach(el => el.remove());
  tokenLabelLayer.innerHTML = '';

  const activeTokId = getActiveTurnTokenId();
  const labelled = [];   // for _layoutTokenLabels, after every token is drawn
  const cs = tableState.cellSize || 50;
  const ox = tableState.offsetX || 0, oy = tableState.offsetY || 0;

  for (const tok of tokens) {
    // A hidden token is drawn for the DM and for whoever it belongs to (faded,
    // below) - the server sends it to no one else. Its owner has to see it to
    // show it again, e.g. a companion they hid.
    if (!tok.visible && !isMyToken(tok)) continue;
    const sizeMult = tok.tokenSize || 1;
    const size = Math.round(sizeMult * cs - 4);
    const tokLeft = ox + (tok.x || 0) * cs + 2;
    const tokTop  = oy + (tok.y || 0) * cs + 2;
    const isSelected = tok.id === selectedTokenId;
    const isBulkSelected = bulkTokenIds.has(tok.id);
    // Label sizes follow the token (see tokenLabelMetrics); table.css reads them
    // from these two custom properties on whichever element holds the label.
    const lm = tokenLabelMetrics(cs, sizeMult);
    const labelVars = `--tk-fs:${lm.font}px;--tk-bar:${lm.bar}px`;
    const div = document.createElement('div');
    div.className = 'token' + (tok.id === activeTokId ? ' active-turn' : '');
    div.dataset.id = tok.id;
    div.style.cssText = [
      `width:${size}px`, `height:${size}px`,
      `left:${tokLeft}px`, `top:${tokTop}px`,
      `background:${tok.color || '#555'}`,
      (tok.portraitThumb || tok.portrait) ? `background-image:url('${tok.portraitThumb || tok.portrait}')` : '',
      (tok.portraitThumb || tok.portrait) ? `background-size:cover` : '',
      (tok.portraitThumb || tok.portrait) ? `background-position:center` : '',
      `border:3px solid ${tokenRingColor(tok.type || 'custom')}`,
      `font-size:${Math.round(Math.max(11, size * 0.28))}px`,
      labelVars,
      isSelected ? `box-shadow:0 0 0 3px #fff,0 0 10px 4px rgba(255,255,255,0.7)` : isBulkSelected ? `box-shadow:0 0 0 3px #00e5ff,0 0 8px 3px rgba(0,229,255,0.5)` : '',
      tok.visible === false ? 'opacity:0.5' : ''
    ].filter(Boolean).join(';');
    const dn = tokDisplayName(tok);
    const showFullInfo = isDM() || tok.type !== 'monster' || !!tok.assignedCharId;
    if (!tok.portraitThumb && !tok.portrait) div.textContent = initials(dn);
    const hpStr = showFullInfo ? ` | HP: ${tok.hpCurrent||0}/${tok.hpMax||0} | Speed: ${tok.speed||30}ft` : '';
    div.title = `${dn}${hpStr}${tok.id === activeTokId ? ' | YOUR TURN' : ''}`;

    const hpPct = (tok.hpMax || 0) > 0 ? Math.max(0, Math.min(1, (tok.hpCurrent || 0) / tok.hpMax)) : 0;
    const bar = document.createElement('div');
    bar.className = 'token-hp-bar';
    bar.innerHTML = `<div class="token-hp-fill" style="width:${hpPct*100}%;background:${hpBarColor(hpPct)}"></div>`;

    const label = document.createElement('div');
    label.className = 'token-name';
    // The name in its own span, so a squeezed label can cut it short with "…"
    // and still show the "+N" marker beside it.
    const nameSpan = document.createElement('span');
    nameSpan.className = 'tk-nm';
    nameSpan.textContent = dn;
    label.appendChild(nameSpan);
    let extras = 0;   // lines a one-line label leaves out: controller, conditions
    // Controller badge (shown for all player-assigned tokens)
    const ownerId = tok.assignedCharId || (tok.type !== 'monster' ? tok.linkedId : '');
    const ownerChar = ownerId ? _charList.find(c => c.id === ownerId) : null;
    if (ownerChar && ownerChar.name !== dn) {
      const ctrlLabel = document.createElement('div');
      ctrlLabel.className = 'token-controller';
      ctrlLabel.textContent = ownerChar.name;
      label.appendChild(ctrlLabel);
      extras++;
    }

    const conds = parseConditions(tok.conditions);
    if (conds.length > 0 || tok.concentration) {
      const condDiv = document.createElement('div');
      condDiv.className = 'token-conditions';
      // A timed condition shows its rounds left ("PSN 2"); concentration a "C".
      const timers = typeof tokTimers === 'function' ? tokTimers(tok) : {};
      condDiv.innerHTML = conds.map(c => {
        const t = timers[c];
        const ab = COND_ABBREV[c] || String(c).slice(0,3).toUpperCase();
        return `<span title="${esc(c)}${t ? `, ${t.rounds} round${t.rounds === 1 ? '' : 's'} left` : ''}">${esc(ab)}${t ? ' ' + t.rounds : ''}</span>`;
      }).join('')
        + (tok.concentration ? `<span class="tok-conc" title="Concentrating on ${esc(tok.concentration)}">C</span>` : '');
      // Under the name (and the controller's), not above the token where it
      // covered whatever stood in the square above.
      label.appendChild(condDiv);
      extras += conds.length + (tok.concentration ? 1 : 0);
    }
    if (extras) {
      const more = document.createElement('span');
      more.className = 'tk-more';
      more.textContent = '+' + extras;
      label.appendChild(more);
    }

    attachTokenEvents(div, tok);
    // Player-assigned monsters are treated like player tokens (above fog).
    // Unassigned monsters sit behind fog for non-DM so fog can cover them.
    const behindFog = !isDM() && tok.type === 'monster' && !tok.assignedCharId;
    (behindFog ? tokenLayerBg : tokenLayer).appendChild(div);

    // Labels for fog-managed monster tokens stay inside the token div so fog
    // covers them correctly. All other tokens get labels in a dedicated label
    // layer (z-index 11) so they're never obscured when tokens overlap.
    let holder = div;
    const cw = Math.max(size, cs);   // widest a one-line label may be
    if (behindFog) {
      div.appendChild(bar);
      div.appendChild(label);
      div.style.setProperty('--tk-cw', cw + 'px');
    } else {
      const labelWrap = document.createElement('div');
      labelWrap.style.cssText = `position:absolute;left:${tokLeft}px;top:${tokTop}px;width:${size}px;height:${size}px;pointer-events:none;${labelVars};--tk-cw:${cw}px`;
      labelWrap.appendChild(bar);
      labelWrap.appendChild(label);
      tokenLabelLayer.appendChild(labelWrap);
      holder = labelWrap;
    }
    // Pointing at a token shows its name in full, over its neighbours.
    div.addEventListener('mouseenter', () => { _tkHoverId = tok.id; _tkLabelHover(label, holder, true); });
    div.addEventListener('mouseleave', () => {
      if (_tkHoverId === tok.id) _tkHoverId = null;
      _tkLabelHover(label, holder, false);
      // Fades again once nobody points at it, unless selected or its turn.
      if (tok.id !== selectedTokenId && tok.id !== getActiveTurnTokenId()) label.classList.add('tk-dim');
    });
    labelled.push({
      id: tok.id, label, holder,
      box: { x: tokLeft, y: tokTop, w: size, h: size },
      bar: lm.bar,
      pinned: tok.id === selectedTokenId || tok.id === activeTokId || tok.id === _tkHoverId,
      fogged: behindFog && _tkUnderFog(tok, sizeMult),
    });
  }
  _layoutTokenLabels(labelled);
  // Duration questions and concentration saves follow the token data (table-combat.js).
  if (typeof renderCombatPrompts === 'function') renderCombatPrompts();
  // The banner's action pips follow the token too (v395); it redraws only on change.
  if (typeof renderTurnBanner === 'function') renderTurnBanner();
}

// ── Token names on a crowded map (v393) ───────────────────────────────────────
// Each label shows in full, on one line, beside its token or not at all, so it
// never covers another token (js/lib/token-labels.js). The Names button in the
// zoom widget switches between Auto, All (every name in full, as before v393)
// and Hover; the choice is kept on this device.
let _tkHoverId = null;
const TK_NAMES_KEY = 'tableTokenNames';
const TK_NAMES_LABEL = { auto: 'Names: Auto', always: 'Names: All', hover: 'Names: Hover' };
const TK_NAMES_TIP = {
  auto: 'Names make room on a crowded map: shortened, moved beside the token, or hidden. Click to show every name in full.',
  always: 'Every name in full. Click to show names only when you point at a token.',
  hover: 'Names only for the token you point at, the selected one and whose turn it is. Click for Auto.',
};

function tokenNamesMode() {
  let v = null;
  try { v = localStorage.getItem(TK_NAMES_KEY); } catch {}
  return TOKEN_LABEL_MODES.includes(v) ? v : 'auto';
}

function cycleTokenNamesMode() {
  const order = TOKEN_LABEL_MODES;
  const next = order[(order.indexOf(tokenNamesMode()) + 1) % order.length];
  try { localStorage.setItem(TK_NAMES_KEY, next); } catch {}
  _syncTokenNamesBtn();
  renderTokens();
}

function _syncTokenNamesBtn() {
  const b = document.getElementById('btn-token-names');
  if (!b) return;
  const m = tokenNamesMode();
  b.textContent = TK_NAMES_LABEL[m];
  b.title = TK_NAMES_TIP[m];
  b.setAttribute('aria-label', TK_NAMES_LABEL[m] + '. ' + TK_NAMES_TIP[m]);
}
document.getElementById('btn-token-names')?.addEventListener('click', cycleTokenNamesMode);
_syncTokenNamesBtn();

/** Is a monster token under fog the players cannot see through? */
function _tkUnderFog(tok, sizeMult) {
  const cx = (tok.x || 0) + (sizeMult || 1) / 2, cy = (tok.y || 0) + (sizeMult || 1) / 2;
  return fogRegions.some(r => !r.visible && cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h);
}

const _TK_PLACE_CLASSES = ['tk-compact', 'tk-none', 'tk-above', 'tk-right', 'tk-left', 'tk-dim'];

// While pointed at, a label drops its placement (full, below, on top of the
// rest); it gets the placement back when the pointer leaves.
function _tkLabelHover(label, holder, on) {
  if (on) {
    label.dataset.tkPlace = _TK_PLACE_CLASSES.filter(c => label.classList.contains(c)).join(' ');
    label.classList.remove(..._TK_PLACE_CLASSES);
    holder.classList.add('tk-hover');
  } else {
    const keep = (label.dataset.tkPlace || '').split(' ').filter(Boolean);
    if (keep.length) label.classList.add(...keep);
    holder.classList.remove('tk-hover');
  }
}

function _layoutTokenLabels(list) {
  const mode = tokenNamesMode();
  // v394: every name but the selected one, whose turn it is and the one pointed
  // at is faded, so the map reads first and the names second - in every mode.
  list.forEach(e => { if (!e.pinned) e.label.classList.add('tk-dim'); });
  if (mode === 'always' || !list.length || typeof layoutTokenLabels !== 'function') return;
  // Two measuring passes, every read after every write: in full, then on one line.
  const full = list.map(e => ({ w: e.label.offsetWidth, h: e.label.offsetHeight, gap: e.label.offsetTop - e.box.h }));
  list.forEach(e => e.label.classList.add('tk-compact'));
  const compact = list.map(e => ({ w: e.label.offsetWidth, h: e.label.offsetHeight }));
  list.forEach(e => e.label.classList.remove('tk-compact'));
  // A player's labels do not make room for monsters hidden under fog - that
  // would give away where they stand.
  const dm = isDM();
  const obstacles = list.filter(e => dm || !e.fogged)
    .map(e => ({ id: e.id, x: e.box.x, y: e.box.y, w: e.box.w, h: e.box.h + e.bar + 2 }));
  const items = list.map((e, i) => ({
    id: e.id, box: e.box, full: full[i], compact: compact[i], gap: full[i].gap, pinned: e.pinned,
  }));
  const placed = layoutTokenLabels(items, obstacles, mode);
  for (const e of list) {
    const p = placed[e.id];
    if (!p) continue;
    const cls = p.show === 'none' ? ['tk-none']
      : [p.show === 'compact' ? 'tk-compact' : '', p.side !== 'below' ? 'tk-' + p.side : ''].filter(Boolean);
    if (!e.pinned) cls.push('tk-dim');
    if (e.id === _tkHoverId) {
      // Redrawn while pointed at: stays in full until the pointer leaves.
      e.label.dataset.tkPlace = cls.join(' ');
      e.holder.classList.add('tk-hover');
    } else if (cls.length) e.label.classList.add(...cls);
  }
}

// ── Token selection ───────────────────────────────────────────────────────────
function selectToken(id) {
  selectedTokenId = id;
  _sideViewInitId = null; // clicking a token on the map clears initiative-row preview
  _sideQrollTokenId = null;
  renderTokens();
  loadSideQroll();
}

function panToToken(id, instant) {
  const tok = tokens.find(t => t.id === id);
  if (!tok || !canvasArea) return;
  const cs = tableState.cellSize || 50;
  const scale = zoomPct / 100;
  const pixX = ((tableState.offsetX || 0) + (tok.x || 0) * cs + cs / 2) * scale;
  const pixY = ((tableState.offsetY || 0) + (tok.y || 0) * cs + cs / 2) * scale;
  canvasArea.scrollTo({
    left: pixX - canvasArea.clientWidth / 2,
    top:  pixY - canvasArea.clientHeight / 2,
    behavior: instant ? 'instant' : 'smooth'
  });
}

function moveSelectedToken(key) {
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok) return;
  // Movement is open to everyone (item 11). Undo via undoLastMove.
  const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
  const dy = key === 'ArrowUp'   ? -1 : key === 'ArrowDown'  ? 1 : 0;
  const nx = (tok.x || 0) + dx, ny = (tok.y || 0) + dy;
  recordTokenMove(tok.id, tok.x || 0, tok.y || 0, tok.movedFt || 0);
  // Optimistic update — immediate
  patchToken(selectedTokenId, { x: nx, y: ny });
  renderTokens();
  // Network — queued
  const id = selectedTokenId;
  const origX = tok.x, origY = tok.y;
  _tokQ.run(async () => {
    try {
      await fetch(`/api/table/tokens/${id}`, {
        method: 'PUT', headers: authHeaders(), body: JSON.stringify({ x: nx, y: ny })
      });
    } catch {
      patchToken(id, { x: origX, y: origY });
      renderTokens();
      showToast('Network error.', true);
    }
  });
}

async function deleteSelectedToken() {
  if (!selectedTokenId) return;
  const tok = tokens.find(t => t.id === selectedTokenId);
  if (!tok) return;
  // A player dismisses their own companion (table-companions.js).
  if (!isDM()) { if (tok.type === 'companion' && isMyToken(tok)) dismissCompanion(tok.id); return; }
  // Asked first (v385), and the notice still offers Undo (lib/undo.js puts it
  // back with its initiative entry).
  const name = (typeof tokDisplayName === 'function' ? tokDisplayName(tok) : '') || tok.name || 'this token';
  const ok = await confirmDialog({ title: `Remove ${name}?`, message: 'It is taken off the map, with its initiative entry.', confirmText: 'Remove', danger: true });
  if (!ok || selectedTokenId !== tok.id) return;
  const id = selectedTokenId;
  selectedTokenId = null;
  // Network — queued
  _tokQ.run(async () => {
    try {
      const r = await fetch(`/api/table/tokens/${id}`, {
        method: 'DELETE', headers: { 'X-Master-Password': masterPw }
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) { showToast(body.error || 'Failed to delete token.', true); return; }
      _tokenRemovedNotice(tok, body);
    } catch { showToast('Failed to delete token.', true); }
  });
}

// "Removed Goblin #1" with Undo. The server's token-added broadcast repaints
// the map when it comes back.
function _tokenRemovedNotice(tok, undoInfo) {
  const name = (typeof tokDisplayName === 'function' ? tokDisplayName(tok) : '') || tok.name || 'token';
  if (typeof notifUndoToast === 'function') {
    notifUndoToast({ kind: 'info', title: `Removed ${name}` }, undoInfo, { headers: authHeaders() });
  } else {
    showToast(`Removed ${name}.`);
  }
}

// ── Token drag & move ─────────────────────────────────────────────────────────
function attachTokenEvents(div, tok) {
  div.addEventListener('mousedown', e => {
    if (currentTool !== 'move') return;
    // Movement is open to everyone (item 11) — any token can be dragged by any user.
    // Accidental moves are recoverable via the Undo button (undoLastMove).
    e.preventDefault();
    e.stopPropagation();
    // Remember the pressed token so mouseup can click-select it when no drag happens.
    // (The move tool both selects and drags — relying on the native 'click' event was
    // unreliable because finishDrag rebuilds the token DOM, which cancels the click.)
    _pendingClickToken = tok;
    _dragPendingTimer = setTimeout(() => { _dragPendingTimer = null; startDrag(tok, e); }, 100);
  });
}

// Click-select a token (move tool): shift+click toggles bulk selection (DM), a plain
// click single-selects and opens the right-side details panel. Called from mouseup.
function _selectTokenClick(tok, e) {
  if (e.shiftKey && isDM()) {
    // Shift+click: toggle token in bulk selection, hide single-token panel
    _foldSingleIntoBulk(tok.id);
    if (bulkTokenIds.has(tok.id)) {
      bulkTokenIds.delete(tok.id);
    } else {
      bulkTokenIds.add(tok.id);
    }
    closeHpPanel();
    renderTokens();
    renderBulkPanel();
  } else {
    // Normal click: clear bulk, single select
    if (bulkTokenIds.size > 0) {
      bulkTokenIds.clear();
      renderBulkPanel();
    }
    selectToken(tok.id);
    openHpPanel(tok);
  }
}

// Growing a selection with shift keeps the token that was single-selected:
// it joins the bulk set. Without this, click A then shift+click B and C left A
// out of every bulk action (group saves/checks, HP, conditions, initiative)
// while its white ring still made it look selected.
function _foldSingleIntoBulk(exceptId) {
  if (!selectedTokenId || selectedTokenId === exceptId) {
    if (selectedTokenId === exceptId) selectedTokenId = null; // the toggle below adds it
    return;
  }
  if (tokens.some(t => t.id === selectedTokenId)) bulkTokenIds.add(selectedTokenId);
  selectedTokenId = null;
}

function startDrag(tok, e) {
  const freeMove = !initData.currentId;
  const remainingFt = freeMove ? Infinity : (tok.speed || 30) - (tok.movedFt || 0);
  dragState = { tokenId: tok.id, origX: tok.x || 0, origY: tok.y || 0, origMovedFt: tok.movedFt || 0, remainingFt, freeMove, didMove: false };
  renderGrid(); // no highlight — movement is unlimited
}

function finishDrag(e) {
  if (!dragState) return;
  const { tokenId, origX, origY, origMovedFt, freeMove, didMove } = dragState;
  dragState = null;

  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

  // No actual drag to a new cell — treat as a plain click: select the token.
  // (renderTokens here rebuilds the DOM, which is why we can't rely on a native
  // click event for selection — do it explicitly instead.)
  if (!didMove) {
    renderGrid(); renderTokens();
    if (_pendingClickToken) { _selectTokenClick(_pendingClickToken, e); _pendingClickToken = null; }
    return;
  }

  // A real move consumes the press — don't also click-select.
  _pendingClickToken = null;

  const pos = getCanvasPos(e);
  const grid = canvasToGrid(pos.x, pos.y);
  const tok = tokens.find(t => t.id === tokenId);

  if (!tok || (grid.x === origX && grid.y === origY)) {
    renderGrid(); renderTokens(); return;
  }

  // Record the pre-move position so any user can Undo this move.
  recordTokenMove(tokenId, origX, origY, origMovedFt);

  // Optimistic update — immediate
  const dx = Math.abs(grid.x - origX), dy = Math.abs(grid.y - origY);
  const dist = Math.round(Math.sqrt(dx * dx + dy * dy) * 5); // Euclidean, like the ruler
  const optimisticMovedFt = freeMove ? origMovedFt : origMovedFt + dist;
  patchToken(tokenId, { x: grid.x, y: grid.y, movedFt: optimisticMovedFt });
  renderGrid(); renderTokens();

  // Network — queued
  _tokQ.run(async () => {
    try {
      await fetch(`/api/table/tokens/${tokenId}`, {
        method: 'PUT', headers: authHeaders(),
        body: JSON.stringify({ x: grid.x, y: grid.y })
      });
    } catch {
      patchToken(tokenId, { x: origX, y: origY, movedFt: origMovedFt });
      renderGrid(); renderTokens();
      showToast('Network error.', true);
    }
  });
}

// ── Undo last token move (item 11) ────────────────────────────────────────────
// Records the position a token occupied *before* its most recent move so any user
// can snap it back. Single-level: each new move overwrites the previous record.
function recordTokenMove(tokenId, x, y, movedFt) {
  if (_suppressUndoCapture) return;
  lastTokenMove = { tokenId, x, y, movedFt: movedFt || 0 };
  updateUndoButton();
}

function updateUndoButton() {
  const btn = document.getElementById('btn-undo-move');
  if (!btn) return;
  if (lastTokenMove && tokens.find(t => t.id === lastTokenMove.tokenId)) {
    btn.style.display = '';
    const tok = tokens.find(t => t.id === lastTokenMove.tokenId);
    btn.title = `Undo move of ${tok ? tokDisplayName(tok) : 'token'}`;
  } else {
    btn.style.display = 'none';
  }
}

function undoLastMove() {
  if (!lastTokenMove) return;
  const { tokenId, x, y, movedFt } = lastTokenMove;
  const tok = tokens.find(t => t.id === tokenId);
  if (!tok) { lastTokenMove = null; updateUndoButton(); return; }
  lastTokenMove = null;
  updateUndoButton();
  // Restore optimistically and push to server. Suppress capture so the restore
  // itself isn't recorded (no undo-the-undo loop).
  _suppressUndoCapture = true;
  patchToken(tokenId, { x, y, movedFt });
  renderGrid(); renderTokens();
  _tokQ.run(async () => {
    try {
      await fetch(`/api/table/tokens/${tokenId}`, {
        method: 'PUT', headers: authHeaders(),
        body: JSON.stringify({ x, y, movedFt })
      });
    } catch {
      showToast('Undo failed — network error.', true);
    } finally {
      setTimeout(() => { _suppressUndoCapture = false; }, 400);
    }
  });
}

function showOutOfRange() {
  oCtx.fillStyle = 'rgba(255,68,68,0.7)';
  oCtx.font = 'bold 16px Segoe UI';
  oCtx.textAlign = 'center';
  oCtx.fillText('Out of range!', overlayCanvas.width / 2, overlayCanvas.height / 2);
  setTimeout(() => { oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); }, 1000);
}

// ── Placement mode ────────────────────────────────────────────────────────────
function _setAddTokenBusy(val) {
  _addTokenBusy = val;
  const btn = document.getElementById('btn-add-token');
  if (btn) btn.disabled = val;
}

function enterPlacementMode(payload) {
  _setAddTokenBusy(true);
  placementState = { payload };
  overlayCanvas.style.pointerEvents = 'all';
  overlayCanvas.style.cursor = 'cell';
  document.getElementById('placement-hint').style.display = '';
}

function exitPlacementMode() {
  _setAddTokenBusy(false);
  placementState = null;
  document.getElementById('placement-hint').style.display = 'none';
  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  // restore the active tool's pointer-events and cursor
  setTool(currentTool);
}

function commitPlacement(gridX, gridY) {
  const payload = { ...placementState.payload, x: gridX, y: gridY };
  exitPlacementMode();
  _setAddTokenBusy(true);
  _tokQ.run(async () => {
    try {
      const res = await fetch('/api/table/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
        body: JSON.stringify(payload)
      });
      // A refusal has a reason worth showing (a unique monster already placed).
      if (!res.ok) showToast((await res.json().catch(() => ({}))).error || 'Failed to add token.', true);
    } catch { showToast('Failed to add token.', true); }
    finally { _setAddTokenBusy(false); }
  });
}

// ── Tool system ───────────────────────────────────────────────────────────────
function setTool(name) {
  currentTool = name;
  document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('btn-tool-' + name);
  if (btn) btn.classList.add('active');
  // Sync vertical tool strip (modern theme)
  document.querySelectorAll('[data-mstrip-tool]').forEach(b => {
    b.classList.toggle('active', b.dataset.mstripTool === name);
  });
  overlayCanvas.style.cursor = (name === 'ruler' || name === 'multi') ? 'crosshair' : name === 'draw' ? (drawSubMode === 'select' ? 'default' : 'crosshair') : name === 'ping' ? 'cell' : name === 'pan' ? 'grab' : name === 'note' ? 'copy' : 'default';
  // Move mode (also selects): overlay transparent so token divs receive pointer events
  overlayCanvas.style.pointerEvents = (name === 'move') ? 'none' : 'all';
  if (name !== 'ruler') { rulerState = null; oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); }
  if (name !== 'pan') { panState = null; }
  if (name !== 'draw') { drawingState = null; selectedShapeId = null; shapeEditState = null; }
  if (name !== 'multi') { multiSelectState = null; }
  document.getElementById('draw-toolbar').style.display = name === 'draw' ? 'flex' : 'none';
  if (name === 'draw') {
    document.querySelectorAll('.draw-mode-btn').forEach(b => b.classList.remove('active'));
    const modeBtn = document.getElementById('draw-submode-' + drawSubMode);
    if (modeBtn) modeBtn.classList.add('active');
    updateDrawSelectionUI();
  }
}

// ── Multi-select rect preview ─────────────────────────────────────────────────
function renderMultiSelectRect(x1, y1, x2, y2) {
  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
  const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
  oCtx.save();
  oCtx.fillStyle = 'rgba(0,229,255,0.08)';
  oCtx.fillRect(rx, ry, rw, rh);
  oCtx.strokeStyle = '#00e5ff';
  oCtx.lineWidth = 1.5;
  oCtx.setLineDash([5, 3]);
  oCtx.strokeRect(rx, ry, rw, rh);
  oCtx.setLineDash([]);
  oCtx.restore();
}

// ── Draw tool ─────────────────────────────────────────────────────────────────
function setDrawShape(type) {
  drawMode.type = type;
  document.querySelectorAll('.draw-shape-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('draw-shape-' + type);
  if (btn) btn.classList.add('active');
}

function setDrawColor(color) {
  drawMode.color = color;
  if (drawSubMode === 'select' && selectedShapeId) {
    const s = drawings.find(sh => sh.id === selectedShapeId);
    if (s) { s.color = color; renderDrawings(); renderShapeSelection(); patchDrawing(s); }
  }
}

function setDrawThickness(n) {
  drawMode.thickness = n;
  document.querySelectorAll('.draw-thick-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('draw-thick-' + n);
  if (btn) btn.classList.add('active');
  if (drawSubMode === 'select' && selectedShapeId) {
    const s = drawings.find(sh => sh.id === selectedShapeId);
    if (s) { s.thickness = n; renderDrawings(); renderShapeSelection(); patchDrawing(s); }
  }
}

function setDrawSubMode(mode) {
  drawSubMode = mode;
  document.querySelectorAll('.draw-mode-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('draw-submode-' + mode);
  if (btn) btn.classList.add('active');
  if (mode === 'draw' || mode === 'area') {
    overlayCanvas.style.cursor = 'crosshair';
    selectedShapeId = null;
    shapeEditState = null;
    oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  } else {
    overlayCanvas.style.cursor = 'default';
    renderShapeSelection();
  }
  updateDrawSelectionUI();
}

function updateDrawSelectionUI() {
  const deleteBtn = document.getElementById('draw-delete-selected');
  const s = selectedShapeId ? drawings.find(sh => sh.id === selectedShapeId) : null;
  if (deleteBtn) deleteBtn.style.display = (s && drawSubMode === 'select') ? '' : 'none';
  if (s) {
    const colorIn = document.getElementById('draw-color');
    if (colorIn) colorIn.value = areaColor(s.color);
    document.querySelectorAll('.draw-thick-btn').forEach(b => b.classList.remove('active'));
    const thickBtn = document.getElementById('draw-thick-' + s.thickness);
    if (thickBtn) thickBtn.classList.add('active');
  }
  if (typeof syncAreaToolbar === 'function') syncAreaToolbar();   // table-areas.js
}

// ── Hit testing ───────────────────────────────────────────────────────────────
function _ptSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
}

function hitTestShape(s, px, py) {
  if (s.type === 'area') return areaHit(s, px, py, tableState.cellSize || 50);   // table-areas.js
  const margin = Math.max(s.thickness || 2, 10);
  if (s.type === 'line') {
    return _ptSegDist(px, py, s.x1, s.y1, s.x2, s.y2) <= margin;
  } else if (s.type === 'circle') {
    const r = Math.sqrt((s.x2 - s.x1) ** 2 + (s.y2 - s.y1) ** 2);
    const d = Math.hypot(px - s.x1, py - s.y1);
    return d <= r + margin;
  } else if (s.type === 'rect') {
    const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
    const w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
    return px >= x - margin && px <= x + w + margin && py >= y - margin && py <= y + h + margin;
  }
  return false;
}

function getShapeAtPoint(px, py) {
  for (let i = drawings.length - 1; i >= 0; i--) {
    if (hitTestShape(drawings[i], px, py)) return drawings[i];
  }
  return null;
}

function getHandleAtPoint(s, px, py) {
  if (s.type === 'area') return areaHandleAt(s, px, py);   // only a cone's or line's tip
  const HANDLE_R = 10;
  if (Math.hypot(px - s.x1, py - s.y1) <= HANDLE_R) return 'h1';
  if (Math.hypot(px - s.x2, py - s.y2) <= HANDLE_R) return 'h2';
  return null;
}

// ── Selection rendering ───────────────────────────────────────────────────────
function renderShapeSelection() {
  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  if (!selectedShapeId || drawSubMode !== 'select') return;
  const s = drawings.find(sh => sh.id === selectedShapeId);
  if (!s) return;
  if (s.type === 'area') { renderAreaSelection(oCtx, s); return; }
  oCtx.save();
  oCtx.strokeStyle = '#00e5ff';
  oCtx.lineWidth = 1.5;
  oCtx.setLineDash([5, 3]);
  if (s.type === 'line') {
    oCtx.beginPath(); oCtx.moveTo(s.x1, s.y1); oCtx.lineTo(s.x2, s.y2); oCtx.stroke();
  } else if (s.type === 'circle') {
    const r = Math.sqrt((s.x2 - s.x1) ** 2 + (s.y2 - s.y1) ** 2);
    oCtx.beginPath(); oCtx.arc(s.x1, s.y1, r, 0, Math.PI * 2); oCtx.stroke();
  } else if (s.type === 'rect') {
    const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
    const w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
    oCtx.strokeRect(x - 3, y - 3, w + 6, h + 6);
  }
  oCtx.setLineDash([]);
  oCtx.fillStyle = '#00e5ff';
  oCtx.strokeStyle = '#fff';
  oCtx.lineWidth = 1.5;
  for (const [hx, hy] of [[s.x1, s.y1], [s.x2, s.y2]]) {
    oCtx.beginPath(); oCtx.arc(hx, hy, 6, 0, Math.PI * 2);
    oCtx.fill(); oCtx.stroke();
  }
  oCtx.restore();
}

// ── Shape save/update/delete ──────────────────────────────────────────────────
// Drawing, pinging and clearing need a login since v240, so each write sends
// this tab's credential (authHeaders(), table-auth.js). Reading stays open.
async function patchDrawing(shape) {
  try {
    await fetch(`/api/drawings/${shape.id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(shape)
    });
  } catch {}
}

async function deleteSelectedShape() {
  if (!selectedShapeId) return;
  const id = selectedShapeId;
  selectedShapeId = null;
  shapeEditState = null;
  drawings = drawings.filter(s => s.id !== id);
  renderDrawings();
  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  updateDrawSelectionUI();
  try { await fetch(`/api/drawings/${id}`, { method: 'DELETE', headers: authHeaders() }); } catch {}
}

function renderShape(ctx, s, alpha = 1) {
  if (s.type === 'area') { renderAreaShape(ctx, s, alpha); return; }   // table-areas.js
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = areaColor(s.color);   // a CSS variable drew black
  ctx.lineWidth = s.thickness || 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.type === 'line') {
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  } else if (s.type === 'circle') {
    const r = Math.sqrt((s.x2 - s.x1) ** 2 + (s.y2 - s.y1) ** 2);
    ctx.beginPath();
    ctx.arc(s.x1, s.y1, r, 0, Math.PI * 2);
    ctx.fillStyle = areaColor(s.color);
    ctx.globalAlpha = alpha * 0.18;
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.stroke();
  } else if (s.type === 'rect') {
    const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
    const w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
    ctx.fillStyle = areaColor(s.color);
    ctx.globalAlpha = alpha * 0.18;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = alpha;
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}

function renderDrawings() {
  dCtx.clearRect(0, 0, drawingCanvas.width, drawingCanvas.height);
  for (const s of drawings) renderShape(dCtx, s);
}

function renderDrawPreview(shape) {
  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  if (shape) renderShape(oCtx, shape, 0.7);
}

async function saveDrawing(shape) {
  drawings.push(shape);
  renderDrawings();
  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  try {
    await fetch('/api/drawings', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(shape)
    });
  } catch {}
}

async function clearDrawings() {
  drawings = [];
  renderDrawings();
  try { await fetch('/api/drawings', { method: 'DELETE', headers: authHeaders() }); } catch {}
}

async function fetchDrawings() {
  try {
    const r = await fetch('/api/drawings');
    if (r.ok) { drawings = await r.json(); renderDrawings(); }
  } catch {}
}

// ── Ruler tool ────────────────────────────────────────────────────────────────
function renderRuler(x1, y1, x2, y2) {
  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  const cs = tableState.cellSize || 50;
  const px = mapTextPx(cs, zoomPct);
  // The line thickens with the label, so it is not a hairline when zoomed out.
  const lw = Math.max(2, Math.round(px / 8));
  oCtx.strokeStyle = '#ffcc00'; oCtx.lineWidth = lw;
  oCtx.setLineDash([lw * 3, lw * 1.5]);
  oCtx.beginPath(); oCtx.moveTo(x1, y1); oCtx.lineTo(x2, y2); oCtx.stroke();
  oCtx.setLineDash([]);

  const dist = Math.round(Math.sqrt(((x2-x1)/cs)**2 + ((y2-y1)/cs)**2) * 5);
  drawMapLabel(oCtx, `${dist} ft`, x2 + px * 0.6, y2 - px * 0.45, px, '#ffcc00');
}

// ── Ping tool ─────────────────────────────────────────────────────────────────
function renderPing(gridX, gridY, color) {
  const px = tokenToPixel(gridX, gridY);
  const cs = tableState.cellSize || 50;
  const size = cs * 1.4;
  const el = document.createElement('div');
  el.className = 'ping-ring';
  el.style.cssText = `left:${px.x}px;top:${px.y}px;width:${size}px;height:${size}px;border:3px solid ${color||'#ffff00'}`;
  tokenLayer.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

function renderTurnPing(gridX, gridY) {
  const px = tokenToPixel(gridX, gridY);
  const cs = tableState.cellSize || 50;
  const size = cs * 2;
  const el = document.createElement('div');
  el.className = 'ping-ring';
  el.style.cssText = `left:${px.x}px;top:${px.y}px;width:${size}px;height:${size}px;border:4px solid #ffffff;animation-duration:3s`;
  tokenLayer.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

async function sendPing(gridX, gridY) {
  try {
    await fetch('/api/table/ping', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ x: gridX, y: gridY, color: '#ffdd00' })
    });
  } catch {}
}

// ── Overlay canvas events ─────────────────────────────────────────────────────
overlayCanvas.addEventListener('mousedown', e => {
  if (placementState) {
    const pos = getCanvasPos(e);
    const grid = canvasToGrid(pos.x, pos.y);
    commitPlacement(grid.x, grid.y);
    return;
  }
  if (dragState) return;
  if (currentTool === 'pan') {
    panState = { startX: e.clientX, startY: e.clientY,
                 startScrollLeft: canvasArea.scrollLeft, startScrollTop: canvasArea.scrollTop };
    overlayCanvas.style.cursor = 'grabbing';
    return;
  }
  const pos = getCanvasPos(e);
  if (currentTool === 'ruler') {
    rulerState = { x1: pos.x, y1: pos.y };
  } else if (currentTool === 'ping') {
    // Item 5: pin the ping to the exact click point, not a snapped grid cell.
    // We still send in grid units (so server + companion stay compatible), but as
    // fractional coords. tokenToPixel adds cs/2 to center within a cell, so the
    // -0.5 cancels it and the ring lands precisely on the cursor (server keeps the
    // fraction via parseFloat).
    const cs = tableState.cellSize || 50;
    const col = (pos.x - (tableState.offsetX || 0)) / cs - 0.5;
    const row = (pos.y - (tableState.offsetY || 0)) / cs - 0.5;
    sendPing(col, row);
  } else if (currentTool === 'draw') {
    if (drawSubMode === 'select') {
      const selShape = selectedShapeId ? drawings.find(s => s.id === selectedShapeId) : null;
      if (selShape) {
        const handle = getHandleAtPoint(selShape, pos.x, pos.y);
        if (handle) {
          shapeEditState = { mode: handle, startX: pos.x, startY: pos.y, origShape: { ...selShape } };
          return;
        }
      }
      const hit = getShapeAtPoint(pos.x, pos.y);
      if (hit) {
        selectedShapeId = hit.id;
        shapeEditState = { mode: 'move', startX: pos.x, startY: pos.y, origShape: { ...hit } };
        updateDrawSelectionUI();
        renderShapeSelection();
      } else {
        selectedShapeId = null;
        shapeEditState = null;
        oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        updateDrawSelectionUI();
      }
    } else if (drawSubMode === 'area') {
      placeAreaAt(pos, e.shiftKey);   // table-areas.js
    } else {
      drawingState = { x1: pos.x, y1: pos.y };
    }
  } else if (currentTool === 'multi') {
    multiSelectState = { x1: pos.x, y1: pos.y };
  } else if (currentTool === 'note') {
    if (typeof onNoteToolDown === 'function') onNoteToolDown(e, pos);
  }
});

overlayCanvas.addEventListener('mousemove', e => {
  const pos = getCanvasPos(e);
  if (placementState) {
    const grid = canvasToGrid(pos.x, pos.y);
    const cs = tableState.cellSize || 50;
    const ox = tableState.offsetX || 0, oy = tableState.offsetY || 0;
    const sizeMult = placementState.payload.tokenSize || 1;
    const size = Math.round(sizeMult * cs - 4);
    const cx = ox + grid.x * cs + sizeMult * cs / 2;
    const cy = oy + grid.y * cs + sizeMult * cs / 2;
    oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    oCtx.beginPath();
    oCtx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    oCtx.fillStyle = `${placementState.payload.color || '#888'}88`;
    oCtx.fill();
    oCtx.strokeStyle = placementState.payload.color || '#888';
    oCtx.lineWidth = 3;
    oCtx.stroke();
    oCtx.fillStyle = '#fff';
    oCtx.font = `bold ${Math.round(size * 0.28)}px Segoe UI`;
    oCtx.textAlign = 'center';
    oCtx.textBaseline = 'middle';
    oCtx.fillText(initials(placementState.payload.name), cx, cy);
    oCtx.textBaseline = 'alphabetic';
    return;
  }
  if (currentTool === 'ruler' && rulerState) {
    renderRuler(rulerState.x1, rulerState.y1, pos.x, pos.y);
  } else if (currentTool === 'multi' && multiSelectState) {
    renderMultiSelectRect(multiSelectState.x1, multiSelectState.y1, pos.x, pos.y);
  } else if (currentTool === 'draw') {
    if (drawSubMode === 'select') {
      if (shapeEditState) {
        const dx = pos.x - shapeEditState.startX, dy = pos.y - shapeEditState.startY;
        const os = shapeEditState.origShape;
        const s = drawings.find(sh => sh.id === selectedShapeId);
        if (s && s.type === 'area') {
          dragArea(s, os, shapeEditState.mode, pos, dx, dy, e.shiftKey);   // table-areas.js
          renderDrawings();
          renderShapeSelection();
        } else if (s) {
          if (shapeEditState.mode === 'move') {
            s.x1 = os.x1 + dx; s.y1 = os.y1 + dy;
            s.x2 = os.x2 + dx; s.y2 = os.y2 + dy;
          } else if (shapeEditState.mode === 'h1') {
            s.x1 = os.x1 + dx; s.y1 = os.y1 + dy;
          } else {
            s.x2 = os.x2 + dx; s.y2 = os.y2 + dy;
          }
          renderDrawings();
          renderShapeSelection();
        }
      } else {
        const selShape = selectedShapeId ? drawings.find(s => s.id === selectedShapeId) : null;
        if (selShape && getHandleAtPoint(selShape, pos.x, pos.y)) {
          overlayCanvas.style.cursor = 'grab';
        } else {
          overlayCanvas.style.cursor = getShapeAtPoint(pos.x, pos.y) ? 'move' : 'default';
        }
      }
    } else if (drawSubMode === 'area') {
      previewAreaAt(pos, e.shiftKey);   // table-areas.js: the outline follows the pointer
    } else if (drawingState) {
      const preview = { ...drawMode, x1: drawingState.x1, y1: drawingState.y1, x2: pos.x, y2: pos.y };
      renderDrawPreview(preview);
      // Throttled live broadcast to other clients
      if (!_drawPreviewTimer) {
        _drawPreviewTimer = setTimeout(() => {
          _drawPreviewTimer = null;
          fetch('/api/drawings/preview', {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({ shape: preview })
          }).catch(() => {});
        }, 50);
      }
    }
  }
});

// Drag ghost follows the mouse anywhere on the document
document.addEventListener('mousemove', e => {
  if (panState) {
    canvasArea.scrollLeft = panState.startScrollLeft - (e.clientX - panState.startX);
    canvasArea.scrollTop  = panState.startScrollTop  - (e.clientY - panState.startY);
    return;
  }
  if (!dragState) return;
  const pos = getCanvasPos(e);
  const grid = canvasToGrid(pos.x, pos.y);
  if (grid.x !== dragState.origX || grid.y !== dragState.origY) dragState.didMove = true;
  const cs = tableState.cellSize || 50;
  const dragTok = tokens.find(t => t.id === dragState.tokenId);
  const sizeMult = dragTok?.tokenSize || 1;
  const size = Math.round(sizeMult * cs - 4);
  // Item 4: the ghost follows the cursor freely while dragging — no snapping during
  // the drag. The grid cell is only resolved on drop (finishDrag → canvasToGrid),
  // so movement feels fluid instead of jumping a cell behind the mouse.
  const cx = pos.x;
  const cy = pos.y;
  oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  oCtx.beginPath();
  oCtx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  oCtx.fillStyle = 'rgba(140,158,255,0.3)';
  oCtx.fill();
  oCtx.strokeStyle = 'rgba(140,158,255,0.8)';
  oCtx.lineWidth = 2;
  oCtx.stroke();
  // Distance from where the token started - in and out of combat (it used to
  // show only during a fight). A dashed line ties the ghost back to the start.
  const dx = Math.abs(grid.x - dragState.origX), dy = Math.abs(grid.y - dragState.origY);
  const dist = Math.round(Math.sqrt(dx * dx + dy * dy) * 5); // Euclidean, like the ruler
  if (dist > 0) {
    const lbl = dragDistanceLabel(dist, dragTok?.speed || 30, dragState.remainingFt, dragState.freeMove);
    // Canvas colours are literals: --verdigris, --arc, --blood (see table-utils.js).
    const colour = lbl.tone === 'over' ? '#E4666B' : lbl.tone === 'warn' ? '#E0A93F' : '#3DD68C';
    const half = sizeMult * cs / 2;
    oCtx.save();
    oCtx.strokeStyle = colour; oCtx.lineWidth = 1.5; oCtx.globalAlpha = 0.7;
    oCtx.setLineDash([5, 4]);
    oCtx.beginPath();
    oCtx.moveTo((tableState.offsetX || 0) + dragState.origX * cs + half, (tableState.offsetY || 0) + dragState.origY * cs + half);
    oCtx.lineTo(cx, cy);
    oCtx.stroke();
    oCtx.restore();
    const px = mapTextPx(cs, zoomPct);
    drawMapLabel(oCtx, lbl.text, cx, cy - size / 2 - px * 0.5, px, colour, 'center');
  }
});

overlayCanvas.addEventListener('mouseup', e => {
  if (currentTool === 'ruler') {
    rulerState = null;
    oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  } else if (currentTool === 'multi' && multiSelectState) {
    const pos = getCanvasPos(e);
    const x1 = Math.min(multiSelectState.x1, pos.x), x2 = Math.max(multiSelectState.x1, pos.x);
    const y1 = Math.min(multiSelectState.y1, pos.y), y2 = Math.max(multiSelectState.y1, pos.y);
    multiSelectState = null;
    oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    // Only commit if drag was meaningful (> 4px in each dimension)
    if (x2 - x1 > 4 || y2 - y1 > 4) {
      const cs = tableState.cellSize || 50;
      const ox = tableState.offsetX || 0, oy = tableState.offsetY || 0;
      if (!e.shiftKey) { bulkTokenIds.clear(); selectedTokenId = null; }
      else _foldSingleIntoBulk(null);
      let added = 0;
      for (const tok of tokens) {
        if (!tok.visible && !isMyToken(tok)) continue;
        const sizeMult = tok.tokenSize || 1;
        const size = Math.round(sizeMult * cs - 4);
        const tokLeft = ox + (tok.x || 0) * cs + 2;
        const tokTop  = oy + (tok.y || 0) * cs + 2;
        const cx = tokLeft + size / 2;
        const cy = tokTop + size / 2;
        if (cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2) {
          bulkTokenIds.add(tok.id);
          added++;
        }
      }
      if (added > 0 || !e.shiftKey) {
        closeHpPanel();
        renderTokens();
        renderBulkPanel();
      }
    }
  } else if (currentTool === 'draw') {
    if (drawSubMode === 'select' && shapeEditState) {
      const pos = getCanvasPos(e);
      const dx = pos.x - shapeEditState.startX, dy = pos.y - shapeEditState.startY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        const s = drawings.find(sh => sh.id === selectedShapeId);
        if (s) patchDrawing(s);
      }
      shapeEditState = null;
    } else if (drawSubMode === 'draw' && drawingState) {
      const pos = getCanvasPos(e);
      const dx = pos.x - drawingState.x1, dy = pos.y - drawingState.y1;
      // Ignore tiny accidental clicks (< 4px)
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        const shape = { id: Math.random().toString(36).slice(2), ...drawMode, x1: drawingState.x1, y1: drawingState.y1, x2: pos.x, y2: pos.y };
        saveDrawing(shape);
      } else {
        oCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
      }
      drawingState = null;
    }
  }
});

document.addEventListener('mouseup', e => {
  if (_dragPendingTimer) { clearTimeout(_dragPendingTimer); _dragPendingTimer = null; }
  if (panState) {
    panState = null;
    overlayCanvas.style.cursor = 'grab';
    return;
  }
  if (dragState) {
    finishDrag(e); // handles click-select for the no-move case
  } else if (_pendingClickToken) {
    // Quick tap released before the drag timer fired — click-select the token.
    _selectTokenClick(_pendingClickToken, e);
  }
  _pendingClickToken = null;
});
