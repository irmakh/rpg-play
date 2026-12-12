// Written by Irmak Hakman — 2026-12-12 14:35
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * Bug 2 (2026-12-12): a monster whose name already ended with its identifier
 * was named "Captain Rhessa Vorn Vorn". Covers the shared naming rule
 * (public/js/lib/monster-name.js) and the one-time clean-up of names stored
 * that way, run when a campaign database opens.
 */
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import { monsterTokenName, undoubleMonsterName } from '../../lib/monster-name-node.js';
import { openCampaignDb } from '../../db/localdb.js';

describe('monsterTokenName', () => {
  it('adds the identifier to the monster name', () => {
    expect(monsterTokenName('Goblin', 'A3')).toBe('Goblin A3');
  });
  it('does not repeat an identifier the name already ends with', () => {
    expect(monsterTokenName('Captain Rhessa Vorn', 'Vorn')).toBe('Captain Rhessa Vorn');
    expect(monsterTokenName('Captain Rhessa Vorn', 'vorn')).toBe('Captain Rhessa Vorn');
    expect(monsterTokenName('Captain Rhessa Vorn', 'Rhessa Vorn')).toBe('Captain Rhessa Vorn');
  });
  it('only matches whole words', () => {
    expect(monsterTokenName('Ogre', 're')).toBe('Ogre re');
  });
  it('copes with a blank part', () => {
    expect(monsterTokenName('Goblin', '')).toBe('Goblin');
    expect(monsterTokenName('', 'A3')).toBe('A3');
  });
});

describe('undoubleMonsterName', () => {
  it('removes a doubled identifier', () => {
    expect(undoubleMonsterName('Captain Rhessa Vorn Vorn', 'Vorn')).toBe('Captain Rhessa Vorn');
    expect(undoubleMonsterName('Big Bad Wolf Bad Wolf', 'Bad Wolf')).toBe('Big Bad Wolf');
  });
  it('leaves correct names alone', () => {
    expect(undoubleMonsterName('Captain Rhessa Vorn', 'Vorn')).toBe('Captain Rhessa Vorn');
    expect(undoubleMonsterName('Goblin A3', 'A3')).toBe('Goblin A3');
    expect(undoubleMonsterName('Goblin A3', '')).toBe('Goblin A3');
  });
});

describe('clean-up when a campaign database opens', () => {
  let dir;
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  it('fixes doubled names on tokens, their initiative entries and prepared maps', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-'));
    const file = path.join(dir, 'localdb.db');
    openCampaignDb(file); // creates the schema
    const raw = new Database(file);
    raw.prepare("INSERT INTO initiative_entries (id, name) VALUES ('e1', 'Captain Rhessa Vorn Vorn')").run();
    raw.prepare("INSERT INTO table_tokens (id, name, type, label, initiativeId) VALUES ('t1', 'Captain Rhessa Vorn Vorn', 'monster', 'Vorn', 'e1')").run();
    raw.prepare("INSERT INTO table_tokens (id, name, type, label) VALUES ('t2', 'Goblin A3', 'monster', 'A3')").run();
    raw.prepare("INSERT INTO prepared_maps (id, name, preparedTokens) VALUES ('m1', 'Road', ?)").run(JSON.stringify([
      { id: 'p1', name: 'Captain Rhessa Vorn Vorn', label: 'Vorn', type: 'monster' },
      { id: 'p2', name: 'Worg W1', label: 'W1', type: 'monster' },
    ]));
    raw.close();

    openCampaignDb(file);
    const check = new Database(file, { readonly: true });
    expect(check.prepare("SELECT name FROM table_tokens WHERE id = 't1'").get().name).toBe('Captain Rhessa Vorn');
    expect(check.prepare("SELECT name FROM table_tokens WHERE id = 't2'").get().name).toBe('Goblin A3');
    expect(check.prepare("SELECT name FROM initiative_entries WHERE id = 'e1'").get().name).toBe('Captain Rhessa Vorn');
    const toks = JSON.parse(check.prepare("SELECT preparedTokens FROM prepared_maps WHERE id = 'm1'").get().preparedTokens);
    expect(toks.map(t => t.name)).toEqual(['Captain Rhessa Vorn', 'Worg W1']);
    check.close();
  });
});
