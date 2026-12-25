// What the adventurers say, as a player hears it: writes every line of some hours, and counts the repeats.
//   npx vite-node scripts/chatsample.ts <realm|solo> [hours] [--at town|road|wild] [--out file]
// A repeat: a line that was already said in the same hour, once names, goods and numbers are taken out of it. The last line
// counts them over the whole run, as one who stays an evening hears them, and how many lines came of what had just happened.
// Then by template (each line is matched to the words it was made from): said again within ten minutes, the ten heard most
// and their share, the kinds of thing spoken of; `--silent`: the kinds of the banks nobody spoke of.
import { writeFileSync } from 'node:fs';
import * as chatbank from '../src/data/chatbank';
import * as chatlately from '../src/data/chatlately';
import * as chatrealm from '../src/data/chatrealm';
import * as chattalk from '../src/data/chattalk';
import { WHY } from '../src/data/chatwhy';
import { ALLY_LINES, HUNTER_LINES } from '../src/data/hunters';
import { LINES } from '../src/game/parties';
import * as chattown from '../src/data/chattown';
import * as names from '../src/data/names';
import * as questchat from '../src/data/questchat';
import * as townlines from '../src/data/townlines';
import { MATERIALS } from '../src/data/items';
import { Game } from '../src/game/game';
import { startFolk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { newGame } from '../src/game/save';
import { MAP_H, MAP_W, T } from '../src/game/world';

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
} else {
  g = new Game(newGame('Probe'));
  // (a road, a wood: some way out of the small world's town, where its people pass and work)
  const [hx, hy] = [g.p.x, g.p.y];
  const far = at === 'road' ? [22, 34] : at === 'wild' ? [38, 60] : null;
  if (far) {
    const w = g.world;
    const road = (x: number, y: number) => w.tile(x, y) === T.ROAD;
    let best = -1;
    for (let y = 1; y < MAP_H - 1; y++)
      for (let x = 1; x < MAP_W - 1; x++) {
        const d = Math.hypot(x - hx, y - hy);
        if (d < far[0] || d > far[1] || !w.walkable(x, y) || (at === 'road') !== road(x, y)) continue;
        const n = w.nodes.filter((q) => Math.abs(q.x - x) < 12 && Math.abs(q.y - y) < 12).length;
        if (n > best) (best = n), ([g.p.x, g.p.y] = [x + 0.5, y + 0.5]);
      }
  }
}
const DT = mode === 'realm' ? 0.1 : 1 / 15;
const goods = MATERIALS.map((m) => m.name).sort((a, b) => b.length - a.length);
const strip = (t: string) => {
  t = t.replace(/\[[^\]]+\]/g, '[]');
  for (const a of g.s.agents) if (t.includes(a.name)) t = t.split(a.name).join('@');
  for (const n of goods) if (t.includes(n)) t = t.split(n).join('%');
  return t.replace(/\d[\d,.]*/g, '#').toLowerCase();
};
// every template of the banks, by where it stands
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
interface Known { kind: string; text: string; re: RegExp; solid: number }
const known: Known[] = [];
const talks = new Set<string>();
const learn = (v: unknown, path: string[]) => {
  if (typeof v === 'string')
    for (const part of v.split('|')) {
      const text = part.replace(/^[A-D](:\w+)? /, '');
      const bare = text.replace(/\{\w+\}/g, '');
      if (text.includes('{') && bare.replace(/[^a-z]/gi, '').length < 4) continue; // (all slots: it would fit anything)
      known.push({ kind: path.slice(0, 3).join('.'), text, solid: bare.length, re: new RegExp(`^${text.split(/\{\w+\}/).map((q) => esc(q).replace(/\ba $/, 'an? ')).join('.+?')}$`) });
    }
  else if (Array.isArray(v)) v.forEach((x) => learn(x, path));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) k === 'slots' || learn(x, ['one', 'by', 'many', 'any', 'byPers'].includes(k) ? path : [...path, k]);
};
for (const [k, bank] of Object.entries({ talk: chattalk.TALK, talk2: chattown.TOWN_TALK })) learn(bank, []), Object.keys(bank).forEach((id) => talks.add(id)), void k;
learn(chatlately.FOLLOW, ['follow']);
learn({ trade: chattalk.TRADE_WORDS, request: chattalk.REQUEST_WORDS, bond: chattalk.BOND_WORDS }, []);
learn(WHY, ['why']);
learn({ ally: ALLY_LINES, hunter: HUNTER_LINES, party: LINES }, []);
for (const m of [chatbank, chatlately, chatrealm, chattalk, names, questchat, townlines] as Record<string, unknown>[])
  for (const [k, v] of Object.entries(m)) if (/^[A-Z]/.test(k) && !/^(TALK|LATELY|REALM_TALK|FOLLOW|TRADE_WORDS|REQUEST_WORDS|BOND_WORDS)$/.test(k) && typeof v === 'object') learn(v, [k]);
known.sort((a, b) => b.solid - a.solid);
const made = new Map<string, Known | null>();
const template = (t: string): Known | null => {
  let k = made.get(t);
  if (k === undefined) made.set(t, (k = known.find((q) => q.re.test(t)) ?? null));
  return k;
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
const lastSaid = new Map<string, number>();
const times = new Map<string, number>();
const kinds = new Map<string, number>();
const deals = { n: 0, again: 0 };
let [again10, unknown] = [0, 0];
g.on('chat', (m: any) => {
  if (!m.from || m.out) return;
  const k = strip(m.text);
  const tpl = template(m.text);
  const key = tpl?.text ?? k;
  if (!tpl) unknown++;
  const back = ran - (lastSaid.get(key) ?? -1e9) < 600;
  if (back) again10++;
  lastSaid.set(key, ran);
  times.set(key, (times.get(key) ?? 0) + 1);
  const kind = tpl?.kind ?? '(others)';
  kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  if (/^(trade|why|CHAT|BANK|BUY|SELLER|follow\.(good|bargain|gear))/.test(kind) && (!/^(CHAT|BANK)/.test(kind) || /\.(wts|wtb|price)/.test(kind))) deals.n++, (deals.again += +back);
  const n = hour.seen.get(k) ?? 0;
  hour.seen.set(k, n + 1);
  evening.set(k, (evening.get(k) ?? 0) + 1);
  hour.n++;
  if (n) hour.again++;
  const a = g.s.agents.find((q) => q.name === m.from);
  const s = Math.floor(ran - start);
  out.push(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} [${m.kind}] ${m.from}${a ? ` (${a.personality})` : ''}: ${m.text}   {${kind}}${back ? ' <<10' : ''}${n ? `   <again ${n}>` : ''}`);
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
const share = (n: number) => `${((100 * n) / Math.max(1, all)).toFixed(1)} %`;
console.log(`by template: said again within ten minutes ${share(again10)} (${again10}); buying and selling ${share(deals.n)} of the lines, ${deals.again} of them said again; ${unknown} matched to no bank`);
console.log([...times].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, n]) => `  ${n}x ${share(n)} "${t}"`).join('\n'));
console.log('kinds:', [...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
if (process.argv.includes('--silent')) console.log('never spoken of:', [...talks].filter((k) => !kinds.has(k)).join(', '));
