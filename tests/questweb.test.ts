// The three threads (docs/design/quests4.md, quests4-build.md): the eight quests of the threads, each played whole
// with the player's own clicks and buttons, in the solo game and in the realm's town; each riddle from what its card says
// alone, with every wrong guess answered; the kiln's ten pieces; and the levels the Questbook tells.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { WARE } from '../src/data/kiln';
import { PLACE } from '../src/data/places';
import { QUEST_BY_ID } from '../src/data/questchat';
import { QUEST, REALM_CLOSED_QUESTS, REALM_QUEST, STAND_INS, type QuestDef } from '../src/data/quests';
import { WEB_QUESTS, WEB_THREADS } from '../src/data/questweb';
import { xpForLevel, type SkillId } from '../src/data/skills';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { Game } from '../src/game/game';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { clayCut } from '../src/game/kiln';
import { fireAt } from '../src/game/kilnfire';
import { MONSTER } from '../src/data/monsters';
import { REALM2_PLACES, REALM2_REGIONS } from '../src/data/realm2';
import { REALM_OPEN } from '../src/data/realmclosed';
import { noteBeast } from '../src/game/beastlore';
import type { Monster } from '../src/game/game';
import { lampHung, lampLit, lookoutView } from '../src/game/places';
import { act } from '../src/game/ops';
import { accept, claim, defOf, gates, handOverTo, newQuestSave, offer, questStatus, questView, tickQuests } from '../src/game/quests';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import { newGame } from '../src/game/save';
import { bookHtml, questbookModel } from '../src/ui/questbook';
import type { DayPart } from '../src/render/daylight';
import { GOAL_ORDER } from '../src/game/goals';
import { clickPlace, hear, hero, reload, SEED, setPart, standAt } from './questkit';
import { peopled } from './r2live-kit';

const [FEATHER, POT, SMELL, STRAW, SHELL, COLD, STAR, LIGHT, HOLDS] = WEB_QUESTS.map((d) => d.id);
const PARTS: DayPart[] = ['Dawn', 'Day', 'Dusk', 'Night'];
const level = (g: Game, s: SkillId, n: number) => void (g.p.xp[s] = xpForLevel(n));

/** The same player in either world: past the guided goals, these levels, empty bags. */
function solo(cl: number, kiln = 1): Game {
  const g = hero(cl);
  g.p.inv.fill(null);
  g.monsters.length = 0;
  if (kiln > 1) level(g, 'kilncraft', kiln);
  return g;
}
function realm(cl: number, kiln = 1): Game {
  const g = peopled(0);
  g.monsters.length = 0;
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  level(g, 'combat', cl);
  g.p.inv.fill(null);
  if (kiln > 1) level(g, 'kilncraft', kiln);
  setPart(g, 'Day');
  return g;
}
const WORLDS = [['solo', solo], ['the realm', realm]] as const;

/** Beside whom a step gives to: their person in the realm's town, their station in the solo game. */
function beside(g: Game, who: PersonId) {
  const at = g.chunked ? PERSON[who].bodies.map((b) => g.residentAt(b.key)).find((x) => x) : null;
  if (at) return void ([g.p.x, g.p.y] = [at.x, at.y]);
  const st = g.world.stations.find((s) => s.id === STAND_INS[who].station)!;
  standAt(g, st.x, st.y);
}
/** The click on a named place, wherever it stands (a chunked realm wakes the ground first). */
function visit(g: Game, id: string) {
  if (g.chunked) {
    const p = g.world.placeSpot!(id, true)!;
    [g.p.x, g.p.y] = [p.x + 0.5, p.y + 0.5];
    for (let i = 0; i < 60 && !g.world.places!.some((s) => s.id === id); i++) (g.update(1 / 30), (g.monsters.length = 0));
  }
  clickPlace(g, id);
}
const at = (g: Game, id: string) => g.p.quests!.a[id].s;
const row = (id: string): QuestDef => QUEST[id];

describe('the rows', () => {
  it('one thread each at most, in an order their needs agree with', () => {
    const web = new Set(WEB_QUESTS.map((d) => d.id));
    // (quests5.md: a thread is of the web or round the walls, never of both)
    const [own, walls] = [WEB_THREADS.filter((ids) => web.has(ids.at(-1)!)), WEB_THREADS.filter((ids) => !web.has(ids.at(-1)!))];
    expect(own.flat().sort()).toEqual([...web].sort());
    // (a thread may start at a quest another thread holds, as the far hand does; what no thread may do is have a quest follow in two)
    const after = WEB_THREADS.flatMap((ids) => ids.slice(1));
    expect(new Set(after).size).toBe(after.length);
    for (const ids of walls) ids.forEach((id, i) => i && expect(row(id).needs?.quests, id).toContain(ids[i - 1]));
    for (const ids of own) ids.forEach((id, i) => expect(row(id).needs?.quests ?? [], id).toEqual(id === LIGHT ? [SHELL, COLD, STAR] : id === HOLDS ? [POT] : i ? [ids[i - 1]] : []));
  });
  it('each says who the giver is, at a station the giver has in both worlds', () => {
    const g = solo(1);
    for (const d of WEB_QUESTS) {
      const giver = d.giver as { person: PersonId; station: string };
      expect(giver.station, d.id).toBe(PERSON[giver.person].station);
      expect(g.world.stations.some((s) => s.id === giver.station), d.id).toBe(true);
      expect(d.gloss![0].startsWith(`${PERSON[giver.person].name}: `), d.gloss![0]).toBe(true);
    }
  });
});

describe('where the blue clay is', () => {
  for (const [name, make] of WORLDS)
    it(`${name}: the words of the step and of both hints say where that world has it`, () => {
      const g = make(30, 22);
      const where = g.chunked ? 'beside a Trout Run in Briarholt, far east of Brindlehollow' : 'by the pool west of Thistledown Croft, just before the fen';
      const straw = defOf(g, STRAW)!;
      for (const s of [straw.steps[0].text, straw.nudges![0], defOf(g, SMELL)!.nudges![1]]) {
        expect(s).toContain(`dug ${where}.`);
        expect(s.length).toBeLessThanOrEqual(s === straw.steps[0].text ? 100 : 230);
      }
      expect(straw.nudges![1]).toBe(row(STRAW).nudges![1]);
      expect(defOf(g, SMELL)!.nudges![0]).toBe(g.chunked ? row(SMELL).nudges![0].replace('the Greenwood', 'Brindle Vale') : row(SMELL).nudges![0]);
    });
  it('the realm: no hint of an open quest sends anyone to the Greenwood, a land it does not have', () => {
    const says = Object.values(REALM_QUEST).filter((q) => !REALM_CLOSED_QUESTS.has(q.id)).flatMap((q) => [...(q.nudges ?? []), ...q.steps.map((s) => s.text)].map((t) => `${q.id}: ${t}`));
    expect(says.length).toBeGreaterThan(100);
    expect(says.filter((t) => t.includes('Greenwood'))).toEqual([]);
    for (const site of ['gw_beetree', 'gw_cairn', 'gw_lookout']) expect(REALM2_PLACES.find((p) => p.id === site)?.land, site).toBe('A');
    expect(REALM2_REGIONS.find((r) => r.id === 'A')!.name).toBe('Brindle Vale');
  });
  it('the realm: the nearest is as the words say, a Trout Run of Briarholt, east of the town', () => {
    const w = buildHarnessWorld(harnessRealm());
    const hub = w.big.plan.hub('brindlehollow')!;
    const cuts = w.big
      .nodesIn(hub.x - 300, hub.y - 300, hub.x + 300, hub.y + 300)
      .filter((n) => clayCut(w.big, n)?.clay === 'clay_blue')
      .sort((a, b) => Math.hypot(a.x - hub.x, a.y - hub.y) - Math.hypot(b.x - hub.x, b.y - hub.y));
    const [near] = cuts;
    expect([near.def.id, w.landAt!(near.x, near.y)]).toEqual(['fish_trout', 'Briarholt']);
    expect(near.x - hub.x).toBeGreaterThan(3 * Math.abs(near.y - hub.y));
  });
});

describe('who is offered them', () => {
  for (const [name, make] of WORLDS)
    it(`${name}: the level, the skill and the quest before, each alone enough to refuse`, () => {
      const g = make(60, 60);
      expect(WEB_QUESTS.map((d) => questStatus(g, d.id))).toEqual(['available', 'available', 'available', 'locked', 'locked', 'locked', 'locked', 'locked', 'locked']);
      accept(g, POT);
      g.p.quests!.a[POT].s = row(POT).steps.length;
      expect(claim(g, POT)).toBe(true);
      expect(questStatus(g, STRAW)).toBe('available');
      level(g, 'combat', 17);
      expect(questStatus(g, STRAW)).toBe('locked');
      level(g, 'combat', 18);
      level(g, 'kilncraft', 21);
      expect([STRAW, SMELL].map((id) => questStatus(g, id))).toEqual(['locked', 'available']);
      level(g, 'kilncraft', 15);
      expect(questStatus(g, SMELL)).toBe('locked');
      const low = make(8, 60);
      expect([FEATHER, POT, SMELL].map((id) => questStatus(low, id))).toEqual(['available', 'available', 'locked']);
      expect(offer(make(9, 16)).some((d) => d.id === SMELL)).toBe(true);
    });
  it('an older quest of a resident still waits for the town they live in', () => {
    const g = solo(60, 60);
    for (const id of ['q_no_name', 'q_old_patient', 'q_fair_day', 'q_gate_sticks', 'q_cold_morning']) expect(questStatus(g, id), id).toBe('locked');
  });
});

/** What a riddle's card has said by its second hint: every fact must be found in it, and nothing else is read below. */
const told = (d: QuestDef) => [d.clue!, ...d.nudges!].join(' ');

describe('the riddles, from their cards alone', () => {
  for (const [name, make] of WORLDS)
    for (const id of [FEATHER, SMELL, COLD])
      it(`${name}: ${id}, every wrong guess answered, solved at each of its hours`, () => {
        const d = defOf(make(46, 24), id)!;
        const st = d.steps[0];
        const text = told(d);
        // read off the card, not off the row: the good, the place and the hours it names
        const good = Object.values(MAT).filter((m) => m.name.length > 5 && d.nudges![1].startsWith(`1 ${m.name},`))[0];
        const place = Object.values(PLACE).filter((p) => d.nudges![1].includes(p.name.replace(/^The /, '')))[0];
        const parts = PARTS.filter((p) => d.nudges![1].includes(`at ${p}`));
        expect([good?.id, place?.id, parts]).toEqual([st.holding![0].id, st.where!.site, st.when!.part]);
        for (const f of d.facts!) expect(text.toLowerCase(), f.v).toContain(f.v.toLowerCase().replace(/^the /, ''));
        for (const part of parts) {
          const g = make(46, 24);
          if (id === COLD) g.p.quests = { ...newQuestSave(), d: [FEATHER] };
          expect(accept(g, id)).toBe(true);
          const heard = hear(g);
          const said = () => heard.splice(0).filter((x) => Object.values(st.miss!).includes(x));
          // the right place and hour, empty hands
          setPart(g, part);
          visit(g, place.id);
          expect(said()).toEqual([st.miss!.items]);
          // the right good at every wrong hour
          addMat(g.p.inv, good.id, 1);
          for (const wrong of PARTS.filter((p) => !parts.includes(p))) {
            setPart(g, wrong);
            visit(g, place.id);
            expect(said(), wrong).toEqual([st.miss!.time]);
          }
          // the right good and hour at a wrong place
          setPart(g, part);
          visit(g, 'gw_cairn');
          expect(said()).toEqual([st.miss!.place]);
          expect([at(g, id), countMat(g.p.inv, good.id)]).toEqual([0, 1]);
          visit(g, place.id);
          expect([questStatus(g, id), countMat(g.p.inv, good.id)]).toEqual(['ready', 0]);
          expect(claim(g, id)).toBe(true);
          expect(questStatus(g, id)).toBe('done');
        }
      });
  it('what the adventurers say of a riddle aloud, taken or solved, names nothing that only a hint names', () => {
    const kept = { [FEATHER]: /bird|kite|\bpinion|lookout|dawn/i, [SMELL]: /flask|kiln|glaz|\bbees?\b|sting|\boak\b|dusk|night/i, [COLD]: /rimebell|flower|herb|lookout|dusk|evening|whitewold|ridges/i };
    for (const [id, words] of Object.entries(kept)) for (const line of [...QUEST_BY_ID[id].accept!, ...QUEST_BY_ID[id].claim]) expect(line, id).not.toMatch(words);
  });
  it('the hen\'s feather is no answer to the first', () => {
    const g = solo(5);
    accept(g, FEATHER);
    addMat(g.p.inv, 'hen_feather', 3);
    setPart(g, 'Dawn');
    const heard = hear(g);
    visit(g, 'gw_lookout');
    expect(heard).toContain(row(FEATHER).steps[0].miss!.items);
    expect(countMat(g.p.inv, 'hen_feather')).toBe(3);
  });
  it('the flask and the old patient\'s dressing: one visit at Dusk with both ends both, each taking its own', () => {
    const g = realm(24, 24);
    accept(g, SMELL);
    expect(accept(g, 'q_old_patient')).toBe(true);
    addMat(g.p.inv, 'ware_flask_glazed', 1);
    addMat(g.p.inv, 'weaver_silk', 3);
    setPart(g, 'Dusk');
    visit(g, 'gw_beetree');
    expect([at(g, SMELL), at(g, 'q_old_patient'), countMat(g.p.inv, 'ware_flask_glazed'), countMat(g.p.inv, 'weaver_silk')]).toEqual([1, 1, 0, 0]);
  });
});

/**
 * A batch set, fed and drawn by the kiln's own ops, a log each time the fire is low or sinking, as the hint says.
 * `steady`: Oak up to the colour and Pine to hold it there; else Oak alone, which leaps past straw.
 */
function fire(g: Game, ware: string, steady: boolean) {
  const st = g.world.stations.find((s) => s.id === 'kiln') ?? g.world.station('yard');
  standAt(g, st.x, st.y);
  addMat(g.p.inv, 'log_oak', 30);
  addMat(g.p.inv, 'log_pine', 30);
  expect(act(g, 'kilnSet', ware)).toBe('ok');
  for (let i = 0; i < 4000; i++) {
    const f = fireAt(g.p.kiln!, WARE[ware], g.level('kilncraft'), g.now);
    if (f.done) break;
    if (!f.burning && (f.cue === 'low' || f.cue === 'sinking')) expect(act(g, 'kilnFeed', steady && f.held ? 'log_pine' : 'log_oak')).toBe('ok');
    g.p.hp = g.stats.maxHp;
    for (let k = 0; k < 10; k++) g.update(0.1);
  }
  for (const id of ['log_oak', 'log_pine']) removeMat(g.p.inv, id, countMat(g.p.inv, id));
  const had = countMat(g.p.inv, ware);
  expect(act(g, 'kilnDraw')).toBe('ok');
  return countMat(g.p.inv, ware) - had;
}

describe('the chains, step by step', () => {
  for (const [name, make] of WORLDS) {
    it(`${name}: A Pot With a Lid`, () => {
      const g = make(3, 4);
      expect(accept(g, POT)).toBe(true);
      addMat(g.p.inv, 'clay_red', 16);
      for (let i = 0; i < 16; i++) g.act('gather', 'clay_red', 1);
      expect(at(g, POT)).toBe(1);
      expect(fire(g, 'ware_crock', false)).toBeGreaterThanOrEqual(8);
      expect(at(g, POT)).toBe(2);
      // a stew and a fish are one count, whatever the mix
      g.act('cook', 'food_rootstew', 1);
      g.act('cook', 'food_trout', 1);
      expect(at(g, POT)).toBe(2);
      g.act('cook', 'food_minnow', 1);
      expect(at(g, POT)).toBe(3);
      const far = g.world.stations.find((s) => s.id === 'market')!;
      standAt(g, far.x + 9, far.y + 9);
      expect(handOverTo(g, POT)).toMatch(/Ressa/);
      beside(g, 'innkeeper');
      expect(questView(g, POT)!.handOver).toBe('Hand 4 Hearth Crocks to Ressa');
      const had = countMat(g.p.inv, 'ware_crock');
      expect(handOverTo(g, POT)).toBe(true);
      expect([questStatus(g, POT), countMat(g.p.inv, 'ware_crock')]).toEqual(['ready', had - 4]);
      expect(claim(g, POT)).toBe(true);
    });

    it(`${name}: Held to Straw: a batch that wandered does not count, a true one does; Hilde wants both her goods`, () => {
      const g = make(30, 22);
      g.p.quests = { ...newQuestSave(), d: [POT] };
      expect(accept(g, STRAW)).toBe(true);
      addMat(g.p.inv, 'clay_blue', 15);
      tickQuests(g);
      expect(at(g, STRAW)).toBe(0);
      addMat(g.p.inv, 'clay_blue', 1);
      tickQuests(g);
      expect(at(g, STRAW)).toBe(1);
      // Oak alone: eight, told why at once, and the hint on fuel opens long before its twenty minutes; once
      const heard = hear(g);
      let hints = 0;
      g.on('quest', (cause: string, id: string) => void (cause === 'nudge' && id === STRAW && hints++));
      expect(questView(g, STRAW)!.nudges).toEqual([]);
      expect(fire(g, 'ware_crucible_blue', false)).toBe(8);
      expect(at(g, STRAW)).toBe(1);
      expect(heard).toContain(row(STRAW).steps[1].miss!.some);
      expect([hints, questView(g, STRAW)!.nudges.length]).toEqual([1, 1]);
      expect(questView(g, STRAW)!.nudges[0]).toContain('Pine or Pitchwood');
      g.act('craft', 'ware_crucible_blue', 8);
      expect([hints, at(g, STRAW)]).toEqual([1, 1]);
      addMat(g.p.inv, 'clay_blue', 16);
      expect(fire(g, 'ware_crucible_blue', true)).toBe(10);
      expect(at(g, STRAW)).toBe(2);
      for (let i = 0; i < 3; i++) g.act('craft', 'bar_iron', 6);
      expect(at(g, STRAW)).toBe(3);
      g.act('kill', 'wolf', 1);
      expect(at(g, STRAW)).toBe(3);
      g.act('kill', 'wolf', 1, 'elite');
      expect(at(g, STRAW)).toBe(4);
      // three pouches and no crucible, then one crucible: nothing is taken, and she says what is missing
      removeMat(g.p.inv, 'ware_crucible_blue', countMat(g.p.inv, 'ware_crucible_blue'));
      addMat(g.p.inv, 'kit_mend_1', 3);
      beside(g, 'smith');
      for (const n of [0, 1]) {
        addMat(g.p.inv, 'ware_crucible_blue', n);
        expect(handOverTo(g, STRAW), `${n} crucibles`).toBe(row(STRAW).steps[4].miss!.items);
        expect([at(g, STRAW), countMat(g.p.inv, 'kit_mend_1')], `${n} crucibles`).toEqual([4, 3]);
      }
      addMat(g.p.inv, 'ware_crucible_blue', 1);
      expect(handOverTo(g, STRAW)).toBe(true);
      expect([questStatus(g, STRAW), countMat(g.p.inv, 'kit_mend_1'), countMat(g.p.inv, 'ware_crucible_blue')]).toEqual(['ready', 0, 0]);
      expect(claim(g, STRAW)).toBe(true);
    });
  }
  /** On this zone's own ground. */
  const inZone = (g: Game, zone: number) => {
    const id = Object.values(PLACE).find((x) => (zone === 1 ? x.id === 'gw_cairn' : x.zone === zone && x.id === 'ar_forge'))!.id;
    const p = g.chunked ? g.world.placeSpot!(id, true)! : g.world.places!.find((x) => x.id === id)!;
    [g.p.x, g.p.y] = [p.x + 0.5, p.y + 0.5];
    expect(g.world.zoneAt(p.x, p.y)).toBe(zone);
  };
  const slain = (g: Game, id: string, o: Partial<Monster> = {}) => noteBeast(g, { def: MONSTER[id], ...o } as Monster);
  for (const [name, make] of WORLDS) {
    it(`${name}: The Shell Side Out: fifteen marks, the salve out in the ash, the flasks at the gate`, () => {
      const g = make(37, 24);
      level(g, 'alchemy', 33);
      g.p.quests = { ...newQuestSave(), d: [SMELL] };
      expect(questStatus(g, SHELL)).toBe('locked');
      level(g, 'alchemy', 34);
      expect(accept(g, SHELL)).toBe(true);
      const heard = hear(g);
      const miss = (i: number) => Object.values(row(SHELL).steps[i].miss!);
      for (let i = 0; i < 9; i++) slain(g, 'sootshell');
      slain(g, 'imp');
      slain(g, 'sootshell', { elite: {} } as Partial<Monster>);
      tickQuests(g);
      expect([at(g, SHELL), questView(g, SHELL)!.have, questView(g, SHELL)!.need]).toEqual([0, 14, 15]);
      slain(g, 'sootshell');
      tickQuests(g);
      expect(at(g, SHELL)).toBe(1);
      g.act('brew', 'pot_emberhide', 4);
      expect(at(g, SHELL)).toBe(2);
      inZone(g, 1);
      g.act('quaff', 'pot_emberhide', 1);
      expect([at(g, SHELL), heard.filter((x) => miss(2).includes(x)).length]).toEqual([2, 1]);
      inZone(g, 3);
      g.act('quaff', 'pot_emberhide', 1);
      expect(at(g, SHELL)).toBe(3);
      for (let i = 0; i < 6; i++) g.act('kill', i ? 'imp' : 'sootshell', 1);
      expect(at(g, SHELL)).toBe(3);
      g.act('kill', 'imp', 1);
      expect(at(g, SHELL)).toBe(4);
      addMat(g.p.inv, 'pot_emberhide', 3);
      beside(g, 'gate_wardens');
      setPart(g, 'Day');
      expect(handOverTo(g, SHELL)).toMatch(/flasks|light goes/);
      addMat(g.p.inv, 'ware_flask_glazed', 2);
      expect(handOverTo(g, SHELL)).toBe(row(SHELL).steps[4].miss!.time);
      setPart(g, 'Dusk');
      // (their one errand: by then they are at the other gate, and the hint and the book say so)
      if (g.chunked) expect([handOverTo(g, SHELL), defOf(g, SHELL)!.nudges![1]]).toEqual(['Find the wardens first: Levels Gate.', expect.stringContaining('at the Levels Gate')]);
      beside(g, 'gate_wardens');
      removeMat(g.p.inv, 'ware_flask_glazed', 1);
      expect(handOverTo(g, SHELL)).toBe(row(SHELL).steps[4].miss!.items);
      expect([at(g, SHELL), countMat(g.p.inv, 'pot_emberhide')]).toEqual([4, 3]);
      addMat(g.p.inv, 'ware_flask_glazed', 1);
      expect(handOverTo(g, SHELL)).toBe(true);
      expect([questStatus(g, SHELL), countMat(g.p.inv, 'pot_emberhide'), countMat(g.p.inv, 'ware_flask_glazed')]).toEqual(['ready', 0, 0]);
      expect(claim(g, SHELL)).toBe(true);
    });

    for (const foe of ['elite', 'leader'])
      it(`${name}: Star Under the Hammer, against ${foe === 'elite' ? 'an elite' : 'a camp leader'}`, () => {
        const g = make(46, 24);
        g.p.quests = { ...newQuestSave(), d: [POT, STRAW] };
        level(g, 'smithing', 44);
        expect(questStatus(g, STAR)).toBe('locked');
        level(g, 'smithing', 45);
        expect(accept(g, STAR)).toBe(true);
        const heard = hear(g);
        addMat(g.p.inv, 'ore_star', 7);
        tickQuests(g);
        expect(at(g, STAR)).toBe(0);
        addMat(g.p.inv, 'ore_star', 1);
        tickQuests(g);
        expect(at(g, STAR)).toBe(1);
        g.act('craft', 'bar_iron', 4);
        expect(at(g, STAR)).toBe(1);
        g.act('craft', 'bar_star', 4);
        expect(at(g, STAR)).toBe(2);
        inZone(g, 1);
        g.act('kill', 'wolf', 1, foe);
        expect([at(g, STAR), heard.includes(row(STAR).steps[2].miss!.place!)]).toEqual([2, true]);
        inZone(g, 3);
        g.act('kill', 'imp', 1);
        expect(at(g, STAR)).toBe(2);
        g.act('kill', 'imp', 1, foe);
        expect(at(g, STAR)).toBe(3);
        beside(g, 'smith');
        addMat(g.p.inv, 'bar_star', 1);
        expect(handOverTo(g, STAR)).not.toBe(true);
        addMat(g.p.inv, 'bar_star', 3);
        expect(handOverTo(g, STAR)).toBe(true);
        expect([questStatus(g, STAR), countMat(g.p.inv, 'bar_star')]).toEqual(['ready', 2]);
        expect(claim(g, STAR)).toBe(true);
      });

    for (const road of ['company', 'hunt'])
      it(`${name}: A Light Past the Wall, by ${road}; the lamp hangs, and burns when it is dark`, () => {
        const g = make(51, 24);
        g.p.quests = { ...newQuestSave(), d: [FEATHER, POT, SMELL, STRAW, SHELL, STAR] };
        expect(questStatus(g, LIGHT)).toBe('locked');
        g.p.quests.d.push(COLD);
        expect(accept(g, LIGHT)).toBe(true);
        const st = row(LIGHT).steps;
        const heard = hear(g);
        const said = () => heard.splice(0).filter((x) => [...Object.values(st[4].miss!), st[4].said].includes(x));
        addMat(g.p.inv, 'pot_heal_4', 1);
        tickQuests(g);
        expect(at(g, LIGHT)).toBe(0);
        addMat(g.p.inv, 'pot_heal_4', 1);
        tickQuests(g);
        expect(at(g, LIGHT)).toBe(1);
        if (road === 'company') g.act('party', 'join', 1);
        else {
          g.act('kill', 'imp', 3);
          g.act('kill', 'imp', 1, 'elite');
          g.act('kill', 'imp', 1, 'leader');
          expect(at(g, LIGHT)).toBe(1);
          g.act('kill', 'imp', 1, 'elite');
        }
        expect(at(g, LIGHT)).toBe(2);
        beside(g, 'gate_wardens');
        expect(handOverTo(g, LIGHT)).toBe(true);
        expect([at(g, LIGHT), countMat(g.p.inv, 'pot_heal_4')]).toEqual([3, 0]);
        addMat(g.p.inv, 'ware_flask_glazed', 4);
        tickQuests(g);
        expect(at(g, LIGHT)).toBe(4);
        setPart(g, 'Night');
        said();
        visit(g, 'gw_lookout');
        expect(said()).toEqual([st[4].miss!.some]);
        addMat(g.p.inv, 'bar_star', 2);
        for (const wrong of ['Dawn', 'Day', 'Dusk'] as const) {
          setPart(g, wrong);
          visit(g, 'gw_lookout');
          expect(said(), wrong).toEqual([st[4].miss!.time]);
        }
        removeMat(g.p.inv, 'ware_flask_glazed', 4);
        removeMat(g.p.inv, 'bar_star', 2);
        setPart(g, 'Night');
        visit(g, 'gw_lookout');
        expect([said(), lampHung(g)]).toEqual([[st[4].miss!.items], false]);
        addMat(g.p.inv, 'ware_flask_glazed', 5);
        addMat(g.p.inv, 'bar_star', 2);
        visit(g, 'gw_lookout');
        expect([said(), questStatus(g, LIGHT)]).toEqual([[st[4].said], 'ready']);
        expect([countMat(g.p.inv, 'ware_flask_glazed'), countMat(g.p.inv, 'bar_star')]).toEqual([1, 0]);
        // at once, before the claim, and ever after; dark by day
        const site = g.world.places!.find((x) => x.id === 'gw_lookout')!;
        for (const done of [false, true]) {
          if (done) expect(claim(g, LIGHT)).toBe(true);
          for (const part of PARTS) {
            setPart(g, part);
            expect([lampHung(g), lampLit(g), lookoutView(g, site).some((l) => /answers yours/.test(l))], part).toEqual([true, part !== 'Day', part !== 'Day']);
          }
        }
        expect(lampHung(make(51))).toBe(false);
      });
  }
  it('the wardens wait only on the level once the other three are done', () => {
    const g = solo(50, 24);
    g.p.quests = { ...newQuestSave(), w: 1, d: [FEATHER, POT, SMELL, STRAW, SHELL, STAR, HOLDS] };
    expect(gates(g).map((x) => x.id)).toEqual([]);
    g.p.quests.d.push(COLD);
    expect(questbookModel(g).gates).toEqual(['The wardens: Combat 51']);
    level(g, 'combat', 51);
    expect(questbookModel(g).gates).toEqual([]);
  });
  it('the realm says where that world has it; the hunt alone while company there is closed', () => {
    const g = realm(51, 24);
    for (const id of [COLD, STAR]) {
      const words = [defOf(g, id)!.clue!, ...defOf(g, id)!.nudges!].join(' ');
      expect(words).toContain('Kilnback Ridges');
      expect(words).not.toContain('Whitewold');
      expect(told(row(id))).toContain('Whitewold');
    }
    for (const id of [SHELL, STAR]) expect(told(defOf(g, id)!)).toContain('Scorchwell Redoubt');
    for (const id of [SHELL, COLD, STAR]) for (const n of defOf(g, id)!.nudges!) expect(n.length, n).toBeLessThanOrEqual(230);
    expect(defOf(g, LIGHT)!.steps[1].text).toBe(`See that the road is safe: ${REALM_OPEN.party ? 'go out in company, or ' : ''}fell 3 elites or camp leaders.`);
    expect(row(LIGHT).steps[1].text).toContain('join a party');
  });
  it('trained hands: a banked batch of ten counts as true, a banked batch of eight does not', () => {
    for (const [hands, step] of [[9, 1], [10, 2]]) {
      const g = solo(30, 22);
      g.p.quests = { ...newQuestSave(), d: [POT] };
      accept(g, STRAW);
      addMat(g.p.inv, 'clay_blue', 16);
      addMat(g.p.inv, 'log_pine', 8);
      tickQuests(g);
      const yard = g.world.station('yard');
      standAt(g, yard.x, yard.y);
      expect(act(g, 'kilnBank', 'ware_crucible_blue')).toBe('ok');
      g.p.kiln!.t = { ware_crucible_blue: hands };
      g.s.time += 300;
      expect(act(g, 'kilnDraw')).toBe('ok');
      expect(at(g, STRAW), `${hands} true batches before`).toBe(step);
    }
  });
});

describe('the levels the Questbook tells', () => {
  const lines = (g: Game) => questbookModel(g).gates;
  for (const [name, make] of WORLDS)
    it(`${name}: one line for each thread begun, gone once its quest is on offer`, () => {
      const g = make(5);
      expect(lines(g)).toEqual([]);
      g.p.xp.kilncraft = 10; // one lump of clay
      expect(lines(g)).toEqual(['Ressa: Kilncraft 4', 'Dorcas: Kilncraft 16, Combat 9']);
      level(g, 'kilncraft', 4);
      level(g, 'combat', 9);
      expect(lines(g)).toEqual(['Dorcas: Kilncraft 16']);
      accept(g, POT);
      expect(gates(g).map((x) => x.id)).toEqual([SMELL]);
      g.p.quests!.a[POT].s = row(POT).steps.length;
      claim(g, POT);
      expect(lines(g)).toEqual(['Hilde: Kilncraft 22, Combat 18', 'Dorcas: Kilncraft 10, Fishing 11, Cooking 12', 'Dorcas: Kilncraft 16']);
      level(g, 'kilncraft', 22);
      level(g, 'combat', 18);
      expect(lines(g)).toEqual(['Dorcas: Fishing 11, Cooking 12']);
      level(g, 'fishing', 11);
      level(g, 'cooking', 12);
      expect(lines(g)).toEqual([]);
    });
  it('stands under Available alone, an empty list or not; nothing before the book opens', () => {
    const g = solo(5);
    g.p.xp.kilncraft = 10;
    g.p.quests = { ...newQuestSave(), w: 1 };
    const m = questbookModel(g);
    expect(bookHtml(m, 'available', () => null)).toContain('Ressa: Kilncraft 4');
    expect(bookHtml({ ...m, available: [] }, 'available', () => true)).toContain('Ressa: Kilncraft 4');
    for (const tab of ['active', 'done', 'journal', 'notices'] as const) expect(bookHtml(m, tab, () => null), tab).not.toContain('Kilncraft 4');
    const young = new Game(newGame('Y', SEED), SEED);
    young.p.xp.kilncraft = 10;
    expect(gates(young)).toEqual([]);
  });
});

describe('saves', () => {
  it('a run of each, saved and loaded, stands where it stood', () => {
    const g = solo(30, 22);
    for (const id of [FEATHER, POT, SMELL]) accept(g, id);
    g.act('gather', 'clay_red', 7);
    const b = reload(g);
    expect(b.p.quests!.a).toEqual(g.p.quests!.a);
    expect(questView(b, POT)).toMatchObject({ have: 7, need: 16, status: 'active' });
  });
});
