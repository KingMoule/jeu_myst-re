// The goods on the Trading Post's Materials list, by group. The order book takes every material (playerops.ts
// `marketBuy`), so every material stands in one group: tests/marketgroups.test.ts finds one that is left out.
import { CURIO_IDS } from '../data/lore';
import { BOOK_HEADINGS, bookGroup } from '../data/itembook';
import { whenKiln, whenMore } from '../data/kilnopen';

type Group = readonly [title: string, ids: readonly string[]];
const GROUPS: readonly Group[] = [
  ['Logs', ['log_pine', 'log_oak', 'log_ash', 'log_iron', ...whenKiln(['resin_pine', 'log_pitch', 'burl_oak'])]],
  ['Ore', ['ore_copper', 'ore_iron', 'ore_cobalt', 'ore_star']],
  ['Stone', ['st_fieldstone', 'st_fenslate']],
  ['Fish', ['fish_minnow', 'fish_trout', 'fish_pike', 'fish_glow', ...whenKiln(['fish_perch', 'fish_bream']), ...whenMore(['fish_eel', 'fish_barbel'])]],
  ['Herbs', ['herb_dawnpetal', 'herb_mirewort', 'herb_emberthistle', 'herb_rimebell']],
  ['Bars', ['bar_copper', 'bar_iron', 'bar_cobalt', 'bar_star']],
  ['Planks', ['plank_pine', 'plank_oak', 'plank_ash', 'plank_iron']],
  ['Blocks', ['blk_field', 'blk_slate']],
  ...whenKiln<readonly [string, readonly string[]]>([['Clay and ware', ['clay_red', 'clay_blue', 'ware_flask', 'ware_crock', 'ware_crucible', 'ware_flask_glazed', 'ware_crucible_blue', ...whenMore(['ware_sinker', 'ware_seedpot', 'ware_crock_stone'])]]]),
  ['Leather', ['leather_barktan', 'leather_miretan', 'leather_smoke', 'leather_rime', ...whenKiln(['bark_oak'])]],
  ['Hones and mending', ['hone_field', 'hone_slate', 'kit_mend_1', 'kit_mend_2', 'kit_mend_3', ...whenKiln(['kit_mend_0', 'hone_burl'])]],
  ['Food', ['food_minnow', 'food_trout', 'food_pike', 'food_glow', 'food_rootstew', 'food_harvestpie', 'food_gourdfeast', 'food_fenjerky', ...whenKiln(['food_perch', 'food_bream']), ...whenMore(['food_eelcrock', 'food_barbel', 'food_breamcrock'])]],
  ['Healing draughts', ['pot_heal_1', 'pot_heal_2', 'pot_heal_3', 'pot_heal_4']],
  ['Tonics', ['pot_swift', 'pot_bark', 'pot_wrath', 'pot_sage', 'pot_ward', 'pot_heartbrew', 'pot_pepperfire', 'pot_quillguard', 'pot_emberhide', 'pot_owlsight', 'pot_tracker', 'pot_hushwing', 'pot_webmend']],
  ['Monster parts', ['hide', 'essence', 'cinder', 'frost_shard', 'rift_ember', 'kite_pinion', 'weaver_silk', 'coil_skin', 'soot_scute']],
  ['Trophies', ['champion_fang', 'tyrant_horn', 'wb_heartstone']],
  ['Motes', ['mote_faint', 'mote_bright', 'mote_radiant']],
  ['Seeds', ['seed_hearthroot', 'seed_moonbarley', 'seed_cinderpepper', 'seed_frostgourd']],
  ['Crops', ['crop_hearthroot', 'crop_moonbarley', 'crop_cinderpepper', 'crop_frostgourd']],
  ['Croft', ['croft_egg', 'hen_feather', 'honeycomb', 'beeswax', 'food_hearthbake', 'food_honeycake', 'pot_featherlight']],
  ['Snares and bait', ['snare_braided', 'snare_sinew', 'snare_emberwire', 'bait_rootmash', 'bait_pepperlure']],
  ['Trapped game', ['trap_quill', 'trap_mirevole', 'trap_emberpelt', 'trap_rimedown', 'trap_silverquill', 'trap_lanternmusk', 'trap_ashtail', 'trap_hushfeather']],
  ['Seasons', ['sn_sapgold', 'sn_kilnglass', 'sn_mistpearl', 'sn_frostcap', 'pot_sn_sap', 'pot_sn_kiln', 'pot_sn_mist', 'pot_sn_frost']],
  ['Gifts', ['gift_taper', 'gift_pasty', 'gift_toastcup']],
  ['The Hollow Stair', ['warden_shard', 'sigil_gloam', 'sigil_thorn', 'sigil_gilt']],
  ['The Undercroft', ['seed_undercap', 'seed_gloomroot', 'crop_undercap', 'crop_gloomroot', 'pot_undercap', 'food_lanternstew']],
  ['Old-realm ruins', ['ruin_relic', 'pot_graven']],
  ['Curios', CURIO_IDS],
];
/** The item book's goods stand after the older ones of their heading, or under one of its own. */
export const MARKET_GROUPS: readonly Group[] = [...GROUPS.map(([title, ids]): Group => [title, [...ids, ...bookGroup(title)]]), ...BOOK_HEADINGS.filter((t) => bookGroup(t).length).map((t): Group => [t, bookGroup(t)])];
