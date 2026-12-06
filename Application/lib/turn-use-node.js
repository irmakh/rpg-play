// Written by Irmak Hakman — 2026-12-07 02:30
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

/**
 * The browser's action-economy rules (public/js/lib/turn-use.js), for the
 * server: what a cast uses, so the server spends exactly what the table warned
 * about. Same sandbox approach as lib/spell-data-node.js.
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({ JSON, Array, Object });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'lib', 'turn-use.js'), 'utf8')
  + '\n;globalThis.__api = { parseTurnUse, spendTurnUse, spellTurnCost, attackTurnCost, actionTurnCost, turnUseProblems, legendaryMax, legendaryCost, legendaryProblem };',
  ctx, { filename: 'turn-use.js' });

export const TurnUse = ctx.__api;
