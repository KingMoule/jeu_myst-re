/**
 * Creatures that used to wear the picture of their kind in other colours, each now with a body of its own (by monster
 * id, `LOOKS` in sprites.ts; to the rules they stay the kind they were). All face right. Colours as `monsterSprite`:
 * `c` the body, `H` lit, `C` in shade, `a` its accent, `l` legs, `n` and `e` near black; `s` skin, `k` bone or steel,
 * `b` leather or rag, `r` a light in the eyes.
 */

// people gone wrong: a hedge bandit under a hood, red scarf over the face, a hooked knife
const BANDIT_TOP = [
  '......cccc......',
  '.....cHcccc.....',
  '...cccHccccc....',
  '..cc.cCCsssC....',
  '.....cCsesse....',
  '.....cCaaaaa....',
  '.aaaaaaaaaaaa...',
  'aa..cHcaacccCc..',
  '...cHcccccCccc..',
];
export const BANDIT_ROWS: string[][] = [
  [...BANDIT_TOP, '...cC.bbkbb.cs..', '...s..cCccC..ks.', '......CC.cC..kk.', '......ll.ll...k.', '......ll.ll.....', '......nn.nn.....'],
  [...BANDIT_TOP, '..cC..bbkbb.cs..', '..s...cCccC..ks.', '.....CC..cC..kk.', '.....ll...ll..k.', '....ll.....ll...', '....nn.....nnn..'],
  [...BANDIT_TOP, '...cC.bbkbb.cs..', '....s.cCccC..ks.', '......CCcC...kk.', '......llll....k.', '.....ll.ll......', '.....nn.nnn.....'],
];
// a husk: bent under its own back, the jaw loose, ribs bare, one arm nearly to the ground
const HUSK_TOP = [
  '.........cccc...',
  '........cHcccc..',
  '........ccrccr..',
  '...cccc.cCCccc..',
  '..cHHcccccakak..',
  '.cHcccccc.CCC...',
  '.ccCaCaCac......',
  '.cc.CaCaCcc.....',
  '.cc.aCaCa.cc....',
];
export const HUSK_ROWS: string[][] = [
  [...HUSK_TOP, 'cc..cccc...cc...', 'cc..bbbbb..cc...', 'c...bb.bb...a...', 'a...cc.cc..a....', '....cC..cC......', '...ccc..ccc.....'],
  [...HUSK_TOP, 'cc..cccc....cc..', 'cc..bbbbb....cc.', 'c...bb.bb.....a.', 'a..cc...cc...a..', '...cC...cC......', '..ccc...ccc.....'],
  [...HUSK_TOP, 'cc..cccc...cc...', '.cc.bbbbb.cc....', '.c...bbbb.a.....', '.a...cccc.......', '....cC.cC.......', '....ccccc.......'],
];
// a raider of the ash: a horned helm with fire behind the slit, spiked shoulders, a long tabard
const RAIDER_TOP = [
  '..k.........k...',
  '..kk.HHcccc.kk..',
  '...kkHcccccck...',
  '....cHccccCC....',
  '....cCrrCrrC....',
  '....cCcccCCC....',
  '.a.HcCCCCCCcC.a.',
  '.kHHcCaaaaCcCCk.',
  '.cHcccCaaCccccC.',
];
export const RAIDER_ROWS: string[][] = [
  [...RAIDER_TOP, '.cc.bbbkkbbb.cc.', '.ss.CcaaaacC.ss.', '....CcaaaacC....', '....cc.aa.cc....', '....cc....cc....', '....nn....nn....', '....nnn...nnn...'],
  [...RAIDER_TOP, '.cc.bbbkkbbb.cc.', '.ss.CcaaaacC.ss.', '...CccaaaaccC...', '...cc..aa..cc...', '..cc........cc..', '..nn........nn..', '..nnn.......nnn.'],
  [...RAIDER_TOP, '.cc.bbbkkbbb.cc.', '.ss.CcaaaacC.ss.', '....CcaaaacC....', '.....ccaacc.....', '.....cc..cc.....', '.....nn..nn.....', '.....nnn.nnn....'],
];

// a mole: a low velvet barrel, embers in the cracks of its back, a pale snout and digging claws
const MOLE_TOP = [
  '.....a...a......',
  '...ccaHccaHc....',
  '..cHHacHHacccc..',
  '.ccccccccccccc..',
  '.cccccccccceccs.',
  'cCcccccccccccsss',
  'cCCcccccccCCccs.',
];
export const MOLE_ROWS: string[][] = [
  [...MOLE_TOP, '.CCCCccccCssC...', '..CC.CCC.ssssC..', '..ll.....s.s.s..'],
  [...MOLE_TOP, '.CCCCccccCCssC..', '.CC..CCC..ssss..', '.ll......s.s.s..'],
  [...MOLE_TOP, '.CCCCcccCssCC...', '...CCCC.ssss....', '...ll...s.s.s...'],
];
// a lurker of the drifts: long and flat as a drift itself, ice along the spine, a mouth full of it
const LURKER_TOP = [
  '..........c...c.',
  '...a.a.a..cc.cc.',
  '..aaHaHaHacccccc',
  'c.HHHHHHHcceccec',
  'ccHcccccccccccnn',
  '.ccccccccccakaka',
  '..CcccccccCakak.',
];
export const DRIFT_ROWS: string[][] = [
  [...LURKER_TOP, '..CCcCCCCcCCC...', '..cc..C..cc..C..', '..aa..a..aa..a..'],
  [...LURKER_TOP, '..CCcCCCCcCCC...', '.cc..C....cc..C.', '.aa..a....aa..a.'],
  [...LURKER_TOP, '..CCcCCCCcCCC...', '...ccC...ccC....', '...aaa...aaa....'],
];

// a troll of the rime: shaggy, stooped, all arms, a nose and two tusks (two pictures: standing, a heavy step)
const TROLL_TOP = [
  '......HHHHH.....',
  '....HHHcHcHHH...',
  '...HcCCCCCCCcH..',
  '...HccrcaacrcH..',
  '..HcccaaaaacccH.',
  '.HHcckCCCCCkccHH',
  'HHccckccccckccCH',
  'HcccHcccHcccHcCc',
  'cc.HccHccHccHccc',
  'cc.cHcHcHcHcC.cc',
  'cc..bbbbbbbbb.cc',
];
export const TROLL_ROWS: string[][] = [
  [...TROLL_TOP, 'ccc.ccbbbbcc.ccc', 'aaa.ccc..ccc.aaa', '...Hccc..cccH...'],
  [...TROLL_TOP, 'ccc.ccbbbbccc.cc', 'aaa.ccc...ccc.aa', '..Hccc....cccH..'],
];
// a bulwark: a walking wall, ice for battlements and a slab of it for a chest
const BULWARK_TOP = [
  '..aa..aaaa..aa..',
  '..aaHHaaaaHHaa..',
  '..HcccccccccCC..',
  '..HcCrrCCrrCcC..',
  'aaHccccccccccCaa',
  'aHHaaaaaaaaaaCCa',
  'cHcakaaaaaaCacCc',
  'cHcaakaaaaCaacCc',
  'cccaaaaaaCaaacCc',
  'CCcCaaaaaaaaCcCC',
];
export const BULWARK_ROWS: string[][] = [
  [...BULWARK_TOP, 'CC.CCaaaaaaCC.CC', '...cccC..cccC...', '..ccccC..ccccC..'],
  [...BULWARK_TOP, 'CC.CCaaaaaaCC.CC', '..cccC....cccC..', '.ccccC....ccccC.'],
];

// what lurks in the bog: a mound of weed with eyes in it, strands to the ground
export const BOG_ROWS: string[][] = [
  [
    '....a......a....',
    '....cc..c.cc....',
    '...cHHcccHccc...',
    '..cHccccccHccc..',
    '..ccCCCCCCCCcc..',
    '..cCaaCCCaaCCc..',
    '.ccCaaCCCaaCccc.',
    '.cHcCCCCCCCcccc.',
    'ccCccHcccHccCccc',
    'cc.cHccCccHcC.cc',
    'c..cC.cc.cC.c..c',
    'a..c..Cc..c.C..a',
    '...C...c....C...',
  ],
];
// a tender of the fen: slim, cowled, bell sleeves, a light held in each hand
export const TENDER_ROWS: string[][] = [
  [
    '.......cc.......',
    '......cHcc......',
    '.....cHcccc.....',
    '....ccCCCCCc....',
    '....cCaCCaCc....',
    '.a..ccCCCCcc..a.',
    'aaa..ccaacc..aaa',
    '.acHccccccccCca.',
    '..HHccCaaCccCC..',
    '..cc.caaaac.CC..',
    '.....cHaacC.....',
    '.....cHccCc.....',
    '....cHcccCcc....',
    '....cHc.ccCc....',
    '...cc..c..c.c...',
  ],
];

// a gulper: hardly more than a mouth
export const GULPER_ROWS: string[][] = [
  [
    '..ccc......ccc..',
    '..cec......cec..',
    '.ccccHHHHHHcccc.',
    'ccHHHccccccccccc',
    'cnnnnnnnnnnnnnnc',
    'cnknnknnnnknnknc',
    'cnnaaaaaaaaaannc',
    'cCaaaaaaaaaaaaCc',
    '.CCCCCCCCCCCCCC.',
    'cCC.cc....cc.CCc',
  ],
];
// a leaper: a long-legged frog, seen from the side, gathered to go
export const LEAPER_ROWS: string[][] = [
  [
    '..........cc....',
    '.........ceec...',
    '.......cHcccccc.',
    '.....cHHcccccccc',
    '...cHHccccaaaaa.',
    '..cHccccccaaaa..',
    '.cccCCcccaaac...',
    'cccCccccC.cc....',
    'ccCccccC..cc....',
    '.ccccCC...ccc...',
    '..CCCCccc..cccc.',
  ],
];
