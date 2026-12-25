import type { SkillId } from './skills';

/**
 * The season's work (docs/design/works2.md): one work of the realm at a time, fed with four sorts of goods, hoisted stage by
 * stage by a crew. Here: the numbers of section 3, the four works and the goods each line takes. Rules: game/seasonwork.ts;
 * the crew: game/raising.ts; words: data/seasonworktext.ts.
 * Work ids are immutable once released (they are in saves): add, don't rename.
 */

/** Off: no branch taken, no field written (game/seasonsave.ts `seasonOn`). tests/before-works2.ts turns both off. */
export const SEASON_WORK = { solo: true, realm: true };

export type WorkLine = 'wood' | 'stone' | 'metal' | 'hide' | 'herb' | 'food';

export interface SeasonWorkDef {
  id: string;
  /** The season it belongs to (data/seasons.ts), whose gathering skill the boon helps. */
  season: string;
  skill: SkillId;
  name: string;
  /** The four lines, in the order of `SeasonWorkSave.pts`. */
  lines: readonly [WorkLine, WorkLine, WorkLine, WorkLine];
}

/** In the order of SEASONS: the work of season index `i` is `SEASON_WORKS[i % 4]`. */
export const SEASON_WORKS: readonly SeasonWorkDef[] = [
  { id: 'tw_green_arch', season: 'sapwake', skill: 'logging', name: 'Green Arch', lines: ['wood', 'herb', 'hide', 'food'] },
  { id: 'tw_cinder_stack', season: 'cinderwane', skill: 'mining', name: 'Cinder Stack', lines: ['stone', 'metal', 'wood', 'food'] },
  { id: 'tw_slip_hull', season: 'greyrun', skill: 'fishing', name: 'Slipway Hull', lines: ['metal', 'wood', 'hide', 'food'] },
  { id: 'tw_long_tent', season: 'stillwhite', skill: 'herbalism', name: 'Long Tent', lines: ['hide', 'wood', 'stone', 'food'] },
];
export const seasonWorkDef = (idx: number): SeasonWorkDef => SEASON_WORKS[((idx % SEASON_WORKS.length) + SEASON_WORKS.length) % SEASON_WORKS.length];

// ------------------------------------------------------------------------------------------------ fill and stages (3.3)
/** Points a line holds, and the whole. */
export const LINE_FULL = 300;
export const WHOLE_FULL = 1200;
/** The crew uses half of what lies there in this many seconds. */
export const USE_HALF = 12 * 3600;
/** The whole's share at which stage 1 / 2 / 3 is ready to raise. */
export const READY_AT = [0.25, 0.5, 0.8] as const;
/** The whole's share from which the boon is `BOON[i]` percent of xp, never above the stage raised. */
export const BOON_AT = [0.1, 0.35, 0.65] as const;
export const BOON = [3, 6, 10] as const;
/** Solo: every line's share as the work begins, when the festival's goal was met (3.7). */
export const FEST_START = 0.25;

// ------------------------------------------------------------------------------------------------ chest and crew (3.4)
/** Seconds between two raisings that come by themselves; from the last one until a player may call one. */
export const RAISE_EVERY = 4 * 3600;
export const CALL_REST = 3600;
/** Gold in the chest that brings a crew (a stage that waits brings it too). */
export const RAISE_GOLD = 500;
export const RAISE_LEN = 240;
export const crewSize = (chest: number): number => Math.min(12, 4 + Math.floor(Math.max(0, chest) / 5000));
/** Realm: adventurers who join the residents at Dusk, at most. */
export const DUSK_CREW = 6;
/** A raising's end gives each line this, but lifts none above RAISE_LIFT_MAX points (60%): calls alone never crown it. */
export const RAISE_LIFT = 24;
export const RAISE_LIFT_MAX = 180;
/** Refs kept in `called` and in `ropes`. */
export const ROPES_MAX = 32;
/** Tiles from the site within which a rope can be taken, a crew called and goods given. */
export const SITE_RANGE = 4;

// ------------------------------------------------------------------------------------------------ the player's marks (3.5)
export const ROPE_MARKS = 10;
export const RIBBON_MARKS = 25;
export const GILD_MARKS = 100;
/** Crowned work indexes remembered (60 days), and marks owed to players who were gone (realm). */
export const CROWNS_KEPT = 20;
export const OWED_KEPT = 64;

// ------------------------------------------------------------------------------------------------ adventurers (3.6)
/** Seconds between two gifts of one adventurer. */
export const GIVE_REST = 2 * 3600;
/** They give to lines under this share of LINE_FULL, never past it. */
export const AGENT_LINE = 0.6;
/** They keep this many of a good, give half of the rest, at most GIVE_MAX (solo, realm). */
export const GIVE_KEEP = 6;
export const GIVE_MAX = { solo: 6, realm: 3 } as const;
/** From this much gold they buy a line's good off the book, at no more than BUY_CAP x base. */
export const BUY_GOLD = 1500;
export const BUY_CAP = 1.2;
/** Of what they hold above PURSE_FROM: `SHARE_MIN + SHARE_SPAN * hash2(number of the id, 0, SHARE_SEED)`; realm: a sixth, at most REALM_COIN_MAX. */
export const PURSE_FROM = 5000;
export const SHARE_MIN = 0.02;
export const SHARE_SPAN = 0.08;
export const SHARE_SEED = 7177;
export const REALM_SHARE = 1 / 6;
export const REALM_COIN_MAX = 500;
/** Chat (section 6): the smallest gift and wage that are told (solo, realm), and the rest between two wages told in solo. */
export const TELL_GIFT = { solo: 4, realm: 3 } as const;
export const TELL_WAGE = { solo: 500, realm: 100 } as const;
export const WAGE_LINE_REST = 1200;

// ------------------------------------------------------------------------------------------------ goods (3.2)
type Tiers = readonly (readonly string[])[];
/** What a line takes, by tier (1 to 4): `raw` is worth 1 / 2 / 4 / 8 points a unit, `made` twice that. Written out: a later good never slips in by its name. */
export const LINE_GOODS: Record<WorkLine, { name: string; raw: Tiers; made: Tiers }> = {
  wood: {
    name: 'Wood',
    raw: [['log_pine', 'log_pitch'], ['log_oak'], ['log_ash'], ['log_iron']],
    made: [['plank_pine'], ['plank_oak'], ['plank_ash'], ['plank_iron']],
  },
  stone: { name: 'Stone', raw: [['st_fieldstone'], ['st_fenslate']], made: [['blk_field'], ['blk_slate']] },
  metal: { name: 'Metal', raw: [], made: [['bar_copper'], ['bar_iron'], ['bar_cobalt'], ['bar_star']] },
  hide: { name: 'Hides', raw: [['hide']], made: [['leather_barktan'], ['leather_miretan'], ['leather_smoke'], ['leather_rime']] },
  herb: { name: 'Herbs', raw: [['herb_dawnpetal'], ['herb_mirewort'], ['herb_emberthistle'], ['herb_rimebell']], made: [] },
  food: {
    name: 'Food',
    raw: [
      ['fish_minnow', 'fish_perch', 'fish_eel', 'crop_hearthroot'],
      ['fish_trout', 'fish_bream', 'fish_barbel', 'crop_moonbarley'],
      ['fish_pike', 'crop_cinderpepper', 'crop_undercap'],
      ['fish_glow', 'crop_frostgourd', 'crop_gloomroot'],
    ],
    made: [
      ['food_minnow', 'food_perch', 'food_rootstew', 'food_hearthbake', 'food_eelcrock', 'food_truffleroot', 'food_roecake'],
      ['food_trout', 'food_bream', 'food_barbel', 'food_harvestpie', 'food_fenjerky', 'food_honeycake', 'food_breamcrock', 'food_voleparcel'],
      ['food_pike'],
      ['food_glow', 'food_gourdfeast', 'food_lanternstew'],
    ],
  },
};

export interface SeasonGood {
  id: string;
  line: WorkLine;
  /** 1 to 4. */
  tier: number;
  made: boolean;
  /** Points a unit. */
  pts: number;
}
const GOODS = new Map<string, SeasonGood>();
for (const line of Object.keys(LINE_GOODS) as WorkLine[])
  for (const made of [false, true])
    LINE_GOODS[line][made ? 'made' : 'raw'].forEach((ids, i) => {
      for (const id of ids) GOODS.set(id, { id, line, tier: i + 1, made, pts: 2 ** i * (made ? 2 : 1) });
    });
/** What a good is to the season's works (undefined: no line of any of them takes it). */
export const seasonGood = (mat: string): SeasonGood | undefined => GOODS.get(mat);
export const SEASON_GOODS: readonly SeasonGood[] = [...GOODS.values()];
/** The line of `def` that takes `mat` (its place in `lines` and `pts`), or -1. */
export function lineOf(def: SeasonWorkDef, mat: string): number {
  const good = GOODS.get(mat);
  return good ? def.lines.indexOf(good.line) : -1;
}
