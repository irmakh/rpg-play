// Written by Irmak Hakman — 2026-12-15 00:22
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/** js/lib/youtube-player.js: the <audio> stand-in that sends YouTube links to the video and the rest to the element. */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync, readdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const PUB = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');
const JS = readFileSync(resolve(PUB, 'js/lib/youtube-player.js'), 'utf-8');
const YT1 = 'https://www.youtube.com/watch?v=QrqjLoPbnyY';

function load() {
  const calls = [];
  const real = {
    src: '', currentTime: 0, volume: 1, loop: false, onended: null, paused: true, duration: NaN, h: [],
    play() { calls.push('play'); return Promise.resolve(); }, pause() { calls.push('pause'); }, load() {},
    removeAttribute() { this.src = ''; }, addEventListener(t, f) { this.h.push(f); },
  };
  const ctx = createContext({ console, Promise, Date, setTimeout, clearTimeout, navigator: {}, localStorage: { getItem: () => null, setItem() {} } });
  runInContext(JS, ctx);
  // The box and the player need a browser; here only what they are asked to do counts.
  runInContext('ytmRender = () => {}; ytmStart = () => {}; globalThis.Y = ytm;', ctx);
  return { ctx, real, calls, y: ctx.Y, sink: ctx.musicSink(real) };
}

describe('musicSink', () => {
  it('leaves uploaded tracks to the element', () => {
    const { real, sink, calls, y } = load();
    sink.src = '/uploads/a.mp3';
    sink.currentTime = 5; sink.play();
    expect([real.src, real.currentTime, y.url]).toEqual(['/uploads/a.mp3', 5, '']);
    expect(calls).toContain('play');
  });
  it('gives a YouTube link to the video and silences the element', () => {
    const { real, sink, calls, y } = load();
    sink.src = '/uploads/a.mp3';
    sink.src = YT1; sink.play();
    expect([real.src, y.id, y.playing, sink.src]).toEqual(['', 'QrqjLoPbnyY', true, YT1]);
    expect(calls).toEqual(['pause']);
  });
  it('goes back to the element for the next uploaded track', () => {
    const { real, sink, y } = load();
    sink.src = YT1; sink.play();
    sink.src = '/uploads/a.mp3';
    expect([real.src, y.url, y.playing]).toEqual(['/uploads/a.mp3', '', false]);
  });
  it('takes the start position at once, and never hands it to a later track', () => {
    const { real, sink } = load();
    sink.addEventListener('loadedmetadata', () => { sink.currentTime = 90; }, { once: true });
    sink.src = YT1; sink.play();
    expect(Math.round(sink.currentTime)).toBe(90);
    sink.src = '/uploads/a.mp3';
    real.h.forEach(f => f());
    expect(real.currentTime).toBe(0);
  });
  it('pause holds the position, removing the source closes the player', () => {
    const { sink, y } = load();
    sink.src = YT1; sink.play(); sink.currentTime = 30; sink.pause();
    expect([sink.paused, Math.round(sink.currentTime)]).toEqual([true, 30]);
    sink.removeAttribute('src');
    expect(y.url).toBe('');
  });
  it('waits for a tap before any player is loaded', () => {
    expect(load().ctx.ytmMayStart()).toBe(false);
  });
});

it('every page that plays music loads it, right after music-sync.js', () => {
  const pages = [...readdirSync(PUB).filter(f => f.endsWith('.html')), 'console/table-secondary.html'];
  for (const p of pages) {
    const s = readFileSync(resolve(PUB, p), 'utf-8');
    if (/src="\/js\/lib\/music-sync\.js"/.test(s)) expect(s, p).toMatch(/music-sync\.js"( defer)?><\/script>\s*<script src="\/js\/lib\/youtube-player\.js"\1><\/script>/);
  }
});

describe('the DM’s buttons on the box', () => {
  it('pause and play go to the server, so to everyone; a player’s do nothing', () => {
    const { ctx, sink } = load();
    const sent = [];
    let dm = true;
    ctx.ytmDoc = null;
    runInContext('musicAskedLoad = () => {}; document = { addEventListener() {} };', ctx);
    ctx.musicBoxInit({ name: () => 'x', playing: () => false, position: () => 0, duration: () => 0, isDm: () => dm, send: b => sent.push(b.action) });
    sink.src = YT1; sink.play();
    ctx.musicToggle();
    sink.pause();
    ctx.musicToggle();
    dm = false;
    ctx.musicToggle();
    expect(sent).toEqual(['pause', 'resume']);
  });
});

it('the table has no music bar of its own any more', () => {
  expect(readFileSync(resolve(PUB, 'table.html'), 'utf-8')).not.toContain('now-playing-bar');
});
