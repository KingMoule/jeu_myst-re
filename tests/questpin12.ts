// The pinned session of tests/questpin12.test.ts (Q11a). Not a test file; never change it together with the game.
// (Q11b, before its first edit: the notices played are the ones there were then, the week's riddle and the season's rite.)
import type { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { abandon, accept, claim, defOf, questStatus, questView, tickQuests } from '../src/game/quests';
import { postedNotices } from '../src/game/notices';
import type { Cond, StepDef } from '../src/data/quests';
import { hear, hero, reload, setPart, standAt } from './questkit';

const SHIPPED = ['q_bread_bristles', 'q_red_hour', 'q_drowned_asks', 'q_palisade', 'q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat'];
const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);

/** One step: the wrong guesses (no goods, one short, the wrong hour, another place), then the deed in two halves. */
function playStep(g: Game, id: string, st: StepDef, out: string[]) {
  const count = () => {
    const v = questView(g, id)!;
    out.push(`#${v.steps.find((s) => s.state === 'current')?.text} ${v.have}/${v.need}`);
  };
  const site = st.where?.site && [...g.world.stations, ...(g.world.places ?? [])].find((p) => p.id === st.where!.site);
  if (site) standAt(g, site.x, site.y);
  // (a role step is done for the stand-in here: nobody is online)
  const c = leaves(st.goal).find((l) => !('act' in l && l.extra === 'role'))!;
  const fire = (n: number) => 'act' in c && g.act(c.act, c.id, n, c.extra);
  count();
  if (st.holding) {
    fire(1);
    for (const h of st.holding) addMat(g.p.inv, h.id, h.qty);
    if (st.holding.length > 1) removeMat(g.p.inv, st.holding[0].id, 1), fire(1), addMat(g.p.inv, st.holding[0].id, 1);
    // every good in the bags at another named place: chapters 1 and 2 say nothing
    if (id !== 'rq_week') for (const other of ['gw_cairn', 'mf_skiff']) if (other !== st.where?.site) g.act('use', other);
  }
  if (st.when?.part) setPart(g, st.when.part.includes('Day') ? 'Night' : 'Day'), fire(1), setPart(g, st.when.part[0]);
  if ('act' in c) {
    if (c.n > 1) fire(c.n - 1), count();
    fire(1);
  } else {
    if ('depth' in c) g.p.deepest = c.depth;
    else if ('have' in c) addMat(g.p.inv, c.have, c.n - countMat(g.p.inv, c.have));
    tickQuests(g);
  }
  setPart(g, 'Day');
}

export function pinSession() {
  const g = hero(60);
  for (const a of g.s.agents) a.online = false;
  const out = hear(g);
  const gear0 = g.p.inv.length;
  const play = (id: string) => {
    out.push(`== ${id} ${questStatus(g, id)}`, String(accept(g, id)));
    for (let s = 0; questStatus(g, id) === 'active' && s < 40; s++) {
      if (s === 1) abandon(g, id), accept(g, id);
      playStep(g, id, defOf(g, id)!.steps[g.p.quests!.a[id].s], out);
    }
    out.push(String(claim(g, id)));
  };
  SHIPPED.forEach(play);
  postedNotices(g).map((d) => d.id).filter((id) => id === 'rq_week' || id.startsWith('rt_')).forEach(play);
  const book = JSON.stringify(g.p.quests);
  const gear = g.p.inv.flatMap((e) => (e?.kind === 'item' ? [`${e.item.name} ${e.item.ilvl} ${e.item.rarity}`] : []));
  return { lines: out, book, reloaded: JSON.stringify(reload(g).p.quests), pay: { gold: g.p.gold, xp: { ...g.p.xp }, gear, slots: gear0 } };
}
