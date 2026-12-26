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

// a skulk of the ash: bent low on long shanks, all ears and grin, an ember in the hand it is about to throw
const SKULK_TOP = [
  '..a.............',
  '.aa......cc...c.',
  '..c.......cc.cc.',
  '..cc......cHccc.',
  '...c.....cHrccrc',
  '...cc.HHHcccccc.',
  '....cHccccCkkkk.',
  '....ccccccCCCC..',
  '....cCcccccc..a.',
  '....cCCccC.ccaHa',
];
export const SKULK_ROWS: string[][] = [
  [...SKULK_TOP, '...cc..cc.....a.', '....cc..cc......', '...nnn.nnn......'],
  [...SKULK_TOP, '..cc....cc....a.', '.cc......cc.....', '.nnn.....nnn....'],
  [...SKULK_TOP, '....cc.cc.....a.', '.....cccc.......', '....nnnnn.......'],
];
// a kindlehound: a mastiff with a mane of coals, its ribs cracked and glowing, fire behind the teeth
const HOUND_TOP = [
  '.a..........c.c.',
  'aa.....a.a.accc.',
  '.a...aaHaHaHccc.',
  '.cc.aHccccccrcc.',
  '..cccccccccccccn',
  '..ccccccccccckak',
  '..cccaccaccccakC',
  '..cCcaccaccCCC..',
  '...CCccCcccCC...',
];
export const HOUND_ROWS: string[][] = [
  [...HOUND_TOP, '...cc.l...cc.l..', '...cc.l...cc.l..', '...nn.nn..nn.nn.'],
  [...HOUND_TOP, '..cc..l...cc..l.', '.cc....l.cc....l', '.nn....n.nn....n'],
  [...HOUND_TOP, '...ccl....ccl...', '....ccl..lcc....', '....nnn..nnn....'],
];
// a stalker of the snow: a long low cat, tufted ears, a barred back, paws like snowshoes
const STALKER_TOP = [
  '..........a..a..',
  '.a........cHHc..',
  'aa.......cHcccc.',
  'cc...HHHHccecec.',
  '.ccHHcaccccccnc.',
  '..cccacaccackkc.',
  '..ccccaccacCCC..',
  '...CCcccccccC...',
];
export const STALKER_ROWS: string[][] = [
  [...STALKER_TOP, '..cC..l...cC.l..', '..cc..l...cc.l..', '.aaa.aa..aaa.aa.'],
  [...STALKER_TOP, '.cC...l..cC...l.', '.cc....l.cc....l', 'aaa...aa.aa...aa'],
  [...STALKER_TOP, '...cCl....cCl...', '....cl.....lc...', '....aaa...aaa...'],
];
// a heaver of the snow: horns curled beside a dark face, a coat to its knees, arms to the ground (standing, a heavy step)
const HEAVER_TOP = [
  '......HHHH......',
  '.kkk.HHccHH.kkk.',
  '.k.kkcccccckk.k.',
  '.k..caaaaaac..k.',
  '..k.caeaaeac.k..',
  '.HHHcaaaaaacHHH.',
  'HcccccakkaccccCc',
  'HccccccaacccccCc',
  'ccc.cHccccHcC.cc',
  'ccc.HccHHccHC.cc',
  'CcccccHccccHcCcC',
];
export const HEAVER_ROWS: string[][] = [
  [...HEAVER_TOP, 'aaacccHccHccCaaa', 'aaa.ccc..ccC.aaa', '...cccc..cccC...'],
  [...HEAVER_TOP, 'aaacccHccHccCaaa', '.aaaccc...ccCaa.', '..cccc....cccC..'],
];

// the wild between the towns (docs/design/wild2.md): a hare of the whins, black tips to its ears. 0-1 ambling, ears
// half back, and a hop; 2 bolt upright, ears up (it looks); 3 flat out
export const HARE_ROWS: string[][] = [
  ['................', '................', '................', '........n..n....', '........ca.ca...', '.........ca.ca..', '....ccc...caca..', '...cHHHHc.cccc..', '..cHHcccccccccc.', '..cHccccccccHecc', '.acccccccccccccn', '.aacCCccCccCaa..', '...lll...l.l....', '..llll...ll.ll..'],
  ['................', '................', '.......n..n.....', '.......ca.ca....', '........ca.ca...', '....ccc..caca...', '...cHHHHccccc...', '..cHHcccccccccc.', '..cHccccccccHecc', '.acccccccccccccn', '.aacCCccCccCaa..', '....ll....ll....', '...lll....lll...', '................'],
  ['........n..n....', '........ca.ca...', '........ca.ca...', '........ca.ca...', '........cHccc...', '.......cHcecc...', '.......ccccccn..', '......cHccaa....', '....ccHcccaa....', '...cHccccaa.....', '..cHcccccca.....', '..cccCccccc.....', '.aacCCccl.l.....', '.aallll.ll.ll...'],
  ['................', '................', '................', '................', '................', '................', '.....nnaac......', '...ccccccaaccc..', '.acHHHHcccccHecc', '.aacccccccccccn.', '..cCCccccccaa...', '.llC.....CC.ll..', 'll...........ll.', '................'],
];
// a filcher of the brakes: low and broad, a pale stripe from its nose down its whole back, a skirt of fur to its claws.
// 0-1 walking; 2 walking with a dull bundle in its jaws; 3 cornered: its back up, teeth shown; 4-5 as 2 and 3, a gleaming
// thing in its jaws (y Y)
const BROCK_TOP = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '....aaaa........',
  '..aaaaaaaaa.c...',
  '.aHHcccccHaaac..',
  'aHcccccccCaeaaa.',
  '.ccccccccCCCnaan',
];
const BROCK_UP = [
  '................',
  '.....a..a.......',
  '..a.aa.aa.a.....',
  '..aaaaaaaaa.....',
  '..aaHHHHaaa.....',
  '..aHcccccHaa....',
  '.aHccccccccaac..',
  '.aHcccccccHaaa..',
  '.accccccccHeaaan',
];
export const BROCK_ROWS: string[][] = [
  [...BROCK_TOP, 'CcccCcCccCCaaa..', 'wcCwcCwccCwC....', '.CnnC.CCCnnC....', '..kkk....kkk....'],
  [...BROCK_TOP, 'CcccCcCccCCaaa..', 'wcCwcCwccCwC....', 'Cnn.C.CC.CnnC...', 'kkk.......kkk...'],
  [...BROCK_TOP.slice(0, 9), '.ccccccccCCCnaan', 'CcccCcCccCCaanbb', 'wcCwcCwccCwC.bsb', '.CnnC.CCCnnC.bbb', '..kkk....kkk....'],
  [...BROCK_UP, 'aacccccccccnkskk', 'a.cCccccccCCss..', '..CwcCwCcwCCkkk.', '..Cnn..C.CnnC...', '..kkk....kkk....'],
  [...BROCK_TOP.slice(0, 9), '.ccccccccCCCnaaY', 'CcccCcCccCCaayYy', 'wcCwcCwccCwC.yYY', '.CnnC.CCCnnC..yy', '..kkk....kkk....'],
  [...BROCK_UP, 'aacccccccccnkYyk', 'a.cCccccccCCsyYy', '..CwcCwCcwCCkkyy', '..Cnn..C.CnnC...', '..kkk....kkk....'],
];
// a walker of the ridges: a heap of stones under one flat slab, up on bent knees. 0-1 walking; 2 heaped, round and
// dull as the stones about it (no eyes: a seam under the slab and its lichen tell); 3 getting up: the slab tips, a foot
// raised, grit falling
const CAIRN_TOP = [
  '....HHHHH.......',
  '..aaHHHHHHHa....',
  '.aHcccccccccc...',
  '..CCCCCCCCCCC...',
  '....nnnnknnk....',
  '...HHHcCHcCn....',
  '..HcccCHcccCC...',
];
export const CAIRN_ROWS: string[][] = [
  [...CAIRN_TOP, 'HHcCCCCcCCCCHHc.', 'HccCHHcCHHcCHccC', 'cC..cccCccC..cCC', 'HcC.CCC.CC..HcC.', 'cCC..........cCC', 'HHc.........HHcC', 'ccCC........cccC'],
  [...CAIRN_TOP, '.HHcCCCcCCCHHc..', 'HccCHHcCHHcHccC.', 'cCC.cccCccCcCC..', '.HcCCCC.CC.HcC..', '..cCC.......cCC.', '..HHc.......HHcC', '..ccCC......cccC'],
  [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '.....cccC.......',
    '...wccccCCCCa...',
    '...CccccccccCC..',
    '....CnCCnCCCn...',
    '..cccCCccCCcCC..',
    '.ccccCCcCCCcCCC.',
    '.CccccnCcCncCCC.',
    '.CCccCnCCCnCCCC.',
  ],
  [
    '................',
    '.......HHHHH....',
    '....HHHHHHHHHa..',
    '.aaHHccccccccc..',
    '.aHcccccCCCCC...',
    '..CCCCCnnknkHHc.',
    '....HHHcHHcHccC.',
    '...HcccCccccCcC.',
    '.HHcCCCCcCCCHHc.',
    'HccCHHcCHHC.ccCC',
    'cCC.cccCCC......',
    'cCC.CCC.k..c....',
    'HHc.CC.......k..',
    'ccCC....k..c....',
  ],
];
// a draught ox of the ash hills, always one of a pair: shoulders far above a low head, pale ash in its shag, an iron collar
// (i) with a broken link hanging from it. 0-1 plodding; 2-3 its run, head at the ground and horns out before it; 4 down on
// its chin, legs out from under it
const YOKE_TOP = [
  '.......aaa......',
  '.....aaHHaa.....',
  '..HHHHcHHHa....k',
  '.HHccHccccHai..k',
  'HHccccccccHai.kk',
  'Hcccccccccccikk.',
  'HcccCcccCccciHHc',
  'wcCccCccCcCcicec',
  'wCcCcCcCcCcCiccc',
  '.wCwCcwCCwCCi.Cn',
];
const YOKE_RUN = [
  '................',
  '................',
  '......aaaa......',
  '.HHHHaHHHHa.....',
  'HHccHccccHHa....',
  'Hcccccccccai....',
  'HccccCcccCcii..k',
  'HcCcccCccCccikkk',
  'wCcCcCccCcCciHH.',
  '.wCwCwCCwCwCiccc',
];
export const YOKE_ROWS: string[][] = [
  [...YOKE_TOP, '.CC.CCw.CC.CCi.n', '.CC.CC..CC.CC...', '.ll.ll..ll.ll...', '.nn.nn..nn.nn...'],
  [...YOKE_TOP, '..CCCw...CCCCi.n', '..CCCC...CC.CC..', '..l.ll...ll.ll..', '..n.nn...nn.nn..'],
  [...YOKE_RUN, 'CCC.CC..wCCC.cec', 'CC...C..CC.CCicn', 'll...ll.ll..ll..', 'nn...nn.nn..nn..'],
  [...YOKE_RUN, '.CCCCC..CCCCCcec', '..CCC...CCC..icn', '..lll....lll....', '..nnn....nnn....'],
  [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '......aaa.......',
    '....HHHHHa......',
    '..HHccccHHa....k',
    '.HHccCcccHai..kk',
    '.HccCcccCcciikk.',
    '.HCcCcCcCcCciHHc',
    '..wCwCCwCCwCicec',
    'nllCwC..wCClllnn',
  ],
];
