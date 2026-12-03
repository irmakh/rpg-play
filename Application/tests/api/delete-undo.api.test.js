// Written by Irmak Hakman — 2026-12-04 00:05
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Undo instead of "Are you sure?" (v384): deletes happen at once and answer
 * with { undoId }; POST /api/undo/:id puts the row back with the same id.
 * Image files of a deleted waiting screen wait until the undo runs out.
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp, TEST_MASTER_PW } from '../helpers/test-app.js';

const PW_A = 'alice-pw';
const asDM = (a) => a.set('X-Master-Password', TEST_MASTER_PW);
const asA  = (a) => a.set('X-Character-Id', 'char-a').set('X-Character-Password', PW_A);

function setup() {
  let t = 1000;
  const made = makeApp({ now: () => t });
  made.ldb.createCharacter('char-a', { name: 'Alice', charType: 'pc', passwordHash: made.hashPassword(PW_A), dataJson: '{}' });
  return { ...made, advance: (ms) => { t += ms; } };
}
const undo = (app, id, as = asDM) => as(request(app).post('/api/undo/' + id));

describe('calendar events', () => {
  it('the DM deletes an event and undoes it: same id, same text', async () => {
    const { app, ldb } = setup();
    const id = (await asDM(request(app).post('/api/calendar/events'))
      .send({ title: 'Caravan leaves', description: 'At dawn', frYear: 1492, frMonth: 1, frDay: 5, isPublic: true })).body.id;
    const del = await asDM(request(app).delete('/api/calendar/events/' + id));
    expect(del.status).toBe(200);
    expect(del.body.undoId).toBeTruthy();
    expect(ldb.getCalendarEvent(id)).toBeNull();
    const u = await undo(app, del.body.undoId);
    expect(u.status).toBe(200);
    expect(u.body.undone).toBe('Deleted "Caravan leaves"');
    expect(ldb.getCalendarEvent(id).description).toBe('At dawn');
  });

  it('delete, add a new one, then undo: both are there, the new one untouched', async () => {
    const { app, ldb } = setup();
    const make = async (title) => (await asDM(request(app).post('/api/calendar/events'))
      .send({ title, frYear: 1492, frMonth: 1, frDay: 5, isPublic: true })).body.id;
    const oldId = await make('Old');
    const del = await asDM(request(app).delete('/api/calendar/events/' + oldId));
    const newId = await make('New');
    expect(newId).not.toBe(oldId);
    expect((await undo(app, del.body.undoId)).status).toBe(200);
    expect(ldb.getCalendarEvent(oldId).title).toBe('Old');
    expect(ldb.getCalendarEvent(newId).title).toBe('New');
  });

  it('a player can undo deleting their own log', async () => {
    const { app, ldb } = setup();
    const id = (await asA(request(app).post('/api/calendar/events'))
      .send({ title: 'My day', frYear: 1492, frMonth: 1, frDay: 6 })).body.id;
    const del = await asA(request(app).delete('/api/calendar/events/' + id));
    expect((await undo(app, del.body.undoId, asA)).status).toBe(200);
    expect(ldb.getCalendarEvent(id).title).toBe('My day');
  });

  it('is too late after 10 minutes', async () => {
    const { app, ldb, advance } = setup();
    const id = (await asDM(request(app).post('/api/calendar/events'))
      .send({ title: 'Gone', frYear: 1492, frMonth: 1, frDay: 5 })).body.id;
    const del = await asDM(request(app).delete('/api/calendar/events/' + id));
    advance(11 * 60000);
    expect((await undo(app, del.body.undoId)).status).toBe(410);
    expect(ldb.getCalendarEvent(id)).toBeNull();
  });
});

describe('monsters', () => {
  it('comes back with its stat block', async () => {
    const { app, ldb } = setup();
    ldb.createMonster('mon-1', { name: 'Goblin', cr: '1/4', dataJson: '{"hp":7}' });
    const del = await asDM(request(app).delete('/api/monsters/mon-1'));
    expect(ldb.getMonster('mon-1')).toBeFalsy();
    await undo(app, del.body.undoId);
    expect(ldb.getMonster('mon-1').dataJson).toBe('{"hp":7}');
  });
});

describe('initiative entries', () => {
  it('comes back, and gets its turn back if nobody moved on', async () => {
    const { app, ldb } = setup();
    ldb.createInitEntry('i1', { name: 'Goblin', roll: 15, monsterId: 'mon-1' });
    ldb.createInitEntry('i2', { name: 'Alice', roll: 10, charId: 'char-a' });
    ldb.setInitState('i1');
    const del = await asDM(request(app).delete('/api/initiative/entries/i1'));
    expect(ldb.getInitState().currentId).toBe('i2');
    await undo(app, del.body.undoId);
    expect(ldb.getInitEntry('i1').roll).toBe(15);
    expect(ldb.getInitState().currentId).toBe('i1');
  });

  it('leaves the turn alone if it has moved on since', async () => {
    const { app, ldb } = setup();
    ldb.createInitEntry('i1', { name: 'Goblin', roll: 15 });
    ldb.createInitEntry('i2', { name: 'Alice', roll: 10 });
    ldb.createInitEntry('i3', { name: 'Bob', roll: 5 });
    ldb.setInitState('i1');
    const del = await asDM(request(app).delete('/api/initiative/entries/i1'));
    ldb.setInitState('i3');
    await undo(app, del.body.undoId);
    expect(ldb.getInitState().currentId).toBe('i3');
  });
});

describe('map notes', () => {
  it('the note goes back where it was in the list', async () => {
    const { app, ldb } = setup();
    const add = async (title) => (await asDM(request(app).post('/api/table/notes')).send({ x: 1, y: 1, title })).body.note.id;
    await add('One'); const two = await add('Two'); await add('Three');
    const del = await asDM(request(app).delete('/api/table/notes/' + two));
    expect(del.body.undoId).toBeTruthy();
    await undo(app, del.body.undoId);
    const titles = JSON.parse(ldb.getTableState().mapNotes).map(n => n.title);
    expect(titles).toEqual(['One', 'Two', 'Three']);
  });

  it('a note added after the delete stays, and the old one goes back in its place', async () => {
    const { app, ldb } = setup();
    const add = async (title) => (await asDM(request(app).post('/api/table/notes')).send({ x: 1, y: 1, title })).body.note.id;
    await add('One'); const two = await add('Two');
    const del = await asDM(request(app).delete('/api/table/notes/' + two));
    await add('Four');
    await undo(app, del.body.undoId);
    expect(JSON.parse(ldb.getTableState().mapNotes).map(n => n.title)).toEqual(['One', 'Two', 'Four']);
  });
});

describe('waiting screens', () => {
  it('undo brings the screen back with its image; the files go only when the undo runs out', async () => {
    const { app, ldb, deletedFiles, undo: reg, advance } = setup();
    const id = (await asDM(request(app).post('/api/waiting-screens')).send({ name: 'Tavern' })).body.id;
    ldb.updateWaitingScreen(id, { imageUrl: '/uploads/waiting/a.jpg', imageThumb: '/uploads/waiting/a-t.jpg' });

    const del = await asDM(request(app).delete('/api/waiting-screens/' + id));
    expect(deletedFiles).toEqual([]);
    await undo(app, del.body.undoId);
    expect(ldb.getWaitingScreen(id).imageUrl).toBe('/uploads/waiting/a.jpg');

    const del2 = await asDM(request(app).delete('/api/waiting-screens/' + id));
    expect(del2.body.undoId).toBeTruthy();
    advance(11 * 60000);
    reg.sweep();
    expect(deletedFiles).toContain('/uploads/waiting/a.jpg');
  });
});
