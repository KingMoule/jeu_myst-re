/**
 * Monsters 5.0 made visible (game/behaviors.ts): a leaper's mark on the ground and a scorcher's embers; Monsters 5.1
 * adds a hurler's lane; Monsters 6 a swooper's mark, a weaver's glob mark and webs, a snagroot's ring of creeping
 * roots and the roots holding whoever it caught. All are ground marks (Renderer.onGround: painted on the 3D ground
 * layer under feet and walls, or straight on the classic 2D view before anything stands on it). Timing curves and
 * colours are pure and unit-tested; the renderer adds the 3D motes, the leaper's crouch and arc, the slam, and the
 * boulder itself. Every warning shares the same warm rim (MARK_RIM): an orange ring means "step out".
 */
import {
  EMBER_KINDLE,
  EMBER_LIFE,
  EMBER_R,
  HURL_HALF,
  ROOT_HOLD,
  WEB_LIFE,
  WEB_R,
  emberBurning,
  heaveWindup,
  leapRadius,
  leapWindup,
  rootRadius,
  rootWindup,
  swoopRadius,
  swoopWindup,
  webLive,
  webWindup,
} from '../game/behaviors';
import type { Game, Lane, Monster, Web } from '../game/game';
import { lerpHex } from './daylight';

/** A leap's mark: the same warm warning on every ground (reads on grass, mud, ash and snow alike). */
export const MARK_RIM = '#ffb36a';
export const MARK_FILL = '#ff5a2a';
/** The last part of an ember's life, when it dies down (seconds). */
export const EMBER_FADE = 0.6;

/** Perceived brightness of a '#rrggbb' colour, 0..1. */
export function luma(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** An ember's colour: the brighter of its maker's two colours (a slime's moss, a hound's flame). */
export const emberColor = (def: { color: string; accent: string }) => (luma(def.accent) > luma(def.color) ? def.accent : def.color);

/**
 * How an ember looks `age` seconds after it was laid: its size (share of EMBER_R) and strength (0..1). Kindling it
 * is small and dim and grows; caught it is full and bright; it shrinks and fades over its last EMBER_FADE.
 */
export function emberLook(age: number): { r: number; a: number } {
  if (!(age >= 0) || age >= EMBER_LIFE) return { r: 0, a: 0 };
  if (age < EMBER_KINDLE) {
    const u = age / EMBER_KINDLE;
    return { r: 0.45 + 0.35 * u, a: 0.3 + 0.25 * u };
  }
  const left = EMBER_LIFE - age;
  if (left < EMBER_FADE) {
    const f = 1 - left / EMBER_FADE;
    return { r: 1 - 0.3 * f, a: 1 - f };
  }
  return { r: 1, a: 1 };
}

/** The flicker of a burning ember (0.75..1), different per ember. */
export const emberFlicker = (t: number, seed: number) => 0.875 + 0.125 * Math.sin(t * 17 + seed * 2.3) * Math.sin(t * 7.3 + seed);

/** How full a leap's mark is (0 just marked .. 1 it takes off), and 1 while it is in the air. */
export function markFill(now: number, m: Monster): number {
  if (m.leapOff === undefined) return 0;
  const u = leapWindup(now, m);
  return u < 0 ? 1 : u;
}

/** The mark's pulse: quicker as the take-off nears (0..1). */
export const markPulse = (t: number, fill: number) => 0.5 + 0.5 * Math.sin(t * (8 + 14 * fill));

/** How strongly a crouching leaper glows (3D tint past white): rises over its crouch. */
export const crouchGlow = (u: number) => (u < 0 ? 0 : Math.min(1, u) * 0.8);

/** The leaper's shiver while crouched (tiles, sideways). */
export const crouchShiver = (t: number, u: number) => (u < 0 ? 0 : Math.sin(t * 46) * 0.035 * Math.min(1, u + 0.3));

/** How full a boulder's lane is: 0 as the hurler lifts it .. 1 as it throws, and 1 while the boulder rolls. */
export function laneFill(now: number, m: Monster): number {
  if (!m.hurl) return 0;
  const u = heaveWindup(now, m);
  return u < 0 ? 1 : u;
}

/** Which of its 4 frames a boulder `at` tiles down its lane shows (a quarter turn every BOULDER_TURN tiles). */
export const BOULDER_TURN = 0.4;
export const boulderFrame = (at: number) => (Number.isFinite(at) && at > 0 ? Math.floor(at / BOULDER_TURN) % 4 : 0);

/** Thrown down from overhead, it reaches the lane within this many tiles of its hurler's feet. */
const DROP = 0.8;

/**
 * Where a hurler's boulder is `now` and how it looks: (x, y) on the ground, `lift` tiles over it (held overhead while
 * it heaves, rising a little; falling to the lane as it is thrown), its scale on the sprite and its roll frame.
 * Null when it has none.
 */
export function boulderAt(now: number, m: Monster): { x: number; y: number; lift: number; scale: number; frame: number } | null {
  const L = m.hurl;
  if (!L) return null;
  const top = m.size * 0.95;
  const u = heaveWindup(now, m);
  if (u >= 0) {
    // lifted overhead and pressed up: it grows into its full size by the throw
    const e = 1 - (1 - u) * (1 - u);
    return { x: m.x + (m.face || 1) * 0.08 * m.size, y: m.y + 0.04, lift: top + 0.25 * e, scale: 0.85 + 0.3 * e, frame: 0 };
  }
  const at = L.at;
  const lift = at < DROP ? (top + 0.25) * (1 - at / DROP) : Math.abs(Math.sin((at / BOULDER_TURN) * Math.PI)) * 0.04;
  return { x: L.x0 + L.ux * at, y: L.y0 + L.uy * at, lift, scale: 1.18, frame: boulderFrame(at) };
}

/** How full a swooper's mark is (0 just marked .. 1 it dives), and 1 while it comes down. */
export function swoopFill(now: number, m: Monster): number {
  if (m.swoopOff === undefined) return 0;
  const u = swoopWindup(now, m);
  return u < 0 ? 1 : u;
}

/** How full a weaver's glob mark is (0 it rears .. 1 the glob lands). */
export function webMarkFill(now: number, m: Monster): number {
  if (m.webOff === undefined) return 0;
  const u = webWindup(now, m);
  return u < 0 ? 1 : u;
}

/** The last part of a web's life, when it frays and fades (seconds). */
export const WEB_FADE = 1;

/**
 * How a web looks `age` seconds after it landed: its size (share of WEB_R) and strength (0..1). It splats out quickly
 * to full size, holds, then frays over its last WEB_FADE.
 */
export function webLook(age: number): { r: number; a: number } {
  if (!(age >= 0) || age >= WEB_LIFE) return { r: 0, a: 0 };
  const grow = Math.min(1, age / 0.15);
  const left = WEB_LIFE - age;
  return { r: 0.7 + 0.3 * grow, a: left < WEB_FADE ? left / WEB_FADE : 1 };
}

/** How far a snagroot's roots have crept in from the rim (0 .. 1 at the centre), 1 as the ring closes. */
export function rootCreep(now: number, m: Monster): number {
  if (m.rootOff === undefined) return 0;
  const u = rootWindup(now, m);
  return u < 0 ? 1 : u;
}

/** How tight the roots still hold a victim (1 just caught .. 0 let go). */
export function rootGrip(now: number, m: Monster): number {
  if (!m.rootHeld || m.rootUntil === undefined) return 0;
  return Math.max(0, Math.min(1, (m.rootUntil - now) / ROOT_HOLD));
}

/** Silk on every ground: pale and a touch green. */
export const SILK = '#eef0e2';
/** A root's bark and its moss. */
export const ROOT_BARK = '#6b5034';

/** '#rrggbb' + alpha -> rgba(). */
function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}

export interface GroundHost {
  /** World -> current layer (3D decal or 2D screen). */
  toScreen(x: number, y: number): [number, number];
  /** Vertical radius on the current layer of a ground circle of radius `r` tiles at (x, y), drawn at `sy`. */
  ry(x: number, y: number, sy: number, r: number): number;
  inView(x: number, y: number): boolean;
}

/** Leap marks and embers of the given monsters, on the ground layer `ctx` (`s`: pixels per tile on it). */
export function drawHazards(g: Game, ctx: CanvasRenderingContext2D, s: number, t: number, list: readonly Monster[], host: GroundHost) {
  const now = g.now;
  ctx.save();
  for (const m of list) {
    const E = m.embers;
    if (E && E.length) {
      const col = emberColor(m.def);
      const core = lerpHex(col, '#fff4c8', 0.55);
      const edge = lerpHex(col, '#000000', 0.35);
      for (const e of E) {
        if (!host.inView(e.x, e.y)) continue;
        const look = emberLook(now - e.at);
        if (look.a <= 0) continue;
        const burning = emberBurning(now, e);
        const fl = burning ? emberFlicker(t, e.x * 3 + e.y * 5) : 1;
        const [sx, sy] = host.toScreen(e.x, e.y);
        const r = EMBER_R * look.r;
        const rx = r * s;
        const ry = host.ry(e.x, e.y, sy, r);
        // the scorched patch, then the glowing heart once it has caught
        ctx.fillStyle = rgba(burning ? edge : col, (burning ? 0.55 : 0.32) * look.a);
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(burning ? col : core, (burning ? 0.75 : 0.35) * look.a * fl);
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        if (burning) {
          ctx.fillStyle = rgba(core, 0.85 * look.a * fl);
          ctx.beginPath();
          ctx.ellipse(sx, sy, rx * 0.36 * fl, ry * 0.36 * fl, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (m.hurl) drawLane(ctx, s, t, laneFill(now, m), m.hurl, host);
    if (m.leapOff !== undefined && m.leapX !== undefined && host.inView(m.leapX, m.leapY!)) drawMark(ctx, s, t, m.leapX, m.leapY!, leapRadius(m), markFill(now, m), host);
    // Monsters 6: a web on the ground, a swooper's mark, a glob's mark, roots creeping in and roots holding on
    if (m.webs?.length) for (const w of m.webs) if (webLive(now, w) && host.inView(w.x, w.y)) drawWeb(ctx, s, now - w.at, w, host);
    if (m.swoopOff !== undefined && m.swoopX !== undefined && host.inView(m.swoopX, m.swoopY!)) drawMark(ctx, s, t, m.swoopX, m.swoopY!, swoopRadius(m), swoopFill(now, m), host, true);
    if (m.webOff !== undefined && m.webX !== undefined && host.inView(m.webX, m.webY!)) drawMark(ctx, s, t, m.webX, m.webY!, WEB_R, webMarkFill(now, m), host);
    if (m.rootOff !== undefined && host.inView(m.x, m.y)) drawRootRing(ctx, s, t, m, rootCreep(now, m), host);
    if (m.rootHeld) {
      const k = rootGrip(now, m);
      if (k > 0) for (const ref of m.rootHeld) {
        const p = g.posOf(ref);
        if (p && host.inView(p.x, p.y)) drawRootGrip(ctx, s, p.x, p.y, k, ref.length * 7 + m.id, host);
      }
    }
  }
  ctx.restore();
}

/**
 * A ring on the ground where something will come down (a leaper, a swooper's dive, a weaver's glob): the whole ring
 * faintly, the part filled so far (`fill` 0..1, full as it comes), a dashed rim marching inward, the centre marked.
 * `talons`: a swooper's mark also shows three claw slashes in its middle.
 */
function drawMark(ctx: CanvasRenderingContext2D, s: number, t: number, x: number, y: number, r: number, fill: number, host: GroundHost, talons = false) {
  const pulse = markPulse(t, fill);
  const [sx, sy] = host.toScreen(x, y);
  const rx = r * s;
  const ry = host.ry(x, y, sy, r);
  ctx.fillStyle = rgba(MARK_FILL, 0.1 + 0.08 * pulse);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba(MARK_FILL, 0.22 + 0.16 * fill);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx * fill, ry * fill, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.lineDashOffset = -t * s * 1.2;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = rgba(MARK_RIM, 0.6 + 0.4 * fill);
  ctx.lineWidth = Math.max(1.5, s * 0.05);
  if (!talons) {
    // the centre: where it will come down
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * 0.18, ry * 0.18, 0, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  // three talon slashes, raked across the middle
  for (const o of [-0.22, 0, 0.22]) {
    ctx.beginPath();
    ctx.moveTo(sx + rx * (o - 0.12), sy - ry * 0.3);
    ctx.lineTo(sx + rx * (o + 0.12), sy + ry * 0.3);
    ctx.stroke();
  }
}

/** A web: spokes out from its middle and a few rings of silk across them, splatted out, then fraying away. */
function drawWeb(ctx: CanvasRenderingContext2D, s: number, age: number, w: Web, host: GroundHost) {
  const look = webLook(age);
  if (look.a <= 0) return;
  const [sx, sy] = host.toScreen(w.x, w.y);
  const r = WEB_R * look.r;
  const rx = r * s;
  const ry = host.ry(w.x, w.y, sy, r);
  const spokes = 8;
  const turn = (w.x * 7.3 + w.y * 3.1) % 1;
  const P = (i: number, k: number): [number, number] => {
    const a = ((i + turn) / spokes) * Math.PI * 2;
    return [sx + Math.cos(a) * rx * k, sy + Math.sin(a) * ry * k];
  };
  // a pale sheen where it lies thickest
  ctx.fillStyle = rgba(SILK, 0.16 * look.a);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(SILK, 0.85 * look.a);
  ctx.lineWidth = Math.max(1, s * 0.035);
  ctx.beginPath();
  for (let i = 0; i < spokes; i++) {
    const [x, y] = P(i, 1);
    ctx.moveTo(sx, sy);
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  // the rings sag a little between the spokes (drawn as polygons)
  for (const k of [0.35, 0.65, 0.95]) {
    ctx.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const [x, y] = P(i % spokes, k);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}

/**
 * A snagroot's ring: the warm rim all round its feet and roots creeping in from it as it fills (`creep` 0..1), the
 * ground inside darkening; it closes when they reach its feet.
 */
function drawRootRing(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, creep: number, host: GroundHost) {
  const r = rootRadius(m);
  const pulse = markPulse(t, creep);
  const [sx, sy] = host.toScreen(m.x, m.y);
  const rx = r * s;
  const ry = host.ry(m.x, m.y, sy, r);
  ctx.fillStyle = rgba(MARK_FILL, 0.08 + 0.12 * creep);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.lineDashOffset = t * s * 1.2;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // the roots: each from the rim toward its feet, a little crooked, as far as they have crept
  const n = 11;
  const reach = 0.12 + 0.75 * creep;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + m.id * 0.7;
    const bend = (i % 2 ? 1 : -1) * 0.18;
    ctx.beginPath();
    for (let k = 0; k <= 4; k++) {
      const f = 1 - (reach * k) / 4;
      const aa = a + bend * Math.sin((k / 4) * Math.PI);
      const x = sx + Math.cos(aa) * rx * f;
      const y = sy + Math.sin(aa) * ry * f;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = rgba(i % 3 ? ROOT_BARK : m.accent, 0.9);
    ctx.lineWidth = Math.max(2, s * (i % 3 ? 0.07 : 0.05));
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

/** Roots wrapped round a victim's feet (`k`: how tight they still hold, 1..0), loosening as they let go. */
function drawRootGrip(ctx: CanvasRenderingContext2D, s: number, x: number, y: number, k: number, seed: number, host: GroundHost) {
  const [sx, sy] = host.toScreen(x, y);
  const r = 0.32 + 0.12 * (1 - k);
  const rx = r * s;
  const ry = host.ry(x, y, sy, r);
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2 + seed;
    ctx.strokeStyle = rgba(i % 2 ? ROOT_BARK : '#8a6a44', 0.95 * Math.min(1, k * 2));
    ctx.lineWidth = Math.max(2, s * 0.08);
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, 0, a0, a0 + 0.9 + 0.5 * k);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

/**
 * A boulder's lane: a stripe from the hurler's feet to the lane's end, filling from its feet as it heaves, with a
 * dashed rim and chevrons marching the way it will roll; once thrown, only the stretch still ahead of it shows.
 */
function drawLane(ctx: CanvasRenderingContext2D, s: number, t: number, fill: number, L: Lane, host: GroundHost) {
  const ex = L.x0 + L.ux * L.len;
  const ey = L.y0 + L.uy * L.len;
  if (!host.inView(L.x0, L.y0) && !host.inView(ex, ey) && !host.inView((L.x0 + ex) / 2, (L.y0 + ey) / 2)) return;
  const head = Math.min(L.len, L.at);
  if (L.len - head < 0.05) return;
  const W = HURL_HALF;
  // a point `a` tiles down the lane and `o` tiles to its side, on the ground layer
  const P = (a: number, o: number) => host.toScreen(L.x0 + L.ux * a - L.uy * o, L.y0 + L.uy * a + L.ux * o);
  const quad = (a0: number, a1: number, w: number) => {
    const [x1, y1] = P(a0, w);
    const [x2, y2] = P(a1, w);
    const [x3, y3] = P(a1, -w);
    const [x4, y4] = P(a0, -w);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
  };
  const pulse = markPulse(t, fill);
  // the whole lane ahead, faintly; the part filled so far (all of it once thrown)
  ctx.fillStyle = rgba(MARK_FILL, 0.1 + 0.08 * pulse);
  quad(head, L.len, W);
  ctx.fill();
  const to = fill < 1 ? Math.max(head, L.len * fill) : L.len;
  if (to > head) {
    ctx.fillStyle = rgba(MARK_FILL, 0.2 + 0.16 * fill);
    quad(head, to, W);
    ctx.fill();
  }
  // the rims, dashes marching down the lane
  ctx.strokeStyle = rgba(MARK_RIM, 0.7 + 0.3 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.07);
  ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.lineDashOffset = -t * s * 1.6;
  for (const o of [W, -W]) {
    const [ax, ay] = P(head, o);
    const [bx, by] = P(L.len, o);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // chevrons pointing the way it rolls, sliding along; and a bar where it breaks up
  ctx.strokeStyle = rgba(MARK_RIM, 0.45 + 0.45 * fill);
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  const gap = 0.9;
  for (let a = head + 0.35 + ((t * 1.8) % gap); a < L.len - 0.15; a += gap) {
    const [x1, y1] = P(a - 0.22, W * 0.6);
    const [x2, y2] = P(a + 0.08, 0);
    const [x3, y3] = P(a - 0.22, -W * 0.6);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  }
  const [x1, y1] = P(L.len, W);
  const [x2, y2] = P(L.len, -W);
  ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}
