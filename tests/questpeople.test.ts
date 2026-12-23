// Quests given and heard by residents (docs/design/town/people.md §8, §9; slice B2, the runner's part): a person as giver, the
// act `talk` and its answers, a choice kept and changed, a gift to a keeper that goes into their mark. In the realm's town.
// The three quests offered there (B2-14) are each played through at the end.
import { beforeAll, describe, expect, it } from 'vitest';
import { QUEST, QUESTS, REALM_QUEST, type QuestDef } from '../src/data/quests';
import { TOWN_QUESTS } from '../src/data/questtown';
import { PERSON, SEATS, type PersonId } from '../src/data/townsfolk';
import { xpForLevel } from '../src/data/skills';
import { DAY_CYCLE_MS, dayPhase } from '../src/render/daylight';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { OPS, opArgs, type OpDef } from '../src/game/ops';
import { accept, claim, handOverTo, newQuestSave, offer, questStatus, questView, talkTo } from '../src/game/quests';
import { exportSave, importSave, newGame } from '../src/game/save';
import { questFor, scrollsOf } from '../src/game/townanswers/quests';
import { refOf } from '../src/game/actor';
import { keepsakeEarned } from '../src/game/homestead';
import { startFolk } from '../src/game/realm/folk';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import { peopled } from './r2live-kit';

const T0 = 1_800_000_000_000;
const atPhase = (phase: number) => T0 + Math.round(((phase - dayPhase(T0) + 1) % 1) * DAY_CYCLE_MS);
const NOON = atPhase(0.3);
const DUSK = atPhase(0.62);

/** A step of each new sort, in one chain: a wrong answer and a right one, a gift that goes into the gate, goods taken at a talk. */
const HINGES: QuestDef = {
  id: 'q_test_hinges', kind: 'chain', title: 'Hinges', giver: { person: 'gate_wardens' }, band: [1, 9],
  steps: [
    {
      text: 'Tell the wardens who takes the toll.', sys: 'adventurers', goal: { act: 'talk', id: 'gate_wardens', n: 1, extra: 'wat' },
      choices: [{ id: 'jaw', label: 'Gristlejaw' }, { id: 'wat', label: 'Wat Coppersmile' }], miss: { answer: 'Not him.' }, mark: 'none',
    },
    { text: 'Give Hilde 6 Iron Bars.', sys: 'forge', goal: { act: 'give', id: 'bar_iron', n: 6, extra: 'smith' }, into: 'gate', mark: 'none' },
    { text: 'Bring the wardens 2 Hearthroot Stews.', sys: 'hearth', goal: { act: 'talk', id: 'gate_wardens', n: 1 }, holding: [{ id: 'food_rootstew', qty: 2 }], take: true, miss: { items: 'No supper?' }, mark: 'none' },
  ],
  reward: { gold: 10 }, journal: 'The gate hangs a little straighter, and two watchmen have eaten.',
};
beforeAll(() => {
  QUESTS.push(HINGES);
  QUEST[HINGES.id] = REALM_QUEST[HINGES.id] = HINGES;
});

function town(wall = NOON) {
  const g = peopled(0);
  g.monsters.length = 0;
  g.wallClock = () => wall;
  g.p.goalsDone = ['gear'];
  g.p.xp.combat = xpForLevel(12);
  g.p.inv.fill(null);
  return staged(g);
}
/** The same town restarted, as the server does it: the save written and read, on a new world and game. */
function restart(t: ReturnType<typeof town>) {
  const cfg = harnessRealm();
  const g = new Game(importSave(exportSave(t.g.s))!, 7, cfg, buildHarnessWorld(cfg));
  g.wallClock = t.g.wallClock;
  startFolk(g, 0);
  return staged(g);
}
function staged(g: Game) {
  const heard: string[] = [];
  g.on('toast', (t: string) => heard.push(t));
  const by = (who: PersonId) => {
    const at = g.residentAt(PERSON[who].bodies[0].key)!;
    [g.p.x, g.p.y] = [at.x, at.y];
  };
  return { g, heard, by };
}
const step = (g: Game, id: string) => g.p.quests!.a[id].s;

describe('a person as giver', () => {
  it('offered in the realm where they live, never in the solo game', () => {
    const { g } = town();
    expect(questStatus(g, 'q_light_owed')).toBe('available');
    expect(scrollsOf(g)).toEqual(new Set(['gate_wardens', 'registrar', 'courier']));
    expect(questFor(g, 'registrar')!.acts).toEqual([{ label: 'Take it on', op: 'questAccept', args: ['q_light_owed'] }]);
    const solo = new Game(newGame('T', 4242), 4242);
    solo.p.goalsDone = ['gear'];
    solo.p.xp.combat = xpForLevel(12);
    expect(questStatus(solo, 'q_light_owed')).toBe('locked');
  });
});

describe('q_light_owed, the worked example', () => {
  function toLinus() {
    const t = town(DUSK);
    const { g } = t;
    expect(accept(g, 'q_light_owed')).toBe(true);
    addMat(g.p.inv, 'gift_taper', 2);
    const at = g.world.placeSpot!('gw_lookout', true)!;
    [g.p.x, g.p.y] = [at.x + 0.5, at.y + 0.5];
    (g.world as { places?: unknown[] }).places = [{ id: 'gw_lookout', x: at.x, y: at.y }];
    g.act('use', 'gw_lookout');
    expect([step(g, 'q_light_owed'), countMat(g.p.inv, 'gift_taper')]).toEqual([1, 1]);
    return t;
  }
  it('whom to ask is not given away: every card offers to be asked, no scroll; the wrong one and the wrong hour are answered', () => {
    const { g, heard, by } = toLinus();
    expect(scrollsOf(g)).toEqual(new Set(['gate_wardens', 'courier']));
    // (whoever has something of their own keeps it, and the question is a button more)
    for (const seat of SEATS) expect(questFor(g, seat)!.acts.at(-1), seat).toEqual({ label: seat === 'gate_wardens' || seat === 'courier' ? 'Ask about A Light Owed' : 'Ask', op: 'townTalk', args: [seat, 'q_light_owed', ''] });
    expect(questFor(g, 'gate_wardens')).toMatchObject({ acts: [{ op: 'questAccept' }, {}] });
    by('innkeeper');
    expect(talkTo(g, 'innkeeper', 'q_light_owed')).toBe(true);
    expect(heard.pop()).toBe(TOWN_QUESTS[0].steps[1].miss!.place);
    g.wallClock = () => NOON;
    by('vault_clerk');
    expect(talkTo(g, 'vault_clerk', 'q_light_owed')).toBe(true);
    expect(heard.pop()).toBe(TOWN_QUESTS[0].steps[1].miss!.time);
    expect(step(g, 'q_light_owed')).toBe(1);
    // (his station is not him)
    g.wallClock = () => DUSK;
    const vault = g.world.stations.find((s) => s.id === 'vault')!;
    [g.p.x, g.p.y] = [vault.x + 0.5, vault.y + 0.5];
    if (!g.nearPerson('vault_clerk')) expect(talkTo(g, 'vault_clerk', 'q_light_owed')).toBe('Find Linus first: Nosebag Lane.');
    by('vault_clerk');
    expect(talkTo(g, 'vault_clerk', 'q_light_owed')).toBe(true);
    expect(step(g, 'q_light_owed')).toBe(2);
  });
  it('both answers pay the same; "leave" is kept and may be changed any day, once; "declare" may not', () => {
    const gold: number[] = [];
    for (const [who, pick] of [['vault_clerk', 'leave'], ['registrar', 'declare']] as [PersonId, string][]) {
      const { g, by } = toLinus();
      by('vault_clerk');
      talkTo(g, 'vault_clerk', 'q_light_owed');
      g.wallClock = () => NOON;
      expect(questFor(g, who)!.acts.map((a) => a.args[2])).toEqual([pick]);
      expect(talkTo(g, who, 'q_light_owed', pick)).not.toBe(true);
      by(who);
      expect(talkTo(g, who, 'q_light_owed', 'nonsense')).toBe('Pick an answer.');
      expect(talkTo(g, who, 'q_light_owed', pick)).toBe(true);
      expect(g.p.quests!.ch).toEqual({ q_light_owed: pick });
      const had = g.p.gold;
      expect(claim(g, 'q_light_owed')).toBe(true);
      gold.push(g.p.gold - had);
      expect(g.p.quests!.titles).toEqual(['Paid in Light']);
      const back = importSave(exportSave(g.s))!;
      expect(back.player.quests).toEqual(g.p.quests);
      by('registrar');
      const later = pick === 'leave';
      expect(questFor(g, 'registrar')?.acts ?? []).toEqual(later ? [{ label: 'Declare it to Pell', op: 'townTalk', args: ['registrar', 'q_light_owed', 'declare'] }] : []);
      expect(talkTo(g, 'registrar', 'q_light_owed', 'declare') === true).toBe(later);
      expect(g.p.quests!.ch).toEqual({ q_light_owed: 'declare' });
      expect(questFor(g, 'registrar')).toBeNull();
      expect(questFor(g, 'vault_clerk')).toBeNull();
    }
    expect(gold).toEqual([150, 150]);
  });
  it('`needs.choice` opens a quest on the answer kept', () => {
    const next: QuestDef = { ...HINGES, id: 'q_test_next', needs: { choice: ['q_light_owed', 'declare'] } };
    QUEST[next.id] = REALM_QUEST[next.id] = next;
    const { g } = town();
    accept(g, 'q_light_owed');
    expect(questStatus(g, next.id)).toBe('locked');
    g.p.quests!.ch = { q_light_owed: 'leave' };
    expect(questStatus(g, next.id)).toBe('locked');
    g.p.quests!.ch = { q_light_owed: 'declare' };
    expect(questStatus(g, next.id)).toBe('available');
  });
});

describe('an answer, a gift to a mark, a supper', () => {
  it('through the op as the server runs it', () => {
    const { g, heard, by } = town();
    accept(g, HINGES.id);
    const say = (choice: string) => {
      const def = OPS.townTalk as OpDef;
      const args = opArgs(def, ['gate_wardens', HINGES.id, choice], g)!;
      return def.ok!(def.run(g, ...args));
    };
    expect(say('wat')).toBe('refused');
    by('gate_wardens');
    expect(questFor(g, 'gate_wardens')!.acts.map((a) => a.label)).toEqual(['Gristlejaw', 'Wat Coppersmile']);
    expect(say('jaw')).toBeNull();
    expect([heard.pop(), step(g, HINGES.id)]).toEqual(['Not him.', 0]);
    expect(say('wat')).toBeNull();
    expect([step(g, HINGES.id), g.p.quests!.ch]).toEqual([1, undefined]);

    expect(scrollsOf(g).has('smith')).toBe(true);
    addMat(g.p.inv, 'bar_iron', 5);
    by('smith');
    expect(questFor(g, 'smith')!.acts[0].why).toBe('You do not carry them all.');
    addMat(g.p.inv, 'bar_iron', 2);
    expect(questView(g, HINGES.id)!.handOver).toBe('Hand 6 Iron Bars to Hilde');
    expect(handOverTo(g, HINGES.id)).toBe(true);
    const { gate } = g.s.town!.marks;
    expect([gate.pts, gate.names, countMat(g.p.inv, 'bar_iron')]).toEqual([6, [[g.p.name, 6]], 1]);

    by('gate_wardens');
    expect(talkTo(g, 'gate_wardens', HINGES.id)).toBe(true);
    expect(heard.pop()).toBe('No supper?');
    addMat(g.p.inv, 'food_rootstew', 3);
    expect(questFor(g, 'gate_wardens')!.acts[0].label).toBe('Hand over');
    talkTo(g, 'gate_wardens', HINGES.id);
    expect([questStatus(g, HINGES.id), countMat(g.p.inv, 'food_rootstew')]).toEqual(['ready', 1]);
    expect(questFor(g, 'gate_wardens')!.acts[0].op).toBe('questClaim');
  });
  it('a whole gate takes no more: the keeper holds the bars, says so, and the step closes', () => {
    const { g, by, heard } = town();
    accept(g, HINGES.id);
    by('gate_wardens');
    talkTo(g, 'gate_wardens', HINGES.id, 'wat');
    addMat(g.p.inv, 'bar_iron', 6);
    by('smith');
    expect(OPS.markGive.run(g, 'gate', 6)).toBe('ok');
    g.s.town!.marks.gate.pts = 46;
    addMat(g.p.inv, 'bar_iron', 6);
    const L = g.s.ledger.matOut!;
    const [marks, quest] = [L.marks ?? 0, L.quest ?? 0];
    expect(handOverTo(g, HINGES.id)).toBe(true);
    expect(heard).toContain('It is whole for now. The rest is kept for its next wear.');
    expect([g.s.town!.marks.gate.pts, step(g, HINGES.id), countMat(g.p.inv, 'bar_iron')]).toEqual([48, 2, 0]);
    expect((L.quest - quest) / (L.marks! - marks)).toBe(2);
  });
});

// ---------------------------------------------------------------- the three quests offered (B2-14)

const NIGHT = atPhase(0.8);
type Town = ReturnType<typeof town>;

/** An op as the server runs it: its arguments checked, then run. Null: done; else the refusal. */
function op(g: Game, name: keyof typeof OPS, ...args: unknown[]) {
  const def = OPS[name] as OpDef;
  return def.ok!(def.run(g, ...opArgs(def, args, g)!));
}
/** The button of a resident's card, pressed beside them (a riddle's "Ask" names it on the card of somebody else's matter). */
function press(t: Town, who: PersonId, label: string) {
  t.by(who);
  const act = questFor(t.g, who)?.acts.find((a) => a.label === label || (label === 'Ask' && a.label.startsWith('Ask about ')));
  expect(act, `${who}: "${label}"`).toBeTruthy();
  return op(t.g, act!.op as keyof typeof OPS, ...act!.args!);
}
/** The player's click on a named place, as the server's `use` intent takes it, standing by it. */
function visit(g: Game, id: string) {
  const at = g.world.placeSpot!(id, true)!;
  [g.p.x, g.p.y] = [at.x + 0.5, at.y + 0.5];
  g.update(1 / 30);
  const site = g.world.places!.find((p) => p.id === id)!;
  [g.p.x, g.p.y] = [site.x + 0.5, site.y + 0.5];
  g.monsters.length = 0;
  g.path = [];
  expect(g.useSite(site.x + 0.5, site.y + 0.5), id).toBe(true);
  g.update(1 / 30);
}
/** Kill `n` of a kind where the realm has them: walk near a spawner, let it fill, strike them down. */
function hunt(g: Game, id: string, n: number) {
  const big = (g.world as unknown as { big: { spawnersIn(x0: number, y0: number, x1: number, y1: number): { def: { id: string }; x: number; y: number }[] } }).big;
  const [hx, hy] = [g.p.x, g.p.y];
  const lairs = big.spawnersIn(hx - 256, hy - 256, hx + 256, hy + 256).filter((s) => s.def.id === id);
  lairs.sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy));
  let killed = 0;
  for (const s of lairs) {
    if (killed >= n) break;
    [g.p.x, g.p.y] = [s.x + 12.5, s.y + 0.5];
    g.p.hp = g.stats.maxHp;
    for (let i = 0; i < 40; i++) g.update(1 / 10);
    for (const m of [...g.monsters]) if (!m.dead && m.def.id === id && killed < n) (g.killMonster(m, refOf(g)), killed++);
  }
  expect(killed, `${id} in the open lands`).toBe(n);
  g.monsters.length = 0;
  g.path = [];
}
/** Claimed once, at the giver's card; the second claim is refused and pays nothing. */
function claimOnce(t: Town, giver: PersonId, id: string, gold: number) {
  const had = t.g.p.gold;
  expect(press(t, giver, 'Take the reward')).toBeNull();
  expect([questStatus(t.g, id), t.g.p.gold - had]).toEqual(['done', gold]);
  expect(op(t.g, 'questClaim', id)).toBe('refused');
  expect(t.g.p.gold - had).toBe(gold);
  const again = restart(t);
  expect([questStatus(again.g, id), claim(again.g, id), accept(again.g, id)]).toEqual(['done', false, 'That quest is not on offer.']);
}

describe('the three quests are offered to whoever has what they ask for, and to nobody else', () => {
  /** A character with exactly what the quest asks for. */
  // (quests2.md: a card offers one quest at a time, so the giver's earlier ones are claimed)
  function fit(t: Town, id: string) {
    const d = QUEST[id];
    t.g.p.goalsDone = ['gear', ...(d.needs?.goals ?? [])];
    t.g.p.xp.combat = xpForLevel(d.band[0] - 3);
    // (the quest whose answer it asks for is claimed)
    const who = (x: QuestDef) => (x.giver as { person: PersonId }).person;
    const earlier = TOWN_QUESTS.slice(0, TOWN_QUESTS.indexOf(d)).filter((x) => who(x) === who(d)).map((x) => x.id);
    if (d.needs?.choice) t.g.p.quests = { ...newQuestSave(), d: [d.needs.choice[0]], ch: { [d.needs.choice[0]]: d.needs.choice[1] } };
    else t.g.p.quests = earlier.length ? { ...newQuestSave(), d: earlier } : undefined;
  }
  for (const d of TOWN_QUESTS) {
    it(d.id, () => {
      const t = town();
      const { g } = t;
      const giver = (d.giver as { person: PersonId }).person;
      const offered = () => [questStatus(g, d.id), scrollsOf(g).has(giver), offer(g).some((x) => x.id === d.id)];
      fit(t, d.id);
      expect(offered()).toEqual(['available', true, true]);
      expect(questFor(g, giver)).toMatchObject({ id: d.id, acts: [{ label: 'Take it on', op: 'questAccept', args: [d.id] }] });

      const without: [string, () => void][] = [
        ['the level', () => void (g.p.xp.combat = xpForLevel(d.band[0] - 3) - 1)],
        ...['gear', ...(d.needs?.goals ?? [])].map((x): [string, () => void] => [`the goal ${x}`, () => void ((g.p.goalsDone = g.p.goalsDone.filter((y) => y !== x)), x === 'gear' && (g.p.quests = undefined))]),
        ...(d.needs?.choice ? ([['the answer', () => void (g.p.quests!.ch = undefined)], ['the other answer', () => void (g.p.quests!.ch = { q_light_owed: 'leave' })]] as [string, () => void][]) : []),
      ];
      for (const [what, take] of without) {
        fit(t, d.id);
        take();
        expect(questStatus(g, d.id), `without ${what}`).toBe('locked');
        expect(op(g, 'questAccept', d.id), `without ${what}`).toBe('refused');
      }

      const solo = new Game(newGame('T', 4242), 4242);
      solo.p.goalsDone = ['gear', ...(d.needs?.goals ?? [])];
      solo.p.xp.combat = xpForLevel(d.band[1]);
      if (d.needs?.choice) solo.p.quests = { ...newQuestSave(), ch: { [d.needs.choice[0]]: d.needs.choice[1] } };
      expect([questStatus(solo, d.id), accept(solo, d.id)]).toEqual(['locked', 'That quest is not on offer.']);
    });
  }
});

// (tests/questwrong.test.ts leaves the talks with `guess` to this one)
describe('a riddle that asks whom to see', () => {
  it('answers the wrong resident with its helping words, and stays on its step', () => {
    let riddles = 0;
    for (const d of QUESTS)
      d.steps.forEach((st, i) => {
        if (!st.guess || !('act' in st.goal) || st.goal.act !== 'talk') return;
        const right = st.goal.id;
        const t = town(NOON);
        t.g.p.quests = { ...newQuestSave(), a: { [d.id]: { s: i, c: 0, t: 0 } } };
        for (const wrong of SEATS.filter((x) => x !== right)) {
          expect(press(t, wrong, 'Ask'), `${d.id}: ${wrong}`).toBeNull();
          expect(t.heard.pop(), `${d.id}: ${wrong}`).toBe(st.miss!.place);
        }
        expect(step(t.g, d.id), d.id).toBe(i);
        riddles++;
      });
    expect(riddles).toBeGreaterThanOrEqual(2);
  });
});

describe('each of the three played through to its claim', () => {
  /** "A Light Owed", declared to Pell, up to the claim. */
  function owed() {
    let t = town(NOON);
    expect(press(t, 'registrar', 'Take it on')).toBeNull();
    const [first] = TOWN_QUESTS[0].steps;

    visit(t.g, 'gw_lookout');
    expect(t.heard).not.toContain(first.miss!.time);
    addMat(t.g.p.inv, 'gift_taper', 1);
    visit(t.g, 'gw_cairn');
    expect(t.heard).toContain(first.miss!.place);
    visit(t.g, 'gw_lookout');
    expect(t.heard).toContain(first.miss!.time);
    expect([step(t.g, 'q_light_owed'), countMat(t.g.p.inv, 'gift_taper')]).toEqual([0, 1]);
    t.g.wallClock = () => DUSK;
    visit(t.g, 'gw_lookout');
    expect([step(t.g, 'q_light_owed'), countMat(t.g.p.inv, 'gift_taper')]).toEqual([1, 0]);

    t = restart(t);
    expect(press(t, 'innkeeper', 'Ask')).toBeNull();
    expect(t.heard.pop()).toBe(TOWN_QUESTS[0].steps[1].miss!.place);
    expect(step(t.g, 'q_light_owed')).toBe(1);
    expect(press(t, 'vault_clerk', 'Ask')).toBeNull();
    expect(step(t.g, 'q_light_owed')).toBe(2);
    expect(press(t, 'registrar', 'Declare it to Pell')).toBeNull();
    expect([questStatus(t.g, 'q_light_owed'), t.g.p.quests!.ch]).toEqual(['ready', { q_light_owed: 'declare' }]);
    return t;
  }

  it('q_light_owed', () => {
    const t = owed();
    claimOnce(t, 'registrar', 'q_light_owed', 150);
    expect(t.g.p.quests!.titles).toEqual(['Paid in Light']);
  });

  it('q_light_kept, after the debt is declared', () => {
    let t = owed();
    expect(press(t, 'registrar', 'Take the reward')).toBeNull();
    t.g.p.goalsDone.push('lantern');
    // (the goal says the lantern was lit: its three days of work are behind them, so it only takes a trim)
    t.g.s.places = { found: ['mf_lantern'], seen: ['mf_lantern'], d: {}, stones: 0, n: { mf_lantern: 3 } };
    t.g.wallClock = () => NOON;
    expect(press(t, 'registrar', 'Take it on')).toBeNull();
    const [first] = TOWN_QUESTS[1].steps;

    t.g.wallClock = () => NIGHT;
    visit(t.g, 'mf_lantern');
    expect(t.heard).toContain(first.miss!.items);
    addMat(t.g.p.inv, 'herb_mirewort', 2);
    t.g.wallClock = () => NOON;
    visit(t.g, 'mf_lantern');
    expect(t.heard).toContain(first.miss!.time);
    expect([step(t.g, 'q_light_kept'), countMat(t.g.p.inv, 'herb_mirewort')]).toEqual([0, 2]);
    t.g.wallClock = () => NIGHT;
    visit(t.g, 'mf_lantern');
    expect([step(t.g, 'q_light_kept'), countMat(t.g.p.inv, 'herb_mirewort')]).toEqual([1, 0]);

    t = restart(t);
    // (Dorcas is indoors at Night: the card's answer is where to find her)
    expect(t.g.residentAt('apothecary')).toBeNull();
    expect(talkTo(t.g, 'apothecary', 'q_light_kept')).toBe('Find Dorcas first: Slack Lane.');
    t.g.wallClock = () => NOON;
    expect(press(t, 'vault_clerk', 'Ask')).toBeNull();
    expect(t.heard.pop()).toBe(TOWN_QUESTS[1].steps[1].miss!.place);
    expect(step(t.g, 'q_light_kept')).toBe(1);
    expect(press(t, 'apothecary', 'Ask')).toBeNull();
    expect(questStatus(t.g, 'q_light_kept')).toBe('ready');
    claimOnce(t, 'registrar', 'q_light_kept', 260);
    expect(keepsakeEarned(t.g.s, 'ks_green_glass')).toBe(true);
  });

  it('q_gate_sticks', () => {
    let t = town(NOON);
    t.g.p.goalsDone.push('firstcourse');
    t.g.p.xp.combat = xpForLevel(14);
    expect(press(t, 'gate_wardens', 'Take it on')).toBeNull();
    const id = 'q_gate_sticks';
    const home = [t.g.p.x, t.g.p.y] as const;

    hunt(t.g, 'bandit', 10);
    expect(step(t.g, id)).toBe(1);
    for (const wrong of ['Gristlejaw', 'Old Clatterjack', 'Hackthorn']) {
      expect(press(t, 'gate_wardens', wrong)).toBeNull();
      expect(t.heard.pop()).toBe(TOWN_QUESTS[2].steps[1].miss!.answer);
    }
    t = restart(t);
    expect(step(t.g, id)).toBe(1);
    addMat(t.g.p.inv, 'bar_iron', 5);
    expect(press(t, 'gate_wardens', 'Wat Coppersmile')).toBeNull();
    expect(step(t.g, id)).toBe(2);
    addMat(t.g.p.inv, 'bar_iron', 1);
    for (let i = 0; i < 12; i++) t.g.update(1 / 10);
    expect(step(t.g, id)).toBe(3);

    [t.g.p.x, t.g.p.y] = home;
    if (!t.g.nearSeat('smith')) expect(op(t.g, 'questHandOver', id)).toBe('refused');
    expect(press(t, 'smith', 'Hand over')).toBeNull();
    expect([step(t.g, id), countMat(t.g.p.inv, 'bar_iron'), t.g.s.town!.marks.gate.names]).toEqual([4, 0, [[t.g.p.name, 6]]]);

    t = restart(t);
    addMat(t.g.p.inv, 'blk_field', 10);
    const yard = t.g.world.stations.find((s) => s.id === 'yard')!;
    [t.g.p.x, t.g.p.y] = [yard.x + 0.5, yard.y + 0.5];
    expect(op(t.g, 'deliverBlocks', 'wk_brindle_way', 10)).toBeNull();
    expect([step(t.g, id), countMat(t.g.p.inv, 'blk_field')]).toEqual([5, 0]);

    hunt(t.g, 'wat_coppersmile', 1);
    expect(step(t.g, id)).toBe(6);

    const { miss } = TOWN_QUESTS[2].steps[6];
    t = restart(t);
    expect(press(t, 'gate_wardens', 'Hand over')).toBeNull();
    expect(t.heard.pop()).toBe(miss!.items);
    addMat(t.g.p.inv, 'food_rootstew', 2);
    expect(press(t, 'gate_wardens', 'Hand over')).toBeNull();
    expect(t.heard.pop()).toBe(miss!.time);
    expect([step(t.g, id), countMat(t.g.p.inv, 'food_rootstew')]).toEqual([6, 2]);
    t.g.wallClock = () => NIGHT;
    expect(press(t, 'gate_wardens', 'Hand over')).toBeNull();
    expect([questStatus(t.g, id), countMat(t.g.p.inv, 'food_rootstew')]).toEqual(['ready', 0]);
    claimOnce(t, 'gate_wardens', id, 340);
    expect(keepsakeEarned(t.g.s, 'ks_old_hinge')).toBe(true);
    expect(t.g.p.quests!.titles).toEqual(['Friend of the Gate']);
  });
});
