/**
 * For tests whose pins were recorded before the beasts' revised tables (monster lore, release B: docs/design/monster-lore.md §3),
 * which move the sim and the loot on purpose. Import it FIRST: the rows, the elites' rule and the recipes are those of before,
 * no gear is favoured, nothing is carried and nobody tells of a find. The old pins must then hold as recorded: they still catch
 * every other change.
 */
import { BEAST_TUNING } from '../src/data/beastlore';
import { MONSTER } from '../src/data/monsters';
import { RECIPES } from '../src/data/recipes';
import { ROWS_BEFORE } from './beast-rows-before';

BEAST_TUNING.hearsay = 0;
BEAST_TUNING.eliteRow = 0;
for (const def of Object.values(MONSTER)) {
  delete def.lean;
  delete def.carry;
  if (ROWS_BEFORE[def.id]) def.drops = ROWS_BEFORE[def.id];
}
for (const id of ['tan_cure_coil', 'brew_shardphilter']) RECIPES.splice(RECIPES.findIndex((r) => r.id === id), 1);
