// What a new character hears of their own doing in their first minutes, counted without a speaker or a browser: a headless
// session (six logs, three fights, five fish and their cooking, herbs, twenty ore and their smelting, eight fights) in the
// solo game or the realm, each cue as the page's throttle lets it through, and the strokes of the player's own tool from
// the page's own code on a silent context. Prints seconds of each activity, tool swings seen, cues and repeats a minute.
//   bash scripts/slot.sh npx --no-install vite-node scripts/soundsession.ts <solo|realm> [seed]
// (how loud each one is: scripts/soundcheck.mjs)
import { newFieldEar, ownStrokeOf, scanField } from '../src/audio/field';
import { FieldSound } from '../src/audio/fieldsound';
import { honourOf, Throttle } from '../src/audio/sfx';
import type { Out } from '../src/audio/synth';
import { Game } from '../src/game/game';
import { GOAL_TARGETS, findTarget } from '../src/game/goalmarker';
import { countMat } from '../src/game/inventory';
import { markerSpots } from '../src/game/places';
import { BigWorld } from '../src/game/realm/bigworld';
import { startFolk } from '../src/game/realm/folk';
import { RealmGameWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmPlan } from '../src/game/realm/plan';
import { newGame } from '../src/game/save';

const realm = process.argv[2] === 'realm';
const SEED = Number(process.argv[3] ?? 7);
const DT = 0.1;

function start(): Game {
  if (!realm) return new Game(newGame('Probe', SEED), SEED);
  const cfg = harnessRealm();
  const big = new BigWorld(new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion }), cfg);
  const g = new Game(harnessState('Probe', SEED), SEED, cfg, new RealmGameWorld(big));
  g.wallClock = () => 1_800_000_000_000;
  startFolk(g, 60);
  return g;
}

/** An AudioContext that makes no sound and only keeps the time. */
function silent() {
  const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect: (to: unknown) => to, disconnect() {}, start() {}, stop() {}, gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param() });
  const ctx = {
    currentTime: 0, sampleRate: 4000, createGain: node, createBiquadFilter: node, createStereoPanner: node, createOscillator: node, createBufferSource: node,
    createBuffer: (_: number, len: number, sr: number) => ({ duration: len / sr, getChannelData: () => new Float32Array(len) }),
  };
  return { ctx, out: { ctx, master: node() } as unknown as Out };
}

const g = start();
for (let i = 0; i < 200; i++) g.update(DT);
const { ctx, out } = silent();
const field = new FieldSound();
const ear = newFieldEar();
const gaps = new Throttle();
let now = 0;
let stage = '';
let reaped = -9;
let beat = -1;
const heard: { t: number; k: string; s: string }[] = [];
const seconds: Record<string, number> = {};
const swings: Record<string, number> = {};
const lasted: Record<string, number> = {};
const add = (r: Record<string, number>, k: string, n = 1) => (r[k] = (r[k] ?? 0) + n);

const cue = (k: string, arg?: unknown) => {
  if (!gaps.allow(k, now)) return;
  if (k === 'gather' || k === 'craft') reaped = now;
  heard.push({ t: now, k: arg === undefined ? k : `${k}.${arg}`, s: stage });
};
g.on('sfx', (k: string, arg?: unknown) => cue(k, arg));
for (const [event, k] of [['hurt', 'hurt'], ['death', 'death'], ['gold', 'coin']]) g.on(event as never, (() => cue(k)) as never);
g.on('levelup', (_: string, level: number) => cue('levelup', honourOf(level)));

function doing(): string {
  const a = g.action;
  if (g.path.length) return 'walk';
  if (a?.type === 'gather') return a.node.def.skill;
  if (a?.type === 'craft') return `craft:${a.recipe.skill}`;
  return a?.type ?? 'idle';
}
function step() {
  g.update(DT);
  ctx.currentTime = now += DT;
  add(lasted, stage, DT);
  const what = doing();
  add(seconds, what, DT);
  if (ownStrokeOf(now) !== beat) (beat = ownStrokeOf(now)), add(swings, what);
  scanField(g, ear);
  const was = { ...field.played };
  field.update(DT, g, ear, now, 0, out, -9, false, reaped);
  for (const k in field.played) if (k.startsWith('own ') && field.played[k] !== was[k]) heard.push({ t: now, k, s: stage });
}
function until(done: () => boolean, most: number): boolean {
  for (const end = now + most; now < end && !done(); ) {
    step();
    if (g.p.hp < g.stats.maxHp * 0.4) g.quickEat();
  }
  return done();
}

// ------------------------------------------------------------ what a newcomer does
type Goal = keyof typeof GOAL_TARGETS;
const target = (goal: Goal) =>
  findTarget(GOAL_TARGETS[goal], { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: g.world.stations, monsters: g.monsters, spots: markerSpots(g.world) } as never) as { x: number; y: number } | null;
function goTo(goal: Goal) {
  for (let k = 0; k < 12; k++) {
    const t = target(goal);
    if (!t || Math.hypot(t.x - g.p.x, t.y - g.p.y) < 2.5) return t;
    const [x, y] = [Math.floor(t.x), Math.floor(t.y)];
    if (!g.walkTo(x, y)) {
      const by = g.world.approachTile(x, y, g.p.x, g.p.y);
      if (!by || !g.walkTo(by[0], by[1])) return t;
    }
    until(() => !g.path.length, 60);
  }
  return target(goal);
}
function gather(goal: Goal, mat: string, n: number, most = 200) {
  stage = goal;
  const done = () => countMat(g.p.inv, mat) >= n;
  for (const end = now + most; now < end && !done(); ) {
    const t = goTo(goal);
    const node = t && g.world.nodeOn(Math.floor(t.x), Math.floor(t.y));
    if (!node) return console.log(`no place to ${goal}`);
    g.startGather(node);
    until(() => done() || g.action?.type !== 'gather', 60);
    step();
  }
}
function craft(goal: Goal, id: string, n: number) {
  stage = goal;
  goTo(goal);
  g.craftStart(id, n);
  until(() => g.action?.type !== 'craft', 90);
}
function fight(n: number, most = 240) {
  stage = 'fight';
  const from = g.p.stats.kills;
  const far = (m: { x: number; y: number }) => Math.hypot(m.x - g.p.x, m.y - g.p.y);
  for (const end = now + most; now < end && g.p.stats.kills < from + n; ) {
    const [m] = g.monsters.filter((q) => !q.dead && !q.boss && q.level <= 3).sort((a, b) => far(a) - far(b));
    if (!m) {
      until(() => false, 1);
      continue;
    }
    if (far(m) > 14) g.walkTo(Math.floor(m.x), Math.floor(m.y)), until(() => !g.path.length || far(m) < 10, 30);
    g.path = [];
    g.action = { type: 'attack', monster: m };
    until(() => m.dead || !g.action, 40);
  }
}

gather('chop' as Goal, 'log_pine', 6);
fight(3);
gather('fish' as Goal, 'fish_minnow', 5);
craft('cook' as Goal, 'cook_1', 5);
gather('herbs' as Goal, 'herb_dawnpetal', 5);
gather('mine' as Goal, 'ore_copper', 20);
craft('smelt' as Goal, 'smelt_1', 8);
fight(8);

// ------------------------------------------------------------ told
const say = (r: Record<string, number>, digits = 0) => Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(digits)}`).join('  ');
console.log(`${realm ? 'realm' : 'solo'} seed ${SEED}: ${(now / 60).toFixed(1)} min, deaths ${g.p.stats.deaths}`);
console.log(`seconds  ${say(seconds)}`);
console.log(`swings   ${say(swings)}`);
for (const s in lasted) {
  const by: Record<string, number> = {};
  for (const h of heard) if (h.s === s) add(by, h.k);
  console.log(`${s.padEnd(8)} ${lasted[s].toFixed(0)} s  ${Object.entries(by).map(([k, n]) => `${k} ${n} (${((n / lasted[s]) * 60).toFixed(1)}/min)`).join('  ')}`);
}
const all: Record<string, number> = {};
for (const h of heard) add(all, h.k);
console.log(`all      ${say(all)}`);
process.exit(0);
