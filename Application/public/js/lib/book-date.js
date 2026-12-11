// Written by Irmak Hakman — 2026-12-11 11:59
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── A book's release date in the "Import from books" lists ───────────────────
// The servers send published as YYYY-MM-DD ('' when the source gives none);
// shown as "17 Sep 2024" in the reader's own format. The date is read as UTC
// so it never slips a day in a timezone west of Greenwich.

function bookDate(published) {
  const s = String(published || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// The date as a small span for a book row ('' when there is none). `cls` is
// the page's own class for it.
function bookDateSpan(published, cls) {
  const t = bookDate(published);
  return t ? `<span class="${cls}" title="Released ${t}">${t}</span>` : '';
}
