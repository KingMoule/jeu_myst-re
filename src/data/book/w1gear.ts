import type { Shelf } from '../itembook';

/** Items 2, wave 1 (docs/design/items2.md), §2.4: named gear and talismans, and the rows of §2.5 that make an older good. `patterns`, `talismans`, `rows`. */
export const W1_GEAR: Shelf = {
  patterns: [
    { id: 'pat_windbow', name: 'Windbent Bow', skill: 'woodcraft', level: 10, in: { plank_pine: 2, fd_windbent: 1, fd_rootrunner: 1 }, base: 'bow', tier: 1, stat: 'atkSpeed', xp: 80, time: 3.4, look: 'bentbow~#5f7d3a' },
    { id: 'pat_rimbuckler', name: 'Reedback Buckler', skill: 'woodcraft', level: 11, in: { plank_pine: 2, pt_shellrim: 2 }, base: 'shield', tier: 1, stat: 'hp', xp: 90, time: 3.4, look: 'buckler~#7d8f4e' },
    { id: 'pat_tuskaxe', name: 'Tuskbeard Axe', skill: 'smithing', level: 11, in: { bar_copper: 3, pt_boartusk: 2 }, base: 'axe', tier: 1, stat: 'critDmg', xp: 120, time: 3.4, look: 'tuskaxe' },
    { id: 'pat_ruffhood', name: 'Wolfruff Hood', skill: 'leatherwork', level: 12, in: { leather_barktan: 2, pt_wolfruff: 1, fd_rootrunner: 1 }, base: 'lth_hood', tier: 1, stat: 'regen', xp: 100, time: 3.4, look: 'ruffhood~#9a948c' },
    { id: 'pat_knotstaff', name: 'Walking-Knot Staff', skill: 'woodcraft', level: 13, in: { plank_pine: 2, pt_walkingknot: 2 }, base: 'staff', tier: 1, stat: 'dmgPct', xp: 95, time: 3.4, look: 'knotstaff+moss' },
    { id: 'pat_browshield', name: 'Stonebrow Shield', skill: 'woodcraft', level: 14, in: { plank_pine: 2, pt_browplate: 2 }, base: 'shield', tier: 1, stat: 'armor', xp: 100, time: 3.4, look: 'browshield~#8a8078' },
    { id: 'pat_tokenhelm', name: "Hedge-King's Helm", skill: 'smithing', level: 14, in: { bar_copper: 2, pt_hedgetoken: 2, fd_verdigris: 1 }, base: 'helm', tier: 1, stat: 'goldFind', xp: 115, time: 3.4, look: 'hedgehelm~#6d5a34' },
    { id: 'pat_cobbleshield', name: 'Cobbled Shield', skill: 'woodcraft', level: 24, in: { plank_oak: 3, pt_gulletstone: 2 }, base: 'shield', tier: 2, stat: 'armor', xp: 290, time: 3.4, look: 'cobbleshield~#8f9a94' },
    { id: 'pat_tincuirass', name: 'Hundred-Name Cuirass', skill: 'smithing', level: 25, in: { bar_iron: 4, pt_nametin: 3 }, base: 'cuirass', tier: 2, stat: 'hp', xp: 430, time: 3.6, look: 'tagcuirass~#d8dce2' },
    { id: 'pat_springbow', name: "Leaper's Bow", skill: 'woodcraft', level: 26, in: { plank_oak: 2, pt_springsinew: 1, fd_stormoak: 1 }, base: 'bow', tier: 2, stat: 'critDmg', xp: 230, time: 3.4, look: 'recurve~#7fae5a' },
    { id: 'pat_toadtreads', name: "Fenwalker's Treads", skill: 'leatherwork', level: 26, in: { leather_miretan: 3, pt_toadstone: 1, fd_sundew: 1 }, base: 'lth_boots', tier: 2, stat: 'gatherSpeed', xp: 310, time: 3.4, look: 'toadboots~#c9a24a' },
    { id: 'pat_rosesword', name: 'Iron Rose', skill: 'smithing', level: 27, in: { bar_iron: 2, fd_ironrose: 1, fd_caddis: 1 }, base: 'sword', tier: 2, stat: 'crit', xp: 250, time: 3.4, look: 'rosesword~#b8424e' },
    { id: 'pat_stormstaff', name: 'Storm-Killed Staff', skill: 'woodcraft', level: 28, in: { plank_oak: 1, fd_stormoak: 2, pt_unblinking: 1 }, base: 'staff', tier: 2, stat: 'dmgPct', xp: 250, time: 3.4 },
    { id: 'pat_tendergloves', name: "Tender's Gloves", skill: 'leatherwork', level: 23, in: { leather_miretan: 2, pt_tendingmoss: 2 }, base: 'lth_gloves', tier: 2, stat: 'regen', xp: 215, time: 3.4 },
  ],
  talismans: [
    { id: 'tal_shingle', name: 'Shingle Band', base: 'ring', level: 10, tier: 1, xp: 85, inputs: [{ id: 'pt_shinglespine', qty: 2 }, { id: 'ore_copper', qty: 1 }], virtue: 'lifeOnHit', trophy: 'Two spines bent round raw copper: it takes a little back each time.', look: 'ringspines~#d4854a#9aa07a' },
    { id: 'tal_milktooth', name: 'Milk-Tooth Band', base: 'ring', level: 11, tier: 1, xp: 90, inputs: [{ id: 'pt_milktooth', qty: 2 }, { id: 'ore_copper', qty: 1 }], virtue: 'crit', trophy: "A whelp's first teeth in raw copper: small bites, well placed.", look: 'ringteeth~#d4854a#f4ecd8' },
    { id: 'tal_greeneye', name: 'Green Eye Locket', base: 'amulet', level: 13, tier: 1, xp: 100, inputs: [{ id: 'fd_verdigris', qty: 1 }, { id: 'pt_slimepip', qty: 1 }, { id: 'ore_copper', qty: 1 }], virtue: 'regen', trophy: 'A warm pip under a green bloom: it keeps a small life going, and now that life is yours.', look: 'cordeye~#c9743e#58b46a' },
    { id: 'tal_silverspine', name: 'Silverspine Pendant', base: 'amulet', level: 17, tier: 2, xp: 190, inputs: [{ id: 'trap_silverquill', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'crit', trophy: 'Two silver quills crossed on iron: they ring when there is an opening.', look: 'cordquills+spark~#8b8d99#dfe6f2' },
    { id: 'tal_toadstone', name: 'Toadstone Band', base: 'ring', level: 22, tier: 2, xp: 220, inputs: [{ id: 'pt_toadstone', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'goldFind', trophy: 'Two toadstones, kept for company: coins seem to want some too.', look: 'ringtwins~#8b8d99#b8923e' },
    { id: 'tal_lampmoth', name: 'Lampmoth Locket', base: 'amulet', level: 23, tier: 2, xp: 230, inputs: [{ id: 'pt_lampdust', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'xpGain', trophy: 'Wing-dust under glass-clear horn: you see the lesson before it lands.', look: 'cordmoth~#8b8d99#e8cf8a' },
    { id: 'tal_hollintine', name: 'Hollin Pendant', base: 'amulet', level: 25, tier: 2, xp: 250, inputs: [{ id: 'pt_hollintine', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'moveSpeed', trophy: 'Two tines, still pointing at the next hill.', look: 'cordtines~#6a5a3c#c9ae82' },
    { id: 'tal_mistpearl', name: 'Mistpearl Band', base: 'ring', level: 26, tier: 2, xp: 260, inputs: [{ id: 'sn_mistpearl', qty: 2 }, { id: 'ore_iron', qty: 1 }], virtue: 'regen', trophy: 'Two pearls the Greyrun left: always damp, always mending.', look: 'ringtwins:wax~#6f8f99#dbe8ea' },
    { id: 'tal_caddis', name: 'Caddis Pendant', base: 'amulet', level: 27, tier: 2, xp: 290, inputs: [{ id: 'fd_caddis', qty: 2 }, { id: 'pt_unblinking', qty: 1 }, { id: 'ore_iron', qty: 1 }], virtue: 'magicFind', trophy: "A grub's jewels round an eye that misses nothing: neither will you.", look: 'cordgrains~#8b8d99#58b0a0' },
  ],
  rows: [
    { id: 'cook_roemash', skill: 'cooking', level: 9, in: { fd_shoalroe: 1, crop_hearthroot: 1 }, out: 'bait_rootmash', n: 3, xp: 30, time: 1.8, name: 'Stretch a mash with roe' },
    { id: 'tan_wrap_ruff', skill: 'leatherwork', level: 10, in: { pt_wolfruff: 1, resin_pine: 2 }, out: 'kit_mend_0', xp: 44, time: 2.2, name: 'Wind a ruff wrap' },
    { id: 'brew_rimguard', skill: 'alchemy', level: 11, in: { pt_shellrim: 1, herb_dawnpetal: 2 }, out: 'pot_quillguard', xp: 60, time: 2.4, name: 'Simmer a shell-rim tonic' },
    { id: 'brew_latehand', skill: 'alchemy', level: 11, in: { fd_latebud: 1, herb_dawnpetal: 1 }, out: 'pot_swift', xp: 40, time: 2.4, name: 'Steep a late bud' },
    { id: 'wood_snare_spine', skill: 'woodcraft', level: 7, in: { plank_pine: 1, pt_shinglespine: 1 }, out: 'snare_braided', xp: 42, time: 2.2, name: 'Barb a snare with a spine' },
    { id: 'mason_hone_gullet', skill: 'stonewright', level: 21, in: { blk_slate: 1, pt_gulletstone: 1, hide: 1 }, out: 'hone_slate', n: 2, xp: 120, time: 2.6, name: 'Cut hones on a gullet stone' },
    { id: 'brew_tendingmoss', skill: 'alchemy', level: 21, in: { pt_tendingmoss: 1, herb_mirewort: 2 }, out: 'pot_heal_2', n: 2, xp: 90, time: 2.4, name: 'Steep tending moss' },
    { id: 'smelt_rose', skill: 'smithing', level: 22, in: { fd_ironrose: 1, ore_iron: 2 }, out: 'bar_iron', n: 2, xp: 60, time: 2.6, name: 'Melt an iron rose down' },
    { id: 'forge_kit_rose', skill: 'smithing', level: 24, in: { fd_ironrose: 1, bar_iron: 1, hide: 2 }, out: 'kit_mend_1', n: 2, xp: 150, time: 2.6, name: 'Break an iron rose for rivets' },
  ],
};
