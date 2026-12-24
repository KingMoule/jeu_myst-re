/**
 * Which look each item has (docs/design/look2.md). An item asks for one in its own row of data (`look: 'fang/drop+ember'`);
 * else it is found here, by its id, then by the emoji it already carries, so that a row with no `look` still gets a
 * picture. An item none of the three knows keeps its emoji.
 */
import { GEAR_LOOKS } from './gearshapes';
import { ODD_LOOKS } from './oddshapes';

export interface Drawable {
  id: string;
  icon: string;
  look?: string;
}

/** By emoji: what a row that says nothing more gets. */
const BY_ICON: Readonly<Record<string, string>> = {
  '🌲': 'log', '⛰️': 'ore', '🐟': 'fish', '🐠': 'fish', '🐡': 'fish', '🧱': 'bar', '🟫': 'plank', '🟤': 'hide', '📜': 'roll', '🦴': 'bone', '🦷': 'fang',
  '✨': 'orb+glow', '🔥': 'ember', '❄': 'crystal', '💎': 'gem', '🌑': 'stone', '🪨': 'stone', '🔷': 'gem', '💠': 'gem',
  '🌼': 'flower', '🌻': 'flower', '🌸': 'flower', '❀': 'flower', '🌿': 'sprig', '🍃': 'sprig', '🍂': 'sprig', '🌱': 'sprig', '🥀': 'flower', '🌷': 'bell',
  '🌰': 'seeds', '🥕': 'root', '🥔': 'root', '🌶': 'root', '🌶️': 'root', '🌾': 'grain', '🍄': 'mushroom', '🥚': 'egg', '🍯': 'comb',
  '🧪': 'bottle', '⚗': 'flask', '🏺': 'jar', '⚱️': 'jar', '🍶': 'jar', '🥣': 'bowl', '🍲': 'bowl', '🍛': 'bowl', '🥘': 'bowl', '🍗': 'meat', '🍖': 'meat', '🍢': 'plate', '🍱': 'plate', '🍳': 'plate', '🥧': 'pie', '🥟': 'pie', '🍰': 'cake',
  '🖋️': 'feather', '🕊️': 'feather', '🦅': 'feather', '🪶': 'feather', '🤍': 'skein', '🕸️': 'skein', '🧶': 'skein', '🦊': 'tail', '➰': 'snare', '🔪': 'hone', '🧰': 'kit', '👝': 'pouch',
  '🐍': 'hide:scale', '🛡️': 'shell', '🐚': 'shell', '🕯️': 'candle', '🕯': 'candle', '✧': 'mote', '✦': 'mote', '❂': 'mote', '🌀': 'orb+glow', '👁': 'eye', '❤️': 'heart', '🫀': 'heart',
  '🔹': 'sigil', '🔺': 'sigil', '🔶': 'sigil', '🪙': 'coin', '🟢': 'coin', '💍': 'ring', '🟡': 'orb', '⚪': 'orb', '🏆': 'cup', '📃': 'scroll',
};

/** By id: where the emoji alone would say too little, or the same as another. */
const BY_ID: Readonly<Record<string, string>> = {
  log_ash: 'log+soot', log_iron: 'log:metal', log_pitch: 'log+soot',
  ore_star: 'ore+spark', bar_star: 'bar+spark', blk_field: 'block', blk_slate: 'block', st_fieldstone: 'stone+moss',
  plank_iron: 'plank:metal', burl_oak: 'stone:wood', resin_pine: 'orb:wax', bark_oak: 'plank:bark',
  fish_glow: 'fish+glow', cinder: 'ember', frost_shard: 'crystal+frost', essence: 'orb+glow',
  herb_emberthistle: 'flower+ember', herb_mirewort: 'sprig', herb_rimebell: 'bell+frost', sn_frostcap: 'flower+frost',
  pot_heal_1: 'bottle', pot_heal_2: 'bottle/drop', pot_heal_3: 'bottle/cross', pot_heal_4: 'bottle/cross+spark',
  pot_swift: 'flask/hand', pot_bark: 'flask/leaf', pot_wrath: 'flask/fang', pot_sage: 'flask/eye', pot_ward: 'flask/shield', pot_heartbrew: 'flask/sun+spark',
  pot_pepperfire: 'flask/flame', pot_quillguard: 'flask/shield', pot_emberhide: 'flask/shield+ember', pot_owlsight: 'flask/eye', pot_tracker: 'flask/hand+spark', pot_hushwing: 'flask/moon+spark',
  pot_sn_sap: 'flask/drop', pot_sn_kiln: 'flask/flame', pot_sn_mist: 'flask/wave', pot_sn_frost: 'flask/flake', pot_graven: 'flask/rune', pot_featherlight: 'flask/leaf', pot_webmend: 'flask/ring', pot_undercap: 'flask/moon',
  mote_faint: 'mote', mote_bright: 'mote+glow', mote_radiant: 'mote+glow+spark', rift_ember: 'shard+glow', wb_heartstone: 'heart:gem+glow',
  champion_fang: 'fang/skull', tyrant_horn: 'horn+gilt', warden_shard: 'shard/rune',
  sigil_gloam: 'sigil/moon', sigil_thorn: 'sigil/bolt', sigil_gilt: 'sigil/crown', ruin_relic: 'block/rune+crack',
  trap_silverquill: 'feather:metal+spark', trap_hushfeather: 'feather+glow', trap_mirevole: 'meat', trap_ashtail: 'tail+soot', trap_lanternmusk: 'jar/drop',
  snare_emberwire: 'snare:metal+ember', bait_pepperlure: 'bowl+ember', sn_sapgold: 'orb:wax', sn_kilnglass: 'shard', sn_mistpearl: 'orb:wax+spark',
  gift_toastcup: 'cup', leather_smoke: 'roll+soot', leather_rime: 'roll+frost', beeswax: 'block:wax', hide: 'hide', soot_scute: 'shell+soot',
  kit_mend_1: 'pouch:cloth/ring', kit_mend_2: 'roll/cross', kit_mend_3: 'kit', kit_mend_0: 'pouch/cross',
  seed_undercap: 'pouch/moon', seed_gloomroot: 'seeds', food_gourdfeast: 'bowl+frost', food_lanternstew: 'bowl+glow', food_glow: 'plate+glow', food_fenjerky: 'meat+soot',
  cur_glowring: 'coin:wood/ring+glow', cur_coin: 'coin/eye+moss', cur_lodestone: 'stone:metal', cur_geode: 'stone/star~#6fb4ff', cur_skyglass: 'orb/star+spark', cur_holestone: 'stone/ring',
  cur_signet: 'ring/crown', cur_lanternscale: 'shell+glow', cur_twinbloom: 'flower+spark', cur_smoulderdown: 'flower+ember', cur_glassbell: 'bell:glass+spark',
  cur_silverear: 'grain:metal+spark', cur_warmpod: 'root+glow', cur_iceheart: 'heart:gem+frost', cur_volehoard: 'pouch+moss', cur_cinderwhisker: 'ember+spark', cur_rimeegg: 'egg+frost', cur_gall: 'egg:wood',
};

export const lookOf = (d: Drawable): string | undefined => d.look ?? ODD_LOOKS[d.id] ?? GEAR_LOOKS[d.id] ?? BY_ID[d.id] ?? BY_ICON[d.icon];
