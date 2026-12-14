/** World bosses: huge scheduled foes, one per wild zone. Pure data (ids are immutable once released). */

export interface WorldBossDef {
  id: string;
  name: string;
  /** Epithet shown after the name ("Old Mossback, the Walking Grove"). */
  epithet: string;
  zone: number;
  shape: 'colossus' | 'horror';
  color: string;
  accent: string;
  flavor: string;
  /** Telegraphed attacks: a slam aimed at someone, and a ring around the boss itself. */
  slam: string;
  nova: string;
}

export const WORLD_BOSSES: WorldBossDef[] = [
  { id: 'wb_mossback', name: 'Old Mossback', epithet: 'the Walking Grove', zone: 1, shape: 'colossus', color: '#5f7046', accent: '#b8dc6a', flavor: 'A hill of root and stone that wakes when the forest is too loud.', slam: 'Root Slam', nova: 'Spore Burst' },
  { id: 'wb_murkmother', name: 'Murkmother Vessa', epithet: 'Queen of the Silt', zone: 2, shape: 'horror', color: '#4d5a3c', accent: '#e2cf5a', flavor: 'Something vast and patient that the marsh grew around.', slam: 'Leech Rain', nova: 'Bog Surge' },
  { id: 'wb_kilnheart', name: 'Kilnheart', epithet: 'the Banked Fire', zone: 3, shape: 'colossus', color: '#4a3b35', accent: '#ff8a3d', flavor: 'A furnace that learned to walk, and has not stopped burning since.', slam: 'Cinderfall', nova: 'Kiln Breath' },
  { id: 'wb_shepherd', name: 'The Pale Shepherd', epithet: 'Who Herds the Snow', zone: 4, shape: 'horror', color: '#c9dbe6', accent: '#6aa8ff', flavor: 'It counts the drifts, and it counts the travellers, and it is never satisfied.', slam: 'Hailstone', nova: 'Whiteout' },
];

export const WORLD_BOSS: Record<string, WorldBossDef> = Object.fromEntries(WORLD_BOSSES.map((b) => [b.id, b]));

/** The trophy every contributor earns (a tradeable material, see items.ts). */
export const WB_TROPHY = 'wb_heartstone';
export const WB_COLOR = '#ffb347';

/** Lines adventurers say about real world-boss events. {boss}, {zone}. */
export const WB_LINES = {
  spawn: ['{boss} is up in {zone}! omw', 'world boss in {zone}, who is coming?', 'everyone to {zone}, {boss} just woke up', 'heading for {boss}. bring food', 'LFG {boss}, {zone}. just show up lol'],
  kill: ['gg {boss}!', 'that heartstone is going straight on my mantel', 'we actually did it. {boss} down', 'gg all, {boss} dropped like a sack', 'loot check: not bad! gg {boss}'],
  top: ['top damage, not bad for a {boss} run', 'did I really out-hit everyone on {boss}? lol', 'carried that {boss} fight ngl'],
  escape: ['{boss} got away... next time', 'we were so close on {boss}', 'not enough people for {boss} :('],
};
