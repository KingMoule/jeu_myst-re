// Realm 2.0, the R1 gate walk (docs/design/map2.md §10 "Gate"): the road guide of the `?realm=big` dev harness.
// - Signposts: R1.3 put a `signpost` site at every fork and crossing of the route graph (content.ts step 8). Each one
//   says where it stands (a crossing's name, or a district's land and band) and, for each road out of it, the first
//   hub that way with its band: "↘ Hollin Cross · Lv 13-17".
// - The goal pin (a dev overlay): a target hub, a point a little way ahead along the road to aim at, and the tiles
//   left by road (L2 over the open route graph from the nearest road node, plus the walk onto it). The default target
//   is the first T2 hub the capital reaches by road (Hollin Cross on the server seed).
// - A ground (`setGround`, a resident's "Pin the way"; docs/design/town/people.md §7): a spot off the hubs, led to the
//   same way, the last stretch walked from the route node nearest it, and out of a walled town by a gate. It takes the
//   hub pin's place until it is taken off or reached. Kept by this page's guide alone: nothing is saved or sent.
// Read-only over the plan and its route graph: no chunk is made here, no rng, so it is cheap and deterministic.
// Refreshed by `Game.worldTick` (chunked realms only) about once a second or when the player has moved a few tiles.
import { REALM2_CROSSINGS } from '../../data/realm2';
import { throughGate, type MarkerGate } from '../goalmarker';
import type { Band, GroundTarget, GuidePin, GuideSign, RealmGuide } from '../worldlike';
import type { BigWorld } from './bigworld';
import { tierOfBand, type RealmSite } from './content';
import type { HubInfo } from './plan';
import { insideTown, townOf, type Town } from './town';

/** Seconds between two refreshes of the pin (sooner when the player has moved PIN_MOVE tiles). */
export const PIN_EVERY = 1;
export const PIN_MOVE = 4;
/** The arrow aims this many tiles ahead along the road. */
export const PIN_AIM = 18;
/** Hubs named on one signpost (the nearest first, one per road out). */
export const SIGN_HUBS = 3;
/** Route nodes tried as the way onto the road. */
const JOIN = 3;
/** A ground is reached this near it (tiles): its pin ends. */
export const GROUND_NEAR = 6;

const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
/** The screen arrow for a world direction (x east, y south). */
export function arrowFor(dx: number, dy: number): string {
  const a = Math.atan2(dy, dx);
  return ARROWS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}

const bandText = (b: Band) => (b[0] === b[1] ? `Lv ${b[0]}` : `Lv ${b[0]}-${b[1]}`);

/** The woven hub of the lowest road cost from `from` whose band is T2 (13-26 at its floor), or null. */
export function firstT2Hub(big: BigWorld, from: string): HubInfo | null {
  let best: HubInfo | null = null;
  let cost = Infinity;
  for (const h of big.plan.hubs()) {
    if (!h.woven || h.id === from || tierOfBand(h.band[0]) !== 2) continue;
    const r = big.roadBetween(from, h.id);
    if (r && r.cost < cost) (cost = r.cost), (best = h);
  }
  return best;
}

/** What a signpost site says: its place, then the first hub along each open road out of its route node. */
export function signText(big: BigWorld, site: RealmSite): GuideSign {
  const plan = big.plan;
  const node = site.ref ? plan.node(site.ref) : undefined;
  let title = 'Signpost';
  if (node) {
    if (node.kind === 'crossing') title = REALM2_CROSSINGS.find((c) => c.id === node.id)?.name ?? title;
    else if (node.kind === 'hub') title = plan.hub(node.id)?.name ?? title;
    else if (node.region >= 0) title = `${plan.regionName(node.region)}${node.band ? ` · ${bandText(node.kind === 'district' ? plan.groundBandAt(site.x, site.y) : node.band)}` : ''}`;
  }
  const lines: string[] = [];
  if (node) {
    // per road out of the node (its first edge), the hub of the lowest cost that way
    const best = new Map<number, { h: HubInfo; cost: number; ax: number; ay: number }>();
    for (const h of plan.hubs()) {
      if (!h.woven || h.id === node.id) continue;
      const hn = plan.node(h.id);
      if (!hn) continue;
      const r = big.roads.route(node.index, hn.index);
      if (!r || !r.legs.length) continue;
      const leg = r.legs[0];
      const cur = best.get(leg.edge.index);
      if (cur && cur.cost <= r.cost) continue;
      // the way it leaves: the first road point 10+ tiles out
      let [ax, ay] = leg.points[leg.points.length - 1];
      for (const [x, y] of leg.points)
        if (Math.abs(x - node.x) + Math.abs(y - node.y) >= 10) {
          (ax = x), (ay = y);
          break;
        }
      best.set(leg.edge.index, { h, cost: r.cost, ax, ay });
    }
    const ways = [...best.values()].sort((a, b) => a.cost - b.cost || (a.h.id < b.h.id ? -1 : 1)).slice(0, SIGN_HUBS);
    for (const w of ways) lines.push(`${arrowFor(w.ax - node.x, w.ay - node.y)} ${w.h.name} · ${bandText(w.h.band)}`);
    // a guarded crossing (map2 §2.4) carries the wardens' mark: what holds it, and the level it asks (R1.9)
    const guard = node.kind === 'crossing' ? REALM2_CROSSINGS.find((c) => c.id === node.id)?.guard : undefined;
    if (guard) lines.unshift(`Wardens' mark: ${guard.note} · Lv ${guard.band[0]}+`);
  }
  return { id: site.id, x: site.x, y: site.y, title, lines };
}

/** The harness's road guide: the awake signposts (set by the world as chunks wake) and the goal pin. */
export class Guide implements RealmGuide {
  signs: GuideSign[] = [];
  pin: GuidePin | null = null;
  private target: HubInfo | null;
  /** The ground led to in the hub's place (its tile), or null. */
  private ground: GroundTarget | null = null;
  /** The drawn towns where they stand, and their gates. */
  private readonly towns: { town: Town; x: number; y: number }[] = [];
  private readonly gates: MarkerGate[] = [];
  private nextAt = -Infinity;
  private lx = NaN;
  private ly = NaN;
  private readonly made = new Map<string, GuideSign>();
  /** `tilesTo`'s answers, and where the player stood for them. */
  private readonly tiles = new Map<string, number | null>();
  private tx = NaN;
  private ty = NaN;

  constructor(
    readonly big: BigWorld,
    from: string,
  ) {
    this.target = firstT2Hub(big, from);
    for (const { id, x, y } of big.plan.hubs()) {
      const town = townOf(id);
      if (!town) continue;
      this.towns.push({ town, x, y });
      for (const g of town.plan.gates) this.gates.push({ x: x + g.at[0], y: y + g.at[1], out: [x + g.out[0], y + g.out[1]], shut: g.shut });
    }
  }

  /** A signpost site's text (made once per site). */
  sign(site: RealmSite): GuideSign {
    let s = this.made.get(site.id);
    if (!s) this.made.set(site.id, (s = signText(this.big, site)));
    return s;
  }

  setTarget(hub: string | null): boolean {
    this.nextAt = -Infinity;
    if (hub === null) {
      this.target = null;
      if (!this.pin?.ground) this.pin = null;
      return true;
    }
    const h = this.big.plan.hub(hub);
    if (!h || !h.woven || !this.big.plan.node(h.id)) return false;
    this.target = h;
    return true;
  }

  setGround(at: GroundTarget | null): void {
    this.nextAt = -Infinity;
    this.ground = at && { ...at, x: Math.floor(at.x), y: Math.floor(at.y) };
    if (this.pin?.ground) this.pin = null;
  }

  tilesTo(x: number, y: number, px: number, py: number): number | null {
    (x = Math.floor(x)), (y = Math.floor(y));
    const { pin } = this;
    if (pin?.ground && Math.floor(pin.x) === x && Math.floor(pin.y) === y) return pin.dist;
    if (!(Math.abs(px - this.tx) + Math.abs(py - this.ty) < PIN_MOVE)) {
      this.tiles.clear();
      this.tx = px;
      this.ty = py;
    }
    const k = `${x},${y}`;
    let d = this.tiles.get(k);
    if (d === undefined) {
      const way = this.toGround(px, py, x, y);
      this.tiles.set(k, (d = way && Math.round(way.d)));
    }
    return d;
  }

  update(px: number, py: number, now: number): void {
    let g = this.ground;
    if (g && Math.hypot(g.x + 0.5 - px, g.y + 0.5 - py) <= GROUND_NEAR) {
      // reached: its pin ends, and the hub's is back on this same update
      this.ground = g = null;
      this.pin = null;
      this.nextAt = -Infinity;
    }
    const h = this.target;
    const to = g ?? h;
    if (!to) return;
    if (now < this.nextAt && Math.abs(px - this.lx) + Math.abs(py - this.ly) < PIN_MOVE) return;
    this.nextAt = now + PIN_EVERY;
    this.lx = px;
    this.ly = py;
    const plan = this.big.plan;
    // (a hub ends on its own route node)
    const best = g ? this.toGround(px, py, g.x, g.y) : this.way(px, py, plan.node(h!.id)!.index, to.x, to.y);
    if (!best) {
      this.pin = null;
      return;
    }
    // aim a little way ahead along the road
    let k = best.i;
    let run = 0;
    while (k + 1 < best.pts.length && run < PIN_AIM) {
      run += Math.hypot(best.pts[k + 1][0] - best.pts[k][0], best.pts[k + 1][1] - best.pts[k][1]);
      k++;
    }
    let aimX = best.pts[k][0] + 0.5;
    let aimY = best.pts[k][1] + 0.5;
    if (g) {
      // seen from inside the walls, an aim beyond them is reached by a gate
      const by = throughGate({ x: aimX, y: aimY, kind: 'spot', label: g.name, ref: '', dist: 0 }, px, py, this.gates, this.inWalls);
      (aimX = by.x), (aimY = by.y);
      this.pin = { hub: '', ground: true, name: g.name, band: g.band, x: g.x + 0.5, y: g.y + 0.5, aimX, aimY, dist: Math.round(best.d), arrived: false };
    } else if (h) {
      const arrived = plan.safeAt(px, py) && plan.nearestHub(px, py, true)?.id === h.id;
      this.pin = { hub: h.id, name: h.name, band: h.band, x: h.x + 0.5, y: h.y + 0.5, aimX, aimY, dist: arrived ? 0 : Math.round(best.d), arrived };
    }
  }

  /** Inside a drawn town's walls (as the world's `inWalls`). */
  private readonly inWalls = (x: number, y: number): boolean => this.towns.some((t) => insideTown(t.town, x - t.x - 0.5, y - t.y - 0.5));

  /** The way to a ground: left from the nearest route node to it that a road reaches. */
  private toGround(px: number, py: number, x: number, y: number): ReturnType<Guide['way']> {
    for (const tn of this.big.roads.nearestOpen(x, y, JOIN)) {
      const best = this.way(px, py, tn, x, y);
      if (best) return best;
    }
    return null;
  }

  /** The shortest way from (px, py) to the point (ex, ey), left from the route node `tn`: its points, where one is on them, the tiles left. */
  private way(px: number, py: number, tn: number, ex: number, ey: number): { pts: (readonly [number, number])[]; i: number; d: number } | null {
    const nodes = this.big.plan.routes().nodes;
    let best: { pts: (readonly [number, number])[]; i: number; d: number } | null = null;
    for (const n of this.big.roads.nearestOpen(px, py, JOIN)) {
      const r = n === tn ? { legs: [] } : this.big.roads.route(n, tn);
      if (!r) continue;
      const pts: (readonly [number, number])[] = [[nodes[n].x, nodes[n].y]];
      for (const leg of r.legs) for (const p of leg.points) pts.push(p);
      pts.push([ex, ey]);
      // the road point nearest the player, then the road from there
      let i = 0;
      let bd = Infinity;
      for (let k = 0; k < pts.length; k++) {
        const d = Math.hypot(pts[k][0] - px, pts[k][1] - py);
        if (d < bd) (bd = d), (i = k);
      }
      let d = bd;
      for (let k = i + 1; k < pts.length; k++) d += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      if (!best || d < best.d) best = { pts, i, d };
    }
    return best;
  }
}
