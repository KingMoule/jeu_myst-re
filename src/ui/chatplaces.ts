// Place names in chat (Scorchwell, the Mirefen, the Old Lookout...) become hover/tap hints: which zone, and which way
// from you once the place is on your map; a click pings it on the minimap. DOM-free (the chat line builds the spans).
import { escapeHtml } from '../core/util';
import { ZONES } from '../data/monsters';
import { OUTPOSTS } from '../data/outpost';
import { PLACE, PLACES } from '../data/places';
import { CROFT_NAME } from '../data/homestead';
import { delveEntrance } from '../game/dungeon';
import type { Game } from '../game/game';
import { outpostFound, outpostSeen } from '../game/outpost';
import { compass, placeFound, placeSeen } from '../game/places';
import { MAP_H, MAP_W } from '../game/world';

export type PlaceKind = 'zone' | 'outpost' | 'place' | 'site';
export interface ChatPlace {
  /** `zone:<n>`, `outpost:<id>`, `place:<id>`, `site:<station id or 'stair'>`. */
  key: string;
  kind: PlaceKind;
  name: string;
  /** The spellings matched in chat, longest first ("The" dropped: "the Old Lookout" marks "Old Lookout"). */
  match: string[];
}

const bare = (n: string) => n.replace(/^The /, '');

/** Town landmarks whose names are distinctive enough to mark in chat (station id -> name). */
const SITES: [string, string][] = [
  ['market', 'Trading Post'],
  ['vendor', 'General Goods'],
  ['contracts', 'Contract Board'],
  ['runestone', 'Runestone Circle'],
  ['yard', "Mason's Yard"],
  ['lodge', 'Trophy Lodge'],
  ['field', 'Tilled Field'],
  ['guildhall', 'Guild Hall'],
  ['homestead', CROFT_NAME],
  ['stair', 'Hollow Stair'],
];

/** Every place a chat line can name (data only: the same for every world). */
export const CHAT_PLACES: ChatPlace[] = [
  ...ZONES.map((z) => ({ key: `zone:${z.id}`, kind: 'zone' as const, name: z.name, match: [bare(z.name)] })),
  ...OUTPOSTS.map((o) => ({ key: `outpost:${o.id}`, kind: 'outpost' as const, name: o.name, match: [o.name, o.short] })),
  ...PLACES.filter((p) => p.kind !== 'page').map((p) => ({ key: `place:${p.id}`, kind: 'place' as const, name: p.name, match: [bare(p.name)] })),
  ...SITES.map(([id, name]) => ({ key: `site:${id}`, kind: 'site' as const, name, match: [name] })),
];
const BY_KEY: Record<string, ChatPlace> = Object.fromEntries(CHAT_PLACES.map((p) => [p.key, p]));
export const chatPlace = (key: string): ChatPlace | undefined => BY_KEY[key];

const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SPELLINGS = CHAT_PLACES.flatMap((p) => p.match.map((m) => [m, p.key] as const)).sort((a, b) => b[0].length - a[0].length);
const KEY_OF = new Map(SPELLINGS.map(([m, k]) => [m, k]));
/** Whole words only, case as written (a "greenwood bow" in someone's mouth is not the forest). */
const RE = new RegExp(`(?<![\\w'])(${SPELLINGS.map(([m]) => reEsc(m)).join('|')})(?![\\w])`, 'g');

export interface Seg {
  t: string;
  /** Set on a place name: its ChatPlace key. */
  key?: string;
}

/** Split a chat line into plain text and place names. Bracketed names ([an item], [someone]) are left whole. */
export function tokenizePlaces(text: string): Seg[] {
  const out: Seg[] = [];
  const push = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && !last.key) last.t += t;
    else out.push({ t });
  };
  for (const part of text.split(/(\[[^\]]*\])/)) {
    if (part.startsWith('[')) {
      push(part);
      continue;
    }
    let at = 0;
    RE.lastIndex = 0;
    for (let m = RE.exec(part); m; m = RE.exec(part)) {
      push(part.slice(at, m.index));
      out.push({ t: m[1], key: KEY_OF.get(m[1])! });
      at = m.index + m[1].length;
    }
    push(part.slice(at));
  }
  return out;
}

/** A chat line's text as HTML: escaped, place names wrapped in hint spans (data-tip `pl:<key>`). */
export function placesHtml(text: string): string {
  return tokenizePlaces(text)
    .map((s) => (s.key ? `<span class="cplace" data-tip="pl:${s.key}" data-place="${s.key}">${escapeHtml(s.t)}</span>` : escapeHtml(s.t)))
    .join('');
}

/** Where a place stands in this world (null below ground, or when it is not on the player's map yet). */
export function placeSpot(g: Game, key: string): { x: number; y: number } | null {
  if (g.delve) return null;
  const [kind, id] = key.split(':');
  const w = g.world;
  if (kind === 'outpost') {
    const o = w.outposts.find((c) => c.id === id);
    return o && (outpostSeen(g, id) || outpostFound(g, id)) ? { x: o.bx + o.w / 2, y: o.by + o.h / 2 } : null;
  }
  if (kind === 'place') {
    // (a chunked realm's place whose chunk sleeps: about where it stands)
    const p = (w.places ?? []).find((c) => c.id === id) ?? w.placeSpot?.(id);
    return p && (placeSeen(g, id) || placeFound(g, id)) ? { x: p.x + 0.5, y: p.y + 0.5 } : null;
  }
  if (kind === 'site') {
    if (id === 'stair') {
      const [x, y] = delveEntrance(w);
      return { x: x + 0.5, y: y + 0.5 };
    }
    const st = w.stationNear ? w.stationNear(id, g.p.x, g.p.y) : w.stations.find((s) => s.id === id && !s.site);
    return st ? { x: st.x + 0.5, y: st.y + 0.5 } : null;
  }
  if (kind === 'zone') return nearestOfZone(g, +id);
  return null;
}

let zoneCache: { k: string; v: { x: number; y: number } | null } | null = null;
/** The nearest tile of a zone to the player (2-tile grid), or null when the player stands in it. */
function nearestOfZone(g: Game, z: number): { x: number; y: number } | null {
  const px = Math.floor(g.p.x);
  const py = Math.floor(g.p.y);
  const w = g.world;
  if (w.zoneAt(px, py) === z) return null;
  const k = `${z}:${px}:${py}:${w.seed}`;
  if (zoneCache?.k === k) return zoneCache.v;
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (let y = 1; y < MAP_H; y += 2)
    for (let x = 1; x < MAP_W; x += 2) {
      if (w.zoneAt(x, y) !== z) continue;
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d < bd) ((bd = d), (best = { x: x + 0.5, y: y + 0.5 }));
    }
  zoneCache = { k, v: best };
  return best;
}

/** The zone a place stands in (for places not on the player's map yet: their data's zone). */
function zoneOf(g: Game, key: string, spot: { x: number; y: number } | null): number | null {
  const [kind, id] = key.split(':');
  if (kind === 'zone') return +id;
  if (spot && !g.delve) return g.world.zoneAt(spot.x, spot.y);
  if (kind === 'place') return PLACE[id]?.zone ?? 1;
  if (kind === 'outpost') return id === OUTPOSTS[0].id ? 2 : 3;
  return 0;
}

/** The hint's lines (plain text, the UI escapes them): the zone, then the way from you or what is still unknown. */
export function placeHint(g: Game, key: string): { name: string; lines: string[]; ping: boolean } | null {
  const p = BY_KEY[key];
  if (!p) return null;
  const spot = placeSpot(g, key);
  const z = zoneOf(g, key, spot);
  const zone = z === null ? null : ZONES[z];
  const lines: string[] = [];
  const way = (s: { x: number; y: number }) => {
    const d = Math.round(Math.hypot(s.x - g.p.x, s.y - g.p.y));
    return d <= 3 ? 'Right here' : `${d} tiles ${compass(g.p.x, g.p.y, s.x, s.y)} of you`;
  };
  if (p.kind === 'zone') {
    if (zone) lines.push(`${zone.desc}${zone.id ? ` Levels ${zone.minLevel}-${zone.maxLevel}.` : ''}`);
    if (g.delve) lines.push('You are below ground.');
    else lines.push(spot ? `Its edge: ${way(spot)}` : 'You are in it.');
  } else {
    if (zone) lines.push(zone.id ? `In ${zone.name.replace(/^The /, 'the ')} (levels ${zone.minLevel}-${zone.maxLevel})` : `In ${zone.name}, the town`);
    if (g.delve) lines.push('You are below ground.');
    else lines.push(spot ? way(spot) : 'Not on your map yet.');
  }
  return { name: p.name, lines, ping: !!spot };
}
