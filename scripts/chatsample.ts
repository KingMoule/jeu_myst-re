// What the adventurers say, as a player hears it: writes every line of some hours, and counts the repeats.
//   npx vite-node scripts/chatsample.ts <realm|solo> [hours] [--at town|road|wild] [--out file]
// A repeat: a line that was already said in the same hour, once names, goods and numbers are taken out of it. The last line
// counts them over the whole run, as one who stays an evening hears them, and how many lines came of what had just happened.
import { writeFileSync } from 'node:fs';
import { MATERIALS } from '../src/data/items';
import { Game } from '../src/game/game';
import { startFolk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { newGame } from '../src/game/save';

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const mode = process.argv[2] ?? 'solo';
const hours = Number(process.argv[3] ?? 1);
const at = arg('at', 'town');
const T0 = 1_797_000_000_000;
let ran = 0;
let seed = 12345;
Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
const RealDate = Date;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(T0 + ran * 1000); }
  static now() { return T0 + ran * 1000; }
};

let g: Game;
if (mode === 'realm') {
  const cfg = harnessRealm();
  g = new Game(harnessState('Probe', 7), 7, cfg, buildHarnessWorld(cfg));
  g.wallClock = () => T0 + ran * 1000;
  startFolk(g, 320);
  prepareTown(g);
  const plan = (g.world as any).big.plan;
  const hub = plan.hub('brindlehollow');
  const to = at === 'road' ? [hub.x + 110, hub.y] : at === 'wild' ? plan.districts()[1].centre : null;
  if (to) {
    let best: number[] | null = null;
    for (let r = 0; r < 40 && !best; r++) for (let dy = -r; dy <= r && !best; dy++) for (let dx = -r; dx <= r && !best; dx++) if (g.world.walkable(Math.floor(to[0]) + dx, Math.floor(to[1]) + dy)) best = [Math.floor(to[0]) + dx + 0.5, Math.floor(to[1]) + dy + 0.5];
    [g.p.x, g.p.y] = best!;
  }
} else g = new Game(newGame('Probe'));
const DT = mode === 'realm' ? 0.1 : 1 / 15;
const goods = MATERIALS.map((m) => m.name).sort((a, b) => b.length - a.length);
const strip = (t: string) => {
  t = t.replace(/\[[^\]]+\]/g, '[]');
  for (const a of g.s.agents) if (t.includes(a.name)) t = t.split(a.name).join('@');
  for (const n of goods) if (t.includes(n)) t = t.split(n).join('%');
  return t.replace(/\d[\d,.]*/g, '#').toLowerCase();
};
const step = () => {
  g.update(DT);
  if (mode === 'realm') townTick(g);
  ran += DT;
  g.p.hp = g.stats.maxHp;
};
for (let i = 0; i < 180 / DT; i++) step();
const out: string[] = [];
const evening = new Map<string, number>();
let hour: { n: number; again: number; seen: Map<string, number>; top: Map<string, number> } = { n: 0, again: 0, seen: new Map(), top: new Map() };
const start = ran;
g.on('chat', (m: any) => {
  if (!m.from || m.out) return;
  const k = strip(m.text);
  const n = hour.seen.get(k) ?? 0;
  hour.seen.set(k, n + 1);
  evening.set(k, (evening.get(k) ?? 0) + 1);
  hour.n++;
  if (n) hour.again++;
  const a = g.s.agents.find((q) => q.name === m.from);
  const s = Math.floor(ran - start);
  out.push(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} [${m.kind}] ${m.from}${a ? ` (${a.personality})` : ''}: ${m.text}${n ? `   <again ${n}>` : ''}`);
});
const t0 = performance.now();
for (let h = 0; h < hours; h++) {
  hour = { n: 0, again: 0, seen: new Map(), top: new Map() };
  for (let i = 0; i < 3600 / DT; i++) step();
  const top = [...hour.seen].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${n}x "${k}"`);
  console.log(`hour ${h + 1}: ${hour.n} lines (${(hour.n / 60).toFixed(1)} a minute), said before in the hour ${((100 * hour.again) / Math.max(1, hour.n)).toFixed(1)} %; ${top.join('; ')}`);
}
console.log(`${mode} ${at}: ${g.sim.chatter?.opened} openings, ${g.sim.chatter?.lines} lines of theirs, ${g.sim.pace.dropped} refused by the pace; ${g.sim.online().length} online of ${g.s.agents.length}; ${((performance.now() - t0) / 1000).toFixed(0)} s`);
const all = [...evening.values()].reduce((a, b) => a + b, 0);
console.log(`evening of ${hours} h: ${all} lines (${(all / hours / 60).toFixed(1)} a minute), heard before that evening ${((100 * (all - evening.size)) / Math.max(1, all)).toFixed(1)} %; news told ${g.sim.chatter.toldLately}, answered on the spot ${g.sim.chatter.followed}`);
const file = arg('out', '');
if (file) writeFileSync(file, out.join('\n'));
