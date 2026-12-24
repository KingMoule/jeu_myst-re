// Save size by age of the realm: a fresh realm (fixed clock and Math.random, as scripts/simhash.ts) caught up one day at
// a time, with the size of its save (the JSON saveGame writes, raw and packed as stored) and where the characters go.
// Run: npx vite-node scripts/savesize.ts [days=6] [--every 2] [--step 600] [--seed 1216] [--parts] | --spoils
// (--step: the catch-up's coarse step, default 120 s for a day; --seed: a seeded realm, as the tests make them)
import { Game } from '../src/game/game';
import * as save from '../src/game/save';
const { newGame, packSave } = save;
// the JSON saveGame writes (storedJson since the gear rows, saveJson since the save diet, plain JSON.stringify before it)
const saveJson: (s: unknown) => string = (save as any).storedJson ?? (save as any).saveJson ?? JSON.stringify;
let seed = 12345;
const RealDate = Date;
const FIXED = 1797000000000;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(FIXED); }
  static now() { return FIXED; }
};
Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
const days = Number(process.argv[2] ?? 6);
const ei = process.argv.indexOf('--every');
const every = ei >= 0 ? Number(process.argv[ei + 1]) : 1;
const parts = process.argv.includes('--parts');
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : undefined;
};
const step = arg('--step');
const seedArg = arg('--seed');
const k = (n: number) => (n / 1e6).toFixed(2) + ' M';
const len = (v: unknown) => (v === undefined ? 0 : JSON.stringify(v).length);
if (process.argv.includes('--spoils')) {
  // what the record of what fell (src/game/spoils.ts) weighs for a player who has met everything: a long life of kills (300 of a kind, 40 of
  // its elites) and harvests, then the ceiling, every thing at every key
  const { MONSTER, RIFT_BOSSES } = await import('../src/data/monsters');
  const { MAT, BASE, NODE_DEFS } = await import('../src/data/items');
  const { UNIQUE, SET } = await import('../src/data/uniques');
  const { WORLD_BOSS } = await import('../src/data/worldbosses');
  const { ALL_LORES } = await import('../src/data/lore');
  const { applyElite } = await import('../src/game/elites');
  const { noteGot, noteHarvest, noteHaul } = await import('../src/game/spoils');
  const g = new Game(newGame('Size', 1), 1);
  g.checkGoals = () => {};
  const base = packSave(saveJson(g.s)).length;
  const fell = (kind: string, n: number, elite: boolean) => {
    for (let i = 0; i < n; i++) {
      const m = g.spawnLoose(MONSTER[kind], 40, g.p.x, g.p.y);
      if (elite) applyElite(m, ['hardened'], 'X the Stubborn');
      m.contrib.set('player', m.maxHp);
      g.killMonster(m, 'player');
      g.loot = [];
      g.monsters = [];
      g.floaters = [];
    }
  };
  for (const kind of Object.keys(MONSTER)) (fell(kind, 300, !!MONSTER[kind].regional), MONSTER[kind].regional || fell(kind, 40, true));
  for (const b of RIFT_BOSSES)
    for (let i = 0; i < 20; i++) {
      const m = g.spawnBoss(g.p.x, g.p.y, 40, b.name, b.color, b.accent);
      g.s.rift.contrib = { player: 1 };
      g.killMonster(m, 'player');
      g.loot = [];
    }
  const nodes = [...new Set([...NODE_DEFS.map((d) => d.id), ...ALL_LORES.map((l) => l.node)])];
  for (const id of nodes) (noteHarvest(g, id, 1500), ALL_LORES.filter((l) => l.node === id).forEach((l) => noteHaul(g, id, l.curio, 4)), noteHaul(g, id, 'hide', 60));
  for (const id of Object.keys(MAT)) noteGot(g, id, 1234);
  const p = g.p;
  const all = () => `felled ${len(p.felled)} spoils ${len(p.spoils)} got ${len(p.got)}`;
  console.log(`a long life, everything met: ${all()} | packed with the save ${packSave(saveJson(g.s)).length} (a new game ${base})`);
  const full = () => Object.fromEntries([...Object.keys(MAT), ...Object.keys(BASE), ...Object.keys(UNIQUE), ...Object.keys(SET)].map((id) => [id, [1234, 1234, 1234]]));
  const keys = [...new Set([...Object.keys(p.felled!), ...Object.keys(WORLD_BOSS), 'camp1', 'camp2', 'camp3', 'camp4', 'gw_den', 'mf_pool', 'stair_warden', 'clay_red', 'clay_blue'])];
  console.log(`the ceiling (${keys.length} keys, every id at each): ${len(Object.fromEntries(keys.map((x) => [x, full()])))}`);
  process.exit(0);
}

const g = seedArg ? new Game(newGame('Size', seedArg), seedArg) : new Game(newGame('Size'));
for (let d = 1; d <= days; d++) {
  g.sim.catchUp(86400, { maxSeconds: 86400, step });
  if (d % every && d !== days) continue;
  const json = saveJson(g.s);
  const s = JSON.parse(json);
  const agents = s.agents as any[];
  const per = (f: string) => agents.reduce((t, a) => t + len(a[f]), 0);
  console.log(`day ${d}: raw ${k(json.length)} packed ${k(packSave(json).length)} | agents ${agents.length} ${k(len(s.agents))} (beliefs ${k(per('beliefs'))}) market.history ${k(len(s.market.histRows ?? s.market.history))} history.snaps ${k(len(s.history?.snaps))}`);
  if (parts && d === days) {
    const top = Object.keys(s).map((key) => [key, len(s[key])] as const).sort((a, b) => b[1] - a[1]);
    console.log('  top level:', top.slice(0, 14).map(([key, n]) => `${key} ${k(n)}`).join(', '));
    const mk = Object.keys(s.market).map((key) => [key, len(s.market[key])] as const).sort((a, b) => b[1] - a[1]);
    console.log('  market:', mk.map(([key, n]) => `${key} ${k(n)}`).join(', '));
    const fields = new Set<string>();
    for (const a of agents) for (const f of Object.keys(a)) fields.add(f);
    const af = [...fields].map((f) => [f, per(f)] as const).sort((a, b) => b[1] - a[1]);
    console.log('  agent fields:', af.slice(0, 16).map(([f, n]) => `${f} ${k(n)}`).join(', '));
    const hist = g.s.market.history as Record<string, unknown[]>;
    const lens = Object.values(hist).map((h) => h.length).sort((a, b) => b - a);
    console.log(`  price series: ${lens.length}, buckets ${lens.reduce((t, n) => t + n, 0)} (longest ${lens.slice(0, 5).join(' ')})`);
  }
}
