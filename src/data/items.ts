import { whenKiln, whenMore } from './kilnopen';
import type { SkillId } from './skills';
import { BOOK_MATS } from './itembook';

export type Slot = 'weapon' | 'offhand' | 'head' | 'chest' | 'legs' | 'hands' | 'feet' | 'ring' | 'amulet';
export const SLOTS: Slot[] = ['weapon', 'offhand', 'head', 'chest', 'legs', 'hands', 'feet', 'ring', 'amulet'];
export const SLOT_NAMES: Record<Slot, string> = {
  weapon: 'Weapon',
  offhand: 'Off-hand',
  head: 'Head',
  chest: 'Chest',
  legs: 'Legs',
  hands: 'Hands',
  feet: 'Feet',
  ring: 'Ring',
  amulet: 'Amulet',
};

export type WeaponKind = 'sword' | 'bow' | 'staff';

/** Stackable goods traded on the order-book market. */
export interface MaterialDef {
  id: string;
  name: string;
  icon: string;
  tier: number;
  baseValue: number;
  /** Its picture, in the icon kit's words (docs/design/look2.md §1); without it the emoji finds one. Never saved. */
  look?: string;
  /** Healing when eaten (food) or drunk (draughts). */
  heal?: number;
  /** Timed effect when drunk (alchemy tonics). */
  buff?: { stat: BuffStat; value: number; dur: number };
  /** What the button that uses it says, where "Drink" would be silly (a lamp: "Light"). */
  verb?: string;
  /** A mending kit (game/repair.ts useKit): restores `pct` % of max durability on every worn piece, `bestPct` on the
   *  pieces of its own kind (metal plate, leather, or arms: weapons and shields). */
  mend?: { pct: number; bestPct: number; best: 'metal' | 'leather' | 'arms' };
  /** A Stonewright hone: puts an edge on the weapon (+value % damage for dur seconds, its own slot; game/hones.ts). */
  edge?: { value: number; dur: number };
  color: string;
  desc: string;
}

/** Stats a drinkable tonic can boost for a while. */
export type BuffStat = 'dmgPct' | 'armorPct' | 'gatherSpeed' | 'xpGain' | 'ward' | 'regen' | 'moveSpeed' | 'evasion';
export const BUFF_LABELS: Record<BuffStat, string> = {
  dmgPct: '+{v}% Damage',
  armorPct: '+{v}% Armor',
  gatherSpeed: '+{v}% Gathering Speed',
  xpGain: '+{v}% Experience',
  ward: '-{v}% Damage Taken',
  regen: '+{v} Health per second',
  moveSpeed: '+{v}% Walking Speed',
  evasion: '+{v}% Evasion',
};

export const MATERIALS: MaterialDef[] = [
  // logs
  { id: 'log_pine', name: 'Pine Log', icon: '🌲', tier: 1, baseValue: 4, color: '#b08a5a', desc: 'Soft, sappy timber.' },
  { id: 'log_oak', name: 'Oak Log', icon: '🌲', tier: 2, baseValue: 11, color: '#8a6038', desc: 'Sturdy hardwood.' },
  { id: 'log_ash', name: 'Ashwood Log', icon: '🌲', tier: 3, baseValue: 26, color: '#9b9b8f', desc: 'Pale wood that never quite cools.' },
  { id: 'log_iron', name: 'Ironbark Log', icon: '🌲', tier: 4, baseValue: 58, color: '#4f5560', desc: 'Bark as hard as plate.' },
  // ores
  { id: 'ore_copper', name: 'Copper Ore', icon: '⛰️', tier: 1, baseValue: 5, color: '#c47a45', desc: 'Greenish-orange rock.' },
  { id: 'ore_iron', name: 'Iron Ore', icon: '⛰️', tier: 2, baseValue: 13, color: '#8d8d95', desc: 'Heavy and rust-streaked.' },
  { id: 'ore_cobalt', name: 'Cobalt Ore', icon: '⛰️', tier: 3, baseValue: 30, color: '#3f6fd1', desc: 'Faintly humming blue ore.' },
  { id: 'ore_star', name: 'Starmetal Ore', icon: '⛰️', tier: 4, baseValue: 66, color: '#d8d2ff', desc: 'Fell from somewhere very far away.' },
  // fish
  { id: 'fish_minnow', name: 'Raw Minnow', icon: '🐟', tier: 1, baseValue: 3, color: '#9fc6d6', desc: 'Tiny. Cook it first.' },
  { id: 'fish_trout', name: 'Raw Trout', icon: '🐟', tier: 2, baseValue: 9, color: '#c99c7e', desc: 'A decent catch.' },
  { id: 'fish_pike', name: 'Raw Pike', icon: '🐟', tier: 3, baseValue: 22, color: '#7c9a5a', desc: 'All teeth.' },
  { id: 'fish_glow', name: 'Raw Glowfin', icon: '🐟', tier: 4, baseValue: 50, color: '#7ff0e0', desc: 'Lights up the bucket.' },
  // bars
  { id: 'bar_copper', name: 'Copper Bar', icon: '🧱', tier: 1, baseValue: 14, color: '#d88a50', desc: 'Soft and red, the first metal every smith learns on.' },
  { id: 'bar_iron', name: 'Iron Bar', icon: '🧱', tier: 2, baseValue: 36, color: '#a4a4ad', desc: 'Honest grey metal. It rusts if you let it.' },
  { id: 'bar_cobalt', name: 'Cobalt Bar', icon: '🧱', tier: 3, baseValue: 82, color: '#4d82ec', desc: 'Rings a little higher than iron, and keeps its edge.' },
  { id: 'bar_star', name: 'Starmetal Bar', icon: '🧱', tier: 4, baseValue: 180, color: '#e6e0ff', desc: 'Pale, and never quite cold.' },
  // planks
  { id: 'plank_pine', name: 'Pine Plank', icon: '🟫', tier: 1, baseValue: 10, color: '#c9a070', desc: 'Light, straight and sticky with sap.' },
  { id: 'plank_oak', name: 'Oak Plank', icon: '🟫', tier: 2, baseValue: 28, color: '#9d7044', desc: 'Heavy boards that outlive the carpenter.' },
  { id: 'plank_ash', name: 'Ashwood Plank', icon: '🟫', tier: 3, baseValue: 66, color: '#b5b5a8', desc: 'Bends a long way before it breaks.' },
  { id: 'plank_iron', name: 'Ironbark Plank', icon: '🟫', tier: 4, baseValue: 150, color: '#5e6570', desc: 'Blunts a saw for every three boards.' },
  // food
  { id: 'food_minnow', name: 'Grilled Minnow', icon: '🍢', tier: 1, baseValue: 6, heal: 30, color: '#d9a066', desc: 'Restores a little health.' },
  { id: 'food_trout', name: 'Smoked Trout', icon: '🍖', tier: 2, baseValue: 16, heal: 80, color: '#c77a4a', desc: 'Restores health.' },
  { id: 'food_pike', name: 'Pike Stew', icon: '🍲', tier: 3, baseValue: 38, heal: 180, color: '#a8834a', desc: 'Restores a lot of health.' },
  { id: 'food_glow', name: 'Glowfin Feast', icon: '🍱', tier: 4, baseValue: 85, heal: 400, color: '#86f2dd', desc: 'Restores a great deal of health.' },
  // monster drops
  { id: 'hide', name: 'Rough Hide', icon: '🟤', tier: 1, baseValue: 7, color: '#8b5a3c', desc: 'Leathery scraps, hair still on. The Tannery makes something of them.' },
  { id: 'essence', name: 'Dim Essence', icon: '✨', tier: 2, baseValue: 20, color: '#b48cff', desc: 'A smudge of shadow that will not wash off. Brewers, bowyers and charm-carvers all find a use for it.' },
  { id: 'cinder', name: 'Cinder Core', icon: '🔥', tier: 3, baseValue: 45, color: '#ff7a3d', desc: 'Still warm.' },
  { id: 'frost_shard', name: 'Rime Shard', icon: '❄', tier: 4, baseValue: 90, color: '#a6e4ff', desc: 'Never melts.' },
  // herbs (herbalism)
  { id: 'herb_dawnpetal', name: 'Dawnpetal', icon: '🌼', tier: 1, baseValue: 5, color: '#f2d36b', desc: 'Opens at first light, closes at the first raised voice.' },
  { id: 'herb_mirewort', name: 'Mirewort', icon: '🌿', tier: 2, baseValue: 12, color: '#6fae5a', desc: 'A bitter bog leaf that drinks the damp out of the air.' },
  { id: 'herb_emberthistle', name: 'Emberthistle', icon: '🥀', tier: 3, baseValue: 28, color: '#e0603a', desc: 'Its thorns glow faintly, like coals under ash.' },
  { id: 'herb_rimebell', name: 'Rimebell', icon: '🌷', tier: 4, baseValue: 62, color: '#a9c8ff', desc: 'Rings softly when the wind is cold enough.' },
  // potions (alchemy)
  { id: 'pot_heal_1', name: 'Mending Tonic', icon: '🧪', tier: 1, baseValue: 16, heal: 60, color: '#e86a6a', desc: 'A sweet red tonic that knits small wounds.' },
  { id: 'pot_heal_2', name: 'Mending Draught', icon: '🧪', tier: 2, baseValue: 38, heal: 160, color: '#e04848', desc: 'Thick and warm. Closes cuts as you watch.' },
  { id: 'pot_heal_3', name: 'Mending Elixir', icon: '🧪', tier: 3, baseValue: 88, heal: 360, color: '#d02a3a', desc: 'Tastes of iron and embers. Works fast.' },
  { id: 'pot_heal_4', name: 'Mending Philter', icon: '🧪', tier: 4, baseValue: 190, heal: 760, color: '#ff4a6a', desc: 'A drop of winter-bright red that undoes almost anything.' },
  { id: 'pot_swift', name: 'Busyhand Tincture', icon: '⚗', tier: 1, baseValue: 22, buff: { stat: 'gatherSpeed', value: 15, dur: 300 }, color: '#f0c84a', desc: 'Your fingers stop asking permission.' },
  { id: 'pot_bark', name: 'Barkskin Brew', icon: '⚗', tier: 2, baseValue: 52, buff: { stat: 'armorPct', value: 25, dur: 300 }, color: '#7a9a4a', desc: 'Your skin creaks pleasantly for a while.' },
  { id: 'pot_wrath', name: 'Wrathroot Elixir', icon: '⚗', tier: 3, baseValue: 120, buff: { stat: 'dmgPct', value: 15, dur: 300 }, color: '#ff6a2a', desc: 'Every swing feels like a grudge settled.' },
  { id: 'pot_sage', name: 'Clearsight Philter', icon: '⚗', tier: 4, baseValue: 260, buff: { stat: 'xpGain', value: 12, dur: 600 }, color: '#9ad8ff', desc: 'Lessons land the first time.' },
  { id: 'pot_ward', name: 'Thornveil Draught', icon: '⚗', tier: 3, baseValue: 105, buff: { stat: 'ward', value: 12, dur: 300 }, color: '#b0c070', desc: 'Blows arrive a little late and a little tired.' },
  { id: 'pot_heartbrew', name: 'Heartbeat Cordial', icon: '⚗', tier: 5, baseValue: 240, buff: { stat: 'regen', value: 30, dur: 300 }, color: '#ffb347', desc: 'A second, slower pulse keeps time beneath your own.' },
  // motes (enchanting: from disenchanted gear)
  { id: 'mote_faint', name: 'Faint Mote', icon: '✧', tier: 1, baseValue: 10, color: '#c9b8e8', desc: 'A flicker of old craft, looking for a piece of gear to live in.' },
  { id: 'mote_bright', name: 'Bright Mote', icon: '✦', tier: 2, baseValue: 32, color: '#a98cff', desc: 'Hums against your palm, eager to be bound to something.' },
  { id: 'mote_radiant', name: 'Radiant Mote', icon: '❂', tier: 3, baseValue: 150, color: '#ffd27a', desc: 'Too bright to look at directly. It remembers finer company.' },
  { id: 'rift_ember', name: 'Rift Ember', icon: '🌀', tier: 5, baseValue: 400, color: '#ff4fd8', desc: 'It burns in a colour that was not here before. Enchanters save it for their finest work.' },
  { id: 'wb_heartstone', name: 'Colossus Heartstone', icon: '💠', tier: 5, baseValue: 140, color: '#ffb347', desc: 'Still beating, slowly. Collectors pay well to hear it.' },
  // trophies of the strong (Talismanry 2): elites leave a fang, bosses a horn, carved at the Trophy Lodge
  { id: 'champion_fang', name: 'Champion Fang', icon: '🦷', tier: 3, baseValue: 110, color: '#e8cf8a', desc: 'Long, yellow and still holding a grudge. Carvers pay for the grudge.' },
  { id: 'tyrant_horn', name: 'Tyrant Horn', icon: '🦴', tier: 5, baseValue: 320, color: '#d8643a', desc: 'Heavy, ridged and curling at the tip. It still expects to be obeyed.' },
  // seeds & crops (cultivation)
  { id: 'seed_hearthroot', name: 'Hearthroot Seeds', icon: '🌰', tier: 1, baseValue: 2, color: '#a0703a', desc: 'Plant on the Tilled Field outside town.' },
  { id: 'seed_moonbarley', name: 'Moonbarley Seeds', icon: '🌰', tier: 2, baseValue: 5, color: '#d8d0a0', desc: 'Plant on the Tilled Field. Needs Cultivation 15.' },
  { id: 'seed_cinderpepper', name: 'Cinderpepper Seeds', icon: '🌰', tier: 3, baseValue: 14, color: '#e05a2a', desc: 'Plant on the Tilled Field. Needs Cultivation 30.' },
  { id: 'seed_frostgourd', name: 'Frostgourd Seeds', icon: '🌰', tier: 4, baseValue: 32, color: '#98c8e8', desc: 'Plant on the Tilled Field. Needs Cultivation 45.' },
  { id: 'crop_hearthroot', name: 'Hearthroot', icon: '🥕', tier: 1, baseValue: 6, color: '#c0503a', desc: 'A ruddy tuber that stays warm for an hour after it is pulled.' },
  { id: 'crop_moonbarley', name: 'Moonbarley', icon: '🌾', tier: 2, baseValue: 15, color: '#e8e0b8', desc: 'Pale grain that ripens fastest on clear nights.' },
  { id: 'crop_cinderpepper', name: 'Cinderpepper', icon: '🌶', tier: 3, baseValue: 34, color: '#ff6a2a', desc: 'Handle with gloves. Eat with regret.' },
  { id: 'crop_frostgourd', name: 'Frostgourd', icon: '🎃', tier: 4, baseValue: 75, color: '#a8e0ff', desc: 'Its rind is cold to the touch even in summer.' },
  { id: 'food_rootstew', name: 'Hearthroot Stew', icon: '🍲', tier: 1, baseValue: 14, heal: 55, color: '#b8603a', desc: 'Chunks of hearthroot and minnow, simmered until the whole pot glows. Restores health.' },
  { id: 'food_harvestpie', name: 'Harvest Pie', icon: '🥧', tier: 2, baseValue: 52, heal: 140, color: '#d8a058', desc: 'Root and barley under a golden crust. Restores health.' },
  { id: 'food_gourdfeast', name: 'Frostgourd Roast', icon: '🍲', tier: 4, baseValue: 260, heal: 560, color: '#a8d8f0', desc: 'Glowfin baked inside a hollowed gourd. Restores a great deal of health.' },
  { id: 'pot_pepperfire', name: 'Pepperfire Tonic', icon: '⚗', tier: 3, baseValue: 110, buff: { stat: 'dmgPct', value: 8, dur: 600 }, color: '#ff5a1a', desc: 'Long-burning heat. Weaker than wrathroot, but it lasts.' },
  // critter goods (trapping) and what the Hearth and the Alembic make of them
  { id: 'trap_quill', name: 'Thistlehog Quills', icon: '🖋️', tier: 1, baseValue: 6, color: '#c8b080', desc: 'A bundle of fine quills. They rattle when startled, which is always.' },
  { id: 'trap_mirevole', name: 'Mirevole Haunch', icon: '🍗', tier: 2, baseValue: 15, color: '#9a7a52', desc: 'Lean, dark meat. Smells of peat until it is smoked.' },
  { id: 'trap_emberpelt', name: 'Smoulderfox Pelt', icon: '🦊', tier: 3, baseValue: 35, color: '#e0642a', desc: 'The fur stays warm for days and singes careless fingers.' },
  { id: 'trap_rimedown', name: 'Rimeowl Down', icon: '🤍', tier: 4, baseValue: 78, color: '#eef6ff', desc: 'Lighter than snow and colder. It drifts upward if you let go.' },
  { id: 'pot_quillguard', name: 'Quillguard Tonic', icon: '⚗', tier: 1, baseValue: 34, buff: { stat: 'ward', value: 6, dur: 600 }, color: '#d8c890', desc: 'Your skin prickles. Blows seem to think twice.' },
  { id: 'food_fenjerky', name: 'Fenland Jerky', icon: '🥓', tier: 2, baseValue: 48, heal: 130, color: '#8a5a3a', desc: 'Smoked mirevole with a rub of hearthroot. Chewy, salty, keeps for ever. Restores health.' },
  { id: 'pot_emberhide', name: 'Emberhide Salve', icon: '⚗', tier: 3, baseValue: 118, buff: { stat: 'armorPct', value: 18, dur: 600 }, color: '#e07a3a', desc: 'Rubbed into the skin, it hardens like a fox pelt left by the fire.' },
  { id: 'pot_owlsight', name: 'Owlsight Draught', icon: '⚗', tier: 4, baseValue: 240, buff: { stat: 'xpGain', value: 8, dur: 900 }, color: '#e4f0ff', desc: 'You notice everything, and remember most of it.' },
  // trapping 2: snare kits (Workbench), bait (Hearth), rare critter goods and what the Alembic makes of them
  { id: 'snare_braided', name: 'Braided Snare', icon: '➰', tier: 1, baseValue: 36, color: '#c8a870', desc: 'Quill-stiffened cord on a pine stake. Set it at a warren: fills a fifth faster and holds 12 catches. Wears out after 40.' },
  { id: 'snare_sinew', name: 'Sinew-Bound Snare', icon: '➰', tier: 2, baseValue: 82, color: '#9a7a52', desc: 'Oak frame, hide loops, mirevole sinew. Fills 40% faster, holds 14 catches, rare critters a little likelier. Wears out after 50.' },
  { id: 'snare_emberwire', name: 'Emberwire Snare', icon: '➰', tier: 3, baseValue: 230, color: '#e0642a', desc: 'Cobalt wire warmed with fox fur so nothing feels it close. Fills 60% faster, holds 16 catches, rare critters likelier. Wears out after 60.' },
  { id: 'bait_rootmash', name: 'Hearthroot Mash', icon: '🥣', tier: 1, baseValue: 7, color: '#c0603a', desc: 'Warm, sweet and pungent. Baits a snare for 4 catches: sometimes an extra good, and rare critters come far more often.' },
  { id: 'bait_pepperlure', name: 'Cinderpepper Lure', icon: '🥣', tier: 3, baseValue: 30, color: '#ff6a2a', desc: 'Nothing with a nose can ignore it. Baits a snare for 6 catches: often an extra good, and rare critters come very often.' },
  { id: 'trap_silverquill', name: 'Silverspine Quill', icon: '🖋️', tier: 2, baseValue: 46, color: '#e8eef8', desc: 'Silver from root to tip. The quill rings faintly when flicked.' },
  { id: 'trap_lanternmusk', name: 'Lanternvole Musk', icon: '🏺', tier: 3, baseValue: 95, color: '#d8e070', desc: 'It glows brightest when it is shaken, and lends a little of its nerve to whatever it is steeped in.' },
  { id: 'trap_ashtail', name: 'Ashveil Tail', icon: '🦊', tier: 4, baseValue: 210, color: '#b8b0b0', desc: 'Grey as cold cinders, and it never quite stops smoking.' },
  { id: 'trap_hushfeather', name: 'Hushwing Feather', icon: '🕊️', tier: 5, baseValue: 430, color: '#b8a8ff', desc: 'Falls without a sound and lands without a shadow.' },
  { id: 'pot_tracker', name: "Tracker's Draught", icon: '⚗', tier: 3, baseValue: 260, buff: { stat: 'gatherSpeed', value: 30, dur: 900 }, color: '#e8eac0', desc: 'Every trail in the grass lights up like a lantern vole.' },
  { id: 'pot_hushwing', name: 'Hushwing Elixir', icon: '⚗', tier: 5, baseValue: 900, buff: { stat: 'xpGain', value: 15, dur: 900 }, color: '#b8a8ff', desc: 'The world goes quiet, and every lesson in it lands.' },
  // seasonal finds (only turn up while their season lasts, see data/seasons.ts) and the tonics brewed from them
  { id: 'sn_sapgold', name: 'Sapgold Bead', icon: '🟡', tier: 5, baseValue: 34, color: '#e8c24a', desc: 'A drop of gold gone hard, with something still moving slowly inside. Steeped, it hurries the hands.' },
  { id: 'sn_kilnglass', name: 'Kilnglass Shard', icon: '🔶', tier: 5, baseValue: 38, color: '#ff9a52', desc: "Dark glass from no glassblower's shop. Warm for weeks." },
  { id: 'sn_mistpearl', name: 'Mistpearl', icon: '⚪', tier: 5, baseValue: 40, color: '#d4e2ec', desc: 'Cloudy, and always slightly damp. Breathe on it and it breathes back.' },
  { id: 'sn_frostcap', name: 'Frostcap Bloom', icon: '❀', tier: 5, baseValue: 36, color: '#dff0ff', desc: 'White, brittle and perfectly still. It wilts in a warm hand.' },
  { id: 'pot_sn_sap', name: 'Sapwake Tonic', icon: '⚗', tier: 3, baseValue: 92, buff: { stat: 'gatherSpeed', value: 25, dur: 600 }, color: '#c8e060', desc: 'Your hands move like the season is short. It is.' },
  { id: 'pot_sn_kiln', name: 'Kilnheart Draught', icon: '⚗', tier: 3, baseValue: 105, buff: { stat: 'dmgPct', value: 12, dur: 600 }, color: '#ff8040', desc: 'A slow heat settles behind your ribs and stays there.' },
  { id: 'pot_sn_mist', name: 'Greyrun Veil', icon: '⚗', tier: 3, baseValue: 108, buff: { stat: 'ward', value: 14, dur: 600 }, color: '#b8ccd8', desc: 'Blows find you a half-step later than they meant to.' },
  { id: 'pot_sn_frost', name: 'Stillwhite Cordial', icon: '⚗', tier: 3, baseValue: 98, buff: { stat: 'regen', value: 22, dur: 600 }, color: '#e6f4ff', desc: 'Cold and clean. Wounds close as quietly as falling frost.' },
  // the Hollow Stair: splinters shed by slain wardens, and the sigils the Forge carves from them to open stranger descents
  { id: 'warden_shard', name: "Warden's Splinter", icon: '🦴', tier: 5, baseValue: 38, color: '#c9a0ff', desc: 'A sliver of something that was held together by spite. It still leans toward the dark. Smiths carve sigils from it.' },
  { id: 'sigil_gloam', name: 'Gloam Sigil', icon: '🔹', tier: 2, baseValue: 165, color: '#8f9cff', desc: 'Break it at the Hollow Stair to open the Gloamwell Deeps for one descent: creatures are a quarter hardier, but every chest holds two extra treasures and all loot is richer.' },
  { id: 'sigil_thorn', name: 'Thornwake Sigil', icon: '🔺', tier: 3, baseValue: 290, color: '#ff6a6a', desc: 'Break it at the Hollow Stair to open the Thornwake Barrow for one descent: wardens are far fiercer, but each leaves richer spoils and an extra treasure.' },
  { id: 'sigil_gilt', name: 'Gilded Sigil', icon: '🔶', tier: 4, baseValue: 380, color: '#ffd76e', desc: 'Break it at the Hollow Stair to open the Gilded Sepulchre for one descent: creatures strike a fifth harder, but drop twice the gold, and chests spill over with coin.' },
  // patron gatherings (Contracts 6.0): goods made to be given, prized by the hosts of their kind of gathering
  // old-realm ruins (game/ruins.ts): the rare find of a day's search among the broken pillars
  { id: 'ruin_relic', name: 'Graven Lintel-Shard', icon: '🏺', tier: 3, baseValue: 150, color: '#d6cdb8', desc: 'A carved fragment of a doorway, its script still sharp, in letters nobody writes now. Smiths set it into gloam sigils in place of warden splinters; alchemists steep its script into a draught.' },
  { id: 'gift_taper', name: 'Tallow Taper', icon: '🕯️', tier: 2, baseValue: 18, color: '#f0dca0', desc: 'A slow-burning taper rolled around a pine-pith wick. Hosts of lamp-lightings, vigils and dedications prize it above any other gift.' },
  { id: 'gift_pasty', name: 'Sharing Pasty', icon: '🥟', tier: 2, baseValue: 20, color: '#d8a868', desc: 'A long pasty of minnow and hearthroot, baked to be broken between neighbours. The best gift at any supper or feast.' },
  { id: 'gift_toastcup', name: 'Hammered Toast-Cup', icon: '🏺', tier: 2, baseValue: 42, color: '#e0a060', desc: 'A copper cup beaten thin, raised when a barrel is hooped or a bell is hung. Raising-hosts treasure them.' },
  // old-realm ruins, Landmarks 4: the lintel-shard's script, steeped out at the Alembic (game/ruinwalks.ts)
  { id: 'pot_graven', name: 'Gravenscript Draught', icon: '⚗', tier: 4, baseValue: 210, buff: { stat: 'xpGain', value: 10, dur: 1800 }, color: '#d6cdb8', desc: 'Bitter ink steeped from an old-realm lintel. For half an hour, every lesson reads like something carved.' },
  // Leatherwork (the Tannery, data/leather.ts): hides cured into leather, one tannage per zone's woods and wilds
  { id: 'leather_barktan', name: 'Barktan Leather', icon: '📜', tier: 1, baseValue: 16, color: '#a8784a', desc: 'Rough Hide soaked in a brew of pine bark until it stops smelling of its first owner. Mostly.' },
  { id: 'leather_miretan', name: 'Miretan Leather', icon: '📜', tier: 2, baseValue: 30, color: '#6e7a4a', desc: 'Cured in oak liquor and bitter mirewort. Supple, dark, and it sheds water like a toad.' },
  { id: 'leather_smoke', name: 'Smokecured Leather', icon: '📜', tier: 3, baseValue: 56, color: '#8a4a32', desc: 'Hung over smouldering ashwood with a fox pelt in the smoke. It stays warm, and it never quite stops smelling of the fire.' },
  { id: 'leather_rime', name: 'Rimecured Leather', icon: '📜', tier: 4, baseValue: 115, color: '#b8d0dc', desc: 'Glazed in the meltwater of a rime shard and pressed under ironbark. Pale, hard as a frozen pond, and light as cloth.' },
  // Homestead 3: the croft's beehive (homestead.ts) and what is made from it
  { id: 'honeycomb', name: 'Croft Honeycomb', icon: '🍯', tier: 2, baseValue: 14, color: '#f0b030', desc: 'A frame of comb, heavy and dripping. Tastes of whatever the garden grew that week.' },
  { id: 'beeswax', name: 'Beeswax', icon: '🕯', tier: 2, baseValue: 10, color: '#e8d27a', desc: 'Pale wax scraped from the comb. Alchemists melt it into salves that stay put on a wound.' },
  { id: 'food_honeycake', name: 'Honeycake', icon: '🍰', tier: 2, baseValue: 46, heal: 130, color: '#e0a848', desc: 'Moonbarley cake soaked in croft honey, sticky enough to hold a cloak shut. Restores health.' },
  // Homestead 4: the croft's hen coop (homestead.ts) and what is made from it
  { id: 'croft_egg', name: 'Croft Egg', icon: '🥚', tier: 1, baseValue: 8, color: '#f0e2c4', desc: 'Brown, speckled and still warm. It would like to be a cake, or at least a breakfast.' },
  { id: 'food_hearthbake', name: 'Hearthroot Bake', icon: '🥧', tier: 1, baseValue: 30, heal: 90, color: '#d8a05a', desc: 'Croft eggs beaten over sliced hearthroot and baked in the embers until the top cracks. Restores health.' },
  // Homestead 5: the coop's by-product (homestead.ts) and the draught steeped from it
  { id: 'hen_feather', name: 'Hen Feather', icon: '🕊️', tier: 1, baseValue: 5, color: '#c89868', desc: 'A speckled brown feather, light enough to float off your palm if you breathe out.' },
  { id: 'pot_featherlight', name: 'Featherlight Draught', icon: '⚗', tier: 2, baseValue: 48, buff: { stat: 'gatherSpeed', value: 20, dur: 600 }, color: '#e8d6b8', desc: 'Down steeped in mirewort water until it drifts off the spoon. For ten minutes your hands weigh nothing, and every harvest comes quicker.' },
  // Stonewright (data/stonewright.ts): raw stone from the crags, blocks dressed square, hones bound for an edge
  { id: 'st_fieldstone', name: 'Fieldstone', icon: '🌑', tier: 1, baseValue: 3, color: '#a8a08e', desc: 'A plain grey lump, lichen still on one side. Two dress into a block.' },
  { id: 'st_fenslate', name: 'Fenslate', icon: '🌑', tier: 2, baseValue: 9, color: '#5e6a6a', desc: 'Dark slate that splits in sheets along the grain. Dressed, it makes a block that rings.' },
  { id: 'blk_field', name: 'Fieldstone Block', icon: '🧱', tier: 1, baseValue: 9, color: '#b8b09c', desc: 'Fieldstone dressed square under the chisel. Heavy, honest and good for building.' },
  { id: 'blk_slate', name: 'Slate Block', icon: '🧱', tier: 2, baseValue: 24, color: '#6a7676', desc: 'A true-cut slab of fenslate. It rings when you set it down.' },
  { id: 'hone_field', name: 'Fieldstone Hone', icon: '🔪', tier: 1, baseValue: 18, edge: { value: 5, dur: 480 }, color: '#c8c0a8', desc: 'A palm-sized whetstone on a pine grip. A few strokes put an edge on any weapon: +5% damage for 8 minutes, twice that against elites and bosses.' },
  { id: 'hone_slate', name: 'Slate Hone', icon: '🔪', tier: 2, baseValue: 40, edge: { value: 7, dur: 480 }, color: '#7a8888', desc: 'Fine fenslate bedded in rough hide. It draws a razor edge: +7% damage for 8 minutes, twice that against elites and bosses.' },
  // Mending kits (docs/design/loops.md ML2): mend worn gear out in the wilds (game/repair.ts useKit); gold repair in town stays
  { id: 'kit_mend_1', name: 'Rivet Pouch', icon: '🧰', tier: 2, baseValue: 58, mend: { pct: 25, bestPct: 40, best: 'metal' }, color: '#a4a4ad', desc: 'Iron rivets, a little punch and a hide strap, all rolled in a pouch. Mends a quarter of every worn piece, two fifths of metal plate.' },
  { id: 'kit_mend_2', name: "Stitcher's Roll", icon: '🧰', tier: 2, baseValue: 52, mend: { pct: 25, bestPct: 40, best: 'leather' }, color: '#6e7a4a', desc: 'Waxed thread, an awl and offcuts of miretan. Mends a quarter of every worn piece, two fifths of leather.' },
  { id: 'kit_mend_3', name: 'Grit-and-Splint Kit', icon: '🧰', tier: 2, baseValue: 62, mend: { pct: 25, bestPct: 40, best: 'arms' }, color: '#7a8888', desc: 'A slate rubbing stone and oak splints with glue. Mends a quarter of every worn piece, two fifths of weapons and shields.' },
  // Monsters 7: the outer zones' own kinds (the Trophy Lodge carves the skins, the Alembic renders the scutes); kept
  // ahead of Monsters 6's goods, out of the realm's starting rolls (Sim NO_START_ROLL)
  { id: 'coil_skin', name: 'Siltcoil Skin', icon: '🐍', tier: 2, baseValue: 22, color: '#a8a058', desc: 'Banded olive and bile-yellow, and all in one piece. Dried, it grips like a hand that will not let go.' },
  { id: 'soot_scute', name: 'Sootshell Scute', icon: '🛡️', tier: 3, baseValue: 40, color: '#8a6a52', desc: 'A curved plate with a vent in it, still black with soot. Rendered down, it hardens skin like a shell.' },
  // Monsters 6: the Greenwood's nesting kinds (the Trophy Lodge carves the pinions, the Alembic steeps the silk)
  { id: 'kite_pinion', name: 'Kite Pinion', icon: '🦅', tier: 1, baseValue: 6, color: '#c98a4a', desc: 'A stiff flight feather, barred rust and cream. It still wants to be in the air.' },
  { id: 'weaver_silk', name: 'Mossweaver Silk', icon: '🕸️', tier: 1, baseValue: 8, color: '#e6e8d6', desc: 'A skein of grey-green silk, tacky until it is steeped. Holds a cut closed better than any bandage.' },
  { id: 'pot_webmend', name: 'Webmend Salve', icon: '⚗', tier: 1, baseValue: 30, buff: { stat: 'regen', value: 3, dur: 600 }, color: '#d8e0b8', desc: 'Mossweaver silk steeped with dawnpetal and smeared on thick. Small wounds knit while you fight.' },
  // Gathering 2: curios, the rare finds of each kind of node (data/lore.ts). Set on the curio shelf under the croft's
  // trophy wall, sold to the collector at General Goods, or traded on the order book. Never an ingredient.
  { id: 'cur_sapbeetle', name: 'Sapbound Beetle', icon: '🐞', tier: 1, baseValue: 24, color: '#e8a838', desc: 'An amber bead gone hard as glass, a small green beetle asleep inside. It has been asleep since long before the town.' },
  { id: 'cur_gall', name: 'Whispering Gall', icon: '🥜', tier: 2, baseValue: 48, color: '#c09a62', desc: 'A papery thing, round as a marble, with a tiny door in its side. Hold it to your ear and the wind inside it talks.' },
  { id: 'cur_glowring', name: 'Glowring Heartwood', icon: '⭕', tier: 3, baseValue: 90, color: '#ff9a4a', desc: 'A slice of very old heartwood. One growth ring, the year of some great fire, still glows like a banked coal.' },
  { id: 'cur_bellnut', name: 'Ironbark Bellnut', icon: '🔔', tier: 4, baseValue: 170, color: '#9aa4b8', desc: 'A nut in a shell no hammer has ever opened. Flick it and it rings for a full minute.' },
  { id: 'cur_coin', name: 'Veingrown Coin', icon: '🟢', tier: 1, baseValue: 24, color: '#5ab08a', desc: 'An old coin with a crust of stone grown round its rim. The face on it belongs to no ruler anyone remembers.' },
  { id: 'cur_lodestone', name: 'Northseeking Knuckle', icon: '🧲', tier: 2, baseValue: 48, color: '#7a7a8a', desc: 'A dark knuckle of stone that rolls, slowly and stubbornly, to face the north. Pins and nails cling to it like fur.' },
  { id: 'cur_geode', name: 'Bluehollow Geode', icon: '🔮', tier: 3, baseValue: 90, color: '#4a7aff', desc: 'A plain grey stone, split open: inside, a cave of blue crystal that hums when the room is quiet.' },
  { id: 'cur_skyglass', name: 'Skyglass Tear', icon: '💧', tier: 4, baseValue: 170, color: '#e0d8ff', desc: 'A droplet of glass that nobody blew. Look through it and the stars are in the wrong places.' },
  { id: 'cur_holestone', name: 'Holed Riverstone', icon: '🔘', tier: 1, baseValue: 24, color: '#a8c4cc', desc: 'A smooth pebble with a hole worn straight through. Look through it at the world and the world looks back.' },
  { id: 'cur_lure', name: "Grandsire's Lure", icon: '🎣', tier: 2, baseValue: 48, color: '#d86a4a', desc: 'A hand-carved wooden lure, its paint all but gone, still on a scrap of old line. Whoever made it had patience to spare.' },
  { id: 'cur_signet', name: 'Drowned Signet', icon: '💍', tier: 3, baseValue: 90, color: '#e0c050', desc: 'A heavy gold ring, its seal worn smooth. Whoever it once spoke for has been silent a long while.' },
  { id: 'cur_lanternscale', name: 'Lanternfin Scale', icon: '🏮', tier: 4, baseValue: 170, color: '#7ff0e0', desc: 'A single scale as broad as a palm. Weeks later, it still lights a dark room.' },
  { id: 'cur_twinbloom', name: 'Twinbloom Dawnpetal', icon: '🌻', tier: 1, baseValue: 24, color: '#ffd84a', desc: 'Two heads on one stem, one opening at dawn and the other at dusk. Pressed, both stay open.' },
  { id: 'cur_mireshell', name: 'Spiral Mireshell', icon: '🐌', tier: 2, baseValue: 48, color: '#8ac07a', desc: 'A snail shell no bigger than a fingernail, wound three times tighter than any snail should manage.' },
  { id: 'cur_smoulderdown', name: 'Smoulderdown Seedhead', icon: '🎇', tier: 3, baseValue: 90, color: '#ff6a3a', desc: 'A seedhead that never stopped smouldering. It is warm in the hand and has not burnt anything yet.' },
  { id: 'cur_glassbell', name: 'Glass Rimebell', icon: '🎐', tier: 4, baseValue: 170, color: '#bcd8ff', desc: 'A flower frozen through and never thawed. Tap it with a fingernail and it rings a clear, cold note.' },
  // Gathering 3: the curios of the rows and the warrens (data/lore.ts FIELD_LORES)
  { id: 'cur_rootdoll', name: 'Rootling Doll', icon: '🧸', tier: 1, baseValue: 24, color: '#d0704a', desc: 'A root that grew into the shape of a little person, arms folded. Left on the sill, it is said to bring a good year.' },
  { id: 'cur_silverear', name: 'Silver Ear', icon: '🌾', tier: 2, baseValue: 48, color: '#dcdcec', desc: 'An ear of grain whose every kernel came up silver. It rattles like coins and shines brightest at new moon.' },
  { id: 'cur_warmpod', name: 'Hearthwarm Pod', icon: '🌶️', tier: 3, baseValue: 90, color: '#ff5a2a', desc: 'A dry red pod that has never cooled. Kept in a pocket through winter, it keeps the hand that holds it warm.' },
  { id: 'cur_iceheart', name: 'Iceheart Gourd', icon: '🧊', tier: 4, baseValue: 170, color: '#9ee0ff', desc: 'A gourd no bigger than a fist, clear as ice right through. Something small and blue turns slowly at its heart.' },
  { id: 'cur_quillcrown', name: 'Quill Crown', icon: '👑', tier: 1, baseValue: 24, color: '#c8a86a', desc: 'Quills woven into a tiny crown, far too neat for any paw. Nobody knows who makes them.' },
  { id: 'cur_volehoard', name: "Mirevole's Hoard", icon: '👝', tier: 2, baseValue: 48, color: '#b0a060', desc: 'A moss pouch stuffed with treasures: a button, two bright beads, a bent nail and a tooth of something big.' },
  { id: 'cur_cinderwhisker', name: 'Cinder Whisker', icon: '🔥', tier: 3, baseValue: 90, color: '#ff8a3a', desc: 'A single whisker that still glows at the tip. Lay it on kindling and it will not light it: it only watches.' },
  { id: 'cur_rimeegg', name: 'Rime Egg', icon: '🥚', tier: 4, baseValue: 170, color: '#e8f4ff', desc: 'An egg turned wholly to frost and never hatched. Hold it to the light and a feathered shadow stirs inside.' },
];

/**
 * ML3 Undercroft cuttings: the cuttings deep Hollow Stair wardens let fall, the crops a shaded croft bed grows from them
 * and what the Alembic and the Hearth make of those. At the end of MATERIALS since slice 2: adventurers find, raise,
 * brew and trade them (game/cuttings.ts).
 */
export const UNDERCROFT_MATS: MaterialDef[] = [
  { id: 'seed_undercap', name: 'Undercap Spore Cutting', icon: '🍄', tier: 3, baseValue: 60, color: '#b8a0d8', desc: 'A wedge of pale gill that wilts at the sight of a window. Needs a shaded bed at the croft and Cultivation 25.' },
  { id: 'seed_gloomroot', name: 'Gloomroot Cutting', icon: '🌱', tier: 4, baseValue: 110, color: '#5a7a9a', desc: 'A knuckle of root that shrinks from the sun. Needs a shaded bed at the croft and Cultivation 40.' },
  { id: 'crop_undercap', name: 'Undercap', icon: '🍄', tier: 3, baseValue: 48, color: '#c8b0e8', desc: 'A violet mushroom that glows faintly when it is cut. Alchemists steep it for those going back down.' },
  { id: 'crop_gloomroot', name: 'Gloomroot', icon: '🥔', tier: 4, baseValue: 82, color: '#4a6a8a', desc: 'A blue-black tuber that gives off a little light of its own. It keeps a stew warm for a whole floor.' },
  { id: 'pot_undercap', name: 'Undercroft Tonic', icon: '⚗', tier: 4, baseValue: 230, buff: { stat: 'ward', value: 16, dur: 900 }, color: '#b090e0', desc: 'Undercap steeped with rimebell until it glows in the flask. For a quarter hour, the dark seems to flinch first.' },
  { id: 'food_lanternstew', name: 'Lantern Stew', icon: '🍲', tier: 4, baseValue: 300, heal: 620, color: '#6a9ac8', desc: 'Gloomroot and glowfin in one pot: it lights the bowl from inside. Restores a great deal of health.' },
];

MATERIALS.push(...UNDERCROFT_MATS);

/** Kilncraft (data/kiln.ts, docs/design/skills-next.md §3.3): two clays and the ware fired from them. */
export const KILN_MATS: MaterialDef[] = [
  { id: 'clay_red', name: 'Red Clay', icon: '🟥', tier: 1, baseValue: 2, color: '#b0563a', desc: 'Heavy and wet, with a thumbprint already in it. It remembers whatever you press on it.' },
  { id: 'clay_blue', name: 'Blue Clay', icon: '🟦', tier: 2, baseValue: 8, color: '#6a86a0', desc: 'Dense, cold and blue as a bruise, without a grain of grit in it. It stands a fire that red clay will not.' },
  { id: 'ware_flask', name: 'Clay Flask', icon: '🍶', tier: 1, baseValue: 6, color: '#c4683f', desc: 'Thin-walled, fired to cherry, with a rag for a stopper. It loses nothing a tin pot would drink.' },
  { id: 'ware_crock', name: 'Hearth Crock', icon: '🏺', tier: 1, baseValue: 7, color: '#a85a34', desc: 'A squat pot with a heavy lid. What goes in stays in, steam and all.' },
  { id: 'ware_crucible', name: 'Red Crucible', icon: '⚱️', tier: 1, baseValue: 7, color: '#d07038', desc: 'Rings when you flick it. It holds the last of the metal that a ladle would leave behind.' },
  { id: 'ware_flask_glazed', name: 'Glazed Flask', icon: '🍶', tier: 2, baseValue: 22, color: '#7fb0a8', desc: 'Pine resin burnt to glass over blue clay. Nothing gets out, not even the smell.' },
  { id: 'ware_crucible_blue', name: 'Blue Crucible', icon: '⚱️', tier: 2, baseValue: 21, color: '#6f8fb0', desc: 'Fired to straw, where red clay would slump. Iron runs out of it clean and leaves nothing on the wall.' },
];
/** The gathering aims' goods (data/aims.ts, §4), then what is made of them (ticket 1.1 adds the other three, in the plan's order). */
export const AIM_MATS: MaterialDef[] = [
  { id: 'fish_perch', name: 'Raw Silt Perch', icon: '🐠', tier: 1, baseValue: 6, color: '#b8a860', desc: 'Barred, bony and unimpressed. Better for a hot pan.' },
  { id: 'fish_bream', name: 'Raw Fen Bream', icon: '🐟', tier: 2, baseValue: 13, color: '#8a9a70', desc: 'Broad as a plate and about as clever. It bakes well, which is the kindest thing anyone says of it.' },
  { id: 'resin_pine', name: 'Pine Resin', icon: '🟠', tier: 1, baseValue: 7, color: '#e0982e', desc: 'Bled slowly from a cut in the bark. It glues, it glazes, and it never quite leaves your hands.' },
  { id: 'log_pitch', name: 'Pitchwood', icon: '🌲', tier: 1, baseValue: 11, color: '#7a4a22', desc: 'Heartwood, dark and heavy with pitch. It burns low, long and stubborn.' },
  { id: 'bark_oak', name: 'Oak Bark', icon: '🍂', tier: 2, baseValue: 14, color: '#7a5030', desc: 'Stripped in long curls, bitter enough to pucker leather. Tanners ask for it by the armful.' },
  { id: 'burl_oak', name: 'Oak Burl', icon: '🌰', tier: 2, baseValue: 20, color: '#9a6a3a', desc: 'A knot the tree grew around some old hurt. The grain runs every way at once and will not split.' },
  { id: 'food_perch', name: 'Pan-Fried Perch', icon: '🍳', tier: 1, baseValue: 11, heal: 45, color: '#d8b060', desc: 'Crisp at the edges, sweet in the middle, and gone in four bites. Restores a little health.' },
  { id: 'food_bream', name: 'Fen Bream, Baked', icon: '🐟', tier: 2, baseValue: 22, heal: 100, color: '#c89858', desc: 'Baked whole on a hot stone with its own fat for sauce. Restores health.' },
  { id: 'kit_mend_0', name: 'Pitch-and-Cord Wrap', icon: '🧰', tier: 1, baseValue: 38, mend: { pct: 15, bestPct: 25, best: 'arms' }, color: '#a87a40', desc: 'Cord, hide and warm resin, wound tight. Mends a seventh of every worn piece, a quarter of weapons and shields.' },
  { id: 'hone_burl', name: 'Burl-Set Hone', icon: '🔪', tier: 3, baseValue: 52, edge: { value: 8, dur: 480 }, color: '#8a6a4a', desc: 'Slate bedded in a burl that fits the palm. It draws an edge that sings: +8% damage for 8 minutes, twice that against elites and bosses.' },
];
/** Kilncraft's second helping (§6), after the first's: the ware, the two fish that want a sinker, the dishes. */
export const MORE_MATS: readonly MaterialDef[] = whenMore([
  { id: 'ware_sinker', name: 'Clay Sinker', icon: '🔴', tier: 1, baseValue: 6, color: '#b8694a', desc: 'A fat red bead with a hole through the middle. It takes a line down to where the slow fish lie, and one catch in ten it stays there.' },
  { id: 'ware_seedpot', name: 'Seedpot', icon: '🌱', tier: 1, baseValue: 10, color: '#b9623c', desc: 'A thimble of a pot, fired thin so that roots can break it. What is sown in one on the Tilled Field comes up as if it had been planted days ago.' },
  { id: 'ware_crock_stone', name: 'Stone Crock', icon: '🏺', tier: 2, baseValue: 24, color: '#7c8c9c', desc: 'Blue clay fired until it forgets it was ever mud. It will sit in the coals from one bell to the next and never sweat a drop.' },
  { id: 'fish_eel', name: 'Raw Bank Eel', icon: '🐍', tier: 1, baseValue: 10, color: '#5a6048', desc: 'All muscle and no manners. It wants a slow pot and a good deal of patience.' },
  { id: 'fish_barbel', name: 'Raw Whiskered Barbel', icon: '🐡', tier: 2, baseValue: 20, color: '#a88a58', desc: 'Four whiskers and a bad temper. Salt it and give it to the coals.' },
  { id: 'food_barbel', name: 'Barbel on the Coals', icon: '🍖', tier: 2, baseValue: 32, heal: 140, color: '#c8904a', desc: 'Split, salted, and laid straight on the embers. Mind the bones: it did not go quietly. Restores health.' },
  { id: 'food_eelcrock', name: 'Slow Eel and Hearthroot', icon: '🥘', tier: 1, baseValue: 22, heal: 110, color: '#8a5a34', desc: 'Left so long by the fire that neither remembers which was the fish. Restores health.' },
  { id: 'food_breamcrock', name: 'Bream under Barley', icon: '🍛', tier: 2, baseValue: 60, heal: 190, color: '#d0b070', desc: 'Whole bream buried in moonbarley and baked until the grain has drunk the river. Restores a lot of health.' },
]);
MATERIALS.push(...whenKiln([...KILN_MATS, ...AIM_MATS]), ...MORE_MATS, ...BOOK_MATS);

export const MAT: Record<string, MaterialDef> = Object.fromEntries(MATERIALS.map((m) => [m.id, m]));

/** A timed boon that is not drunk from the bags (it rides in PlayerState.tonics like a tonic; see game/ruins.ts). */
export interface BoonDef {
  id: string;
  name: string;
  icon: string;
  color: string;
  buff: { stat: BuffStat; value: number; dur: number };
}
export const BOONS: Record<string, BoonDef> = {
  // the standing stones' gift on a full-moon night (world seconds)
  boon_moonvigil: { id: 'boon_moonvigil', name: 'Moonlit Vigil', icon: '🌕', color: '#cfe6ff', buff: { stat: 'xpGain', value: 20, dur: 1800 } },
  // a stone laid on the Wayfarer's Cairn (places.ts), once a realm day
  boon_cairn: { id: 'boon_cairn', name: 'Safe Road', icon: '🥾', color: '#d8cfb0', buff: { stat: 'armorPct', value: 10, dur: 1200 } },
  // the Drowned Shrine's bell (places.ts), rung once a realm day once the shrine is cleared
  boon_keeper: { id: 'boon_keeper', name: "Keeper's Blessing", icon: '🔔', color: '#9fd0c8', buff: { stat: 'gatherSpeed', value: 12, dur: 1200 } },
  // warmth from the Banked Forge's embers (places.ts), once a realm day
  boon_forge: { id: 'boon_forge', name: 'Forgewarmth', icon: '🔥', color: '#ffb070', buff: { stat: 'dmgPct', value: 6, dur: 1200 } },
  // Homefire: a rest by your own hearth at Thistledown Croft (homestead.ts), once a realm day; grows with the homestead
  boon_home1: { id: 'boon_home1', name: 'Homefire', icon: '🏡', color: '#ffc890', buff: { stat: 'xpGain', value: 5, dur: 1800 } },
  boon_home2: { id: 'boon_home2', name: 'Homefire', icon: '🏡', color: '#ffc890', buff: { stat: 'xpGain', value: 8, dur: 2400 } },
  boon_home3: { id: 'boon_home3', name: 'Homefire', icon: '🏡', color: '#ffc890', buff: { stat: 'xpGain', value: 12, dur: 3600 } },
  // First hours 4 (places.ts): the Old Beacon tended once a realm day once it is lit again
  boon_beacon: { id: 'boon_beacon', name: 'Beaconwatch', icon: '🔥', color: '#ffb060', buff: { stat: 'ward', value: 8, dur: 1200 } },
  // the Banked Forge's embers in the Cinderwane, when the old fires under the hills breathe
  boon_forge_cw: { id: 'boon_forge_cw', name: 'Roaring Forgewarmth', icon: '🔥', color: '#ff9a52', buff: { stat: 'dmgPct', value: 10, dur: 1200 } },
  // the Windharp's song, once a realm day once restrung: each season plays its own tune
  boon_harp_sap: { id: 'boon_harp_sap', name: 'Sapwake Air', icon: '🎐', color: '#8fdc6a', buff: { stat: 'gatherSpeed', value: 10, dur: 1200 } },
  boon_harp_cinder: { id: 'boon_harp_cinder', name: 'Cinderwane Drone', icon: '🎐', color: '#ff8a4a', buff: { stat: 'dmgPct', value: 6, dur: 1200 } },
  boon_harp_grey: { id: 'boon_harp_grey', name: 'Greyrun Lament', icon: '🎐', color: '#a8c4d8', buff: { stat: 'xpGain', value: 10, dur: 1200 } },
  boon_harp_still: { id: 'boon_harp_still', name: 'Stillwhite Hush', icon: '🎐', color: '#cfe8ff', buff: { stat: 'armorPct', value: 12, dur: 1200 } },
  // a landmark's omen (places.ts), read once the rift or the colossus near it has passed; stronger if you helped beat it
  // the Stilt Lantern (places.ts, First hours 5): its wick trimmed once a realm day
  boon_lantern: { id: 'boon_lantern', name: "Lampwright's Path", icon: '🏮', color: '#c8e08a', buff: { stat: 'xpGain', value: 8, dur: 1200 } },
  // the first lands (firstlands.ts): a load left at the gauge (GAUGE_LOADS sets how long), three clean swings at the sack
  boon_lightload: { id: 'boon_lightload', name: 'Light Load', icon: '🎒', color: '#d8b888', buff: { stat: 'moveSpeed', value: 8, dur: 900 } },
  boon_lightfeet: { id: 'boon_lightfeet', name: 'Light Feet', icon: '🥾', color: '#cfe0f0', buff: { stat: 'evasion', value: 4, dur: 600 } },
  boon_omen: { id: 'boon_omen', name: 'Heeded Omen', icon: '🕯', color: '#d8b0ff', buff: { stat: 'ward', value: 6, dur: 900 } },
  boon_omen_kept: { id: 'boon_omen_kept', name: 'Kept Watch', icon: '🕯', color: '#ffd890', buff: { stat: 'xpGain', value: 15, dur: 1800 } },
  // a bowl from the common pot at the Hearth, once a realm day (docs/design/town/people.md §6)
  boon_commonpot: { id: 'boon_commonpot', name: 'Common Pot', icon: '🍲', color: '#e8b070', buff: { stat: 'regen', value: 3, dur: 1200 } },
};
/** What an active tonic entry is: a drunk material or a boon. */
export const tonicDef = (id: string): { name: string; icon: string; color: string; buff?: { stat: BuffStat; value: number; dur: number } } | undefined => MAT[id] ?? BOONS[id];

export const TIER_NAMES = ['', 'Copper', 'Iron', 'Cobalt', 'Starmetal'];
export const WOOD_TIER_NAMES = ['', 'Pine', 'Oak', 'Ashwood', 'Ironbark'];
/** Leather gear goes by its tannage (the Tannery's four leathers). */
export const LEATHER_TIER_NAMES = ['', 'Barktan', 'Miretan', 'Smokecured', 'Rimecured'];

/** Gear base types. Item level determines numbers, tier determines materials. */
export interface BaseDef {
  id: string;
  slot: Slot;
  weapon?: WeaponKind;
  name: string; // e.g. "Sword"
  icon: string;
  /** As MaterialDef.look. */
  look?: string;
  wood?: boolean; // crafted with woodcraft instead of smithing
  /** Stitched at the Tannery (leatherwork): never dropped by monsters, always carries its cut's grain. */
  leather?: boolean;
  /** Relative stat weight. */
  dmg?: number;
  armor?: number;
  hp?: number;
  speed?: number; // attack interval seconds (weapons)
  range?: number; // tiles (weapons)
}

export const BASES: BaseDef[] = [
  { id: 'sword', slot: 'weapon', weapon: 'sword', name: 'Sword', icon: '🗡', dmg: 1.0, speed: 0.9, range: 1.3 },
  { id: 'axe', slot: 'weapon', weapon: 'sword', name: 'Greataxe', icon: '🪓', dmg: 1.45, speed: 1.3, range: 1.4 },
  { id: 'bow', slot: 'weapon', weapon: 'bow', name: 'Bow', icon: '🏹', wood: true, dmg: 0.85, speed: 1.0, range: 6 },
  { id: 'staff', slot: 'weapon', weapon: 'staff', name: 'Staff', icon: '🔮', wood: true, dmg: 1.2, speed: 1.25, range: 5 },
  { id: 'shield', slot: 'offhand', name: 'Shield', icon: '🛡', wood: true, armor: 1.4, hp: 0.4 },
  { id: 'helm', slot: 'head', name: 'Helm', icon: '⛑', armor: 0.8, hp: 0.6 },
  { id: 'cuirass', slot: 'chest', name: 'Cuirass', icon: '🦺', armor: 1.5, hp: 1.0 },
  { id: 'greaves', slot: 'legs', name: 'Greaves', icon: '👖', armor: 1.1, hp: 0.7 },
  { id: 'gauntlets', slot: 'hands', name: 'Gauntlets', icon: '🧤', armor: 0.6, hp: 0.3, dmg: 0.1 },
  { id: 'boots', slot: 'feet', name: 'Boots', icon: '👢', armor: 0.6, hp: 0.3 },
  { id: 'ring', slot: 'ring', name: 'Ring', icon: '💍', hp: 0.2 },
  { id: 'amulet', slot: 'amulet', name: 'Amulet', icon: '📿', hp: 0.3 },
  // Leatherwork (the Tannery): light pieces, about half a smith's armour, each with its cut's grain (data/leather.ts)
  { id: 'lth_hood', slot: 'head', name: 'Hood', icon: '🧢', leather: true, armor: 0.45, hp: 0.5 },
  { id: 'lth_jerkin', slot: 'chest', name: 'Jerkin', icon: '🧥', leather: true, armor: 0.85, hp: 0.9 },
  { id: 'lth_gloves', slot: 'hands', name: 'Gloves', icon: '🧤', leather: true, armor: 0.35, hp: 0.3 },
  { id: 'lth_boots', slot: 'feet', name: 'Treads', icon: '🥾', leather: true, armor: 0.35, hp: 0.3 },
];
/** The bases monsters drop (leather is only ever stitched; the same list, order and weights as before it came). */
export const DROP_BASES: BaseDef[] = BASES.filter((b) => !b.leather);
export const BASE: Record<string, BaseDef> = Object.fromEntries(BASES.map((b) => [b.id, b]));

export type Rarity = 0 | 1 | 2 | 3 | 4 | 5;
export const RARITY_NAMES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'];
export const RARITY_COLORS = ['#c8c8c8', '#5fd35f', '#4da3ff', '#b560ff', '#ff9f1a', '#ff3d6e'];
export const RARITY_AFFIXES: [number, number][] = [
  [0, 0],
  [1, 1],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
];

export type StatId =
  | 'dmgFlat'
  | 'dmgPct'
  | 'hp'
  | 'armor'
  | 'atkSpeed'
  | 'crit'
  | 'critDmg'
  | 'lifeOnHit'
  | 'moveSpeed'
  | 'regen'
  | 'goldFind'
  | 'magicFind'
  | 'xpGain'
  | 'gatherSpeed'
  | 'gatherYield'
  | 'craftSave'
  | 'evasion';

export interface AffixDef {
  stat: StatId;
  name: string; // display template, {v}
  /** value per item level (roughly) */
  perIlvl: number;
  base: number;
  slots?: Slot[]; // allowed slots; undefined = all
  pct?: boolean;
  cap?: number;
}

export const AFFIXES: AffixDef[] = [
  { stat: 'dmgFlat', name: '+{v} Damage', base: 2, perIlvl: 0.55, slots: ['weapon', 'hands', 'ring', 'amulet'] },
  { stat: 'dmgPct', name: '+{v}% Damage', base: 4, perIlvl: 0.25, pct: true, slots: ['weapon', 'ring', 'amulet', 'hands'], cap: 60 },
  { stat: 'hp', name: '+{v} Max Health', base: 8, perIlvl: 2.2 },
  { stat: 'armor', name: '+{v} Armor', base: 3, perIlvl: 0.9, slots: ['offhand', 'head', 'chest', 'legs', 'hands', 'feet'] },
  { stat: 'atkSpeed', name: '+{v}% Attack Speed', base: 3, perIlvl: 0.1, pct: true, slots: ['weapon', 'hands', 'ring'], cap: 25 },
  { stat: 'crit', name: '+{v}% Critical Chance', base: 2, perIlvl: 0.08, pct: true, slots: ['weapon', 'ring', 'amulet', 'head'], cap: 15 },
  { stat: 'critDmg', name: '+{v}% Critical Damage', base: 10, perIlvl: 0.4, pct: true, slots: ['weapon', 'amulet', 'hands'], cap: 80 },
  { stat: 'lifeOnHit', name: '+{v} Life per Hit', base: 1, perIlvl: 0.18, slots: ['weapon', 'ring', 'hands'] },
  { stat: 'moveSpeed', name: '+{v}% Movement Speed', base: 3, perIlvl: 0.08, pct: true, slots: ['feet', 'amulet'], cap: 20 },
  { stat: 'regen', name: '+{v} Health per Second', base: 0.5, perIlvl: 0.09, slots: ['chest', 'head', 'amulet', 'ring', 'legs'] },
  { stat: 'goldFind', name: '+{v}% Gold Found', base: 5, perIlvl: 0.25, pct: true, slots: ['ring', 'amulet', 'head', 'hands'], cap: 60 },
  { stat: 'magicFind', name: '+{v}% Item Rarity', base: 4, perIlvl: 0.2, pct: true, slots: ['ring', 'amulet', 'head', 'feet'], cap: 50 },
  { stat: 'xpGain', name: '+{v}% Experience', base: 3, perIlvl: 0.1, pct: true, slots: ['amulet', 'ring', 'head'], cap: 25 },
  { stat: 'gatherSpeed', name: '+{v}% Gathering Speed', base: 4, perIlvl: 0.15, pct: true, slots: ['hands', 'feet', 'chest', 'ring', 'weapon'], cap: 40 },
  { stat: 'gatherYield', name: '+{v}% Chance of Double Harvest', base: 3, perIlvl: 0.12, pct: true, slots: ['hands', 'amulet', 'legs', 'ring'], cap: 35 },
  { stat: 'craftSave', name: '+{v}% Chance to Save Materials', base: 3, perIlvl: 0.1, pct: true, slots: ['hands', 'chest', 'amulet'], cap: 30 },
  // a chance to slip a blow entirely: only ever a leather jerkin's grain (Tannery), never rolled or inscribed
  { stat: 'evasion', name: '+{v}% Evasion', base: 2, perIlvl: 0.1, pct: true, slots: [], cap: 12 },
];
/** The most of the blows anyone can slip, whatever they wear (percent). */
export const EVASION_CAP = 30;

export interface Affix {
  stat: StatId;
  value: number;
}

export interface Item {
  uid: string;
  base: string;
  tier: number; // material tier 1..4 (0 for jewelry)
  ilvl: number;
  rarity: Rarity;
  affixes: Affix[];
  /** Implicit stats from the base. */
  dmg: number;
  armor: number;
  hp: number;
  name: string;
  crafter?: string;
  /** Current durability; missing = full (see game/repair.ts). 0 = Broken (no stats). */
  dur?: number;
  /** Hand-made unique (see data/uniques.ts). Rarity stays Legendary internally. */
  uniqueId?: string;
  /** Set piece (see data/uniques.ts). */
  setId?: string;
  /** A carved talisman's trophy virtue (data/talismans.ts): the affix stat it always carries. */
  virtue?: StatId;
  /** Times a talisman's virtue was re-carved at the Lodge with a trophy (talismanry.ts recarve; capped). */
  recarves?: number;
  /** A leather piece's grain (data/leather.ts): the affix stat its cut always carries. */
  grain?: StatId;
}

/** A single inventory slot: either a stack of materials or a unique item. */
/** `pouch`: a part or a find in the belt pouch, behind the last bag slot, taking none (game/inventory.ts). */
export type InvEntry = { kind: 'mat'; id: string; qty: number; pouch?: 1 } | { kind: 'item'; item: Item };

export interface GatherNodeDef {
  id: string;
  skill: SkillId;
  name: string;
  level: number;
  tier: number;
  yields: string;
  xp: number;
  time: number; // seconds per action
  charges: [number, number];
  respawn: number;
}

export const NODE_DEFS: GatherNodeDef[] = [
  { id: 'tree_pine', skill: 'logging', name: 'Pine Tree', level: 1, tier: 1, yields: 'log_pine', xp: 12, time: 2.6, charges: [3, 6], respawn: 25 },
  { id: 'tree_oak', skill: 'logging', name: 'Oak Tree', level: 15, tier: 2, yields: 'log_oak', xp: 32, time: 3.0, charges: [3, 6], respawn: 35 },
  { id: 'tree_ash', skill: 'logging', name: 'Ashwood Tree', level: 30, tier: 3, yields: 'log_ash', xp: 70, time: 3.4, charges: [3, 5], respawn: 45 },
  { id: 'tree_iron', skill: 'logging', name: 'Ironbark Tree', level: 45, tier: 4, yields: 'log_iron', xp: 140, time: 3.8, charges: [2, 5], respawn: 60 },
  { id: 'rock_copper', skill: 'mining', name: 'Copper Vein', level: 1, tier: 1, yields: 'ore_copper', xp: 14, time: 2.8, charges: [2, 5], respawn: 30 },
  { id: 'rock_iron', skill: 'mining', name: 'Iron Vein', level: 15, tier: 2, yields: 'ore_iron', xp: 36, time: 3.2, charges: [2, 5], respawn: 40 },
  { id: 'rock_cobalt', skill: 'mining', name: 'Cobalt Vein', level: 30, tier: 3, yields: 'ore_cobalt', xp: 78, time: 3.6, charges: [2, 4], respawn: 55 },
  { id: 'rock_star', skill: 'mining', name: 'Starmetal Vein', level: 45, tier: 4, yields: 'ore_star', xp: 155, time: 4.0, charges: [2, 4], respawn: 75 },
  { id: 'fish_minnow', skill: 'fishing', name: 'Shallows', level: 1, tier: 1, yields: 'fish_minnow', xp: 10, time: 2.4, charges: [5, 9], respawn: 20 },
  { id: 'fish_trout', skill: 'fishing', name: 'Trout Run', level: 15, tier: 2, yields: 'fish_trout', xp: 28, time: 2.8, charges: [5, 9], respawn: 25 },
  { id: 'fish_pike', skill: 'fishing', name: 'Deep Pool', level: 30, tier: 3, yields: 'fish_pike', xp: 62, time: 3.2, charges: [4, 8], respawn: 30 },
  { id: 'fish_glow', skill: 'fishing', name: 'Glimmering Water', level: 45, tier: 4, yields: 'fish_glow', xp: 128, time: 3.6, charges: [4, 7], respawn: 40 },
  { id: 'herb_dawnpetal', skill: 'herbalism', name: 'Dawnpetal Patch', level: 1, tier: 1, yields: 'herb_dawnpetal', xp: 12, time: 2.4, charges: [3, 6], respawn: 30 },
  { id: 'herb_mirewort', skill: 'herbalism', name: 'Mirewort Clump', level: 15, tier: 2, yields: 'herb_mirewort', xp: 33, time: 2.8, charges: [3, 6], respawn: 40 },
  { id: 'herb_emberthistle', skill: 'herbalism', name: 'Emberthistle', level: 30, tier: 3, yields: 'herb_emberthistle', xp: 72, time: 3.2, charges: [3, 5], respawn: 50 },
  { id: 'herb_rimebell', skill: 'herbalism', name: 'Rimebell Cluster', level: 45, tier: 4, yields: 'herb_rimebell', xp: 145, time: 3.6, charges: [2, 5], respawn: 65 },
  // Stonewright: crags, cut with the skill itself (placed last in world gen, on their own stream)
  { id: 'crag_field', skill: 'stonewright', name: 'Fieldstone Crag', level: 1, tier: 1, yields: 'st_fieldstone', xp: 14, time: 2.8, charges: [3, 6], respawn: 30 },
  { id: 'crag_slate', skill: 'stonewright', name: 'Fenslate Crag', level: 15, tier: 2, yields: 'st_fenslate', xp: 36, time: 3.2, charges: [3, 6], respawn: 40 },
];
export const NODE_DEF: Record<string, GatherNodeDef> = Object.fromEntries(NODE_DEFS.map((n) => [n.id, n]));
