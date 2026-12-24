import type { Shelf } from '../itembook';

/** Items 2, wave 3 (docs/design/items2.md), §4.3: named gear and talismans, and the rows of §4.4 that make an older good. `patterns`, `talismans`, `rows`. */
export const W3_GEAR: Shelf = {
  patterns: [
    { id: 'pat_clattershield', name: 'Clatterjack Shield', skill: 'woodcraft', level: 12, in: { plank_pine: 3, tr_clatterclaw: 1 }, base: 'shield', tier: 1, stat: 'armor', xp: 120, time: 3.4 },
    { id: 'pat_lipgloves', name: 'Gristlejaw Gloves', skill: 'leatherwork', level: 13, in: { leather_barktan: 2, tr_hookedlip: 1 }, base: 'lth_gloves', tier: 1, stat: 'critDmg', xp: 120, time: 3.4 },
    { id: 'pat_bogkeygreaves', name: "Bog Warden's Greaves", skill: 'smithing', level: 26, in: { bar_iron: 3, tr_bogkey: 1 }, base: 'greaves', tier: 2, stat: 'gatherYield', xp: 360, time: 3.6 },
    { id: 'pat_mantlejerkin', name: 'Mantle of Sod', skill: 'leatherwork', level: 28, in: { leather_miretan: 4, tr_mantlesod: 1 }, base: 'lth_jerkin', tier: 2, stat: 'regen', xp: 430, time: 3.6 },
    { id: 'pat_briarjerkin', name: 'Hackthorn Jerkin', skill: 'leatherwork', level: 28, in: { leather_miretan: 4, tr_briarpelt: 1 }, base: 'lth_jerkin', tier: 2, stat: 'armor', xp: 430, time: 3.6 },
    { id: 'pat_siltcrown', name: 'Crown of Silt', skill: 'smithing', level: 40, in: { bar_cobalt: 2, tr_siltcrown: 1 }, base: 'helm', tier: 3, stat: 'magicFind', xp: 460, time: 3.8 },
    { id: 'pat_sealshield', name: 'Stairward Shield', skill: 'woodcraft', level: 40, in: { plank_ash: 3, tr_stairseal: 1, warden_shard: 1 }, base: 'shield', tier: 3, stat: 'hp', xp: 560, time: 3.8 },
    { id: 'pat_bannerstaff', name: 'Ashbanner Staff', skill: 'woodcraft', level: 44, in: { plank_ash: 2, tr_bannerscrap: 1 }, base: 'staff', tier: 3, stat: 'critDmg', xp: 460, time: 3.8 },
    { id: 'pat_mawaxe', name: 'The Hungering Axe', skill: 'smithing', level: 51, in: { bar_star: 3, tr_mawtooth: 1 }, base: 'axe', tier: 4, stat: 'lifeOnHit', xp: 1150, time: 4 },
    { id: 'pat_stepboots', name: 'Twice-Walked Treads', skill: 'leatherwork', level: 51, in: { leather_rime: 3, tr_secondstep: 1 }, base: 'lth_boots', tier: 4, stat: 'magicFind', xp: 1150, time: 4 },
    { id: 'pat_beardhood', name: 'Rimeback Hood', skill: 'leatherwork', level: 54, in: { leather_rime: 2, tr_frozenbeard: 1 }, base: 'lth_hood', tier: 4, stat: 'regen', xp: 820, time: 4 },
    { id: 'pat_coalstaff', name: 'Banked Staff', skill: 'woodcraft', level: 52, in: { plank_iron: 2, tr_bankedcoal: 1 }, base: 'staff', tier: 4, stat: 'dmgPct', xp: 800, time: 4 },
    { id: 'pat_handgauntlets', name: 'Unmade Gauntlets', skill: 'smithing', level: 54, in: { bar_star: 2, tr_unmadehand: 1 }, base: 'gauntlets', tier: 4, stat: 'dmgPct', xp: 860, time: 4 },
    { id: 'pat_reedbow', name: 'Hollowbone Bow', skill: 'woodcraft', level: 55, in: { plank_iron: 2, tr_reedbone: 1 }, base: 'bow', tier: 4, stat: 'critDmg', xp: 820, time: 4 },
  ],
  talismans: [
    { id: 'tal_coppersmile', name: 'Coppersmile Band', base: 'ring', level: 12, tier: 1, xp: 130, inputs: [{ id: 'tr_coppertooth', qty: 1 }, { id: 'ore_copper', qty: 1 }], virtue: 'goldFind', trophy: 'One tooth of eleven, set in copper: it still grins at a purse.' },
    { id: 'tal_plume', name: "Captain's Pendant", base: 'amulet', level: 14, tier: 1, xp: 140, inputs: [{ id: 'tr_captainplume', qty: 1 }, { id: 'ore_copper', qty: 1 }], virtue: 'critDmg', trophy: 'A plume brushed daily by somebody who hated him: it knows where to hurt.' },
    { id: 'tal_drumskin', name: 'Drumskin Pendant', base: 'amulet', level: 29, tier: 2, xp: 380, inputs: [{ id: 'tr_drumskin', qty: 1 }, { id: 'essence', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'dmgPct', trophy: 'A scrap of the old beat: your arm keeps time with it.' },
    { id: 'tal_thumbring', name: "Warlord's Band", base: 'ring', level: 42, tier: 3, xp: 520, inputs: [{ id: 'tr_thumbring', qty: 1 }, { id: 'ore_cobalt', qty: 1 }], virtue: 'dmgPct', trophy: 'Cut down to fit a finger. It still points.' },
    { id: 'tal_clapper', name: 'Ninth-Bell Band', base: 'ring', level: 52, tier: 4, xp: 980, inputs: [{ id: 'tr_clapper', qty: 1 }, { id: 'ore_star', qty: 2 }], virtue: 'atkSpeed', trophy: 'Bell-metal hung between two falls of starmetal: each blow comes in just ahead of its own echo.' },
    { id: 'tal_lostlamb', name: 'Lamb Locket', base: 'amulet', level: 57, tier: 4, xp: 1040, inputs: [{ id: 'tr_lostlamb', qty: 1 }, { id: 'frost_shard', qty: 2 }, { id: 'ore_star', qty: 1 }], virtue: 'hp', trophy: 'Something small to look after: you find you are harder to put down.' },
  ],
  rows: [
    { id: 'forge_kit_fang', skill: 'smithing', level: 29, in: { champion_fang: 1, bar_iron: 1 }, out: 'kit_mend_1', n: 4, xp: 210, time: 2.8, name: "Rivet with a champion's fang" },
    { id: 'mason_hone_fang', skill: 'stonewright', level: 29, in: { champion_fang: 1, blk_slate: 1 }, out: 'hone_burl', n: 4, xp: 170, time: 2.6, name: "Set a champion's fang in slate" },
    { id: 'brew_hornwrath', skill: 'alchemy', level: 44, in: { tyrant_horn: 1, herb_emberthistle: 2 }, out: 'pot_wrath', n: 5, xp: 420, time: 3.2, name: "Shave a tyrant's horn" },
    { id: 'forge_sigil_ember', skill: 'smithing', level: 54, in: { rift_ember: 1, warden_shard: 3 }, out: 'sigil_gilt', n: 2, xp: 700, time: 3.6, name: "Strike sigils over a rift's ember" },
  ],
};
