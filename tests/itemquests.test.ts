// The quests of the item book's third and fourth waves (docs/design/items2.md §4.5, §5.6): who is offered them, and each
// played whole in the solo game and in the realm's town: the bench's own rows, a called elite, and the hand-over.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { REALM_CLOSED_QUESTS, QUEST, STAND_INS } from '../src/data/quests';
import { QUEST_ITEMS_3 } from '../src/data/questitems3';
import { QUEST_ITEMS_4 } from '../src/data/questitems4';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel, type SkillId } from '../src/data/skills';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { GOAL_ORDER } from '../src/game/goals';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { accept, claim, handOverTo, newQuestSave, questStatus, tickQuests } from '../src/game/quests';
import { CAMP_KINDS } from '../src/data/monsters';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import { hero, setPart, standAt } from './questkit';
import { peopled } from './r2live-kit';

const ROWS = [...QUEST_ITEMS_3, ...QUEST_ITEMS_4];
const [PLUME, RAIL, ROOF, DRAWER] = ROWS.map((d) => d.id);
const level = (g: Game, s: SkillId, n: number) => void (g.p.xp[s] = xpForLevel(n));
const ready = (g: Game, cl: number): Game => {
  g.monsters.length = 0;
  g.p.inv.fill(null);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  level(g, 'combat', cl);
  setPart(g, 'Day');
  return g;
};
const WORLDS = [
  ['solo', (cl: number) => ready(hero(cl), cl)],
  ['the realm', (cl: number) => ready(peopled(0), cl)],
] as const;
/** With what a quest needs before it: its skills at their levels, its quests done. */
function entitled(g: Game, id: string): Game {
  const n = QUEST[id].needs!;
  if (n.skill) level(g, n.skill[0], n.skill[1]);
  if (n.quests) g.p.quests = { ...newQuestSave(), d: [...n.quests] };
  return g;
}
/** Beside whom a step gives to: their person in the realm's town, their station in the solo game. */
function beside(g: Game, who: PersonId) {
  const at = g.chunked ? PERSON[who].bodies.map((b) => g.residentAt(b.key)).find((x) => x) : null;
  if (at) return void ([g.p.x, g.p.y] = [at.x, at.y]);
  const st = g.world.stations.find((s) => s.id === STAND_INS[who].station)!;
  standAt(g, st.x, st.y);
}

describe.each(WORLDS)('the later item quests: %s', (_name, make) => {
  it('each waits for its level, its skill and the quest before, and is open to both worlds', () => {
    for (const d of ROWS) {
      expect(REALM_CLOSED_QUESTS.has(d.id), d.id).toBe(false);
      expect(questStatus(entitled(make(d.offerAt!), d.id), d.id), d.id).toBe('available');
      expect(questStatus(entitled(make(d.offerAt! - 1), d.id), d.id), `${d.id}: too soon`).toBe('locked');
      expect(questStatus(make(d.offerAt!), d.id), `${d.id}: nothing learned, nothing done`).toBe('locked');
    }
  });

  it.each([PLUME, RAIL, ROOF, DRAWER])('%s, from its giver to its chest', (id) => {
    const d = QUEST[id];
    const g = entitled(make(d.band[1]), id);
    expect(accept(g, id)).toBe(true);
    for (const [i, st] of d.steps.entries()) {
      const at = `${id} step ${i + 1}`;
      expect(g.p.quests!.a[id].s, at).toBe(i);
      const c = st.goal;
      if ('have' in c) {
        addMat(g.p.inv, c.have, c.n);
        tickQuests(g);
      } else if ('act' in c && c.act === 'give') {
        beside(g, c.extra as PersonId);
        if (!countMat(g.p.inv, c.id!)) addMat(g.p.inv, c.id!, c.n);
        const had = countMat(g.p.inv, c.id!);
        expect(handOverTo(g, id), at).toBe(true);
        expect(countMat(g.p.inv, c.id!), `${at}: taken`).toBe(had - c.n);
      } else if ('act' in c) {
        // (one short is not enough)
        if (c.n > 1) (g.act(c.act, c.id, c.n - 1), expect(g.p.quests!.a[id].s, `${at}: one short`).toBe(i), g.act(c.act, c.id, 1));
        else g.act(c.act, c.id, 1);
      }
    }
    expect(questStatus(g, id)).toBe('ready');
    const gold = g.p.gold;
    expect(claim(g, id)).toBe(true);
    expect(g.p.gold - gold).toBeGreaterThanOrEqual(d.reward.gold!);
    expect(questStatus(g, id)).toBe('done');
  });
});

describe('on the realm', () => {
  it('the camps two of them send to stand in its open lands, and are of the kinds named', () => {
    const w = buildHarnessWorld(harnessRealm());
    const hub = w.big.plan.hub('brindlehollow')!;
    const near = w.big.campsIn(hub.x - 700, hub.y - 700, hub.x + 700, hub.y + 700).filter((c) => w.big.plan.isWoven(c.region));
    expect(near.filter((c) => c.zone === 1 && w.zoneAt(c.x, c.y) === 1).length, 'Briar Hideouts in the Greenwood').toBeGreaterThan(2);
    expect(near.filter((c) => c.zone === 2 && w.zoneAt(c.x, c.y) === 2).length, 'camps in the Mirefen').toBeGreaterThan(2);
    expect([CAMP_KINDS.find((k) => k.zone === 1)!.name, CAMP_KINDS.find((k) => k.zone === 2)!.members.includes('mud_gulper')]).toEqual(['Briar Hideout', true]);
  }, 60_000);
});

describe('what their cards say', () => {
  it('the bench a crafting step sends to has a row for it, at a level the quest or its words name', () => {
    for (const d of ROWS)
      for (const st of d.steps) {
        const c = st.goal;
        if (!('act' in c) || c.act !== 'craft') continue;
        const rows = RECIPES.filter((r) => r.outMat?.id === c.id).sort((a, b) => a.level - b.level);
        const own = rows[0];
        expect(own, `${d.id}: ${c.id}`).toBeTruthy();
        expect(st.mark, `${d.id}: ${c.id}`).toEqual({ station: own.station });
        const [skill, lv] = d.needs!.skill!;
        expect(own.skill).toBe(skill);
        if (own.level > lv) expect(st.text).toContain(`(Enchanting ${own.level})`);
        // (and the second hint names all that goes in)
        for (const i of own.inputs) expect(d.nudges![1], `${d.id}: ${i.id}`).toMatch(new RegExp(MAT[i.id].name));
      }
  });
  it('no card tells the odds of anything', () => {
    for (const d of ROWS) for (const s of [d.clue!, ...d.nudges!, ...d.steps.map((x) => x.text)]) expect(s).not.toMatch(/%|percent|chance|one in|times in|odds/i);
  });
});
