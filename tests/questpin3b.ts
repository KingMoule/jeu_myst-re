// The pinned session of tests/questpin3b.test.ts (Q11c). Not a test file; never change it together with the game.
// What slice C works beside, as it stood before its first line: a builder's role, the croft's goods and its stall, the
// hint clock, the round's card and what is owed, a ruin searched twice, the coals read twice.
import { RNG } from '../src/core/rng';
import { COOP_COST, HIVE_COST, STALL_COARSE_EVERY } from '../src/data/homestead';
import { NUDGE_AT, QUEST } from '../src/data/quests';
import { UNIQUE } from '../src/data/uniques';
import { xpForLevel } from '../src/data/skills';
import type { Game } from '../src/game/game';
import { buildCoop, setupHive, claimCroft, collectEggs, gardenView, harvestGarden, homesteadCoarse, homesteadSimTick, sowAll, stallSale, stockStall, takeHoney } from '../src/game/homestead';
import { addMat } from '../src/game/inventory';
import { ROUND_ID } from '../src/game/longround';
import { playerFill, roleNeed } from '../src/game/needs';
import { postedNotices } from '../src/game/notices';
import { usePlace } from '../src/game/places';
import { accept, defOf, questView, tickQuests } from '../src/game/quests';
import { owedUniques } from '../src/game/questrewards';
import { searchRuin } from '../src/game/ruins';
import { makeUnique } from '../src/game/sets';
import { cardHtml, questCard, questbookModel } from '../src/ui/questbook';
import { hear, hero, reload, standAt } from './questkit';

/** `hero`, with the loot dice seeded too, and every line an adventurer is given to say, and every deed, written down. */
function stage(cl: number) {
  const g = hero(cl);
  g.r = new RNG(7);
  for (const a of g.s.agents) a.online = false;
  const out = hear(g);
  const sim = g.sim as unknown as { queueLine: (...a: unknown[]) => void; recordDeed: (a: { name: string }, t: string) => void };
  sim.queueLine = (who, text, _wait, channel) => void out.push(`${who}: ${text}${channel ? ` (${channel})` : ''}`);
  const deed = sim.recordDeed.bind(g.sim);
  sim.recordDeed = (a, t) => (out.push(`* ${a.name}: ${t}`), deed(a, t));
  return { g, out };
}
const book = (g: Game) => JSON.stringify(g.p.quests);

/** Stakes Against the Silt, its role step: held by an adventurer, served, and the goods laid at the stockade. */
function role() {
  const { g, out } = stage(18);
  const id = 'q_palisade';
  accept(g, id);
  const run = g.p.quests!.a[id];
  run.s = QUEST[id].steps.findIndex((s) => s.role);
  const a = g.s.agents[0];
  Object.assign(a, { online: true, gold: 1e5, personality: 'crafter', toggleAt: 1e12, quitAt: 1e12 });
  a.xp.combat = xpForLevel(18);
  tickQuests(g);
  const need = roleNeed(g.s, id)!;
  out.push(`${need.qty} ${need.mat} for ${need.why}, ${need.pay0}g`, questView(g, id)!.steps[run.s].text);
  addMat(g.p.inv, need.mat!, need.qty!);
  out.push(playerFill(g, need.id), `in the bag: ${a.bag[need.mat!]}`);
  const o = g.world.stations.find((s) => s.site === 'outpost')!;
  a.x = o.x + 0.5;
  a.y = o.y + 0.5;
  tickQuests(g);
  out.push(`in the bag: ${a.bag[need.mat!] ?? 0}`);
  return { out, book: book(g), gold: g.p.gold };
}

/** The croft's goods with quests running that ask for none of them: garden, hive, coop, a live sale, sales while away. */
function croft() {
  const { g, out } = stage(18);
  let ms = g.wallClock();
  g.wallClock = () => ms;
  const c = g.world.croft!;
  standAt(g, c.bx + 4, c.by + 4);
  g.p.gold = 50_000;
  g.p.xp.cultivation = xpForLevel(30);
  claimCroft(g);
  for (const m of [...HIVE_COST.mats, ...COOP_COST.mats]) addMat(g.p.inv, m.id, m.qty);
  out.push(`${setupHive(g)} ${buildCoop(g)}`);
  for (const id of ['q_bread_bristles', 'q_smoke_first', 'q_twice_lost', 'q_looping_hand']) accept(g, id);
  addMat(g.p.inv, 'seed_moonbarley', 12);
  out.push(`sown ${sowAll(g, 'seed_moonbarley')} of ${gardenView(g)!.length}`);
  ms += 86_400_000;
  out.push(`crops ${harvestGarden(g)}, combs ${takeHoney(g)}, eggs ${collectEggs(g)}`);
  for (const a of g.s.agents) Object.assign(a, { gold: 1000 }), (a.beliefs.honeycomb = 40);
  addMat(g.p.inv, 'honeycomb', 20);
  stockStall(g, 'honeycomb', 20, 10);
  out.push(`sold ${stallSale(g, g.s.agents[0], new RNG(1), true)}`);
  homesteadCoarse(g, STALL_COARSE_EVERY * 3);
  homesteadSimTick(g);
  const home = JSON.stringify(g.s.homestead);
  return { out, book: book(g), home, reloaded: JSON.stringify(reload(g).s.homestead) === home, gold: g.p.gold, xp: { ...g.p.xp } };
}

/** An hour of play with one of each kind running: the clock saved, the hints told, the cards. */
function hints() {
  const { g, out } = stage(60);
  const ids = ['q_smoke_first', 'q_looping_hand', ...postedNotices(g).map((d) => d.id)];
  for (const id of ids) accept(g, id);
  const cards = () => ids.map((id) => cardHtml(questCard(g, questView(g, id)!), null));
  const shown = [cards()];
  for (const until of [NUDGE_AT[0] - 1, NUDGE_AT[0], NUDGE_AT[1]]) {
    while ((g.p.quests!.a.q_looping_hand.p ?? 0) < until) tickQuests(g);
    out.push(`== ${until}`, book(g));
    shown.push(cards());
  }
  return { out, shown };
}

/** The round's card with uniques owed, with one of them in the bags, and with none owed. */
function owed() {
  const { g } = stage(60);
  const round = () => cardHtml(questbookModel(g).board.find((s) => s.id === ROUND_ID)!.card!, null);
  const with_ = (d: string[]) => void (g.p.quests = { v: 1, a: {}, d, j: [], titles: [], seen: [], rc: {}, pity: 2, w: 1 });
  with_(['q_palisade', 'q_drowned_asks', 'q_looping_hand']);
  const all = [round(), owedUniques(g).map((u) => u.id)];
  g.p.inv[0] = { kind: 'item', item: makeUnique(new RNG(3), UNIQUE.u_cairnward, 50) };
  const some = [round(), owedUniques(g).map((u) => u.id)];
  with_(['q_bread_bristles']);
  return { all, some, none: [round(), questbookModel(g).journal.owed], reward: defOf(g, ROUND_ID)!.reward };
}

/** A ruin searched twice and the coals read twice, no quest asking. (The ruins' last words are not pinned: they change.) */
function spent() {
  const { g, out } = stage(40);
  const r = g.world.ruins[0];
  standAt(g, r.x, r.y);
  out.push(searchRuin(g, 0), searchRuin(g, 0));
  // (its use alone, not a tick of the realm: the news of the day is not this pin's)
  const forge = g.world.places!.find((p) => p.id === 'ar_forge')!;
  standAt(g, forge.x, forge.y);
  out.push(usePlace(g, forge), usePlace(g, forge));
  return { out: out.map((l) => l.replace(/ (Come back|New finds) in \d+h\.$/, '')), gold: g.p.gold, places: g.s.places, ruins: g.s.ruins };
}

export const pinSession3b = () => ({ role: role(), croft: croft(), hints: hints(), owed: owed(), spent: spent() });
