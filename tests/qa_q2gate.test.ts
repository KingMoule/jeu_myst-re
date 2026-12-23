// Final gate of "quests2" (docs/design/town/quests2.md): what tests/questtown2.test.ts and tests/qa_quests2.test.ts do not ask.
// A test marked RED fails on a defect that stood when it was written.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { QUEST, QUESTS, type Cond } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { PERSON, SEATS, type PersonId } from '../src/data/townsfolk';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { claim, giveBranches, handOverTo, newQuestSave, talkBranches, talkTo } from '../src/game/quests';
import { prepareTown, townTick } from '../src/game/realm/townview';
import { townAnswer } from '../src/game/townanswers';
import { lacksOf } from '../src/game/townanswers/road';
import { PARCEL_LIFE, townWire } from '../src/game/townkit';
import type { DayPart } from '../src/render/daylight';
import { at } from './questkit';
import { peopled } from './r2live-kit';
import { WICK, as, open } from './s36-kit';

const EIGHT = ['q_no_name', 'q_old_patient', 'q_twenty_three', 'q_three_answers', 'q_fair_day', 'q_left_over', 'q_truer_note', 'q_tibs_list'];
const RIDDLES = EIGHT.filter((id) => QUEST[id].kind === 'riddle');
const GOALS = ['gear', 'cache', 'brew', 'c10', 'cook', 'disenchant', 'tan', 'firstcourse', 'embers'];
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function dress(g: Game, level: number) {
  g.p.goalsDone = [...GOALS];
  g.p.xp.combat = xpForLevel(level);
  g.p.inv.fill(null);
  g.p.quests = newQuestSave();
}
function running(g: Game, id: string, s: number) {
  const a = { ...g.p.quests!.a, [id]: { s, c: 0, t: g.now } };
  g.p.quests!.a = Object.fromEntries(Object.entries(a).sort(([x], [y]) => (x < y ? -1 : 1)));
}
function town(level: number, part: DayPart = 'Day') {
  const g = peopled(0);
  g.monsters.length = 0;
  g.wallClock = () => at(part);
  dress(g, level);
  return g;
}
function beside(g: Game, who: PersonId) {
  const p = PERSON[who].bodies.map((b) => g.residentAt(b.key)).find((x) => x)!;
  [g.p.x, g.p.y] = [p.x, p.y];
}
const second = (g: Game) => ((g.s.time += 1), townTick(g));

describe('a riddle keeps its answer until its hint', () => {
  // RED. townanswers/common.ts `wantsOf` counts the goods a riddle's step holds: Kit's card, opened to take No Name on It, says
  // at once "Dawnpetal · <district>" with a pin, and the slate has it as a chip
  it.each(RIDDLES)('%s: no card and no slate names its goods, by day, with empty bags', (id) => {
    const g = town(45);
    // (a brewer past the first recipes: the book of recipes asks for no Dawnpetal of its own)
    for (const k of ['alchemy', 'cooking'] as const) g.p.xp[k] = xpForLevel(30);
    prepareTown(g);
    second(g);
    const items = QUEST[id].facts!.filter((f) => f.kind === 'item').map((f) => f.v);
    const told = () => [...SEATS.map((s) => JSON.stringify(townAnswer(g, s, g.now))), lacksOf(g, g.now).map((m) => MAT[m].name).join()];
    const before = told();
    running(g, id, 0);
    const after = told();
    const leaks = after.flatMap((t, i) => items.filter((v) => t.includes(v) && !before[i].includes(v)).map((v) => `${SEATS[i] ?? 'slate'}: ${v}`));
    expect(leaks).toEqual([]);
  });

  // RED. The same, by Linus: "2 Dawnpetal for No Name on It"
  it.each(RIDDLES)('%s: nor does Linus, of what is owned already', (id) => {
    const g = town(45);
    second(g);
    running(g, id, 0);
    for (const h of QUEST[id].steps[0].holding!) addMat(g.p.stash, h.id, h.qty);
    expect(townAnswer(g, 'vault_clerk', g.now).rows.filter((r) => r.id.startsWith(`quest:${id}`)).map((r) => r.text)).toEqual([]);
  });
});

describe('what the game says', () => {
  // RED. quests.ts `claim`: "The The Fourth Rubbing is yours", "The A Closed Line is yours", "The Tib's Pencil is yours"
  it('a keepsake with an article or an owner in its name is given in plain English', () => {
    const said: string[] = [];
    for (const id of EIGHT.filter((x) => QUEST[x].reward.keepsake)) {
      const g = town(45);
      running(g, id, QUEST[id].steps.length);
      g.on('chat', (m: { text: string }) => said.push(m.text));
      expect(claim(g, id)).toBe(true);
    }
    expect(said.filter((t) => /\bThe (The|An?|[A-Z]\w+'s) /.test(t))).toEqual([]);
  });
});

describe('one word, one gift, one quest', () => {
  it('every two steps of the residents\' quests at one person: the one pressed moves, the other keeps its step and its goods', () => {
    const steps = QUESTS.filter((d) => 'person' in d.giver).flatMap((d) =>
      d.steps.flatMap((st, s) => {
        const talk = talkBranches(st).map((b) => ({ d, st, s, who: b.id as PersonId, extra: b.extra, give: undefined as undefined | { id: string; n: number } }));
        const give = giveBranches(st).filter((b) => Object.hasOwn(PERSON, b.extra!)).map((b) => ({ d, st, s, who: b.extra as PersonId, extra: undefined, give: { id: b.id!, n: b.n } }));
        return [...talk, ...give];
      }),
    );
    const g = town(45);
    let pairs = 0;
    for (const a of steps)
      for (const b of steps) {
        if (a.d === b.d || a.who !== b.who) continue;
        const part = a.st.when?.part?.[0] ?? 'Day';
        g.wallClock = () => at(part);
        if (!PERSON[a.who].bodies.some((x) => g.residentAt(x.key))) continue;
        g.p.inv.fill(null);
        g.p.quests = newQuestSave();
        running(g, a.d.id, a.s);
        running(g, b.d.id, b.s);
        for (const x of [a, b]) {
          for (const h of x.st.holding ?? []) addMat(g.p.inv, h.id, h.qty);
          if (x.give) addMat(g.p.inv, x.give.id, x.give.n);
        }
        const need = new Map<string, number>();
        for (const h of [...(b.st.holding ?? []).map((h) => [h.id, h.qty] as const), ...(b.give ? [[b.give.id, b.give.n] as const] : [])]) need.set(h[0], h[1]);
        beside(g, a.who);
        const label = `${a.d.id} ${a.s} beside ${b.d.id} ${b.s} (${a.who})`;
        expect(a.give ? handOverTo(g, a.d.id) : talkTo(g, a.who, a.d.id, a.extra), label).toBe(true);
        expect([g.p.quests!.a[a.d.id].s > a.s, g.p.quests!.a[b.d.id].s, g.p.quests!.a[b.d.id].c], label).toEqual([true, b.s, 0]);
        for (const [m, n] of need) expect(countMat(g.p.inv, m), `${label}: ${m}`).toBeGreaterThanOrEqual(n);
        pairs++;
      }
    expect(pairs).toBeGreaterThan(20);
  });

  it('three quests that ask for a road, one bag after the other: each serves its own', async () => {
    const home = mkdtempSync(join(tmpdir(), 'hm-q2g-'));
    dirs.push(home);
    const o = await open(home, { folk: 4 });
    const g = o.host.game;
    g.wallClock = () => at('Day');
    await o.host.join(WICK, 'Wick');
    as(o.host, WICK, (g) => (dress(g, 45), running(g, 'q_fair_day', 4), running(g, 'q_left_over', 0), running(g, 'q_tibs_list', 1)));
    const at3 = () => as(o.host, WICK, (g) => ['q_left_over', 'q_tibs_list', 'q_fair_day'].map((id) => g.p.quests!.a[id].s));
    const want = [0, 1, 4];
    for (const [i, hub] of (['hollin_cross', 'scorchwell', 'sallowmere'] as const).entries()) {
      as(o.host, WICK, (g) => (beside(g, 'courier'), second(g), beside(g, 'courier')));
      expect(o.host.op(WICK, 'parcelTake', [0, hub]).err, hub).toBeNull();
      const post = townWire(g).posts!.find((p) => p[0] === hub)!;
      as(o.host, WICK, (g) => void ([g.p.x, g.p.y] = [post[2], post[3]]));
      as(o.host, WICK, second);
      want[i]++;
      expect(at3(), hub).toEqual(want);
      g.s.town!.parcels = [];
    }
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);
});

describe('the player away for two days', () => {
  it('every step of the eight is where it was, no hint nearer; a bag whose day ran out is given again', async () => {
    const home = mkdtempSync(join(tmpdir(), 'hm-q2g-'));
    dirs.push(home);
    let o = await open(home, { folk: 4 });
    o.host.game.wallClock = () => at('Day');
    await o.host.join(WICK, 'Wick');
    const most = Math.max(...EIGHT.map((id) => QUEST[id].steps.length));
    const have = (c: Cond): boolean => ('any' in c ? c.any.some(have) : 'have' in c);
    for (let s = 0; s < most; s++) {
      const ids = EIGHT.filter((id) => s < QUEST[id].steps.length && !have(QUEST[id].steps[s].goal));
      as(o.host, WICK, (g) => (dress(g, 45), ids.forEach((id) => running(g, id, s)), ids.forEach((id) => (g.p.quests!.a[id].p = 7))));
      const runs = () => as(o.host, WICK, (g) => Object.entries(g.p.quests!.a).map(([id, r]) => [id, r.s, r.c]));
      const was = runs();
      await o.host.leave(WICK);
      o.host.game.s.time += 2 * 86_400;
      for (let i = 0; i < 40; i++) o.host.tick();
      if (s === 3) {
        await o.close();
        o = await open(home, { folk: 4 });
        o.host.game.wallClock = () => at('Day');
      }
      const ch = await o.host.join(WICK);
      expect(runs(), `step ${s}`).toEqual(was);
      for (const id of ids) expect(ch.quests!.a[id].p ?? 0, id).toBeLessThan(12);
    }
    as(o.host, WICK, (g) => (dress(g, 18), running(g, 'q_left_over', 0), beside(g, 'courier'), second(g), beside(g, 'courier')));
    expect(o.host.op(WICK, 'parcelTake', [0, 'hollin_cross']).err).toBeNull();
    await o.host.leave(WICK);
    o.host.game.s.time += PARCEL_LIFE + 1;
    for (let i = 0; i < 40; i++) o.host.tick();
    await o.host.join(WICK);
    as(o.host, WICK, (g) => (beside(g, 'courier'), second(g), beside(g, 'courier')));
    expect(o.host.op(WICK, 'parcelTake', [0, 'hollin_cross']).err).toBeNull();
    expect(o.errors).toEqual([]);
    await o.close();
  }, 120_000);
});
