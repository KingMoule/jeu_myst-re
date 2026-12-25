import type { Cell, Col, Entry, ListPage, Navbox, Need, Page, PageKind, Ref, Row, Section } from '../../src/game/wikitypes';

/**
 * Pages of the Marchbook as the core will hand them over (docs/design/wiki2.md §4): one of each kind of release 1, for the
 * frame and the renderer to be built and tested on. The ids are real; the counts and prices are made up. `FIXTURES` and
 * `FIXTURE_LISTS` by id, `FIXTURE_KNOWN` for the search, the lists and the main page.
 */

const r = (id: string, text: string, row?: string): Ref => ({ id, text, ...(row && { row }) });
/** What the player's record names and has no page. */
const plain = (text: string): Ref => ({ id: '', text });
const list = (id: string, text: string, chip?: string): Ref => ({ id: `list.${id}`, text, ...(chip && { chip }) });
const HOME = r('home', 'Main page');
const need = (id: string, n: number, have: number, vault?: number): Need => ({ id, need: n, have, ...(vault && { vault }) });
const mat = (id: string, text: string) => r(`item.${id}`, text);
const col = (key: string, title: string, p: 1 | 2 | 3 = 1, num = false): Col => ({ key, title, p, ...(num && { num }) });
const row = (id: string, cells: Cell[], more: Partial<Row> = {}): Row => ({ id, cells, ...more });
const entry = (kind: PageKind, key: string, title: string, under: string, door: Entry['door'], cats: string[] = [], alias: Entry['alias'] = []): Entry => ({ id: `${kind}.${key}`, kind, key, title, under, door, cats, alias });
const words = (id: 'signs' | 'life' | 'tale' | 'truth', title: string): Section => ({ id, title, words: id });

const GREENWOOD = r('land.1', 'The Greenwood');
const SMITHING = r('skill.smithing', 'Smithing');
const MINING = r('skill.mining', 'Mining');
const FORGE = list('making.forge', 'Forge');
const COPPER_BAR = mat('bar_copper', 'Copper Bar');
const COPPER_ORE = mat('ore_copper', 'Copper Ore');
const HIDE = mat('hide', 'Rough Hide');
const FOUND: Col[] = [col('thing', 'Thing'), col('came', 'Came'), col('often', 'How often', 2), col('all', 'In all', 3, true), col('price', 'Price', 2, true)];
const beast = (id: string, name: string) => r(`beast.${id}`, name);

const beastNav: Navbox = {
  title: 'Beasts of the Greenwood',
  rows: [{ label: '', refs: [beast('moss_slime', 'Moss Slime'), beast('boar', 'Thornback Boar'), beast('thicket_whelp', 'Thicket Whelp'), beast('stonebrow_ram', 'Stonebrow Ram'), beast('wolf', 'Grey Wolf'), beast('bandit', 'Hedge Bandit')] }],
};

// ------------------------------------------------------------------ a beast, known to the last rank, with a long table
const wolf: Page = {
  entry: entry('beast', 'wolf', 'Grey Wolf', 'Beast of the Greenwood', 'yours', ['list.beasts', 'list.beasts#land.1'], [{ text: 'grey wolves' }]),
  crumbs: [HOME, list('beasts', 'Beasts'), list('beasts', 'The Greenwood', 'land.1')],
  picture: { kind: 'beast', key: 'wolf' },
  gilt: true,
  facts: [
    { label: 'Land', value: GREENWOOD },
    { label: 'Habit', value: 'Hunts in packs: strike one and the others come.' },
    { label: 'Levels', value: 'Level 7 and up' },
    { label: 'Haunts', value: 'North of the Old Lookout' },
    { label: 'Health', value: '214 at level 7' },
    { label: 'Blow', value: '13 at level 7' },
    { label: 'Felled', value: 312 },
    { label: 'Elites felled', value: 9 },
    { label: '', value: { act: 'mark', arg: 'wolf', text: 'Mark on map' } },
  ],
  lead: '**Grey Wolf** is a beast of [[land.1|the Greenwood]].',
  sections: [
    {
      id: 'left', title: 'What it has left you', text: '312 felled, about 7 g each.',
      table: {
        id: 'left', cols: FOUND, sort: '-came', first: 10, note: 'A dash: too few yet to say how often.',
        rows: [
          row('unique.thorncoat', [plain('Thorncoat'), 'once', null, 1, null], { gilt: true }),
          row('set.wayfarer', [plain("Wayfarer's Boots"), 'twice', null, 2, null], { gilt: true }),
          row('hide', [HIDE, '131 of 312', 'about 2 in 5', 158, 4.2]),
          row('pt_wolfruff', [mat('pt_wolfruff', 'Wolf Ruff'), '34 of 312', 'about 1 in 9', 34, 11]),
          row('essence', [mat('essence', 'Monster Essence'), '22 of 312', 'about 1 in 14', 22, 9.5]),
          row('food_minnow', [mat('food_minnow', 'Grilled Minnow'), '12 of 312', 'about 1 in 26', 15, 6.1]),
          row('mote_faint', [mat('mote_faint', 'Faint Mote'), '6 of 312', 'about 1 in 52', 6, 13]),
          row('pot_heal_1', [mat('pot_heal_1', 'Mending Tonic'), '5 of 312', 'about 1 in 62', 5, 15.4]),
          row('herb_dawnpetal', [mat('herb_dawnpetal', 'Dawnpetal'), '3 of 312', 'about 1 in 104', 4, 2.9]),
          row('champion_fang', [mat('champion_fang', "Champion's Fang"), 'twice', null, 2, 64]),
          row('seed_hearthroot', [mat('seed_hearthroot', 'Hearthroot Seeds'), 'before you counted', null, null, 5]),
          row('snare_braided', [mat('snare_braided', 'Braided Snare'), 'before you counted', null, null, 8.8]),
        ],
      },
    },
    {
      id: 'elites', title: 'From its elites', text: '9 felled, about 31 g each.',
      table: { id: 'elites', cols: FOUND, rows: [row('hide', [HIDE, '7 times', null, 13, 4.2]), row('mote_faint', [mat('mote_faint', 'Faint Mote'), 'twice', null, 2, 13])] },
    },
    { id: 'gear', title: 'Arms and armour', table: { id: 'gear', cols: [col('base', 'Piece'), col('n', 'Left you', 1, true)], rows: [row('lth_hood', [r('gear.lth_hood', 'Hood'), 6]), row('bow', [r('gear.bow', 'Bow'), 4]), row('ring', [r('gear.ring', 'Ring'), 1])] } },
    words('signs', 'Signs of it'),
    { id: 'where', title: 'Where it is', table: { id: 'where', cols: [col('land', 'Land'), col('levels', 'Levels'), col('haunts', 'Haunts', 2), col('mark', '')], rows: [row('land.1', [GREENWOOD, 'Level 7 and up', 'North of the Old Lookout', { act: 'mark', arg: 'wolf', text: 'Mark on map' }])] } },
    words('life', 'How it lives'),
    words('tale', 'What is said of it'),
    words('truth', 'The last word'),
  ],
  nav: [beastNav],
  see: [GREENWOOD, HIDE, r('place.gw_lookout', 'The Old Lookout'), beast('thicket_whelp', 'Thicket Whelp')],
  cats: [list('beasts', 'Beasts'), list('beasts', 'The Greenwood', 'land.1')],
};

/** The same day one: a kill, nothing left, nothing more known. */
const boar: Page = {
  entry: entry('beast', 'boar', 'Thornback Boar', 'Beast of the Greenwood', 'yours', ['list.beasts', 'list.beasts#land.1']),
  crumbs: wolf.crumbs,
  picture: { kind: 'beast', key: 'boar' },
  facts: [
    { label: 'Land', value: GREENWOOD },
    { label: 'Habit', value: 'Charges when it is hurt.' },
    { label: 'Levels', value: null },
    { label: 'Felled', value: 1 },
    { label: 'Next page of notes', value: 'up to 4 more kills' },
  ],
  lead: '**Thornback Boar** is a beast of [[land.1|the Greenwood]].',
  sections: [
    { id: 'left', title: 'What it has left you', text: '1 felled.', stub: 'Nothing yet but the coin.' },
    { id: 'where', title: 'Where it is', stub: 'Not noted yet: up to 11 more kills.' },
  ],
  nav: [beastNav],
  see: [GREENWOOD],
  cats: wolf.cats,
};

// ------------------------------------------------------------------ a great one
const mossback: Page = {
  entry: entry('boss', 'wb_mossback', 'Old Mossback', 'Great one of the Greenwood', 'yours', ['list.greats']),
  crumbs: [HOME, list('greats', 'Great ones')],
  picture: { kind: 'boss', key: 'wb_mossback' },
  facts: [{ label: 'Land', value: GREENWOOD }, { label: 'Felled', value: 4 }, { label: 'Next page of notes', value: '2 more kills' }],
  lead: '**Old Mossback** is one of the great ones, of [[land.1|the Greenwood]].',
  sections: [
    words('signs', 'How it comes'),
    { id: 'left', title: 'What it has left you', text: '4 felled, about 420 g each.', table: { id: 'left', cols: FOUND, rows: [row('wb_heartstone', [mat('wb_heartstone', 'Colossus Heartstone'), '3 times', null, 3, 410]), row('mote_bright', [mat('mote_bright', 'Bright Mote'), 'twice', null, 9, 38])] } },
    words('life', 'What it was'),
  ],
  nav: [{ title: 'The great ones', rows: [{ label: '', refs: [r('boss.wb_mossback', 'Old Mossback'), r('boss.gw_den', 'Old Rootgrubber')] }] }],
  see: [GREENWOOD, mat('wb_heartstone', 'Colossus Heartstone')],
  cats: [list('greats', 'Great ones')],
};

// ------------------------------------------------------------------ a resource with something to choose at it
const pine: Page = {
  entry: entry('res', 'tree_pine', 'Pine Tree', 'Tree, Logging 1', 'yours', ['list.res.logging'], [{ text: 'pine trees' }]),
  crumbs: [HOME, list('res.logging', 'Trees')],
  picture: { kind: 'res', key: 'tree_pine' },
  facts: [
    { label: 'Trade', value: r('skill.logging', 'Logging') },
    { label: 'Level', value: 1 },
    { label: 'Gives', value: mat('log_pine', 'Pine Log') },
    { label: 'XP', value: 12 },
    { label: 'Land', value: GREENWOOD },
    { label: 'Taken', value: 240 },
    { label: '', value: { act: 'way', arg: 'node:tree_pine', text: 'Show me the way' } },
    { label: 'Next page of notes', value: '60 more harvests' },
  ],
  lead: '**Pine Tree** is a tree worked with [[skill.logging|Logging]] from level 1. It gives [[item.log_pine|Pine Log]].',
  sections: [
    { id: 'gives', title: 'What it gives', table: { id: 'gives', cols: FOUND, rows: [row('log_pine', [mat('log_pine', 'Pine Log'), 'every time', null, 268, 2.1]), row('cur_x', [plain('Amber Beetle'), 'once', null, 1, 160])] } },
    {
      id: 'aims', title: 'What you can work it for',
      table: {
        id: 'aims', sort: 'level', note: 'XP a minute: at your level, with your speed and your XP bonuses.',
        cols: [col('good', 'Good'), col('level', 'Level', 1, true), col('rate', 'XP a minute', 1, true), col('xp', 'XP', 3, true), col('time', 'Time', 3, true), col('gear', 'Gear', 2)],
        rows: [
          row('log_pine', [mat('log_pine', 'Pine Log'), 1, 341, 12, '2.1 s', '']),
          row('resin_pine', [mat('resin_pine', 'Pine Resin'), 6, 366, 17, '2.8 s', '']),
          row('log_pitch', [mat('log_pitch', 'Pitchwood'), 11, null, 24, '4 s', '']),
        ],
      },
    },
    words('signs', 'Where to look'),
    { id: 'hands', title: 'What your hands know', table: { id: 'hands', cols: [col('at', 'Harvests', 1, true), col('what', 'What it does')], rows: [row('1', [30, 'Pines fall 5% faster to you.']), row('2', [120, 'Now and then a second log.']), row('3', [400, 'Next: one swing in ten takes no time.'])] } },
    words('life', 'How it grows'),
  ],
  nav: [{ title: 'Trees', rows: [{ label: '', refs: [r('res.tree_pine', 'Pine Tree'), r('res.tree_oak', 'Oak Tree')] }] }],
  see: [r('skill.logging', 'Logging'), mat('plank_pine', 'Pine Plank')],
  cats: [list('res.logging', 'Trees'), list('res.logging', 'Can work', 'can')],
};

// ------------------------------------------------------------------ goods: a bar, a dish, and one that only a recipe names
const barNav: Navbox = { title: 'Bars', rows: [{ label: '', refs: [COPPER_BAR, mat('bar_iron', 'Iron Bar')] }] };
const bar: Page = {
  entry: entry('item', 'bar_copper', 'Copper Bar', 'Bars', 'yours', ['list.goods', 'list.goods#Bars'], [{ text: 'copper bars' }, { text: 'Smelt copper in a crucible' }]),
  crumbs: [HOME, list('goods', 'All goods'), list('goods', 'Bars', 'Bars')],
  picture: { kind: 'item', key: 'bar_copper' },
  facts: [
    { label: 'Kind', value: list('goods', 'Bars', 'Bars') },
    { label: 'Tier', value: 1 },
    { label: 'Price now', value: '9.4 g' },
    { label: 'General Goods pays', value: '3 g' },
    { label: 'You hold', value: '14 (2 in the Vault)' },
    { label: 'Had in all', value: '50 or more' },
  ],
  lead: '**Copper Bar** is made at the [[list.making.forge|Forge]] from Smithing 1. It is used in 9 things you know of.',
  desc: 'Warm-colored metal, easy to work.',
  sections: [
    {
      id: 'from', title: 'Where from',
      table: {
        id: 'from', cols: [col('from', 'From'), col('how', 'How'), col('level', 'Level', 2), col('came', 'Came to you', 2)],
        rows: [
          row('smelt_1', [FORGE, 'Made', 'Smithing 1', null]),
          row('beast.bandit', [beast('bandit', 'Hedge Bandit'), 'Left by it', '', '4 times']),
          row('post', [plain('Trading Post'), 'Asked from 9 g', '', null]),
        ],
      },
    },
    {
      id: 'made', title: 'How it is made',
      boxes: [
        { id: 'smelt_1', title: 'Copper Bar', facts: [{ label: 'Takes', value: { chips: [need('ore_copper', 2, 31)] } }, { label: 'Gives', value: 1 }, { label: 'At', value: FORGE }, { label: 'Level', value: 'Smithing 1' }, { label: 'XP', value: '14, 23 more to Smithing 13' }, { label: 'Time', value: '2 s' }, { label: '', value: { act: 'goto', arg: 'smelt_1', text: 'Go to it' } }] },
        { id: 'smelt_cru_1', title: 'Smelt copper in a crucible', facts: [{ label: 'Takes', value: { chips: [need('ore_copper', 8, 31), need('ware_crucible', 1, 0)] } }, { label: 'Gives', value: 6 }, { label: 'At', value: FORGE }, { label: 'Level', value: 'Smithing 7' }, { label: 'XP', value: 84 }, { label: 'Time', value: '6.4 s' }] },
      ],
    },
    {
      id: 'for', title: 'What it is for',
      table: {
        id: 'for', first: 10, sort: 'level',
        cols: [col('makes', 'Makes'), col('level', 'Level'), col('where', 'Where', 2), col('takes', 'Takes', 2), col('xp', 'XP', 3, true)],
        rows: [
          row('forge_gift_toastcup', [mat('gift_toastcup', 'Toast-Cup'), 'Smithing 12', FORGE, { chips: [need('bar_copper', 2, 14)] }, 70]),
          row('smith_cuirass_1', [r('gear.cuirass', 'Copper Cuirass', 'smith_cuirass_1'), 'Smithing 8', FORGE, { chips: [need('bar_copper', 4, 14)] }, 120]),
          row('smith_greaves_1', [r('gear.greaves', 'Copper Greaves', 'smith_greaves_1'), 'Smithing 6', FORGE, { chips: [need('bar_copper', 3, 14)] }, 90]),
          row('smith_axe_1', [r('gear.axe', 'Copper Greataxe', 'smith_axe_1'), 'Smithing 5', FORGE, { chips: [need('bar_copper', 3, 14)] }, 90]),
          row('smith_boots_1', [r('gear.boots', 'Copper Boots', 'smith_boots_1'), 'Smithing 4', FORGE, { chips: [need('bar_copper', 1, 14), need('hide', 1, 0)] }, 30]),
          row('smith_sword_1', [r('gear.sword', 'Copper Sword', 'smith_sword_1'), 'Smithing 2', FORGE, { chips: [need('bar_copper', 2, 14)] }, 60]),
        ],
      },
    },
    { id: 'trade', title: 'Trade', table: { id: 'trade', cols: [col('now', 'Price now', 1, true), col('ask', 'Lowest ask', 1, true), col('bid', 'Highest bid', 1, true), col('sold', 'Sold in the last hour', 1, true)], rows: [row('now', [9.4, 9, 8, 37])] } },
    words('tale', 'A word on it'),
  ],
  nav: [barNav],
  see: [COPPER_ORE, SMITHING],
  cats: [list('goods', 'Bars', 'Bars')],
};

const trout: Page = {
  entry: entry('item', 'food_trout', 'Smoked Trout', 'Food', 'shown', ['list.goods', 'list.goods#Food', 'list.food'], [{ text: 'heal' }]),
  crumbs: [HOME, list('food', 'Food')],
  picture: { kind: 'item', key: 'food_trout' },
  facts: [{ label: 'Kind', value: list('food', 'Food') }, { label: 'Tier', value: 2 }, { label: 'Heals', value: 80 }, { label: 'Price now', value: '15.8 g' }, { label: 'General Goods pays', value: '5 g' }, { label: 'You hold', value: 0 }],
  lead: '**Smoked Trout** is sold by General Goods for 38 g, and made at the [[list.making.hearth|Hearth]] from Cooking 15.',
  desc: 'Smoked over oak until the skin crackles.',
  stub: 'This page is a stub. It will grow as you gather, make or find the thing.',
  sections: [{ id: 'from', title: 'Where from', table: { id: 'from', cols: [col('from', 'From'), col('how', 'How'), col('level', 'Level', 2), col('came', 'Came to you', 2)], rows: [row('counter', [plain('General Goods'), 'Sold at 38 g', '', null]), row('post', [plain('Trading Post'), 'Nobody is selling one now', '', null])] } }],
  nav: [{ title: 'Food', rows: [{ label: '', refs: [mat('food_minnow', 'Grilled Minnow'), mat('food_trout', 'Smoked Trout')] }] }],
  see: [mat('fish_trout', 'Raw Trout')],
  cats: [list('food', 'Food'), list('goods', 'Food', 'Food')],
};

/** Behind the door `named`: reached by a link, the search or "Look it up"; in no list and no box. */
const tusk: Page = {
  entry: entry('item', 'pt_boartusk', 'Boar Tusk', 'Monster parts', 'named'),
  crumbs: [HOME, list('goods', 'All goods')],
  picture: { kind: 'item', key: 'pt_boartusk' },
  facts: [{ label: 'Kind', value: 'Monster parts' }, { label: 'Tier', value: 1 }, { label: 'Price now', value: '12 g' }, { label: 'General Goods pays', value: '4 g' }, { label: 'You hold', value: 0 }],
  lead: '**Boar Tusk** is used in 2 things you know of.',
  stub: 'This page is a stub. It will grow as you gather, make or find the thing.',
  sections: [
    { id: 'from', title: 'Where from', stub: 'You have not found where it comes from yet.', table: { id: 'from', cols: [col('from', 'From'), col('how', 'How')], rows: [row('post', [plain('Trading Post'), 'Asked from 12 g'])] } },
    { id: 'for', title: 'What it is for', table: { id: 'for', cols: bar.sections[2].table!.cols, rows: [row('pat_tuskaxe', [r('gear.axe', 'Tuskbeard Axe', 'pat_tuskaxe'), 'Smithing 11', FORGE, { chips: [need('bar_copper', 3, 14), need('pt_boartusk', 2, 0)] }, 120])] } },
  ],
  nav: [],
  see: [r('gear.axe', 'Greataxe')],
  cats: [],
};

// ------------------------------------------------------------------ a gear base
const GEAR_COLS: Col[] = [col('piece', 'Piece'), col('level', 'Level', 1, true), col('takes', 'Takes', 2), col('ilvl', 'Item level', 3, true), col('dmg', 'Damage', 1, true)];
const sword: Page = {
  entry: entry('gear', 'sword', 'Sword', 'Weapon', 'yours', ['list.gear.weapon'], [{ text: 'Copper Sword', row: 'smith_sword_1' }, { text: 'Iron Sword', row: 'smith_sword_2' }, { text: 'Iron Rose', row: 'pat_rosesword' }, { text: 'swords' }]),
  crumbs: [HOME, list('gear.weapon', 'Weapons')],
  picture: { kind: 'gear', key: 'sword' },
  facts: [{ label: 'Slot', value: list('gear.weapon', 'Weapon') }, { label: 'Hand', value: 'One hand' }, { label: 'Reach', value: 1.5 }, { label: 'Speed', value: 1.1 }, { label: 'Made at', value: FORGE }],
  lead: '**Sword** is a weapon made at the [[list.making.forge|Forge]].',
  sections: [
    { id: 'metal', title: 'By metal', table: { id: 'metal', cols: GEAR_COLS, note: 'Damage: of a Common piece made at your skill now.', rows: [row('smith_sword_1', ['Copper Sword', 2, { chips: [need('bar_copper', 2, 14)] }, 6, 17]), row('smith_sword_2', ['Iron Sword', 16, { chips: [need('bar_iron', 2, 0)] }, 16, 34])] } },
    { id: 'named', title: 'Named patterns', table: { id: 'named', cols: [...GEAR_COLS, col('does', 'What it does', 2)], rows: [row('pat_rosesword', ['Iron Rose', 27, { chips: [need('bar_iron', 2, 0), need('fd_ironrose', 1, 0), need('fd_caddis', 1, 0)] }, 24, 49, 'Bleeds what it strikes.'])] } },
    { id: 'quality', title: 'How quality works', text: 'Every craft rolls its quality: the more your skill is over the level asked, the better the odds.\nAn item level comes from the tier and your skill; damage, armour and health follow from it.\nA higher quality adds more properties and a little to the numbers.' },
  ],
  nav: [{ title: 'Weapons', rows: [{ label: '', refs: [r('gear.sword', 'Sword'), r('gear.axe', 'Greataxe'), r('gear.bow', 'Bow'), r('gear.staff', 'Staff')] }] }],
  see: [SMITHING, COPPER_BAR],
  cats: [list('gear.weapon', 'Weapons'), list('gear.weapon', 'Can make', 'can')],
};

// ------------------------------------------------------------------ a trade, with its level table
const LEVELS: [number, Ref[], string][] = [
  [1, [COPPER_BAR], 'Goods'], [2, [r('gear.sword', 'Copper Sword', 'smith_sword_1')], 'Arms'], [3, [r('gear.helm', 'Copper Helm', 'smith_helm_1')], 'Armour'],
  [4, [r('gear.gauntlets', 'Copper Gauntlets', 'smith_gauntlets_1'), r('gear.boots', 'Copper Boots', 'smith_boots_1')], 'Armour'],
  [5, [r('gear.axe', 'Copper Greataxe', 'smith_axe_1')], 'Arms'], [6, [r('gear.greaves', 'Copper Greaves', 'smith_greaves_1')], 'Armour'], [7, [r('item.bar_copper', 'Smelt copper in a crucible', 'smelt_cru_1')], 'Goods'],
  [8, [r('gear.cuirass', 'Copper Cuirass', 'smith_cuirass_1')], 'Armour'], [9, [mat('tool_paringhook', 'Paring Hook')], 'Goods'], [11, [r('gear.axe', 'Tuskbeard Axe', 'pat_tuskaxe')], 'Arms'],
];
const AHEAD_ROWS: [number, Ref[], string][] = [
  [14, [r('gear.helm', "Hedge-King's Helm", 'pat_tokenhelm')], 'Armour'], [15, [mat('bar_iron', 'Iron Bar')], 'Goods'], [16, [r('gear.sword', 'Iron Sword', 'smith_sword_2')], 'Arms'], [16, [mat('kit_mend_1', 'Rivet Pouch')], 'Goods'],
  [17, [r('gear.helm', 'Iron Helm', 'smith_helm_2')], 'Armour'], [19, [r('gear.axe', 'Iron Greataxe', 'smith_axe_2')], 'Arms'], [22, [r('gear.cuirass', 'Iron Cuirass', 'smith_cuirass_2')], 'Armour'],
];
const smithing: Page = {
  entry: entry('skill', 'smithing', 'Smithing', 'Trade', 'yours', ['list.trades'], [{ text: 'smith' }]),
  crumbs: [HOME, list('trades', 'Trades')],
  picture: { kind: 'skill', key: 'smithing' },
  facts: [{ label: 'Your level', value: 12 }, { label: 'To level 13', value: '310 xp' }, { label: 'Worked at', value: FORGE }, { label: 'Best you can make', value: mat('gift_toastcup', 'Toast-Cup') }],
  lead: '**Smithing** is worked at the [[list.making.forge|Forge]]. You stand at level 12.',
  desc: 'Smelt ore and forge weapons and armor at the Forge.',
  sections: [
    {
      id: 'levels', title: 'What each level opens', text: 'Every level gives a better item level to what you forge, and better odds of quality.',
      table: {
        id: 'levels', cols: [col('level', 'Level', 1, true), col('opens', 'Opens'), col('kind', 'Kind', 2)], note: 'Shown up to 15 levels past your own.',
        rows: [...LEVELS.map(([l, refs, kind], i) => row(`${l}.${i}`, [l, refs, kind])), row('you', [12, 'You are here', ''], { lit: true }), row('12.0', [12, [mat('gift_toastcup', 'Toast-Cup')], 'Goods']), ...AHEAD_ROWS.map(([l, refs, kind], i) => row(`${l}.a${i}`, [l, refs, kind]))],
      },
    },
    words('signs', 'How it is begun'),
    { id: 'feeds', title: 'What it feeds', table: { id: 'feeds', cols: [col('trade', 'Trade'), col('with', 'With')], rows: [row('leatherwork', [r('skill.leatherwork', 'Leatherwork'), [COPPER_BAR]]), row('talismanry', [r('skill.talismanry', 'Talismanry'), [COPPER_BAR, mat('bar_iron', 'Iron Bar')]])] } },
    { id: 'works', title: 'Works of your hands', table: { id: 'works', cols: [col('good', 'Good'), col('had', 'Had', 1, true)], rows: [row('bar_copper', [COPPER_BAR, '50 or more'])] } },
  ],
  nav: [{ title: 'Trades', rows: [{ label: 'Gathering', refs: [MINING, r('skill.logging', 'Logging'), r('skill.fishing', 'Fishing')] }, { label: 'Making', refs: [SMITHING, r('skill.cooking', 'Cooking'), r('skill.alchemy', 'Alchemy')] }] }],
  see: [MINING, COPPER_ORE],
  cats: [list('trades', 'Trades')],
};

// ------------------------------------------------------------------ a land and a place
const greenwood: Page = {
  entry: entry('land', '1', 'The Greenwood', 'Land', 'yours', ['list.lands']),
  crumbs: [HOME, list('lands', 'Lands')],
  picture: { kind: 'land', key: '1' },
  facts: [{ label: 'Levels', value: '1 to 14' }, { label: 'Pages opened there', value: 11 }, { label: 'Next page of notes', value: '2 more pages' }],
  lead: '**The Greenwood** is a land of levels 1 to 14.',
  desc: 'Old forest around the town.',
  sections: [
    { id: 'creatures', title: 'Creatures', table: { id: 'creatures', sort: 'level', cols: [col('name', 'Creature'), col('level', 'Level', 1, true), col('habit', 'Habit', 3), col('felled', 'Felled', 1, true)], rows: [row('beast.moss_slime', [beast('moss_slime', 'Moss Slime'), 1, 'Leaves a burning trail.', 88]), row('beast.boar', [beast('boar', 'Thornback Boar'), null, 'Charges when it is hurt.', 1]), row('beast.wolf', [beast('wolf', 'Grey Wolf'), 7, 'Hunts in packs.', 312])] } },
    { id: 'grows', title: 'What grows and lies there', table: { id: 'grows', sort: 'level', cols: [col('name', 'Name'), col('trade', 'Trade'), col('level', 'Level', 1, true), col('gives', 'Gives', 2), col('taken', 'Taken', 2, true)], rows: [row('res.tree_pine', [r('res.tree_pine', 'Pine Tree'), r('skill.logging', 'Logging'), 1, mat('log_pine', 'Pine Log'), 240]), row('res.rock_copper', [r('res.rock_copper', 'Copper Vein'), MINING, 1, COPPER_ORE, 90])] } },
    { id: 'places', title: 'Places found', table: { id: 'places', cols: [col('place', 'Place')], rows: [row('place.gw_lookout', [r('place.gw_lookout', 'The Old Lookout')])] } },
    words('signs', 'The way in'),
    words('life', 'How it came to be'),
  ],
  nav: [{ title: 'Lands', rows: [{ label: '', refs: [GREENWOOD, r('land.2', 'The Mirefen')] }] }],
  see: [],
  cats: [list('lands', 'Lands')],
};
const lookout: Page = {
  entry: entry('place', 'gw_lookout', 'The Old Lookout', 'Place in the Greenwood', 'yours', ['list.places']),
  crumbs: [HOME, list('places', 'Places')],
  picture: { kind: 'place', key: 'gw_lookout' },
  facts: [{ label: 'Land', value: GREENWOOD }],
  lead: '**The Old Lookout** is a place in [[land.1|the Greenwood]].',
  desc: 'A watch platform from the first winters. Its ladder has been patched more times than anyone remembers.',
  sections: [],
  nav: [{ title: 'Places of the Greenwood', rows: [{ label: '', refs: [r('place.gw_lookout', 'The Old Lookout'), r('place.gw_cairn', "Wayfarer's Cairn")] }] }],
  see: [GREENWOOD],
  cats: [list('places', 'Places')],
};

export const FIXTURES: Readonly<Record<string, Page>> = Object.fromEntries([wolf, boar, mossback, pine, bar, trout, tusk, sword, smithing, greenwood, lookout].map((p) => [p.entry.id, p]));

// ------------------------------------------------------------------ lists: a station, a long one, gear, food
const shelf = (id: string, title: string, under = 'List', alias: string[] = []): Entry => entry('list', id, title, under, 'shown', [], alias.map((text) => ({ text })));
const forge: ListPage = {
  entry: shelf('making.forge', 'Forge', 'What is made there'),
  crumbs: [HOME],
  picture: { kind: 'station', key: 'forge' },
  lead: 'What the **Forge** makes, by the level of [[skill.smithing|Smithing]] it asks.',
  facts: [{ label: 'Trade', value: SMITHING }, { label: 'Stands', value: 'In town' }, { label: '', value: { act: 'way', arg: 'station:forge', text: 'Show me the way' } }],
  chips: [{ id: 'ready', name: 'Ready', n: 6 }, { id: 'Bars', name: 'Bars', n: 3 }, { id: 'Arms', name: 'Arms', n: 5 }, { id: 'Armour', name: 'Armour', n: 6 }, { id: 'Tools', name: 'Tools', n: 1 }],
  table: {
    id: 'making.forge', sort: 'level', note: 'XP a minute: at your level, while the goods last.',
    cols: [col('makes', 'Makes'), col('level', 'Level', 1, true), col('takes', 'Takes', 2), col('rate', 'XP a minute at the bench', 2, true), col('xp', 'XP', 3, true)],
    rows: (
      [
        ['smelt_1', COPPER_BAR, 1, [need('ore_copper', 2, 31)], 420, 14, 'Bars', true], ['smith_sword_1', r('gear.sword', 'Copper Sword', 'smith_sword_1'), 2, [need('bar_copper', 2, 14)], 1200, 60, 'Arms', true], ['smith_helm_1', r('gear.helm', 'Copper Helm', 'smith_helm_1'), 3, [need('bar_copper', 2, 14)], 1200, 60, 'Armour', true],
        ['smith_gauntlets_1', r('gear.gauntlets', 'Copper Gauntlets', 'smith_gauntlets_1'), 4, [need('bar_copper', 1, 14), need('hide', 1, 0)], 600, 30, 'Armour', false], ['smith_boots_1', r('gear.boots', 'Copper Boots', 'smith_boots_1'), 4, [need('bar_copper', 1, 14), need('hide', 1, 0)], 600, 30, 'Armour', false],
        ['smith_axe_1', r('gear.axe', 'Copper Greataxe', 'smith_axe_1'), 5, [need('bar_copper', 3, 14)], 1800, 90, 'Arms', true], ['smith_greaves_1', r('gear.greaves', 'Copper Greaves', 'smith_greaves_1'), 6, [need('bar_copper', 3, 14)], 1800, 90, 'Armour', true],
        ['smelt_cru_1', r('item.bar_copper', 'Smelt copper in a crucible'), 7, [need('ore_copper', 8, 31), need('ware_crucible', 1, 0)], 787, 84, 'Bars', false], ['smith_cuirass_1', r('gear.cuirass', 'Copper Cuirass', 'smith_cuirass_1'), 8, [need('bar_copper', 4, 14)], 2400, 120, 'Armour', true],
        ['forge_paringhook', mat('tool_paringhook', 'Paring Hook'), 9, [need('bar_copper', 1, 14), need('pt_boartusk', 1, 0), need('fd_heartflint', 1, 0)], 1500, 70, 'Tools', false], ['pat_tuskaxe', r('gear.axe', 'Tuskbeard Axe', 'pat_tuskaxe'), 11, [need('bar_copper', 3, 14), need('pt_boartusk', 2, 0)], 2117, 120, 'Arms', false],
        ['smelt_2', mat('bar_iron', 'Iron Bar'), 15, [need('ore_iron', 2, 0)], null, 36, 'Bars', false], ['smith_sword_2', r('gear.sword', 'Iron Sword', 'smith_sword_2'), 16, [need('bar_iron', 2, 0)], null, 156, 'Arms', false], ['smith_helm_2', r('gear.helm', 'Iron Helm', 'smith_helm_2'), 17, [need('bar_iron', 2, 0)], null, 156, 'Armour', false],
        ['smith_axe_2', r('gear.axe', 'Iron Greataxe', 'smith_axe_2'), 19, [need('bar_iron', 3, 0)], null, 234, 'Arms', false],
      ] as [string, Ref, number, Need[], number | null, number, string, boolean][]
    ).map(([id, makes, level, chips, rate, xp, kind, ready]) => row(id, [makes, level, { chips }, rate, xp], { tags: ready ? [kind, 'ready'] : [kind] })),
  },
};
const beasts: ListPage = {
  entry: shelf('beasts', 'Beasts', 'List', ['monster', 'monsters', 'creatures']),
  crumbs: [HOME],
  picture: { kind: 'none', key: '' },
  lead: 'Every beast you have felled.',
  facts: [],
  chips: [{ id: 'land.1', name: 'The Greenwood', n: 6 }, { id: 'land.2', name: 'The Mirefen', n: 1 }],
  table: {
    id: 'beasts', sort: 'level', note: 'A dash: not noted yet.',
    cols: [col('name', 'Creature'), col('level', 'Level', 1, true), col('land', 'Land', 2), col('habit', 'Habit', 3), col('felled', 'Felled', 1, true)],
    rows: [
      row('beast.moss_slime', [beast('moss_slime', 'Moss Slime'), 1, GREENWOOD, 'Leaves a burning trail.', 88], { tags: ['land.1'] }),
      row('beast.thicket_whelp', [beast('thicket_whelp', 'Thicket Whelp'), 4, GREENWOOD, 'Hunts in packs.', 26], { tags: ['land.1'] }),
      row('beast.stonebrow_ram', [beast('stonebrow_ram', 'Stonebrow Ram'), 6, GREENWOOD, 'Lowers its head and charges.', 19], { tags: ['land.1'] }),
      row('beast.wolf', [beast('wolf', 'Grey Wolf'), 7, GREENWOOD, 'Hunts in packs.', 312], { tags: ['land.1'], gilt: true }),
      row('beast.bandit', [beast('bandit', 'Hedge Bandit'), 9, GREENWOOD, 'Raises a shield.', 41], { tags: ['land.1'] }),
      row('beast.boar', [beast('boar', 'Thornback Boar'), null, GREENWOOD, 'Charges when it is hurt.', 1], { tags: ['land.1'] }),
      row('beast.siltcoil', [beast('siltcoil', 'Siltcoil'), null, r('land.2', 'The Mirefen'), 'Burrows.', 2], { tags: ['land.2'] }),
    ],
  },
};
const food: ListPage = {
  entry: shelf('food', 'Food', 'List', ['heal', 'eat']),
  crumbs: [HOME, list('goods', 'Goods')],
  picture: { kind: 'none', key: '' },
  lead: 'What is eaten, and how much it heals.',
  facts: [],
  chips: [{ id: 'can', name: 'Can make', n: 2 }, { id: 'carried', name: 'Carried', n: 1 }],
  table: {
    id: 'food', sort: '-heals',
    cols: [col('name', 'Food'), col('heals', 'Heals', 1, true), col('gives', 'Gives', 3), col('level', 'Level to make', 2), col('price', 'Price', 1, true)],
    rows: [
      row('item.food_harvestpie', [mat('food_harvestpie', 'Harvest Pie'), 140, '', 'Cooking 20', 51], {}),
      row('item.food_trout', [mat('food_trout', 'Smoked Trout'), 80, '', 'Cooking 15', 15.8], {}),
      row('item.food_rootstew', [mat('food_rootstew', 'Hearthroot Stew'), 55, '', 'Cooking 5', 13.2], { tags: ['can'] }),
      row('item.food_minnow', [mat('food_minnow', 'Grilled Minnow'), 30, '', 'Cooking 1', 6.1], { tags: ['can', 'carried'] }),
    ],
  },
};
const weapons: ListPage = {
  entry: shelf('gear.weapon', 'Weapons'),
  crumbs: [HOME],
  picture: { kind: 'none', key: '' },
  lead: 'What is swung, drawn or held out, as a Common piece made at your skill.',
  facts: [],
  chips: [{ id: 'can', name: 'Can make', n: 2 }],
  table: {
    id: 'gear.weapon', sort: 'level',
    cols: [col('name', 'Piece'), col('slot', 'Slot', 3), col('level', 'Level to make', 1, true), col('at', 'Made at', 2), col('dmg', 'Damage', 1, true), col('hp', 'Health', 3, true), col('speed', 'Speed', 1, true), col('dps', 'Damage a second', 2, true)],
    rows: [row('smith_sword_1', [r('gear.sword', 'Copper Sword', 'smith_sword_1'), 'Weapon', 2, FORGE, 17, null, 1.1, 18.7], { tags: ['can'] }), row('smith_axe_1', [r('gear.axe', 'Copper Greataxe', 'smith_axe_1'), 'Weapon', 5, FORGE, 29, null, 0.8, 23.2], { tags: ['can'] }), row('smith_sword_2', [r('gear.sword', 'Iron Sword', 'smith_sword_2'), 'Weapon', 16, FORGE, 34, null, 1.1, 37.4])],
  },
};

export const FIXTURE_LISTS: Readonly<Record<string, ListPage>> = Object.fromEntries([forge, beasts, food, weapons].map((p) => [p.entry.id, p]));

const pages = Object.values(FIXTURES).map((p) => p.entry);
/** As `known` gives it. Links of the pages above may lead to things that are not here: treat them as dead only in tests of your own. */
export const FIXTURE_KNOWN: { entries: ReadonlyMap<string, Entry>; listed: readonly Entry[]; lists: readonly Entry[] } = {
  entries: new Map([...pages, ...Object.values(FIXTURE_LISTS).map((l) => l.entry)].map((e) => [e.id, e])),
  listed: pages.filter((e) => e.door !== 'named'),
  lists: Object.values(FIXTURE_LISTS).map((l) => l.entry),
};
