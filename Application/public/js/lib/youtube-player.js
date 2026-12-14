// Written by Irmak Hakman — 2026-12-15 00:22
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

// ── YouTube tracks ───────────────────────────────────────────────────────────
// A track in the library can be a YouTube link instead of an uploaded file. It
// plays in YouTube's own player, shown on the page.
//
// musicSink(audio) wraps a page's <audio> element in an object with the same
// few members the music code uses (src, play, pause, currentTime, ...). Given a
// YouTube link it drives the video, given anything else it drives the element.
// So the table, the music window, the info panel and every other page follow the
// DM's play, stop, next and scenes exactly as they do for uploaded tracks.
//
// YouTube's rules shape the rest (Required Minimum Functionality):
//   - the player is always visible while it plays, never smaller than 200 x 200
//   - nothing is drawn over it: "Tap to turn on music" stands where the player
//     will be, and the player is loaded by the tap
//
// The box floats and is dragged by its title line to wherever it is not in the
// way; each device remembers the place. On the table it is also the display for
// uploaded tracks, then without a video. The DM pauses, stops and skips for
// everyone from it, also by tapping the video. It is never moved in the DOM,
// because moving an iframe reloads it: in the music window it is laid over an
// empty slot instead.
//
// The songs players ask for (POST /api/sound/requests) end up here too.

const YTM_MIN   = 200;             // YouTube's smallest allowed player, px
const YTM_DRIFT = 3;               // seconds off the table's clock before we correct
const YTM_KEY_ON    = 'ytmTurnedOn';   // this device has turned the music on before
const YTM_KEY_SPOT = 'ytmSpot';        // where the box was dragged to

/** The video id of a YouTube track's address as the server stores it, or ''. */
function ytmVideoId(url) {
  const m = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/.exec(String(url || ''));
  return m ? m[1] : '';
}

const ytm = {
  url: '', id: '', name: '',
  playing: false,                  // what the table wants, not what the video does
  pos: 0, at: 0,                   // the table's clock: position `pos` at time `at`
  duration: 0, volume: 100, loop: false, onended: null,
  turnedOn: false,                 // a player may be loaded on this page
  player: null, ready: false, state: -1, error: '',
  lastSync: 0, started: null,      // started: play()'s promise resolver
  box: null, slot: null, spot: null, sink: null, hint: 0,
  page: null,                      // what the page tells the box: musicBoxInit()
  asked: [], askedEl: null,        // songs waiting for the DM
  cmdAt: 0,                        // when the table last told the video what to do
};

/** Where the table is in the track now. */
function ytmNow() {
  const p = ytm.playing ? ytm.pos + (Date.now() - ytm.at) / 1000 : ytm.pos;
  return ytm.duration ? Math.min(p, ytm.duration) : p;
}
function ytmSetNow(pos) { ytm.pos = Math.max(0, Number(pos) || 0); ytm.at = Date.now(); }

// ── The audio element's stand-in ─────────────────────────────────────────────
function musicSink(audio) {
  if (!audio) return null;
  if (audio._musicSink) return audio._musicSink;
  const listeners = [];            // { fn, once } for 'loadedmetadata'
  const metadata = () => {
    for (const l of [...listeners]) {
      if (l.once) listeners.splice(listeners.indexOf(l), 1);
      l.fn();
    }
  };
  audio.addEventListener('loadedmetadata', metadata);
  const onYt = () => ytm.sink === sink && !!ytm.url;
  const sink = {
    get src() { return onYt() ? ytm.url : audio.src; },
    set src(url) {
      if (ytmVideoId(url)) {
        audio.pause();
        audio.removeAttribute('src');
        ytm.sink = sink;
        ytmLoad(url);
        // The music code waits for the length before it sets the position. A
        // video's length is only known once it plays, so let it set that now.
        for (const l of listeners.filter(x => x.once)) { listeners.splice(listeners.indexOf(l), 1); l.fn(); }
      } else {
        if (onYt()) ytmClose();
        audio.src = url;
      }
    },
    get currentTime() { return onYt() ? ytmNow() : audio.currentTime; },
    set currentTime(v) { if (onYt()) ytmSeek(v); else audio.currentTime = v; },
    get duration() { return onYt() ? (ytm.duration || NaN) : audio.duration; },
    get paused() { return onYt() ? !ytm.playing : audio.paused; },
    get volume() { return audio.volume; },
    set volume(v) { audio.volume = v; ytmSetVolume(v * 100); },
    get loop() { return audio.loop; },
    set loop(v) { audio.loop = v; ytm.loop = !!v; },
    get onended() { return audio.onended; },
    set onended(fn) { audio.onended = fn; ytm.onended = fn; },
    set trackName(v) { ytm.name = v || ''; ytmRender(); },
    /** Set by the page: the listener moved the volume on the player's box. */
    onvolume: null,
    play() { return onYt() ? ytmPlay() : audio.play(); },
    pause() { if (onYt()) ytmPause(); else audio.pause(); },
    load: () => { if (!onYt()) audio.load(); },
    removeAttribute(k) { if (k === 'src' && onYt()) ytmClose(); audio.removeAttribute(k); },
    addEventListener(type, fn, o) {
      if (type === 'loadedmetadata') listeners.push({ fn, once: !!(o && o.once) });
      else audio.addEventListener(type, fn, o);
    },
    _metadata: metadata,
  };
  audio._musicSink = sink;
  return sink;
}

// ── What the music code asks for ─────────────────────────────────────────────
function ytmLoad(url) {
  ytm.cmdAt = Date.now();
  ytm.url = url;
  ytm.id = ytmVideoId(url);
  ytm.duration = 0;
  ytm.error = '';
  ytmSetNow(0);
  if (ytm.player && ytm.ready) ytm.state = -1;
}
function ytmPlay() {
  ytm.cmdAt = Date.now();
  ytm.playing = true;
  ytm.at = Date.now();
  if (ytm.started) ytm.started = null;
  const p = new Promise(resolve => { ytm.started = resolve; });
  ytmRender();                     // the box first: the player goes into it
  if (ytmMayStart()) ytmStart();
  ytmRender();
  return p;
}
function ytmPause() {
  ytm.cmdAt = Date.now();
  ytmSetNow(ytmNow());
  ytm.playing = false;
  ytm.started = null;
  if (ytm.ready) ytm.player.pauseVideo();
  ytmRender();
}
function ytmSeek(pos) {
  ytmSetNow(pos);
  ytm.lastSync = Date.now();
  if (ytm.ready && ytm.state !== -1) ytmJump(ytm.pos);
}
// A jump past what the player has loaded sometimes leaves it buffering for
// good. A player opened at that second does play, so after a few seconds of
// nothing it is opened again there.
function ytmJump(pos) {
  ytm.cmdAt = Date.now();
  ytm.player.seekTo(pos, true);
  clearTimeout(ytm.jump);
  if (!ytm.playing) return;
  ytm.jump = setTimeout(() => { if (ytm.playing && ytm.player && ytm.state !== 1) ytmReopen(); }, 4000);
}
function ytmReopen() { ytmDropPlayer(); ytmStart(); ytmRender(); }
function ytmSetVolume(pct) {
  ytm.volume = Math.max(0, Math.min(100, Math.round(pct) || 0));
  if (ytm.ready) ytm.player.setVolume(ytm.volume);
  const v = ytm.box && ytm.box.querySelector('.ytm-vol');
  if (v && String(v.value) !== String(ytm.volume)) v.value = ytm.volume;
}
function ytmClose() {
  Object.assign(ytm, { url: '', id: '', playing: false, pos: 0, duration: 0, error: '', started: null });
  ytmDropPlayer();
  ytmRender();
}

// ── Loading the player ───────────────────────────────────────────────────────
// Sound needs a tap on the page first. A device that has turned the music on
// before only needs any tap, so after that one the player loads by itself.
function ytmMayStart() {
  if (ytm.turnedOn) return true;
  let before = false;
  try { before = localStorage.getItem(YTM_KEY_ON) === '1'; } catch {}
  const tapped = !!(navigator.userActivation && navigator.userActivation.hasBeenActive);
  if (before && tapped) ytm.turnedOn = true;
  return ytm.turnedOn;
}
function ytmTurnOn() {
  ytm.turnedOn = true;
  try { localStorage.setItem(YTM_KEY_ON, '1'); } catch {}
  ytm.error = '';
  ytmStart();
  ytmRender();
}

let _ytmApi = null;
function ytmApi() {
  if (_ytmApi) return _ytmApi;
  _ytmApi = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve();
    window.onYouTubeIframeAPIReady = () => resolve();
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { _ytmApi = null; s.remove(); reject(new Error('YouTube did not load')); };
    document.head.appendChild(s);
  });
  return _ytmApi;
}

function ytmStart() {
  if (!ytm.url || !ytm.playing) return;
  if (ytm.player) {
    if (!ytm.ready) return;        // onReady looks at what is wanted by then
    if (ytm.loadedId !== ytm.id) {
      if (ytmNow() > YTM_DRIFT) { ytmReopen(); return; }   // opened at the table's second
      ytm.loadedId = ytm.id;
      ytm.player.loadVideoById(ytm.id);
    } else {
      ytm.player.playVideo();
      ytmSync(true);
    }
    ytmWatchStart();
    return;
  }
  const frame = document.createElement('iframe');
  frame.title = 'YouTube: ' + (ytm.name || 'music');
  frame.allow = 'autoplay; encrypted-media; picture-in-picture';
  // The app sends no referrer to other sites; YouTube refuses to play without
  // one (error 153). This gives it the address's origin, nothing more.
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.src = 'https://www.youtube.com/embed/' + ytm.id + '?' + new URLSearchParams({
    enablejsapi: 1, origin: location.origin, autoplay: 1, playsinline: 1,
    controls: 0, disablekb: 1, rel: 0, start: Math.floor(ytmNow()),
  });
  ytm.loadedId = ytm.id;
  ytm.box.querySelector('.ytm-video').replaceChildren(frame);
  const player = ytm.player = {};  // taken: a second play() while the API loads adds no second player
  ytmApi().then(() => {
    if (ytm.player !== player) return;
    ytm.player = new YT.Player(frame, { events: {
      onReady: ytmReady, onStateChange: e => ytmState(e.data), onError: e => ytmFailed(e.data),
      onAutoplayBlocked: () => { ytm.hint = 1; ytmRender(); },
    } });
  }).catch(() => { if (ytm.player === player) ytmFailed(0); });
  ytmWatchStart();
}
function ytmDropPlayer() {
  clearTimeout(ytm.watch);
  clearTimeout(ytm.jump);
  try { if (ytm.ready) ytm.player.destroy(); } catch {}
  Object.assign(ytm, { player: null, ready: false, state: -1, loadedId: '', hint: 0 });
  if (ytm.box) ytm.box.querySelector('.ytm-video').replaceChildren();
}
// Some browsers (iPhones above all) want the tap on the video itself.
function ytmWatchStart() {
  clearTimeout(ytm.watch);
  ytm.hint = 0;
  ytm.watch = setTimeout(() => {
    if (ytm.playing && ytm.player && ytm.state !== 1 && ytm.state !== 3) { ytm.hint = 1; ytmRender(); }
  }, 6000);
}

// ── What the video tells us ──────────────────────────────────────────────────
function ytmReady() {
  ytm.ready = true;
  ytm.player.setVolume(ytm.volume);
  if (!ytm.playing) ytm.player.pauseVideo();
  else if (ytm.loadedId !== ytm.id) ytmStart();
  else ytm.player.playVideo();
}
function ytmState(s) {
  ytm.state = s;
  const tapped = (s === 1 || s === 2) && ytmTapped();
  if (s === 1) {                                   // playing
    if (!ytm.playing) {                            // but the table is paused
      ytm.player.pauseVideo();
      if (tapped && ytmIsDm()) musicToggle();
      return;
    }
    ytm.hint = 0;
    clearTimeout(ytm.jump);
    const d = ytm.player.getDuration();
    if (d > 0 && d !== ytm.duration) { ytm.duration = d; if (ytm.sink) ytm.sink._metadata(); }
    ytmSync(false);
    if (ytm.started) { const ok = ytm.started; ytm.started = null; ok(); }
  } else if (s === 0 && ytm.playing) {             // ended
    if (ytm.loop) { ytmSetNow(0); ytm.player.seekTo(0, true); ytm.player.playVideo(); }
    else if (ytm.onended) ytm.onended();
  } else if (s === 2 && ytm.playing) {
    if (tapped && ytmIsDm() && !(ytm.duration && ytmNow() > ytm.duration - 2)) musicToggle();   // for everyone
    else ytm.hint = 1;                             // on this device only
  }
  ytmRender();
}
// Whether the video changed because someone tapped it here, not because the
// table, YouTube or the phone did it. A tap gives the iframe the focus; it is
// taken back so that the next change is not mistaken for another tap.
function ytmTapped() {
  const f = ytm.box && ytm.box.querySelector('iframe');
  if (!f || document.activeElement !== f) return false;
  f.blur();
  return document.visibilityState === 'visible' && Date.now() - ytm.cmdAt > 800;
}
// An advert, a slow connection or a pause on this device leaves the video
// behind the table. Catch up, but not over and over.
function ytmSync(force) {
  if (!ytm.ready || (!force && Date.now() - ytm.lastSync < 5000)) return;
  const want = ytmNow();
  if (Math.abs(ytm.player.getCurrentTime() - want) <= YTM_DRIFT) return;
  if (ytm.duration && want >= ytm.duration - 1) return;
  ytm.lastSync = Date.now();
  ytmJump(want);
}
function ytmFailed(code) {
  ytm.error = code === 100 ? 'This video is gone from YouTube.'
    : code === 101 || code === 150 ? 'The owner of this video does not let other sites play it.'
    : code === 0 ? 'YouTube could not be reached.'
    : 'YouTube could not play this video (error ' + code + ').';
  ytmDropPlayer();
  ytmRender();
  // A video that will never play must not hold up the queue.
  const url = ytm.url;
  if ([2, 100, 101, 150].includes(code)) setTimeout(() => {
    if (ytm.url === url && ytm.error && ytm.playing && ytm.onended) ytm.onended();
  }, 8000);
}

// ── The page behind the box ──────────────────────────────────────────────────
/**
 * Called once by a page that plays the table's music. Everything is a function:
 * name, playing, position, duration, isDm, send(body), seek(pos), setVolume(pct).
 * `always`: show the box for uploaded tracks too, not only for videos.
 */
function musicBoxInit(page) {
  ytm.page = page;
  musicAskedLoad();
  // A phone that slept has missed the events.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') musicAskedLoad(); });
  ytmRender();
}
function ytmIsDm() { return !!(ytm.page && ytm.page.isDm()); }
function ytmPlaying() { return ytm.url ? ytm.playing : !!(ytm.page && ytm.page.playing()); }
function ytmPosition() { return ytm.url ? ytmNow() : ytm.page ? ytm.page.position() : 0; }
function ytmLength() { return ytm.url && ytm.duration ? ytm.duration : (ytm.page && ytm.page.duration()) || 0; }

/** The DM's pause and play, for everyone. */
function musicToggle() {
  if (!ytmIsDm()) return;
  ytm.page.send({ action: ytmPlaying() ? 'pause' : 'resume', position: ytmPosition() });
}

// ── Songs players ask for ────────────────────────────────────────────────────
function musicWho() {
  let s = {};
  try { s = JSON.parse(sessionStorage.getItem('rpgSession') || 'null') || {}; } catch {}
  const h = { 'Content-Type': 'application/json' };
  if (s.role === 'dm') h['X-Master-Password'] = s.masterPw || '';
  else if (s.role === 'character') { h['X-Character-Id'] = s.characterId || ''; if (s.charPw) h['X-Character-Password'] = s.charPw; }
  return { dm: s.role === 'dm' && !!s.masterPw, headers: h };
}
async function musicAskedLoad() {
  const who = musicWho();
  if (!who.dm) return;
  try {
    const r = await fetch('/api/sound/requests', { headers: who.headers });
    if (r.ok) ytm.asked = await r.json();
  } catch { return; }
  ytmRender();
  ytmRenderAsked(ytm.askedEl);
}
/** Shows the waiting songs in an element of the page as well (the music window). */
function musicAskedInto(el) { ytm.askedEl = el; musicAskedLoad(); }

function ytmRenderAsked(el) {
  if (!el) return;
  el.hidden = !ytm.asked.length;
  el.classList.add('ytm-asked');
  el.replaceChildren(...ytm.asked.map(a => {
    const row = document.createElement('div');
    row.className = 'ytm-ask';
    const text = document.createElement('div');
    const by = document.createElement('b');
    by.textContent = a.by + ' asks for';
    const song = document.createElement('a');
    song.textContent = a.name; song.href = a.url; song.target = '_blank'; song.rel = 'noopener'; song.title = 'Listen on YouTube first';
    text.append(by, song);
    const btns = document.createElement('div');
    for (const [label, body] of [['Play now', { approve: true }], ['Queue', { approve: true, queue: true }], ['No', { approve: false }]]) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn sm'; b.textContent = label;
      b.addEventListener('click', async () => {
        btns.querySelectorAll('button').forEach(x => { x.disabled = true; });
        try { await fetch('/api/sound/requests/' + encodeURIComponent(a.id), { method: 'POST', headers: musicWho().headers, body: JSON.stringify(body) }); } catch {}
        musicAskedLoad();
      });
      btns.append(b);
    }
    row.append(text, btns);
    return row;
  }));
}

/** A player sends the DM a link; the DM puts one straight into the queue. */
function musicAskOpen() {
  ytmStyle();
  const dm = musicWho().dm;
  let d = document.getElementById('ytm-dialog');
  if (d) d.remove();
  d = document.createElement('dialog');
  d.id = 'ytm-dialog';
  d.innerHTML = `<form><b>${dm ? 'Add a YouTube link to the queue' : 'Send the DM a song'}</b>
    <label>YouTube link<input type="url" required placeholder="https://www.youtube.com/watch?v=…" autocomplete="off"></label>
    <p role="status">${dm ? 'It plays after the current track.' : 'It plays for everyone once the DM says yes.'}</p>
    <div><button type="button" class="ytm-no">Close</button><button type="submit" class="ytm-go">${dm ? 'Add' : 'Send'}</button></div></form>`;
  document.body.appendChild(d);
  const say = d.querySelector('p'), input = d.querySelector('input'), go = d.querySelector('.ytm-go');
  d.querySelector('.ytm-no').addEventListener('click', () => d.close());
  d.addEventListener('close', () => d.remove());
  d.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    go.disabled = true;
    say.textContent = 'Sending…';
    try {
      const r = await fetch(dm ? '/api/sound/queue' : '/api/sound/requests', { method: 'POST', headers: musicWho().headers, body: JSON.stringify({ url: input.value }) });
      const j = await r.json().catch(() => ({}));
      say.textContent = r.ok ? (dm ? 'Added: ' : 'Sent to the DM: ') + j.name : j.error || 'That did not work. Please try again.';
      if (r.ok) input.value = '';
    } catch { say.textContent = 'No connection. Please try again.'; }
    go.disabled = false;
  });
  d.showModal();
  input.focus();
}

// ── The box ──────────────────────────────────────────────────────────────────
function ytmIcon(id) { return `<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-${id}"></use></svg>`; }
function ytmTime(s) { return typeof musicFmtTime === 'function' ? musicFmtTime(s) : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }
function ytmStyle() {
  if (document.getElementById('ytm-style')) return;
  const st = document.createElement('style');
  st.id = 'ytm-style';
  st.textContent = YTM_CSS;
  document.head.appendChild(st);
}

function ytmBuild() {
  ytmStyle();
  const b = ytm.box = document.createElement('section');
  b.id = 'ytm';
  b.hidden = true;
  b.setAttribute('aria-label', 'Music');
  b.innerHTML = `
    <div class="ytm-hdr" tabindex="0" role="group" aria-label="Music player. Drag, or use the arrow keys, to move it" title="Drag to move"><span class="ytm-grip" aria-hidden="true"></span>
      <div class="ytm-what"><div class="ytm-name"></div><div class="ytm-sub"></div></div></div>
    <div class="ytm-view"><div class="ytm-video"></div>
      <div class="ytm-card" hidden><button type="button" class="ytm-on"></button><p></p><a target="_blank" rel="noopener" hidden>Open on YouTube</a></div></div>
    <input class="ytm-seek" type="range" min="0" max="100" value="0" step="1" aria-label="Position in the track">
    <div class="ytm-ctl">
      <button type="button" class="ytm-dm ytm-play"></button>
      <button type="button" class="ytm-dm ytm-stop" title="Stop for everyone" aria-label="Stop for everyone">${ytmIcon('stop')}</button>
      <button type="button" class="ytm-dm ytm-next" title="Next track" aria-label="Next track">${ytmIcon('next')}</button>
      <button type="button" class="ytm-send" title="Send the DM a song">Send a song</button>
      <input class="ytm-vol" type="range" min="0" max="100" aria-label="Music volume on this device" title="Volume on this device"></div>
    <div class="ytm-in" hidden></div>`;
  document.body.appendChild(b);
  const q = c => b.querySelector(c);
  q('.ytm-vol').value = ytm.volume;
  q('.ytm-vol').addEventListener('input', e => {
    ytmSetVolume(e.target.value);
    if (ytm.page) ytm.page.setVolume(ytm.volume);
    else if (ytm.sink && ytm.sink.onvolume) ytm.sink.onvolume(ytm.volume);
  });
  q('.ytm-on').addEventListener('click', ytmTurnOn);
  q('.ytm-play').addEventListener('click', musicToggle);
  q('.ytm-stop').addEventListener('click', () => ytm.page.send({ action: 'stop' }));
  q('.ytm-next').addEventListener('click', () => ytm.page.send({ action: 'next' }));
  q('.ytm-send').addEventListener('click', musicAskOpen);
  const seek = q('.ytm-seek');
  seek.addEventListener('input', () => { ytm.seeking = true; q('.ytm-sub').textContent = ytmTime(+seek.value) + ' / ' + ytmTime(ytmLength()); });
  seek.addEventListener('change', () => { ytm.seeking = false; if (ytmIsDm()) ytm.page.seek(+seek.value); });

  // On a device that has said yes before, the first tap anywhere will do.
  const anyTap = () => { if (ytm.url && ytm.playing && !ytm.player && !ytm.error && ytmMayStart()) { ytmStart(); ytmRender(); } };
  document.addEventListener('click', anyTap);
  document.addEventListener('keyup', anyTap);

  ytmDragInit(b);
  window.addEventListener('resize', ytmPlace);
  // Until it is dragged it keeps to the map's corner, which moves with the panels.
  if (typeof MutationObserver === 'function') new MutationObserver(ytmPlace).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  setInterval(() => { if (!b.hidden) ytmRenderTime(); }, 1000);
}

function ytmRender() {
  const pageName = ytm.page && ytm.page.name();
  const show = !!ytm.url || !!(ytm.page && ((ytm.page.always && pageName) || ytm.asked.length));
  if (!ytm.box) { if (!show) return; ytmBuild(); }
  const b = ytm.box, q = c => b.querySelector(c);
  const on = !!(ytm.url || pageName), dm = ytmIsDm();
  b.hidden = !show;
  q('.ytm-name').textContent = !on ? 'Song requests' : ytm.url && ytm.name ? ytm.name : pageName || 'YouTube';
  q('.ytm-view').hidden = !ytm.url;
  q('.ytm-card').hidden = !!ytm.player;
  q('.ytm-on').innerHTML = ytm.error ? 'Try again' : ytmIcon('music') + ' Tap to turn on music';
  q('.ytm-card p').textContent = ytm.error || 'Your browser needs one tap before it plays sound.';
  q('.ytm-card a').hidden = !ytm.error;
  if (ytm.url) q('.ytm-card a').href = ytm.url;
  // The music window has its own controls below the box.
  q('.ytm-seek').hidden = q('.ytm-ctl').hidden = !ytm.page || !on;
  q('.ytm-seek').disabled = !dm;
  for (const x of b.querySelectorAll('.ytm-dm')) x.hidden = !dm;
  q('.ytm-send').hidden = dm;
  const label = ytmPlaying() ? 'Pause for everyone' : 'Play for everyone';
  if (q('.ytm-play').title !== label) {
    q('.ytm-play').title = label;
    q('.ytm-play').setAttribute('aria-label', label);
    q('.ytm-play').innerHTML = ytmIcon(ytmPlaying() ? 'pause' : 'play');
  }
  ytmRenderAsked(q('.ytm-in'));
  ytmRenderTime();
  ytmPlace();
}
function ytmRenderTime() {
  const b = ytm.box;
  if (!b || ytm.seeking) return;
  const on = !!(ytm.url || (ytm.page && ytm.page.name())), len = ytmLength();
  const pos = len ? Math.min(ytmPosition(), len) : ytmPosition();
  b.querySelector('.ytm-sub').textContent = !on ? ''
    : ytm.url && ytm.player && ytm.hint && ytm.playing ? 'Tap the video to play'
    : ytm.url && !ytm.player ? ''
    : (ytmPlaying() ? '' : 'Paused · ') + ytmTime(pos) + (len ? ' / ' + ytmTime(len) : '');
  const seek = b.querySelector('.ytm-seek');
  seek.max = Math.max(1, Math.floor(len) || 100);
  seek.value = pos;
}

// ── Where the box goes ───────────────────────────────────────────────────────
// `spot` is a share of the free space, 0 to 1 each way, so it fits every screen
// size and both ways of holding a phone, and the box is always whole on screen.
function ytmRoom() {
  return { w: Math.max(0, document.documentElement.clientWidth - ytm.box.offsetWidth), h: Math.max(0, window.innerHeight - ytm.box.offsetHeight) };
}
function ytmPlace() {
  const b = ytm.box;
  if (!b) return;
  const body = document.getElementById('np') && document.getElementById('body');
  if (body && !ytm.page) {                         // the music window
    if (b.hidden) { if (ytm.slot) { ytm.slot.remove(); ytm.slot = null; } return; }
    if (!ytm.slot) {
      ytm.slot = document.createElement('div');
      ytm.slot.id = 'ytm-slot';
      ytm.slot.style.cssText = `flex:none;height:${YTM_MIN}px`;
      body.before(ytm.slot);
    }
    b.className = 'ytm-top';
    const r = ytm.slot.getBoundingClientRect();
    Object.assign(b.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px' });
    return;
  }
  if (b.hidden) return;
  const room = ytmRoom();
  let x, y;
  if (!ytm.spot) { try { ytm.spot = JSON.parse(localStorage.getItem(YTM_KEY_SPOT) || 'null'); } catch {} }
  if (ytm.spot) { x = ytm.spot.x * room.w; y = ytm.spot.y * room.h; }
  else {
    const map = document.getElementById('canvas-area'), r = map && map.getBoundingClientRect();
    if (r && document.body.classList.contains('tbl-phone')) { x = r.right - b.offsetWidth - 8; y = r.top + 8; }
    else if (r) { x = r.left + 12; y = r.bottom - b.offsetHeight - 24; }
    else { x = room.w - 14; y = room.h - 12; }
  }
  b.style.left = Math.max(0, Math.min(room.w, x || 0)) + 'px';
  b.style.top = Math.max(0, Math.min(room.h, y || 0)) + 'px';
}
function ytmMoveTo(left, top) {
  const room = ytmRoom(), share = (v, of) => of ? Math.max(0, Math.min(1, v / of)) : 0;
  ytm.spot = { x: share(left, room.w), y: share(top, room.h) };
  ytmPlace();
}
function ytmKeepSpot() { try { localStorage.setItem(YTM_KEY_SPOT, JSON.stringify(ytm.spot)); } catch {} }
function ytmDragInit(b) {
  let from = null;
  const hdr = b.querySelector('.ytm-hdr');
  hdr.addEventListener('pointerdown', e => {
    if (e.button || ytm.slot) return;
    const r = b.getBoundingClientRect();
    from = { x: e.clientX - r.left, y: e.clientY - r.top };
    hdr.setPointerCapture(e.pointerId);
    b.classList.add('ytm-drag');                   // the video must not swallow the pointer
  });
  hdr.addEventListener('pointermove', e => { if (from) ytmMoveTo(e.clientX - from.x, e.clientY - from.y); });
  const end = () => { if (!from) return; from = null; b.classList.remove('ytm-drag'); if (ytm.spot) ytmKeepSpot(); };
  hdr.addEventListener('pointerup', end);
  hdr.addEventListener('pointercancel', end);
  hdr.addEventListener('keydown', e => {
    const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
    if (!step || ytm.slot) return;
    e.preventDefault(); e.stopPropagation();
    const r = b.getBoundingClientRect();
    ytmMoveTo(r.left + step[0], r.top + step[1]);
    ytmKeepSpot();
  });
}

const YTM_CSS = `
#ytm{position:fixed;z-index:810;box-sizing:border-box;width:${YTM_MIN + 2}px;background:var(--slate,#101a2c);color:var(--bone,#e6edf7);
  border:1px solid var(--rule-hi,#2a3854);border-radius:10px;box-shadow:0 6px 20px #000a;font:13px/1.25 var(--ui,system-ui,sans-serif);overflow:hidden}
#ytm[hidden],#ytm [hidden]{display:none!important}
#ytm .ytm-hdr{box-sizing:border-box;height:44px;display:flex;align-items:center;gap:9px;padding:0 10px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
#ytm.ytm-drag .ytm-hdr{cursor:grabbing}
#ytm.ytm-drag iframe{pointer-events:none}
#ytm .ytm-grip{flex:none;width:10px;height:18px;background:radial-gradient(circle,var(--ash,#8c9ab3) 1.5px,transparent 2px) 0 0/5px 6px}
#ytm .ytm-what{flex:1;min-width:0}
#ytm .ytm-name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ytm .ytm-sub{font-size:12px;color:var(--ash,#8c9ab3);font-variant-numeric:tabular-nums}
#ytm .ytm-sub:empty{display:none}
#ytm button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:34px;margin:0;padding:0 9px;border:1px solid var(--rule-hi,#2a3854);border-radius:8px;
  background:var(--slate-hi,#1b2740);color:inherit;font:600 13px var(--ui,system-ui,sans-serif);cursor:pointer}
#ytm button:disabled{opacity:.5}
#ytm button .lt-icon{width:16px;height:16px}
#ytm .ytm-view{width:${YTM_MIN}px;height:${YTM_MIN}px;background:#000}
#ytm .ytm-video{height:100%}
#ytm .ytm-video:empty{display:none}
#ytm iframe{display:block;width:100%;height:100%;border:0}
#ytm .ytm-card{box-sizing:border-box;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:10px;text-align:center;background:var(--sunken,#05080f)}
#ytm .ytm-card p{margin:0;color:var(--ash,#a3b1c7)}
#ytm .ytm-card a{color:var(--arc,#e0a93f)}
#ytm .ytm-on{min-height:48px;padding:6px 10px;border-color:var(--arc,#e0a93f);background:var(--arc,#e0a93f);color:var(--ink,#080c15);font-size:14px;font-weight:700}
#ytm input[type=range]{accent-color:var(--arc,#e0a93f);min-width:0;margin:0;padding:0}
#ytm input.ytm-seek[type=range]{display:block;box-sizing:border-box;width:calc(100% - 20px);height:22px;margin:4px 10px 0}
#ytm .ytm-seek:disabled{opacity:.8}
#ytm .ytm-ctl{display:flex;align-items:center;gap:5px;padding:4px 8px 8px}
#ytm .ytm-ctl button{flex:none}
#ytm .ytm-vol{flex:1;width:0}
#ytm .ytm-in{max-height:150px;overflow-y:auto;border-top:1px solid var(--rule-hi,#2a3854)}
.ytm-asked .ytm-ask{padding:8px 10px}
.ytm-asked .ytm-ask+.ytm-ask{border-top:1px solid var(--rule-hi,#2a3854)}
.ytm-asked b{display:block;font-weight:600}
.ytm-asked a{color:var(--arc,#e0a93f);overflow-wrap:anywhere}
.ytm-ask>div:last-child{display:flex;gap:5px;margin-top:6px}
#ytm .ytm-ask button{flex:1 1 auto;padding:0 6px}
/* The music window: the video with its name beside it. */
#ytm.ytm-top{display:flex;flex-direction:row-reverse;align-items:center;border-width:0 0 1px;border-radius:0;box-shadow:none}
#ytm.ytm-top .ytm-hdr{flex:1;min-width:0;height:auto;cursor:default}
#ytm.ytm-top .ytm-grip{display:none}
#ytm.ytm-top .ytm-name{white-space:normal;overflow-wrap:anywhere}
#ytm.ytm-top .ytm-in{display:none}
#ytm-dialog{box-sizing:border-box;margin:auto;width:min(380px,calc(100vw - 24px));padding:16px;border:1px solid var(--rule-hi,#2a3854);border-radius:12px;background:var(--slate,#101a2c);color:var(--bone,#e6edf7);font:14px/1.4 var(--ui,system-ui,sans-serif)}
#ytm-dialog::backdrop{background:#0009}
#ytm-dialog form{display:flex;flex-direction:column;gap:12px;margin:0}
#ytm-dialog label{display:flex;flex-direction:column;gap:5px}
#ytm-dialog input{box-sizing:border-box;width:100%;min-height:42px;padding:0 10px;border:1px solid var(--rule-hi,#2a3854);border-radius:8px;background:var(--sunken,#05080f);color:inherit;font:16px var(--ui,system-ui,sans-serif)}
#ytm-dialog p{margin:0;min-height:1.4em;color:var(--ash,#a3b1c7);overflow-wrap:anywhere}
#ytm-dialog form>div{display:flex;justify-content:flex-end;gap:8px}
#ytm-dialog button{min-height:40px;padding:0 16px;border:1px solid var(--rule-hi,#2a3854);border-radius:8px;background:var(--slate-hi,#1b2740);color:inherit;font:600 14px var(--ui,system-ui,sans-serif);cursor:pointer}
#ytm-dialog .ytm-go{border-color:var(--arc,#e0a93f);background:var(--arc,#e0a93f);color:var(--ink,#080c15)}
#ytm-dialog button:disabled{opacity:.5}
`;
