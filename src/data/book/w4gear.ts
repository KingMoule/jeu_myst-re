import type { Shelf } from '../itembook';

/** Items 2, wave 4 (docs/design/items2.md), §5.4: named gear and talismans, and the rows of §5.5 that make an older good. `patterns`, `talismans`, `rows`. */
export const W4_GEAR: Shelf = {
  patterns: [
    { id: 'pat_muskhood', name: 'Lanternvole Hood', skill: 'leatherwork', level: 29, in: { leather_miretan: 2, trap_lanternmusk: 1 }, base: 'lth_hood', tier: 2, stat: 'magicFind', xp: 260, time: 3.6 },
  ],
  talismans: [
    { id: 'tal_glowring', name: 'Glowring Band', base: 'ring', level: 36, tier: 3, xp: 410, inputs: [{ id: 'crop_undercap', qty: 2 }, { id: 'ore_cobalt', qty: 1 }], virtue: 'regen', trophy: 'Undercap thread wound on cobalt: it goes on growing, and takes you with it.' },
    { id: 'tal_ashtail', name: 'Ashveil Band', base: 'ring', level: 49, tier: 4, xp: 800, inputs: [{ id: 'trap_ashtail', qty: 1 }, { id: 'ore_star', qty: 1 }], virtue: 'lifeOnHit', trophy: 'A tail that was never where you struck: now you are not either, quite.' },
    { id: 'tal_hushwing', name: 'Hushwing Pendant', base: 'amulet', level: 58, tier: 4, xp: 1000, inputs: [{ id: 'trap_hushfeather', qty: 1 }, { id: 'ore_star', qty: 1 }], virtue: 'moveSpeed', trophy: 'The feather makes no sound, and by and by neither do you.' },
  ],
  rows: [
    { id: 'ench_condense_bright', skill: 'enchanting', level: 14, in: { mote_faint: 3 }, out: 'mote_bright', xp: 30, time: 1.8, name: 'Press faint motes together' },
    { id: 'ench_condense_radiant', skill: 'enchanting', level: 33, in: { mote_bright: 4 }, out: 'mote_radiant', xp: 130, time: 2.4, name: 'Press bright motes together' },
    { id: 'brew_dawnroot', skill: 'alchemy', level: 9, in: { root_dawnpetal: 2, herb_dawnpetal: 1 }, out: 'pot_heal_1', n: 2, xp: 34, time: 2.2, name: 'Simmer dawnpetal root' },
    { id: 'cook_dawnroot', skill: 'cooking', level: 10, in: { root_dawnpetal: 1, fish_perch: 2 }, out: 'food_rootstew', n: 2, xp: 40, time: 2, name: 'Stew perch with dawnpetal root' },
    { id: 'tan_cure_ochre', skill: 'leatherwork', level: 10, in: { hide: 2, ore_ochre: 1 }, out: 'leather_barktan', n: 2, xp: 30, time: 2.2, name: 'Rub hides with ochre' },
    { id: 'smelt_ochre', skill: 'smithing', level: 10, in: { ore_copper: 4, ore_ochre: 1 }, out: 'bar_copper', n: 3, xp: 27, time: 2.8, name: 'Flux copper with ochre' },
    { id: 'brew_stalk', skill: 'alchemy', level: 22, in: { stalk_mirewort: 3, hide: 1 }, out: 'pot_bark', n: 2, xp: 75, time: 2.6, name: 'Boil mirewort stalks' },
    { id: 'mason_hone_lead', skill: 'stonewright', level: 23, in: { blk_slate: 2, ore_lead: 1 }, out: 'hone_burl', n: 2, xp: 88, time: 2.6, name: 'Bed a hone in lead' },
    { id: 'smelt_lead', skill: 'smithing', level: 23, in: { ore_iron: 4, ore_lead: 1 }, out: 'bar_iron', n: 3, xp: 70, time: 2.8, name: 'Flux iron with lead' },
    { id: 'cook_eggbarbel', skill: 'cooking', level: 29, in: { fish_barbel: 2, croft_egg: 1 }, out: 'food_barbel', n: 2, xp: 80, time: 2.2, name: 'Coat a barbel in egg' },
    { id: 'cook_undercap', skill: 'cooking', level: 36, in: { crop_undercap: 1, fish_pike: 2, herb_mirewort: 1 }, out: 'food_larderstew', n: 2, xp: 180, time: 2.6, name: 'Stew undercaps with pike' },
    { id: 'cook_tenchpepper', skill: 'cooking', level: 39, in: { fish_tench: 2, crop_cinderpepper: 1 }, out: 'food_pepperpike', n: 2, xp: 190, time: 2.6, name: 'Pepper a tench' },
    { id: 'brew_sapward', skill: 'alchemy', level: 39, in: { sap_ember: 1, trap_quill: 4 }, out: 'pot_ward', xp: 185, time: 2.8, name: 'Set quills in ember sap' },
    { id: 'brew_charheal', skill: 'alchemy', level: 39, in: { bark_char: 1, herb_emberthistle: 1 }, out: 'pot_heal_3', xp: 120, time: 2.4, name: 'Strain an elixir through char' },
    { id: 'smelt_cru_3', skill: 'smithing', level: 39, in: { ore_cobalt: 8, ware_crucible_vitriol: 1 }, out: 'bar_cobalt', n: 6, xp: 470, time: 6.4, name: 'Smelt cobalt in a vitriol crucible' },
    { id: 'tan_cure_vitriol', skill: 'leatherwork', level: 41, in: { hide: 5, ore_vitriol: 1 }, out: 'leather_smoke', n: 2, xp: 135, time: 2.4, name: 'Cure hides blue' },
    { id: 'cook_tenchsap', skill: 'cooking', level: 42, in: { fish_tench: 2, sap_ember: 1 }, out: 'food_pepperpike', n: 2, xp: 195, time: 2.6, name: 'Glaze a tench' },
    { id: 'brew_gloomheal', skill: 'alchemy', level: 46, in: { crop_gloomroot: 1, herb_rimebell: 2 }, out: 'pot_heal_4', n: 2, xp: 230, time: 2.8, name: 'Press a gloomroot' },
    { id: 'wood_snare_gum', skill: 'woodcraft', level: 49, in: { gum_ironbark: 1, plank_ash: 1, trap_emberpelt: 1 }, out: 'snare_emberwire', xp: 320, time: 3, name: 'Bind a snare with ironbark gum' },
    { id: 'mason_hone_sky', skill: 'stonewright', level: 52, in: { ore_skyslag: 2, blk_slate: 1 }, out: 'hone_star', n: 2, xp: 250, time: 2.8, name: 'Cut a hone of sky slag' },
    { id: 'tan_cure_gum', skill: 'leatherwork', level: 49, in: { hide: 3, gum_ironbark: 1, frost_shard: 1 }, out: 'leather_rime', n: 2, xp: 235, time: 2.6, name: 'Cure hides in ironbark gum' },
    { id: 'brew_dewheal', skill: 'alchemy', level: 49, in: { dew_rimebell: 2, herb_rimebell: 1 }, out: 'pot_heal_4', n: 2, xp: 240, time: 2.8, name: 'Fill a philter with dew' },
    { id: 'smelt_sky', skill: 'smithing', level: 48, in: { ore_star: 4, ore_skyslag: 1 }, out: 'bar_star', n: 3, xp: 330, time: 3, name: 'Flux starmetal with sky slag' },
    { id: 'forge_kit_sky', skill: 'smithing', level: 49, in: { ore_skyslag: 1, plank_ash: 1 }, out: 'kit_mend_3', n: 4, xp: 270, time: 2.8, name: 'Pack a kit with sky slag' },
    { id: 'cook_eelgourd', skill: 'cooking', level: 55, in: { fish_glasseel: 2, crop_frostgourd: 1 }, out: 'food_gourdfeast', xp: 400, time: 3, name: 'Roast eel in a frostgourd' },
    { id: 'brew_flask_4', skill: 'alchemy', level: 55, in: { herb_rimebell: 8, ware_flask_sky: 1 }, out: 'pot_heal_4', n: 5, xp: 1250, time: 6, name: 'Brew a sky-glazed flask full' },
  ],
};
