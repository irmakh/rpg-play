// Written by Irmak Hakman — 2026-12-03 23:05
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * "Send to chat" cards (js/lib/chat-cards.js): a shared spell, item or
 * companion shows only its name; its details ride along hidden for the tap
 * card (lookup-card.js). Classes and style survive the chat's sanitiser.
 */
import { describe, it, expect } from 'vitest';
import { createContext, runInContext } from 'vm';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(__dirname, '../../public/js/lib/chat-cards.js'), 'utf-8');
const ctx = createContext({
  esc: s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
});
runInContext(SRC, ctx);

describe('shared cards: the name, with the details hidden', () => {
  it('a spell posts its name and hides level, timing and text', () => {
    const html = ctx.chatCardHTML(ctx.spellChatCard({ name: 'Fireball', level: 3, range: '150 feet', notes: '<p>Boom</p>' }));
    expect(html).toMatch(/^<strong class="lk-card lk-card-spell">Fireball<\/strong><div class="lk-card-detail" style="display:none">/);
    expect(html).toContain('<div class="lk-card-meta">');
    expect(html).toContain('🎯 150 feet');
    expect(html).toContain('<div class="lk-card-desc"><p>Boom</p></div>');
  });

  it('an item keeps its notes as escaped text with line breaks', () => {
    const html = ctx.chatCardHTML(ctx.itemChatCard({ name: 'Rope', itemType: 'item', notes: 'Long\n<b>strong</b>' }));
    expect(html).toMatch(/^<strong class="lk-card lk-card-item">Rope<\/strong>/);
    expect(html).toContain('Long<br>&lt;b&gt;strong&lt;/b&gt;');
  });

  it('an unidentified item shares only what its sheet shows', () => {
    const html = ctx.chatCardHTML(ctx.itemChatCard({ name: 'Strange Ring', unidentified: true, acBonus: 2 }));
    expect(html).toContain('Unidentified');
    expect(html).not.toContain('AC +2');
  });

  it('a companion posts its name; stats and attacks are hidden', () => {
    const html = ctx.chatCardHTML(ctx.companionChatCard({ name: 'Owl', hpMax: 1, speed: 5, attacks: [{ name: 'Talons', toHit: 3, damage: '1' }] }));
    expect(html).toMatch(/^<strong class="lk-card lk-card-companion">Owl<\/strong><div class="lk-card-detail" style="display:none">/);
    expect(html).toContain('Talons +3 to hit, 1');
  });

  it('actions keep the full visible card; an unknown kind is ignored', () => {
    expect(ctx.chatCardHTML(ctx.actionChatCard({ name: 'Bite' }))).toMatch(/^<strong>Bite<\/strong>/);
    expect(ctx.chatCardHTML({ name: 'X', lk: '"><script>' })).toMatch(/^<strong>X<\/strong>/);
  });
});
