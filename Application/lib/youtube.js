// Written by Irmak Hakman — 2026-12-15 00:22
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * YouTube links as music tracks. A track keeps the plain watch address in its
 * `url` and YOUTUBE_MIME in `mime_type`; the browser plays it in YouTube's own
 * player (public/js/lib/youtube-player.js). Nothing is downloaded.
 */
export const YOUTUBE_MIME = 'video/youtube';

/** The 11-character video id in any usual form of a YouTube link, or ''. */
export function youtubeId(link) {
  let u;
  try { u = new URL(String(link || '').trim()); } catch { return ''; }
  if (!/^https?:$/.test(u.protocol)) return '';
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const part = u.pathname.split('/');
  const id = host === 'youtu.be' ? part[1]
    : host !== 'youtube.com' && host !== 'youtube-nocookie.com' ? ''
    : part[1] === 'watch' ? u.searchParams.get('v')
    : ['embed', 'shorts', 'live'].includes(part[1]) ? part[2] : '';
  return /^[\w-]{11}$/.test(id || '') ? id : '';
}

/** The one form stored and sent to the pages. */
export const youtubeUrl = (id) => 'https://www.youtube.com/watch?v=' + id;

/**
 * Asks YouTube for a video's title.
 * @returns {Promise<{title?:string, refused?:string}>} refused: why it cannot be
 *   used here. Both empty when YouTube could not be reached.
 */
export async function youtubeLookup(id, fetchFn = fetch) {
  try {
    const r = await fetchFn('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(youtubeUrl(id)),
      { signal: AbortSignal.timeout(6000) });
    if (r.status === 401 || r.status === 403) return { refused: 'The owner of this video does not let other sites play it.' };
    if (r.status === 400 || r.status === 404) return { refused: 'YouTube has no video at this link.' };
    if (!r.ok) return {};
    return { title: String((await r.json()).title || '') };
  } catch { return {}; }
}
