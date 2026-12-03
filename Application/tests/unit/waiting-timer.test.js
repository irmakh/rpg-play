// Written by Irmak Hakman — 2026-12-03 23:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The waiting screen countdown (js/lib/waiting-timer.js, v383): the clock
 * text, running out, a device whose clock is off, and custom minutes.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/lib/waiting-timer.js'), 'utf-8');
const MARK = '// ── On the page';
if (!SRC.includes(MARK)) throw new Error('waiting-timer.js: "On the page" marker not found');
const ctx = createContext({});
runInContext(SRC.slice(0, SRC.indexOf(MARK)) + '\n;globalThis.__w = { waitingSkew, waitingClock, waitingCountdown, waitingMinutes, WAIT_CHOICES };', ctx);
const W = ctx.__w;

describe('waitingClock', () => {
  it('shows minutes and seconds, and hours past an hour', () => {
    expect(W.waitingClock(272)).toBe('4:32');
    expect(W.waitingClock(59.2)).toBe('1:00');     // rounds up: never shows 0:00 early
    expect(W.waitingClock(3725)).toBe('1:02:05');
    expect(W.waitingClock(-5)).toBe('0:00');
  });
});

describe('waitingCountdown', () => {
  const T = Date.parse('2026-12-03T20:00:00Z');
  it('is off with no timer', () => {
    expect(W.waitingCountdown('', T).on).toBe(false);
    expect(W.waitingCountdown('nonsense', T).on).toBe(false);
  });
  it('counts down to the time', () => {
    const c = W.waitingCountdown('2026-12-03T20:04:32Z', T);
    expect(c.on && !c.done).toBe(true);
    expect(c.clock).toBe('4:32');
  });
  it('is done at and after zero; nothing else happens', () => {
    expect(W.waitingCountdown('2026-12-03T20:00:00Z', T).done).toBe(true);
    expect(W.waitingCountdown('2026-12-03T19:58:00Z', T).done).toBe(true);
  });
});

describe('waitingSkew', () => {
  it('is how far the server clock is ahead of this device', () => {
    expect(W.waitingSkew('2026-12-03T20:01:00Z', Date.parse('2026-12-03T20:00:00Z'))).toBe(60000);
    expect(W.waitingSkew('', 123)).toBe(0);
  });
  it('makes a fast phone agree with the server', () => {
    const serverNow = Date.parse('2026-12-03T20:00:00Z');
    const phoneNow = serverNow + 90000;               // the phone's clock is 90 s fast
    const skew = W.waitingSkew(new Date(serverNow).toISOString(), phoneNow);
    expect(W.waitingCountdown('2026-12-03T20:10:00Z', phoneNow + skew).clock).toBe('10:00');
  });
});

describe('waitingMinutes', () => {
  it('takes whole minutes from 1 to 240', () => {
    expect(W.waitingMinutes('20')).toBe(20);
    expect(W.waitingMinutes(' 7.6 ')).toBe(8);
    expect(W.waitingMinutes('999')).toBe(240);
  });
  it('refuses nothing, zero and words', () => {
    expect(W.waitingMinutes('')).toBe(0);
    expect(W.waitingMinutes('0')).toBe(0);
    expect(W.waitingMinutes('soon')).toBe(0);
  });
  it('offers 5, 10, 15 and 30', () => {
    expect([...W.WAIT_CHOICES]).toEqual([5, 10, 15, 30]);
  });
});
