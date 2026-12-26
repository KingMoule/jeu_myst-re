/**
 * What the look bench draws, family by family (docs/LOOKBENCH.md). Each gives contact sheets whose cells carry the
 * measures of measure.ts. Add a scene here and it is in every later comparison.
 */
import { BASES, MATERIALS, NODE_DEF, NODE_DEFS } from '../../../src/data/items';
import { MONSTERS, REALM2_MONSTERS, type MonsterDef } from '../../../src/data/monsters';
import { placeDef } from '../../../src/data/places';
import { REALM2_REGIONS } from '../../../src/data/realm2';
import { WORLD_BOSSES } from '../../../src/data/worldbosses';
import { RNG } from '../../../src/core/rng';
import { makeItem } from '../../../src/game/loot';
import { lookOfMonster, monsterSprite, STRIDES } from '../../../src/render/sprites';
import { residentSprite } from '../../../src/render/townsfolk';
import { newWork } from '../../../src/render/trades';
import { matIcon } from '../../../src/ui/maticon';
import spots from './spots.json';
import { coloursOf, flatShare, likeness, maskOf, moodOf, readability, signOf, strayShare, toLab, type Mask, type Pic, type Sign } from './measure';
import { motion } from './motion';
import { among, bare, cut, G, grab, HOURS, is3d, light, lookAt, people, pic, plates, put, putDecor, R, rewind, run, sheet, stageOff, stageOn, thrown, weatherIn, type Cell, type Light, type SheetOut } from './stage';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Finding {
  kind: string;
  what: string;
  value: number;
}
export interface FamilyOut {
  sheets: SheetOut[];
  findings: Finding[];
}
type Shot = ImageData & Pic;

// ------------------------------------------------------------- places

/** Where each land is looked at: found once, by findspots.ts. */
const SPOTS = spots as unknown as Record<string, { clear: [number, number]; shore: [number, number] | null }>;
export const clearing = (region: string) => SPOTS[region].clear;
const town = () => G().world.towns[0];

// ------------------------------------------------------------- figures on a ground

/** One thing to be looked at: `w`, `h` its room in tiles; `put` stands it at (x, y) and gives back what moves it. */
export interface Subject {
  id: string;
  label: string;
  w: number;
  h: number;
  put: (x: number, y: number) => ((i: number, dt: number) => void) | void;
}
interface Shown {
  id: string;
  label: string;
  day: Shot;
  night: Shot;
  mask: Mask;
  read: Record<string, number>;
  sign: Sign | null;
}

const ZOOM = 4;
/** The frames a figure lives through before its picture is taken. */
export const FRAMES = 14;
/** How far under a figure's feet its picture goes on, in tiles. */
const FOOT = 0.35;
interface Stood {
  s: Subject;
  /** One picture for each hour asked for, in their order. */
  pics: Shot[];
  mask: Mask;
}
/** Stands the subjects in rows on a land's clear ground and takes each at the hours asked for, with its outline. */
async function stand(region: string, subjects: readonly Subject[], hours: readonly Light[], zoom = ZOOM, season = 0): Promise<Stood[]> {
  const r = R(), px = 16 * zoom, out: Stood[] = [];
  const [cx, cy] = clearing(region);
  const W = r.canvas.width, H = r.canvas.height, wide = W / px - 0.4, high = H / px - 0.3;
  stageOn();
  for (let k = 0; k < subjects.length; ) {
    bare();
    light('day', season);
    await lookAt(cx, cy, zoom);
    if (season) await weatherIn();
    // as many rows as the view holds, laid out on the screen and stood on the ground under it
    const placed: { s: Subject; sx: number; sy: number }[] = [];
    let y = 0;
    while (k < subjects.length) {
      let x = 0, tall = 0, n = 0;
      while (k + n < subjects.length && x + subjects[k + n].w <= wide) (x += subjects[k + n].w), (tall = Math.max(tall, subjects[k + n].h)), n++;
      if (!n || y + tall > high) break;
      let left = W / 2 - (x / 2) * px;
      for (const s of subjects.slice(k, k + n)) {
        placed.push({ s, sx: left + (s.w / 2) * px, sy: (0.15 + y + tall - FOOT) * px });
        left += s.w * px;
      }
      k += n;
      y += tall;
    }
    if (!placed.length) throw new Error(`${subjects[k].id}: it asks for more room than the view has`);
    rewind();
    const steps = placed.map((p) => p.s.put(...(r.screenToWorld(p.sx, p.sy) as [number, number])));
    run(FRAMES, (i, dt) => steps.forEach((f) => f?.(i, dt)));
    const boxes = () => {
      const from = grab();
      return placed.map(({ s, sx, sy }) => pic(cut(from, sx - (s.w * px) / 2, sy + (FOOT - s.h) * px, Math.round(s.w * px), Math.round(s.h * px))));
    };
    const at = hours.map((l) => (light(l, season), boxes()));
    light('day', season);
    thrown(false);
    const plain = boxes();
    bare();
    const ground = boxes();
    thrown(true);
    placed.forEach(({ s }, i) => out.push({ s, pics: at.map((b) => b[i]), mask: maskOf(plain[i], ground[i]) }));
  }
  return out;
}
/** The subjects on a land's ground, read against it by day and by night. */
export async function figures(region: string, subjects: readonly Subject[], zoom = ZOOM): Promise<Shown[]> {
  return (await stand(region, subjects, ['day', 'night'], zoom)).map(({ s, pics: [day, night], mask }) => {
    const lab = toLab(day), d = readability(day, mask, lab), n = readability(night, mask);
    const read = { edge: d.edge, lost: d.lost, value: d.value, flat: flatShare(day, mask, 12, lab), nightEdge: n.edge, nightLost: n.lost };
    return { id: s.id, label: s.label, day, night, mask, read, sign: signOf(day, mask, lab) };
  });
}

/** The sheets of a list of figures: by day, then by night. */
function sheetsOf(name: string, title: string, list: readonly Shown[], across: number, scale = 1): SheetOut[] {
  if (!list.length) return [];
  const cells = (night: boolean): Cell[] =>
    list.map((s) => {
      const e = night ? s.read.nightEdge : s.read.edge, l = night ? s.read.nightLost : s.read.lost;
      return { id: s.id, label: `${s.label}  e${e.toFixed(0)} l${(100 * l).toFixed(0)}`, pic: night ? s.night : s.day, read: (night ? { nightEdge: e, nightLost: l } : { edge: e, lost: l, value: s.read.value, flat: s.read.flat, ...(s.read.stray === undefined ? {} : { stray: s.read.stray }) }) as Record<string, number> };
    });
  const note = `${title} (e: difference across the outline, l: % of it lost)`;
  return [...sheet(`${name}-day`, `${note} · day`, cells(false), across, scale), ...sheet(`${name}-night`, `${note} · night`, cells(true), across, scale)];
}

function alike(list: readonly { id: string; sign: Sign | null }[], what: string, shapeAt = 0.9, colourAt = 9): Finding[] {
  const out: Finding[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i].sign, b = list[j].sign;
      if (!a || !b) continue;
      const k = likeness(a, b);
      if (k.shape >= shapeAt) out.push({ kind: k.colour < colourAt ? `${what}: twins` : `${what}: same outline, another colour`, what: `${list[i].id} / ${list[j].id}`, value: k.shape });
    }
  return out;
}
/** Marks each figure with the share of it in colours no other of its family wears. */
function strays(list: readonly { id: string; day: Pic; mask: Mask; read: Record<string, number> }[], what: string): Finding[] {
  const cols = list.map((s) => coloursOf(toLab(s.day), s.mask));
  return list.flatMap((s, i) => {
    const v = (s.read.stray = strayShare(cols[i], cols.filter((_, j) => j !== i)));
    return v > 0.12 ? [{ kind: `${what}: colours of its own`, what: s.id, value: v }] : [];
  });
}

// ------------------------------------------------------------- creatures

const LAND_OF_ZONE = ['A', 'A', 'D', 'G', 'J'];
const POSES = ['idle', 'walk', 'attack', 'hurt'] as const;

function putMonster(def: MonsterDef, pose: (typeof POSES)[number], id: number, extra: Record<string, unknown> = {}) {
  return (x: number, y: number) => {
    const m = G().spawnLoose(def, 10, x, y), speed = Math.min(2, def.speed);
    // (its number is its place in its own idle: the same on every run)
    Object.assign(m, { id, atkTimer: 9, face: 1 }, extra);
    if (pose === 'walk') m.x = x - (speed * FRAMES) / 30;
    return (i: number, dt: number) => {
      if (pose === 'walk') m.x += speed * dt;
      // (drawn back for eight frames, then the blow)
      if (pose === 'attack') (m.target = 'nobody'), (m.atkTimer = i < 8 ? 0.24 - i * 0.03 : (extra.size === 2 ? 1.3 : 1.6) - (i - 8) * dt * 0.6);
      if (pose === 'hurt') m.flash = i === FRAMES - 3 ? 0.12 : Math.max(0, m.flash - dt);
    };
  };
}

export async function creatures(): Promise<FamilyOut> {
  const golem = MONSTERS.find((m) => m.id === 'golem')!;
  const kinds: { def: MonsterDef; size: number; region: string; extra?: Record<string, unknown> }[] = [...MONSTERS, ...REALM2_MONSTERS].map((def) => ({ def, size: def.size ?? 1, region: def.region ?? LAND_OF_ZONE[def.zone] }));
  for (const b of WORLD_BOSSES) kinds.push({ def: { ...golem, id: b.id, shape: b.shape, color: b.color, accent: b.accent, behavior: undefined }, size: 2.4, region: LAND_OF_ZONE[b.zone], extra: { size: 2.4 } });
  kinds.push({ def: { ...golem, id: 'rift_boss', shape: 'boss', color: '#6a3a8a', accent: '#ff7fe5', behavior: undefined }, size: 2, region: 'A', extra: { size: 2 } });
  const all: Shown[] = [], large: Shown[] = [];
  for (const region of new Set(kinds.map((k) => k.region)))
    for (const [big, into] of [[false, all], [true, large]] as const) into.push(
      ...(await figures(
        region,
        kinds
          .filter((k) => k.region === region && k.size > 1.7 === big)
          .sort((a, b) => a.size - b.size)
          .flatMap((k, n) =>
            POSES.map((pose, i): Subject => ({
              id: `${k.def.id}.${pose}`, label: i ? pose : k.def.id, put: putMonster(k.def, pose, 100 + n * 10 + i, k.extra),
              ...(k.size > 1.7 ? { w: 5.6, h: 4.9 } : k.size > 1.15 ? { w: 2.4, h: 2.6 } : { w: 1.95, h: 2.1 }),
            })),
          ),
        big ? 3 : ZOOM,
      )),
    );
  const idle = [...all, ...large].filter((s) => s.id.endsWith('.idle')), named = idle.map((s) => ({ ...s, id: s.id.slice(0, -5) }));
  const findings = [...alike(named, 'creatures'), ...strays(named, 'creatures')];
  for (const k of kinds) {
    // (an art pixel is a pixel of the world's: a kind drawn bigger wears bigger ones)
    if (k.size > 1.2 && k.size < 2) findings.push({ kind: 'creatures: pixels bigger than the ground\'s', what: k.def.id, value: k.size });
    const look = lookOfMonster(k.def.id, k.def.shape), frame = (f: number): HTMLCanvasElement => monsterSprite(look, k.def.color, k.def.accent, f, false);
    const v = Math.max(...(STRIDES.has(look) ? [1, 2] : [1]).map((f) => differ(frame(0), frame(f))));
    if (v < 0.06) findings.push({ kind: 'creatures: its picture hardly changes as it walks', what: k.def.id, value: v });
  }
  const name = is3d() ? 'creatures-3d' : 'creatures-2d';
  return {
    sheets: [...sheetsOf(name, 'Creatures: standing, walking, striking, struck', all, 8), ...sheetsOf(`${name}-large`, 'Large creatures', large, 4)],
    findings,
  };
}
/** The share of a picture's pixels another picture of it changes. */
function differ(a: HTMLCanvasElement, b: HTMLCanvasElement): number {
  if (a.width !== b.width || a.height !== b.height) return 1;
  const [p, q] = [a, b].map((c) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data);
  let n = 0, all = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] || q[i + 3]) all++;
    if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) + Math.abs(p[i + 3] - q[i + 3]) > 30) n++;
  }
  return n / Math.max(1, all);
}

// ------------------------------------------------------------- people

interface Outfit {
  name: string;
  tier: number;
  set: 'none' | 'plate' | 'leather';
  weapon?: string;
  rarity?: 0 | 1 | 2 | 3 | 4;
  shield?: boolean;
}
const OUTFITS: Outfit[] = [
  { name: 'newcomer', tier: 0, set: 'none' },
  { name: 'scrap', tier: 0, set: 'plate', weapon: 'sword' },
  { name: 'copper', tier: 1, set: 'plate', weapon: 'sword', shield: true, rarity: 1 },
  { name: 'iron rare', tier: 2, set: 'plate', weapon: 'axe', rarity: 2 },
  { name: 'cobalt epic', tier: 3, set: 'plate', weapon: 'staff', rarity: 3 },
  { name: 'star legendary', tier: 4, set: 'plate', weapon: 'sword', shield: true, rarity: 4 },
  { name: 'leather 1', tier: 1, set: 'leather', weapon: 'bow' },
  { name: 'leather 2', tier: 2, set: 'leather', weapon: 'bow', rarity: 2 },
  { name: 'leather 3', tier: 3, set: 'leather', weapon: 'staff', rarity: 3 },
  { name: 'leather 4', tier: 4, set: 'leather', weapon: 'bow', rarity: 4 },
];
const WORN: Record<Outfit['set'], [string, string][]> = {
  none: [],
  plate: [['head', 'helm'], ['chest', 'cuirass'], ['legs', 'greaves'], ['hands', 'gauntlets'], ['feet', 'boots']],
  leather: [['head', 'lth_hood'], ['chest', 'lth_jerkin'], ['legs', 'greaves'], ['hands', 'lth_gloves'], ['feet', 'lth_boots']],
};
function dress(o: Outfit): Record<string, unknown> {
  const r = new RNG(5), slots = [...WORN[o.set]];
  if (o.weapon) slots.push(['weapon', o.weapon]);
  if (o.shield) slots.push(['offhand', 'shield']);
  return Object.fromEntries(slots.map(([slot, base]) => [slot, makeItem(r, base, o.tier, 10, o.rarity ?? 0)]));
}
const DOINGS = ['idle', 'walk', 'strike', 'logging', 'mining', 'fishing'] as const;
const CLOTHS = [['#8b3a3a', '#d8b070', '#f1c6a5'], ['#3f6a4a', '#2a2420', '#c68a5c'], ['#4a4a7a', '#a84a2a', '#8a5a3a'], ['#8a7a3a', '#6b4423', '#f1c6a5']];

function putAdventurer(o: Outfit, n: number, doing: (typeof DOINGS)[number]) {
  return (x: number, y: number) => {
    const g = G(), [tunic, hair, skin] = CLOTHS[n % CLOTHS.length], walk = doing === 'walk';
    const a = { id: `look${n}${doing}`, name: 'Look', personality: 'grinder', look: { tunic, hair, skin }, x: walk ? x - (3 * FRAMES) / 30 : x, y, hp: 1e6, gold: 0, xp: { ...g.p.xp }, gear: dress(o), bag: {}, online: true, task: { kind: 'idle' }, beliefs: {}, joined: 0, kills: 0, deaths: 0 };
    g.s.agents.push(a);
    const rt = g.sim.runtime(a), def = NODE_DEFS.find((d) => d.skill === doing);
    rt.path = walk ? [[Math.floor(x + 3), Math.floor(y)]] : [];
    if (def) rt.node = { def, x: Math.floor(x + 1), y: Math.floor(y), charges: 1 };
    return (k: number, dt: number) => {
      if (walk) a.x += 3 * dt;
      if (doing === 'strike') (rt.target = { x: x + 1, y, dead: false, hp: 1, id: 1 }), (rt.timer = k < 10 ? 0.3 - k * 0.03 : rt.stats.atkInterval - (k - 9) * dt * 0.6);
    };
  };
}

export async function characters(): Promise<FamilyOut> {
  const worn = await figures('A', OUTFITS.flatMap((o, n) => DOINGS.filter((_, i) => i < 3 || !n).map((doing): Subject => ({ id: `${o.name}.${doing}`, label: doing === 'idle' ? o.name : doing, w: 1.95, h: 2.1, put: putAdventurer(o, n, doing) }))));
  const idle = worn.filter((s) => s.id.endsWith('.idle'));
  // the people of the town, each with what they hold: placed here by hand, not where their day has them
  stageOn();
  delete R().drawResident;
  const shown = await figures('A', (R().residents.list as any[]).map((f): Subject => ({ id: f.body.key, label: f.body.key, w: 1.95, h: 2.1, put: (x, y) => void Object.assign(f, { out: true, x, y, moving: false, face: 1, work: newWork(), spr: residentSprite(f.body, 0, false) }) })));
  people(false);
  const v = is3d() ? '3d' : '2d';
  return {
    sheets: [...sheetsOf(`adventurers-${v}`, 'Adventurers: standing, walking, striking', worn, 9), ...sheetsOf(`townsfolk-${v}`, 'The people of the town', shown, 9)],
    findings: [...alike(idle, 'adventurers', 0.95), ...alike(shown, 'townsfolk', 0.93)],
  };
}

// ------------------------------------------------------------- nature

const DECOR: Record<string, string[]> = {
  A: ['tree', 'pine', 'bush', 'rock', 'flower', 'reed', 'signpost', 'menhir', 'lamp'],
  D: ['deadtree', 'reed', 'rock', 'bush'],
  G: ['deadtree', 'rock', 'crystal'],
  J: ['snowpine', 'rock', 'crystal'],
};
/** The places one may come upon (data/places.ts, data/firstlands.ts), by the land whose ground they are on. */
const PLACES: Record<string, string[]> = {
  A: ['gw_lookout', 'gw_cairn', 'gw_cache', 'gw_den', 'gw_beetree', 'fl_gauge', 'fl_sack', 'fl_bowl', 'fl_knock', 'fl_rub', 'fl_rows', 'fl_hut', 'fl_thorn', 'wl_reeds', 'wl_lamp', 'wl_sett', 'wl_row'],
  D: ['mf_shrine', 'mf_skiff', 'mf_lantern'],
  G: ['ar_forge', 'ar_beacon'],
  J: ['ww_sleeper', 'ww_page_a', 'ww_harp'],
};
export async function nature(): Promise<FamilyOut> {
  const all: Shown[] = [], places: Shown[] = [];
  let idx = 9000;
  const room = (tall: boolean) => (tall ? { w: 2.2, h: 2.9 } : { w: 1.6, h: 1.7 });
  for (const land of ['A', 'D', 'G', 'J']) {
    const list: Subject[] = NODE_DEFS.filter((d) => d.skill !== 'fishing' && LAND_OF_ZONE[d.tier] === land).flatMap((def) =>
      [2, 0].map((charges): Subject => ({ id: `${def.id}${charges ? '' : '.spent'}`, label: charges ? def.id : 'spent', ...room(def.skill === 'logging'), put: (x, y) => put('nodes', { idx: idx++, def, x: x - 0.5, y: y - 0.9, charges, max: 3, respawnAt: 0 }) })),
    );
    for (const kind of DECOR[land]) list.push({ id: `${kind}@${land}`, label: kind, ...room(/tree|pine|beacon/.test(kind)), put: (x, y) => putDecor(kind, x - 0.5, y - 0.9) });
    all.push(...(await figures(land, list.sort((a, b) => b.h - a.h))));
    // (on their own: some burn at night and would light the others)
    places.push(...(await figures(land, PLACES[land].map((id): Subject => ({ id, label: id, w: 3, h: 3.4, put: (x, y) => (put('places', { id, x: x - 0.5, y: y - 0.95 }), putDecor(placeDef({ id })!.kind, x - 0.5, y - 0.95)) })))));
  }
  const HIGH = 1.8 * 16 * ZOOM, tall = all.filter((s) => s.day.h > HIGH), low = all.filter((s) => s.day.h <= HIGH), v = is3d() ? '3d' : '2d';
  const findings = [...alike(all.filter((s) => !s.id.includes('spent')), 'nature'), ...strays(all, 'nature')];
  return { sheets: [...sheetsOf(`trees-${v}`, 'Trees, on their own ground', tall, 8), ...sheetsOf(`places-${v}`, 'Places one may come upon', places, 6), ...sheetsOf(`plants-${v}`, 'What is gathered and what lies about', low, 10)], findings };
}

// ------------------------------------------------------------- the town's buildings

interface Site {
  id: string;
  label: string;
  /** The middle of its south wall, its width and depth, and how high it reaches on the screen, in tiles. */
  x: number;
  y: number;
  w: number;
  d: number;
  up: number;
}
export async function buildings(): Promise<FamilyOut> {
  const T = town(), r = R(), zoom = 2.5, px = 16 * zoom, FRONT = 1.2, SIDE = 0.6;
  const shots: Shown[] = [];
  const left: Site[] = T.plan.plots.map((p: any) => ({ id: p.id, label: `${p.id} (${p.type})`, x: T.x + p.rect[0] + p.rect[2] / 2, y: T.y + p.rect[1] + p.rect[3], w: p.rect[2], d: p.rect[3], up: 1.2 + 1.4 * p.storeys }));
  stageOn();
  R().residents.on = false;
  const VW = r.canvas.width / px - 3, VH = r.canvas.height / px - 1;
  // plots near each other share a frame
  while (left.length) {
    left.sort((a, b) => a.y - a.d - a.up - (b.y - b.d - b.up) || a.x - b.x);
    const f = left[0], cx = f.x - f.w / 2 - SIDE - 0.2 + VW / 2, cy = f.y - f.d - f.up - 0.2 + VH / 2;
    const fits = (q: Site) => q.x - q.w / 2 - SIDE >= cx - VW / 2 && q.x + q.w / 2 + SIDE <= cx + VW / 2 && q.y - q.d - q.up >= cy - VH / 2 && q.y + FRONT <= cy + VH / 2;
    const here = left.filter(fits);
    if (!here.length) here.push(f);
    light('day');
    await lookAt(cx, cy, zoom);
    rewind();
    run(3);
    const boxes = () => {
      const from = grab();
      return here.map((q) => {
        const [sx, sy] = r.worldToScreen(q.x, q.y), w = Math.round((q.w + SIDE * 2) * px), h = Math.round((q.d + q.up + FRONT) * px);
        return pic(cut(from, sx - w / 2, sy + FRONT * px - h, w, h));
      });
    };
    const day = boxes();
    light('night');
    run(2);
    const night = boxes();
    here.forEach((q, i) => {
      const { w, h } = day[i], mask = new Uint8Array(w * h), lab = toLab(day[i]);
      // (its own pixels, near enough: the plot and what stands over it, without the street)
      for (let y = Math.round(0.8 * px); y < h - FRONT * px; y++) for (let x = Math.round(SIDE * px); x < w - SIDE * px; x++) mask[y * w + x] = 1;
      shots.push({ id: q.id, label: q.label, day: day[i], night: night[i], mask, read: { flat: flatShare(day[i], mask, 8, lab), nightFlat: flatShare(night[i], mask, 8) }, sign: signOf(day[i], mask, lab) });
      left.splice(left.indexOf(q), 1);
    });
  }
  shots.sort((a, b) => b.day.h - a.day.h || a.id.localeCompare(b.id));
  const v = is3d() ? '3d' : '2d';
  const cells = (night: boolean): Cell[] => shots.map((s) => ({ id: s.id, label: s.label, pic: night ? s.night : s.day, read: (night ? { nightFlat: s.read.nightFlat } : { flat: s.read.flat }) as Record<string, number> }));
  return {
    sheets: [...sheet(`buildings-${v}-day`, 'Every building of the starting town · day', cells(false), 7, 0.6), ...sheet(`buildings-${v}-night`, 'Every building of the starting town · night', cells(true), 7, 0.6)],
    // (no twins looked for: on whole boxes the measure called a green roof and a brown one the same)
    findings: [],
  };
}

// ------------------------------------------------------------- the lands, and the hours

const whole = (from: HTMLCanvasElement) => pic(cut(from, 0, 0, from.width, from.height));

/** The ground and the water of every land, as one walks it: no creature, nobody. */
export async function lands(): Promise<FamilyOut> {
  stageOff();
  plates(false);
  people(false);
  const day: Cell[] = [], night: Cell[] = [], water: Cell[] = [], stones: Cell[] = [], reeds: Cell[] = [], woods: Cell[] = [], found: Cell[] = [], afar: Cell[] = [];
  const view = async (id: string, label: string, x: number, y: number, into: Cell[], l: Light, zoom = 2.5, timed = false, season = 0) => {
    light(l, season);
    await lookAt(x, y, zoom);
    if (season) await weatherIn();
    G().monsters = [];
    rewind();
    run(4);
    const p = whole(grab()), c: Record<string, number> = timed ? cost() : {};
    into.push({ id: `${id}.${l}${season ? `.${SEASONS[season]}` : ''}`, label: `${label} · ${l}${season ? `, ${SEASONS[season]}` : ''}${timed ? ` · ${c.ms.toFixed(1)} ms${c.calls ? ` · ${c.calls} calls · ${Math.round(c.triangles / 1000)}k triangles` : ''}` : ''}`, pic: p, read: { flat: flatShare(p, null), ...c } });
  };
  /** What one gathers, set in the middle of the view and at its side, to be told from the wild's own at every hour. */
  const gather = (ids: string[], x: number, y: number) => among([[-2.5, -1], [2.5, -1.5], [1, 2], [-8, 0], [8, 1]].map(([dx, dy], i) => ({ idx: 9700 + i, def: NODE_DEF[ids[i % ids.length]], x: Math.floor(x + dx), y: Math.floor(y + dy), charges: 2, max: 3, respawnAt: 0 })));
  for (const r of REALM2_REGIONS) {
    // (off the clearing, where the land has its trees and stones)
    const [x, y] = clearing(r.id), s = SPOTS[r.id].shore;
    await view(r.id, `${r.id} ${r.name}`, x + 14, y + 6, day, 'day');
    if (is3d()) await view(r.id, `${r.id} ${r.name}`, x + 14, y + 6, night, 'night');
    // (where boulders lie thick: as near as one plays, then from afar for what they cost)
    if ('GHJK'.includes(r.id)) {
      const at = x + (r.id === 'H' ? 20 : r.id === 'J' ? 6 : 14);
      for (const l of ['day', 'dusk'] as const) await view(`${r.id}.stones`, `${r.id} ${r.name}`, at, y + 8, stones, l, 4, true);
      gather(['rock_iron', 'rock_copper', 'rock_cobalt'], at, y + 8);
      for (const l of ['day', 'dusk', 'night'] as const) await view(`${r.id}.ore`, `${r.id} ores among them`, at, y + 8, found, l, 4);
      among([]);
      await view(`${r.id}.stones.afar`, `${r.id} from afar`, at, y + 8, afar, 'day', 1.25, true);
    }
    // (and reeds, the same)
    if ('BD'.includes(r.id)) {
      for (const l of ['day', 'dusk'] as const) await view(`${r.id}.reeds`, `${r.id} ${r.name}`, x + 14, y + 6, reeds, l, 4, true);
      await view(`${r.id}.reeds.afar`, `${r.id} from afar`, x + 14, y + 6, afar, 'day', 1.25, true);
    }
    // (and a wood)
    if ('AE'.includes(r.id)) {
      for (const season of r.id === 'A' ? [0, 3] : [0]) for (const l of ['day', 'dusk', 'night'] as const) await view(`${r.id}.wood`, `${r.id} ${r.name}`, x + 20, y + 8, woods, l, 4, true, season);
      gather(['tree_oak', 'tree_pine', 'tree_ash'], x + 20, y + 8);
      for (const l of ['day', 'dusk', 'night'] as const) await view(`${r.id}.fell`, `${r.id} trees to fell among them`, x + 20, y + 8, found, l, 4);
      among([]);
      // (the snow gone again: it would be in the next one's frame time)
      light('day');
      await weatherIn();
      await view(`${r.id}.wood.afar`, `${r.id} from afar`, x + 14, y + 6, afar, 'day', 1.25, true);
    }
    if (s) await view(`${r.id}.water`, `${r.id} water`, s[0], s[1], water, 'day');
  }
  const v = is3d() ? '3d' : '2d', sheets = [...sheet(`lands-${v}-day`, 'Every land, as one walks it · day', day, 3, 0.45)];
  if (night.length) sheets.push(...sheet(`lands-${v}-night`, 'Every land · night', night, 3, 0.45));
  sheets.push(...sheet(`stones-${v}`, 'Where boulders lie thick', stones, 2, 0.7), ...sheet(`reeds-${v}`, 'Where reeds stand thick', reeds, 2, 0.7), ...sheet(`woods-${v}`, 'Where trees stand thick', woods, 3, 0.7), ...sheet(`crowds-afar-${v}`, 'Where trees, reeds and boulders are many, from afar', afar, 2, 0.7));
  sheets.push(...sheet(`gather-${v}`, 'What one gathers among the wild', found, 3, 0.7));
  sheets.push(...sheet(`water-${v}`, 'Water and its edge', water, 3, 0.45));
  return { sheets, findings: [] };
}

/** The town and a wood at every hour and in the weathers, as the player has them, and what a frame of each costs. */
export async function scenes(): Promise<FamilyOut> {
  stageOff();
  plates(true);
  people(true);
  R().residents.on = true;
  const T = town(), [ax, ay] = T.plan.arrive, wood = clearing('A'), cells: Cell[] = [], v = is3d() ? '3d' : '2d';
  const spots: [string, number, number, number][] = [['square', T.x + ax + 0.5, T.y + ay + 0.5, 2.5], ['town from afar', T.x + ax + 0.5, T.y + ay + 0.5, 1.25], ['wood', wood[0] + 14, wood[1] + 6, 2.5]];
  const states: [string, Light, number][] = is3d() ? [['day', 'day', 0], ['dawn', 'dawn', 0], ['dusk', 'dusk', 0], ['night', 'night', 0], ['rain', 'day', 2], ['snow', 'day', 3]] : [['day', 'day', 0], ['night', 'night', 0], ['rain', 'day', 2]];
  for (const [state, l, season] of states)
    for (const [where, x, y, zoom] of spots) {
      light(l, season);
      await lookAt(x, y, zoom);
      await weatherIn();
      G().monsters = [];
      rewind();
      run(6);
      const p = whole(grab()), lab = toLab(p), read = { flat: flatShare(p, null, 12, lab), bright: lab.reduce((t, l, i) => (i % 3 ? t : t + l), 0) / (lab.length / 3), ...cost() } as Record<string, number>;
      cells.push({ id: `${where}.${state}`, label: `${where} · ${state} · ${read.ms.toFixed(1)} ms${read.calls ? ` · light ${Math.round(read.bright)} · ${read.calls} calls · ${Math.round(read.triangles / 1000)}k triangles` : ''}`, pic: p, read });
    }
  light('day');
  // the hours in their order: no hour darker than the night
  const findings = cells.flatMap((c): Finding[] => {
    const [where, state] = c.id.split('.'), night = cells.find((n) => n.id === `${where}.night`)!.read!;
    return (state === 'dusk' || state === 'dawn') && c.read!.bright < night.bright ? [{ kind: 'scenes: darker than the night', what: c.id, value: c.read!.bright / night.bright }] : [];
  });
  return { sheets: sheet(`scenes-${v}`, 'The town and a wood: hours and weathers', cells, 3, 0.45), findings };
}
// ------------------------------------------------------------- the edges of the day

const drop = (id: string, entry: Record<string, unknown> | null, gold = 0): Subject => ({ id, label: id, w: 1.5, h: 2.1, put: (x, y) => void G().loot.push({ id: 1, x, y: y - 0.2, entry, gold, expires: Infinity }) });
/** What one must find at a glance in a land: its beasts, people, drops and what is gathered there. */
function sought(land: string): Subject[] {
  const tier = LAND_OF_ZONE.lastIndexOf(land), at = (id: string) => OUTFITS.findIndex((o) => o.name === id);
  const beasts = [...MONSTERS, ...REALM2_MONSTERS].filter((m) => (m.region ?? LAND_OF_ZONE[m.zone]) === land && (m.size ?? 1) <= 1.2).slice(0, 5);
  const plants = NODE_DEFS.filter((d) => ['mining', 'herbalism', 'foraging'].includes(d.skill) && LAND_OF_ZONE[d.tier] === land).slice(0, 2);
  return [
    ...beasts.map((d, i): Subject => ({ id: d.id, label: d.id, w: 1.95, h: 2.1, put: putMonster(d, 'idle', 100 + i) })),
    ...['newcomer', 'leather 2'].map((o): Subject => ({ id: o, label: o, w: 1.7, h: 2.1, put: putAdventurer(OUTFITS[at(o)], at(o), 'idle') })),
    drop('ore', { kind: 'mat', id: MATERIALS.find((m) => m.id.startsWith('ore_') && m.tier === tier)!.id, qty: 1 }),
    drop('boots', { kind: 'item', item: makeItem(new RNG(5), 'boots', 1, 10, 0) }),
    ...plants.map((def, i): Subject => ({ id: def.id, label: def.id, w: 1.6, h: 2.1, put: (x, y) => put('nodes', { idx: 9500 + i, def, x: x - 0.5, y: y - 0.9, charges: 2, max: 3, respawnAt: 0 }) })),
  ];
}
const LANDS4 = ['A', 'D', 'G', 'J'];
const SEASONS = ['first season', 'second', 'rain', 'frost'];
/** A row an hour: the same figures on the same spot, each read against the ground of that hour. */
async function through(land: string, hours: readonly Light[], season = 0): Promise<Cell[]> {
  const stood = await stand(land, sought(land), hours, ZOOM, season), tag = season ? `.${SEASONS[season]}` : '';
  return hours.flatMap((l, h) =>
    stood.map(({ s, pics, mask }, i): Cell => {
      const d = readability(pics[h], mask);
      return { id: `${s.id}@${land}.${l}${tag}`, label: `${i ? s.label : `${l}${tag}: ${s.label}`}  e${d.edge.toFixed(0)} l${(100 * d.lost).toFixed(0)}`, pic: pics[h], read: { hourEdge: d.edge, hourLost: d.lost } };
    }),
  );
}
/** Dawn and dusk step by step, between a noon and a night: who and what stands out, and what each hour looks like. */
export async function hours(): Promise<FamilyOut> {
  const v = is3d() ? '3d' : '2d', sheets: SheetOut[] = [], findings: Finding[] = [], wide: Cell[] = [];
  stageOn();
  const across = sought('A').length;
  for (const land of LANDS4) {
    const cells = await through(land, HOURS);
    sheets.push(...sheet(`hours-${land}-${v}`, `Land ${land}, hour by hour (e: difference across the outline, l: % of it lost)`, cells, cells.length / HOURS.length));
  }
  const seasons: Cell[] = [];
  for (const season of [1, 2, 3]) seasons.push(...(await through('A', ['dawn', 'dusk'], season)));
  sheets.push(...sheet(`hours-seasons-${v}`, 'Dawn and dusk in the other seasons', seasons, across));
  for (const c of [...sheets.flatMap((s) => s.cells)]) if (!/\.(day|night)$/.test(c.id) && c.read.hourLost > 0.4) findings.push({ kind: 'hours: melts into the ground', what: c.id, value: c.read.hourLost });
  // the land itself, as one walks it
  stageOff();
  plates(false);
  people(false);
  const view = async (land: string, l: Light, season = 0) => {
    const [x, y] = clearing(land);
    light(l, season);
    await lookAt(x + 14, y + 6, 2.5);
    if (season) await weatherIn();
    G().monsters = [];
    rewind();
    run(4);
    const p = whole(grab()), m = moodOf(toLab(p)), id = `${land}.${l}${season ? `.${SEASONS[season]}` : ''}`;
    wide.push({ id, label: `${id} · light ${m.bright.toFixed(0)} · warm ${m.warm.toFixed(1)} · hues ${m.hues.toFixed(1)}`, pic: p, read: { ...m } });
  };
  for (const land of LANDS4) for (const l of ['dawn', 'day', 'dusk', 'sunrise', 'sunset', 'last light'] as const) await view(land, l);
  for (const season of [1, 2, 3]) for (const l of ['dawn', 'dusk'] as const) await view('A', l, season);
  light('day');
  sheets.push(...sheet(`hours-lands-${v}`, 'The lands at the edges of the day', wide, 3, 0.4));
  return { sheets, findings };
}

/** What a frame costs here: the middle of twenty, the graphics card waited for each time. */
function cost(): Record<string, number> {
  const r = R(), t = r.three, ms: number[] = [], px = new Uint8Array(4), gl = t?.gl.getContext();
  for (let i = 0; i < 20; i++) {
    const at = performance.now();
    r.render(1 / 60);
    if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    else r.ctx.getImageData(0, 0, 1, 1);
    ms.push(performance.now() - at);
  }
  ms.sort((a, b) => a - b);
  const s = t?.stats();
  return s ? { ms: ms[10], calls: s.calls, triangles: s.triangles } : { ms: ms[10] };
}

export const FAMILIES: Record<string, () => Promise<FamilyOut>> = { creatures, characters, nature, buildings, lands, scenes, hours, motion };

/** Every icon a bag can hold, as the page writes it. */
export const icons = () => [...BASES.map((b) => ({ id: b.id, html: b.icon })), ...MATERIALS.map((m) => ({ id: m.id, html: matIcon(m.id) }))];
