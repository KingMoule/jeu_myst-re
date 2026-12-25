// The residents drawn (docs/design/town/people.md §7, ticket P11; looks: voice.md §3, tools: kit.md §6). Where each stands
// comes from `whereIs` (src/game/realm/townsfolk.ts), one `Whereabouts` kept a body. Names and scrolls: Renderer.drawResident.
//
// They must read as townspeople from across the square, before any name does. An adventurer is 14 pixels high, two legs
// under a short tunic; a resident has an outline of their own (a flared coat, a round apron, a wide cap) and a tool drawn
// larger than life in the hand on the side they face.
//
// For the renderer: `Renderer.residents` is a `Residents`. `on` shows them (main.ts), `scrolls` who has a quest for you,
// `list` has every body with its place of this frame and `top`, where a plate goes; `marks` how far the town is mended.
import { TOWN_BODIES, TOWNSFOLK_HUB, type SeatId, type TownBody } from '../data/townsfolk';
import type { Seat } from '../data/towns/types';
import type { Game } from '../game/game';
import { raising, tug } from '../game/raising';
import { townOf } from '../game/realm/town';
import { whereIs, type Whereabouts } from '../game/realm/townsfolk';
import { handSpot } from '../game/ropes';
import { seasonAt } from '../game/seasons';
import { scrollsOf } from '../game/townanswers/quests';
import { residentsTown, townWire, type TownWire } from '../game/townkit';
import { fromMatrix, type Palette } from './sprites';
import { Supper } from './supper';
import { hammer, newWork, workAt, type Work } from './trades';
import type { HeldKind } from './weapons';
import { NO_MARKS, type TownMarks } from './townmarks';

interface Look {
  /** From the top of the head to above the last rows; then those rows standing, and in mid-step. Facing right. */
  rows: string[];
  stand: string[];
  step: string[];
  pal: Palette;
  /** What is drawn in the hand when it is not the body's `tool` as it stands. */
  holds?: HeldKind;
  /** The hand that holds the tool: tiles ahead of the middle, tiles up (as on screen), tiles in front. */
  hand: [ahead: number, up: number, front: number];
  /** The way they look while they stand. */
  side: 1 | -1;
  /** The tool's idle movement: radians a second of its rhythm; `tap`: it falls and rests, instead of swaying. */
  beat: number;
  tap?: boolean;
}

const EYE = '#1a1410';
const LOOKS: Record<string, Look> = {
  // a long plum coat flared to the ground, a high collar, a silver bun
  trader: {
    rows: [
      '......ww......',
      '.....wwww.....',
      '......ww......',
      '....wwwwww....',
      '....wssssw....',
      '....sesses....',
      '...CssssssC...',
      '...CCssssCC...',
      '..ccCCccCCcc..',
      '.cccccggccccc.',
      '.cDcccggcccDc.',
      '.cDccccccccDc.',
      '.s.cccggccc.s.',
      '...cccccccc...',
      '..cccccggcccc.',
    ],
    stand: ['.cccccDDccccc.', '.ccccDDDDcccc.', 'cccccD..Dccccc', '..BB......BB..'],
    step: ['.cccccDDccccc.', 'ccccDDDDDcccc.', 'ccccD...Dcccc.', '.BB......BB...'],
    pal: { w: '#dfe3ea', s: '#dba67c', e: EYE, c: '#8a3a78', C: '#b45c9e', D: '#5e2452', g: '#f0c654', B: '#2a1c22' },
    hand: [0.62, 0.42, 0.2], side: 1, beat: 1.1,
  },
  // thin as a post, a navy coat buttoned wrong, a neat parting
  vault_clerk: {
    rows: [
      '..hhhhh...',
      '.hhhHhhh..',
      '.hssssss..',
      '.sesses...',
      '.ssssss...',
      '..ssss....',
      '..nwwn....',
      '.nnwwnnn..',
      '.nNngnNn..',
      '.nNnngNn..',
      '.nNngnNn..',
      '.nNnngNn..',
      '.snnnnns..',
      '..nnnnn...',
      '..nn.nn...',
    ],
    stand: ['..pp.pp...', '..pp.pp...', '..BB.BB...'],
    step: ['..pp.pp...', '.pp...pp..', '.BB...BB..'],
    pal: { h: '#5a3a22', H: '#a87a4a', s: '#f0c8a0', e: EYE, n: '#2f4a8c', N: '#1e3166', w: '#f2efe6', g: '#f0c654', p: '#3a3f52', B: '#1c1a20' },
    hand: [0.4, 0.78, 0.14], side: 1, beat: 2.2,
  },
  // tall, a wide straw hat with a sprig in it, spectacles; a long linen apron, stained, over the bottle-green robe
  // (robe alone, she was one more adventurer in green: the hat is what is seen of her from above)
  apothecary: {
    rows: [
      '.....yyyyl....',
      '....yyyyyyll..',
      '....pppppp.l..',
      '.yyyyyyyyyyyy.',
      'yyyyyyyyyyyyyy',
      '...hYeYYeYh...',
      '...hssssssh...',
      '...hhsssshh...',
      '...ggwggwgg...',
      '..gggwwwwggg..',
      '.gggwwwwwwggg.',
      '.gDgwwwwwwgDg.',
      '.gDgwwlwwwgDg.',
      '.ssgwwwwlwgss.',
      '...gwwwwwwg...',
      '...gwlwwwwg...',
    ],
    stand: ['..ggwwwwwwgg..', '..ggwwwwwwgg..', '..ggWWWWWWgg..', '.gggggDgggggg.'],
    step: ['..ggwwwwwwgg..', '..ggwwwwwwggg.', '.gggWWWWWWgg..', '.ggggggDggggg.'],
    pal: { y: '#f2c95c', p: '#7a3f8c', h: '#2e2028', s: '#c88e64', e: '#24303a', Y: '#e8f0f0', g: '#17604a', D: '#0f4434', w: '#f6efdc', W: '#d3c6a4', l: '#7fc045' },
    hand: [0.44, 0.36, 0.24], side: 1, beat: 3.4,
  },
  // broad, bare arms, a soot-black apron, a copper braid, a small bell at the belt
  smith: {
    rows: [
      '......oooooo....',
      '.....oooooooo...',
      '.....ossssso....',
      '....oosesses....',
      '....oossssss....',
      '...oo..ssss.....',
      '...oorrkkkkrrr..',
      '..rOorrkkkkrrrr.',
      '.sso.kkkkkkk.sss',
      '.sss.kkkkkkk.sss',
      '.sss.kKKKKKk.ss.',
      '..ss.kkgkkkk.ss.',
      '.....kgggkkk....',
      '.....kkkkkkk....',
    ],
    stand: ['.....kkkkkkk....', '.....pp...pp....', '....BBB...BBB...'],
    step: ['.....kkkkkkk....', '....pp....pp....', '...BBB....BBB...'],
    pal: { o: '#d8702e', O: '#a84e1c', s: '#d29468', e: EYE, r: '#c4b49a', k: '#34303a', K: '#5a5462', g: '#ffd45e', p: '#4a3c30', B: '#1e1814' },
    hand: [0.5, 0.36, 0.18], side: 1, beat: 2.6, tap: true,
  },
  // the watch: steel caps with a brass brim and a plain steel comb, brindle-striped tabards; he is tall
  gate_warden_1: {
    rows: [
      '......rr......',
      '.....mrrm.....',
      '....mMrrmm....',
      '....mMrrmm....',
      '..gggggggggg..',
      '....ssssss....',
      '....sesses....',
      '....ssssss....',
      '....jjjjjj....',
      '...tbtbbtbt...',
      '..ltbtbbtbtl..',
      '..ltbtbbtbtl..',
      '..ltbtbbtbtl..',
      '..stbtbbtbts..',
      '...LLLLLLLL...',
      '...tbtbbtbt...',
      '...tbtbbtbt...',
    ],
    stand: ['...tbt..tbt...', '....pp..pp....', '....BB..BB....'],
    step: ['...tbt..tbt...', '...pp....pp...', '...BB....BB...'],
    pal: { m: '#66788c', M: '#9fb2c4', r: '#c6d2dc', g: '#dba63c', s: '#d8a078', e: EYE, j: '#6a4a30', t: '#f0d49a', b: '#7a4524', l: '#8f8a86', L: '#3a281c', p: '#4a4a56', B: '#221a16' },
    hand: [0.42, 0.45, 0.2], side: -1, beat: 1.2,
  },
  // ...she is short, her cap a size too large
  gate_warden_2: {
    rows: [
      '......rr......',
      '.....mrrm.....',
      '....mMrrmm....',
      '...mMMrrmmm...',
      '..gggggggggg..',
      '...hssssssh...',
      '...hsesessh...',
      '....ssssss....',
      '...tbtbbtbt...',
      '..ltbtbbtbtl..',
      '..stbtbbtbts..',
      '...LLLLLLLL...',
    ],
    stand: ['...tbtbbtbt...', '....pp..pp....', '....BB..BB....'],
    step: ['...tbtbbtbt...', '...pp...pp....', '...BB...BB....'],
    pal: { m: '#66788c', M: '#9fb2c4', r: '#c6d2dc', g: '#dba63c', h: '#c8742e', s: '#ecc09a', e: EYE, t: '#f0d49a', b: '#7a4524', l: '#8f8a86', L: '#3a281c', p: '#4a4a56', B: '#221a16' },
    hand: [0.28, 0.27, 0.34], side: -1, beat: 0.8,
  },
  // always leaning, a bright red scarf blown out behind, patched knees
  courier: {
    rows: [
      '........hhhh....',
      '.......hhhhhh...',
      '......hhhssss...',
      '.......hsesse...',
      '.......ssssss...',
      'rr...rrrrrrrr...',
      'rrrrrrrRRRRr....',
      '.rrRR.ttrrtt....',
      '......tttRtts...',
      '.....sttttt.s...',
      '.....s.TTTT.....',
    ],
    stand: ['......pppp......', '......pp.pp.....', '.....yp..yp.....', '.....pp..pp.....', '.....BB..BBB....'],
    step: ['......pppp......', '.....pp..ppp....', '....yp....yp....', '...pp.....pp....', '...BB.....BBB...'],
    pal: { h: '#3a2418', s: '#b87a50', e: EYE, r: '#ec2f2a', R: '#b01c1e', t: '#e6d8b8', T: '#6a4a30', p: '#6a7a52', y: '#e0b04a', B: '#4a2c1a' },
    hand: [0.36, 0.7, 0.2], side: 1, beat: 3,
  },
  // stooped, bald but for two tufts, an ink-violet gown to the ground, a long straw-yellow scarf, his book hugged tight
  registrar: {
    rows: [
      '.......ssss...',
      '......ssSSss..',
      '......sSSsss..',
      '.....wssssssw.',
      '.....wseYseYw.',
      '......ssssss..',
      '...vyyyyyyyy..',
      '..vyyYyyyyyv..',
      '.vvyyvvvvvvvv.',
      '.vdyyvvvvvvvv.',
      '.vdyyvvvvvvsv.',
      '.vdyyvvvvvvss.',
      '.vdyYvvvvvvv..',
      '..vyyvdvvvvv..',
      '..vyyvdvvvvv..',
    ],
    stand: ['..vrrvdvvdvv..', '..vvvvdvvdvvv.', '.vvvvvdvvdvvv.', '.VVVVVVVVVVVV.'],
    step: ['..vrrvdvvdvv..', '.vvvvvdvvdvv..', '.vvvvdvvvvdvv.', 'VVVVVVVVVVVV..'],
    pal: { s: '#eec6a0', S: '#fbe3c8', w: '#e4e2dc', e: EYE, Y: '#cfe0ea', v: '#4a3f9a', V: '#7c70c8', d: '#332a70', y: '#ecc85a', r: '#b8862e' },
    holds: 'tome', hand: [0.34, 0.4, 0.3], side: 1, beat: 0.7,
  },
  // round, a cream cap, a big orange apron
  innkeeper: {
    rows: [
      '.....wwwwww.....',
      '....wwwwwwww....',
      '....wWWWWWWw....',
      '.....ssssss.....',
      '....hsesses.....',
      '.....ssssss.....',
      '....bbssssbb....',
      '...bbaaaaaabb...',
      '..bbaaaaaaaabb..',
      '.bbbaaaaaaaabbb.',
      '.bbaaaAAAAaaabb.',
      '.ssaaaaaaaaaass.',
      '..baaaaaaaaaab..',
    ],
    stand: ['..baaaaaaaaaab..', '..bbaaaaaaaabb..', '...bbaaaaaabb...', '....BB....BB....'],
    step: ['..baaaaaaaaaab..', '..bbaaaaaaaabb..', '..bbaaaaaabb....', '...BB....BB.....'],
    pal: { w: '#fbf3dc', W: '#d8c69e', h: '#b9b2a8', s: '#f0b890', e: EYE, b: '#7c5a48', a: '#ff9a2e', A: '#d0701a', B: '#3a2418' },
    hand: [0.52, 0.42, 0.24], side: 1, beat: 1.7,
  },
};

/** A body's sprite: trade clothes, the tool apart. `step`: the walk's frame, 0 standing. Cached by body and step. */
export function residentSprite(body: TownBody, step: number, flip = false): HTMLCanvasElement | null {
  const l = Object.hasOwn(LOOKS, body.key) ? LOOKS[body.key] : null;
  if (!l) return null;
  let made = MADE.get(l);
  if (!made) MADE.set(l, (made = []));
  const at = (step & 1) + (flip ? 2 : 0);
  return (made[at] ??= fromMatrix(`folk:${body.key}:${step & 1}`, [...l.rows, ...(step & 1 ? l.step : l.stand)], l.pal, 'rgba(20,14,10,0.9)', flip));
}
const MADE = new Map<Look, HTMLCanvasElement[]>();

/** The scroll over the head of somebody with a quest for you, a roll at its top and its foot, and a red seal. */
export const scrollSprite = (): HTMLCanvasElement =>
  fromMatrix('folk:scroll', ['bbbbbbbbb', '.ppppppp.', '.plllllp.', '.ppppppp.', '.plllrrp.', '.ppprrrp.', 'bbbbbrrbb'], { b: '#b98a4e', p: '#f6e7bd', l: '#9a7a4c', r: '#d23a2e' }, 'rgba(24,14,8,0.95)');

/** One resident as this frame shows them. */
export interface Resident {
  readonly seat: SeatId;
  readonly body: TownBody;
  /** What is drawn in their hand. */
  readonly tool: HeldKind;
  /** Drawn: not indoors, and the residents are shown at all. */
  out: boolean;
  /** Where their feet are, in world tiles. */
  x: number;
  y: number;
  moving: boolean;
  face: 1 | -1;
  spr: HTMLCanvasElement | null;
  /** The hand (ahead, up, in front, as `Look.hand`) and the tool's movement in it, 0 to 1 (`heldAngle`). */
  readonly hand: readonly [number, number, number];
  swing: number;
  /** What they are at while they stand (trades.ts), and whether that is at their post, where the things of their trade are. */
  readonly work: Work;
  post: boolean;
  /** How high their head is, in tiles over their feet as on screen: a plate goes just above. */
  readonly top: number;
}

/** Is (x, y) where they work, by day or in the rain? */
function atWork(seat: Seat | undefined, x: number, y: number): boolean {
  if (!seat) return false;
  if (seat.rain[0] === x && seat.rain[1] === y) return true;
  for (const p of seat.work) if (p[0] === x && p[1] === y) return true;
  return false;
}

export class Residents {
  /** Shown at all, they and the town's marks (main.ts turns it on; off, the town looks as without them). */
  on = false;
  /** Testing: a wall clock (ms) of their own; null: the game's. */
  clock: number | null = null;
  /** Testing: the marks' stages set by hand; null: as the wire tells them. */
  stages: TownMarks | null = null;
  /** The evening in the Hearth's yard (supper.ts); its `look` by hand for tests. */
  readonly supper = new Supper();
  /** The marks' stages of this frame. */
  marks: TownMarks = NO_MARKS;
  /** The seats with a quest to give this player, or a step to take from them: a scroll over their head (`scrollsOf`). */
  scrolls: ReadonlySet<SeatId> = new Set();
  /** The game whose 'quests' is heard, and the picture's second the scrolls were last asked at. */
  private listening: Game | null = null;
  private asked = -Infinity;
  private told: TownWire | null = null;
  private heard: TownMarks = NO_MARKS;
  readonly list: readonly Resident[] = TOWN_BODIES.map(({ seat, body }) => {
    const l = LOOKS[body.key];
    return { seat, body, tool: l?.holds ?? body.tool, out: false, x: 0, y: 0, moving: false, face: l?.side ?? 1, spr: null, hand: l?.hand ?? [0.3, 0.3, 0.12], swing: 0, work: newWork(), post: false, top: l ? (l.rows.length + l.stand.length) / 16 : 1 };
  });
  private was = 0;
  private readonly at: Whereabouts = { x: 0, y: 0, moving: false, fx: 0, fy: 1, home: true };

  /** Places everybody for a frame; `t`: the picture's own seconds. Nothing is made here: it runs every frame. */
  update(g: Game, t: number, calm = false) {
    const was = this.was;
    this.was = t;
    const town = this.on && !g.delve ? residentsTown(g) : null, drawn = town && townOf(TOWNSFOLK_HUB);
    this.supper.update(town, town ? townWire(g).supper : undefined, g.now, t);
    if (!town || !drawn) {
      this.marks = NO_MARKS;
      for (const r of this.list) r.out = false;
      return;
    }
    const wire = townWire(g), wall = this.clock ?? g.wallClock(), season = seasonAt(g.now).def.id, gather = wire.gather;
    // (once a second, and at once when a quest moves; no player, no quests)
    if (g.p) {
      if (g !== this.listening) {
        this.listening = g;
        this.asked = -Infinity;
        g.on('quests', () => (this.asked = -Infinity));
      }
      if (Math.abs(t - this.asked) >= 1) {
        this.asked = t;
        this.scrolls = scrollsOf(g) as ReadonlySet<SeatId>;
      }
    }
    if (wire !== this.told) (this.told = wire), (this.heard = Object.fromEntries(wire.marks.map(([id, , stage]) => [id, stage])));
    this.marks = this.stages ?? this.heard;
    // (the hands at the ropes of the season's work haul on the beat all keep: raising.ts)
    const raise = raising(g), pull = raise ? tug(raise, g.now) : 0;
    for (let i = 0; i < this.list.length; i++) {
      const r = this.list[i], w = whereIs(drawn, r.body.key, wall, season, gather, this.at), l = LOOKS[r.body.key];
      r.out = !w.home && !!l;
      if (!r.out) continue;
      r.x = town.x + w.x + 0.5;
      r.y = town.y + w.y + 0.5;
      const rope = raise && !w.moving ? handSpot(drawn, r.body.key, gather) : null;
      if (rope) (r.x += rope.dx * pull), (r.y += rope.dy * pull);
      r.moving = w.moving;
      // (walking up or down the screen they keep the side they had)
      if (rope) r.face = rope.dx > 0 ? -1 : 1;
      else if (!w.moving) r.face = l.side;
      else if (Math.abs(w.fx) > 0.2) r.face = w.fx < 0 ? -1 : 1;
      const s = Math.sin(t * l.beat + i * 1.9), rest = l.tap && !w.moving ? Math.max(0, s) ** 3 : 0.5 + 0.5 * s;
      r.post = !w.moving && atWork(town.plan.seats[r.body.key], w.x, w.y);
      // (walking the hand is as it was)
      workAt(w.moving || rope ? '' : r.body.key, i, t, r.post && l.tap ? 0.1 : rest, was, r.post, calm || w.moving || !!rope, r.work);
      if (w.moving && !calm) r.work.swing = rest;
      if (r.work.turned) r.face = r.face < 0 ? 1 : -1;
      // (the forge is heard by it, whatever is seen)
      r.swing = calm && r.post && l.tap ? hammer(t) : r.work.swing;
      r.spr = residentSprite(r.body, w.moving || (rope && pull > 0.02) ? Math.floor(t * 5 + i * 0.37) & 1 : 0, r.face < 0);
    }
  }
}
