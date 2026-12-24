/**
 * The great ones: the four world bosses and the five rift guardians, each with a body of its own (docs/design/look2.md,
 * L14). All face right. Pictures: 0 standing, 1 the step, 8 the blow, 9 hurt (`frames`); the walk itself, its weight and
 * its rocking, is bodylang.ts. Each has its own paints, worked from its colour and accent, and its own coat.
 */
import type { Coat } from './coat';

/** Lay `text` over a row from column `x` on (a space keeps what is there). */
type Patch = readonly [y: number, x: number, text: string];
function over(rows: readonly string[], ...patches: Patch[]): string[] {
  const out = rows.map((r) => [...r]);
  for (const [y, x, text] of patches) [...text].forEach((c, i) => c !== ' ' && out[y]?.[x + i] !== undefined && (out[y][x + i] = c));
  return out.map((r) => r.join(''));
}
/** The whole leaned `by` pixels at the top and none in the lowest `foot` rows; as much air is added on both sides, so it stands where it stood. */
function lean(rows: readonly string[], by: number, foot: number): string[] {
  const air = Math.abs(by), h = Math.max(1, rows.length - foot);
  return rows.map((r, y) => {
    const k = Math.round(by * Math.max(0, 1 - y / h));
    return '.'.repeat(air + k) + r + '.'.repeat(air - k);
  });
}
/** Standing, stepping, striking, hurt, at the numbers they are asked for by. */
const frames = (stand: string[], step: string[], strike: string[], hurt: string[]): string[][] => [stand, step, stand, stand, stand, stand, stand, stand, strike, hurt];

// Old Mossback: a hill that walks. Turf and three trees on a shell of stone, a low blunt head; somebody once lived in its flank
const MOSS_TOP = [
  '.........Gg...............',
  '........Ggggg.............',
  '...Gg...gggggg...Gg.......',
  '..Gggg..gggggF..Gggg......',
  '..ggggF..FwF....ggggF.....',
  '...FwF....w......FwF......',
  '....w..tttwttt....w.......',
  '...ttttttttttttttttt......',
  '..ttttttttttttttttttt.....',
  '.tttTttttttTtttttttttt....',
  '.tTssttTttttTtttTsttTtt...',
  'tTssssTTsttTssTtTsssTTt...',
  'sssssssssTTssssTsssssShh..',
  'sSsssSswwwssssSssssSShhhh.',
  'ssssSsswyywsssssssSShhhhhh',
  'SssssSswyywssSssssSShheehh',
  'SSssSSswwwwsSSssSSSHhhhhhh',
  '.SSSHHSSSSSHHHSSSSHhhhhhhh',
];
const MOSS = [...MOSS_TOP, '..hhhhHSSSHHHHSS.hhhhmkmkk', '..hhhhh...HHHH...hhhhhHH..', '..hhhhh...HHHH...hhhhhh...', '..kkkkk....HH....kkkkkk...'];
const MOSS_STEP = [...MOSS_TOP, '.hhhhHHSSHHHHHSS..hhhmkmkk', '.hhhhh...HHHHH....hhhhhhH.', 'hhhhh....HHHHH.....hhhhh..', 'kkkk......kkkkk.....kkkkk.'];
const MOSS_HIT = over(lean(MOSS, 1, 6), [16, 21, 'hhhhhhh'], [17, 21, 'hmkmkkm'], [18, 21, 'hmmmmm.'], [19, 23, 'hkhkk'], [20, 23, 'HHHH.']);

// Murkmother Vessa: a matron of silt. An eel's neck and jaw under a crown of reeds, arms trailing, the lanterns of the lost
const VESSA = [
  '...........R..R..R........',
  '........R..q..R..q..R.....',
  '.........q.q..q.q..q......',
  '..........qqqqqqqqq.......',
  '.........cccHHcccccc......',
  '.........ccHceecccccccc...',
  '.........cccceeccccccccc..',
  '.........CcccccckmkmkmkC..',
  '.........Cccc.mmmmm.......',
  '.........Cccc..ckckcc.....',
  '..........Cccc............',
  '..cccc....Cccc....cccc....',
  '.ccHccc...Ccccc..ccHccc...',
  'ccc..cccccccccccccc..ccc..',
  'cc....ccccccccccccc...cc..',
  'cc.....cCcyoyoycCc....ccc.',
  'cc......ccoooooCc......cc.',
  '.cc....cccccccccc......cc.',
  '.cc....cCccCccCccc.....cc.',
  '.cc...ccCcccCcccCcc....cc.',
  'ccc...ccCccccCcccCcc...ccc',
  'k.k...vccvccccvcccvc...k.k',
];
const VESSA_STEP = over(VESSA, [14, 0, '.cc'], [15, 0, '.cc'], [16, 0, '..cc'], [17, 0, '..cc'], [18, 0, '..cc'], [19, 0, '..cc'], [20, 0, '..ccc'], [21, 0, '..k'], [16, 21, '.cc..'], [17, 21, '.cc..'], [18, 21, 'cc..'], [19, 21, 'cc..'], [20, 21, 'ccc..'], [21, 21, 'k.k..']);
const VESSA_HIT = over(lean(VESSA, 2, 9), [8, 18, 'mmmmmmm'], [9, 18, 'mmmmm..'], [10, 18, 'ckckcc'], [11, 20, 'cccccc....'], [12, 19, 'ccHccccccc'], [13, 23, '..ccccc'], [14, 24, '..kccck'], [15, 24, '...k.k'], [16, 24, '....'], [17, 24, '....'], [18, 24, '....'], [19, 24, '....'], [20, 25, '...'], [21, 25, '...']);

// Kilnheart: a beehive kiln on four squat legs. The mouth is the fire, and something looks out of it; every crack is lit
const KILN_TOP = [
  '.......fFf................',
  '......iiiii...............',
  '.......bBb................',
  '.......bbb.bbbb...........',
  '.......bBbbbbbbbbb........',
  '......bbbbbbBbbbbbbb......',
  '.....bbBbbbbbbfbbBbbb.....',
  '....bbbbbBbbbffbbbbbbb....',
  '...iiiiiiiiiifiiiiiiiii...',
  '...bBbbbBbbbffbooooobBb...',
  '..bbbbbbbbbbfboofffoobbb..',
  '..bbBbbbBbbbbbofFFFFfobBb.',
  '..bbbbbbbbbbbbofFFFFFfobb.',
  '..bbBbfbBbbbBbofnnFnnfobb.',
  '..bbbffbbbbbbbofFnFFnfobB.',
  '..iiifiiiiiiiiofFFFFFfoii.',
  '..bBffbbBbbbBboffffffffbb.',
  '..bbfbbbbbbbbbjjjjjjjjjbb.',
];
const KILN = [...KILN_TOP, '..iiiiiiiiiiiiiiiiiiiiiii.', '..bbbb..BBB....bbbb..BBB..', '.bbbbb..BBB...bbbbb..BBB..', '.iiiii..iii...iiiiii.iii..'];
const KILN_STEP = [...KILN_TOP, '..iiiiiiiiiiiiiiiiiiiiiii.', '.bbbb....BBB....bbbb.BBB..', 'bbbbb....BBBB...bbbb..BBB.', 'iiii......iii...iiiii.iii.'];
const KILN_HIT = over(lean(KILN, 1, 5), [0, 8, 'fFFFf'], [9, 16, 'ofFFfo'], [10, 16, 'fFFFFFo'], [15, 16, 'FFFFFFFFf'], [16, 15, 'fFFFFFFFFFf'], [17, 15, 'jfFFfFFFfFFf'], [18, 17, 'fFjfFfjfFf'], [19, 21, 'f..fFf'], [20, 25, 'f']);

// The Pale Shepherd: a cloak of snow bent over a crook taller than itself, tallied notch by notch. Nobody in the hood
const SHEEP_TOP = [
  '...................kkk....',
  '..................kk.kk...',
  '......wwwww......kk...kk..',
  '.....wwwwwwww....k.....k..',
  '....wwwwwwwwwww..kk....k..',
  '....wwwwwwWWWwww..k....k..',
  '...wwwwwwWnnnnWww......a..',
  '...wwwwwwWnnnnnWw......k..',
  '...wwwwwWnnnnnnWw......a..',
  '...wwwwwWnnnnnnW.......k..',
  '..wwwwwwWWnnnnnW.......a..',
  '..wwwwwwwWWnnnW........k..',
  '..wWwwwwwwWWnW.........a..',
  '..wWwwwwwwwwWwwwww.....k..',
  '..wWwwwwwwwwwwwwwwwwddkkd.',
  '..wWwwwWwwwwDWWwwwwWdkkdd.',
  '.wwWwwwWwwwwD..WDwwW...k..',
  '.wwWDwwWDwwwD...WDWD...k..',
];
const SHEEP = [...SHEEP_TOP, '.wWDDwwWDwwWDD...DW....k..', 'wwWDDwwWDDwWDD....D....k..', 'wwWDDDwWDDwwWDD........k..', 'w.WD.DwW.DDw.WD.w......k..'];
const SHEEP_STEP = [...SHEEP_TOP, '..wWDDwwWDwwWDD...DW...k..', '..wWDDwwWDDwWDDD...D..k...', '..wwWDDwwWDDwwWDDD....k...', '...w.WD.wwWDD.w.WD....k...'];
const SHEEP_HIT = over(lean(SHEEP, 3, 6), [6, 14, 'nnnnn'], [10, 13, 'nnnnnn'], [12, 14, 'nnnn']);

// ------------------------------------------------------------------ the rift's guardians (chosen by their colour: they share an id)
// The Hungering Maw: all mouth, on what is left of its legs, eyes wherever there was room
const MAW = [
  '.......c..c....c........',
  '......cHc.cc..cHc.......',
  '.....ccccccccccccc......',
  '...ccHcyccccccyccHcc....',
  '..ccccccccCCCCccccccc...',
  '.cHccyCCkCkCkCkCCccycc..',
  '.ccccCmkmkmkmkmkmCcccc..',
  'ccccCkmmmmmmmmmmmkCcccc.',
  'cccCmkmmmmmmmmmmmkmCccc.',
  'ccyCkmmmmaaaammmmmkCccc.',
  'cccCmkmmaaGGaammmkmCycc.',
  'cccCkmmmmaaaammmmmkCccc.',
  'cccCmkmmmmmmmmmmmkmCccc.',
  '.cccCkmmmmmmmmmmmkCccc..',
  '.ccccCmkmkmkmkmkmCcccc..',
  '..cccCCkCkCkCkCkCCccc...',
  '...ccccCCCCCCCCCcccc....',
  '..cc.ccc.cccc.ccc.cc....',
  '.cc...cc..cc..cc...cc...',
  '.k....k...k....k....k...',
];
const MAW_STEP = over(MAW, [17, 0, '.cc..ccc..ccc..ccc.cc'], [18, 0, 'cc....cc...cc...cc..cc'], [19, 0, 'k......k....k....k....k']);
const MAW_HIT = over(MAW, [6, 5, 'CkmkmkmkmkmkC'], [7, 4, 'CkmmmmaaaammmmkC'], [8, 4, 'mmmmaaaaaaammmmm'], [9, 4, 'kmmaaaGGGaaammmk'], [10, 4, 'mmmaaGGGGGaammmm'], [11, 4, 'kmmaaaGGGaaammmk'], [12, 4, 'mmmmaaaaaaammmmm'], [14, 5, 'CkmkmkmkmkmkC']);
const MAW_HURT = over(MAW, [5, 5, 'CCCCCCCCCCCCCC'], [6, 4, 'CCCCCCCCCCCCCCC'], [7, 4, 'CCkCkCkCkCkCkCCC'], [8, 4, 'CkmkmkmkmkmkmkCC'], [9, 4, 'mkmkmaamaamkmkmC'], [10, 4, 'kmkmkmkmkmkmkmkC'], [11, 4, 'CkCkCkCkCkCkCkCC'], [12, 4, 'CCCCCCCCCCCCCCCC'], [13, 4, 'cCCCCCCCCCCCCCCc'], [14, 5, 'cccccccccccccc'], [15, 5, 'cccccccccccccc']);
// Veyr, Who Walks Twice: a gaunt walker and the one it was a step ago, on one shadow
const VEYR = [
  '...............ccc......',
  '.....qqq......cHccc.....',
  '....qqqqq.....ccaaac....',
  '....qqeeqq....caeaea....',
  '....qeqeq.....ccaaa.....',
  '.....qqq.......Ccc......',
  '...qqqqqqq...cccccccc...',
  '..qqQqqqQqq.ccHcccCccc..',
  '..qq.qqq.qq.cc.cccc.cc..',
  '.qq..qqq..qcc..ccCc..cc.',
  '.qq..qqq..qcc..cccc..cc.',
  '.qq.qqqqq.qqc.ccccCc.cc.',
  '.qq.qqqqq..qcacccCcc.cc.',
  '.QQ.qQqqq..ccacccCccc.kk',
  '.k.qqQqqqq..kacccCccc.kk',
  '...qqQqqQq...aacCcCccc.k',
  '..qqqQqqQqq.aaccCcCccc..',
  '..qq.Qqq.qqaa.cc.C.ccc..',
  '..qq..qq..aa..cc....cc..',
  '..qq...qq.aa..cc....ccc.',
  '..QQQ..QQQ....CCC...CCC.',
];
const VEYR_STEP = over(VEYR, [17, 0, '.qqq.Qqqqq.aa..cccCcc...'], [18, 0, '.qq....qqq..aa.cc.cc....'], [19, 0, 'qq......qq..aa..cccc....'], [20, 0, 'QQQ.....QQQ.....CCCC....']);
const VEYR_HIT = over(lean(VEYR, 2, 8), [6, 23, 'ccc.'], [7, 23, 'ccccc'], [8, 24, 'cckkk'], [9, 24, '..kkk'], [10, 24, '...k'], [11, 23, '....'], [12, 22, '....'], [13, 23, '....'], [14, 23, '....'], [15, 24, '..']);
// Gorrath the Unmade: the pieces of a giant that never agreed to be one; only the light between them holds
const GORR = [
  '.........ccccc..........',
  '........cHccccc.........',
  '........ccaccacc........',
  '........cccccccC........',
  '.........CkkkCC.........',
  '...........aa...........',
  '..cccc..ccccccc...ccccc.',
  '.cHcccc.cHccccccacHcccc.',
  '.cccccCacccccFacc.cccccC',
  '.ccccC..ccccaaccc.CcccC.',
  '..CCC...CccaFFaccC.CCC..',
  '...a.....CccaacCC...a...',
  '.cccc......aaa.....cccc.',
  'ccHccc...cccccc...cHcccc',
  'cccccC...CccccC...cccccC',
  'ccccC.....a..a....CccccC',
  '.CCC...cccc..cccc..CCCC.',
  '.......cccc..cccc.......',
  '......ccccc..ccccc......',
  '......CCCCC..CCCCCC.....',
];
const GORR_STEP = [...GORR.slice(0, 15), 'ccccC....a....a...CccccC', '.CCC..cccc.....cccc.CCC.', '.....ccccc.....cccc.....', '....ccccc......ccccc....', '....CCCCC......CCCCCC...'];
const GORR_HIT = over(lean(GORR, 1, 6), [6, 19, '.......'], [7, 18, 'aaccccc.'], [8, 18, 'aFacccHcc'], [9, 19, 'aaccccccC'], [10, 19, '..cccccC'], [11, 20, '..CCCC'], [12, 19, '.......'], [13, 19, '.......'], [14, 19, '.......'], [15, 19, '.......'], [16, 19, '.......'], [12, 11, 'aFFa']);
const GORR_HURT = [...GORR.slice(1, 5), '..........aFFa..........', '........................', ...GORR.slice(5, 11), '...a....CCcFFaCCC...a...', '..........aFFa..........', ...GORR.slice(12, 13), ...GORR.slice(13, 14), ...GORR.slice(16)];
// Sister Hollowbone: a habit with nobody left in it but the bones, a halo of fingers, and the one thing she kept
const SISTER = [
  '......k...k...k.......',
  '...k...k..k..k...k....',
  '....k...vvvv....k.....',
  '.....k.vvvvvv..k......',
  '......vvwwwwwv........',
  '.kkk..vwkkkkkw..kkk...',
  '......vwknnknk........',
  '......vwkkkkkk........',
  '......vvkknknk........',
  '.....vvvvwkkk.........',
  '....vvvvkkwkkvv.......',
  '...vvVvkknnnkkvvv.....',
  '...vvVvnkkkkknVvvv....',
  '..vvv.vknaanknv.vvv...',
  '..vv..vnkaaaknv..vvv..',
  '..vv..vkknankkv...kk..',
  '..kk...nkkknkn...kkk..',
  '..kk..vvvknkvv...k.k..',
  '..k..vvVvvkvvvv.......',
  '....vvVvvvvvVvvv......',
  '...vvVvvVvvvVvvVvv....',
  '..vv.vvvVvv.vvv.vvvv..',
];
const SISTER_STEP = over(SISTER, [19, 0, '...vvVvvvvvVvvvv.'], [20, 0, '..vvVvvVvvvVvvvVvv.'], [21, 0, '.vvv.vvvVv.vvvv.vvv..']);
const SISTER_HIT = over(lean(SISTER, 2, 7), [10, 18, 'vvvv..'], [11, 20, 'vvvkk.k'], [12, 20, '.vvkkkk'], [13, 18, '...kk.k'], [14, 19, '......'], [15, 19, '......'], [16, 18, '......'], [17, 18, '......'], [9, 12, 'nnn'], [13, 12, 'aaa'], [14, 11, 'aaaa']);
// The Ninth Bell: cracked, unhung, still wearing its yoke. Eight lights round the rim; the ninth is out
const BELL = [
  '.........jjjjj........',
  '...jjjjjjjjjjjjjjjj...',
  '...j....jjjjjjj...j...',
  '...x...cHccccc....x...',
  '...x..cHcccccCc...x...',
  '......cHcccccCc...x...',
  '......cHcccaccCc......',
  '.....cHccccaaccCc.....',
  '.....cHccccaccccC.....',
  '.....cHcnnncnnncCc....',
  '....ccHcnGnccGncCc....',
  '....cHccccccccccCCc...',
  '....iiiiiiiiiiiiiii...',
  '...cHccccccccccccCcc..',
  '...cHcccccaccccccCCc..',
  '..cacacacaacacacacnCc.',
  '.ccccccccccaccccccCCcc',
  '..CnnnnnnnnnnnnnnnnnC.',
  '....ll..nnjjjnn..ll...',
  '....ll....jjj....ll...',
  '...lll...jaaaj...lll..',
];
const BELL_STEP = over(BELL, [18, 0, '...ll...nnnjjjn...ll..'], [19, 0, '..lll......jjj...lll..'], [20, 0, '..ll......jaaaj..ll...']);
const BELL_HIT = over(lean(BELL, 3, 3), [17, 14, 'nnnnnjjj'], [18, 11, 'nnnnnnjjjj'], [19, 13, '.....ll.jjjj'], [20, 12, '.....llljaaaj']);

const rgbOf = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** `a` with a share `t` of `b`. */
const mix = (a: string, b: string, t: number): string => '#' + rgbOf(a).map((v, i) => Math.round(v + (rgbOf(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');

export interface BossLook {
  frames: string[][];
  paints: (color: string, accent: string) => Record<string, string>;
  coat: Coat;
  /** Half its 3D model's depth, in pixels: less than its size asks for, or a crown and thin arms come out as beams. */
  half: number;
}
export const BOSS_LOOKS: Readonly<Record<string, BossLook>> = {
  mossback: {
    frames: frames(MOSS, MOSS_STEP, MOSS_HIT, over(lean(MOSS, -1, 6), [15, 21, 'hhnnhhh'], [18, 21, 'hhmmmm.'])),
    paints: (c, a) => ({ t: mix(c, a, 0.08), T: mix(c, '#20301a', 0.35), s: '#8b877f', S: '#5d5a5c', g: mix(c, '#2f6a24', 0.5), G: mix(c, '#5c9a3c', 0.7), F: mix(c, '#14240f', 0.55), w: '#4e3826', y: '#ffd27a', h: mix(c, '#6b5a40', 0.55), H: mix(c, '#2a2018', 0.65), e: a, m: '#1c1410', n: '#1c1410', k: '#d8cfb4' }),
    half: 3,
    coat: { mats: { t: 'leaf', T: 'leaf', s: 'stone', S: 'stone', g: 'leaf', G: 'leaf', F: 'leaf', w: 'bark', h: 'bark', H: 'bark', k: 'bone' }, rim: 0.8 },
  },
  murkmother: {
    frames: frames(VESSA, VESSA_STEP, VESSA_HIT, lean(VESSA, -2, 9)),
    paints: (c, a) => ({ c: mix(c, '#7fa096', 0.55), C: mix(c, '#16201e', 0.45), H: mix(c, '#c3d8c4', 0.6), v: mix(c, '#3a3020', 0.6), q: '#8a7a3e', R: '#6b3f24', e: a, y: a, o: '#2a241a', m: '#4a1420', k: '#e4dcbc' }),
    half: 2,
    coat: { mats: { c: 'liquid', C: 'liquid', H: 'liquid', v: 'liquid', q: 'leaf', R: 'fur', k: 'bone' }, rim: 1.2 },
  },
  kilnheart: {
    frames: frames(KILN, KILN_STEP, KILN_HIT, over(lean(KILN, -1, 5), [11, 15, 'offfffo'], [12, 14, 'offffffo'], [14, 14, 'offffffo'], [15, 14, 'offffffo'])),
    paints: (c, a) => ({ b: mix(c, '#a5563a', 0.55), B: mix(c, '#6a3527', 0.5), i: '#3b3a42', o: '#2a1a18', j: '#5d5a5c', f: a, F: '#ffd873', n: '#2a0f08', e: '#2a0f08' }),
    half: 3,
    coat: { mats: { b: 'clay', B: 'clay', i: 'metal', o: 'clay', j: 'stone' } },
  },
  shepherd: {
    frames: frames(SHEEP, SHEEP_STEP, SHEEP_HIT, lean(SHEEP, -2, 8)),
    paints: (c, a) => ({ w: c, W: mix(c, '#3a4f78', 0.5), D: '#2f3b5c', n: '#0d101c', k: '#4a3a34', a, d: '#1f2740' }),
    half: 2,
    coat: { mats: { w: 'cloth', W: 'cloth', D: 'cloth', k: 'wood', d: 'leather' } },
  },
  maw: {
    frames: frames(MAW, MAW_STEP, MAW_HIT, MAW_HURT),
    paints: (c, a) => ({ c, C: mix(c, '#12040e', 0.5), H: mix(c, '#ffffff', 0.3), m: '#1a0414', k: '#efe2c8', y: '#ffe27a', a, G: '#ffd9f6' }),
    half: 3,
    coat: { mats: { c: 'flesh', C: 'flesh', H: 'flesh', k: 'bone' } },
  },
  veyr: {
    frames: frames(VEYR, VEYR_STEP, VEYR_HIT, lean(VEYR, -2, 8)),
    paints: (c, a) => ({ c: mix(c, a, 0.18), C: mix(c, '#08061a', 0.45), H: mix(c, a, 0.5), a, q: mix(c, a, 0.72), Q: mix(c, a, 0.5), e: '#0c0820', k: '#e8e2ff' }),
    half: 2,
    coat: { mats: { c: 'cloth', C: 'cloth', H: 'cloth', q: 'glow', Q: 'glow', k: 'bone' } },
  },
  gorrath: {
    frames: frames(GORR, GORR_STEP, GORR_HIT, GORR_HURT),
    paints: (c, a) => ({ c: mix(c, '#a08468', 0.4), C: mix(c, '#120a08', 0.3), H: mix(c, '#e8cfa8', 0.55), a, F: '#ffe9a0', k: '#1c0d06' }),
    half: 3,
    coat: { mats: { c: 'stone', C: 'stone', H: 'stone' } },
  },
  hollowbone: {
    frames: frames(SISTER, SISTER_STEP, SISTER_HIT, lean(SISTER, -2, 7)),
    paints: (c, a) => ({ v: '#3d3147', V: '#241b2d', w: '#b9b0b4', k: c, n: '#160d18', a }),
    half: 2,
    coat: { mats: { v: 'cloth', V: 'cloth', w: 'cloth', k: 'bone' } },
  },
  bell: {
    frames: frames(BELL, BELL_STEP, BELL_HIT, lean(BELL, -2, 3)),
    paints: (c, a) => ({ c: mix(c, '#7d9a9a', 0.35), C: mix(c, '#10161f', 0.4), H: mix(c, a, 0.55), i: '#a8823f', j: '#6a4a30', x: '#8b8d99', l: '#4b4f5c', n: '#0b1018', a, G: a }),
    half: 3,
    coat: { mats: { c: 'metal', C: 'metal', H: 'metal', i: 'metal', j: 'wood', x: 'metal', l: 'metal' } },
  },
};
/** Which guardian a rift's boss is, by its colour (they share an id): data/monsters.ts RIFT_BOSSES, in its order. */
export const GUARDIANS: Readonly<Record<string, string>> = { '#7a1f5c': 'maw', '#2a1f5c': 'veyr', '#4a2a1a': 'gorrath', '#d8d0c0': 'hollowbone', '#3a4a5a': 'bell' };
