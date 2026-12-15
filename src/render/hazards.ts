/**
 * Monsters 5.0 made visible (game/behaviors.ts): a leaper's mark on the ground and a scorcher's embers; Monsters 5.1
 * adds a hurler's lane. All are ground marks (Renderer.onGround: painted on the 3D ground layer under feet and walls,
 * or straight on the classic 2D view before anything stands on it). Timing curves and colours are pure and
 * unit-tested; the renderer adds the 3D motes, the leaper's crouch and arc, the slam, and the boulder itself.
 */
import { EMBER_KINDLE, EMBER_LIFE, EMBER_R, HURL_HALF, emberBurning, heaveWindup, leapRadius, leapWindup } from '../game/behaviors';
import type { Game, Lane, Monster } from '../game/game';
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

/** How far a throw reaches from the hurler's feet (tiles): its lane, plus the longer fork of a split boulder. */
export function throwLength(L: Lane): number {
  let f = 0;
  for (const k of L.forks ?? []) f = Math.max(f, k.len);
  return L.len + f;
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
export function boulderAt(now: number, m: Monster, lane?: Lane): { x: number; y: number; lift: number; scale: number; frame: number } | null {
  const T = m.hurl;
  if (!T) return null;
  if (lane && lane !== T) {
    // one half of a split boulder (Monsters 5.2): a little smaller, bouncing on from the split
    const at = lane.at;
    return { x: lane.x0 + lane.ux * at, y: lane.y0 + lane.uy * at, lift: Math.abs(Math.sin(((at + T.len) / BOULDER_TURN) * Math.PI)) * 0.04, scale: 0.95, frame: boulderFrame(at + T.len) };
  }
  const L = T;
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
    const L = m.hurl;
    if (L) {
      // it fills from the hurler's feet down the lane, then on down both forks of an elite's split boulder at once
      const fill = laneFill(now, m);
      const reach = fill < 1 ? fill * throwLength(L) : Infinity;
      drawLane(ctx, s, t, fill, reach, L, host, !L.forks);
      if (L.forks) for (const f of L.forks) drawLane(ctx, s, t, fill, reach - L.len, f, host, true);
    }
    if (m.leapOff !== undefined && m.leapX !== undefined && host.inView(m.leapX, m.leapY!)) {
      const fill = markFill(now, m);
      const pulse = markPulse(t, fill);
      const r = leapRadius(m);
      const [sx, sy] = host.toScreen(m.leapX, m.leapY!);
      const rx = r * s;
      const ry = host.ry(m.leapX, m.leapY!, sy, r);
      // the whole ring, faintly; the part filled so far (it is full as it takes off); a dashed rim marching inward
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
      // the centre: where it will come down
      ctx.strokeStyle = rgba(MARK_RIM, 0.6 + 0.4 * fill);
      ctx.lineWidth = Math.max(1.5, s * 0.05);
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx * 0.18, ry * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * A boulder's lane: a stripe from the hurler's feet to the lane's end, filling from its feet as it heaves, with a
 * dashed rim and chevrons marching the way it will roll; once thrown, only the stretch still ahead of it shows.
 */
function drawLane(ctx: CanvasRenderingContext2D, s: number, t: number, fill: number, reach: number, L: Lane, host: GroundHost, end: boolean) {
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
  const to = Math.max(head, Math.min(L.len, reach));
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
  if (!end) return; // it splits here: the forks go on
  const [x1, y1] = P(L.len, W);
  const [x2, y2] = P(L.len, -W);
  ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}
