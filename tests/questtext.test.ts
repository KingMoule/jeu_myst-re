// Q3: the quests' words and the clue fairness lint (docs/design/quests.md §3a, "Re-panel" must-haves for Q3).
// A riddle is hard but fair: every fact it encodes names something the game really shows, every fact has words in the
// clue that point at it, the step's conditions are exactly those facts, and the second nudge says one outright.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { xpForLevel } from '../src/data/skills';
import { BASE, MAT } from '../src/data/items';
import { WORLD_BOSS } from '../src/data/worldbosses';
import { DELVE_BIOMES, SIGILS } from '../src/game/dungeon';
import { MONSTER, ZONES } from '../src/data/monsters';
import { HIDDEN_DEF, PLACE } from '../src/data/places';
import { OUTPOSTS, OUTPOST_ID } from '../src/data/outpost';
import { SEASONS } from '../src/data/seasons';
import { CHAT_PLACES } from '../src/ui/chatplaces';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { PERSON, type PersonId } from '../src/data/townsfolk';
import { TOWN_QUESTS } from '../src/data/questtown';
import { VALE2_QUESTS } from '../src/data/questvale2';
import { FAR_QUESTS } from '../src/data/questfar';
import { LAND } from '../src/data/lands';
import { WAYSIDERS } from '../src/data/waysiders';
import { QUESTS, ROLE_LINES, STAND_INS, type ActKind, type Cond, type Fact, type QuestDef, type StepDef } from '../src/data/quests';
import { accept, claim, questStatus, questView, tickQuests } from '../src/game/quests';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { REALM2_HUBS } from '../src/data/realm2';
import { GOAL_ORDER } from '../src/game/goals';
import { RNG } from '../src/core/rng';
import { TALISMANS } from '../src/data/talismans';
import { makeTalisman } from '../src/game/talismanry';
import { RUIN_ACT, moonTick } from '../src/game/ruins';
import { hiddenSites, searchHidden } from '../src/game/places';
import { enterDelve, leaveDelve } from '../src/game/dungeon';

const DAY_PARTS: DayPart[] = ['Dawn', 'Day', 'Dusk', 'Night'];
/** The acts the runner hears today: every kind has its hook (Q1a, Q1b). */
const LIVE_ACTS = new Set<ActKind>([
  'kill', 'camp', 'boss', 'gather', 'craft', 'cook', 'brew', 'eat', 'quaff', 'use', 'search', 'lay', 'delve', 'buy', 'sell',
  'contract', 'caravan', 'give', 'plant', 'harvest', 'enchant', 'carve', 'party', 'raid', 'rift', 'talk', 'haul',
]);
/** The ids a hook reports, by kind (data/quests.ts ActKind's notes); null: anything the kind's table has. */
function idKnown(kind: ActKind, id: string): boolean {
  switch (kind) {
    case 'kill': return !!MONSTER[id];
    case 'boss': return !!WORLD_BOSS[id];
    case 'use': return !!PLACE[id] || !!LAND[id] || stationIds.has(id) || id === 'roadcamp' || id === 'ring' || id === RUIN_ACT;
    case 'camp': return /^camp_\d+$/.test(id);
    case 'search': return id === 'ruin' || !!HIDDEN_DEF[id];
    case 'party': return ['join', 'mate', 'roadcamp'].includes(id);
    case 'delve': return DELVE_BIOMES.some((b) => b.id === id) || SIGILS.some((s) => s.biome.id === id);
    case 'enchant': return ['temper', 'reforge', 'inscribe', 'ascend'].includes(id);
    case 'caravan': return ['far', 'stockade', 'scorchwell'].includes(id);
    case 'raid': case 'rift': return false; // (these have no id)
    case 'talk': return Object.hasOwn(PERSON, id);
    case 'haul': return REALM2_HUBS.some((h) => h.id === id);
    default: return !!MAT[id] || !!BASE[id];
  }
}
/** The jargon a card must gloss in one plain line when its text uses the word (case as written). */
const JARGON: [string, RegExp][] = [
  ['Elite', /\belite\b/i],
  ['Camp leader', /\bcamp leader\b/i],
  ['Regional', /\bregional\b/i],
  ['Need', /\bNeed\b/],
];
/** Every quest there is text for: the town's too, before they are offered (data/questtown.ts). */
// (and the rows written ahead of their release: data/questvale2.ts, data/questfar.ts)
const ALL = [...QUESTS, ...[...TOWN_QUESTS, ...VALE2_QUESTS, ...FAR_QUESTS].filter((d) => !QUESTS.includes(d))];
const MAX = { title: 32, step: 100, miss: 130, clue: 280, nudge: 230, journal: 220, gloss: 100, found: 60, title2: 24 };

const g0 = new Game(newGame('T', 4242), 4242);
const stationNames = g0.world.stations.map((s) => s.name);
const stationIds = new Set<string>(g0.world.stations.map((s) => s.id));
/** Any old-realm ruins (Q11b): shown by this name on the map, no one place. */
const RUINS = 'Old-realm ruins';
const bare = (n: string) => n.replace(/^The /, '').toLowerCase();
const norm = (s: string) => s.replace(/[\u2018\u2019]/g, "'").toLowerCase();

const placeNames = new Set([...Object.values(PLACE).map((p) => p.name), ...Object.values(LAND).map((l) => l.name), ...OUTPOSTS.flatMap((o) => [o.name, o.short]), ...stationNames, ...CHAT_PLACES.map((p) => p.name), RUINS]);
/** Everybody a card can name: the town's residents and the waysiders outside the walls (data/waysiders.ts). */
const peopleNames = new Set([...Object.values(PERSON).map((p) => p.name), ...Object.values(WAYSIDERS).map((w) => w.name)]);
const itemNames = new Set(Object.values(MAT).map((m) => m.name));
const seasonNames = new Set(SEASONS.flatMap((s) => [s.name, s.name.replace(/^The /, '')]));
const placeIdByName = (v: string) => Object.values(PLACE).find((p) => p.name === v)?.id;
/** A station by its name (the Trophy Lodge); the Hollow Stair is the stair a depth is reached on. */
const stationIdByName = (v: string) => (v === 'Hollow Stair' ? 'stair' : v === RUINS ? RUIN_ACT : g0.world.stations.find((s) => s.name === v)?.id);
const matIdByName = (v: string) => Object.values(MAT).find((m) => m.name === v)?.id;

/** Every string a player can read on a quest's card. */
function texts(d: QuestDef): { what: string; s: string; max: number }[] {
  const out: { what: string; s: string; max: number }[] = [
    { what: 'title', s: d.title, max: MAX.title },
    { what: 'found', s: d.found ?? '', max: MAX.found },
    { what: 'journal', s: d.journal, max: MAX.journal },
  ];
  if (d.clue) out.push({ what: 'clue', s: d.clue, max: MAX.clue });
  d.nudges?.forEach((s, i) => out.push({ what: `nudge ${i + 1}`, s, max: MAX.nudge }));
  d.gloss?.forEach((s, i) => out.push({ what: `gloss ${i + 1}`, s, max: MAX.gloss }));
  for (const c of d.steps.flatMap((st) => st.choices ?? [])) out.push({ what: `choice ${c.id}`, s: c.label, max: 24 });
  if (d.reward.title) out.push({ what: 'reward title', s: d.reward.title, max: MAX.title2 + 8 });
  d.steps.forEach((st, i) => {
    out.push({ what: `step ${i + 1}`, s: st.text, max: MAX.step });
    if (st.said) out.push({ what: `step ${i + 1} said`, s: st.said, max: 160 });
    if (st.role) out.push({ what: `step ${i + 1} role.alone`, s: st.role.alone, max: MAX.step }, { what: `step ${i + 1} role.why`, s: st.role.why, max: 40 });
    for (const [k, s] of Object.entries(st.miss ?? {})) out.push({ what: `step ${i + 1} miss.${k}`, s: s as string, max: MAX.miss });
  });
  return out;
}

const leaves = (c: Cond): Cond[] => ('any' in c ? c.any.flatMap(leaves) : [c]);
const isLive = (c: Cond) => leaves(c).some((l) => !('act' in l) || LIVE_ACTS.has(l.act));
/** The right answers of a quest's talks where a wrong one is offered too (an answer that is kept is a choice, not a fact). */
const answersOf = (d: QuestDef): string[] =>
  d.steps.flatMap((st) => (st.choices ?? []).filter((c) => !c.keep && leaves(st.goal).some((b) => 'act' in b && b.act === 'talk' && b.extra === c.id)).map((c) => c.label));
const pendingSteps = ALL.flatMap((d) => d.steps.map((st, i) => ({ d, st, i })).filter((x) => x.st.hook?.length));
/** Whole text of the quest as one lowercase blob (for the jargon and the code-word checks). */
const blob = (d: QuestDef) => texts(d).map((t) => t.s).join('\n');

describe('quest text: every card', () => {
  it('has the quests of chapters 1 to 3 with immutable-looking ids', () => {
    expect(QUESTS.map((q) => q.id)).toEqual([
      'q_bread_bristles', 'q_red_hour', 'q_drowned_asks', 'q_palisade',
      'q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat',
      'q_smoke_first', 'q_twice_lost', 'q_looping_hand', 'q_door_below', 'q_laid_table',
      'q_light_owed', 'q_light_kept', 'q_gate_sticks',
      // (quests2.md: the residents' eight, four riddles then four chains)
      'q_no_name', 'q_old_patient', 'q_twenty_three', 'q_three_answers', 'q_fair_day', 'q_left_over', 'q_truer_note', 'q_tibs_list',
      // (first-lands.md §4, the first night: data/questlands.ts)
      'q_cold_morning', 'q_what_weir_keeps', 'q_three_clean', 'q_button_short',
      // (the second night)
      'q_one_gold_down', 'q_other_glove',
      // (quests4.md, the three threads: data/questweb.ts)
      'q_feathers_opinion', 'q_pot_with_a_lid', 'q_not_even_the_smell', 'q_held_to_straw',
      'q_shell_side_out', 'q_cold_note', 'q_star_under_hammer', 'q_light_past_the_wall',
      // (skills-next.md §6)
      'q_holds_water',
      // (items2.md §2.6, the two item quests: data/questitems.ts)
      'q_hook_by_the_door', 'q_names_in_tin',
      // (quests5.md, round the walls: data/questvale.ts)
      'q_clean_enough', 'q_listen_first', 'q_priced_to_go', 'q_nobodys_supper', 'q_shoulder_high', 'q_one_too_many',
      'q_second_sack', 'q_slow_to_let_go', 'q_mended_twice', 'q_next_boots',
      'q_far_hand', 'q_enough_for_three', 'q_longer_wick', 'q_three_lights',
      // (items2.md §3.6, the item book's second wave: data/questitems2.ts)
      'q_fire_that_keeps', 'q_breath_let_go',
      // (wild2.md §4, the wild between two towns: data/questwild.ts)
      'q_crate_off_gullwick',
    ]);
    expect(new Set(QUESTS.map((q) => q.id)).size).toBe(QUESTS.length);
    for (const d of QUESTS) expect(d.id).toMatch(/^q_[a-z0-9_]+$/);
  });

  for (const d of ALL) {
    describe(d.id, () => {
      it('says where it starts, and in which zone', () => {
        expect(d.found, 'found').toMatch(/^Found at /);
        const name = d.giver as { place?: string; station?: string; factor?: string; tale?: true; board?: true; person?: PersonId };
        let real: string[] = [];
        if (name.place) real = [PLACE[name.place]?.name ?? ''];
        else if (name.station) real = [g0.world.stations.find((s) => s.id === name.station)?.name ?? ''];
        else if (name.factor) real = [OUTPOSTS.find((o) => o.id === (name.factor === 'outpost' ? OUTPOST_ID : name.factor))?.name ?? ''];
        // a tale (a camp's fire) or the board: the card says so in words
        if (name.tale) expect(norm(d.found!)).toMatch(/camp.*tale/);
        else if (name.board) expect(norm(d.found!)).toContain('board');
        else if (name.person) expect(norm(d.found!)).toContain(norm(PERSON[name.person].name));
        else {
          expect(real[0], 'the giver is a real place or station').toBeTruthy();
          expect(norm(d.found!)).toContain(bare(real[0]));
        }
        expect(d.zones?.length, 'zones').toBeGreaterThan(0);
        for (const z of d.zones!) expect(ZONES.some((x) => x.id === z), `zone ${z}`).toBe(true);
      });

      it('glosses its jargon in one plain line and never shows the code word for reward chests', () => {
        const all = blob(d);
        const body = texts(d).filter((t) => !t.what.startsWith('gloss')).map((t) => t.s).join('\n');
        for (const [term, re] of JARGON) {
          if (re.test(body)) expect(d.gloss?.some((l) => l.startsWith(`${term}:`)), `needs a "${term}:" gloss`).toBe(true);
        }
        if (d.reward.chest) expect(d.gloss?.some((l) => l.startsWith('Reward chest:')), 'a reward chest needs its gloss').toBe(true);
        expect(/waycache/i.test(all)).toBe(false);
        for (const l of d.gloss ?? []) expect(l).toMatch(/^[A-Z][A-Za-z ]+: .+\.$/);
      });

      it('keeps every line short, plain and emoji-free', () => {
        const bad: string[] = [];
        for (const t of texts(d)) {
          if (t.s.length > t.max) bad.push(`${t.what}: ${t.s.length} > ${t.max}`);
          if (/[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{200D}]/u.test(t.s)) bad.push(`${t.what}: emoji or symbol`);
          if (/\u2014|\u2013/.test(t.s)) bad.push(`${t.what}: dash`);
          if (/  |^\s|\s$/.test(t.s)) bad.push(`${t.what}: spacing`);
        }
        expect(bad).toEqual([]);
      });

      it('has a journal entry, a reward and at least one step', () => {
        expect(d.journal.length).toBeGreaterThan(40);
        expect(d.steps.length).toBeGreaterThan(0);
        for (const [i, st] of d.steps.entries()) expect(st.text.trim(), `step ${i + 1} says nothing`).not.toBe('');
        expect(d.reward.gold ?? d.reward.xp ?? d.reward.title).toBeTruthy();
      });

      it('names ids the game has (live goals) and stays within its sites', () => {
        for (const s of d.sites ?? []) expect(stationIds.has(s) || !!PLACE[s] || !!LAND[s], `site ${s}`).toBe(true);
        for (const [i, st] of d.steps.entries()) {
          for (const c of leaves(st.goal)) {
            const at = `step ${i + 1}`;
            if ('act' in c && c.id && !st.hook?.length) expect(idKnown(c.act, c.id), `${at} ${c.act} ${c.id}`).toBe(true);
            if ('act' in c && c.extra && c.extra !== 'role' && c.act === 'give') expect(STAND_INS[c.extra] || c.extra === 'gathering', `${at} give to ${c.extra}`).toBeTruthy();
            if ('have' in c) expect(MAT[c.have]).toBeTruthy();
            if ('lore' in c) expect([!!MONSTER[c.lore[0]], c.lore[1] >= 1 && c.lore[1] <= 4], `${at} lore ${c.lore}`).toEqual([true, true]);
          }
          for (const h of st.holding ?? []) expect(MAT[h.id], `holding ${h.id}`).toBeTruthy();
          if (st.where?.site) expect(PLACE[st.where.site] || LAND[st.where.site] || stationIds.has(st.where.site), `where ${st.where.site}`).toBeTruthy();
        }
      });

      it('shows each step\'s waits and near-miss lines (a guess is never met with silence)', () => {
        for (const [i, st] of d.steps.entries()) {
          const at = `step ${i + 1}`;
          if (st.when) {
            expect(st.when.part?.length, `${at}: a timed step waits on a day part (it comes round every 36 minutes)`).toBeGreaterThan(0);
            expect(st.when.season ?? st.when.fullMoon, `${at}: seasons and the moon are only ever a bonus`).toBeUndefined();
            expect(st.miss?.time, `${at} miss.time`).toBeTruthy();
            if (d.kind === 'chain') expect(i, `${at}: a chain's timed step is one of its last two`).toBeGreaterThanOrEqual(d.steps.length - 2);
          }
          if (st.holding?.length) {
            expect(st.miss?.items, `${at} miss.items`).toBeTruthy();
            if (st.holding.length > 1) expect(st.miss?.some, `${at} miss.some`).toBeTruthy();
          }
          if (st.where?.site && d.kind === 'riddle') expect(st.miss?.place, `${at} miss.place`).toBeTruthy();
          // Q11: a step that answers a wrong place (`guess`) is a riddle's use of a named place (or of any old-realm ruins),
          // with goods to tell a guess by
          if (st.guess) {
            expect(d.kind, `${at} guess`).toBe('riddle');
            // (or a talk: any resident may be asked)
            if ('act' in st.goal && st.goal.act === 'talk') {
              expect(st.miss?.place, `${at} miss.place`).toBeTruthy();
              continue;
            }
            expect('act' in st.goal && st.goal.act === 'use' && (!!PLACE[st.goal.id!] || st.goal.id === RUIN_ACT), `${at} guess: a use at a named place`).toBe(true);
            // (a step may ask for no goods: its word then comes at every other named place)
            if (st.holding) expect(st.holding.length, `${at} guess: goods`).toBeGreaterThan(0);
          }
        }
        expect(DAY_CYCLE_MS).toBe(36 * 60_000);
      });
    });
  }
});

describe('quest text: chains', () => {
  for (const d of ALL.filter((q) => q.kind === 'chain')) {
    it(`${d.id} touches at least two systems, and a role step has its fallback`, () => {
      expect(new Set(d.steps.map((s) => s.sys)).size, 'systems').toBeGreaterThanOrEqual(2);
      expect(d.steps.length).toBeGreaterThanOrEqual(3);
      for (const [i, st] of d.steps.entries()) {
        const holes = [...st.text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
        if (holes.length) {
          const r = st.role!;
          expect(r?.key, `step ${i + 1} placeholder`).toBe(holes[0]);
          // the stand-in: a real townsperson, a branch done for them, and the card's words while they hold the role
          const si = STAND_INS[r.standIn];
          expect(si, `step ${i + 1} stand-in ${r.standIn}`).toBeTruthy();
          expect(g0.world.stations.some((x) => x.id === si.station && x.site === si.site), `${r.standIn}'s station`).toBe(true);
          const ls = leaves(st.goal).filter((c): c is Extract<Cond, { act: ActKind }> => 'act' in c);
          const mine = ls.find((c) => c.extra === 'role');
          const theirs = ls.find((c) => c.extra === r.standIn);
          expect(mine, `step ${i + 1}: a branch for the role's adventurer (extra 'role')`).toBeTruthy();
          expect(theirs, `step ${i + 1}: a branch for the stand-in (extra '${r.standIn}')`).toBeTruthy();
          expect([theirs!.act, theirs!.id, theirs!.n]).toEqual([mine!.act, mine!.id, mine!.n]);
          expect(r.alone).not.toMatch(/\{\w+\}/);
          expect(r.alone).toContain(si.name);
          expect(r.why.length).toBeGreaterThan(3);
        } else expect(st.role, `step ${i + 1} role without a placeholder`).toBeUndefined();
        // a give to a stand-in names them in the step's words
        // (on a role step the stand-in's words are `alone`, checked above)
        if (!st.role) for (const c of leaves(st.goal)) if ('act' in c && c.act === 'give' && c.extra && STAND_INS[c.extra]) expect(st.text, `step ${i + 1}`).toContain(STAND_INS[c.extra].name);
      }
    });
  }
});

describe('quest text: role lines', () => {
  it('are short, plain, and use only the placeholders the runner fills', () => {
    for (const [k, lines] of Object.entries(ROLE_LINES)) {
      expect(lines.length, k).toBeGreaterThanOrEqual(2);
      for (const l of lines) {
        expect(l.length, l).toBeLessThanOrEqual(MAX.miss);
        expect(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{200D}]|\u2014|\u2013/u.test(l), l).toBe(false);
        for (const m of l.matchAll(/\{(\w+)\}/g)) expect(['p', 'goods', 'why', 'at', 'o'], l).toContain(m[1]);
      }
    }
  });
});

/** A fact must name something the game shows, found where the player looks (§3a rule 1). */
function factShown(f: Fact): boolean {
  switch (f.kind) {
    case 'place': return placeNames.has(f.v);
    case 'item': return itemNames.has(f.v);
    case 'part': return DAY_PARTS.includes(f.v as DayPart);
    case 'season': return seasonNames.has(f.v);
    case 'moon': return f.v === 'Full moon';
    // (somebody of the town, or the right answer among a step's choices)
    case 'who': return peopleNames.has(f.v) || ALL.some((d) => d.facts?.includes(f) && answersOf(d).includes(f.v));
  }
}

/** A riddle with a step that waits for the world (the flagstone, the ring hook, Q9 part 2): its exact-conditions and headless solve are checked when the flag goes. */
const hooked = (d: QuestDef) => d.steps.some((s) => s.hook?.length);
/** The step that carries the facts: the one that answers a guess, else the first with a time or goods, else the first. */
const factStep = (d: QuestDef) => d.steps.find((s) => s.guess) ?? d.steps.find((s) => s.holding?.length || s.when) ?? d.steps[0];

describe('riddle fairness lint', () => {
  const riddles = ALL.filter((q) => q.kind === 'riddle');
  it('has riddles to check', () => expect(riddles.length).toBeGreaterThanOrEqual(2));

  for (const d of riddles) {
    describe(d.id, () => {
      const facts = d.facts ?? [];
      it('encodes 2 to 4 facts, each of a kind the game shows, under their real names', () => {
        expect(facts.length).toBeGreaterThanOrEqual(2);
        expect(facts.length).toBeLessThanOrEqual(4);
        for (const f of facts) expect(factShown(f), `${f.kind} "${f.v}" is not shown by the game`).toBe(true);
      });

      it('points at every fact with words that are in the clue', () => {
        expect(d.clue, 'clue').toBeTruthy();
        for (const f of facts) {
          expect(f.via, `fact "${f.v}" needs the clue words (via)`).toBeTruthy();
          expect(norm(d.clue!), `"${f.via}" is not in the clue`).toContain(norm(f.via!));
        }
        // a clue that spells a fact out is not a riddle: the plain names belong in the nudges
        for (const f of facts) if (f.kind === 'item') expect(norm(d.clue!), `${f.v} is spelled out`).not.toContain(norm(f.v));
      });

      it('has two nudges, and the second names a fact outright', () => {
        expect(d.nudges?.length).toBe(2);
        const n2 = norm(d.nudges![1]);
        expect(facts.some((f) => n2.includes(norm(f.v))), 'nudge 2 names a fact').toBe(true);
        // enough clues: between clue, nudge 1 and nudge 2, the solution is complete
        for (const f of facts) expect(norm(`${d.clue} ${d.nudges!.join(' ')}`)).toContain(norm(f.v) === 'dusk' ? 'dusk' : norm(f.via!).slice(0, 8));
      });

      it('asks for exactly the facts across its steps (no hidden requirement, no unused clue)', () => {
        if (hooked(d)) return; // a step still waiting for the world is skipped on purpose (see the pending list below)
        // a place stood by is a fact, or it is the giver's own (the clue speaks where it is found); a place fact is a
        // condition, or where a step is done (its station's mark, the Hollow Stair for a depth) or its count is read
        const giverPlace = (d.giver as { place?: string }).place;
        const factPlaces = facts.filter((f) => f.kind === 'place').map((f) => placeIdByName(f.v) ?? stationIdByName(f.v));
        const asked = new Set<string>();
        const venues = new Set<string>(d.sites ?? []);
        const usedParts: string[] = [];
        const usedItems: string[] = [];
        const usedPeople: string[] = [];
        for (const st of d.steps) {
          // (whom to ask is a fact while it is the riddle; a step that offers answers names its people)
          if (st.guess) for (const c of leaves(st.goal)) if ('act' in c && c.act === 'talk') usedPeople.push(PERSON[c.id as PersonId].name);
          usedPeople.push(...answersOf({ ...d, steps: [st] }));
          if (st.where?.site && st.where.site !== giverPlace) asked.add(st.where.site);
          const station = typeof st.mark === 'object' ? (st.mark as { station?: string }).station : undefined;
          if (station) venues.add(station);
          if (leaves(st.goal).some((c) => 'depth' in c)) venues.add('stair');
          usedParts.push(...(st.when?.part ?? []));
          usedItems.push(...(st.holding ?? []).map((h) => h.id));
          // a use step is done at its place; one with no place is done within a ring of standing stones, or at any ruins
          if ('act' in st.goal && st.goal.act === 'use' && st.goal.id === RUIN_ACT) {
            asked.add(RUIN_ACT);
            expect(st.where, 'any ruins: no one place').toBeUndefined();
          } else if ('act' in st.goal && st.goal.act === 'use') {
            // (or the step's own words name the place: it is given, so it is no fact and needs no `where`)
            const told = !st.where && !!PLACE[st.goal.id!] && norm(st.text).includes(bare(PLACE[st.goal.id!].name));
            if (!told) expect(st.goal.id).toBe(st.where?.site ?? 'ring');
          }
        }
        expect(factPlaces.every(Boolean), 'every place fact is a place or a station').toBe(true);
        for (const p of asked) expect(factPlaces, `${p} is asked for but is no fact`).toContain(p);
        for (const p of factPlaces) expect(asked.has(p!) || venues.has(p!), `the fact ${p} is never used`).toBe(true);
        expect(usedPeople).toEqual(facts.filter((f) => f.kind === 'who').map((f) => f.v));
        // (an hour asked for twice is one fact)
        expect([...new Set(usedParts)]).toEqual(facts.filter((f) => f.kind === 'part').map((f) => f.v));
        expect(usedItems.sort()).toEqual(facts.filter((f) => f.kind === 'item').map((f) => matIdByName(f.v)).sort());
      });

      it('lets the player\'s marker show only the zone (or nothing, below ground)', () => {
        if (hooked(d)) return;
        expect(['zone', 'none']).toContain(factStep(d).mark);
      });
    });
  }
});

describe('steps waiting on something not built yet (skipped on purpose)', () => {
  for (const { d, i, st } of pendingSteps) {
    it.skip(`${d.id} step ${i + 1} waits for ${st.hook!.join(' + ')}: "${st.text}"`, () => {});
  }
  it('flags exactly the steps that cannot be done yet', () => {
    const wrong: string[] = [];
    for (const d of ALL) {
      d.steps.forEach((st: StepDef, i) => {
        if (!isLive(st.goal)) wrong.push(`${d.id} step ${i + 1}: an act with no hook`);
        // once what it waits for is a real thing in the realm, the flag must go
        const acts = leaves(st.goal).flatMap((c) => ('act' in c && c.id ? [c] : []));
        if (st.hook?.length && acts.length && acts.every((c) => 'act' in c && idKnown(c.act, c.id!))) wrong.push(`${d.id} step ${i + 1}: flagged but already works`);
      });
    }
    expect(wrong).toEqual([]);
  });
  it('none waits now (Q4 and Q9 part 2 landed); a search for a hidden thing asks for it by its host place, or below ground after the step down to its floor', () => {
    expect(pendingSteps.map((x) => `${x.d.id}:${x.i + 1}`)).toEqual([]);
    for (const d of QUESTS)
      for (const [i, st] of d.steps.entries())
        for (const c of leaves(st.goal)) {
          if (!('act' in c) || c.act !== 'search' || !c.id || !HIDDEN_DEF[c.id]) continue;
          const depth = HIDDEN_DEF[c.id].depth;
          if (depth !== undefined) {
            // on a Hollow Stair floor: an earlier step takes the player that deep, and the step names the floor
            expect(d.steps.slice(0, i).some((s) => leaves(s.goal).some((l) => 'depth' in l && l.depth === depth)), `${d.id}: down to ${depth} first`).toBe(true);
            expect(st.where, `${d.id} ${c.id}`).toBeUndefined();
            expect(norm(st.text)).toContain('floor');
            continue;
          }
          const host = HIDDEN_DEF[c.id].host!;
          // the step stands the player by the host, and its words name the host as the map shows it
          expect(st.where?.site, `${d.id} ${c.id}`).toBe(host);
          expect(norm(st.text).includes(bare(PLACE[host].name)), `${d.id}: "${st.text}" names ${PLACE[host].name}`).toBe(true);
          if (st.miss?.place) expect(norm(st.miss.place).includes(bare(PLACE[host].name)), `${d.id} miss.place`).toBe(true);
          expect(d.sites ?? [], `${d.id} needs its host to exist`).toContain(host);
        }
  });
});

describe('riddles are solvable from their facts alone (headless)', () => {
  const T0 = 1_800_000_000_000;
  const at = (part: DayPart) => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * { Dawn: 0.02, Day: 0.3, Dusk: 0.6, Night: 0.8 }[part];

  /**
   * Play one step with what the riddle's facts give (their day part, their goods) and the plain deed its words ask:
   * a place used, a ring stood in, a carve or a craft, a depth reached, a hidden thing lifted on its floor. A step with
   * a time or goods first meets its near-miss lines (empty-handed, then the wrong hour with the goods, then one short).
   */
  function playStep(g: Game, d: QuestDef, st: StepDef, heard: string[]) {
    const facts = d.facts!;
    const s0 = g.p.quests!.a[d.id].s;
    const part = st.when?.part ? (facts.find((f) => f.kind === 'part')!.v as DayPart) : 'Day';
    const wrong = (['Day', 'Night'] as DayPart[]).find((p) => p !== part)!;
    const items = (st.holding ?? []).length ? facts.filter((f) => f.kind === 'item').map((f) => matIdByName(f.v)!) : [];
    const goal = leaves(st.goal)[0];
    let fire: () => void;
    if ('act' in goal && goal.act === 'use' && goal.id === 'ring') {
      // within the first stone ring, a talisman carved and worn (the clue's "something you carved yourself")
      const ring = g.world.rings[0];
      g.p.x = ring.x + 0.5;
      g.p.y = ring.y + 1.5;
      g.p.equip.amulet = makeTalisman(new RNG(5), TALISMANS[0], d.band[1], 1);
      fire = () => moonTick(g, g.wallClock(), true);
    } else if ('act' in goal && goal.act === 'use' && goal.id === RUIN_ACT) {
      // by the first ruins: the act a click on any of them sends (tests/ruinuse.test.ts plays the click)
      const ruin = g.world.ruins[0];
      g.p.x = ruin.x + 0.5;
      g.p.y = ruin.y + 0.5;
      fire = () => g.act('use', RUIN_ACT);
    } else if ('act' in goal && goal.act === 'use') {
      const site = (g.world.places ?? []).find((p) => p.id === st.where!.site)!;
      expect(site, `${d.id}: the place exists in the realm`).toBeTruthy();
      g.p.x = site.x + 0.5;
      g.p.y = site.y + 0.5;
      fire = () => g.act('use', site.id);
    } else if ('act' in goal && goal.act === 'search' && HIDDEN_DEF[goal.id!]?.depth) {
      // on the floor of its depth, by the thing itself
      fire = () => {
        if (!g.delve) enterDelve(g, HIDDEN_DEF[goal.id!].depth!, 4242);
        const h = hiddenSites(g).find((x) => x.id === goal.id);
        if (!h) return;
        g.p.x = h.x + 0.5;
        g.p.y = h.y + 0.5;
        searchHidden(g, h);
      };
    } else if ('act' in goal) fire = () => g.act(goal.act, goal.id, goal.n);
    else if ('depth' in goal) fire = () => ((g.p.deepest = goal.depth), tickQuests(g));
    else throw new Error(`${d.id}: no driver for ${JSON.stringify(goal)}`);
    if (st.when || items.length) {
      g.wallClock = () => at(st.when ? wrong : part);
      fire();
      expect(heard.pop()).toBe(items.length ? st.miss!.items : st.miss!.time);
      const qty = (id: string) => st.holding!.find((h) => h.id === id)!.qty;
      for (const id of items) addMat(g.p.inv, id, qty(id));
      if (items.length && st.when) {
        fire();
        expect(heard.pop()).toBe(st.miss!.time);
      }
      expect(g.p.quests!.a[d.id].s, `${d.id}: still on the step`).toBe(s0);
      g.wallClock = () => at(part);
      if (items.length > 1) {
        removeMat(g.p.inv, items[0], 1);
        fire();
        expect(heard.pop()).toBe(st.miss!.some);
        addMat(g.p.inv, items[0], 1);
      }
    } else g.wallClock = () => at(part);
    fire();
    if (g.delve) leaveDelve(g);
    expect(g.p.quests!.a[d.id].s, `${d.id}: the step is done`).toBe(s0 + 1);
    for (const id of items) if (st.take) expect(countMat(g.p.inv, id), `${id} is taken`).toBe(0);
  }

  // (the residents' riddles need their town: tests/questpeople.test.ts)
  for (const d of ALL.filter((q) => q.kind === 'riddle' && !hooked(q) && !('person' in q.giver))) {
    it(`${d.id}: wrong guesses are answered, the facts finish every step, goods are taken`, () => {
      const g = new Game(newGame('R', 4242), 4242);
      g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
      g.p.xp.combat = xpForLevel(d.band[1]);
      expect(questStatus(g, d.id)).toBe('available');
      expect(accept(g, d.id)).toBe(true);
      const heard: string[] = [];
      g.on('toast', (t: string) => heard.push(t));
      for (const st of d.steps) playStep(g, d, st, heard);
      expect(questStatus(g, d.id)).toBe('ready');
      tickQuests(g);
      expect(claim(g, d.id)).toBe(true);
      expect(questView(g, d.id)!.status).toBe('done');
    });
  }
});
