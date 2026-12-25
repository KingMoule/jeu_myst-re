import { KILN_OPEN, whenKiln, whenMore } from './kilnopen';
import { SKILL_BY_ID, type SkillId } from './skills';
import { TALISMANS } from './talismans';
import { BOOK_RECIPES, BOOK_TALISMANS } from './itembook';
import { STONE_TIERS } from './stonewright';
import { CURE_YIELD, LEATHER_PATTERNS, LEATHER_TIERS, PACKS, curingXp } from './leather';

export type StationId = 'forge' | 'hearth' | 'workbench' | 'alembic' | 'lodge' | 'tannery' | 'yard' | 'kiln';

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
  /** A pack sewn onto the player's own (Tannery): their bags become this many slots. Adventurers never sew one. */
  outBags?: number;
  name: string;
  /** A patron's trade secret (contracts.ts): only those Trusted by this patron (patron id) may use it. */
  patron?: string;
  /** Taught by finishing this quest (quest id): the player's alone, in QUEST_RECIPES, never an adventurer's. */
  quest?: string;
}

export const STATION_NAMES: Record<StationId, string> = { forge: 'Forge', hearth: 'Hearth', workbench: 'Workbench', alembic: 'Alembic', lodge: 'Trophy Lodge', tannery: 'Tannery', yard: "Mason's Yard", kiln: 'Kiln' };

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
// Alchemy: herbs into healing draughts and timed tonics.
const BREWS: { t: number; lvl: number; herb: string; heal: string; tonic: string; extra: { id: string; qty: number } }[] = [
  { t: 1, lvl: 1, herb: 'herb_dawnpetal', heal: 'pot_heal_1', tonic: 'pot_swift', extra: { id: 'log_pine', qty: 1 } },
  { t: 2, lvl: 15, herb: 'herb_mirewort', heal: 'pot_heal_2', tonic: 'pot_bark', extra: { id: 'hide', qty: 1 } },
  { t: 3, lvl: 30, herb: 'herb_emberthistle', heal: 'pot_heal_3', tonic: 'pot_wrath', extra: { id: 'cinder', qty: 1 } },
  { t: 4, lvl: 45, herb: 'herb_rimebell', heal: 'pot_heal_4', tonic: 'pot_sage', extra: { id: 'essence', qty: 1 } },
];
for (const B of BREWS) {
  const xpMul = [0, 1, 2.6, 5.6, 11][B.t];
  RECIPES.push({ id: `brew_heal_${B.t}`, station: 'alembic', skill: 'alchemy', level: B.lvl, xp: Math.round(16 * xpMul), time: 2.0, inputs: [{ id: B.herb, qty: 2 }], outMat: { id: B.heal, qty: 1 }, name: `Brew heal ${B.t}` });
  RECIPES.push({ id: `brew_tonic_${B.t}`, station: 'alembic', skill: 'alchemy', level: B.lvl + 5, xp: Math.round(26 * xpMul), time: 2.6, inputs: [{ id: B.herb, qty: 2 }, B.extra], outMat: { id: B.tonic, qty: 1 }, name: `Brew tonic ${B.t}` });
}

// Rarer brews: a warding draught from two bog-and-ember herbs, and a cordial that needs a colossus' heartstone.
RECIPES.push({ id: 'brew_ward', station: 'alembic', skill: 'alchemy', level: 34, xp: 150, time: 2.8, inputs: [{ id: 'herb_mirewort', qty: 2 }, { id: 'herb_emberthistle', qty: 1 }], outMat: { id: 'pot_ward', qty: 1 }, name: 'Brew ward' });
RECIPES.push({ id: 'brew_heartbrew', station: 'alembic', skill: 'alchemy', level: 48, xp: 420, time: 3.4, inputs: [{ id: 'herb_rimebell', qty: 2 }, { id: 'wb_heartstone', qty: 1 }], outMat: { id: 'pot_heartbrew', qty: 2 }, name: 'Brew heartbeat cordial' });

// Cultivation crops feed the hearth and the alembic.
RECIPES.push({ id: 'cook_harvestpie', station: 'hearth', skill: 'cooking', level: 20, xp: 110, time: 2.2, inputs: [{ id: 'crop_moonbarley', qty: 2 }, { id: 'crop_hearthroot', qty: 2 }], outMat: { id: 'food_harvestpie', qty: 1 }, name: 'Bake harvest pie' });
RECIPES.push({ id: 'brew_pepperfire', station: 'alembic', skill: 'alchemy', level: 32, xp: 170, time: 2.6, inputs: [{ id: 'crop_cinderpepper', qty: 2 }, { id: 'herb_emberthistle', qty: 1 }], outMat: { id: 'pot_pepperfire', qty: 1 }, name: 'Brew pepperfire' });
RECIPES.push({ id: 'cook_gourdfeast', station: 'hearth', skill: 'cooking', level: 46, xp: 380, time: 3.0, inputs: [{ id: 'crop_frostgourd', qty: 2 }, { id: 'fish_glow', qty: 1 }], outMat: { id: 'food_gourdfeast', qty: 1 }, name: 'Roast frostgourd' });
// Cultivation 2.0: humble hearthroot goes into a filling stew, and stretches a mending tonic when petals are dear.
RECIPES.push({ id: 'cook_rootstew', station: 'hearth', skill: 'cooking', level: 6, xp: 30, time: 1.8, inputs: [{ id: 'crop_hearthroot', qty: 3 }, { id: 'fish_minnow', qty: 1 }], outMat: { id: 'food_rootstew', qty: 2 }, name: 'Simmer hearthroot stew' });
RECIPES.push({ id: 'brew_rootmend', station: 'alembic', skill: 'alchemy', level: 4, xp: 18, time: 2.0, inputs: [{ id: 'crop_hearthroot', qty: 3 }, { id: 'herb_dawnpetal', qty: 1 }], outMat: { id: 'pot_heal_1', qty: 2 }, name: 'Brew rootmend tonic' });
// Trapping catches feed the alembic and the hearth.
RECIPES.push({ id: 'brew_quillguard', station: 'alembic', skill: 'alchemy', level: 10, xp: 60, time: 2.4, inputs: [{ id: 'trap_quill', qty: 3 }, { id: 'herb_dawnpetal', qty: 1 }], outMat: { id: 'pot_quillguard', qty: 1 }, name: 'Brew quillguard' });
RECIPES.push({ id: 'cook_fenjerky', station: 'hearth', skill: 'cooking', level: 22, xp: 120, time: 2.2, inputs: [{ id: 'trap_mirevole', qty: 2 }, { id: 'crop_hearthroot', qty: 1 }], outMat: { id: 'food_fenjerky', qty: 1 }, name: 'Smoke fenland jerky' });
RECIPES.push({ id: 'brew_emberhide', station: 'alembic', skill: 'alchemy', level: 36, xp: 190, time: 2.8, inputs: [{ id: 'trap_emberpelt', qty: 1 }, { id: 'herb_emberthistle', qty: 2 }], outMat: { id: 'pot_emberhide', qty: 1 }, name: 'Brew emberhide salve' });
RECIPES.push({ id: 'brew_owlsight', station: 'alembic', skill: 'alchemy', level: 47, xp: 400, time: 3.2, inputs: [{ id: 'trap_rimedown', qty: 2 }, { id: 'herb_rimebell', qty: 1 }], outMat: { id: 'pot_owlsight', qty: 1 }, name: 'Brew owlsight draught' });
// Trapping 2: the Workbench makes snare kits, the Hearth mashes crops into bait, the Alembic brews the rare goods.
RECIPES.push({ id: 'wood_snare_braided', station: 'workbench', skill: 'woodcraft', level: 6, xp: 40, time: 2.2, inputs: [{ id: 'plank_pine', qty: 1 }, { id: 'trap_quill', qty: 3 }], outMat: { id: 'snare_braided', qty: 1 }, name: 'Braid a snare' });
RECIPES.push({ id: 'wood_snare_sinew', station: 'workbench', skill: 'woodcraft', level: 22, xp: 110, time: 2.6, inputs: [{ id: 'plank_oak', qty: 1 }, { id: 'hide', qty: 2 }, { id: 'trap_mirevole', qty: 2 }], outMat: { id: 'snare_sinew', qty: 1 }, name: 'Bind a sinew snare' });
RECIPES.push({ id: 'wood_snare_emberwire', station: 'workbench', skill: 'woodcraft', level: 38, xp: 260, time: 3.0, inputs: [{ id: 'plank_ash', qty: 1 }, { id: 'bar_cobalt', qty: 1 }, { id: 'trap_emberpelt', qty: 1 }], outMat: { id: 'snare_emberwire', qty: 1 }, name: 'Wire an emberwire snare' });
RECIPES.push({ id: 'cook_rootmash', station: 'hearth', skill: 'cooking', level: 3, xp: 14, time: 1.6, inputs: [{ id: 'crop_hearthroot', qty: 2 }], outMat: { id: 'bait_rootmash', qty: 2 }, name: 'Mash hearthroot bait' });
RECIPES.push({ id: 'cook_pepperlure', station: 'hearth', skill: 'cooking', level: 30, xp: 90, time: 2.0, inputs: [{ id: 'crop_cinderpepper', qty: 1 }, { id: 'crop_hearthroot', qty: 2 }], outMat: { id: 'bait_pepperlure', qty: 2 }, name: 'Stir a cinderpepper lure' });
RECIPES.push({ id: 'brew_tracker', station: 'alembic', skill: 'alchemy', level: 28, xp: 200, time: 2.8, inputs: [{ id: 'trap_silverquill', qty: 2 }, { id: 'trap_lanternmusk', qty: 1 }, { id: 'herb_mirewort', qty: 2 }], outMat: { id: 'pot_tracker', qty: 1 }, name: "Brew tracker's draught" });
RECIPES.push({ id: 'brew_hushwing', station: 'alembic', skill: 'alchemy', level: 46, xp: 520, time: 3.4, inputs: [{ id: 'trap_ashtail', qty: 1 }, { id: 'trap_hushfeather', qty: 1 }, { id: 'herb_rimebell', qty: 2 }], outMat: { id: 'pot_hushwing', qty: 1 }, name: 'Brew hushwing elixir' });
// Seasonal brews: the seasonal finds keep after their season ends, so these can be brewed all year from stock.
for (const [id, mat, herb, out, name] of [
  ['brew_sn_sap', 'sn_sapgold', 'herb_dawnpetal', 'pot_sn_sap', 'Brew Sapwake tonic'],
  ['brew_sn_kiln', 'sn_kilnglass', 'herb_mirewort', 'pot_sn_kiln', 'Brew Kilnheart draught'],
  ['brew_sn_mist', 'sn_mistpearl', 'herb_dawnpetal', 'pot_sn_mist', 'Brew Greyrun veil'],
  ['brew_sn_frost', 'sn_frostcap', 'herb_mirewort', 'pot_sn_frost', 'Brew Stillwhite cordial'],
] as const)
  RECIPES.push({ id, station: 'alembic', skill: 'alchemy', level: 12, xp: 110, time: 2.6, inputs: [{ id: mat, qty: 2 }, { id: herb, qty: 1 }], outMat: { id: out, qty: 1 }, name });

// Patron trade secrets (Contracts 3.0): each townsfolk patron teaches one thrifty method to those they trust.
RECIPES.push({ id: 'patron_qm_rations', station: 'hearth', skill: 'cooking', level: 18, xp: 70, time: 2.0, inputs: [{ id: 'fish_trout', qty: 2 }, { id: 'log_pine', qty: 2 }], outMat: { id: 'food_trout', qty: 3 }, name: "Quartermaster's field rations", patron: 'quartermaster' });
RECIPES.push({ id: 'patron_wynna_lampward', station: 'alembic', skill: 'alchemy', level: 26, xp: 130, time: 2.6, inputs: [{ id: 'essence', qty: 2 }, { id: 'herb_mirewort', qty: 1 }], outMat: { id: 'pot_ward', qty: 1 }, name: 'Lamp-House warding', patron: 'wynna' });
RECIPES.push({ id: 'patron_haldric_cooperage', station: 'workbench', skill: 'woodcraft', level: 20, xp: 80, time: 2.0, inputs: [{ id: 'log_oak', qty: 3 }], outMat: { id: 'plank_oak', qty: 2 }, name: "Haldric's close-grain planing", patron: 'haldric' });
RECIPES.push({ id: 'patron_wardens_cuirass', station: 'forge', skill: 'smithing', level: 24, xp: 260, time: 3.0, inputs: [{ id: 'bar_iron', qty: 3 }, { id: 'hide', qty: 2 }], outGear: { base: 'cuirass', tier: 2 }, name: "Wardens' pattern cuirass", patron: 'wardens' });
RECIPES.push({ id: 'patron_ressa_stew', station: 'hearth', skill: 'cooking', level: 32, xp: 150, time: 2.2, inputs: [{ id: 'fish_pike', qty: 1 }, { id: 'herb_mirewort', qty: 1 }], outMat: { id: 'food_pike', qty: 2 }, name: "Mother Ressa's long stew", patron: 'ressa' });
RECIPES.push({ id: 'patron_bell_smelt', station: 'forge', skill: 'smithing', level: 33, xp: 180, time: 2.4, inputs: [{ id: 'ore_cobalt', qty: 3 }], outMat: { id: 'bar_cobalt', qty: 2 }, name: "Bellfounders' slow pour", patron: 'bellfounders' });
RECIPES.push({ id: 'patron_pell_tincture', station: 'alembic', skill: 'alchemy', level: 36, xp: 240, time: 3.0, inputs: [{ id: 'herb_emberthistle', qty: 3 }, { id: 'cinder', qty: 1 }, { id: 'essence', qty: 1 }], outMat: { id: 'pot_wrath', qty: 2 }, name: "Pell's archived tincture", patron: 'pell' });
// The Hollow Stair: the Forge carves warden splinters into sigils that open a stranger descent.
RECIPES.push({ id: 'forge_sigil_gloam', station: 'forge', skill: 'smithing', level: 18, xp: 95, time: 3.0, inputs: [{ id: 'warden_shard', qty: 2 }, { id: 'bar_iron', qty: 1 }, { id: 'essence', qty: 1 }], outMat: { id: 'sigil_gloam', qty: 1 }, name: 'Carve a gloam sigil' });
RECIPES.push({ id: 'forge_sigil_thorn', station: 'forge', skill: 'smithing', level: 36, xp: 210, time: 3.2, inputs: [{ id: 'warden_shard', qty: 3 }, { id: 'bar_cobalt', qty: 1 }], outMat: { id: 'sigil_thorn', qty: 1 }, name: 'Carve a thornwake sigil' });
RECIPES.push({ id: 'forge_sigil_gilt', station: 'forge', skill: 'smithing', level: 42, xp: 360, time: 3.4, inputs: [{ id: 'warden_shard', qty: 3 }, { id: 'bar_star', qty: 1 }], outMat: { id: 'sigil_gilt', qty: 1 }, name: 'Carve a gilded sigil' });
// Old-realm ruins (game/ruins.ts): a lintel-shard stands in for warden splinters in a gloam sigil.
RECIPES.push({ id: 'forge_relic_gloam', station: 'forge', skill: 'smithing', level: 18, xp: 120, time: 3.0, inputs: [{ id: 'ruin_relic', qty: 1 }, { id: 'bar_iron', qty: 1 }], outMat: { id: 'sigil_gloam', qty: 1 }, name: 'Set a lintel-shard in a gloam sigil' });
// Patron gatherings (Contracts 6.0): gifts made for the hosts (gatherings.ts GATHER_KINDS[...].special).
RECIPES.push({ id: 'wood_gift_taper', station: 'workbench', skill: 'woodcraft', level: 8, xp: 40, time: 1.8, inputs: [{ id: 'log_pine', qty: 2 }, { id: 'hide', qty: 1 }], outMat: { id: 'gift_taper', qty: 1 }, name: 'Roll tallow tapers' });
RECIPES.push({ id: 'cook_gift_pasty', station: 'hearth', skill: 'cooking', level: 10, xp: 45, time: 2.0, inputs: [{ id: 'fish_minnow', qty: 2 }, { id: 'crop_hearthroot', qty: 1 }], outMat: { id: 'gift_pasty', qty: 1 }, name: 'Bake a sharing pasty' });
RECIPES.push({ id: 'forge_gift_toastcup', station: 'forge', skill: 'smithing', level: 12, xp: 70, time: 2.4, inputs: [{ id: 'bar_copper', qty: 2 }], outMat: { id: 'gift_toastcup', qty: 1 }, name: 'Hammer a toast-cup' });
// Talismanry: the Trophy Lodge carves monster trophies into rings and amulets that keep the trophy's virtue
// (data/talismans.ts; the item is made by game/talismanry.ts makeTalisman).
for (const t of TALISMANS.filter((x) => !BOOK_TALISMANS.includes(x)))
  RECIPES.push({ id: t.id, station: 'lodge', skill: 'talismanry', level: t.level, xp: t.xp, time: 3.0, inputs: t.inputs, outGear: { base: t.base, tier: t.tier }, name: t.name });

// Landmarks 4 (game/ruinwalks.ts): alchemists steep a lintel-shard's script into a long, gentle study draught.
RECIPES.push({ id: 'brew_graven', station: 'alembic', skill: 'alchemy', level: 28, xp: 180, time: 3.0, inputs: [{ id: 'ruin_relic', qty: 1 }, { id: 'essence', qty: 2 }, { id: 'herb_emberthistle', qty: 1 }], outMat: { id: 'pot_graven', qty: 2 }, name: 'Steep a gravenscript draught' });

// Leatherwork: the Tannery cures hides into leather and stitches it into light gear that keeps its cut's grain
// (data/leather.ts; the item is made by game/leatherwork.ts makeLeather), and into packs for the player's bags.
for (const T of LEATHER_TIERS)
  RECIPES.push({ id: `tan_cure_${T.tier}`, station: 'tannery', skill: 'leatherwork', level: T.level, xp: curingXp(T.tier), time: 2.2, inputs: T.inputs, outMat: { id: T.leather, qty: CURE_YIELD }, name: `Cure tier ${T.tier} leather` });
for (const p of LEATHER_PATTERNS)
  RECIPES.push({ id: p.id, station: 'tannery', skill: 'leatherwork', level: p.level, xp: p.xp, time: 3.0, inputs: p.inputs, outGear: { base: p.base, tier: p.tier }, name: p.name });
for (const p of PACKS) RECIPES.push({ id: p.id, station: 'tannery', skill: 'leatherwork', level: p.level, xp: p.xp, time: 4.0, inputs: p.inputs, outBags: p.bags, name: p.name });

// Monster lore: a second use for what beasts leave (docs/design/monster-lore.md §3.4). Beside the cure of its tier and the best
// heal: a sloughed skin stretches the hides, and a splinter of rime saves a bell.
RECIPES.push({ id: 'tan_cure_coil', station: 'tannery', skill: 'leatherwork', level: 15, xp: curingXp(2), time: 2.2, inputs: [{ id: 'coil_skin', qty: 1 }, { id: 'hide', qty: 2 }, { id: 'log_oak', qty: 1 }], outMat: { id: 'leather_miretan', qty: 2 }, name: 'Cure a sloughed coil' });
RECIPES.push({ id: 'brew_shardphilter', station: 'alembic', skill: 'alchemy', level: 45, xp: 176, time: 2.0, inputs: [{ id: 'herb_rimebell', qty: 1 }, { id: 'frost_shard', qty: 1 }], outMat: { id: 'pot_heal_4', qty: 1 }, name: 'Steep a shard philter' });

// Monsters 6: Mossweaver silk from the Greenwood's thickets, steeped with dawnpetal into a salve that knits wounds mid-fight.
RECIPES.push({ id: 'brew_webmend', station: 'alembic', skill: 'alchemy', level: 8, xp: 50, time: 2.4, inputs: [{ id: 'weaver_silk', qty: 2 }, { id: 'herb_dawnpetal', qty: 1 }], outMat: { id: 'pot_webmend', qty: 1 }, name: 'Steep a webmend salve' });
// Monsters 7: Sootshell scutes from the Ashen Reach, rendered down with emberthistle: a second way to the emberhide salve
// (the trappers' fox pelts stay the first; the hunters of the Reach bring the shells).
RECIPES.push({ id: 'brew_scutehide', station: 'alembic', skill: 'alchemy', level: 34, xp: 175, time: 2.8, inputs: [{ id: 'soot_scute', qty: 2 }, { id: 'herb_emberthistle', qty: 1 }], outMat: { id: 'pot_emberhide', qty: 1 }, name: 'Render a scute emberhide salve' });

// Stonewright (data/stonewright.ts): dress 2 raw stone into a block, bind a block into a hone. At the Workbench until
// the Mason's Yard stands (the recipe ids stay; only the station moves).
for (const T of STONE_TIERS) {
  const cut = [14, 36][T.tier - 1];
  RECIPES.push({ id: `mason_block_${T.tier}`, station: 'yard', skill: 'stonewright', level: T.level, xp: Math.round(cut * 1.5), time: 2.0, inputs: [{ id: T.raw, qty: 2 }], outMat: { id: T.block, qty: 1 }, name: `Dress a ${T.tier === 1 ? 'fieldstone' : 'slate'} block` });
  RECIPES.push({ id: `mason_hone_${T.tier}`, station: 'yard', skill: 'stonewright', level: T.level + 3, xp: Math.round(cut * 2), time: 2.4, inputs: [{ id: T.block, qty: 1 }, { id: T.binder, qty: 1 }], outMat: { id: T.hone, qty: 1 }, name: `Bind a ${T.tier === 1 ? 'fieldstone' : 'slate'} hone` });
}

// Mending kits (ML2): the Forge, the Tannery and the Mason's Yard each pack one for mending gear out in the wilds.
RECIPES.push({ id: 'forge_kit_mend', station: 'forge', skill: 'smithing', level: 16, xp: 70, time: 2.4, inputs: [{ id: 'bar_iron', qty: 1 }, { id: 'hide', qty: 2 }], outMat: { id: 'kit_mend_1', qty: 1 }, name: 'Pack a rivet pouch' });
RECIPES.push({ id: 'tan_kit_mend', station: 'tannery', skill: 'leatherwork', level: 17, xp: 66, time: 2.4, inputs: [{ id: 'leather_miretan', qty: 1 }, { id: 'hide', qty: 1 }], outMat: { id: 'kit_mend_2', qty: 1 }, name: "Roll a stitcher's roll" });
RECIPES.push({ id: 'mason_kit_mend', station: 'yard', skill: 'stonewright', level: 18, xp: 72, time: 2.4, inputs: [{ id: 'blk_slate', qty: 1 }, { id: 'plank_oak', qty: 1 }], outMat: { id: 'kit_mend_3', qty: 1 }, name: 'Bind a grit-and-splint kit' });

/** Item level for crafted gear depends on tier and crafter skill. */
export function craftedIlvl(tier: number, skillLevel: number): number {
  const base = [0, 4, 18, 33, 48][tier];
  return Math.max(1, Math.min(base + 14, base + Math.floor((skillLevel - [0, 1, 15, 30, 45][tier]) / 2)));
}
// Homestead 3: the croft's honey and wax (only the player keeps bees: adventurers buy the goods, never stock for them)
RECIPES.push({ id: 'cook_honeycake', station: 'hearth', skill: 'cooking', level: 14, xp: 70, time: 2.0, inputs: [{ id: 'honeycomb', qty: 2 }, { id: 'crop_moonbarley', qty: 1 }], outMat: { id: 'food_honeycake', qty: 1 }, name: 'Bake a honeycake' });
// Homestead 4: the croft's eggs (only the player keeps hens)
RECIPES.push({ id: 'cook_hearthbake', station: 'hearth', skill: 'cooking', level: 6, xp: 40, time: 2.0, inputs: [{ id: 'croft_egg', qty: 2 }, { id: 'crop_hearthroot', qty: 2 }], outMat: { id: 'food_hearthbake', qty: 1 }, name: 'Bake a hearthroot bake' });
RECIPES.push({ id: 'brew_waxsalve', station: 'alembic', skill: 'alchemy', level: 6, xp: 26, time: 2.0, inputs: [{ id: 'beeswax', qty: 1 }, { id: 'herb_dawnpetal', qty: 2 }], outMat: { id: 'pot_heal_1', qty: 2 }, name: 'Melt a beeswax salve' });
// Homestead 5: the coop's feathers (only the player keeps hens), steeped into a quick-handed draught
RECIPES.push({ id: 'brew_featherlight', station: 'alembic', skill: 'alchemy', level: 16, xp: 60, time: 2.4, inputs: [{ id: 'hen_feather', qty: 3 }, { id: 'herb_mirewort', qty: 1 }], outMat: { id: 'pot_featherlight', qty: 1 }, name: 'Steep a featherlight draught' });
// Content 1 (the first hour): Bramblekite pinions stand in for thistlehog quills in a braided snare, so a new hunter's
// first feathers open the warrens' better kit before any trapping is done (combat -> woodcraft -> trapping).
RECIPES.push({ id: 'wood_snare_pinion', station: 'workbench', skill: 'woodcraft', level: 4, xp: 36, time: 2.2, inputs: [{ id: 'plank_pine', qty: 1 }, { id: 'kite_pinion', qty: 3 }], outMat: { id: 'snare_braided', qty: 1 }, name: 'Fletch a pinion snare' });

/** ML3 Undercroft cuttings: the shaded bed's crops, worth carrying back down the Hollow Stair (adventurers make them too since slice 2). */
export const UNDERCROFT_RECIPES: Recipe[] = [
  { id: 'brew_undercap', station: 'alembic', skill: 'alchemy', level: 35, xp: 150, time: 3.0, inputs: [{ id: 'crop_undercap', qty: 2 }, { id: 'herb_rimebell', qty: 1 }], outMat: { id: 'pot_undercap', qty: 1 }, name: 'Steep an undercroft tonic' },
  { id: 'cook_lanternstew', station: 'hearth', skill: 'cooking', level: 40, xp: 130, time: 2.6, inputs: [{ id: 'crop_gloomroot', qty: 2 }, { id: 'fish_glow', qty: 1 }], outMat: { id: 'food_lanternstew', qty: 1 }, name: 'Simmer a lantern stew' },
];
RECIPES.push(...UNDERCROFT_RECIPES);
/**
 * Kilncraft: the rows that use a ware up (data/kiln.ts WARE_ROWS, docs/design/skills-next.md §3.3). Never in RECIPES: the
 * sim's lists do not grow, adventurers come to these through game/kilnfolk.ts. What the Kiln itself fires is no row
 * (WARES). Ticket 1.1 adds the other three, in the plan's order.
 */
export const KILN_RECIPES: Recipe[] = [
  { id: 'brew_flask_1', station: 'alembic', skill: 'alchemy', level: 1, xp: 80, time: 5.2, inputs: [{ id: 'herb_dawnpetal', qty: 8 }, { id: 'ware_flask', qty: 1 }], outMat: { id: 'pot_heal_1', qty: 6 }, name: 'Brew six tonics in a flask' },
  { id: 'cook_crock_mash', station: 'hearth', skill: 'cooking', level: 6, xp: 80, time: 4.8, inputs: [{ id: 'crop_hearthroot', qty: 8 }, { id: 'ware_crock', qty: 1 }], outMat: { id: 'bait_rootmash', qty: 12 }, name: 'Mash hearthroot in a crock' },
  { id: 'smelt_cru_1', station: 'forge', skill: 'smithing', level: 7, xp: 84, time: 6.4, inputs: [{ id: 'ore_copper', qty: 8 }, { id: 'ware_crucible', qty: 1 }], outMat: { id: 'bar_copper', qty: 6 }, name: 'Smelt copper in a crucible' },
  { id: 'brew_flask_2', station: 'alembic', skill: 'alchemy', level: 17, xp: 208, time: 5.6, inputs: [{ id: 'herb_mirewort', qty: 8 }, { id: 'ware_flask_glazed', qty: 1 }], outMat: { id: 'pot_heal_2', qty: 6 }, name: 'Brew six draughts in a glazed flask' },
  { id: 'smelt_cru_2', station: 'forge', skill: 'smithing', level: 22, xp: 216, time: 6.4, inputs: [{ id: 'ore_iron', qty: 8 }, { id: 'ware_crucible_blue', qty: 1 }], outMat: { id: 'bar_iron', qty: 6 }, name: 'Smelt iron in a blue crucible' },
  ...whenMore<Recipe>([
    { id: 'cook_eelcrock', station: 'hearth', skill: 'cooking', level: 12, xp: 110, time: 4.0, inputs: [{ id: 'fish_eel', qty: 4 }, { id: 'crop_hearthroot', qty: 1 }, { id: 'ware_crock', qty: 1 }], outMat: { id: 'food_eelcrock', qty: 5 }, name: 'Seal eels in a hearth crock' },
    { id: 'cook_breamcrock', station: 'hearth', skill: 'cooking', level: 23, xp: 240, time: 5.0, inputs: [{ id: 'fish_bream', qty: 5 }, { id: 'crop_moonbarley', qty: 2 }, { id: 'ware_crock_stone', qty: 1 }], outMat: { id: 'food_breamcrock', qty: 4 }, name: 'Bury bream in a stone crock' },
  ]),
];
/** The rows that use the gathering aims' goods up (§4); once open they are in RECIPES, and adventurers make them too. */
export const AIM_RECIPES: Recipe[] = [
  { id: 'cook_perch', station: 'hearth', skill: 'cooking', level: 7, xp: 16, time: 1.8, inputs: [{ id: 'fish_perch', qty: 1 }], outMat: { id: 'food_perch', qty: 1 }, name: 'Fry a silt perch' },
  { id: 'cook_bream', station: 'hearth', skill: 'cooking', level: 20, xp: 34, time: 1.8, inputs: [{ id: 'fish_bream', qty: 1 }], outMat: { id: 'food_bream', qty: 1 }, name: 'Bake a fen bream' },
  { id: 'wood_kit_wrap', station: 'workbench', skill: 'woodcraft', level: 9, xp: 44, time: 2.2, inputs: [{ id: 'resin_pine', qty: 2 }, { id: 'hide', qty: 1 }, { id: 'plank_pine', qty: 1 }], outMat: { id: 'kit_mend_0', qty: 1 }, name: 'Wind a pitch-and-cord wrap' },
  { id: 'wood_gift_pitchtaper', station: 'workbench', skill: 'woodcraft', level: 12, xp: 60, time: 2.0, inputs: [{ id: 'log_pitch', qty: 2 }, { id: 'hide', qty: 1 }], outMat: { id: 'gift_taper', qty: 2 }, name: 'Dip pitch tapers' },
  { id: 'tan_cure_bark', station: 'tannery', skill: 'leatherwork', level: 19, xp: 52, time: 2.2, inputs: [{ id: 'hide', qty: 3 }, { id: 'bark_oak', qty: 1 }], outMat: { id: 'leather_miretan', qty: 2 }, name: 'Cure leather in oak bark' },
  { id: 'mason_hone_burl', station: 'yard', skill: 'stonewright', level: 25, xp: 96, time: 2.6, inputs: [{ id: 'blk_slate', qty: 1 }, { id: 'burl_oak', qty: 1 }], outMat: { id: 'hone_burl', qty: 1 }, name: 'Set a hone in burl' },
  ...whenMore<Recipe>([
    { id: 'cook_eel', station: 'hearth', skill: 'cooking', level: 11, xp: 64, time: 3.4, inputs: [{ id: 'fish_eel', qty: 4 }, { id: 'crop_hearthroot', qty: 1 }], outMat: { id: 'food_eelcrock', qty: 3 }, name: 'Stew eels in an open pot' },
    { id: 'cook_barbel', station: 'hearth', skill: 'cooking', level: 25, xp: 44, time: 1.8, inputs: [{ id: 'fish_barbel', qty: 1 }], outMat: { id: 'food_barbel', qty: 1 }, name: 'Lay a barbel on the coals' },
    { id: 'cook_breambarley', station: 'hearth', skill: 'cooking', level: 22, xp: 140, time: 4.2, inputs: [{ id: 'fish_bream', qty: 5 }, { id: 'crop_moonbarley', qty: 2 }], outMat: { id: 'food_breamcrock', qty: 2 }, name: 'Bake bream and barley in a dish' },
  ]),
];
// the item book's rows, patterns and talismans, last
RECIPES.push(...whenKiln(AIM_RECIPES), ...BOOK_RECIPES);
/**
 * What a finished quest teaches (docs/design/quests5.md §5): a better yield of a good that has a plain row in RECIPES.
 * Never in RECIPES, as KILN_RECIPES: adventurers do not learn them. `Reward.teaches` of the quest names the row.
 */
export const QUEST_RECIPES: Recipe[] = [
  { id: 'quest_long_pour', station: 'alembic', skill: 'alchemy', level: 2, xp: 34, time: 3.0, inputs: [{ id: 'herb_dawnpetal', qty: 3 }], outMat: { id: 'pot_heal_1', qty: 2 }, name: 'Long-Poured Tonic', quest: 'q_clean_enough' },
  { id: 'quest_two_heat', station: 'forge', skill: 'smithing', level: 2, xp: 30, time: 3.0, inputs: [{ id: 'ore_copper', qty: 3 }], outMat: { id: 'bar_copper', qty: 2 }, name: 'Two-Heat Copper', quest: 'q_listen_first' },
  { id: 'quest_stretched_pot', station: 'hearth', skill: 'cooking', level: 6, xp: 46, time: 2.7, inputs: [{ id: 'crop_hearthroot', qty: 4 }, { id: 'fish_minnow', qty: 1 }], outMat: { id: 'food_rootstew', qty: 3 }, name: 'Stretched Pot', quest: 'q_nobodys_supper' },
  ...whenKiln<Recipe>([
    { id: 'quest_wardens_wrap', station: 'workbench', skill: 'woodcraft', level: 9, xp: 92, time: 3.3, inputs: [{ id: 'resin_pine', qty: 3 }, { id: 'hide', qty: 1 }, { id: 'plank_pine', qty: 1 }], outMat: { id: 'kit_mend_0', qty: 2 }, name: "Wardens' Wrap", quest: 'q_next_boots' },
  ]),
  ...whenKiln<Recipe>([
    { id: 'quest_third_dose', station: 'alembic', skill: 'alchemy', level: 60, xp: 390, time: 3.0, inputs: [{ id: 'herb_rimebell', qty: 3 }], outMat: { id: 'pot_heal_4', qty: 2 }, name: 'The Third Dose', quest: 'q_enough_for_three' },
    { id: 'quest_far_pour', station: 'forge', skill: 'smithing', level: 60, xp: 340, time: 3.0, inputs: [{ id: 'ore_star', qty: 3 }], outMat: { id: 'bar_star', qty: 2 }, name: 'Far Pour', quest: 'q_longer_wick' },
  ]),
];
/** What the player's station lists show: every recipe. */
export const PLAYER_RECIPES: Recipe[] = [...RECIPES, ...(KILN_OPEN ? KILN_RECIPES : []), ...QUEST_RECIPES];

/** Every recipe by id. Built last, so the recipes pushed after the gear tables (Homestead 3-5) are found too. */
export const RECIPE: Record<string, Recipe> = Object.fromEntries(PLAYER_RECIPES.map((r) => [r.id, r]));
/** A quest's reward in words: "Long-Poured Tonic (Alchemy 2)". */
export const taughtName = (id: string): string => (RECIPE[id] ? `${RECIPE[id].name} (${SKILL_BY_ID[RECIPE[id].skill].name} ${RECIPE[id].level})` : id);
