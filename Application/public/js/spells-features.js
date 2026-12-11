// Written by Irmak Hakman — 2026-12-11 12:40
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Class features & feats from the books (spells.html, v400) ────────────────
// The DM imports whole books of class features, subclass features, feats,
// optional features (fighting styles, invocations, ...) and species traits
// into this campaign. Character sheets then show those names as chips that
// open their text (js/lib/feature-info.js).
//
//   GET    /api/class-features/books           the books on offer (the server downloads the lists)
//   GET    /api/class-features/sources         what this campaign holds, per book
//   POST   /api/class-features/import-books    import the ticked books
//   DELETE /api/class-features/books/:code     remove one book
//
// Uses spells.js's api(), $, esc, escJs, handleUnauth and confirmDialog.

let cfBooks = null;            // [{ code, name, count, kind? }]
let cfHave = {};               // book code -> rows held by this campaign
let cfUaUnavailable = false;

async function openFeatureBooksModal() {
  $('cf-modal').style.display = 'flex';
  $('cf-status').textContent = '';
  try {
    const c = await api('/api/campaign/current').then(r => (r.ok ? r.json() : null));
    if (c && c.name) $('cf-camp').textContent = c.name;
  } catch {}
  await cfLoadHave();
  if (cfBooks) { cfRender(); return; }
  $('cf-list').innerHTML = '<div class="sl-hint">Loading the list of books… (this reads every class file, so it takes a few seconds)</div>';
  try {
    const res = await api('/api/class-features/books');
    if (res.status === 401) { handleUnauth(); return; }
    const r = await res.json().catch(() => ({}));
    if (!res.ok) { $('cf-list').innerHTML = `<div class="sl-hint">${esc(r.error || 'Could not load the list of books.')}</div>`; return; }
    cfBooks = Array.isArray(r) ? r : [];
    cfUaUnavailable = res.headers.get('X-UA-Unavailable') === '1';
    cfRender();
  } catch {
    $('cf-list').innerHTML = '<div class="sl-hint">Network error.</div>';
  }
}

function closeFeatureBooksModal() { $('cf-modal').style.display = 'none'; }

async function cfLoadHave() {
  try {
    const res = await api('/api/class-features/sources');
    if (!res.ok) return;
    cfHave = {};
    for (const r of await res.json()) cfHave[r.source] = r.count;
  } catch {}
}

function cfRender() {
  const row = b => b.note ? bookOffRow(b) : `<label class="sl-book">
      <input type="checkbox" value="${esc(b.code)}"${b.kind === 'ua' ? ' data-ua="1"' : ''} onchange="cfChanged()">
      <span class="sl-book-name">${esc(b.name)}${b.count ? ` <span class="sl-book-code">${b.count}</span>` : ''}</span>
      ${bookDateSpan(b.published, 'sl-book-date')}
      <span class="sl-book-code">${esc(b.code)}</span>
      ${cfHave[b.code] ? `<span class="sl-book-have">${cfHave[b.code]} imported</span>
        <button type="button" class="btn sm danger" onclick="event.preventDefault();cfRemoveBook('${escJs(b.code)}')" title="Remove this book's class features and feats">Remove</button>` : ''}
    </label>`;
  const ua = cfBooks.filter(b => b.kind === 'ua');
  const uaPart = ua.length
    ? `<div class="sl-books-head">Unearthed Arcana (playtest)</div>
       <div class="sl-books-note">Playtest material: it may still change, and may never be printed.</div>` + ua.map(row).join('')
    : cfUaUnavailable
      ? '<div class="sl-books-head">Unearthed Arcana (playtest)</div><div class="sl-books-note">Unearthed Arcana could not be read. The books above can still be imported.</div>'
      : '';
  $('cf-list').innerHTML = cfBooks.filter(b => b.kind !== 'ua').map(row).join('') + uaPart;
  cfChanged();
}

function cfChosen() {
  return [...document.querySelectorAll('#cf-list input[type=checkbox]:checked')].map(i => i.value);
}

// "All" ticks the books only: a playtest document is always ticked on purpose.
function cfSetAll(on) {
  document.querySelectorAll('#cf-list input[type=checkbox]:not(:disabled)').forEach(i => { if (!on || !i.dataset.ua) i.checked = on; });
  cfChanged();
}

function cfChanged() {
  const n = cfChosen().length;
  const btn = $('cf-go');
  btn.disabled = !n;
  btn.textContent = n ? `Import ${n} book${n === 1 ? '' : 's'}` : 'Import';
}

async function cfRemoveBook(code) {
  if (!await confirmDialog({
    title: `Remove ${code}?`,
    message: `Remove the ${cfHave[code] || 0} class features, feats and traits of ${code} from this campaign?\n\nCharacter sheets keep their text; those names just stop opening a description. You can import the book again at any time.`,
    confirmText: 'Remove book', danger: true,
  })) return;
  const status = $('cf-status');
  try {
    const res = await api(`/api/class-features/books/${encodeURIComponent(code)}`, { method: 'DELETE' });
    if (res.status === 401) { handleUnauth(); return; }
    const r = await res.json().catch(() => ({}));
    if (!res.ok) { status.textContent = r.error || 'Could not remove the book.'; return; }
    status.textContent = `Removed ${r.removed || 0} entries of ${code}.`;
    await cfLoadHave();
    cfRender();
  } catch {
    status.textContent = 'Network error.';
  }
}

async function cfRunImport() {
  const codes = cfChosen();
  if (!codes.length) return;
  const btn = $('cf-go');
  const status = $('cf-status');
  btn.disabled = true;
  status.textContent = `Downloading and importing ${codes.length} book${codes.length === 1 ? '' : 's'}…`;
  try {
    const res = await api('/api/class-features/import-books', { method: 'POST', body: JSON.stringify({ books: codes }) });
    if (res.status === 401) { handleUnauth(); return; }
    const r = await res.json().catch(() => ({}));
    if (!res.ok) { status.textContent = r.error || 'The import failed.'; return; }
    const per = (r.books || []).map(b => `${b.code} ${b.count}`).join(', ');
    status.textContent = `${r.imported} new, ${r.updated} updated. ${per ? '(' + per + ')' : ''}`;
    await cfLoadHave();
    cfRender();
  } catch {
    status.textContent = 'Network error.';
  } finally {
    cfChanged();
  }
}
