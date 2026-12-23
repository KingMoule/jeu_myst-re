import { whenKiln } from './kilnopen';

export type SkillId = 'combat' | 'logging' | 'mining' | 'fishing' | 'smithing' | 'cooking' | 'woodcraft' | 'herbalism' | 'alchemy' | 'enchanting' | 'cultivation' | 'trapping' | 'talismanry' | 'leatherwork' | 'stonewright' | 'kilncraft';

export interface SkillDef {
  id: SkillId;
  name: string;
  icon: string;
  kind: 'combat' | 'gathering' | 'crafting';
  desc: string;
}

const KILNCRAFT: SkillDef = { id: 'kilncraft', name: 'Kilncraft', icon: '🏺', kind: 'crafting', desc: 'Cut wet clay where the bank is bare beside the water, and fire it at the Kiln by the colour of the flame. Other trades use the ware up: a flask, a crock or a crucible makes their goods go further.' };

export const SKILLS: SkillDef[] = [
  { id: 'combat', name: 'Combat', icon: '⚔', kind: 'combat', desc: 'Raises health, damage and unlocks new techniques.' },
  { id: 'logging', name: 'Logging', icon: '🪓', kind: 'gathering', desc: 'Fell trees for timber.' },
  { id: 'mining', name: 'Mining', icon: '⛏', kind: 'gathering', desc: 'Break veins of ore.' },
  { id: 'fishing', name: 'Fishing', icon: '🎣', kind: 'gathering', desc: 'Catch fish from shores and rivers.' },
  { id: 'herbalism', name: 'Herbalism', icon: '🌿', kind: 'gathering', desc: 'Pick wild herbs that grow across the realm.' },
  { id: 'cultivation', name: 'Cultivation', icon: '🌱', kind: 'gathering', desc: 'Plant seeds on the Tilled Field; crops ripen even while you are away.' },
  { id: 'trapping', name: 'Trapping', icon: '🕸️', kind: 'gathering', desc: 'Set snares at warrens in the wilds; they fill with catches even while you are away.' },
  { id: 'smithing', name: 'Smithing', icon: '🔨', kind: 'crafting', desc: 'Smelt ore and forge arms & armor at the Forge.' },
  { id: 'cooking', name: 'Cooking', icon: '🍳', kind: 'crafting', desc: 'Turn raw fish into healing meals at the Hearth.' },
  { id: 'woodcraft', name: 'Woodcraft', icon: '🏹', kind: 'crafting', desc: 'Shape bows, staves and shields at the Workbench.' },
  { id: 'alchemy', name: 'Alchemy', icon: '⚗', kind: 'crafting', desc: 'Brew healing draughts and timed tonics at the Alembic.' },
  { id: 'enchanting', name: 'Enchanting', icon: '✦', kind: 'crafting', desc: 'Break gear into motes and reshape affixes at the Runestone Circle.' },
  { id: 'talismanry', name: 'Talismanry', icon: '🧿', kind: 'crafting', desc: 'Carve monster trophies into rings and amulets at the Trophy Lodge outside the west gate. Every talisman keeps its trophy\'s virtue, stronger in a skilled hand.' },
  { id: 'leatherwork', name: 'Leatherwork', icon: '🧵', kind: 'crafting', desc: 'Cure hides into leather at the Tannery outside the north wall, then stitch light gear from it. Every piece keeps the grain of its cut (evasion, a keen eye, a quick step or a skinner\'s touch), stronger in a skilled hand. Packs sewn there make room in your bags.' },
  { id: 'stonewright', name: 'Stonewright', icon: '🧱', kind: 'crafting', desc: 'Cut raw stone from the crags of the wilds and dress it into blocks at the Mason\'s Yard. Lay blocks on the realm\'s works, or bind one into a hone to put an edge on your weapon.' },
  ...whenKiln([KILNCRAFT]),
];

export const SKILL_BY_ID: Record<SkillId, SkillDef> = Object.fromEntries([...SKILLS, KILNCRAFT].map((s) => [s.id, s])) as Record<
  SkillId,
  SkillDef
>;

export const MAX_LEVEL = 120;

/** XP needed to go from level L to L+1. Smooth polynomial with a gentle exponential tail. */
export function xpToNext(level: number): number {
  return Math.round(40 * Math.pow(level, 1.85) + 60 * level + 10 * Math.pow(1.045, level));
}

const XP_TABLE: number[] = [0, 0];
for (let l = 1; l <= MAX_LEVEL; l++) XP_TABLE[l + 1] = XP_TABLE[l] + xpToNext(l);

/** Total XP required to reach a level. */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return XP_TABLE[Math.min(level, MAX_LEVEL + 1)];
}

export function levelForXp(xp: number): number {
  let lo = 1;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (xpForLevel(mid) <= xp) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function levelProgress(xp: number): { level: number; cur: number; need: number; pct: number } {
  const level = levelForXp(xp);
  if (level >= MAX_LEVEL) return { level, cur: 0, need: 0, pct: 1 };
  const base = xpForLevel(level);
  const need = xpForLevel(level + 1) - base;
  const cur = xp - base;
  return { level, cur, need, pct: cur / need };
}
