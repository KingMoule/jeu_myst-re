// QA of "quests2" (docs/design/town/quests2.md): what tests/questtown2.test.ts does not ask. Two of these quests at once, two
// players at once, full bags, a sale while away, odd names on the wall, what the screen gives away, chests by level, old
// realms. A test marked RED fails on a defect that stood when it was written.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { NUDGE_AT, QUEST, QUESTS } from '../src/data/quests';
import { PERSON, SEATS, type PersonId } from '../src/data/townsfolk';
import { xpForLevel } from '../src/data/skills';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { makeItem } from '../src/game/loot';
import { mailboxOf } from '../src/game/mail';
import { placeOrder } from '../src/game/market';
import { OPS, opArgs, type OpDef } from '../src/game/ops';
import { questBag, questBags } from '../src/game/parcels';
import { activeRuns, claim, defOf, newQuestSave, questStatus, questView, stepZones, talkBranches, talkTo } from '../src/game/quests';
import type { BigWorld } from '../src/game/realm/bigworld';
import { postsFrom } from '../src/game/realm/townreach';
import { townTick } from '../src/game/realm/townview';
import { checkName } from '../src/game/realm/wire';
import { questFor, scrollsOf } from '../src/game/townanswers/quests';
import { townAnswer } from '../src/game/townanswers';
import { parcelCards, parcelRow } from '../src/game/townanswers/tasks';
import { setTownWire, townWire } from '../src/game/townkit';
import { mendThanks, thank, thanksRows } from '../src/game/townthanks';
import { newTown } from '../src/game/townwork';
import type { DayPart } from '../src/render/daylight';
import { MARKET_GROUPS } from '../src/ui/marketgroups';
import { cardPages, liveOf, townCardHtml } from '../src/ui/towncard';
import { at } from './questkit';
import { peopled } from './r2live-kit';
import { BRYN, WICK, as, layOut, open } from './s36-kit';

const EIGHT = ['q_no_name', 'q_old_patient', 'q_twenty_three', 'q_three_answers', 'q_fair_day', 'q_left_over', 'q_truer_note', 'q_tibs_list'];
const GOALS = ['gear', 'cache', 'brew', 'c10', 'cook', 'disenchant', 'tan', 'firstcourse', 'embers'];
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A character past the goals these quests ask for, at `level`, with empty bags and an empty book. */
function dress(g: Game, level: number) {
  g.p.goalsDone = [...GOALS];
  g.p.xp.combat = xpForLevel(level);
  g.p.inv.fill(null);
  g.p.quests = newQuestSave();
}
/** A quest running at step `s` (the runs kept in the order a save has them in). */
function running(g: Game, id: string, s: number) {
  const a = { ...g.p.quests!.a, [id]: { s, c: 0, t: g.now } };
  g.p.quests!.a = Object.fromEntries(Object.entries(a).sort(([x], [y]) => (x < y ? -1 : 1)));
}
/** The town with nobody else about, at an hour. */
function town(level: number, part: DayPart = 'Day') {
  const g = peopled(0);
  g.monsters.length = 0;
  g.wallClock = () => at(part);
  dress(g, level);
  const heard: string[] = [];
  g.on('toast', (t: string) => heard.push(t));
  return { g, heard };
}
/** Beside a resident. */
function beside(g: Game, who: PersonId) {
  const p = PERSON[who].bodies.map((b) => g.residentAt(b.key)).find((x) => x)!;
  [g.p.x, g.p.y] = [p.x, p.y];
}

describe('two of the quests at once', () => {
  // RED. A word to a resident about one quest is an act every running quest hears (quests.ts `talkTo` -> `onAct`)
  it.each([
    ['a riddle that asks whom to see is not answered by another errand', 'Dusk', 'vault_clerk', ['q_left_over', 6], ['q_light_owed', 1]],
    ['nor by telling Dorcas of her patient', 'Day', 'apothecary', ['q_old_patient', 1], ['q_light_kept', 1]],
    ['nor is Pell told of the stones by a receipt', 'Day', 'registrar', ['q_light_owed', 2], ['q_three_answers', 2]],
  ] as const)('%s', (_, part, who, [spoken, s], [other, o]) => {
    const { g } = town(40, part);
    running(g, spoken, s);
    running(g, other, o);
    beside(g, who);
    expect(talkTo(g, who, spoken, spoken === 'q_light_owed' ? 'declare' : undefined)).toBe(true);
    expect([g.p.quests!.a[spoken].s, g.p.quests!.a[other].s]).toEqual([s + 1, o]);
  });

  // RED. The card shows the supper of `q_gate_sticks`; its button takes the taper and ends the last step of `q_tibs_list`
  it("the wardens' supper asked for at Dusk does not take the taper of Tib's list", () => {
    const { g, heard } = town(40, 'Dusk');
    running(g, 'q_gate_sticks', 6);
    running(g, 'q_tibs_list', 7);
    addMat(g.p.inv, 'food_rootstew', 2);
    addMat(g.p.inv, 'gift_taper', 1);
    beside(g, 'gate_wardens');
    expect(talkTo(g, 'gate_wardens', 'q_gate_sticks')).toBe(true);
    expect(heard).toEqual([QUEST.q_gate_sticks.steps[6].miss!.time]);
    expect([countMat(g.p.inv, 'gift_taper'), g.p.quests!.a.q_tibs_list.s]).toEqual([1, 7]);
  });

  // At Dusk, by the lantern, with the taper in hand, the card spoke of the other quest, which has to wait for Night
  it('of two steps at one person, the card shows the one that can be done now', () => {
    const { g } = town(40, 'Dusk');
    running(g, 'q_gate_sticks', 6);
    running(g, 'q_tibs_list', 7);
    addMat(g.p.inv, 'gift_taper', 1);
    expect(questFor(g, 'gate_wardens')!.id).toBe('q_tibs_list');
  });

  // With a riddle that asks whom to see, every card said "Ask" and none gave its own quest, scroll or not
  it('whoever has a scroll over their head has something for it on their card', () => {
    const { g } = town(14);
    running(g, 'q_light_owed', 1);
    const scrolls = [...scrollsOf(g)];
    expect(scrolls).toContain('trader');
    expect(scrolls.filter((who) => questFor(g, who)?.id === 'q_light_owed')).toEqual([]);
  });

  // quests2.md §6b: "`haul` always finds a bag for a hub a running step asks for". One Fair Day may be done by the beast
  // instead, yet its bag (Sallowmere, 700 tiles by road) came first, and whoever carries it can take no other
  it('a bag for Hollin Cross waits, whatever One Fair Day asks for', () => {
    const { g } = town(18);
    running(g, 'q_fair_day', 4);
    running(g, 'q_left_over', 0);
    expect(questBag(g, g.now)).toBe('hollin_cross');
  });

  // The worst of them. Kit's card had one row for all the parcels that wait, the one that pays most, and `questBag` counted a
  // parcel it did not show as one to take. On a living realm two or three wait nearly always, and the nearest hub (Hollin Cross)
  // pays least: Nothing Left Over cannot leave its first step, nor One Fair Day its fifth by the road
  it.each([['q_left_over', 0, 'hollin_cross'], ['q_fair_day', 4, 'sallowmere']] as const)('%s: with other parcels waiting, the card gives one for the hub the step asks for', (id, s, hub) => {
    const { g } = town(18);
    running(g, id, s);
    (g.s.town ??= newTown()).parcels = [
      { id: 1, by: g.s.agents[0]?.id ?? 'a1', name: 'Corric', to: hub, gold: 41, at: g.now },
      { id: 2, by: 'a2', name: 'Lucky', to: hub === 'sallowmere' ? 'hollin_cross' : 'sallowmere', gold: 108, at: g.now },
    ];
    g.s.time += 1;
    townTick(g);
    setTownWire(g, { ...townWire(g), posts: [['hollin_cross', 'Hollin Cross', 816, 1164, 388, 13], ['sallowmere', 'Sallowmere', 568, 1516, 711, 5]] });
    const act = parcelRow(g, g.now)!.act!;
    expect(act.op).toBe('parcelTake');
    const to = act.args[0] === 0 ? questBag(g, g.now) : g.s.town.parcels.find((p) => p.id === act.args[0])!.to;
    expect(to).toBe(hub);
  });

  it('two hubs asked for: a row each, two at most; the one taken is the one pressed; the realm refuses a hub no quest asks for', () => {
    const { g } = town(18);
    for (const [id, s] of [['q_fair_day', 4], ['q_left_over', 0], ['q_tibs_list', 1]] as const) running(g, id, s);
    beside(g, 'courier');
    g.s.time += 1;
    townTick(g);
    const take = (...args: unknown[]) => OPS.parcelTake.ok!((OPS.parcelTake as OpDef).run(g, ...opArgs(OPS.parcelTake, args, g)!) as string);
    expect(questBags(g, g.now)).toEqual(['hollin_cross', 'scorchwell', 'sallowmere']);
    const rows = townAnswer(g, 'courier', g.now).rows;
    expect(rows.map((r) => [r.id, r.act?.args])).toMatchObject([['parcel', [0, 'hollin_cross']], ['parcel:1', [0, 'scorchwell']]]);
    expect(rows.length).toBeLessThanOrEqual(3);
    expect([take(0, 'gullwick'), g.s.town?.parcels ?? []]).toEqual(['gone', []]);
    expect(take(...rows[1].act!.args)).toBeNull();
    expect(g.s.town!.parcels).toMatchObject([{ by: 'town', to: 'scorchwell', gold: 0 }]);
    // one at a time
    expect([take(0, 'hollin_cross'), take(0)]).toEqual(['blocked', 'blocked']);
    expect(parcelCards(g, g.now)).toHaveLength(1);
  });

  it('whatever runs, whoever has a scroll has its matter first on the card, and a riddle\'s question is a button more', () => {
    const { g } = town(45, 'Day');
    const about: Record<string, PersonId[]> = {};
    for (const riddle of [undefined, 'q_light_owed'])
      for (const d of QUESTS.filter((x) => 'person' in x.giver && x.id !== riddle))
        d.steps.forEach((_, s) => {
          g.p.quests = { ...newQuestSave(), ch: { q_light_owed: 'leave' }, d: riddle ? [] : ['q_light_owed'] };
          running(g, d.id, s);
          if (riddle) running(g, riddle, 1);
          const asks = activeRuns(g).filter(([x, run]) => x.steps[run.s]?.guess && talkBranches(x.steps[run.s]).length).map(([x]) => x.id);
          expect(asks.includes('q_light_owed')).toBe(!!riddle || (d.id === 'q_light_owed' && s === 1));
          for (const who of scrollsOf(g)) {
            const row = questFor(g, who)!;
            expect([row.acts[0].label, row.id], `${d.id} ${s} ${who}`).not.toContain('Ask');
            expect(row.id === d.id || row.acts[0].op === 'questAccept', `${d.id} ${s} ${who}: ${row.id}`).toBe(true);
            expect(row.acts.filter((a) => a.label.startsWith('Ask about ')).map((a) => a.args[1]), `${d.id} ${s} ${who}`).toEqual(asks);
            (about[row.acts[0].op] ??= []).push(who);
          }
        });
    expect(Object.keys(about).sort()).toEqual(['questAccept', 'questHandOver', 'townTalk']);
  });

  it('what can be done now, then a hand-over that is short, then an offer', () => {
    const { g } = town(40);
    running(g, 'q_truer_note', 4);
    beside(g, 'smith');
    expect(questFor(g, 'smith')).toMatchObject({ id: 'q_truer_note', acts: [{ op: 'questHandOver', why: 'You do not carry them all.' }] });
    running(g, 'q_gate_sticks', 3);
    addMat(g.p.inv, 'bar_iron', 6);
    expect(questFor(g, 'smith')).toMatchObject({ id: 'q_gate_sticks', acts: [{ op: 'questHandOver' }] });
    expect(questFor(g, 'smith')!.acts[0].why).toBeUndefined();
    g.p.quests = newQuestSave();
    expect(questFor(g, 'smith')).toMatchObject({ id: 'q_truer_note', acts: [{ op: 'questAccept' }] });
  });

  it('goods two of them want are counted twice, and handing in one leaves the other its own', () => {
    const { g } = town(40, 'Dusk');
    running(g, 'q_truer_note', 6);
    running(g, 'q_tibs_list', 7);
    addMat(g.p.inv, 'bar_cobalt', 3);
    addMat(g.p.inv, 'gift_taper', 1);
    beside(g, 'smith');
    expect(talkTo(g, 'smith', 'q_truer_note')).toBe(true);
    expect([questStatus(g, 'q_truer_note'), countMat(g.p.inv, 'bar_cobalt'), countMat(g.p.inv, 'gift_taper')]).toEqual(['ready', 0, 1]);
  });
});

describe('what the screen says', () => {
  // The three ruins of the starting land are in The Greenwood (one 170 tiles from the well); the pinned step said "Head to the
  // Mirefen or The Ashen Reach" to a player of level 18, and goes on saying it beside a ruin (questtown.ts `zones`)
  it('the ruins of Nothing Left Over: the land the nearest one stands in is among those pointed at', () => {
    const { g } = town(18);
    running(g, 'q_left_over', 1);
    const t = g.world.towns![0];
    const big = (g.world as unknown as { big: { sitesIn(a: number, b: number, c: number, d: number): { kind: string; x: number; y: number }[] } }).big;
    const ruins = big.sitesIn(t.x - 300, t.y - 300, t.x + 300, t.y + 300).filter((s) => s.kind === 'ruin');
    ruins.sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y));
    const def = defOf(g, 'q_left_over')!;
    expect(stepZones(g, def, def.steps[1])).toContain(g.world.zoneAt(ruins[0].x, ruins[0].y));
    // (every land with a ruin within that reach, the nearest first)
    const lands = [...new Set(ruins.map((s) => g.world.zoneAt(s.x, s.y)))];
    expect(stepZones(g, def, def.steps[1]).slice(0, lands.length)).toEqual(lands);
  });

  it("the residents' quests name the lands where their places, hubs and beasts stand", () => {
    const { g } = town(18);
    const t = g.world.towns![0];
    const lairs = g.world.spawnersIn(t.x - 320, t.y - 320, t.x + 320, t.y + 320);
    const posts = postsFrom((g.world as unknown as { big: BigWorld }).big, t);
    let seen = 0;
    for (const def of QUESTS) {
      if (!('person' in def.giver)) continue;
      for (const st of def.steps)
        for (const c of 'any' in st.goal ? st.goal.any : [st.goal]) {
          if (!('act' in c) || !c.id) continue;
          const post = c.act === 'haul' ? posts.find((p) => p[0] === c.id) : undefined;
          const near = c.act === 'kill' ? lairs.filter((s) => s.def.id === c.id).sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0] : undefined;
          const spot = post ? { x: post[2], y: post[3] } : near ?? (c.act === 'use' ? g.world.placeSpot?.(c.id, true) : undefined);
          if (!spot) continue;
          seen++;
          expect(def.zones, `${def.id}: ${c.act} ${c.id}`).toContain(g.world.zoneAt(spot.x, spot.y));
        }
    }
    expect(seen).toBeGreaterThan(9);
  });

  // The Trading Post listed no leather and no hone. The third step of One Fair Day can only be done from the bag's right-click
  // menu; the hone A Truer Note says to buy cannot be bought at all by who has none
  it('what a step asks to buy or sell on the Trading Post is on its list', () => {
    const list = MARKET_GROUPS.flatMap(([, ids]) => ids);
    const asked = EIGHT.flatMap((id) => QUEST[id].steps).flatMap((s) => ('any' in s.goal ? s.goal.any : [s.goal])).flatMap((c) => ('act' in c && (c.act === 'buy' || c.act === 'sell') && c.id ? [c.id] : []));
    expect(asked).toContain('hide');
    expect(asked.filter((id) => !list.includes(id))).toEqual([]);
  });

  it('no riddle tells its hour before the hint that names it; then it counts down; a chain always does', () => {
    const { g } = town(45);
    let seen = 0;
    for (const def of QUESTS) {
      const s = def.steps.findIndex((st) => st.when?.part);
      if (s < 0 || def.kind === 'rite') continue;
      g.p.quests = newQuestSave();
      running(g, def.id, s);
      const wait = (p: number) => ((g.p.quests!.a[def.id].p = p), questView(g, def.id)!.waitPart);
      const part = def.steps[s].when!.part![0];
      if (questStatus(g, def.id) !== 'active') continue;
      seen++;
      if (def.kind === 'chain') expect(wait(0), def.id).toBe(part);
      else expect([wait(0), wait(NUDGE_AT[0]), wait(NUDGE_AT[1])], def.id).toEqual([undefined, undefined, part]);
    }
    expect(seen).toBeGreaterThan(12);
  });

  it('no fact of a riddle is on any card, but among the answers Ressa offers', () => {
    for (const id of EIGHT.filter((x) => QUEST[x].kind === 'riddle')) {
      const { g } = town(40);
      running(g, id, 0);
      const step = QUEST[id].steps[0].text;
      const told = QUEST[id].facts!.filter((f) => step.includes(f.v) || SEATS.some((s) => JSON.stringify(questFor(g, s) ?? '').includes(f.v)));
      expect(told.map((f) => f.kind), id).toEqual(id === 'q_twenty_three' ? ['who'] : []);
    }
  });
});

describe('the chests', () => {
  it.each(EIGHT)('%s: one piece, of its slot, no better than its band allows, at levels 5, 20 and 40', (id) => {
    const { g } = town(5);
    const def = QUEST[id];
    const small = typeof def.reward.chest === 'object' && def.reward.chest.small;
    for (const level of [5, 20, 40]) {
      dress(g, level);
      running(g, id, def.steps.length);
      expect(claim(g, id)).toBe(true);
      const got = g.p.inv.flatMap((e) => (e?.kind === 'item' ? [e.item] : []));
      expect(got).toHaveLength(1);
      expect(got[0].ilvl).toBe(Math.max(def.band[1], Math.min(level, def.band[1] + 6)));
      expect(got[0].rarity).toBeGreaterThanOrEqual(!small && got[0].ilvl >= 30 ? 3 : 2);
      expect([claim(g, id), questStatus(g, id)]).toEqual([false, 'done']);
    }
  });
});

describe('names', () => {
  it('what a character may be called holds nothing a page or a save could trip on', () => {
    for (const bad of ['<b>x</b>', '"><img src=x>', 'a\u202Eb', '\u0000ab', 'x'.repeat(17), '\uD83D\uDDE1ab', '&lt;', "O'Neil", '{names}', '12', ' ', '\n']) expect(checkName(bad), bad).toHaveProperty('why');
  });
  it('a damaged save with others in it: escaped on the wall, `$&` and the like as they are, no name twice', () => {
    const odd = ['<img src=x onerror=1>', '$& $1 $`', '__proto__', 'constructor', '{lamps}', '"\'&'];
    const { g } = town(10);
    const town1 = (g.s.town ??= newTown());
    town1.thanks = mendThanks({ q_no_name: { n: 9, names: [...odd, ...odd] } });
    g.s.time += 1;
    townTick(g);
    const pages = cardPages('fingerpost', liveOf(g));
    expect(pages.at(-1)).toMatchObject({ key: 'names', names: odd, more: 3 });
    const html = townCardHtml('fingerpost', pages, 'names', 'constructor');
    expect(html).not.toMatch(/<img/);
    expect(html).toContain('<li class="gold">constructor</li>');
    expect(html).toContain('<li>$&amp; $1 $`</li>');
  });
  it('500 claims of each: eight names, the count, and a wire no longer than after eight', () => {
    const [few, many] = [newTown(), newTown()];
    for (const id of EIGHT) for (let k = 0; k < 500; k++) (k < 8 && thank(few, id, `Adventurer ${100 + k}`), thank(many, id, `Adventurer ${100 + k}`));
    const bytes = (t: typeof few) => JSON.stringify(thanksRows(t)).length;
    expect(bytes(many) - bytes(few)).toBe(2 * EIGHT.length);
    expect(many.thanks!.q_no_name).toMatchObject({ n: 500 });
    const live = { lamps: 33, pot: [], me: 'x', thanks: new Map(thanksRows(many)!.map(([q, n, names]) => [q, { n, names }])) };
    expect(townCardHtml('vault_step', cardPages('vault_step', live), 'names', 'x')).toContain('And 492 before them.');
  });
});

describe('two players on one realm', () => {
  it('the same quest at the same moment: gifts, bags, claims and names; full bags; one of them sets it aside on the road', async () => {
    const home = mkdtempSync(join(tmpdir(), 'hm-qa-q2-'));
    dirs.push(home);
    const o = await open(home, { folk: 4 });
    const g = o.host.game;
    g.wallClock = () => at('Day');
    const both = [WICK, BRYN];
    await o.host.join(WICK, 'Wick');
    await o.host.join(BRYN, 'Bryn');
    const op = (pid: string, name: string, ...args: unknown[]) => o.host.op(pid, name, args).err;
    const stand = (pid: string, who: PersonId) => as(o.host, pid, (g) => beside(g, who));
    const second = () => ((g.s.time += 1), as(o.host, WICK, (g) => townTick(g)));
    for (const p of both) as(o.host, p, (g) => (dress(g, 20), running(g, 'q_fair_day', 5), void addMat(g.p.inv, 'hide', 10)));
    for (const p of both) stand(p, 'trader');
    for (let i = 0; i < 60; i++) o.host.tick();

    // room for 15 hides, 20 given: both count
    (g.s.town ??= newTown()).marks.awnings.pts = 105;
    for (const p of both) stand(p, 'trader');
    expect(both.map((p) => op(p, 'questHandOver', 'q_fair_day'))).toEqual([null, null]);
    expect(g.s.town.marks.awnings.pts).toBe(120);
    expect(both.map((p) => as(o.host, p, (g) => [questStatus(g, 'q_fair_day'), countMat(g.p.inv, 'hide')]))).toEqual([['ready', 0], ['ready', 0]]);

    // bags full to the last slot: the chest goes to the mailbox, once
    for (const p of both) as(o.host, p, (g) => g.p.inv.forEach((_, i) => void (g.p.inv[i] = { kind: 'item', item: makeItem(new RNG(i + 1), 'sword', 1, 5, 0) })));
    expect([...both, ...both].map((p) => op(p, 'questClaim', 'q_fair_day'))).toEqual([null, null, 'refused', 'refused']);
    expect(both.map((p) => as(o.host, p, (g) => mailboxOf(g).items.length))).toEqual([1, 1]);
    expect(g.s.town.thanks).toEqual({ q_fair_day: { n: 2, names: ['Bryn', 'Wick'] } });

    // a bag each; the one who set the quest aside on the way gets nothing for it, and another bag when they take it again
    for (const p of both) as(o.host, p, (g) => (dress(g, 20), running(g, 'q_left_over', 0)));
    second();
    for (const p of both) stand(p, 'courier');
    expect([op(WICK, 'parcelTake', 0), op(BRYN, 'parcelTake', 0), op(BRYN, 'parcelTake', 0)]).toEqual([null, null, 'gone']);
    expect(op(WICK, 'questAbandon', 'q_left_over')).toBeNull();
    const post = townWire(g).posts!.find((x) => x[0] === 'hollin_cross')!;
    for (const p of both) as(o.host, p, (g) => void ([g.p.x, g.p.y] = [post[2], post[3]]));
    second();
    expect(both.map((p) => as(o.host, p, (g) => g.p.quests!.a.q_left_over.s))).toEqual([0, 1]);
    g.s.town.parcels = [];
    expect(op(WICK, 'questAccept', 'q_left_over')).toBeNull();
    stand(WICK, 'courier');
    expect(op(WICK, 'parcelTake', 0)).toBeNull();
    expect(g.s.town.parcels).toMatchObject([{ to: 'hollin_cross', by: 'town' }]);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);

  // RED. quests2.md §3 C1: "the order rests on the book and counts when it fills". The realm runs on without its player, the
  // order fills, the gold waits for them, and the step still says 0 of 2 (game.ts `onTrade` asks for an actor who is in)
  it('an order that fills while its player is away counts for the step that asked for it', async () => {
    const home = mkdtempSync(join(tmpdir(), 'hm-qa-q2-'));
    dirs.push(home);
    const o = await open(home, { folk: 4 });
    const g = o.host.game;
    await o.host.join(WICK, 'Wick');
    const t = g.world.towns![0];
    as(o.host, WICK, (g) => {
      dress(g, 14);
      running(g, 'q_fair_day', 2);
      addMat(g.p.inv, 'leather_barktan', 2);
      [g.p.x, g.p.y] = [t.x + t.plan.arrive[0] + 0.5, t.y + t.plan.arrive[1] + 0.5];
    });
    const post = () => g.world.stations.find((s) => s.id === 'market' && Math.hypot(s.x - t.x, s.y - t.y) < 60);
    for (let i = 0; i < 80 && !post(); i++) o.host.tick();
    as(o.host, WICK, (g) => void ([g.p.x, g.p.y] = [post()!.x + 0.5, post()!.y + 0.5]));
    expect(o.host.op(WICK, 'marketSell', ['leather_barktan', 500, 2]).err).toBeNull();
    await o.host.leave(WICK);
    // (the book serves the cheapest first: whatever the realm's own have on sale under the player's two is bought along)
    const asked = g.s.market.orders.reduce((n, x) => n + (x.mat === 'leather_barktan' && x.side === 'sell' ? x.qty : 0), 0);
    // (nobody buys their own: the buyer is one with none on sale)
    const buyer = g.s.agents.find((b) => !g.s.market.orders.some((x) => x.owner === b.id && x.mat === 'leather_barktan'))!;
    placeOrder(g.s.market, g.settlement, g.now, buyer.id, 'buy', 'leather_barktan', 500, asked);
    expect(g.s.market.orders.filter((x) => x.mat === 'leather_barktan')).toEqual([]);
    const ch = await o.host.join(WICK);
    for (let i = 0; i < 40; i++) o.host.tick();
    await o.close();
    expect(ch.quests!.a.q_fair_day.s).toBe(3);
  }, 60_000);
});

describe('realms of before', () => {
  it.each(['realm-v0215', 'realm-b1'])('%s opens, its players take a quest, claim it, and the name is on the wall after a restart', async (file) => {
    const home = mkdtempSync(join(tmpdir(), 'hm-qa-q2-'));
    dirs.push(home);
    await layOut(home, JSON.parse(readFileSync(new URL(`./fixtures/${file}.json`, import.meta.url), 'utf8')));
    let o = await open(home);
    const ch = await o.host.join(WICK);
    const [gold, inv] = [ch.gold, JSON.stringify(ch.inv)];
    for (let i = 0; i < 40; i++) o.host.tick();
    expect(o.host.game.s.town?.thanks).toBeUndefined();
    expect(JSON.stringify(ch.inv)).toBe(inv);
    as(o.host, WICK, (g) => {
      g.p.goalsDone = [...new Set([...g.p.goalsDone, ...GOALS])];
      g.p.xp.combat = xpForLevel(12);
    });
    expect(o.host.op(WICK, 'questAccept', ['q_no_name']).err).toBeNull();
    as(o.host, WICK, (g) => void (g.p.quests!.a.q_no_name.s = 2));
    expect(o.host.op(WICK, 'questClaim', ['q_no_name']).err).toBeNull();
    expect(ch.gold - gold).toBe(70);
    expect(o.errors).toEqual([]);
    await o.close();
    o = await open(home);
    expect(o.host.game.s.town!.thanks).toEqual({ q_no_name: { n: 1, names: [ch.name] } });
    expect(o.errors).toEqual([]);
    await o.close();
  }, 60_000);
});
