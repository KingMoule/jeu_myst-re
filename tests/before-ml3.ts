/**
 * For tests whose pins were recorded before ML3 slice 2 (src/game/cuttings.ts: adventurers and the Undercroft goods),
 * which moves the sim on purpose. Import it FIRST: the six goods and their recipes leave the lists the realm ranges
 * over, and the four hooks do nothing, before any game module reads them. The old pins must then hold as recorded: they
 * still catch every other change to the sim, and nobody has to record them again.
 */
import './before-kiln'; // the pins are older than Kilncraft
import { vi } from 'vitest';
import { MATERIALS, UNDERCROFT_MATS } from '../src/data/items';
import { RECIPES, UNDERCROFT_RECIPES } from '../src/data/recipes';

vi.mock('../src/game/cuttings', async (original) => ({
  ...(await original<typeof import('../src/game/cuttings')>()),
  agentCuttings: () => [],
  usePacked: () => 0,
  cuttingWants: () => {},
  raiseCutting: () => null,
}));

for (const m of UNDERCROFT_MATS) MATERIALS.splice(MATERIALS.indexOf(m), 1);
for (const r of UNDERCROFT_RECIPES) RECIPES.splice(RECIPES.indexOf(r), 1);
