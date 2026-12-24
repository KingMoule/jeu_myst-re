import type { Shelf } from '../itembook';

/** Items 2, wave 2 (docs/design/items2.md), §3.4: named gear and talismans, and the rows of §3.5 that make an older good. `patterns`, `talismans`, `rows`. */
export const W2_GEAR: Shelf = {
  patterns: [
    { id: 'pat_wickstaff', name: 'Wicklight Staff', skill: 'woodcraft', level: 38, in: { plank_ash: 2, pt_impwick: 2, fd_emberknot: 1 }, base: 'staff', tier: 3, stat: 'dmgPct', xp: 350, time: 3.6 },
    { id: 'pat_clawgauntlets', name: 'Mole-Claw Gauntlets', skill: 'smithing', level: 39, in: { bar_cobalt: 2, pt_moleclaw: 2 }, base: 'gauntlets', tier: 3, stat: 'gatherYield', xp: 370, time: 3.6 },
    { id: 'pat_coalgloves', name: 'Hound-Coal Gloves', skill: 'leatherwork', level: 40, in: { leather_smoke: 2, pt_houndcoal: 2 }, base: 'lth_gloves', tier: 3, stat: 'atkSpeed', xp: 370, time: 3.6 },
    { id: 'pat_jawbow', name: 'Pike-Jaw Bow', skill: 'woodcraft', level: 41, in: { plank_ash: 2, fd_pikejaw: 1, fd_thistlewool: 1 }, base: 'bow', tier: 3, stat: 'crit', xp: 350, time: 3.6 },
    { id: 'pat_braidsword', name: 'Braidcutter', skill: 'smithing', level: 41, in: { bar_cobalt: 2, pt_knottedbraid: 2, fd_bluedrip: 1 }, base: 'sword', tier: 3, stat: 'lifeOnHit', xp: 380, time: 3.6 },
    { id: 'pat_heavershield', name: "Heaver's Shield", skill: 'woodcraft', level: 43, in: { plank_ash: 3, pt_keptstone: 2 }, base: 'shield', tier: 3, stat: 'hp', xp: 510, time: 3.6 },
    { id: 'pat_clinkercuirass', name: 'Clinker Cuirass', skill: 'smithing', level: 43, in: { bar_cobalt: 4, pt_clinkerheart: 1, cinder: 2 }, base: 'cuirass', tier: 3, stat: 'armor', xp: 730, time: 3.8 },
    { id: 'pat_woolhood', name: 'Thistlewool Hood', skill: 'leatherwork', level: 43, in: { leather_smoke: 2, fd_thistlewool: 2 }, base: 'lth_hood', tier: 3, stat: 'xpGain', xp: 370, time: 3.6 },
    { id: 'pat_bulwarkhelm', name: 'Bulwark Helm', skill: 'smithing', level: 53, in: { bar_star: 2, pt_bulwarkplate: 2 }, base: 'helm', tier: 4, stat: 'hp', xp: 730, time: 3.8 },
    { id: 'pat_ringbow', name: 'Ringing Bow', skill: 'woodcraft', level: 53, in: { plank_iron: 2, fd_ringingwood: 1, frost_shard: 1 }, base: 'bow', tier: 4, stat: 'atkSpeed', xp: 680, time: 3.8 },
    { id: 'pat_maskhood', name: 'White-Mask Hood', skill: 'leatherwork', level: 53, in: { leather_rime: 2, pt_whitemask: 1, fd_owlpellet: 1 }, base: 'lth_hood', tier: 4, stat: 'magicFind', xp: 730, time: 3.8 },
    { id: 'pat_starsword', name: 'Seedstar', skill: 'smithing', level: 55, in: { bar_star: 2, fd_starseed: 1, pt_twinspark: 1 }, base: 'sword', tier: 4, stat: 'crit', xp: 740, time: 3.8 },
    { id: 'pat_breathstaff', name: 'Held-Breath Staff', skill: 'woodcraft', level: 56, in: { plank_iron: 2, pt_heldbreath: 2 }, base: 'staff', tier: 4, stat: 'critDmg', xp: 690, time: 3.8 },
    { id: 'pat_quietboots', name: 'Quiet Treads', skill: 'leatherwork', level: 56, in: { leather_rime: 3, pt_quietpaw: 2 }, base: 'lth_boots', tier: 4, stat: 'gatherSpeed', xp: 1080, time: 3.8 },
    { id: 'pat_knucklegreaves', name: 'Knuckle Greaves', skill: 'smithing', level: 58, in: { bar_star: 3, pt_rimeknuckle: 2 }, base: 'greaves', tier: 4, stat: 'armor', xp: 1080, time: 3.8 },
    { id: 'pat_bulwarkshield', name: 'Bulwark Shield', skill: 'woodcraft', level: 58, in: { plank_iron: 3, pt_bulwarkplate: 2, frost_shard: 1 }, base: 'shield', tier: 4, stat: 'armor', xp: 1010, time: 3.8 },
  ],
  talismans: [
    { id: 'tal_wick', name: 'Wick Locket', base: 'amulet', level: 33, tier: 3, xp: 380, inputs: [{ id: 'pt_impwick', qty: 2 }, { id: 'ore_cobalt', qty: 1 }], virtue: 'goldFind', trophy: 'Two wicks in one locket: by that light, coins have nowhere to hide.' },
    { id: 'tal_digger', name: "Digger's Band", base: 'ring', level: 38, tier: 3, xp: 430, inputs: [{ id: 'pt_moleclaw', qty: 1 }, { id: 'pt_skulkpouch', qty: 1 }, { id: 'ore_cobalt', qty: 1 }], virtue: 'gatherSpeed', trophy: 'A claw for digging and a pouch for keeping: your hands know the order of things.' },
    { id: 'tal_twinspark', name: 'Twin-Spark Band', base: 'ring', level: 50, tier: 4, xp: 800, inputs: [{ id: 'pt_twinspark', qty: 2 }, { id: 'ore_star', qty: 1 }], virtue: 'crit', trophy: 'Two sparks that will not be parted: they meet where you strike.' },
    { id: 'tal_pellet', name: 'Pellet Locket', base: 'amulet', level: 53, tier: 4, xp: 840, inputs: [{ id: 'fd_owlpellet', qty: 2 }, { id: 'frost_shard', qty: 1 }, { id: 'ore_star', qty: 1 }], virtue: 'xpGain', trophy: 'What the owl could not use, you can.' },
    { id: 'tal_nightpearl', name: 'Night-Pearl Band', base: 'ring', level: 56, tier: 4, xp: 870, inputs: [{ id: 'fd_nightpearl', qty: 2 }, { id: 'ore_star', qty: 1 }], virtue: 'regen', trophy: 'Two pearls that shine for nobody: they keep the light for you.' },
    { id: 'tal_knuckle', name: 'Knuckle Pendant', base: 'amulet', level: 59, tier: 4, xp: 920, inputs: [{ id: 'pt_rimeknuckle', qty: 2 }, { id: 'ore_star', qty: 1 }], virtue: 'dmgPct', trophy: 'Two knuckles on a chain: it is as if somebody large agreed with you.' },
  ],
  rows: [
    { id: 'wood_emberboard', skill: 'woodcraft', level: 36, in: { fd_emberknot: 1, log_ash: 1 }, out: 'plank_ash', n: 2, xp: 130, time: 2.4, name: 'Split an ember knot' },
    { id: 'smelt_flux_3', skill: 'smithing', level: 36, in: { ore_cobalt: 3, cinder: 1 }, out: 'bar_cobalt', n: 2, xp: 150, time: 3, name: 'Smelt cobalt over a cinder' },
    { id: 'tan_cure_coal', skill: 'leatherwork', level: 36, in: { hide: 3, pt_houndcoal: 1 }, out: 'leather_smoke', n: 2, xp: 125, time: 2.4, name: 'Smoke hides over a hound-coal' },
    { id: 'mason_kit_kept', skill: 'stonewright', level: 38, in: { pt_keptstone: 1, plank_ash: 1 }, out: 'kit_mend_3', n: 3, xp: 190, time: 2.8, name: 'Break up a favourite stone' },
    { id: 'brew_wickwrath', skill: 'alchemy', level: 40, in: { pt_impwick: 1, herb_emberthistle: 2, cinder: 1 }, out: 'pot_wrath', n: 2, xp: 260, time: 3, name: 'Draw wrathroot through a wick' },
    { id: 'cook_saltglow', skill: 'cooking', level: 46, in: { fish_glow: 3, salt_rime: 1 }, out: 'food_glow', n: 4, xp: 290, time: 3, name: 'Salt a catch of glowfin' },
    { id: 'brew_breathheal', skill: 'alchemy', level: 48, in: { pt_heldbreath: 1, herb_rimebell: 2 }, out: 'pot_heal_4', n: 2, xp: 340, time: 3, name: 'Let out a held breath' },
    { id: 'tan_cure_salt', skill: 'leatherwork', level: 49, in: { hide: 4, salt_rime: 2, log_ash: 1 }, out: 'leather_rime', n: 2, xp: 240, time: 2.6, name: 'Salt-cure hides' },
    { id: 'wood_ringplank', skill: 'woodcraft', level: 51, in: { fd_ringingwood: 1, log_iron: 1 }, out: 'plank_iron', n: 2, xp: 270, time: 2.6, name: 'Saw ringing wood' },
    { id: 'brew_mutesage', skill: 'alchemy', level: 52, in: { fd_mutebell: 1, herb_rimebell: 2, essence: 2 }, out: 'pot_sage', n: 2, xp: 330, time: 2.8, name: 'Steep a mute bell' },
    { id: 'smelt_flux_4', skill: 'smithing', level: 52, in: { ore_star: 3, frost_shard: 1 }, out: 'bar_star', n: 2, xp: 300, time: 3, name: 'Quench starmetal in rime' },
  ],
};
