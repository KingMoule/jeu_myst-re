/**
 * Play data for balancing (owner request, 2026-12-15): what the player and the simulated adventurers actually do, kept
 * in the save (`GameState.tele`, optional, made on first use) and sent with a bug report or a play-data report (the
 * report opens a GitHub issue; `scripts/report.ts` decodes it). Nothing leaves the browser on its own.
 *
 * Counters only: no rolls, no effect on play. The hooks are one-liners in game.ts / sim.ts; `teleTick` classifies the
 * player's time every update and samples the adventurers' tasks every SAMPLE seconds. `scripts/simhash.ts` leaves
 * `tele` out of its fingerprint, so a hash still says whether behaviour changed.
 */
import { mine } from './actor';
import type { Game, Monster } from './game';
import type { AgentState, GameState } from './state';
import { levelForXp, SKILLS, type SkillId } from '../data/skills';
import { MAT } from '../data/items';
import { ZONES } from '../data/monsters';

/** Counter maps: id → number. */
export type Tally = Record<string, number>;

/** The player's progress at one moment of play (every SNAP_EVERY seconds played). */
export interface TeleSnap {
  /** seconds played */
  t: number;
  /** level per skill (combat first, in SKILLS order) */
  lv: number[];
  gold: number;
  hp: number;
  dmg: number;
  armor: number;
  /** average item level and rarity sum of the worn gear */
  ilvl: number;
  rar: number;
  kills: number;
  deaths: number;
}

/** The realm at one moment (every REALM_EVERY world seconds, live or caught up). */
export interface RealmSnap {
  /** world seconds */
  t: number;
  agents: number;
  online: number;
  /** median and 90th-percentile combat level, total level median */
  cMed: number;
  c90: number;
  tMed: number;
  /** gold held: median, 90th percentile, total */
  gMed: number;
  g90: number;
  gSum: number;
  /** economy ledger totals so far (in, out) */
  inSum: number;
  outSum: number;
}

export interface TeleSave {
  v: 1;
  /** real ms when recording began (stamped by the page boot, 0 until then: game logic never reads the clock) */
  since: number;
  /** page loads */
  sessions: number;
  /** offline seconds caught up while away */
  away: number;
  p: {
    /** seconds by activity: fight, gather:<skill>, craft, station, walk, idle, delve, snare, dead... */
    time: Tally;
    /** seconds by zone name */
    zone: Tally;
    /** xp gained by skill */
    xp: Tally;
    /** gold received by reason */
    gold: Tally;
    /** kills by monster id; with the summed (monster − player combat level) and seconds from first blow to death */
    kills: Tally;
    killLv: Tally;
    killSec: Tally;
    /** damage dealt by monster id, and by source (basic / ability id) */
    dmgOut: Tally;
    dmgBy: Tally;
    crits: number;
    hits: number;
    /** damage taken and deaths by what dealt it */
    dmgIn: Tally;
    deaths: Tally;
    /** abilities used, draughts drunk */
    uses: Tally;
    crafts: Tally;
    gathers: Tally;
    /** items picked up by rarity (index = rarity) */
    loot: number[];
    snaps: TeleSnap[];
  };
  /** the simulated adventurers */
  b: {
    /** adventurer-seconds by task kind (sampled) */
    time: Tally;
    kills: Tally;
    deaths: Tally;
    xp: Tally;
    crafts: Tally;
    snaps: RealmSnap[];
  };
  /** the last script errors (message, first stack line) */
  errors: { t: number; v: string; m: string; at: string }[];
}

export const SNAP_EVERY = 600;
export const SNAPS_MAX = 160;
export const REALM_EVERY = 3600;
export const SAMPLE = 10;
export const ERRORS_MAX = 20;

export function newTele(now = 0): TeleSave {
  return {
    v: 1,
    since: now,
    sessions: 0,
    away: 0,
    p: { time: {}, zone: {}, xp: {}, gold: {}, kills: {}, killLv: {}, killSec: {}, dmgOut: {}, dmgBy: {}, crits: 0, hits: 0, dmgIn: {}, deaths: {}, uses: {}, crafts: {}, gathers: {}, loot: [], snaps: [] },
    b: { time: {}, kills: {}, deaths: {}, xp: {}, crafts: {}, snaps: [] },
    errors: [],
  };
}

/** The save's play data, made on first use (old saves have none). */
export function tele(s: Pick<GameState, 'tele'>): TeleSave {
  // no wall clock here: two games from one save stay identical (main.ts stamps `since` on the first page load)
  // a damaged or hand-edited save (tele present but wrong shape) starts afresh rather than crashing every update
  const t = s.tele;
  if (!t || !t.p || !t.b || !Array.isArray(t.errors) || !Array.isArray(t.p.snaps) || !Array.isArray(t.b.snaps)) s.tele = newTele();
  return s.tele!;
}

/** S3.4a: the acting player's own play data (solo: the save's). The adventurers' (`b`), errors and time away are the realm's. */
const mineP = (g: Game) => tele(mine(g)).p;

const add = (t: Tally, k: string, v = 1) => {
  if (Number.isFinite(v)) t[k] = (t[k] ?? 0) + v;
};

// ------------------------------------------------------------------ the player

/** What the player is doing this update, for the time split. */
export function activityOf(g: Game): string {
  if (g.p.hp <= 0) return 'dead';
  if (g.delve) return 'delve';
  const a = g.action;
  if (a) {
    if (a.type === 'gather') return 'gather:' + a.node.def.skill;
    if (a.type === 'attack') return 'fight';
    if (a.type === 'craft') return 'craft';
    if (a.type === 'station') return g.openStation ? 'station' : 'walk';
    if (a.type === 'snare') return 'snare';
    return a.type;
  }
  if (g.now - g.lastHurt < 4) return 'fight';
  if (g.openStation) return 'station';
  return g.moving || g.path.length ? 'walk' : 'idle';
}

/** Per update: the player's time by activity and zone, a progress snapshot now and then, the adventurers sampled. */
export function teleTick(g: Game, dt: number) {
  g.eachPlayer(() => telePlayer(g, dt));
  sampleAgents(g, tele(g.s), false);
}

/** The acting player's half of teleTick. */
function telePlayer(g: Game, dt: number) {
  const T = tele(mine(g));
  add(T.p.time, activityOf(g), dt);
  const z = g.delve ? 'Hollow Stair' : ZONES[g.world.zoneAt(Math.floor(g.p.x), Math.floor(g.p.y))]?.name ?? '?';
  add(T.p.zone, z, dt);
  const played = g.p.stats.playSeconds;
  const last = T.p.snaps[T.p.snaps.length - 1];
  if (!last || played - last.t >= SNAP_EVERY) snapPlayer(g, T);
}

export function snapPlayer(g: Game, T = tele(mine(g))) {
  const eq = Object.values(g.p.equip).filter((it): it is NonNullable<typeof it> => !!it);
  const snaps = T.p.snaps;
  snaps.push({
    t: Math.round(g.p.stats.playSeconds),
    lv: SKILLS.map((k) => g.level(k.id)),
    gold: Math.round(g.p.gold),
    hp: Math.round(g.stats.maxHp),
    dmg: Math.round(g.stats.dmg * 10) / 10,
    armor: Math.round(g.stats.armor),
    ilvl: eq.length ? Math.round((eq.reduce((a, it) => a + it.ilvl, 0) / eq.length) * 10) / 10 : 0,
    rar: eq.reduce((a, it) => a + it.rarity, 0),
    kills: g.p.stats.kills,
    deaths: g.p.stats.deaths,
  });
  thin(snaps);
}

/** Keep at most SNAPS_MAX snapshots: when full, every other one of the older half goes (the curve keeps its shape). */
export function thin<T>(snaps: T[]) {
  if (snaps.length <= SNAPS_MAX) return;
  const half = Math.floor(snaps.length / 2);
  const kept = snaps.slice(0, half).filter((_, i) => i % 2 === 0);
  snaps.splice(0, half, ...kept);
}

/** The player's blow landed: `taken` health off monster `m`. */
export function teleHit(g: Game, m: Monster, taken: number, crit: boolean) {
  const T = mineP(g);
  add(T.dmgOut, m.def.id, taken);
  add(T.dmgBy, g.teleSrc, taken);
  T.hits++;
  if (crit) T.crits++;
  m.teleAt ??= g.now;
}

/** A monster the player is credited with died. */
export function teleKill(g: Game, m: Monster) {
  const T = mineP(g);
  const id = m.def.id + (m.elite ? '*' : '') + (m.boss ? '!' : '');
  add(T.kills, id);
  add(T.killLv, id, m.level - g.level('combat'));
  add(T.killSec, id, g.now - (m.teleAt ?? g.now));
}

// ------------------------------------------------------------------ the adventurers

/** Every SAMPLE world seconds: what the online adventurers are busy with (adventurer-seconds by task kind). */
export function sampleAgents(g: Game, T: TeleSave, force: boolean) {
  const at = g.teleSample;
  if (!force && g.now - at < SAMPLE) return;
  // a caught-up stretch counts as one sample of at most a minute: the task split, not its total, is what matters
  const span = Math.min(SAMPLE * 6, at ? g.now - at : SAMPLE);
  g.teleSample = g.now;
  for (const a of g.s.agents) if (a.online) add(T.b.time, a.task?.kind ?? 'idle', span);
  const lastR = T.b.snaps[T.b.snaps.length - 1];
  if (!lastR || g.now - lastR.t >= REALM_EVERY) snapRealm(g.s, T);
}

const pct = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const a = xs.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(q * a.length))];
};
const totalLevel = (a: AgentState) => SKILLS.reduce((n, k) => n + (k.id === 'kilncraft' && !(a.xp.kilncraft > 0) ? 0 : levelForXp(a.xp[k.id] ?? 0)), 0);

export function snapRealm(s: GameState, T = tele(s)) {
  const A = s.agents;
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
  T.b.snaps.push({
    t: Math.round(s.time),
    agents: A.length,
    online: A.filter((a) => a.online).length,
    cMed: pct(A.map((a) => levelForXp(a.xp.combat)), 0.5),
    c90: pct(A.map((a) => levelForXp(a.xp.combat)), 0.9),
    tMed: pct(A.map(totalLevel), 0.5),
    gMed: Math.round(pct(A.map((a) => a.gold), 0.5)),
    g90: Math.round(pct(A.map((a) => a.gold), 0.9)),
    gSum: Math.round(A.reduce((n, a) => n + a.gold, 0)),
    inSum: Math.round(sum(s.ledger.goldIn)),
    outSum: Math.round(sum(s.ledger.goldOut)),
  });
  thin(T.b.snaps);
}

export const teleAgentKill = (s: GameState, mob: string) => add(tele(s).b.kills, mob);
export const teleAgentDeath = (s: GameState, by: string) => add(tele(s).b.deaths, by);
export const teleAgentXp = (s: GameState, skill: SkillId, v: number) => add(tele(s).b.xp, skill, v);
export const teleAgentCraft = (s: GameState, id: string) => add(tele(s).b.crafts, id);

// ------------------------------------------------------------------ the rest of the player hooks

export const teleXp = (g: Game, skill: SkillId, v: number) => add(mineP(g).xp, skill, v);
export const teleGold = (g: Game, reason: string, v: number) => v > 0 && add(mineP(g).gold, reason || '?', v);
export const teleHurt = (g: Game, src: string, v: number) => add(mineP(g).dmgIn, src || '?', v);
export const teleDeath = (g: Game, src: string) => add(mineP(g).deaths, src || '?');
export const teleUse = (g: Game, what: string) => add(mineP(g).uses, what);
export const teleCraft = (g: Game, id: string) => add(mineP(g).crafts, id);
export const teleGather = (g: Game, node: string, q: number) => add(mineP(g).gathers, node, q);
export function teleLoot(g: Game, rarity: number) {
  const L = mineP(g).loot;
  while (L.length <= rarity) L.push(0);
  L[rarity]++;
}

/** A script error (kept in the save, so a report after a reload still has it). */
export function teleError(s: GameState, version: string, err: unknown) {
  const e = err as { message?: string; stack?: string };
  const m = String(e?.message ?? err).slice(0, 200);
  const at = (String(e?.stack ?? '').split('\n').find((l) => /\.(ts|js)/.test(l)) ?? '').trim().slice(0, 200);
  const E = tele(s).errors;
  const same = E.find((x) => x.m === m && x.at === at);
  if (same) return void (same.t = Date.now());
  E.push({ t: Date.now(), v: version, m, at });
  if (E.length > ERRORS_MAX) E.shift();
}

// ------------------------------------------------------------------ the report

/** Market goods most traded so far: average price vs base value (the economy at a glance). */
function marketDigest(s: GameState) {
  const rows: [string, number, number, number][] = [];
  for (const [id, h] of Object.entries(s.market.history)) {
    if (!h?.length) continue;
    let q = 0;
    let v = 0;
    for (const t of h) ((q += t.q), (v += t.p * t.q));
    rows.push([id, q, Math.round((v / Math.max(1, q)) * 10) / 10, MAT[id]?.baseValue ?? 0]);
  }
  return rows.sort((a, b) => b[1] - a[1]).slice(0, 60);
}

/** Everything a report carries: the player now, the play data, the realm now. Plain JSON. */
export function buildReport(g: Game, version: string, extra: Record<string, unknown> = {}) {
  const s = g.s;
  const p = g.p;
  const T = tele(s);
  const gear = Object.entries(p.equip)
    .filter(([, it]) => !!it)
    .map(([slot, it]) => [slot, it!.base, it!.rarity, it!.ilvl, it!.uniqueId ?? it!.setId ?? '', it!.affixes.map((a) => `${a.stat}:${Math.round(a.value * 10) / 10}`).join(' '), it!.dur ?? -1]);
  return {
    app: 'hollowmarch',
    v: version,
    at: Date.now(),
    ...extra,
    player: {
      name: p.name,
      lv: Object.fromEntries(SKILLS.map((k) => [k.id, g.level(k.id)])),
      gold: Math.round(p.gold),
      stats: { ...g.stats, powers: undefined },
      count: p.stats,
      gear,
      x: Math.round(p.x),
      y: Math.round(p.y),
      zone: ZONES[g.world.zoneAt(Math.floor(p.x), Math.floor(p.y))]?.name,
    },
    tele: compactTele(T),
    realm: {
      time: Math.round(s.time),
      ledgerIn: s.ledger.goldIn,
      ledgerOut: s.ledger.goldOut,
      market: marketDigest(s),
      taxes: Math.round(s.market.taxCollected),
    },
  };
}

/** At most `n` of `xs`, evenly spread, the last one kept. */
export function spread<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(xs[Math.round((i * (xs.length - 1)) / (n - 1))]);
  return out;
}

/** A tally for the report: whole numbers (one decimal under 10), the `n` largest entries. */
export function compactTally(t: Tally, n = 60): Tally {
  return Object.fromEntries(
    Object.entries(t)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .slice(0, n)
      .map(([k, v]) => [k, Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v)]),
  );
}

/** The play data as the report carries it: rounded tallies, at most 60 snapshots each as columns + rows. */
export function compactTele(T: TeleSave) {
  const tallies = <O extends object>(o: O) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v && typeof v === 'object' && !Array.isArray(v) ? compactTally(v as Tally) : v]));
  return {
    ...T,
    away: Math.round(T.away),
    p: { ...tallies(T.p), snaps: columns(spread(T.p.snaps, 60)) },
    b: { ...tallies(T.b), snaps: columns(spread(T.b.snaps, 48)) },
  };
}

/** Objects with the same keys as `{ k: keys, rows: values[] }`. */
export function columns<T extends object>(xs: T[]): { k: string[]; rows: unknown[][] } {
  const k = xs.length ? Object.keys(xs[0]) : [];
  return { k, rows: xs.map((x) => k.map((key) => (x as Record<string, unknown>)[key])) };
}

/** Tag in front of the encoded report, so a decoder can find it in an issue body. */
export const REPORT_TAG = 'HMR1:';

/** gzip + base64 of the report (browsers with CompressionStream); plain base64 JSON after 'HMR0:' otherwise. */
export async function encodeReport(report: unknown): Promise<string> {
  const json = JSON.stringify(report);
  const bytes = new TextEncoder().encode(json);
  if (typeof CompressionStream === 'undefined') return 'HMR0:' + b64(bytes);
  const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  const out = new Uint8Array(await new Response(cs).arrayBuffer());
  return REPORT_TAG + b64(out);
}

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** An offline stretch was caught up: the time away, and a sample of what the adventurers are doing now. */
export function teleCaughtUp(g: Game, seconds: number) {
  const T = tele(g.s);
  T.away += Math.max(0, seconds);
  sampleAgents(g, T, true);
}
