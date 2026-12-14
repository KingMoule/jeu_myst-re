import type { Game } from './game';
import { countMat } from './inventory';

export interface Goal {
  id: string;
  title: string;
  hint: string;
  reward: number;
  requires?: string;
  check: (g: Game) => boolean;
}

const lvl = (g: Game, s: Parameters<Game['level']>[0]) => g.level(s);

/** A light guided path for new players. Each goal unlocks the next in its chain. */
export const GOALS: Goal[] = [
  { id: 'chop', title: 'First Timber', hint: 'Click a Pine Tree outside the town walls to chop it. Get 5 Pine Logs.', reward: 15, check: (g) => countMat(g.p.inv, 'log_pine') >= 5 || g.p.stats.gathered >= 10 },
  { id: 'slime', title: 'Pest Control', hint: 'Click a monster to attack it. Slimes near town are harmless. Defeat 3 monsters.', reward: 20, requires: 'chop', check: (g) => g.p.stats.kills >= 3 },
  { id: 'post', title: 'The Trading Post', hint: 'Visit the Trading Post in town (north-west building). Adventurers trade everything there.', reward: 10, requires: 'slime', check: (g) => g.nearStation('market', 3) },
  { id: 'fish', title: 'Gone Fishing', hint: 'Fish at the pond south-west of town. Catch 5 Raw Minnows.', reward: 20, requires: 'post', check: (g) => countMat(g.p.inv, 'fish_minnow') >= 5 || lvl(g, 'fishing') >= 3 },
  { id: 'cook', title: 'Hot Meal', hint: 'Cook your fish at the Hearth (south-west building).', reward: 20, requires: 'fish', check: (g) => lvl(g, 'cooking') >= 2 },
  { id: 'mine', title: 'Into the Rock', hint: 'Mine Copper Veins until Mining level 5.', reward: 30, requires: 'cook', check: (g) => lvl(g, 'mining') >= 5 },
  { id: 'smelt', title: 'Heat and Hammer', hint: 'Smelt Copper Ore into bars at the Forge (north-east), then forge any piece of gear.', reward: 40, requires: 'mine', check: (g) => lvl(g, 'smithing') >= 4 },
  { id: 'gear', title: 'Dressed for Trouble', hint: 'Wear gear in at least 5 equipment slots.', reward: 50, requires: 'smelt', check: (g) => Object.values(g.p.equip).filter(Boolean).length >= 5 },
  { id: 'c10', title: 'Seasoned', hint: 'Reach Combat level 10.', reward: 120, requires: 'gear', check: (g) => lvl(g, 'combat') >= 10 },
  { id: 'mire', title: 'Into the Mire', hint: 'The Mirefen lies beyond the Greenwood. Reach Combat 15 and kill something there.', reward: 200, requires: 'c10', check: (g) => lvl(g, 'combat') >= 15 && g.world.zoneAt(g.p.x, g.p.y) === 2 },
  { id: 'rift', title: 'Through the Tear', hint: 'Rifts tear open across the realm. Help defeat a Rift guardian.', reward: 300, requires: 'mire', check: (g) => g.p.stats.rifts >= 1 },
  { id: 'rich', title: 'Merchant Prince', hint: 'Hold 10,000 gold at once.', reward: 500, requires: 'rift', check: (g) => g.p.gold >= 10000 },
  { id: 'total100', title: 'Jack of All Trades', hint: 'Reach a total level of 100.', reward: 1000, requires: 'rich', check: (g) => Object.keys(g.p.xp).reduce((s, k) => s + g.level(k as any), 0) >= 100 },
];
