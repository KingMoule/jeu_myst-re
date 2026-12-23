// The waysiders drawn (docs/design/first-lands.md §3, ticket D): three people outside the walls and what they work with. Where
// each is and what they do is `waysideAt` (game/realm/waysiders.ts); the pictures run on its `t`, so every page shows
// the same stroke. All of it goes through the host's `draw` (Renderer.drawSprite): body, tool, block, fire, lantern.
//
// For the renderer (ticket I), each frame: `waysiders.update(g)`, then `waysiders.drawables(list, croftHost, inView, body)`.
// `body(w)` draws the person when it is given (hover, name plate at `w.top`): `w.spr` at (w.x, w.y + 0.05). With the walk of
// `bodylang.ts` it is `gait(w, w.x, w.y, PERSON.stride)`, then `waysiderSprite(w.id, stepOf(walk) ? 'step' : w.look,
// w.face < 0)` drawn with `personPose(walk, w.x, w.face, w.effort)`; `drawTool` is to be given the same pose.
import { SACK } from '../data/firstlands';
import { WAYSIDERS, WAYSIDE_IDS, type WaysideId, type WaysidePose } from '../data/waysiders';
import type { Game } from '../game/game';
import { waysideAt, type WaysideAt } from '../game/realm/waysiders';
import { paint } from './firstlands';
import { campfireSprite } from './roadcamps';
import { fromMatrix, type Palette } from './sprites';
import type { SupperHost } from './supper';
import type { VoxelOpts } from './three/voxel';

/** A picture of a body. `stand` and `step` are everybody's; the others belong to one of them. */
export type WaysideLook = 'stand' | 'step' | 'raise' | 'strike' | 'load' | 'sit' | 'reach' | 'hold' | 'turn' | 'eat' | 'ready';

interface Person {
  /** The canvas: every picture of one is as large, its body's middle on the canvas's. */
  size: readonly [w: number, h: number];
  /** The body's rows, facing right, and where they lie on the canvas. */
  at: readonly [x: number, y: number];
  looks: Partial<Record<WaysideLook, readonly string[]>>;
  tools: Partial<Record<WaysideLook, () => string[]>>;
  pal: Palette;
  top: number;
}

const EYE = '#1a1410';
/** The upper part of a body one pixel ahead. */
const bow = (rows: readonly string[], n: number) => rows.map((r, i) => (i < n ? '.' + r.slice(0, -1) : r));
const over = (rows: readonly string[], y: number, by: readonly string[]) => rows.map((r, i) => by[i - y] ?? r);

// Hessa Loy: a rust kirtle, pale sleeves tied back over bare arms, a mustard band in dark hair, a frame of logs on her back
const HESSA = [
  '...........hhhh...',
  '..........hhhhhh..',
  '..bbb.....yyyyyy..',
  '.bLLLb...hhsssss..',
  '.bLdLb...hhsesse..',
  '.bLLLb...hhsssss..',
  '..bbbf....ssss....',
  '.bLLLbf.wRRssRRw..',
  '.bLdLbfwwRRRRRRww.',
  '.bLLLbfwsRRRRRRsw.',
  '..bbbf.ssRRRRRRss.',
  '.bLLLbf.skkkkkkss.',
  '.bLdLbf..RRRRRR...',
  '.bLLLbf.RRRRRRRR..',
  '..bbbffRRRRrRRRR..',
];
const HESSA_STAND = [...HESSA, '.......RRRrRRrRR..', '......rRRRrRRrRRr.', '......rrrrrrrrrrr.', '.........BB..BB...'];
const HESSA_UP = over(HESSA_STAND, 5, ['.bLLLb...hhsssss.s', '..bbbf....ssss..ss', '.bLLLbf.wRRssRRwss', '.bLdLbfwwRRRRRwww.', '.bLLLbfwsRRRRRRw..', '..bbbf.ssRRRRRR...', '.bLLLbf.skkkkkk...']);
const HESSA_DOWN = bow(over(HESSA_STAND, 9, ['.bLLLbf.wRRRRRRwss', '..bbbf..wRRRRRRsss', '.bLLLbf..kkkkkk...']), 14);

// Marten Withy: a pointed reed hat, a grey beard, a long pipe never lit, a teal smock, bare feet, a stump to sit on
const MARTEN_HEAD = [
  '......gg..........',
  '.....gGGg.........',
  '....gGGGgg........',
  '..ggGGGGGggg......',
  'ggggggggggggggg...',
  '....wsssss........',
  '....wsesse........',
];
const MARTEN_LEGS = ['..ttttttqqqqqq....', '..ooottttqqqqqq...', '..oOOOOo...qqq....', '..oOOOOo...qqq....', '..oOOOOo...ssss...'];
const MARTEN_SIT = [...MARTEN_HEAD, '....wwsssspppppp..', '.....wwwww....PP..', '....ttwwwtt...PP..', '...ttttwttttt.....', '...tTttttttttts...', '...ttTttttttsss...', ...MARTEN_LEGS];
const MARTEN_HOLD = [...MARTEN_HEAD, '....wwsssss.......', '.....wwwww........', '....ttwwwtttttss..', '...ttttwttttttsss.', '...tTttttttttt....', '...ttTttttttt.....', ...MARTEN_LEGS];
const MARTEN_REACH = [...MARTEN_HEAD, '....wwsssss.......', '.....wwwww........', '...tttwwwtt.......', '.tttttttwtttt.....', 'ssttttttttttts....', 's..ttttttttss.....', ...MARTEN_LEGS];
const MARTEN_EAT = [...MARTEN_HEAD, '....wwssssss......', '.....wwwwwsss.....', '....ttwwwttts.....', '...ttttwtttt......', '...tTttttttt......', '...ttTttttttt.....', ...MARTEN_LEGS];

// Dunstan Cobb: a dented cap, a quilted jack pale with flour, oxblood boots to the knee, and nothing in his hands
const DUNSTAN = [
  '.....mmm.m......',
  '....mMMm.mm.....',
  '....mMMMmmmm....',
  '....nnnnnnnnnn..',
  '....hhssss......',
  '....hsesse......',
  '....hsssss......',
  '.....CCCCC......',
  '..qqQqqQqqQqq...',
  '.qqqqQqqQqqqqq..',
  '.qQ.qqQqqQq.Qq..',
  '.qq.qQqqQqq.qq..',
  '.ss.QqqQqqQ.ss..',
  '....kkkkkkk.....',
  '....qqQqqQq.....',
];
const DUNSTAN_STAND = [...DUNSTAN, '....ppp.ppp.....', '....RRR.RRR.....', '....rrr.rrr.....', '....rrr.rrrr....'];
const DUNSTAN_STEP = [...DUNSTAN, '...ppp...ppp....', '..RRR.....RRR...', '..rrr.....rrr...', '..rrr.....rrrr..'];
// on his toes, the hands up before him
const DUNSTAN_READY = [
  '................',
  ...DUNSTAN.slice(0, 8),
  '..qqQqqQqqQqq...',
  '.qqqqQqqQqqqqqss',
  '..qqqqQqqQqqqqss',
  '....qQqqQqqss...',
  '....kkkkkkk.....',
  '...qqQqqQqqq....',
  '...ppp...ppp....',
  '..RRR.....RRR...',
  '..rrr.....rrr...',
  '..rrr.....rrrr..',
];

const HATCHET = (hx: number, hy: number, dx: number, dy: number, head: readonly [number, number, number, number], edge: readonly [number, number, number, number]) => () =>
  paint(34, 27, (p) => {
    for (let i = 0; i < 10; i++) p(Math.round(hx + dx * i), Math.round(hy + dy * i), 2, 1, i < 2 ? 'k' : 'H');
    p(...head, 'A');
    p(...edge, 'E');
  });
/** The stick over the fire and what is on it: a raw fish, or done brown (`c`), either side of it. */
const stick = (raw: boolean, below: boolean) => () =>
  paint(48, 20, (p) => {
    for (let i = 0; i < 14; i++) p(28 + i, 11 - Math.floor(i / 5), 1, 1, 'H');
    const y = below ? 9 : 6;
    p(37, y, 7, 3, raw ? 'f' : 'c');
    p(38, y + (below ? 2 : 0), 5, 1, raw ? 'F' : 'C');
    p(44, y - 1, 2, 1, raw ? 'F' : 'C');
    p(44, y + 3, 2, 1, raw ? 'F' : 'C');
    p(44, y + 1, 1, 1, raw ? 'F' : 'C');
    p(38, y + 1, 1, 1, 'k');
  });

const PEOPLE: Record<WaysideId, Person> = {
  cutter: {
    size: [34, 27], at: [5, 8], top: 1.25,
    looks: { stand: HESSA_STAND, step: [...HESSA, '.......RRRrRRrRR..', '.....rRRRRrRRrRRr.', '.....rrrrrrrrrrr..', '........BB....BB..'], raise: HESSA_UP, strike: HESSA_DOWN, load: HESSA_UP },
    tools: {
      stand: HATCHET(21, 20, 0, -1, [23, 11, 4, 4], [27, 10, 1, 6]),
      step: HATCHET(21, 20, 0, -1, [23, 11, 4, 4], [27, 10, 1, 6]),
      raise: HATCHET(22, 13, -0.7, -1, [10, 2, 4, 4], [9, 1, 1, 6]),
      strike: HATCHET(22, 18, 1, 0.2, [29, 20, 4, 4], [28, 24, 6, 1]),
      load: () => paint(34, 27, (p) => { p(12, 7, 13, 5, 'b'); p(12, 7, 13, 1, 'B'); p(23, 7, 3, 5, 'L'); p(24, 9, 1, 1, 'b'); }),
    },
    pal: { h: '#33211c', y: '#e8b440', s: '#c98d62', e: EYE, R: '#c4552b', r: '#8c3519', w: '#f1e6cc', k: '#4a2c1c', f: '#d0a466', b: '#5c3c26', L: '#e6bd7c', d: '#a8743e', B: '#8a5c38', H: '#a87443', A: '#aab4bf', E: '#f4f8fb' },
  },
  weirkeeper: {
    size: [48, 20], at: [15, 2], top: 1.2,
    looks: { sit: MARTEN_SIT, reach: MARTEN_REACH, hold: MARTEN_HOLD, turn: MARTEN_HOLD, eat: MARTEN_EAT },
    tools: {
      reach: () => paint(48, 20, (p) => { p(12, 13, 4, 6, 'f'); p(12, 13, 1, 6, 'F'); p(11, 19, 2, 1, 'F'); p(15, 19, 2, 1, 'F'); }),
      hold: stick(true, true),
      turn: stick(false, false),
      eat: () => paint(48, 20, (p) => { p(26, 7, 6, 3, 'c'); p(26, 7, 6, 1, 'C'); p(32, 6, 1, 1, 'C'); p(32, 10, 1, 1, 'C'); }),
    },
    pal: { g: '#a8944a', G: '#dcc878', w: '#e6e4da', s: '#b97c52', e: EYE, p: '#4a3020', P: '#7a4a2c', t: '#3f8f92', T: '#2b6a70', q: '#7a6a52', o: '#543722', O: '#8a5a34', f: '#dbe8ee', F: '#86a2b6', c: '#c07a34', C: '#7c451c', H: '#8a6238', k: EYE },
  },
  sparrer: {
    size: [20, 20], at: [2, 1], top: 1.25,
    looks: { stand: DUNSTAN_STAND, step: DUNSTAN_STEP, ready: DUNSTAN_READY },
    tools: {},
    pal: { m: '#7c8894', M: '#c2ced8', n: '#5c6672', h: '#b06a30', s: '#e6b48c', e: EYE, C: '#8a3a30', q: '#ecdcb4', Q: '#b99b62', k: '#3a281c', p: '#5a5f78', R: '#c86a4a', r: '#8a2f26' },
  },
};

const layer = (who: Person, rows: readonly string[]) => paint(who.size[0], who.size[1], (p) => rows.forEach((r, j) => [...r].forEach((c, i) => c !== '.' && p(who.at[0] + i, who.at[1] + j, 1, 1, c))));
const MADE = new Map<string, Map<string, HTMLCanvasElement | null>>();
function made(id: WaysideId, look: WaysideLook, tool: boolean, flip: boolean): HTMLCanvasElement | null {
  const kept = flip ? (tool ? 'tool:f' : 'body:f') : tool ? 'tool' : 'body';
  let of = MADE.get(id);
  if (!of) MADE.set(id, (of = new Map()));
  let by = LOOK_KEYS.get(look);
  if (!by) LOOK_KEYS.set(look, (by = { body: `${look}:body`, 'body:f': `${look}:body:f`, tool: `${look}:tool`, 'tool:f': `${look}:tool:f` }));
  const key = by[kept];
  let c = of.get(key);
  if (c !== undefined) return c;
  const who = PEOPLE[id];
  // (a pose somebody has no picture of: as they mostly are)
  const l: WaysideLook = who.looks[look] ? look : who.looks.stand ? 'stand' : 'sit';
  const rows = tool ? who.tools[l]?.() : layer(who, who.looks[l]!);
  c = rows ? fromMatrix(`wayside:${id}:${l}:${tool ? 'tool' : 'body'}`, rows, who.pal, 'rgba(20,14,10,0.9)', flip) : null;
  of.set(key, c);
  return c;
}
const LOOK_KEYS = new Map<WaysideLook, Record<'body' | 'body:f' | 'tool' | 'tool:f', string>>();

/** One of them in a picture, the tool apart (`waysiderTool`: the same size, laid over it). Cached. */
export const waysiderSprite = (id: WaysideId, look: WaysideLook, flip = false): HTMLCanvasElement => made(id, look, false, flip)!;
export const waysiderTool = (id: WaysideId, look: WaysideLook, flip = false): HTMLCanvasElement | null => made(id, look, true, flip);

// ------------------------------------------------------------------------------------------------ the poses
/** Hessa's strokes: when each falls, how long the hatchet is up before it, and when the log is lifted to the frame. */
const STROKES = [1.3, 2.7, 4.1], RAISED = 0.55, STUCK = 0.35, LOADS = [4.9, 6.4] as const;
/** Marten's fish: out of the basket, over the fire (turned every so often), eaten. */
const FISH = { reach: 2, cooked: 13, turn: 1.8, eaten: 17 };
/** Dunstan sees the ring this long after it shows, and steps back in this long after the blow. */
const SEES = 0.3, BACK = 0.55, STRIDE = 0.45;
/** Which way he goes from his spot, in tiles ahead: into the ring, out of it. */
const IN = 0.7, OUT = -0.35;

/** The picture of a pose, `t` seconds into it. */
export function lookAt(id: WaysideId, pose: WaysidePose, t: number): WaysideLook {
  switch (pose) {
    case 'chop':
      for (const s of STROKES) if (t >= s - RAISED && t < s + STUCK) return t < s ? 'raise' : 'strike';
      return t >= LOADS[0] && t < LOADS[1] ? 'load' : 'stand';
    case 'fish':
      if (t < FISH.reach) return 'reach';
      if (t < FISH.cooked) return Math.floor((t - FISH.reach) / FISH.turn) % 2 || t > FISH.cooked - FISH.turn * 1.5 ? 'turn' : 'hold';
      return t < FISH.eaten ? 'eat' : 'sit';
    case 'sit':
      return 'sit';
    case 'step': {
      const s = stepping(t);
      return s > 0 && s < 1 ? 'step' : 'ready';
    }
    default:
      return id === 'weirkeeper' ? 'sit' : 'stand';
  }
}
/** How far out of the ring he is (0 in it, 1 out), on the sack's clock: `t` is whole swings at whole `SACK.every` seconds. */
export function stepping(t: number): number {
  const u = ((t % SACK.every) + SACK.every) % SACK.every, seen = SACK.every - SACK.shown[0][1] + SEES;
  if (u >= seen) return Math.min(1, (u - seen) / STRIDE);
  return u < BACK ? 1 : Math.max(0, 1 - (u - BACK) / STRIDE);
}

// ------------------------------------------------------------------------------------------------ what lies about
const THINGS: Palette = { k: '#2e2a2c', Y: '#ffc25a', W: '#fff2c4', u: '#5c4a26', v: '#93793c', V: '#cbae62', f: '#dbe8ee', F: '#86a2b6', b: '#5c3c26', B: '#8a5c38', L: '#e6bd7c', d: '#a8743e' };
const LANTERN = ['..k..', '.k.k.', 'kkkkk', 'kYWYk', 'kWWWk', 'kYWYk', 'kkkkk'];
/** The hand a lantern hangs from, in pixels over the feet. */
const CARRIED = 5;
const things = {
  lantern: () => LANTERN,
  carried: () => [...LANTERN, ...Array<string>(CARRIED).fill('.....')],
  basket: () => ['...f.f....', '...fFf.F..', 'VVVVVVVVVV', 'uvVvVvVvVu', 'uVvVvVvVvu', 'uvVvVvVvVu', '.uvVvVvVu.', '.uuuuuuuu.'],
  block: () => ['...BbB....', '...LLb....', '...LLb....', '...LLb....', '..bLLbb...', 'LLLLLLLLLL', 'bBBbBBBbBb', 'bBBbBBBbBb', 'bBBbBBBbBb', 'bBBbBBBbBb'],
};
const thing = (id: keyof typeof things) => fromMatrix(`wayside:${id}`, things[id], THINGS);

const HELD: VoxelOpts = { maxHalf: 1, ao: false, air: true }, FIRE: VoxelOpts = { maxHalf: 1 }, SMALL: VoxelOpts = { maxHalf: 3 }, PROP: VoxelOpts = { maxHalf: 4 };
/** The block and the fire stand this far ahead of who works at them. */
const BESIDE = 1.15;
/** Farther than this from them all, nothing is worked out but once a second. */
const FAR = 64;

type Drawable = { y: number; f: () => void };
/** One of them as this frame shows them. */
export class Wayside {
  out = false;
  /** Where their feet are, in world tiles (Dunstan's step in and out is in it). */
  x = 0;
  y = 0;
  moving = false;
  face: 1 | -1 = 1;
  look: WaysideLook = 'stand';
  spr: HTMLCanvasElement | null = null;
  /** How much weight is in a stroke (0 to 1), for a body that bends. */
  effort = 0;
  /** How high the head is, in tiles: a plate goes just above. */
  readonly top: number;
  readonly body: { key: string; name: string };
  /** What they work at: a chopping block a spot, or the fire; none where a tree or a wall is. Each is asked for once, and stays. */
  readonly works: { x: number; y: number; free: boolean }[] = [];
  asked = -Infinity;
  readonly at = { home: false } as WaysideAt;
  constructor(readonly id: WaysideId) {
    this.top = PEOPLE[id].top;
    this.body = WAYSIDERS[id].bodies[0];
    // (his fire on the side away from the weir, in plain sight)
    if (id === 'weirkeeper') this.face = -1;
  }
}

export class Waysiders {
  /** The player stands in the sack's chalk: Dunstan stops, out of the ring, and counts (set by who draws). */
  watching = false;
  readonly list: readonly Wayside[] = WAYSIDE_IDS.map((id) => new Wayside(id));
  private host!: SupperHost;
  private person: ((w: Wayside) => void) | undefined;
  /** By person: the body with its tool, what is beside them, the lantern. Made once. */
  private readonly parts: readonly { me: Drawable; lamp: Drawable; works: Drawable[] }[] = this.list.map((w) => ({
    me: { y: 0, f: () => this.drawBody(w) },
    lamp: { y: 0, f: () => this.drawLamp(w) },
    works: WAYSIDERS[w.id].spots.map((_, i) => ({ y: 0, f: () => this.drawWork(w, i) })),
  }));

  /** Places them for a frame; nothing is made here. */
  update(g: Game) {
    const wall = g.wallClock();
    for (const w of this.list) {
      const near = !!g.p && w.out && Math.abs(g.p.x - w.x) < FAR && Math.abs(g.p.y - w.y) < FAR;
      if (!near && Math.abs(wall - w.asked) < 1000) continue;
      w.asked = wall;
      const at = waysideAt(g, w.id, w.at);
      w.out = !!at;
      if (at) this.pose(g, w, at);
    }
  }
  private pose(g: Game, w: Wayside, at: WaysideAt) {
    w.x = at.x;
    w.y = at.y;
    w.moving = at.moving;
    // (turned to the player or away from them, they keep the side they had)
    if (Math.abs(at.fx) > 0.2) w.face = at.fx < 0 ? -1 : 1;
    w.effort = 0;
    if (at.moving) w.look = Math.floor(-at.t * 5) & 1 ? 'step' : 'stand';
    else if (at.pose === 'step') {
      const s = this.watching ? 1 : stepping(at.t), k = IN + (OUT - IN) * s;
      w.x += at.fx * k;
      w.y += at.fy * k;
      w.moving = s > 0 && s < 1;
      w.look = this.watching ? 'stand' : lookAt(w.id, 'step', at.t);
    } else {
      w.look = lookAt(w.id, at.pose, at.t);
      if (w.look === 'strike') w.effort = 1;
    }
    w.spr = waysiderSprite(w.id, w.look, w.face < 0);
    if (w.id !== 'sparrer' && !at.moving) this.workAt(g, w, at);
  }
  /** The block or the fire of the spot they are at, on open ground (the fire on whichever side has some: he turns to it). */
  private workAt(g: Game, w: Wayside, at: WaysideAt) {
    for (const k of w.works) if (Math.abs(k.y - at.y) < 0.1 && Math.abs(Math.abs(k.x - at.x) - BESIDE) < 0.1) return;
    const open = (side: number) => g.world.walkable(Math.floor(at.x + side * BESIDE), Math.floor(at.y)) && !g.world.nodeOn(Math.floor(at.x + side * BESIDE), Math.floor(at.y));
    if (w.id === 'weirkeeper' && !open(w.face) && open(-w.face)) w.face = w.face < 0 ? 1 : -1;
    // (another world, another ground)
    if (w.works.length >= WAYSIDERS[w.id].spots.length) w.works.length = 0;
    w.works.push({ x: at.x + w.face * BESIDE, y: at.y, free: open(w.face) });
  }

  /** Everything of theirs in view, for the renderer's sorted list. `body` draws the person instead of the plain picture. */
  drawables(out: Drawable[], host: SupperHost, inView: (x: number, y: number) => boolean, body?: (w: Wayside) => void) {
    this.host = host;
    this.person = body;
    for (let i = 0; i < this.list.length; i++) {
      const w = this.list[i], { me, lamp, works } = this.parts[i];
      if (!w.out) continue;
      for (let j = 0; j < w.works.length; j++) {
        const k = w.works[j];
        if (k.free && inView(k.x, k.y)) ((works[j].y = k.y - 0.04), out.push(works[j]));
      }
      if (!inView(w.x, w.y)) continue;
      me.y = w.y;
      out.push(me);
      if (w.at.lamp) ((lamp.y = w.y + 0.06), out.push(lamp));
    }
  }
  private drawBody(w: Wayside) {
    if (this.person) return this.person(w);
    this.host.shadow(w.x, w.y, 1.15);
    this.host.draw(w.spr!, w.x, w.y + 0.05);
    this.drawTool(w);
  }
  /** What is in their hands, before the body. */
  drawTool(w: Wayside) {
    const c = waysiderTool(w.id, w.look, w.face < 0);
    if (c) this.host.draw(c, w.x, w.y + 0.2, HELD);
  }
  private drawWork(w: Wayside, i: number) {
    const h = this.host, x = w.works[i].x, y = w.works[i].y - 0.02;
    if (w.id === 'cutter') {
      h.shadow(x, y, 0.7);
      return h.draw(thing('block'), x, y, PROP);
    }
    h.draw(campfireSprite(Math.floor(h.t * 6)), x, y, FIRE);
    h.light(x, y - 0.05, 0.4, 1, true);
    h.shadow(w.x - w.face * 0.95, y + 0.1, 0.6);
    h.draw(thing('basket'), w.x - w.face * 0.95, y + 0.1, PROP);
  }
  /** At Night: in the hand of whoever walks or stands with a hand free, on the ground by whoever works. */
  private drawLamp(w: Wayside) {
    const h = this.host, set = w.id === 'weirkeeper' || w.at.pose === 'chop';
    const x = w.x - w.face * (w.id === 'sparrer' ? 0.5 : w.id === 'cutter' ? 0.95 : 1.5), y = w.y + 0.15;
    h.draw(thing(set ? 'lantern' : 'carried'), x, y, set ? SMALL : HELD);
    h.light(x, y, set ? 0.25 : 0.55, 1, false);
  }
}
