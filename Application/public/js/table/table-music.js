// Written by Irmak Hakman — 2026-12-15 00:22
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── Music Player — table screen module ───────────────────────────────────────
// The table screen is an audio SINK: it holds the page's <audio> element, plays
// whatever the DM broadcasts over realtime, and shows the floating player.
//
// It owns NO player UI of its own. The controls live in /music.html, which the
// modal loads in an iframe and the ↗ button opens as a standalone window — the
// same page the desktop client opens. See js/lib/music-sync.js for how the two
// agree on which window actually makes the sound.

let _musicPlaying     = false;
let _musicCurrentName = null;
let _musicDuration    = 0;
let _musicPos         = 0;      // last known position, and when it was known
let _musicPosAt       = 0;
let _musicLoopMode    = 'none';
let _musicSeeking     = false;
let _musicProgressTick = null;

let _musicArb         = null;   // audio-ownership arbiter
let _musicOwning      = true;   // does THIS window play the audio?
let _musicModalLoaded = false;  // iframe src is set on first open, not on page load

// The page's <audio>, which also plays YouTube links (js/lib/youtube-player.js).
function _musicEl() {
  const el = document.getElementById('bg-music');
  return el && typeof musicSink === 'function' ? musicSink(el) : el;
}

// ── Time helpers ──────────────────────────────────────────────────────────────
function fmtTime(s) {
  return typeof musicFmtTime === 'function'
    ? musicFmtTime(s)
    : (!isFinite(s) || s < 0 ? '0:00'
       : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'));
}

// ── Progress tick (runs every 500ms while playing) ────────────────────────────
function startProgressTick() {
  if (_musicProgressTick) return;
  _musicProgressTick = setInterval(tickProgress, 500);
}

function stopProgressTick() {
  clearInterval(_musicProgressTick);
  _musicProgressTick = null;
}

function tickProgress() {
  const audioEl = _musicEl();
  if (!audioEl) return;
  const pos = audioEl.currentTime;
  const dur = isFinite(audioEl.duration) ? audioEl.duration : _musicDuration;
  renderMusicPosition(pos);
  // Windows that are not playing the audio (the modal's iframe, a second
  // screen) run their clock off these broadcasts.
  if (_musicOwning && _musicArb) _musicArb.post({ t: 'pos', position: pos, duration: dur });
}

function renderMusicPosition(pos) {
  _musicPos = pos; _musicPosAt = Date.now();
  if (!_musicSeeking) {
    const sk = document.getElementById('now-playing-seek');
    if (sk) { sk.max = _musicDuration || 100; sk.value = pos; }
  }
  const posEl = document.getElementById('now-playing-pos');
  if (posEl) posEl.textContent = fmtTime(pos);
}

function updateDurationDisplay(dur) {
  _musicDuration = dur;
  const durEl = document.getElementById('now-playing-dur');
  if (durEl) durEl.textContent = fmtTime(dur);
  const sk = document.getElementById('now-playing-seek');
  if (sk && dur) sk.max = dur;
}

// ── Resume audio from the server's playback state ─────────────────────────────
function _resumeAudioFromServer() {
  const audioEl = _musicEl();
  if (!audioEl) return;
  fetch('/api/sound/state').then(r => r.json()).then(st => {
    _musicLoopMode = st.loopMode || 'none';
    applyLoopToAudio(_musicLoopMode);
    if (st.duration) updateDurationDisplay(st.duration);
    if (!st.url) return;

    _musicCurrentName = st.name;
    const currentPos  = st.currentPosition ?? 0;

    if (!st.isPlaying) { renderMusicPosition(currentPos); updateNowPlaying(st.name, 'paused'); return; }

    _musicPlaying = true;
    updateNowPlaying(st.name, _musicOwning ? 'loading' : 'playing');
    if (!_musicOwning) { renderMusicPosition(currentPos); return; }

    const fullUrl = new URL(st.url, location.origin).href;
    if (audioEl.src !== fullUrl) {
      if (currentPos > 0) {
        audioEl.addEventListener('loadedmetadata', () => { audioEl.currentTime = currentPos; }, { once: true });
      }
      audioEl.src = st.url;
      audioEl.trackName = st.name;
    } else if (currentPos > 0) {
      audioEl.currentTime = currentPos;
    }
    audioEl.play()
      .then(() => updateNowPlaying(_musicCurrentName, 'playing'))
      .catch(() => {});
    startProgressTick();
  }).catch(() => {});
}

// ── Init (called by table-main.js once the role is known) ─────────────────────
function initMusicPlayer() {
  const audioEl = _musicEl();
  if (!audioEl) return;
  audioEl.onvolume = setLocalVolume;
  // The floating player (js/lib/youtube-player.js) is the table's music display,
  // for uploaded tracks too. The console has its own panel and only shows videos.
  if (typeof musicBoxInit === 'function') musicBoxInit({
    always: !document.getElementById('now-playing-bar'),
    name: () => _musicCurrentName, playing: () => _musicPlaying, duration: () => _musicDuration,
    position: () => _musicOwning && audioEl.src ? audioEl.currentTime
      : _musicPos + (_musicPlaying ? (Date.now() - _musicPosAt) / 1000 : 0),
    isDm: () => sessionRole === 'dm' && !!masterPw,
    send: musicSendControl, seek: musicSeekSend, setVolume: setLocalVolume,
  });

  const savedVol = localStorage.getItem('localVolume');
  if (savedVol !== null) applyLocalVolume(savedVol);

  if (sessionRole === 'dm') {
    const btn = document.getElementById('btn-music');
    if (btn) btn.style.display = '';
    audioEl.addEventListener('loadedmetadata', () => {
      if (_musicOwning && isFinite(audioEl.duration) && audioEl.duration > 0) {
        musicSendControl({ action: 'duration', duration: audioEl.duration });
      }
    });
  } else {
    const btn = document.getElementById('btn-send-song');
    if (sessionRole === 'character' && btn) btn.style.display = '';
    const sk = document.getElementById('now-playing-seek');
    if (sk) { sk.style.pointerEvents = 'none'; sk.style.cursor = 'default'; }
  }

  // Join the audio election (js/lib/music-sync.js). Whichever window is already
  // playing keeps the sound; this one plays only when nothing else does.
  if (typeof createAudioArbiter === 'function') {
    _musicOwning = false;       // stay silent until the election settles
    _musicArb = createAudioArbiter({
      priority: MUSIC_PRIO_TABLE,
      onAcquire() {
        _musicOwning = true;
        _resumeAudioFromServer();
      },
      onRelease() {
        _musicOwning = false;
        const el = _musicEl();
        if (el) { el.pause(); el.removeAttribute('src'); el.load(); }
        stopProgressTick();
      },
      onMessage(m) {
        if (!m) return;
        if (m.t === 'pos' && !_musicOwning) {
          if (m.duration && m.duration !== _musicDuration) updateDurationDisplay(m.duration);
          renderMusicPosition(m.position);
        } else if (m.t === 'volume') {
          applyLocalVolume(m.v);
        }
      },
    }).start();
  }

  // Paint the bar from the server right away; audio waits for the election.
  _resumeAudioFromServer();
}

// ── SSE handler (called by table-realtime.js for 'sound' channel) ─────────────
function handleSoundEvent(d) {
  if (d.action === 'requests') { if (typeof musicAskedLoad === 'function') musicAskedLoad(); return; }
  const audioEl = _musicEl();
  if (!audioEl) return;

  if (d.action === 'play') {
    _musicCurrentName = d.name;
    _musicPlaying     = true;
    if (d.duration) updateDurationDisplay(d.duration);

    if (_musicOwning) {
      const fullUrl     = d.url ? new URL(d.url, location.origin).href : '';
      const isSameTrack = fullUrl && audioEl.src === fullUrl;
      if (fullUrl && !isSameTrack) {
        const pos = d.position ?? 0;
        if (pos > 0) {
          audioEl.addEventListener('loadedmetadata', () => { audioEl.currentTime = pos; }, { once: true });
        }
        audioEl.src = d.url;
        audioEl.trackName = d.name;
      } else if (isSameTrack && typeof d.position === 'number' && Math.abs(audioEl.currentTime - d.position) > 1) {
        audioEl.currentTime = d.position;
      }
      updateNowPlaying(d.name, 'loading');
      audioEl.play()
        .then(() => updateNowPlaying(_musicCurrentName, 'playing'))
        .catch(() => {});
      startProgressTick();
    } else {
      updateNowPlaying(d.name, 'playing');
      renderMusicPosition(d.position ?? 0);
    }
  } else if (d.action === 'pause') {
    if (_musicOwning) audioEl.pause();
    _musicPlaying = false;
    stopProgressTick();
    if (typeof d.position === 'number') renderMusicPosition(d.position);
    updateNowPlaying(_musicCurrentName, 'paused');
  } else if (d.action === 'stop') {
    if (_musicOwning) { audioEl.pause(); audioEl.removeAttribute('src'); audioEl.load(); }
    _musicPlaying     = false;
    _musicCurrentName = null;
    stopProgressTick();
    updateDurationDisplay(0);
    renderMusicPosition(0);
    updateNowPlaying(null, null);
  } else if (d.action === 'seek') {
    if (_musicOwning) audioEl.currentTime = d.position ?? 0;
    else renderMusicPosition(d.position ?? 0);
  } else if (d.action === 'duration') {
    updateDurationDisplay(d.duration ?? 0);
  } else if (d.action === 'loopMode') {
    _musicLoopMode = d.loopMode || 'none';
    applyLoopToAudio(_musicLoopMode);
  }
}

// ── Now Playing bar ───────────────────────────────────────────────────────────
function updateNowPlaying(name, state) {
  const bar     = document.getElementById('now-playing-bar');
  const stateEl = document.getElementById('now-playing-state');
  const nameEl  = document.getElementById('now-playing-name');
  if (bar) bar.style.display = name ? 'flex' : 'none';
  if (stateEl) stateEl.textContent =
      state === 'paused'  ? 'Paused:'  :
      state === 'loading' ? 'Loading:' : 'Now playing:';
  if (nameEl) nameEl.textContent = name || '';
  if (typeof ytmRender === 'function') ytmRender();
}

// ── Local volume — this machine only, shared by every window of the app ───────
function applyLocalVolume(val) {
  const pct = Math.max(0, Math.min(100, parseInt(val, 10) || 0));
  const slider = document.getElementById('local-vol-slider');
  if (slider && String(slider.value) !== String(pct)) slider.value = pct;
  const label = document.getElementById('local-vol-pct');
  if (label) label.textContent = pct + '%';
  const audioEl = _musicEl();
  if (audioEl) audioEl.volume = pct / 100;
  localStorage.setItem('localVolume', String(pct));
}

function setLocalVolume(val) {
  applyLocalVolume(val);
  if (_musicArb) _musicArb.post({ t: 'volume', v: parseInt(val, 10) || 0 });
}

// ── Seek from the Now Playing bar (DM only) ───────────────────────────────────
function musicSeekInput(val) {
  if (sessionRole !== 'dm') return;
  _musicSeeking = true;
  const posEl = document.getElementById('now-playing-pos');
  if (posEl) posEl.textContent = fmtTime(parseFloat(val));
}

function musicSeekSend(val) {
  if (sessionRole !== 'dm') return;
  _musicSeeking = false;
  const pos = parseFloat(val);
  const audioEl = _musicEl();
  if (audioEl && _musicOwning) audioEl.currentTime = pos;
  musicSendControl({ action: 'seek', position: pos });
}

function applyLoopToAudio(mode) {
  const audioEl = _musicEl();
  if (!audioEl) return;
  audioEl.loop = (mode === 'track');
  // Only the DM's client advances the playlist, and only while it is the window
  // actually playing the track — otherwise every client would fire a 'next'.
  // The server knows what comes next: the queue, then the playlist.
  audioEl.onended = sessionRole === 'dm' && _musicOwning
    && mode !== 'track' ? () => musicSendControl({ action: 'ended', url: audioEl.src }) : null;
}

function musicSendControl(body) {
  if (sessionRole !== 'dm' || !masterPw) return;
  fetch('/api/sound/control', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
    body: JSON.stringify(body),
  }).catch(() => {});
}

// ── Modal — the real controls, loaded from /music.html ────────────────────────
// The modal used to be a fixed 600px box, so with nothing playing it was mostly
// empty space below the track list. The iframe is same-origin, so we measure the
// embedded document and size the frame to it, then keep watching: the height
// changes when a playlist is picked and the track list appears.
let _musicFrameObserver = null;

function _fitMusicFrame() {
  const frame = document.getElementById('music-frame');
  if (!frame) return;
  let doc;
  try { doc = frame.contentDocument; } catch { return; }   // cross-origin: leave it alone
  if (!doc || !doc.body) return;
  // Measure the BODY only. documentElement.scrollHeight is never smaller than
  // the iframe's own viewport, so including it means the frame can grow but can
  // never shrink back - it just re-reports whatever height it already has.
  // body is height:auto under body.embed, so it is the real content height.
  const h = doc.body.scrollHeight;
  if (!h) return;
  // cap so a long track list scrolls inside the frame instead of pushing the
  // modal past the viewport
  frame.style.height = Math.min(h, Math.round(window.innerHeight * 0.8)) + 'px';
}

function _watchMusicFrame() {
  const frame = document.getElementById('music-frame');
  if (!frame || !frame.contentDocument || !frame.contentDocument.body) return;
  _fitMusicFrame();
  if (_musicFrameObserver) _musicFrameObserver.disconnect();
  if (typeof ResizeObserver === 'function') {
    _musicFrameObserver = new ResizeObserver(_fitMusicFrame);
    _musicFrameObserver.observe(frame.contentDocument.body);
  }
}

function openMusicModal() {
  const modal = document.getElementById('music-modal');
  if (!modal) return;
  const frame = document.getElementById('music-frame');
  if (frame && !_musicModalLoaded) {
    frame.addEventListener('load', _watchMusicFrame);
    frame.src = '/music.html?embed=1';
    _musicModalLoaded = true;
  }
  modal.style.display = 'flex';
  // already loaded from a previous open: re-measure, the content may have moved on
  if (_musicModalLoaded) setTimeout(_watchMusicFrame, 0);
}

function closeMusicModal() {
  const modal = document.getElementById('music-modal');
  if (modal) modal.style.display = 'none';
  if (_musicFrameObserver) { _musicFrameObserver.disconnect(); _musicFrameObserver = null; }
}

// ── Pop-out player ────────────────────────────────────────────────────────────
// A plain standalone window on the same page the desktop client opens. It seeds
// itself from the server and joins the audio election: it plays only if no other
// window already is, and takes over when the window playing closes.
function openMusicPopup() {
  closeMusicModal();
  window.open(
    '/music.html', 'rpg-music',
    'width=440,height=620,resizable=yes,scrollbars=no,toolbar=no,menubar=no,location=no,status=no'
  );
}

// Close on backdrop
document.addEventListener('DOMContentLoaded', () => {
  const modal = document.getElementById('music-modal');
  if (modal) modal.addEventListener('click', e => { if (e.target === modal) closeMusicModal(); });
});
