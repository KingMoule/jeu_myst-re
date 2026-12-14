import type { SkillId } from './skills';

export type StationId = 'forge' | 'hearth' | 'workbench';

export interface Recipe {
  id: string;
  station: StationId;
  skill: SkillId;
  level: number;
  xp: number;
  time: number;
  inputs: { id: string; qty: number }[];
  /** Either a material output or a gear base output. */
  outMat?: { id: string; qty: number };
  outGear?: { base: string; tier: number };
  name: string;
}

export const STATION_NAMES: Record<StationId, string> = { forge: 'Forge', hearth: 'Hearth', workbench: 'Workbench' };

const TIERS = [
  { t: 1, lvl: 1, ore: 'ore_copper', bar: 'bar_copper', log: 'log_pine', plank: 'plank_pine', fish: 'fish_minnow', food: 'food_minnow', metal: 'Copper', wood: 'Pine' },
  { t: 2, lvl: 15, ore: 'ore_iron', bar: 'bar_iron', log: 'log_oak', plank: 'plank_oak', fish: 'fish_trout', food: 'food_trout', metal: 'Iron', wood: 'Oak' },
  { t: 3, lvl: 30, ore: 'ore_cobalt', bar: 'bar_cobalt', log: 'log_ash', plank: 'plank_ash', fish: 'fish_pike', food: 'food_pike', metal: 'Cobalt', wood: 'Ashwood' },
  { t: 4, lvl: 45, ore: 'ore_star', bar: 'bar_star', log: 'log_iron', plank: 'plank_iron', fish: 'fish_glow', food: 'food_glow', metal: 'Starmetal', wood: 'Ironbark' },
];

const SMITH_GEAR: { base: string; bars: number; extra?: { id: string; qty: number }; off: number }[] = [
  { base: 'sword', bars: 2, off: 1 },
  { base: 'axe', bars: 3, off: 4 },
  { base: 'helm', bars: 2, off: 2 },
  { base: 'gauntlets', bars: 1, extra: { id: 'hide', qty: 1 }, off: 3 },
  { base: 'boots', bars: 1, extra: { id: 'hide', qty: 1 }, off: 3 },
  { base: 'greaves', bars: 3, off: 5 },
  { base: 'cuirass', bars: 4, off: 7 },
];
const WOOD_GEAR: { base: string; planks: number; extra?: { id: string; qty: number }; off: number }[] = [
  { base: 'bow', planks: 2, extra: { id: 'hide', qty: 1 }, off: 1 },
  { base: 'staff', planks: 2, extra: { id: 'essence', qty: 1 }, off: 3 },
  { base: 'shield', planks: 3, off: 5 },
];

export const RECIPES: Recipe[] = [];
for (const T of TIERS) {
  const xpMul = [0, 1, 2.6, 5.6, 11][T.t];
  RECIPES.push({ id: `smelt_${T.t}`, station: 'forge', skill: 'smithing', level: T.lvl, xp: Math.round(14 * xpMul), time: 2.0, inputs: [{ id: T.ore, qty: 2 }], outMat: { id: T.bar, qty: 1 }, name: `${T.metal} Bar` });
  RECIPES.push({ id: `plank_${T.t}`, station: 'workbench', skill: 'woodcraft', level: T.lvl, xp: Math.round(12 * xpMul), time: 1.8, inputs: [{ id: T.log, qty: 2 }], outMat: { id: T.plank, qty: 1 }, name: `${T.wood} Plank` });
  RECIPES.push({ id: `cook_${T.t}`, station: 'hearth', skill: 'cooking', level: T.lvl, xp: Math.round(10 * xpMul), time: 1.6, inputs: [{ id: T.fish, qty: 1 }], outMat: { id: T.food, qty: 1 }, name: `Cook ${T.food}` });
  for (const g of SMITH_GEAR) {
    const inputs = [{ id: T.bar, qty: g.bars }];
    if (g.extra) inputs.push(g.extra);
    RECIPES.push({ id: `smith_${g.base}_${T.t}`, station: 'forge', skill: 'smithing', level: T.lvl + g.off, xp: Math.round(30 * xpMul * g.bars), time: 3.0, inputs, outGear: { base: g.base, tier: T.t }, name: `${T.metal} ${g.base}` });
  }
  for (const g of WOOD_GEAR) {
    const inputs = [{ id: T.plank, qty: g.planks }];
    if (g.extra) inputs.push(g.extra);
    RECIPES.push({ id: `wood_${g.base}_${T.t}`, station: 'workbench', skill: 'woodcraft', level: T.lvl + g.off, xp: Math.round(28 * xpMul * g.planks), time: 3.0, inputs, outGear: { base: g.base, tier: T.t }, name: `${T.wood} ${g.base}` });
  }
}
export const RECIPE: Record<string, Recipe> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

/** Item level for crafted gear depends on tier and crafter skill. */
export function craftedIlvl(tier: number, skillLevel: number): number {
  const base = [0, 4, 18, 33, 48][tier];
  return Math.max(1, Math.min(base + 14, base + Math.floor((skillLevel - [0, 1, 15, 30, 45][tier]) / 2)));
}
