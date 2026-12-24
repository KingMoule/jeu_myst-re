// Deterministic simulation fingerprint for performance work: a fixed clock and Math.random, a 6 h + 48 h offline
// catch-up and 2 minutes of live play (or --away / --live, below), then a hash of the whole saved state and the
// catch-up time.
// An optimisation that must not change behaviour keeps the hash. Run: npx vite-node scripts/simhash.ts
// Opt-in pinned check (perf 4d): `--expect <hash>` (or SIMHASH_EXPECT=<hash>) exits with code 1 when the hash differs,
// e.g. the hash main prints, checked on a branch of pure optimisations.
// `--without late` leaves out every key and list entry of Kilncraft and the gathering aims (data/aims.ts LATE_IDS): what
// is left of a run is the rest of the realm, to lay beside a build from before them (docs/design/skills-next.md, Gate A).
// `--old` empties the item book (src/data/book): the game before it, whatever is written there since. Those hashes must
// never move by a change to the book: an entry that moves them has moved an old roll.
import './lib/nobook';
import { createHash } from 'crypto';
import { LATE_IDS } from '../src/data/aims';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
// deterministic run: Math.random seeded too (some code paths may use it)
let seed = 12345;
const RealDate = Date;
const FIXED = 1797000000000;
(globalThis as any).Date = class extends RealDate {
  constructor(...a: any[]) { if (a.length) super(...(a as [])); else super(FIXED); }
  static now() { return FIXED; }
};
Math.random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);
// other scenarios (the default above when left out): `--away 6,48` hours of catch-ups, `--live 2` minutes of live play
const opt = (name: string, def: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
};
const away = opt('--away', '6,48').split(',').map(Number);
const live = Number(opt('--live', '2'));
const g = new Game(newGame('Hash'));
let t = performance.now();
for (const hours of away) g.sim.catchUp(hours * 3600);
const ms = performance.now() - t;
for (let i = 0; i < 30 * 60 * live; i++) g.update(1 / 30);
// play data (telemetry.ts) only counts what happened: left out, so the hash still says whether behaviour changed.
// `--core` also leaves out the price series and the economy snapshots, which the save's diet trims (market.ts
// trimSeries, history.ts thinSnaps) to what is still read: a core hash equal to main's shows the trims changed nothing
// the game does. It also leaves out the save's format number (`version`): a SAVE_VERSION bump changes how a save is
// written, not what the realm does.
const core = process.argv.includes('--core');
const late = new Set(opt('--without', '') === 'late' ? [...LATE_IDS, 'kilncraft'] : []);
const h = createHash('sha1')
  .update(JSON.stringify(g.s, function (this: unknown, k, v) {
    if (k === 'tele' || late.has(k)) return undefined;
    if (late.size && Array.isArray(v)) v = v.filter((x) => !late.has(x));
    if (core && this === g.s && k === 'version') return undefined;
    if (core && ((this === g.s.market && k === 'history') || (this === g.s.history && k === 'snaps'))) return undefined;
    return v;
  }))
  .digest('hex');
console.log(`${core ? 'core hash' : 'hash'} ${h} catch-up ${ms.toFixed(0)} ms agents ${g.s.agents.length} orders ${g.s.market.orders.length} listings ${g.s.market.listings.length}`);
const ai = process.argv.indexOf('--expect');
const expect = ai >= 0 ? process.argv[ai + 1] : process.env.SIMHASH_EXPECT;
if (expect) {
  if (h === expect) console.log('simhash: as expected');
  else {
    console.error(`simhash: CHANGED (expected ${expect})`);
    process.exit(1);
  }
}
