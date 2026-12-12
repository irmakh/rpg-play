// Written by Irmak Hakman — 2026-12-12 14:20
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The browser's monster token naming (public/js/lib/monster-name.js), for the
 * server: the one-time clean-up of names stored with their identifier doubled.
 * Same sandbox approach as lib/turn-use-node.js.
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({ String });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'lib', 'monster-name.js'), 'utf8')
  + '\n;globalThis.__api = { monsterTokenName, undoubleMonsterName };',
  ctx, { filename: 'monster-name.js' });

export const { monsterTokenName, undoubleMonsterName } = ctx.__api;
