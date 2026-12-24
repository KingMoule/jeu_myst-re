// What the starting town's residents do at their posts (townsfolk.ts draws them): one or two small gestures of the trade
// each, with a while of nothing between. A picture only, a function of the picture's seconds and of who it is: nothing is
// rolled, saved or sent, and where they stand, their name and their click are the same as ever.
//
// `workAt` writes a `Work`, one kept a body: no object is made in a frame. With reduced motion they hold still.
import { hash2 } from '../core/rng';
import { fromMatrix } from './sprites';
import type { HeldKind } from './weapons';

/** How one is bent this frame, and what their hand is at. Lengths in tiles. */
export interface Work {
  /** Which gesture (0: none), and how far into it they are (0 out of it, 1 in it). */
  act: 0 | 1 | 2;
  k: number;
  /** Bent towards what they face, and pressed down (`grow`). */
  lean: number;
  dip: number;
  /** The hand from where it rests: ahead of them, up. */
  ahead: number;
  up: number;
  /** The tool's movement in it (`heldAngle`), what it is, and what the other hand has. */
  swing: number;
  /** Turned further than that swing, towards what they face (radians). */
  tilt: number;
  tool: HeldKind | null;
  extra: 'quill' | 'letter' | null;
  /** They look the other way. */
  turned: boolean;
  /** A hammer comes down in this frame. */
  hit: boolean;
}
export const newWork = (): Work => ({ act: 0, k: 0, lean: 0, dip: 0, ahead: 0, up: 0, swing: 0.5, tilt: 0, tool: null, extra: null, turned: false, hit: false });

/** Seconds from one gesture to the next, and those one takes to begin and to end. */
export const TURN_S = 7;
const EASE_S = 0.45;
/** Hammer blows a second: the forge is heard by them, and no oftener than the town's sound has room for (tests/townsound.test.ts). */
export const BLOWS = 0.55;
/** A hammer's way (0 up .. 1 down): slowly up, quickly down, a moment on the iron. */
export function hammer(t: number): number {
  const u = (((t * BLOWS) % 1) + 1) % 1;
  return u < 0.6 ? 1 - Math.sin((u / 0.6) * (Math.PI / 2)) : u < 0.7 ? 0 : u < 0.77 ? ((u - 0.7) / 0.07) ** 2 : 1;
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * What body `i` (its place in the list), of `key`, does at `t` (s); `rest`: the tool's movement when they do nothing;
 * `was`: the second of the frame before; `post`: they stand at their work, their things by them (`POSTS`); `calm`: reduced motion.
 */
export function workAt(key: string, i: number, t: number, rest: number, was: number, post: boolean, calm: boolean, w: Work): Work {
  w.act = 0;
  w.k = w.lean = w.dip = w.ahead = w.up = w.tilt = 0;
  w.swing = calm ? 0.5 : rest;
  w.tool = w.extra = null;
  w.turned = w.hit = false;
  // (an anvil and a kettle are not carried about)
  if (calm || (!post && Object.hasOwn(POSTS, key))) return w;
  // (each their own slots: no two begin together)
  const own = t / TURN_S + i * 0.37, slot = Math.floor(own), u = own - slot;
  const pick = hash2(i, slot, 0x7a3d);
  // (the smith is at her anvil more often than not)
  const act = key === 'smith' ? (pick < 0.12 ? 0 : pick < 0.78 ? 1 : 2) : pick < 0.16 ? 0 : pick < 0.62 ? 1 : 2;
  if (!act) return w;
  const s = u * TURN_S, k = Math.max(0, Math.min(1, s / EASE_S, (TURN_S - s) / EASE_S));
  w.act = act;
  w.k = k;
  const first = act === 1;
  switch (key) {
    case 'trader':
      if (first) {
        // something in the pans: up before her eyes, they tip, and settle
        w.up = 0.2 * k;
        w.lean = 0.03 * k;
        w.swing = 0.5 + 1.1 * Math.sin(s * 3.4) * (1 - u) ** 1.4 * k;
      } else {
        // who else is coming? a look over the market, a nod
        w.turned = u > 0.2 && u < 0.62;
        w.dip = 0.04 * k * Math.max(0, Math.sin(s * 2.7)) ** 6;
      }
      break;
    case 'vault_clerk':
      if (first) {
        // key by key along the ring, close to his eyes
        w.up = 0.12 * k;
        w.ahead = -0.06 * k;
        w.lean = 0.05 * k;
        w.swing = mix(rest, Math.floor(u * 7) / 3.5 - 0.6, k);
      } else {
        // are they all there? he shakes them, and looks behind him
        w.swing = 0.5 + 0.7 * k * Math.sin(s * 15) * (s % 2.2 < 0.8 ? 1 : 0.1);
        w.turned = u > 0.5 && u < 0.8;
      }
      break;
    case 'apothecary':
      if (first) {
        // she grinds, her weight on it
        w.ahead = 0.045 * k * Math.cos(s * 7);
        w.up = 0.03 * k * Math.sin(s * 7);
        w.swing = mix(rest, 0.5 + 1.2 * Math.sin(s * 7), k);
        w.lean = 0.03 * k;
        w.dip = 0.025 * k * (0.5 + 0.5 * Math.sin(s * 7));
      } else {
        // and smells what it has come to
        w.up = 0.3 * k;
        w.ahead = -0.1 * k;
        w.lean = 0.05 * k;
      }
      break;
    case 'smith':
      if (first) {
        const h = hammer(t), before = hammer(was);
        w.swing = mix(rest, h, k);
        w.tilt = (0.35 + 0.45 * h) * k;
        w.ahead = -0.14 * k;
        w.up = 0.34 * k;
        w.lean = 0.07 * h * k;
        w.dip = 0.04 * h * k;
        w.hit = k === 1 && h === 1 && before < 1;
      } else {
        // bent over the piece, the hammer down
        w.swing = mix(rest, 1, k);
        w.tilt = 0.8 * k;
        w.ahead = -0.14 * k;
        w.up = 0.34 * k;
        w.lean = (0.09 + 0.02 * Math.sin(s * 2)) * k;
        w.dip = 0.05 * k;
      }
      break;
    case 'gate_warden_1':
      if (first) {
        // the lantern up, and he looks down the road under it
        w.up = 0.22 * k;
        w.lean = 0.07 * k;
      } else {
        // the pole's foot on the stones, twice
        const b = s % (TURN_S / 2);
        w.up = b < 0.5 ? 0.14 * k * Math.sin((b / 0.5) * Math.PI) : 0;
        w.dip = b > 0.45 && b < 0.65 ? 0.03 * k : 0;
      }
      break;
    case 'gate_warden_2':
      if (first) {
        // who came through, in her book
        w.extra = 'quill';
        w.up = 0.1 * k;
        w.lean = 0.05 * k;
        w.dip = 0.02 * k;
      } else {
        w.turned = u > 0.15 && u < 0.6;
        w.lean = -0.03 * k;
      }
      break;
    case 'courier':
      if (first) {
        // a letter out of the bag: whose is it?
        w.extra = 'letter';
        w.lean = 0.05 * k;
      } else {
        // from one foot to the other: he would rather be off
        w.lean = 0.05 * k * Math.sin(s * 5);
        w.dip = 0.035 * k * Math.abs(Math.sin(s * 5));
      }
      break;
    case 'registrar':
      if (first) {
        // the book open; a page turned now and then
        w.tool = k > 0.4 ? 'book' : null;
        w.up = 0.1 * k;
        w.ahead = 0.04 * k;
        w.lean = 0.05 * k;
        const p = s % 2.3;
        w.swing = 0.5 + (p < 0.3 ? 2.2 * Math.sin((p / 0.3) * Math.PI) : 0);
      } else {
        // where was it again? he looks up
        w.lean = -0.05 * k;
        w.turned = u > 0.35 && u < 0.7;
      }
      break;
    case 'innkeeper':
      if (first) {
        // the ladle turned over into the kettle, and round
        w.swing = mix(rest, 6.4 + 0.35 * Math.sin(s * 3.6), k);
        w.up = 0.4 * k;
        w.ahead = (0.1 + 0.06 * Math.cos(s * 3.6)) * k;
        w.lean = 0.05 * k;
      } else {
        // up to her mouth: a little more salt
        w.swing = mix(rest, -1.3, k);
        w.up = 0.12 * k;
        w.ahead = -0.02 * k;
        w.lean = -0.02 * k;
        w.dip = u > 0.55 ? 0.035 * Math.max(0, Math.sin((s - 0.55 * TURN_S) * 5)) : 0;
      }
      break;
  }
  return w;
}

// ------------------------------------------------------------------------------------------------ the pictures
/** What the other hand has. */
export const extraSprite = (e: 'quill' | 'letter'): HTMLCanvasElement =>
  e === 'quill'
    ? // (a jay's feather: a white one is lost on the white page)
      fromMatrix('trade:quill', ['....w', '...wW', '..wWw', '..wWw', '..wW.', '.wW..', '.s...', 'i....'], { w: '#4f86c6', W: '#b4d4f4', s: '#f7f1dd', i: '#2a2420' }, 'rgba(20,14,10,0.9)')
    : fromMatrix('trade:letter', ['wwwwww', 'wllllw', 'wwrrww', 'wlrrlw', 'wwwwww'], { w: '#f7efd8', l: '#a89878', r: '#d23a2e' }, 'rgba(20,14,10,0.9)');

/** What stands by one at their post, how far ahead of them and in front (tiles). */
export interface Post {
  spr: () => HTMLCanvasElement;
  ahead: number;
  front: number;
  /** How high a blow lands. */
  top: number;
}
export const POSTS: Readonly<Record<string, Post>> = {
  // an anvil on its block, a bar on it red at the end
  smith: {
    ahead: 0.84, front: 0.12, top: 0.62,
    spr: () => fromMatrix('trade:anvil', ['..rRbb....', 'AAAAAAAAA.', 'aaAAAAAAAA', '..aaAAaa..', '...aaaa...', '..tTTTTt..', '..tTtTTt..', '..kkkkkk..', '..tTTtTt..'],
      { r: '#ff7a2c', R: '#ffd45e', b: '#6e7780', A: '#7d8792', a: '#4d555f', t: '#6b4a2f', T: '#8a6240', k: '#3a322c' }, 'rgba(20,14,10,0.9)'),
  },
  // a kettle on three legs over its embers
  innkeeper: {
    ahead: 0.78, front: 0.12, top: 0.4,
    spr: () => fromMatrix('trade:kettle', ['.kssSssk.', 'KKKKKKKKK', '.kKkkkkk.', '.kKkkkkk.', '..kkkkk..', '.i.eEe.i.', '.i.EeE.i.'],
      { s: '#e8963c', S: '#f6bd5e', k: '#3a3230', K: '#5c524e', i: '#241e1e', e: '#ff7a2c', E: '#ffc04a' }, 'rgba(20,14,10,0.9)'),
  },
};
