// The pinned session of tests/questpin3a.test.ts (Q11b). Not a test file; never change it together with the game.
import { readFileSync } from 'fs';
import { join } from 'path';
import { Game } from '../src/game/game';
import { migrate, unpackSave } from '../src/game/save';
import { addMat, removeMat } from '../src/game/inventory';
import { abandon, accept, claim, defOf, offer, questStatus, questView } from '../src/game/quests';
import type { Cond, StepDef } from '../src/data/quests';
import { cardHtml, questCard, questbookModel } from '../src/ui/questbook';
import { SEED, hear, hero, reload, setPart, standAt } from './questkit';

/** Chapters 1 to 3 as they stood before slice B. */
export const SHIPPED = [
  'q_bread_bristles', 'q_red_hour', 'q_drowned_asks', 'q_palisade', 'q_threefold', 'q_ring_company', 'q_sleepers_count',
  'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat', 'q_smoke_first', 'q_twice_lost',
];
const NEW = ['q_smoke_first', 'q_twice_lost'];
const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);

/** One step by its `k`-th deed: empty hands, one short, a guess at two wrong places, a ruin searched, the wrong hour, then the deed. */
function playStep(g: Game, id: string, st: StepDef, k: number, out: string[]) {
  const count = () => {
    const v = questView(g, id)!;
    out.push(`#${v.steps.find((s) => s.state === 'current')?.text} ${v.have}/${v.need}`);
  };
  const site = st.where?.site && [...g.world.stations, ...(g.world.places ?? [])].find((p) => p.id === st.where!.site);
  if (site) standAt(g, site.x, site.y);
  const ls = leaves(st.goal);
  const c = ls[k % ls.length];
  const fire = (n: number) => 'act' in c && g.act(c.act, c.id, n, c.extra);
  count();
  if (st.holding) {
    fire(1);
    for (const h of st.holding) addMat(g.p.inv, h.id, h.qty);
    if (st.holding.length > 1) removeMat(g.p.inv, st.holding[0].id, 1), fire(1), addMat(g.p.inv, st.holding[0].id, 1);
    for (const other of ['gw_cairn', 'mf_shrine', 'hearth']) g.act('use', other);
    g.act('search', 'ruin', 1, '0');
  }
  if (st.when?.part) setPart(g, 'Day'), fire(1), setPart(g, st.when.part[0]);
  if ('act' in c) {
    if (c.n > 1) fire(c.n - 1), count();
    fire(1);
  }
  setPart(g, 'Day');
}

export function pinSession3a() {
  const runs = [0, 1, 2, 3].map((k) => {
    const g = hero(24);
    for (const a of g.s.agents) a.online = false;
    const out = hear(g);
    for (const id of NEW) {
      out.push(`== ${id} ${questStatus(g, id)}`, String(accept(g, id)));
      for (let s = 0; questStatus(g, id) === 'active' && s < 40; s++) {
        if (s === 1) abandon(g, id), accept(g, id);
        playStep(g, id, defOf(g, id)!.steps[g.p.quests!.a[id].s], k, out);
      }
      out.push(String(claim(g, id)));
    }
    const gear = g.p.inv.flatMap((e) => (e?.kind === 'item' ? [`${e.item.name} ${e.item.ilvl} ${e.item.rarity}`] : []));
    const book = JSON.stringify(g.p.quests);
    return { lines: out, book, reloaded: JSON.stringify(reload(g).p.quests) === book, gold: g.p.gold, xp: { ...g.p.xp }, gear };
  });

  // the cards of the shipped quests, on offer and done, on desktop and folded (phone)
  const g = hero(60);
  const cards = (list: 'available' | 'done') =>
    questbookModel(g)[list].filter((c) => SHIPPED.includes(c.id)).map((c) => [cardHtml(c, null), cardHtml(c, true)]);
  const onOffer = cards('available');
  g.p.quests = { v: 1, a: {}, d: [...SHIPPED], j: [], titles: [], seen: [], rc: {}, pity: 2, w: 1 };
  const done = cards('done');
  g.p.quests.d = [];
  const pity = SHIPPED.map((id) => questCard(g, questView(g, id)!).reward);

  // an old save (v1): the book it loads with, and what it is offered
  const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
  const old = new Game(migrate(JSON.parse(unpackSave(packed))), SEED);
  const v1 = { book: JSON.stringify(old.p.quests), offer: offer(old).map((d) => d.id).filter((id) => SHIPPED.includes(id)) };
  return { runs, onOffer, done, pity, v1 };
}
