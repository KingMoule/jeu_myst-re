/**
 * Monsters 5.0 made visible (game/behaviors.ts): a leaper's mark on the ground and a scorcher's embers; Monsters 5.1
 * adds a hurler's lane; Monsters 6 a swooper's mark, a weaver's glob mark and webs, a snagroot's ring of creeping
 * roots and the roots holding whoever it caught; Monsters 7 a siltcoil's whirl of silt round its jaws, a sootshell's breath
 * and its bank of smoke; Realm 2.0 a charger's line (a crash mark where it ends on something solid) and a rallier's
 * call (rings rolling out, the spots its kin will come from); land C a volleyer's spokes (the echo set dim until its
 * turn) and a surger's wave (the band it will sweep, its front of foam, the dry lee behind its maker in green); land E a
 * sweeper's arc (filling from its antlers out, then the swept crescent; a wide one rimmed twice) and a thorn-coat's ring
 * of briars (green while it bristles, a spiky ring while its coat is up, a pale gauge of the coat's time left round it;
 * a coat that will burst adds its wider warm ring, faint until it fills over the coat's last second); land D a duster's
 * ring (the pool under its lamp in green) and a thrummer's pulse (its reach cut short behind anything solid); land G a
 * ring-runner's circle and a banner's ground (its foot in green, a gauge as it is pulled down); the wild's yoked pair the lane
 * their chain will sweep (the chain itself: drawn between them by the renderer). All are ground marks (Renderer.onGround: painted on the 3D ground
 * layer under feet and walls, or straight on the classic 2D view before anything stands on it). Timing curves and
 * colours are pure and unit-tested; the renderer adds the 3D motes, the leaper's crouch and arc, the slam, and the
 * boulder itself. Every warning shares the same warm rim (MARK_RIM): an orange ring means "step out".
 */
import {
  BANNER_FOOT,
  BANNER_R,
  DUST_LIGHT,
  DUST_R,
  THRUM_R,
  dustWindup,
  plantWindup,
  pulseReach,
  ringPoint,
  ringRun,
  thrumWindup,
  LUNGE_CD,
  lungeRadius,
  lungeWindup,
  SHELL_TIME,
  SNAP_R,
  shellShut,
  snapWindup,
  THORN_BURST_R,
  THORN_COAT,
  THORN_REACH,
  burstWindup,
  sweepWindup,
  thornCoat,
  thornWindup,
  RALLY_WIND,
  SPINE_HALF,
  SURGE_LEE_LEN,
  SURGE_WASH_GAP,
  SURGE_WIND,
  volleyWindup,
  callBreak,
  chargeWindup,
  charging,
  rallyWindup,
  EMBER_KINDLE,
  EMBER_LIFE,
  EMBER_R,
  HURL_HALF,
  ROOT_HOLD,
  SMOKE_LIFE,
  WEB_LIFE,
  WEB_R,
  dragRadius,
  dragWindup,
  emberBurning,
  jawRadius,
  smokeLive,
  smokeRadius,
  smokeWindup,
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
import { STOMP_R, stompWindup } from '../game/wild/cairn';
import type { FireRing, Game, Lane, Monster, Pulse, Smoke, WarBanner, Wave, Web } from '../game/game';
import { lerpHex } from './daylight';
import { roll } from './icons/accents';
import { fromMatrix } from './sprites';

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

/** How full a charger's line is: 0 as it starts pawing .. 1 as it runs, and 1 while it runs (Realm 2.0). */
export function chargeFill(now: number, m: Monster): number {
  if (!m.charge) return 0;
  const u = chargeWindup(now, m);
  return u < 0 ? 1 : u;
}

/** How far through its call a rallier is (0 .. 1), 0 when it is not calling (Realm 2.0). */
export function callFill(now: number, m: Monster): number {
  const u = rallyWindup(now, m);
  return u < 0 ? 0 : u;
}

/**
 * Realm 2.0's poses (frame numbers past a kind's two walking frames): a ram head down while it paws over its line
 * (frames 2-3 in turn, the hoof up and down) and while it runs it (quicker); a captain with the horn at his lips while
 * he sounds the rally (frame 2). -1: no pose, the walking frame.
 */
export function posed(m: Monster, now: number, t: number, frozen = false): number {
  if (m.def.shape === 'ram' && m.charge) return frozen ? 2 : 2 + (Math.floor(t * (charging(now, m) ? 12 : 5) + m.id) % 2);
  if (m.def.shape === 'captain' && m.rallyOff !== undefined) return 2;
  // land C: an urchin curled while its spokes light, splayed as the spines fly (curled again for an echo set); a crab
  // drumming, claws up and down in turn, then braced (claws high) while its water runs
  const V = m.volley;
  if (m.def.shape === 'urchin' && V) {
    if (frozen || now < V.off) return 2;
    return V.echoOff !== undefined && now >= V.off + 0.25 && now < V.echoOff ? 2 : 3;
  }
  const W = m.surge;
  if (m.def.shape === 'crab' && W) return frozen || W.wash || now >= W.off ? 2 : 2 + (Math.floor(t * 6 + m.id) % 2);
  // land E: a stag head down behind its antlers, then the sweep (antlers flung wide); a bear bristling, thorns on end
  const S = m.sweep;
  if (m.def.shape === 'stag' && S) return frozen || now < S.off ? 2 : 3;
  if (m.def.shape === 'bear' && m.thornUntil !== undefined && now < m.thornUntil) return m.thornOff !== undefined && now < m.thornOff && !frozen ? 2 + (Math.floor(t * 10 + m.id) % 2) : 3;
  // land B: a snapper shut in its shell, its jaws flung wide over a snapping shell's last moments; a pike on end for a
  // beat after it bursts up (its next lunge is then a full LUNGE_CD away, never so near after the first one is set)
  if (m.def.shape === 'snapper' && shellShut(now, m)) return snapWindup(now, m) >= SNAP_OPEN ? 3 : 2;
  if (m.def.shape === 'pike' && m.lungeAt !== undefined && m.lungeOff === undefined && now < m.lungeAt - LUNGE_CD + PIKE_BURST) return 2;
  // land D: a moth with its wings thrown high as it sheds; a newt with its throat swelled, then slack as it booms
  if (m.def.shape === 'moth' && m.dustOff !== undefined) return 2;
  if (m.def.shape === 'newt' && m.thrum) return now < m.thrum.off ? 2 : 3;
  // land G: a salamander alight, legs flying, round its ring; a warlord driving her banner in
  if (m.def.shape === 'salamander' && m.ring) return frozen || now < m.ring.off ? 2 : 2 + (Math.floor(t * 14 + m.id) % 2);
  if (m.def.shape === 'warlord' && m.banner && now < m.banner.up) return 2;
  // the wild between the towns: a hare flat out, or bolt upright with its ears up
  if (m.def.shape === 'hare') return m.fleeUntil !== undefined && now < m.fleeUntil ? 3 : m.earsAt !== undefined ? 2 : -1;
  // a pilferer cornered, its back up, or with its find in its jaws (4 and 5: the find gleams); a cairn on its way up or its foot in the air, or a heap
  if (m.def.shape === 'brock') return m.target ? (m.gleam ? 5 : 3) : m.gleam ? 4 : m.carrying ? 2 : -1;
  if (m.def.shape === 'cairn') return m.upAt !== undefined || (m.stompOff !== undefined && now < m.stompOff) ? 3 : m.heaped ? 2 : -1;
  // one of a yoked pair: down on its chin with its legs out, or running with its head at the ground
  if (m.def.shape === 'yoke') return m.sprawlUntil !== undefined && now < m.sprawlUntil ? 4 : m.chain && now >= m.chain.off ? (frozen ? 2 : 2 + (Math.floor(t * 10 + m.id) % 2)) : -1;
  return -1;
}

/** How far through a snapping shell's last SNAP_WIND its jaws fly open (land B). */
export const SNAP_OPEN = 0.6;
/** How long a pike stays on end after bursting up (land B), in seconds. */
export const PIKE_BURST = 0.55;

/** How full a sweeper's arc is: 0 as its head goes down .. 1 as it sweeps, and 1 once swept (land E). */
export function sweepFill(now: number, m: Monster): number {
  if (!m.sweep) return 0;
  const u = sweepWindup(now, m);
  return u < 0 ? 1 : u;
}

/** A thorn-coat's ring: 0..1 while it bristles, 1 while its coat is up, 0 otherwise (land E). */
export function thornFill(now: number, m: Monster): number {
  const u = thornWindup(now, m);
  if (u >= 0) return u;
  return thornCoat(now, m) ? 1 : 0;
}

/**
 * A bursting coat's wider ring (land E): -1 for a coat that will not burst; 0 while it shows faint, filling 0..1 over the
 * coat's last THORN_BURST_WIND, until the thorns fly.
 */
export function burstFill(now: number, m: Monster): number {
  return burstWindup(now, m);
}

/** What is left of a thorn-coat's time (1 as it comes up .. 0 as it falls), 0 when its coat is not up (land E). */
export function coatLeft(now: number, m: Monster): number {
  if (!thornCoat(now, m) || m.thornUntil === undefined) return 0;
  return Math.max(0, Math.min(1, (m.thornUntil - now) / THORN_COAT));
}

/** What is left of a shut shell's time (1 as it shuts .. 0 as it opens), 0 when open (land B). */
export function shellLeft(now: number, m: Monster): number {
  if (!shellShut(now, m)) return 0;
  return Math.max(0, Math.min(1, (m.shellUntil! - now) / SHELL_TIME));
}

/** A shut shell's pale glint. */
export const SHELL_GLINT = '#e8f0c0';

/** The briar green of a thorn-coat's ring. */
export const THORN_GREEN = '#8fd05a';

/** How full a volleyer's spokes are: 0 as it curls .. 1 as it looses, and 1 while the spines fly (land C). */
export function volleyFill(now: number, m: Monster): number {
  if (!m.volley) return 0;
  const u = volleyWindup(now, m);
  return u < 0 ? 1 : u;
}

/** How full the echo set of an every-third volley is: 0 until the first set looses, then filling to its own turn. */
export function echoFill(now: number, m: Monster): number {
  const V = m.volley;
  if (!V || V.echoOff === undefined || now < V.off) return 0;
  return Math.max(0, Math.min(1, (now - V.off) / Math.max(1e-3, V.echoOff - V.off)));
}

/**
 * How far a surger's drumming has gathered its wave (0 .. 1 it rolls), 1 while it rolls (land C). A backwash gathers
 * over its own wait (SURGE_WASH_GAP), so its band starts empty once the first wave is spent.
 */
export function surgeFill(now: number, m: Monster): number {
  const W = m.surge;
  if (!W) return 0;
  return Math.max(0, Math.min(1, 1 - (W.off - now) / (W.wash ? SURGE_WASH_GAP : SURGE_WIND)));
}

/** A wave's water and its foam; the lee its maker keeps dry (a calm green: the answer is to step in, not out). */
export const SEA = '#4fb0d8';
export const FOAM = '#eefcff';
export const LEE_GREEN = '#a6f0b8';
/** An echo set of spokes shows this dim until the first set looses. */
export const ECHO_DIM = 0.45;

/** A rallier's call: gold, not the warm "step out" rim (the answer is to strike it). A charger's crash: the stun's blue. */
export const CALL_GOLD = '#ffd27a';
export const CRASH_BLUE = '#c8e0ff';
/** The call's break gauge (the blows it has taken while calling, toward breaking it), and the rings' colour at full. */
export const BREAK_RED = '#ff5a3a';
/** The rings' colour with the call `k` of the way to breaking (0..1): gold, reddening. */
export const callColor = (k: number) => lerpHex(CALL_GOLD, BREAK_RED, Math.max(0, Math.min(1, k)));
/** The horn call's rings roll out to this radius (tiles), one every CALL_RING seconds. */
export const CALL_R = 2.4;
export const CALL_RING = 0.5;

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
export function boulderAt(now: number, m: Monster, L = m.hurl): { x: number; y: number; lift: number; scale: number; frame: number } | null {
  if (!L) return null;
  const top = m.size * 0.95;
  const u = heaveWindup(now, m);
  // (an elite's split boulder: the fork only rolls once thrown, at the size of a half)
  const half = L !== m.hurl;
  if ((half && u >= 0) || (u < 0 && L.at >= L.len)) return null;
  if (u >= 0) {
    // lifted overhead and pressed up: it grows into its full size by the throw
    const e = 1 - (1 - u) * (1 - u);
    return { x: m.x + (m.face || 1) * 0.08 * m.size, y: m.y + 0.04, lift: top + 0.25 * e, scale: 0.85 + 0.3 * e, frame: 0 };
  }
  const at = L.at;
  const lift = at < DROP ? (top + 0.25) * (1 - at / DROP) : Math.abs(Math.sin((at / BOULDER_TURN) * Math.PI)) * 0.04;
  return { x: L.x0 + L.ux * at, y: L.y0 + L.uy * at, lift, scale: m.hurl?.twin ? 0.95 : 1.18, frame: boulderFrame(at) };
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

/** How far a siltcoil's whirl has churned (0 it starts .. 1 its jaws snap). */
export function whirlFill(now: number, m: Monster): number {
  if (m.dragOff === undefined) return 0;
  const u = dragWindup(now, m);
  return u < 0 ? 1 : u;
}

/** How full a sootshell's breath is (0 it starts drawing .. 1 it belches). */
export function breathFill(now: number, m: Monster): number {
  if (m.smokeOff === undefined) return 0;
  const u = smokeWindup(now, m);
  return u < 0 ? 1 : u;
}

/** The last part of a bank of smoke's life, when it thins away (seconds). */
export const SMOKE_FADE = 1.2;

/**
 * How a bank of smoke looks `age` seconds after it was belched: its size (share of its radius) and strength (0..1). It
 * billows out quickly, hangs, then thins over its last SMOKE_FADE.
 */
export function smokeLook(age: number): { r: number; a: number } {
  if (!(age >= 0) || age >= SMOKE_LIFE) return { r: 0, a: 0 };
  const grow = Math.min(1, age / 0.35);
  const left = SMOKE_LIFE - age;
  return { r: 0.55 + 0.45 * grow, a: left < SMOKE_FADE ? left / SMOKE_FADE : 1 };
}

/** Silt in the whirl (pale mud) and its shadow; a bank's soot and its paler billows. */
export const SILT = '#c8b884';
export const SILT_DARK = '#5a5236';
export const SOOT = '#3e3834';
export const SMOKE_GREY = '#8c867e';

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
    if (m.hurl?.twin) drawLane(ctx, s, t, laneFill(now, m), m.hurl.twin, host);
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
    // Monsters 7: a bank of smoke, a breath about to be belched, a whirl of silt
    if (m.smoke && smokeLive(now, m.smoke) && host.inView(m.smoke.x, m.smoke.y)) drawSmoke(ctx, s, t, now - m.smoke.at, m.smoke, host);
    if (m.smokeOff !== undefined && host.inView(m.x, m.y)) drawMark(ctx, s, t, m.x, m.y, smokeRadius(m), breathFill(now, m), host);
    if (m.dragOff !== undefined && host.inView(m.x, m.y)) drawWhirl(ctx, s, t, m, whirlFill(now, m), host);
    // Realm 2.0: a charger's line (and the crash at its end), a rallier's call
    if (m.charge) {
      drawLane(ctx, s, t, chargeFill(now, m), m.charge, host);
      if (m.charge.wall) drawCrash(ctx, s, t, m.charge, chargeFill(now, m), host);
    }
    if (m.rallyOff !== undefined && host.inView(m.x, m.y)) drawCall(ctx, s, t, m, now, host);
    // land C: a volleyer's spokes (its echo set dim until its turn), a surger's wave (and the backwash to come)
    const V = m.volley;
    if (V) {
      if (V.echo)
        for (const L of V.echo) {
          drawLane(ctx, s, t, echoFill(now, m), L, host, SPINE_HALF, now < V.off ? ECHO_DIM : 1);
          // (the dim set keeps bright, thick dashes down its middle: it reads even over a wave's band)
          if (now < V.off) drawEchoDash(ctx, s, t, L, host);
        }
      for (const L of V.spokes) {
        drawLane(ctx, s, t, volleyFill(now, m), L, host, SPINE_HALF);
        if (now < V.off) drawSpine(ctx, s, volleyFill(now, m), L, host);
      }
      if (V.echo && V.echoOff !== undefined && now >= V.off && now < V.echoOff) for (const L of V.echo) drawSpine(ctx, s, echoFill(now, m), L, host);
    }
    if (m.surge) {
      drawWave(ctx, s, t, m.surge, surgeFill(now, m), host);
      if (m.surge.back) drawWave(ctx, s, t, m.surge.back, 0, host, true);
    }
    // land E: a sweeper's arc, a thorn-coat's ring of briars
    if (m.sweep && host.inView(m.sweep.x, m.sweep.y)) drawArc(ctx, s, t, m, sweepFill(now, m), now >= m.sweep.off, host);
    if (m.thornUntil !== undefined && now < m.thornUntil && host.inView(m.x, m.y)) {
      const bf = burstFill(now, m);
      if (bf >= 0) drawBurst(ctx, s, t, m, bf, host);
      drawBriars(ctx, s, t, m, thornFill(now, m), thornCoat(now, m), host, coatLeft(now, m));
    }
    // land B: a shut shell's glint ring (its time left), and a snapping shell's ring
    if (shellShut(now, m) && host.inView(m.x, m.y)) drawShell(ctx, s, t, m, shellLeft(now, m), snapWindup(now, m), host);
    // the wild between the towns: the ring of a cairn's foot
    if (m.stompOff !== undefined && now < m.stompOff && host.inView(m.x, m.y)) drawStrikeRing(ctx, s, t, m, STOMP_R, stompWindup(now, m), host);
    // land B: a lunger's ripples round the spot it will burst at
    if (m.lungeOff !== undefined && now < m.lungeOff && host.inView(m.lungeX!, m.lungeY!)) drawRipples(ctx, s, t, m, lungeWindup(now, m), host);
    // land D: a duster's ring with the lamplight in its middle, the dust clinging to whoever it caught; a pulse
    if (m.dustOff !== undefined && host.inView(m.x, m.y)) drawDust(ctx, s, t, m, Math.max(0, dustWindup(now, m)), host);
    if (m.dusted && m.dustUntil !== undefined && now < m.dustUntil)
      for (const ref of m.dusted) {
        const p = g.posOf(ref);
        if (p && host.inView(p.x, p.y)) drawDusted(ctx, s, t, p.x, p.y, Math.min(1, m.dustUntil - now), host);
      }
    if (m.thrum && host.inView(m.thrum.x, m.thrum.y)) drawPulse(g, ctx, s, t, m.thrum, thrumWindup(now, m), host);
    // land G: a circle of fire; a banner's ground
    if (m.ring && host.inView(m.ring.x, m.ring.y)) drawFireRing(ctx, s, t, m.ring, now, host);
    if (m.banner && host.inView(m.banner.x, m.banner.y)) drawBannerGround(ctx, s, t, m.banner, plantWindup(now, m), host);
  }
  ctx.restore();
}

/**
 * A siltcoil's whirl: the silt churned all round it (arms spiralling in toward its jaws, turning), the warm rim of the
 * whirl marching inward (step out), and the ring of its jaws filling as the snap comes (`fill` 0..1).
 */
function drawWhirl(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, fill: number, host: GroundHost) {
  const R = dragRadius(m);
  const J = jawRadius(m);
  const pulse = markPulse(t, fill);
  const [sx, sy] = host.toScreen(m.x, m.y);
  const rx = R * s;
  const ry = host.ry(m.x, m.y, sy, R);
  const k = ry / rx;
  // the churned silt, darker toward its jaws
  ctx.fillStyle = rgba(SILT_DARK, 0.16 + 0.1 * fill);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba(SILT_DARK, 0.22 + 0.12 * fill);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // arms of silt spiralling in, the whole whirl turning (quicker as the snap nears)
  const arms = 6;
  const spin = t * (1.6 + 1.6 * fill) * (m.id % 2 ? 1 : -1);
  ctx.lineCap = 'round';
  for (let i = 0; i < arms; i++) {
    const a0 = (i / arms) * Math.PI * 2 + spin;
    ctx.beginPath();
    for (let j = 0; j <= 10; j++) {
      const u = j / 10;
      const r = (R - (R - J * 0.8) * u) * s;
      const a = a0 + u * 1.9 * (m.id % 2 ? 1 : -1);
      const x = sx + Math.cos(a) * r;
      const y = sy + Math.sin(a) * r * k;
      if (j) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = rgba(i % 2 ? SILT : lerpHex(SILT, SILT_DARK, 0.4), 0.55 + 0.25 * fill);
    ctx.lineWidth = Math.max(1.5, s * (i % 2 ? 0.07 : 0.05));
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // the whirl's rim: warm, dashes marching inward
  ctx.strokeStyle = rgba(MARK_RIM, 0.55 + 0.3 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.06);
  ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.lineDashOffset = t * s * 1.4;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // its jaws: the ring that snaps, filling
  const jx = J * s;
  const jy = J * s * k;
  ctx.fillStyle = rgba(MARK_FILL, 0.18 + 0.22 * fill);
  ctx.beginPath();
  ctx.ellipse(sx, sy, jx * Math.max(0.15, fill), jy * Math.max(0.15, fill), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.beginPath();
  ctx.ellipse(sx, sy, jx, jy, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * A bank of smoke: soot pooled on the ground and billows of paler smoke over it, slowly churning, inside a faint warm
 * rim (step out). It billows out, hangs, then thins away.
 */
function drawSmoke(ctx: CanvasRenderingContext2D, s: number, t: number, age: number, S: Smoke, host: GroundHost) {
  const look = smokeLook(age);
  if (look.a <= 0) return;
  const [sx, sy] = host.toScreen(S.x, S.y);
  const R = S.r * look.r;
  const rx = R * s;
  const ry = host.ry(S.x, S.y, sy, R);
  const k = ry / rx;
  ctx.fillStyle = rgba(SOOT, 0.34 * look.a);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  // billows: a ring of puffs turning slowly round a thicker middle
  const seed = (S.x * 7.3 + S.y * 3.1) % (Math.PI * 2);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + t * 0.35 + seed;
    const d = R * (i % 2 ? 0.55 : 0.36);
    const pr = R * (0.34 + 0.06 * Math.sin(t * 1.7 + i * 2.1));
    ctx.fillStyle = rgba(i % 3 ? SMOKE_GREY : lerpHex(SMOKE_GREY, SOOT, 0.4), 0.3 * look.a);
    ctx.beginPath();
    ctx.ellipse(sx + Math.cos(a) * d * s, sy + Math.sin(a) * d * s * k, pr * s, pr * s * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = rgba(SMOKE_GREY, 0.34 * look.a);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx * 0.45, ry * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(MARK_RIM, 0.45 * look.a);
  ctx.lineWidth = Math.max(1.5, s * 0.05);
  ctx.setLineDash([Math.max(3, s * 0.22), Math.max(3, s * 0.22)]);
  ctx.lineDashOffset = -t * s * 0.5;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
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
function drawLane(ctx: CanvasRenderingContext2D, s: number, t: number, fill: number, L: Lane, host: GroundHost, W = HURL_HALF, dim = 1) {
  const ex = L.x0 + L.ux * L.len;
  const ey = L.y0 + L.uy * L.len;
  if (!host.inView(L.x0, L.y0) && !host.inView(ex, ey) && !host.inView((L.x0 + ex) / 2, (L.y0 + ey) / 2)) return;
  const head = Math.min(L.len, L.at);
  if (L.len - head < 0.05) return;
  // (Realm 2.0, land C: a volleyer's spokes are narrower, and its echo set shows dim until its turn comes)
  ctx.globalAlpha = dim;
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
  ctx.globalAlpha = 1;
}

/** How wide a yoked pair's chain sweeps, in tiles. */
export const CHAIN_WIDE = 5;
/** How far through walking apart a yoked pair is (0..1); -1: they are not, or they run already. */
export const chainWindup = (now: number, m: Monster): number => {
  const C = m.chain;
  return !C || now >= C.off ? -1 : Math.max(0, Math.min(1, 1 - (C.off - now) / Math.max(0.01, C.wind)));
};
/** The lane a pair's chain will sweep, while they walk apart to its two ends. */
export function drawChainLane(ctx: CanvasRenderingContext2D, s: number, t: number, now: number, m: Monster, host: GroundHost) {
  const k = chainWindup(now, m);
  if (k < 0) return;
  ctx.save();
  drawLane(ctx, s, t, k, m.chain!, host, CHAIN_WIDE / 2);
  ctx.restore();
}
/** The chain between two collars: this many links, end to end when the two are CHAIN_WIDE apart. */
export const CHAIN_LINKS = 16;
const LINK_PAL = { k: '#c6ceda', i: '#8791a0', d: '#4c5461' };
let links: HTMLCanvasElement[] | undefined;
/** A link seen from its broad side (even) or its narrow one (odd). */
export const linkSprite = (i: number): HTMLCanvasElement =>
  (links ??= [fromMatrix('fx:link0', ['.kkkk.', 'k....i', 'k....i', '.iddi.'], LINK_PAL), fromMatrix('fx:link1', ['......', 'kkkkki', 'iiiidd', '......'], LINK_PAL)])[i % 2];

/** Where a link lies: how far to the side of the straight line and how high over the ground (tiles), and which way it points (x, y). */
export interface LinkAt { x: number; y: number; h: number; yaw: number }
/**
 * Link `i` of a chain from (x0, y0) to (x1, y1), held `h0` and `h1` up at its ends, into `out`. The length to spare hangs down in the
 * middle until it lies on the ground, and there it winds; none to spare, or pulled `taut`, it is a straight bar.
 */
export function linkAt(i: number, x0: number, y0: number, x1: number, y1: number, h0: number, h1: number, taut: boolean, out: LinkAt): LinkAt {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 0.01, u = (i + 0.5) / CHAIN_LINKS;
  const spare = taut ? 0 : Math.max(0, CHAIN_WIDE - d), sag = Math.sqrt(0.375 * d * spare) + spare * 0.12;
  const w = 0.2 * Math.sqrt(spare), q = Math.PI * 3, bow = Math.sin(Math.PI * u);
  const side = w * bow * Math.sin(q * u), turn = w * (Math.PI * Math.cos(Math.PI * u) * Math.sin(q * u) + q * bow * Math.cos(q * u));
  out.x = x0 + dx * u - (dy / d) * side;
  out.y = y0 + dy * u + (dx / d) * side;
  out.h = Math.max(0.02, h0 + (h1 - h0) * u - sag * 4 * u * (1 - u));
  out.yaw = Math.atan2(dy + (dx / d) * turn, dx - (dy / d) * turn);
  return out;
}

/**
 * Where a charger's line ends on something solid: a burst of short spokes in the stun's blue just past the lane's end
 * bar, brightening as the run nears (it will crash there and stand stunned: the place to lure it).
 */
function drawCrash(ctx: CanvasRenderingContext2D, s: number, t: number, L: Lane, fill: number, host: GroundHost) {
  const x = L.x0 + L.ux * (L.len + 0.3);
  const y = L.y0 + L.uy * (L.len + 0.3);
  if (!host.inView(x, y)) return;
  const [sx, sy] = host.toScreen(x, y);
  const r = 0.42;
  const rx = r * s;
  const ry = host.ry(x, y, sy, r);
  const pulse = markPulse(t, fill);
  ctx.strokeStyle = rgba(CRASH_BLUE, 0.45 + 0.4 * fill + 0.15 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.07);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2;
    const r0 = k % 2 ? 0.35 : 0.2;
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * rx * r0, sy + Math.sin(a) * ry * r0);
    ctx.lineTo(sx + Math.cos(a) * rx, sy + Math.sin(a) * ry);
    ctx.stroke();
  }
}

/**
 * A rallier's call: rings rolling out from its feet (one every CALL_RING, fading as they spread to CALL_R), gold,
 * reddening as the blows it takes near breaking the call; round its feet, the break gauge: a red arc filling with the
 * damage taken so far (full, the call breaks); and at each spot its kin will come from, a dashed gold ring filling as
 * the call goes on.
 */
function drawCall(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, now: number, host: GroundHost) {
  const fill = callFill(now, m);
  const hurt = callBreak(m);
  const ringCol = callColor(hurt);
  const age = fill * RALLY_WIND;
  const [sx, sy] = host.toScreen(m.x, m.y);
  ctx.lineWidth = Math.max(2, s * 0.07);
  for (let k = 0; k < 3; k++) {
    const u = (age / CALL_RING + k / 3) % 1;
    const r = 0.5 + (CALL_R - 0.5) * u;
    ctx.strokeStyle = rgba(ringCol, 0.7 * (1 - u));
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * s, host.ry(m.x, m.y, sy, r), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // the break gauge: a dark track, the red arc of the damage so far (from the top, clockwise)
  const gr = 0.85 * m.size;
  const grx = gr * s;
  const gry = host.ry(m.x, m.y, sy, gr);
  ctx.lineWidth = Math.max(3, s * 0.11);
  ctx.strokeStyle = 'rgba(20,14,10,0.45)';
  ctx.beginPath();
  ctx.ellipse(sx, sy, grx, gry, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (hurt > 0) {
    ctx.strokeStyle = rgba(BREAK_RED, 0.85 + 0.15 * markPulse(t, hurt));
    ctx.beginPath();
    ctx.ellipse(sx, sy, grx, gry, 0, -Math.PI / 2, -Math.PI / 2 + hurt * Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = Math.max(2, s * 0.07);
  const pulse = markPulse(t, fill);
  for (const p of m.rallySpots ?? []) {
    if (!host.inView(p.x, p.y)) continue;
    const [px, py] = host.toScreen(p.x, p.y);
    const r = 0.6;
    const rx = r * s;
    const ry = host.ry(p.x, p.y, py, r);
    ctx.fillStyle = rgba(CALL_GOLD, 0.12 + 0.22 * fill);
    ctx.beginPath();
    ctx.ellipse(px, py, rx * Math.max(0.15, fill), ry * Math.max(0.15, fill), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(CALL_GOLD, 0.6 + 0.4 * pulse);
    ctx.setLineDash([Math.max(3, s * 0.2), Math.max(3, s * 0.14)]);
    ctx.lineDashOffset = t * s;
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * A surger's wave (land C): the band it will sweep (warm, the "step out" fill and dashed rims), filling with sea from
 * its far edge as its maker drums; once it rolls, a front of foam with the water behind it; chevrons the way it rolls;
 * and the lee behind its maker cut out of it all, a calm green with a solid rim (step in). `pending`: the backwash still
 * to come (only its lee, dashed, and its foam line at the far edge show, so the next dry side reads before it is time).
 */
function drawWave(ctx: CanvasRenderingContext2D, s: number, t: number, W: Wave, fill: number, host: GroundHost, pending = false) {
  const wx = (a: number, l: number) => W.x + W.ux * a - W.uy * l;
  const wy = (a: number, l: number) => W.y + W.uy * a + W.ux * l;
  if (!host.inView(W.x, W.y) && !host.inView(wx(W.from, 0), wy(W.from, 0)) && !host.inView(wx(W.to, 0), wy(W.to, 0))) return;
  const P = (a: number, l: number) => host.toScreen(wx(a, l), wy(a, l));
  const rect = (a0: number, a1: number, l0: number, l1: number) => {
    const [x1, y1] = P(a0, l0);
    const [x2, y2] = P(a1, l0);
    const [x3, y3] = P(a1, l1);
    const [x4, y4] = P(a0, l1);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
  };
  const line = (a0: number, l0: number, a1: number, l1: number) => {
    const [x1, y1] = P(a0, l0);
    const [x2, y2] = P(a1, l1);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  const H = W.half;
  const lee = W.lee;
  const pulse = markPulse(t, fill);
  const dash = [Math.max(4, s * 0.3), Math.max(3, s * 0.18)];
  if (pending) {
    ctx.strokeStyle = rgba(LEE_GREEN, 0.55);
    ctx.lineWidth = Math.max(2, s * 0.07);
    ctx.setLineDash(dash);
    ctx.lineDashOffset = -t * s;
    ctx.beginPath();
    rect(0, SURGE_LEE_LEN, -lee, lee);
    ctx.stroke();
    ctx.strokeStyle = rgba(FOAM, 0.5);
    line(W.from, -H, W.from, H);
    ctx.setLineDash([]);
    return;
  }
  const head = Math.max(W.from, Math.min(W.to, W.at));
  // band ahead of the water, the lee cut out of it (even-odd)
  const withLee = (a0: number, a1: number) => {
    ctx.beginPath();
    rect(a0, a1, -H, H);
    const l0 = Math.max(a0, 0);
    const l1 = Math.min(a1, SURGE_LEE_LEN);
    if (l1 > l0) rect(l0, l1, -lee, lee);
  };
  if (W.to - head > 0.05) {
    withLee(head, W.to);
    ctx.fillStyle = rgba(MARK_FILL, 0.1 + 0.08 * pulse);
    ctx.fill('evenodd');
  }
  // the sea gathering from the far edge while it drums; the water behind the front once it rolls
  const wet = fill < 1 ? W.from + (W.to - W.from) * fill * 0.999 : head;
  if (wet > W.from + 0.02) {
    withLee(W.from, wet);
    ctx.fillStyle = rgba(SEA, fill < 1 ? 0.12 + 0.18 * fill : 0.32);
    ctx.fill('evenodd');
  }
  // the rims down both sides and the bar at its end, dashed and marching the way it rolls
  ctx.strokeStyle = rgba(MARK_RIM, 0.7 + 0.3 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.07);
  ctx.setLineDash(dash);
  ctx.lineDashOffset = -t * s * 1.6;
  if (W.to - head > 0.05) {
    line(head, -H, W.to, -H);
    line(head, H, W.to, H);
  }
  ctx.setLineDash([]);
  ctx.lineWidth = Math.max(2, s * 0.09);
  line(W.to, -H, W.to, H);
  // chevrons pointing the way it rolls, sliding along (none in the lee)
  ctx.strokeStyle = rgba(MARK_RIM, 0.45 + 0.45 * fill);
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  const gap = 1.2;
  for (const o of [-H * 0.65, 0, H * 0.65]) {
    for (let a = head + 0.4 + ((t * 2.2) % gap); a < W.to - 0.2; a += gap) {
      if (Math.abs(o) <= lee + 0.3 && a > -0.6 && a < SURGE_LEE_LEN + 0.4) continue;
      const [x1, y1] = P(a - 0.3, o + 0.45);
      const [x2, y2] = P(a + 0.1, o);
      const [x3, y3] = P(a - 0.3, o - 0.45);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.stroke();
    }
  }
  // the front: a line of foam where the water will come from (pulsing as it gathers), or where it is now
  ctx.strokeStyle = rgba(FOAM, fill < 1 ? 0.55 + 0.35 * pulse : 0.95);
  ctx.lineWidth = Math.max(3, s * (fill < 1 ? 0.12 : 0.22));
  line(head, -H, head, H);
  if (fill >= 1 && head - W.from > 0.3) {
    ctx.strokeStyle = rgba(FOAM, 0.45);
    ctx.lineWidth = Math.max(2, s * 0.08);
    line(head - 0.35, -H, head - 0.35, H);
  }
  // the lee: dry ground behind its maker
  ctx.fillStyle = rgba(LEE_GREEN, 0.2 + 0.1 * pulse);
  ctx.beginPath();
  rect(0, SURGE_LEE_LEN, -lee, lee);
  ctx.fill();
  ctx.strokeStyle = rgba(LEE_GREEN, 0.85);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.stroke();
}

/**
 * The middle of a spoke about to loose (land C): a solid warm line from its maker's feet to its end, brightening as
 * the volley comes, so a narrow spoke still reads at a glance on a busy 3D ground and on a phone.
 */
function drawSpine(ctx: CanvasRenderingContext2D, s: number, fill: number, L: Lane, host: GroundHost) {
  const ex = L.x0 + L.ux * L.len;
  const ey = L.y0 + L.uy * L.len;
  if (!host.inView(L.x0, L.y0) && !host.inView(ex, ey)) return;
  const [x1, y1] = host.toScreen(L.x0 + L.ux * 0.3, L.y0 + L.uy * 0.3);
  const [x2, y2] = host.toScreen(ex, ey);
  ctx.strokeStyle = rgba(MARK_RIM, 0.45 + 0.5 * fill);
  ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** An echo spoke still waiting its turn (land C): bright, thick dashes down its middle, marching outward. */
function drawEchoDash(ctx: CanvasRenderingContext2D, s: number, t: number, L: Lane, host: GroundHost) {
  const ex = L.x0 + L.ux * L.len;
  const ey = L.y0 + L.uy * L.len;
  if (!host.inView(L.x0, L.y0) && !host.inView(ex, ey)) return;
  const [x1, y1] = host.toScreen(L.x0 + L.ux * 0.3, L.y0 + L.uy * 0.3);
  const [x2, y2] = host.toScreen(ex, ey);
  ctx.strokeStyle = rgba(MARK_RIM, 0.9);
  ctx.lineWidth = Math.max(2.5, s * 0.12);
  ctx.setLineDash([Math.max(4, s * 0.28), Math.max(3, s * 0.2)]);
  ctx.lineDashOffset = -t * s * 1.2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/**
 * A sweeper's arc (land E): the wedge in front of it lit warm, filling out from its antlers as the sweep nears, the
 * usual dashed rim; once swept, a pale crescent of torn ground at its edge that fades.
 */
function drawArc(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, fill: number, swept: boolean, host: GroundHost) {
  const S = m.sweep!;
  const [sx, sy] = host.toScreen(S.x, S.y);
  const rx = S.r * s;
  const ry = host.ry(S.x, S.y, sy, S.r);
  const a0 = S.a - S.half;
  const a1 = S.a + S.half;
  const wedge = (k: number) => {
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.ellipse(sx, sy, rx * k, ry * k, 0, a0, a1);
    ctx.closePath();
  };
  if (swept) {
    ctx.fillStyle = rgba('#f4e6c0', 0.35);
    wedge(1);
    ctx.fill();
    return;
  }
  const pulse = markPulse(t, fill);
  ctx.fillStyle = rgba(MARK_FILL, 0.1 + 0.08 * pulse);
  wedge(1);
  ctx.fill();
  ctx.fillStyle = rgba(MARK_FILL, 0.22 + 0.16 * fill);
  wedge(Math.max(0.05, fill));
  ctx.fill();
  ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.lineDashOffset = -t * s * 1.2;
  wedge(1);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!S.wide) return;
  // a wide sweep (it rears): a second, solid rim along the arc's edge, so the wider reach reads at a glance
  ctx.strokeStyle = rgba(MARK_RIM, 0.55 + 0.35 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.06);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx * 1.08, ry * 1.08, 0, a0, a1);
  ctx.stroke();
}

/**
 * A lunger's ripples (land B): rings rolling in toward the spot it will burst at, inside a rim of lungeRadius that
 * fills from the middle out as it rises (a wide one rimmed twice). Step outside the rim.
 */
function drawRipples(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, fill: number, host: GroundHost) {
  const R = lungeRadius(m);
  const [sx, sy] = host.toScreen(m.lungeX!, m.lungeY!);
  const rx = R * s;
  const ry = host.ry(m.lungeX!, m.lungeY!, sy, R);
  const pulse = markPulse(t, fill);
  ctx.fillStyle = rgba(MARK_FILL, 0.18 + 0.2 * fill);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx * fill, ry * fill, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(MARK_RIM, 0.6 + 0.3 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (m.lungeWide) {
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * 1.08, ry * 1.08, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // ripples rolling in
  ctx.strokeStyle = rgba('#d8f0f4', 0.55);
  ctx.lineWidth = Math.max(1.5, s * 0.05);
  for (let k = 0; k < 3; k++) {
    const u = 1 - ((t * 0.9 + k / 3) % 1);
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * u, ry * u, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * The vertical radius of a ground circle as the ground lies: classic 2D shows it straight from above, so a circle is
 * round there (GroundHost.ry flattens it: a ring-runner ran off its own line, a trunk's notch fell beside the trunk).
 */
const groundR = (host: GroundHost, x: number, y: number, sy: number, r: number) => Math.max(0.01, host.toScreen(x, y + r)[1] - sy);

/** A lampmoth's dust. */
export const DUST_GOLD = '#ffe08a';

/**
 * A duster's ring (land D): the warm ground its dust will settle on, filling from the rim in, motes sinking all over it;
 * the pool of light under its lamp is cut out of it, green with a solid rim (step in, and keep up with it).
 */
function drawDust(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, fill: number, host: GroundHost) {
  const [sx, sy] = host.toScreen(m.x, m.y);
  const rx = DUST_R * s;
  const ry = groundR(host, m.x, m.y, sy, DUST_R);
  const lx = DUST_LIGHT * s;
  const ly = groundR(host, m.x, m.y, sy, DUST_LIGHT);
  const pulse = markPulse(t, fill);
  const band = (k: number) => {
    // (the ring from its rim in to `k` of the way to the lamplight, the middle left out: even-odd)
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
    ctx.ellipse(sx, sy, rx + (lx - rx) * k, ry + (ly - ry) * k, 0, 0, Math.PI * 2);
    ctx.fill('evenodd');
  };
  ctx.fillStyle = rgba(MARK_FILL, 0.1 + 0.08 * pulse);
  band(1);
  ctx.fillStyle = rgba(MARK_FILL, 0.22 + 0.14 * fill);
  band(fill);
  // motes of dust, turning slowly and sinking in toward the ground
  ctx.fillStyle = rgba(DUST_GOLD, 0.45 + 0.4 * fill);
  for (let k = 0; k < 26; k++) {
    const a = k * 2.399 + t * 0.35;
    const u = Math.sqrt(((k * 0.618) % 1) * 0.86 + 0.12);
    const r = Math.max(1, s * (0.035 + 0.02 * ((k * 7) % 3)));
    ctx.beginPath();
    ctx.ellipse(sx + Math.cos(a) * rx * u, sy + Math.sin(a) * ry * u, r, r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.lineDashOffset = -t * s * 1.2;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = rgba(LEE_GREEN, 0.24 + 0.1 * pulse);
  ctx.beginPath();
  ctx.ellipse(sx, sy, lx, ly, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(LEE_GREEN, 0.9);
  ctx.stroke();
}

/** Dust clinging to somebody's feet (land D): a loose gold ring of motes that thins as it falls off (`k` 1..0). */
function drawDusted(ctx: CanvasRenderingContext2D, s: number, t: number, x: number, y: number, k: number, host: GroundHost) {
  const [sx, sy] = host.toScreen(x, y);
  const rx = 0.5 * s;
  const ry = host.ry(x, y, sy, 0.5);
  ctx.fillStyle = rgba(DUST_GOLD, 0.2 * k);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba(DUST_GOLD, 0.9 * k);
  const r = Math.max(1, s * 0.045);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + t * 0.8;
    ctx.beginPath();
    ctx.ellipse(sx + Math.cos(a) * rx, sy + Math.sin(a) * ry, r, r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Rays a pulse's reach is drawn with. */
const PULSE_RAYS = 72;
/** Each pulse's reach along its rays (what stands about does not move while it sounds). */
const PULSE_SHAPE = new Map<string, number[]>();

/** How far a pulse reaches along each of PULSE_RAYS rays round it: cut short behind anything solid (land D). */
export function pulseShape(g: Game, P: Pulse): number[] {
  const key = `${g.world.seed}:${P.x}:${P.y}:${P.off}`;
  let s = PULSE_SHAPE.get(key);
  if (!s) {
    s = [];
    for (let k = 0; k < PULSE_RAYS; k++) {
      const a = (k / PULSE_RAYS) * Math.PI * 2;
      s.push(pulseReach(g.world, P.x, P.y, Math.cos(a), Math.sin(a), THRUM_R));
    }
    if (PULSE_SHAPE.size > 16) PULSE_SHAPE.clear();
    PULSE_SHAPE.set(key, s);
  }
  return s;
}

/**
 * A thrummer's pulse (land D): the ground it will reach, notched behind every trunk and rock (stand in a notch, or clear
 * of the rim), filling from its throat out as it swells; then its front rolling out, bright. `fill` -1 once it rolls.
 */
function drawPulse(g: Game, ctx: CanvasRenderingContext2D, s: number, t: number, P: Pulse, fill: number, host: GroundHost) {
  const shape = pulseShape(g, P);
  const [sx, sy] = host.toScreen(P.x, P.y);
  const k = groundR(host, P.x, P.y, sy, 1) / s;
  const path = (r: number) => {
    ctx.beginPath();
    for (let i = 0; i < PULSE_RAYS; i++) {
      const a = (i / PULSE_RAYS) * Math.PI * 2;
      const d = Math.min(shape[i], r) * s;
      if (i) ctx.lineTo(sx + Math.cos(a) * d, sy + Math.sin(a) * d * k);
      else ctx.moveTo(sx + Math.cos(a) * d, sy + Math.sin(a) * d * k);
    }
    ctx.closePath();
  };
  const u = fill < 0 ? 1 : fill;
  const pulse = markPulse(t, u);
  ctx.fillStyle = rgba(MARK_FILL, 0.1 + 0.08 * pulse);
  path(THRUM_R);
  ctx.fill();
  if (fill >= 0) {
    ctx.fillStyle = rgba(MARK_FILL, 0.2 + 0.14 * fill);
    path(THRUM_R * fill);
    ctx.fill();
  }
  ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.lineDashOffset = -t * s * 1.2;
  path(THRUM_R);
  ctx.stroke();
  ctx.setLineDash([]);
  if (fill >= 0) return;
  // the front rolling out, a paler ring close behind it (only where it still rolls)
  for (const [back, a, w] of [[0, 0.95, 0.16], [0.45, 0.45, 0.08]]) {
    const r = P.at - back;
    if (r <= 0) continue;
    ctx.strokeStyle = rgba('#ffe6bc', a);
    ctx.lineWidth = Math.max(2, s * w);
    ctx.beginPath();
    for (let i = 0; i <= PULSE_RAYS; i++) {
      const j = i % PULSE_RAYS;
      const an = (j / PULSE_RAYS) * Math.PI * 2;
      const x = sx + Math.cos(an) * r * s;
      const y = sy + Math.sin(an) * r * s * k;
      if (i && shape[j] >= r && shape[(i - 1) % PULSE_RAYS] >= r) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}

/**
 * A ring-runner's circle (land G): the ground that will burn warming as the circle closes; the line still to be run in
 * marching dashes (stand on it to trip the runner), the line it has run alight behind it.
 */
function drawFireRing(ctx: CanvasRenderingContext2D, s: number, t: number, R: FireRing, now: number, host: GroundHost) {
  const [sx, sy] = host.toScreen(R.x, R.y);
  const rx = R.r * s;
  const ry = groundR(host, R.x, R.y, sy, R.r);
  const u = ringRun(now, R);
  const pulse = markPulse(t, u);
  ctx.fillStyle = rgba(MARK_FILL, 0.1 + 0.06 * pulse + 0.26 * u);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  const arc = (u0: number, u1: number) => {
    const a = R.a0 + R.dir * u0 * Math.PI * 2;
    const b = R.a0 + R.dir * u1 * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, 0, a, b, R.dir < 0);
    ctx.stroke();
  };
  if (u < 1) {
    ctx.strokeStyle = rgba(MARK_RIM, 0.75 + 0.25 * pulse);
    ctx.lineWidth = Math.max(2, s * 0.08);
    ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
    ctx.lineDashOffset = -t * s * 1.2;
    arc(u, 1);
    ctx.setLineDash([]);
  }
  if (u <= 0) return;
  for (const [col, a, w] of [['#ff5a2a', 0.6, 0.34], ['#ffb35a', 0.9, 0.18], ['#fff0c0', 0.95, 0.07]] as const) {
    ctx.strokeStyle = rgba(col, a);
    ctx.lineWidth = Math.max(1.5, s * w);
    arc(0, u);
  }
  // little flames licking inward off the burning line
  ctx.strokeStyle = rgba('#ffb35a', 0.8);
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.beginPath();
  for (let i = 0; i < 28 * u; i++) {
    const [x, y] = ringPoint(R, i / 28);
    const [fx, fy] = host.toScreen(x, y);
    const l = 0.12 + 0.07 * Math.sin(t * 13 + i * 2.1);
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + (sx - fx) * l, fy + (sy - fy) * l);
  }
  ctx.stroke();
}

/** A war banner's red. */
export const BANNER_RED = '#d8482e';

/**
 * A war banner's ground (land G): the ground its bearer is shielded on, a thin red ring (it harms nobody); round the foot
 * of the pole a green ring to stand in, a pale gauge on it filling as the banner is pulled down. `plant` 0..1 while it
 * goes in, -1 once it stands.
 */
function drawBannerGround(ctx: CanvasRenderingContext2D, s: number, t: number, B: WarBanner, plant: number, host: GroundHost) {
  const [sx, sy] = host.toScreen(B.x, B.y);
  const grow = plant < 0 ? 1 : 0.15 + 0.85 * plant;
  const rx = BANNER_R * grow * s;
  const ry = groundR(host, B.x, B.y, sy, BANNER_R) * grow;
  ctx.fillStyle = rgba(BANNER_RED, 0.07);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(BANNER_RED, plant < 0 ? 0.75 : 0.45);
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.stroke();
  const fx = BANNER_FOOT * s;
  const fy = groundR(host, B.x, B.y, sy, BANNER_FOOT);
  const pulse = 0.5 + 0.5 * Math.sin(t * 5);
  ctx.fillStyle = rgba(LEE_GREEN, plant < 0 ? 0.16 + 0.1 * pulse : 0.08);
  ctx.beginPath();
  ctx.ellipse(sx, sy, fx, fy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(LEE_GREEN, plant < 0 ? 0.9 : 0.4);
  ctx.lineWidth = Math.max(2, s * 0.07);
  ctx.stroke();
  if (B.torn <= 0) return;
  ctx.strokeStyle = rgba('#ffffff', 0.95);
  ctx.lineWidth = Math.max(3, s * 0.13);
  ctx.beginPath();
  ctx.ellipse(sx, sy, fx, fy, 0, -Math.PI / 2, -Math.PI / 2 + B.torn * Math.PI * 2);
  ctx.stroke();
}

/** The ring round `m` in which a blow is about to land: faint and dashed at first, then filling warm from the middle (`fill` 0..1). */
function drawStrikeRing(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, R: number, fill: number, host: GroundHost) {
  const [sx, sy] = host.toScreen(m.x, m.y);
  const rx = R * s;
  const ry = host.ry(m.x, m.y, sy, R);
  const pulse = markPulse(t, fill);
  ctx.fillStyle = rgba(MARK_FILL, 0.07 + 0.06 * pulse);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  if (fill > 0) {
    ctx.fillStyle = rgba(MARK_FILL, 0.22 + 0.18 * fill);
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * fill, ry * fill, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = rgba(MARK_RIM, (fill > 0 ? 0.75 : 0.5) + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  if (fill <= 0) ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/**
 * A shut shell (land B): a tight pale ring at its feet with the shell's time left as an arc (blows glance off until it
 * empties). A shell that will snap also shows its SNAP_R ring: faint and dashed from the shutting, filling warm from the
 * shell out over its last second, until the jaws snap (step outside it).
 */
function drawShell(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, left: number, snap: number, host: GroundHost) {
  const [sx, sy] = host.toScreen(m.x, m.y);
  if (snap >= 0) drawStrikeRing(ctx, s, t, m, SNAP_R, snap, host);
  const r = 0.55 * m.size;
  const rx = r * s;
  const ry = host.ry(m.x, m.y, sy, r);
  ctx.strokeStyle = rgba(SHELL_GLINT, 0.35 + 0.2 * Math.sin(t * 6 + m.id));
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (left <= 0) return;
  ctx.strokeStyle = rgba(SHELL_GLINT, 0.9);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx * 1.15, ry * 1.15, 0, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
  ctx.stroke();
}

/**
 * A thorn-coat's ring of briars (land E), THORN_REACH round it: green and filling while it bristles; once its coat is
 * up, a solid ring with thorns pointing out (close blows get pricked: step outside it).
 */
function drawBriars(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, fill: number, up: boolean, host: GroundHost, left = 0) {
  const R = THORN_REACH;
  const [sx, sy] = host.toScreen(m.x, m.y);
  const rx = R * s;
  const ry = host.ry(m.x, m.y, sy, R);
  const pulse = markPulse(t, fill);
  ctx.fillStyle = rgba(THORN_GREEN, up ? 0.14 + 0.06 * pulse : 0.06 + 0.12 * fill);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx * (up ? 1 : fill), ry * (up ? 1 : fill), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(THORN_GREEN, up ? 0.9 : 0.5 + 0.4 * pulse);
  ctx.lineWidth = Math.max(2, s * (up ? 0.09 : 0.06));
  if (!up) ctx.setLineDash([Math.max(4, s * 0.25), Math.max(3, s * 0.18)]);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!up) return;
  // the coat's time left: a pale arc just inside the ring, from the top, clockwise, emptying as the coat nears its fall
  if (left > 0) {
    ctx.strokeStyle = rgba('#effbd8', 0.85);
    ctx.lineWidth = Math.max(2, s * 0.08);
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * 0.9, ry * 0.9, 0, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
    ctx.stroke();
  }
  // thorns standing out from the ring
  const n = 18;
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.beginPath();
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + t * 0.4;
    const c = Math.cos(a);
    const d = Math.sin(a);
    ctx.moveTo(sx + c * rx, sy + d * ry);
    ctx.lineTo(sx + c * rx * 1.13, sy + d * ry * 1.13);
  }
  ctx.stroke();
}

/**
 * A coat that will burst (land E), THORN_BURST_R round its maker: the usual warm "step out" ring, faint and dashed all
 * through the coat; over its last second the warm fill grows from the briars out to the rim and thorns bristle on it.
 */
function drawBurst(ctx: CanvasRenderingContext2D, s: number, t: number, m: Monster, fill: number, host: GroundHost) {
  const R = THORN_BURST_R;
  const [sx, sy] = host.toScreen(m.x, m.y);
  const rx = R * s;
  const ry = host.ry(m.x, m.y, sy, R);
  const pulse = markPulse(t, fill);
  ctx.fillStyle = rgba(MARK_FILL, 0.07 + 0.06 * pulse);
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  if (fill > 0) {
    const k = THORN_REACH / R + (1 - THORN_REACH / R) * fill;
    ctx.fillStyle = rgba(MARK_FILL, 0.22 + 0.16 * fill);
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * k, ry * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = rgba(MARK_RIM, (fill > 0 ? 0.75 : 0.5) + 0.25 * pulse);
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.setLineDash([Math.max(4, s * 0.3), Math.max(3, s * 0.18)]);
  ctx.lineDashOffset = -t * s * 1.2;
  ctx.beginPath();
  ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (fill <= 0) return;
  // thorns rising on the rim as it fills
  const n = 24;
  ctx.strokeStyle = rgba(THORN_GREEN, 0.5 + 0.5 * fill);
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - t * 0.3;
    const c = Math.cos(a);
    const d = Math.sin(a);
    ctx.moveTo(sx + c * rx, sy + d * ry);
    ctx.lineTo(sx + c * rx * (1 + 0.12 * fill), sy + d * ry * (1 + 0.12 * fill));
  }
  ctx.stroke();
}

/**
 * A pilferer's hole, seen from above: a dark mouth under a bank of thrown-up earth, the ground before it swept and scored
 * by its claws, a bright scrap or two dropped on the way in. Letters: n the mouth, m its lip; M H the bank and its light;
 * s S L the swept earth; k r the scraps. DEN_SPAN: its side, in the ground's own pixels.
 */
const DEN_SPAN = 36;
function denRows(): string[] {
  const c = (DEN_SPAN - 1) / 2, rows: string[] = [];
  for (let y = 0; y < DEN_SPAN; y++) {
    let row = '';
    for (let x = 0; x < DEN_SPAN; x++) {
      const dx = x - c, dy = y - c, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy), n = roll(x, y, 5);
      const mouth = Math.hypot(dx / 6.6, (dy + 3) / 5.4), bank = Math.hypot(dx / 10.8, (dy + 3.6) / 9);
      // (scored: a dozen strokes running out from the mouth)
      const stroke = Math.abs(((a * 11) / Math.PI + 40) % 2 - 1) < 0.28 && d > 8 && d < 15.5;
      if (mouth < 0.86) row += dy < -5.6 ? 'm' : 'n';
      else if (mouth < 1.06) row += dy > -1 ? 'L' : 'm';
      else if (bank < 0.94 + n * 0.12 && dy < 1.5 - Math.abs(dx) * 0.12) row += dy + 3.6 < -5.2 - n * 1.5 ? 'H' : n > 0.8 ? 'H' : n < 0.18 ? 'm' : 'M';
      else if (d < 14 + 3 * roll((a * 9) | 0, 3, 8)) row += stroke ? 'S' : n > 0.86 ? 'L' : n < 0.1 ? 'S' : 's';
      else if (d < 17.6 && n > 0.72) row += 's';
      else row += '.';
    }
    rows.push(row);
  }
  for (const [x, y, ch] of [[24, 22, 'r'], [25, 22, 'k'], [12, 25, 'k'], [20, 27, 'r']] as const) rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
  return rows;
}
const DEN_PAINT = { n: '#120b08', m: '#38261a', M: '#6e5337', H: '#a3825a', s: '#8d714d', S: '#6a5136', L: '#b89a6c', k: '#f4ecd0', r: '#ff8a4a' };

/** Lays the hole on the ground at (x, y): one picture, painted once. */
export function drawDen(ctx: CanvasRenderingContext2D, s: number, x: number, y: number, host: GroundHost) {
  const [sx, sy] = host.toScreen(x, y);
  const r = DEN_SPAN / 32;
  const rx = r * s;
  const ry = host.ry(x, y, sy, r);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(fromMatrix('den', denRows, DEN_PAINT, ''), sx - rx, sy - ry, rx * 2, ry * 2);
}
