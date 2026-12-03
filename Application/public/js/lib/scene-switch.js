// Written by Irmak Hakman — 2026-12-04 01:40
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Switching to a scene (v387) ───────────────────────────────────────────────
// One request does it all on the server (POST /api/scenes/:id/activate):
// waiting screen up, map, music, players back. A scene that loads a map onto a
// table with tokens or initiative gets the same warning as Prepare Map's
// "Load to table" first, then goes again with { force: true }.
//
// Used by the Scenes page (js/scenes.js) and the table's Scenes button
// (js/table/table-scenes.js). Needs esc.js; notifications.js for the notice.

/** What a switch did, in one line for the notice. Pure. */
function sceneDoneText(done, missing) {
  const words = {
    'waiting-show': 'waiting screen up', map: 'map loaded', 'music-play': 'music started',
    'music-stop': 'music stopped', 'waiting-back': 'players back',
  };
  const parts = (done || []).map(d => words[d]).filter(Boolean);
  let text = parts.length ? parts.join(' · ') : 'Nothing to change';
  if (missing && missing.length) text += ` — not found: ${missing.join(', ')}`;
  return text;
}

/**
 * Switch the table to scene `id`. `headers` carry the DM's credential.
 * Resolves to the server's answer, or null if the DM cancelled or it failed.
 */
async function sceneActivate(id, name, headers) {
  const post = (force) => fetch('/api/scenes/' + encodeURIComponent(id) + '/activate', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(force ? { force: true } : {}),
  });
  try {
    let res = await post(false);
    if (res.status === 409) {
      const b = await res.json().catch(() => ({}));
      const what = [b.tokens ? `${b.tokens} token${b.tokens !== 1 ? 's' : ''}` : '',
        b.initiative ? `${b.initiative} initiative entr${b.initiative !== 1 ? 'ies' : 'y'}` : ''].filter(Boolean).join(' and ');
      const msg = `"${name}" loads a map. The ${what} on the table will be deleted, and initiative cleared.`;
      const ok = typeof confirmDialog === 'function'
        ? await confirmDialog({ title: 'Switch scene?', message: msg, confirmText: 'Delete tokens & switch', danger: true })
        : confirm(msg + '\n\nSwitch scene?');
      if (!ok) return null;
      res = await post(true);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { _sceneNotice({ kind: 'error', title: body.error || 'Could not switch scene' }); return null; }
    _sceneNotice({ kind: body.missing && body.missing.length ? 'error' : 'info', title: `Scene: ${name}`, body: sceneDoneText(body.done, body.missing) });
    return body;
  } catch {
    _sceneNotice({ kind: 'error', title: 'Could not switch scene: no connection' });
    return null;
  }
}

function _sceneNotice(n) {
  if (typeof notifToast === 'function') notifToast(n);
  else if (typeof showToast === 'function') showToast(n.title + (n.body ? ' — ' + n.body : ''), n.kind === 'error');
}
