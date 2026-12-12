// Written by Irmak Hakman — 2026-12-12 14:33
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * API integration tests for notifications.
 *
 * The rule that matters most: a delivery belongs to exactly one viewer. A
 * player must never be able to read, mark or clear something addressed to
 * somebody else, and every handler resolves the viewer from the credentials
 * rather than from anything in the request body.
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const PW_A = 'alice-pw';
const PW_B = 'bob-pw';

function setup() {
  const { app, ldb, hashPassword, broadcasts } = makeApp();
  ldb.createCharacter('char-a', {
    name: 'Aliyr', passwordHash: hashPassword(PW_A), dataJson: JSON.stringify({ name: 'Aliyr' }),
  });
  ldb.createCharacter('char-b', {
    name: 'Gerion', passwordHash: hashPassword(PW_B), dataJson: JSON.stringify({ name: 'Gerion' }),
  });
  ldb.createTreasuryItem('item-1', {
    name: 'Sunblade', mode: 'loot', quantity: 1, descVisible: true, itemType: 'weapon',
  });
  return { app, ldb, broadcasts };
}

const asDM     = (a) => a.set('X-Master-Password', TEST_MASTER_PW);
const asAliyr  = (a) => a.set('X-Character-Id', 'char-a').set('X-Character-Password', PW_A);
const asGerion = (a) => a.set('X-Character-Id', 'char-b').set('X-Character-Password', PW_B);

const inbox = (app, who) => who(request(app).get('/api/notifications'));
const select = (app, who, charId) =>
  who(request(app).post('/api/treasury/request')).send({ charId, items: [{ id: 'item-1' }] });

describe('notifications — addressing', () => {
  it('delivers to one character without touching anyone else', async () => {
    const { app, ldb } = setup();
    ldb.createNotification('n1', { kind: 'test', title: 'Just for Aliyr' });
    ldb.addNotificationRecipient('r1', 'n1', 'char-a');

    const mine = await inbox(app, asAliyr);
    expect(mine.status).toBe(200);
    expect(mine.body.items.map(i => i.title)).toEqual(['Just for Aliyr']);
    expect(mine.body.unread).toBe(1);

    expect((await inbox(app, asGerion)).body.items).toEqual([]);
    expect((await inbox(app, asDM)).body.items).toEqual([]);
  });

  it('refuses a caller who proves nothing', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/notifications')).status).toBe(401);
    // A character id alone is not proof when that character has a password.
    expect((await request(app).get('/api/notifications').set('X-Character-Id', 'char-a')).status).toBe(401);
  });

  it('gives the DM their own inbox, separate from the players', async () => {
    const { app, ldb } = setup();
    ldb.createNotification('n1', { kind: 'test', title: 'For the DM' });
    ldb.addNotificationRecipient('r1', 'n1', 'dm');
    expect((await inbox(app, asDM)).body.items.map(i => i.title)).toEqual(['For the DM']);
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
  });
});

describe('notifications — read state', () => {
  it('marks one as seen and drops the unread count', async () => {
    const { app, ldb } = setup();
    ldb.createNotification('n1', { kind: 'test', title: 'One' });
    ldb.addNotificationRecipient('r1', 'n1', 'char-a');
    ldb.createNotification('n2', { kind: 'test', title: 'Two' });
    ldb.addNotificationRecipient('r2', 'n2', 'char-a');

    const res = await asAliyr(request(app).post('/api/notifications/r1/seen'));
    expect(res.status).toBe(200);
    expect(res.body.unread).toBe(1);

    const after = await inbox(app, asAliyr);
    expect(after.body.items.find(i => i.rowId === 'r1').seen).toBe(true);
    expect(after.body.items.find(i => i.rowId === 'r2').seen).toBe(false);
  });

  it('cannot mark somebody else\'s delivery as seen', async () => {
    const { app, ldb } = setup();
    ldb.createNotification('n1', { kind: 'test', title: 'Aliyr only' });
    ldb.addNotificationRecipient('r1', 'n1', 'char-a');

    // Gerion knows the row id and asks anyway; the handler scopes to the caller.
    await asGerion(request(app).post('/api/notifications/r1/seen'));
    expect((await inbox(app, asAliyr)).body.unread).toBe(1);
  });

  it('marks everything read at once, for that viewer only', async () => {
    const { app, ldb } = setup();
    ldb.createNotification('n1', { kind: 'test', title: 'Shared' });
    ldb.addNotificationRecipient('r1', 'n1', 'char-a');
    ldb.addNotificationRecipient('r2', 'n1', 'char-b');

    await asAliyr(request(app).post('/api/notifications/seen-all'));
    expect((await inbox(app, asAliyr)).body.unread).toBe(0);
    expect((await inbox(app, asGerion)).body.unread).toBe(1);
  });

  it('clears my copies without destroying anyone else\'s', async () => {
    const { app, ldb } = setup();
    ldb.createNotification('n1', { kind: 'test', title: 'Shared' });
    ldb.addNotificationRecipient('r1', 'n1', 'char-a');
    ldb.addNotificationRecipient('r2', 'n1', 'char-b');

    await asAliyr(request(app).delete('/api/notifications'));
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
    expect((await inbox(app, asGerion)).body.items.map(i => i.title)).toEqual(['Shared']);
  });
});

describe('notifications — emitted by the events themselves', () => {
  it('tells the DM when a player asks for loot, and nobody else', async () => {
    const { app } = setup();
    await select(app, asAliyr, 'char-a');

    const dm = await inbox(app, asDM);
    expect(dm.body.items).toHaveLength(1);
    expect(dm.body.items[0]).toMatchObject({ kind: 'loot-requested', priority: 'alert' });
    expect(dm.body.items[0].title).toContain('Aliyr');
    expect(dm.body.items[0].data.href).toBe('/treasury.html');

    // The player who asked does not need telling about their own action.
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
  });

  it('tells the player when the DM hands the item over', async () => {
    const { app, ldb } = setup();
    await select(app, asAliyr, 'char-a');
    const reqId = ldb.listTreasuryRequests('pending')[0].id;
    await asDM(request(app).post(`/api/treasury/requests/${reqId}/approve`));

    const mine = await inbox(app, asAliyr);
    const granted = mine.body.items.find(i => i.kind === 'loot-granted');
    expect(granted).toBeTruthy();
    expect(granted.title).toContain('Sunblade');
    expect(granted.priority).toBe('alert');
  });

  it('tells the player who was passed over, naming the winner', async () => {
    const { app, ldb } = setup();
    await select(app, asAliyr, 'char-a');
    await select(app, asGerion, 'char-b');
    const mine = ldb.listTreasuryRequests('pending').find(r => r.charId === 'char-a');
    await asDM(request(app).post(`/api/treasury/requests/${mine.id}/approve`));

    const loser = await inbox(app, asGerion);
    const declined = loser.body.items.find(i => i.kind === 'loot-declined');
    expect(declined).toBeTruthy();
    expect(declined.body).toContain('Aliyr');
    // The title names the item kind; it once printed a function's source code.
    expect(declined.title).not.toMatch(/function|=>/);
    expect(declined.title).toMatch(/went to someone else$/);
    expect(declined.title.charAt(0)).toBe(declined.title.charAt(0).toUpperCase());
    // …and the winner is told they got it, not that they lost it.
    expect((await inbox(app, asAliyr)).body.items.some(i => i.kind === 'loot-declined')).toBe(false);
  });

  it('tells the player when the DM declines them outright', async () => {
    const { app, ldb } = setup();
    await select(app, asAliyr, 'char-a');
    const reqId = ldb.listTreasuryRequests('pending')[0].id;
    await asDM(request(app).post(`/api/treasury/requests/${reqId}/decline`));
    expect((await inbox(app, asAliyr)).body.items.some(i => i.kind === 'loot-declined')).toBe(true);
  });

  it('withholds the name of an unidentified item', async () => {
    const { app, ldb } = setup();
    ldb.updateTreasuryItem('item-1', { descVisible: 0 });
    await select(app, asAliyr, 'char-a');
    const reqId = ldb.listTreasuryRequests('pending')[0].id;
    await asDM(request(app).post(`/api/treasury/requests/${reqId}/approve`));

    const granted = (await inbox(app, asAliyr)).body.items.find(i => i.kind === 'loot-granted');
    expect(granted.title).not.toContain('Sunblade');
    expect(granted.title).toContain('unidentified');
    // The DM's own copy must not leak it either.
    const dmItem = (await inbox(app, asDM)).body.items.find(i => i.kind === 'loot-requested');
    expect(JSON.stringify(dmItem)).not.toContain('Sunblade');
  });

  it('tells only the character whose turn it is', async () => {
    const { app, ldb } = setup();
    ldb.createInitEntry('e1', { name: 'Aliyr', roll: 20, charId: 'char-a' });
    ldb.createInitEntry('e2', { name: 'Goblin', roll: 10, monsterId: 'm1' });
    await asDM(request(app).post('/api/initiative/start'));

    const mine = await inbox(app, asAliyr);
    expect(mine.body.items.some(i => i.kind === 'your-turn')).toBe(true);
    // Combat starting is announced to every player; the turn is not.
    expect((await inbox(app, asGerion)).body.items.map(i => i.kind)).toEqual(['combat-started']);

    // A monster's turn belongs to the DM, who is watching the tracker anyway.
    await asDM(request(app).post('/api/initiative/next'));
    const after = await inbox(app, asAliyr);
    expect(after.body.items.filter(i => i.kind === 'your-turn')).toHaveLength(1);
  });

  it('puts the recipient list on the wire so clients can filter', async () => {
    const { app, broadcasts } = setup();
    await select(app, asAliyr, 'char-a');
    const sent = broadcasts.filter(b => b.channel === 'notification');
    expect(sent).toHaveLength(1);
    expect(sent[0].payload.recipients).toEqual(['dm']);
    expect(sent[0].payload.priority).toBe('alert');
  });

  // v237: the list used to be the only filter — every connection received every
  // notification and each page hid the ones not its own.
  it('delivers it only to the recipients’ connections', async () => {
    const { app, broadcasts } = setup();
    await select(app, asAliyr, 'char-a');
    const sent = broadcasts.filter(b => b.channel === 'notification');
    expect(sent[0].opts).toEqual({ to: ['dm'] });
  });
});

describe('notifications — ambient and character changes', () => {
  it('tells the players when the shop opens, and again when it closes', async () => {
    const { app } = setup();
    await asDM(request(app).put('/api/treasury/status')).send({ isOpen: true, activeTags: ['Potions'] });
    let mine = (await inbox(app, asAliyr)).body.items;
    expect(mine[0]).toMatchObject({ kind: 'shop-open', priority: 'alert' });
    expect(mine[0].body).toContain('Potions');

    await asDM(request(app).put('/api/treasury/status')).send({ isOpen: false });
    mine = (await inbox(app, asAliyr)).body.items;
    expect(mine[0].kind).toBe('shop-closed');

    // Ambient news is for the table, not the DM's own bell.
    expect((await inbox(app, asDM)).body.items).toEqual([]);
  });

  it('reports damage to the character who took it', async () => {
    const { app, ldb } = setup();
    ldb.createTableToken('tok-1', {
      name: 'Aliyr', type: 'character', linkedId: 'char-a', hpCurrent: 20, hpMax: 20,
    });
    await asDM(request(app).put('/api/table/tokens/tok-1')).send({ hpCurrent: 12 });

    const mine = (await inbox(app, asAliyr)).body.items;
    expect(mine[0]).toMatchObject({ kind: 'damage', priority: 'alert' });
    expect(mine[0].title).toContain('8 damage');
    expect((await inbox(app, asGerion)).body.items).toEqual([]);
  });

  it('interrupts when the hit drops them to zero', async () => {
    const { app, ldb } = setup();
    ldb.createTableToken('tok-1', {
      name: 'Aliyr', type: 'character', linkedId: 'char-a', hpCurrent: 5, hpMax: 20,
    });
    await asDM(request(app).put('/api/table/tokens/tok-1')).send({ hpCurrent: 0 });
    expect((await inbox(app, asAliyr)).body.items[0].priority).toBe('alert');
  });

  it('reports healing as healing', async () => {
    const { app, ldb } = setup();
    ldb.createTableToken('tok-1', {
      name: 'Aliyr', type: 'character', linkedId: 'char-a', hpCurrent: 4, hpMax: 20,
    });
    await asDM(request(app).put('/api/table/tokens/tok-1')).send({ hpCurrent: 15 });
    const first = (await inbox(app, asAliyr)).body.items[0];
    expect(first.kind).toBe('healing');
    expect(first.title).toContain('11');
  });

  it('says nothing when the HP did not actually move', async () => {
    const { app, ldb } = setup();
    ldb.createTableToken('tok-1', {
      name: 'Aliyr', type: 'character', linkedId: 'char-a', hpCurrent: 9, hpMax: 20,
    });
    await asDM(request(app).put('/api/table/tokens/tok-1')).send({ hpCurrent: 9 });
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
  });

  it('names a condition when it is put on or taken off', async () => {
    const { app, ldb } = setup();
    ldb.createTableToken('tok-1', {
      name: 'Aliyr', type: 'character', linkedId: 'char-a', hpCurrent: 20, hpMax: 20, conditions: '[]',
    });
    await asDM(request(app).put('/api/table/tokens/tok-1')).send({ conditions: ['poisoned'] });
    expect((await inbox(app, asAliyr)).body.items[0].title).toContain('poisoned');

    await asDM(request(app).put('/api/table/tokens/tok-1')).send({ conditions: [] });
    expect((await inbox(app, asAliyr)).body.items[0].title).toContain('No longer poisoned');
  });

  it('says nothing when a monster token is edited', async () => {
    const { app, ldb } = setup();
    ldb.createTableToken('tok-m', { name: 'Goblin', type: 'monster', hpCurrent: 7, hpMax: 7 });
    await asDM(request(app).put('/api/table/tokens/tok-m')).send({ hpCurrent: 1 });
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
    expect((await inbox(app, asDM)).body.items).toEqual([]);
  });
});

describe('notifications — chat and dice, folded', () => {
  // Posting needs a login since v240. Who is told is worked out from the sender
  // NAME, not from the login, so any credential serves here.
  const say = (app, sender, message) =>
    asDM(request(app).post('/api/chat')).send({ type: 'text', sender, message });
  const roll = (app, sender, total, extra = {}) =>
    asDM(request(app).post('/api/chat')).send({ sender, dice: '1d20', results: [total], total, ...extra });

  it('reports a roll to everyone but the roller', async () => {
    const { app } = setup();
    await roll(app, 'Aliyr', 18);

    const other = (await inbox(app, asGerion)).body.items;
    expect(other[0]).toMatchObject({ kind: 'dice', priority: 'feed' });
    expect(other[0].title).toContain('18');
    // The person who rolled watched it happen.
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
    // The DM hears it too.
    expect((await inbox(app, asDM)).body.items).toHaveLength(1);
  });

  it('folds a burst of rolls into one counted row', async () => {
    const { app } = setup();
    for (const t of [18, 3, 11, 20]) await roll(app, 'Aliyr', t);

    const seen = (await inbox(app, asGerion)).body;
    expect(seen.items).toHaveLength(1);
    expect(seen.items[0].count).toBe(4);
    expect(seen.items[0].title).toBe('Aliyr rolled 4 times');
    expect(seen.items[0].body).toContain('20');       // the latest one
    // Four rolls cost one unread, not four.
    expect(seen.unread).toBe(1);
  });

  it('a folded row lists every roll, newest first', async () => {
    const { app } = setup();
    await roll(app, 'Aliyr', 18, { label: 'Longsword Atk' });
    await roll(app, 'Aliyr', 9, { label: 'Longsword Dmg' });
    await roll(app, 'Aliyr', 4);
    const item = (await inbox(app, asGerion)).body.items[0];
    expect(item.title).toBe('Aliyr rolled 3 times');
    expect(item.body.split('\n')).toEqual(['4', '9 (Longsword Dmg)', '18 (Longsword Atk)']);
  });

  it('a folded broadcast carries the one new roll for the pop-up', async () => {
    const { app, broadcasts } = setup();
    await roll(app, 'Aliyr', 18, { label: 'Longsword Atk' });
    await roll(app, 'Aliyr', 9, { label: 'Longsword Dmg' });
    const sent = broadcasts.filter(b => b.channel === 'notification');
    expect(sent).toHaveLength(2);
    expect(sent[1].payload.count).toBe(2);
    expect(sent[1].payload.title).toBe('Aliyr rolled 2 times');
    expect(sent[1].payload.latest).toEqual({ title: 'Aliyr rolled 9 (Longsword Dmg)', body: '' });
  });

  it('keeps the newest rolls and counts the rest', async () => {
    const { app } = setup();
    for (let i = 1; i <= 15; i++) await roll(app, 'Aliyr', i);
    const lines = (await inbox(app, asGerion)).body.items[0].body.split('\n');
    expect(lines[0]).toBe('15');
    expect(lines).toHaveLength(13);              // 12 rolls + the "earlier" line
    expect(lines[12]).toBe('… and 3 earlier');
  });

  it('keeps different people apart', async () => {
    const { app } = setup();
    await roll(app, 'Aliyr', 5);
    await roll(app, 'Gerion', 9);
    const dm = (await inbox(app, asDM)).body.items;
    expect(dm).toHaveLength(2);
    expect(dm.map(i => i.actorName).sort()).toEqual(['Aliyr', 'Gerion']);
  });

  it('makes a folded row unread again', async () => {
    const { app } = setup();
    await roll(app, 'Aliyr', 5);
    await asGerion(request(app).post('/api/notifications/seen-all'));
    expect((await inbox(app, asGerion)).body.unread).toBe(0);

    await roll(app, 'Aliyr', 12);
    expect((await inbox(app, asGerion)).body.unread).toBe(1);
  });

  it('keeps a DM-only roll with the DM', async () => {
    const { app } = setup();
    await roll(app, 'Aliyr', 15, { dmOnly: true });
    expect((await inbox(app, asDM)).body.items).toHaveLength(1);
    expect((await inbox(app, asGerion)).body.items).toEqual([]);
  });

  it('never folds a DM-only roll into a row the players can see', async () => {
    const { app } = setup();
    await roll(app, 'Aliyr', 7, { label: 'Stealth' });
    await roll(app, 'Aliyr', 19, { label: 'Secret check', dmOnly: true });

    const gerion = (await inbox(app, asGerion)).body.items;
    expect(gerion).toHaveLength(1);
    // What a player can read: the row's wording (ids and times aside).
    const shown = gerion.map(i => `${i.title}|${i.body}|${i.dataJson || ''}`).join(' ');
    expect(shown).not.toContain('19');
    expect(shown).not.toContain('Secret');
    // The DM has both, as two rows.
    expect((await inbox(app, asDM)).body.items).toHaveLength(2);
  });

  it('a public roll after a DM-only one still reaches the players', async () => {
    const { app } = setup();
    await roll(app, 'Aliyr', 19, { label: 'Secret check', dmOnly: true });
    await roll(app, 'Aliyr', 7, { label: 'Stealth' });
    const gerion = (await inbox(app, asGerion)).body.items;
    expect(gerion).toHaveLength(1);
    expect(gerion[0].title).toContain('7');
  });

  it('DM-only rolls, folded or not, are broadcast to the DM alone', async () => {
    const { app, broadcasts } = setup();
    await roll(app, 'Aliyr', 12, { dmOnly: true });
    await roll(app, 'Aliyr', 15, { dmOnly: true });
    const sent = broadcasts.filter(b => b.channel === 'notification');
    expect(sent).toHaveLength(2);
    expect(sent[1].payload.count).toBe(2);                 // they did fold together
    for (const b of sent) {
      expect(b.payload.recipients).toEqual(['dm']);
      expect(b.opts).toEqual({ to: ['dm'] });
    }
  });

  it('a DM-only text line tells no player', async () => {
    const { app } = setup();
    await asDM(request(app).post('/api/chat')).send({
      type: 'text', sender: 'DM', message: 'Initiative — 2 rolls', dmOnly: true,
      notice: { label: 'Initiative', rolls: [{ name: 'Goblin', total: 14 }, { name: 'Orc', total: 9 }] },
    });
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
    expect((await inbox(app, asGerion)).body.items).toEqual([]);
  });

  it('carries a chat line, minus the sender', async () => {
    const { app } = setup();
    await say(app, 'Aliyr', 'I search the chest');
    const other = (await inbox(app, asGerion)).body.items;
    expect(other[0]).toMatchObject({ kind: 'chat', title: 'Aliyr', priority: 'feed' });
    expect(other[0].body).toBe('I search the chest');
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
  });

  it('strips markup out of a formatted message', async () => {
    const { app } = setup();
    await say(app, 'DM', '<b>Fireball</b><br>A bright streak');
    const body = (await inbox(app, asAliyr)).body.items[0].body;
    expect(body).not.toContain('<');
    expect(body).toContain('Fireball');
  });

  it('says nothing for an empty or markup-only message', async () => {
    const { app } = setup();
    await say(app, 'DM', '<br>');
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
  });

  // A group roll is dice, like any other roll: a line and a count per token.
  const groupRoll = (app, label, rolls, extra = {}) =>
    asDM(request(app).post('/api/chat')).send({
      type: 'text', sender: 'DM', html: true,
      message: `<strong>${label} — ${rolls.length} rolls</strong>`,
      notice: { label, rolls }, ...extra,
    });

  it('a group roll is a dice notification: one line and one count per token', async () => {
    const { app } = setup();
    await groupRoll(app, 'DEX Save', [{ name: 'Goblin', total: 15 }, { name: 'Orc', total: 12 }, { name: 'Wolf', total: 9 }]);
    const item = (await inbox(app, asAliyr)).body.items[0];
    expect(item).toMatchObject({ kind: 'dice', count: 3, title: 'DM rolled 3 times' });
    expect(item.body.split('\n')).toEqual(['Goblin 15 (DEX Save)', 'Orc 12 (DEX Save)', 'Wolf 9 (DEX Save)']);
  });

  it('folds group rolls together, counting every token', async () => {
    const { app } = setup();
    await groupRoll(app, 'DEX Save', [{ name: 'Goblin', total: 17 }]);
    await groupRoll(app, 'WIS Save', [{ name: 'Aliyr', total: 8 }, { name: 'Gerion', total: 19 }]);
    const items = (await inbox(app, asAliyr)).body.items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'dice', count: 3, title: 'DM rolled 3 times' });
    expect(items[0].body.split('\n')).toEqual(['Aliyr 8 (WIS Save)', 'Gerion 19 (WIS Save)', 'Goblin 17 (DEX Save)']);
  });

  it('the DM who made a group roll has it in the bell too', async () => {
    const { app } = setup();
    await groupRoll(app, 'DEX Save', [{ name: 'Goblin', total: 15 }, { name: 'Aliyr', total: 7 }]);
    const dm = (await inbox(app, asDM)).body.items;
    expect(dm).toHaveLength(1);
    expect(dm[0]).toMatchObject({ kind: 'dice', title: 'DM rolled 2 times' });
  });

  it('a DM-only group roll reaches the DM and no player', async () => {
    const { app } = setup();
    await groupRoll(app, 'Initiative', [{ name: 'Goblin', total: 14 }, { name: 'Orc', total: 9 }], { dmOnly: true });
    const dm = (await inbox(app, asDM)).body.items;
    expect(dm).toHaveLength(1);
    expect(dm[0].body).toContain('Goblin 14 (Initiative)');
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
    expect((await inbox(app, asGerion)).body.items).toEqual([]);
  });

  it('its pop-up names the group roll and every result', async () => {
    const { app, broadcasts } = setup();
    await groupRoll(app, 'DEX Save', [{ name: 'Goblin', total: 15 }, { name: 'Orc', total: null }]);
    const sent = broadcasts.filter(b => b.channel === 'notification');
    expect(sent[0].payload.latest).toEqual({ title: 'DM rolled DEX Save for 2 tokens', body: 'Goblin 15 · Orc —' });
  });

  it('strips markup from a group roll', async () => {
    const { app } = setup();
    await groupRoll(app, '<b>T</b>', [{ name: '<i>B</i>', total: 3 }]);
    const items = (await inbox(app, asAliyr)).body.items;
    expect(items).toHaveLength(1);
    expect(items[0].title + items[0].body).not.toContain('<');
  });

  it('does not announce shared media', async () => {
    const { app, ldb } = setup();
    // Media posts through its own endpoint; the chat feed should stay quiet.
    ldb.appendChatLog({ id: 'm1', sender: 'DM', type: 'media', timestamp: new Date().toISOString() });
    expect((await inbox(app, asAliyr)).body.items).toEqual([]);
  });
});

describe('notifications — housekeeping', () => {
  it('keeps the table bounded and drops orphaned deliveries', async () => {
    const { app, ldb } = setup();
    // One more than the cap, oldest first.
    for (let i = 0; i < 305; i++) {
      const id = 'n' + String(i).padStart(4, '0');
      ldb.createNotification(id, { kind: 'test', title: 'n' + i, createdAt: new Date(Date.now() + i).toISOString() });
      ldb.addNotificationRecipient('r' + i, id, 'char-a');
    }
    ldb.pruneNotifications(300);

    const rows = ldb.listNotificationsFor('char-a', 200);
    expect(rows.length).toBeLessThanOrEqual(200);
    // The newest survived and the oldest did not.
    expect(rows[0].title).toBe('n304');
    const all = await inbox(app, asAliyr);
    expect(all.body.items.every(i => i.title !== 'n0')).toBe(true);
  });
});

// v378: the bell's number counts alerts only; rolls, table chat and music are
// the "feed", shown as a dot and read by opening the bell.
describe('notifications — important and feed counts', () => {
  function seed(ldb) {
    ldb.createNotification('a1', { kind: 'your-turn', priority: 'alert', title: 'Your turn' });
    ldb.addNotificationRecipient('ra1', 'a1', 'char-a');
    ldb.createNotification('f1', { kind: 'dice', title: 'Gerion rolled 17' });
    ldb.addNotificationRecipient('rf1', 'f1', 'char-a');
    ldb.createNotification('f2', { kind: 'chat', title: 'Gerion: hello' });
    ldb.addNotificationRecipient('rf2', 'f2', 'char-a');
    ldb.addNotificationRecipient('rf2b', 'f2', 'char-b');
  }

  it('reports important and feed unread counts beside the total', async () => {
    const { app, ldb } = setup();
    seed(ldb);
    const res = await inbox(app, asAliyr);
    expect(res.body).toMatchObject({ unread: 3, important: 1, feed: 2 });
  });

  it('opening the bell reads the feed and leaves alerts unread', async () => {
    const { app, ldb } = setup();
    seed(ldb);
    const res = await asAliyr(request(app).post('/api/notifications/seen-feed'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ changed: 2, unread: 1, important: 1, feed: 0 });
    const items = (await inbox(app, asAliyr)).body.items;
    expect(items.find(i => i.rowId === 'ra1').seen).toBe(false);
    expect(items.find(i => i.rowId === 'rf1').seen).toBe(true);
  });

  it('reads only the caller\'s feed', async () => {
    const { app, ldb } = setup();
    seed(ldb);
    await asAliyr(request(app).post('/api/notifications/seen-feed'));
    expect((await inbox(app, asGerion)).body).toMatchObject({ unread: 1, feed: 1 });
  });

  it('refuses a caller who proves nothing', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/notifications/seen-feed')).status).toBe(401);
  });

  it('marking one read updates the counts it returns', async () => {
    const { app, ldb } = setup();
    seed(ldb);
    const res = await asAliyr(request(app).post('/api/notifications/ra1/seen'));
    expect(res.body).toMatchObject({ unread: 2, important: 0, feed: 2 });
  });
});

describe('notifications — important ones are never pushed out by rolls', () => {
  it('lists an old unread alert even behind more than a page of newer rolls', async () => {
    const { app, ldb } = setup();
    ldb.createNotification('old-alert', { kind: 'your-turn', priority: 'alert', title: 'Your turn', createdAt: '2026-01-01T00:00:00.000Z' });
    ldb.addNotificationRecipient('r-old', 'old-alert', 'char-a');
    for (let i = 0; i < 60; i++) {
      const at = new Date(Date.UTC(2026, 1, 1, 0, 0, i)).toISOString();
      ldb.createNotification('roll' + i, { kind: 'dice', title: 'roll ' + i, createdAt: at });
      ldb.addNotificationRecipient('rr' + i, 'roll' + i, 'char-a');
    }
    const res = await inbox(app, asAliyr);
    expect(res.body.important).toBe(1);
    expect(res.body.items.some(i => i.rowId === 'r-old')).toBe(true);
    expect(res.body.items[0].title).toBe('roll 59');           // still newest first
    expect(res.body.items.at(-1).rowId).toBe('r-old');
    expect(new Set(res.body.items.map(i => i.rowId)).size).toBe(res.body.items.length);
  });
});
