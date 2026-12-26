// The residents' words (docs/design/town/voice.md §4; tickets P1 and P7): the banks, then how a line is chosen.
import { describe, expect, it } from 'vitest';
import { MAT } from '../src/data/items';
import { CAMP_KINDS, MONSTER } from '../src/data/monsters';
import { RECIPES } from '../src/data/recipes';
import { HOME_LINES, NOBODY_HOME, homeLine } from '../src/data/townhomes';
import { LINES, MARK_LINES, type Bank, type Facts } from '../src/data/townlines';
import { CLOSED_TALK } from '../src/data/realmclosed';
import { BRINDLEHOLLOW } from '../src/data/towns/brindlehollow';
import { MARK_IDS, POT_TAKES, SEATS, type SeatId } from '../src/data/townsfolk';
import { QUESTS } from '../src/data/quests';
import { TOWN_QUESTS } from '../src/data/questtown';
import { PATRONS, qtyName } from '../src/game/contracts';
import { SLOT_WORDS } from '../src/game/townanswers/common';
import type { NewsRow } from '../src/game/townkit';
import { mobsName } from '../src/game/tally';
import { bubbleFor, fill, greet, lineFor, newsFacts, priceFacts, type Memory } from '../src/game/townvoice';

const BANKS = SEATS.flatMap((seat) => Object.entries(LINES[seat]).map(([t, b]) => ({ id: `${seat}.${t}`, seat, b: b as Bank })));

const PLAYER = 'Maelis';
const mem = (): Memory => ({ last: [], once: [] });
/** Spread hashes, no dice. */
const hashOf = (i: number) => Math.imul(i + 1, 2654435761) >>> 0;
const habit = (seat: SeatId, id: string) => {
  const [t, i] = id.split('#');
  return (LINES[seat] as Record<string, Bank>)[t].says.split(' / ')[Number(i)].endsWith('*');
};
const text = (lines: { text: string }[]) => lines.map((l) => l.text).join(' | ');

describe('the banks', () => {
  it('each seat has replies of rung 1 and 4, its rungs go up, and a slot is declared where a line needs it', () => {
    for (const seat of SEATS) {
      const list = BANKS.filter((x) => x.seat === seat);
      expect(list.some((x) => x.b.kind === 'r' && x.b.rung === 1) && 'hour' in LINES[seat], seat).toBe(true);
      expect(list.map((x) => x.b.rung), seat).toEqual(list.map((x) => x.b.rung).sort());
    }
    for (const { id, b } of BANKS) {
      const used = new Set([...b.says.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((s) => s !== 'player'));
      expect([...used].sort(), id).toEqual(b.slots.split(' ').filter(Boolean).sort());
      expect(b.says.length, id).toBeGreaterThan(0);
    }
  });
  it('no template says what is closed in the realm; the habit is under one line in three', () => {
    const all = BANKS.flatMap((x) => x.b.says.split(' / ').map((v) => ({ id: x.id, v })));
    for (const { id, v } of all) expect(CLOSED_TALK.test(v), `${id}: ${v}`).toBe(false);
    expect(all.filter((x) => x.v.endsWith('*')).length / all.length).toBeLessThan(1 / 3);
  });
  it('filled, no line says "a Elixir", "The The Lanterns" or "1 bars", and gear may be plural', () => {
    for (const { id, b } of BANKS) {
      expect(b.says, id).not.toMatch(/\b(an?|A|An) \{/);
      expect(b.says, id).not.toMatch(/\b[Tt]he \{guild\}/);
      expect(b.says, id).not.toMatch(/\{qty\} (?!\{mat\}|wanted\b|together\b|so far\b)[a-z]/);
      if (id.startsWith('smith.')) expect(b.says, id).not.toMatch(/\b[Tt]hat \{item\}|\{item\} (is|was|has)\b/);
    }
  });
  it('the wardens always speak as a pair', () => {
    for (const { id, b } of BANKS.filter((x) => x.seat === 'gate_wardens')) for (const v of b.says.split(' / ')) expect(v, id).toMatch(/^W: .+ T: .+/);
  });
  it('filled with the longest real names, no line is over 95 characters, no voice of the pair over 48', () => {
    const longest = (list: string[]) => list.reduce((a, b) => (b.length > a.length ? b : a), '');
    const mats = Object.keys(MAT);
    const only: Record<string, string[]> = {
      gaveHides: ['hide'],
      gave: [...POT_TAKES],
      lastGift: [...POT_TAKES],
      gift: [...POT_TAKES],
      noFish: mats.filter((m) => m.startsWith('fish_')),
      noOre: mats.filter((m) => /^(ore|bar)_/.test(m)),
      dear: mats.filter((m) => m.startsWith('herb_')),
    };
    const potion = longest(mats.filter((m) => m.startsWith('pot_')).map((m) => MAT[m].name));
    const recipe = longest(RECIPES.filter((r) => r.outGear).map((r) => r.name));
    // a rare piece as loot.ts names one: a long prefix, tannage, base and suffix
    const gear = 'Fortunate Smokecured Gauntlets of the Hollow';
    const slots = {
      qty: 999, n: 999, gold: '99,999', price: '999.9g', was: '999.9g', shop: '999.9g', who: 'W'.repeat(16),
      items: longest(RECIPES.filter((r) => r.outMat).map((r) => qtyName(r.outMat!.id, 999))),
      mob: longest(Object.values(MONSTER).map((m) => m.name)),
      beast: longest(Object.values(MONSTER).flatMap((m) => m.regional?.title ?? [])),
      camp: longest(CAMP_KINDS.map((c) => c.name)),
      guild: 'G'.repeat(24),
      slot: longest(Object.values(SLOT_WORDS)),
      dir: 'south-east', far: 'A fair walk',
      mobs: longest(Object.keys(MONSTER).map(mobsName)), dest: longest(['Sallowmere Stockade', 'Scorchwell Redoubt', "Lampwright's Landing"]), who2: 'X'.repeat(16),
      title: longest([...QUESTS, ...TOWN_QUESTS].map((d) => d.reward.title ?? '').concat(PATRONS.map((p) => p.title))),
    };
    const over = new Set<string>();
    for (const { id, seat, b } of BANKS) {
      const t = id.split('.')[1];
      const item = t === 'brewed' || t === 'strong' ? potion : t === 'make' ? recipe : gear;
      const most = seat === 'gate_wardens' ? 48 : 95;
      b.says.split(' / ').forEach((v, i) => {
        for (const mat of only[t] ?? mats) {
          const out = fill(v, { ...slots, item, mat }, 'P'.repeat(16));
          expect(out, `${id}#${i}`).not.toBeNull();
          if (out!.some((l) => l.text.length > most)) over.add(`${id}#${i}`);
        }
      });
    }
    expect([...over]).toEqual([]);
  });
  it("the eight quests of quests2.md: an ask, an end and two memories at the giver's seat; one chance to be heard, no habit mark", () => {
    const givers: [string, SeatId][] = [
      ['q_no_name', 'courier'], ['q_fair_day', 'trader'], ['q_old_patient', 'apothecary'], ['q_left_over', 'vault_clerk'],
      ['q_twenty_three', 'innkeeper'], ['q_truer_note', 'smith'], ['q_three_answers', 'registrar'], ['q_tibs_list', 'gate_wardens'],
      // (data/questweb.ts)
      ['q_feathers_opinion', 'courier'], ['q_pot_with_a_lid', 'innkeeper'], ['q_not_even_the_smell', 'apothecary'], ['q_held_to_straw', 'smith'],
      ['q_shell_side_out', 'apothecary'], ['q_cold_note', 'courier'], ['q_star_under_hammer', 'smith'], ['q_light_past_the_wall', 'gate_wardens'],
      ['q_holds_water', 'apothecary'],
      // (data/questvale.ts)
      ['q_clean_enough', 'apothecary'], ['q_listen_first', 'smith'], ['q_priced_to_go', 'trader'], ['q_nobodys_supper', 'innkeeper'], ['q_one_too_many', 'vault_clerk'],
      ['q_slow_to_let_go', 'gate_wardens'], ['q_next_boots', 'gate_wardens'],
      ['q_far_hand', 'gate_wardens'], ['q_enough_for_three', 'apothecary'], ['q_longer_wick', 'smith'], ['q_three_lights', 'gate_wardens'],
      // (data/questlands.ts)
      ['q_one_gold_down', 'gate_wardens'], ['q_other_glove', 'trader'],
    ];
    const extra: Record<string, string[]> = { q_twenty_three: ['yes'], q_tibs_list: ['1', '2', '3', '4', '5', '6', '7'] };
    const named: string[] = [];
    for (const [quest, seat] of givers) {
      const banks = LINES[seat] as Record<string, Bank>;
      for (const part of ['ask', 'end', ...(extra[quest] ?? [])]) {
        const t = `${quest}_${part}`;
        named.push(`${seat}.${t}`);
        expect(banks[t], t).toMatchObject({ kind: 'r', rung: 1, slots: '' });
        expect(banks[t].says, t).not.toMatch(/ \/ |\*/);
        // (what is still true at the next visit is said once)
        expect(!!banks[t].once, t).toBe(part === 'ask' || /\d/.test(part));
      }
      const t = `${quest}_done`;
      named.push(`${seat}.${t}`);
      expect(banks[t], t).toMatchObject({ kind: 'r', rung: 2, slots: '' });
      const two = banks[t].says.split(' / ');
      expect(two, t).toHaveLength(2);
      // (after a habit line, one of the two can still be said)
      expect(two.filter((v) => v.endsWith('*')).length, t).toBeLessThan(2);
    }
    expect(BANKS.map((x) => x.id).filter((id) => id.includes('.q_')).sort()).toEqual(named.sort());
  });
  it('MARK_LINES has the three marks, HOME_LINES a line for every plot voice.md names, each a plot key of the plan', () => {
    expect(Object.keys(MARK_LINES).sort()).toEqual([...MARK_IDS].sort());
    for (const id of MARK_IDS) {
      const m = MARK_LINES[id]!;
      expect(!!m.broken, id).toBe(id === 'gate');
      for (const line of Object.values(m)) expect(line.replace('{names}', '')).not.toMatch(/[{}*]/);
    }
    const named = 'i a v 1 p l y u x o k 3 t w R h q O r 2 c d j m s 4'.split(' ');
    expect(Object.keys(HOME_LINES).sort()).toEqual([...named].sort());
    const keys = new Set(BRINDLEHOLLOW.plots.map((p) => p.key));
    for (const k of named) expect(keys.has(k), k).toBe(true);
    for (const seat of Object.values(BRINDLEHOLLOW.seats)) expect(named, seat.home).toContain(seat.home);
  });
});

describe('fill', () => {
  it('prints no habit mark, raises the head of a line, and a direction that opens a sentence', () => {
    expect(fill('{mat}? {dir}. {far}. Go.*', { mat: 'ore_iron', dir: 'north', far: 'Not far' }, PLAYER)).toEqual([{ text: 'Iron Ore? North. Not far. Go.' }]);
    expect(fill('{mat} is {dir} of here.', { mat: 'ore_iron', dir: 'north' }, PLAYER)).toEqual([{ text: 'Iron Ore is north of here.' }]);
    expect(fill('{beast} is due back.', { beast: 'the Lamp-Eater' }, PLAYER)).toEqual([{ text: 'The Lamp-Eater is due back.' }]);
  });
  it('`6 Iron Bars` from qty and mat side by side, `Iron Bar` from mat alone; the pair gives Wilf then Tib', () => {
    expect(fill('Sell {qty} {mat}, {player}.', { qty: 6, mat: 'bar_iron' }, PLAYER)).toEqual([{ text: 'Sell 6 Iron Bars, Maelis.' }]);
    expect(fill('Start with the {mat}.', { mat: 'bar_iron' }, PLAYER)).toEqual([{ text: 'Start with the Iron Bar.' }]);
    expect(fill('W: {qty} tapers. T: see {n}.', { qty: 3, n: 4 }, PLAYER)).toEqual([{ who: 'Wilf', text: '3 tapers.' }, { who: 'Tib', text: 'See 4.' }]);
    expect(fill('{who} did it.', {}, PLAYER)).toBeNull();
    expect(fill('{n} things.', { n: 1 }, PLAYER)).toBeNull();
    expect(fill('Good day, {player}.', {}, '')).toBeNull();
  });
});

describe('lineFor', () => {
  it('nothing true: null; the same facts and hash: the same line', () => {
    expect(lineFor('trader', {}, 3, [], PLAYER)).toBeNull();
    // (a bubble is no reply, and another seat's trigger is nobody's)
    expect(lineFor('trader', { up: { price: '2g', mat: 'hide', was: '1g' }, fetched: { qty: 1, mat: 'hide' } }, 3, [], PLAYER)).toBeNull();
    const facts: Facts = { hour: { n: 9 } };
    expect(lineFor('trader', facts, 12345, [], PLAYER)).toEqual(lineFor('trader', facts, 12345, [], PLAYER));
  });
  it('the first true trigger of the lowest rung wins; its variants run out by last3: the next trigger', () => {
    const facts: Facts = { hour: { n: 9 }, clothWorn: {}, empty: {} };
    for (let i = 0; i < 10; i++) expect(lineFor('trader', facts, hashOf(i), [], PLAYER)!.id).toMatch(/^empty#/);
    const next = lineFor('trader', facts, 7, ['empty#0', 'empty#1'], PLAYER)!;
    expect(next.id).toMatch(/^clothWorn#/);
    expect(next.rung).toBe(3);
    expect(lineFor('trader', { empty: {} }, 7, ['empty#0', 'empty#1'], PLAYER)).toBeNull();
  });
  it('a variant with a slot nobody gave, or {n} under 2, is passed over', () => {
    for (let i = 0; i < 40; i++) {
      expect(lineFor('trader', { hour: { n: 1 } }, hashOf(i), [], PLAYER)!.id).not.toBe('hour#0');
      // no `shop`: the first line of the bank cannot be written, nor `{n} things` with one good
      expect(lineFor('trader', { sell: { price: '9g', mat: 'hide', qty: 4, n: 1 } }, hashOf(i), [], PLAYER)!.id).not.toMatch(/^sell#(0|4)$/);
    }
  });
  it('200 hashes in a row, each remembering the last three: no line twice within three, the habit never twice running, one in three at most', () => {
    for (const seat of SEATS) {
      const facts: Facts = { hour: { n: 9 } };
      const said: string[] = [];
      for (let i = 0; i < 200; i++) {
        const s = lineFor(seat, facts, hashOf(i), said.slice(-3).reverse(), PLAYER)!;
        expect(said.slice(-3), seat).not.toContain(s.id);
        said.push(s.id);
      }
      const spice = said.map((id) => habit(seat, id));
      for (let i = 2; i < spice.length; i++) expect(spice.slice(i - 2, i + 1).filter(Boolean).length, `${seat} ${i}`).toBeLessThanOrEqual(1);
    }
  });
  it('`above` 1: a line of rung 2 or more; rung 4 draws from all its true triggers', () => {
    const facts: Facts = { empty: {}, clothWorn: {}, hour: { n: 9 }, dawn: {} };
    expect(lineFor('trader', facts, 5, [], PLAYER, 1)!.rung).toBe(3);
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) seen.add(lineFor('trader', facts, hashOf(i), [], PLAYER, 3)!.id.split('#')[0]);
    expect([...seen].sort()).toEqual(['dawn', 'hour']);
    expect(lineFor('trader', facts, 5, [], PLAYER, 4)).toBeNull();
  });
});

describe('greet', () => {
  const facts: Facts = { empty: {}, clothWorn: {}, hour: { n: 9 } };
  it('asked twice within a minute: a higher rung; a third time: nothing; a minute later: as at first', () => {
    const m = mem();
    greet('trader', facts, m, 1000, 1, PLAYER, 1);
    expect(m.rung).toBe(1);
    expect(greet('trader', facts, m, 2000, 1, PLAYER, 2).length).toBe(1);
    expect(m.rung).toBe(3);
    const last = [...m.last];
    expect(greet('trader', facts, m, 3000, 1, PLAYER, 3)).toEqual([]);
    expect(greet('trader', facts, m, 4000, 1, PLAYER, 4)).toEqual([]);
    expect([m.last, m.rung, m.at, m.times]).toEqual([last, 3, 4000, 4]);
    expect(greet('trader', facts, m, 70_000, 1, PLAYER, 5).length).toBe(1);
    expect([m.rung, m.times]).toEqual([1, 1]);
  });
  it('a `once` line is said once; a hook once a realm day; a new deed is answered at once whatever the count', () => {
    const m = mem();
    const back: Facts = { lastSale: { mat: 'hide', gold: '40' }, hour: { n: 9 } };
    expect(text(greet('trader', back, m, 0, 1, PLAYER, 0))).toContain('40');
    expect(m.once).toEqual(['lastSale']);
    greet('trader', back, m, 100_000, 1, PLAYER, 0);
    expect(m.last[0]).toMatch(/^hour#/);

    const h = mem();
    const hook = (LINES.trader.bow.says as string).replace('{player}', PLAYER);
    expect(text(greet('trader', { bow: {} }, h, 0, 4, PLAYER, 0))).toBe(hook);
    expect(h.hook).toBe(4);
    h.last = [];
    expect(greet('trader', { bow: {} }, h, 100_000, 4, PLAYER, 0)).toEqual([]);
    expect(text(greet('trader', { bow: {} }, h, 200_000, 5, PLAYER, 0))).toBe(hook);

    const d = mem();
    greet('trader', facts, d, 0, 1, PLAYER, 1);
    greet('trader', facts, d, 1000, 1, PLAYER, 2);
    greet('trader', facts, d, 2000, 1, PLAYER, 3);
    const sold = greet('trader', { ...facts, sold: { gold: '74' } }, d, 3000, 1, PLAYER, 0, 'sold');
    expect(text(sold)).toContain('74');
    expect([d.rung, d.times]).toEqual([1, 1]);
  });
});

describe('the hook', () => {
  it('comes on the second word, before the states; not again that day', () => {
    const facts: Facts = { empty: {}, bow: {}, clothWorn: {}, hour: { n: 9 } };
    const m = mem();
    greet('trader', facts, m, 0, 1, PLAYER, 1);
    expect(m.last[0]).toMatch(/^empty#/);
    greet('trader', facts, m, 1000, 1, PLAYER, 1);
    expect(m.last[0]).toBe('bow#0');
    m.last = [];
    greet('trader', facts, m, 100_000, 1, PLAYER, 1);
    greet('trader', facts, m, 101_000, 1, PLAYER, 1);
    expect(m.last[0]).toMatch(/^clothWorn#/);
  });
  it('every seat has one, and it needs no slot', () => {
    for (const { id, seat, b } of BANKS) if (b.kind === 'r' && b.rung === 2) expect(b.slots, `${seat} ${id}`).toBe('');
    expect(new Set(BANKS.filter((x) => x.b.kind === 'r' && x.b.rung === 2).map((x) => x.seat)).size).toBe(SEATS.length);
  });
});

describe('newsFacts, priceFacts, homeLine', () => {
  const row = (kind: NewsRow['kind'], at: string, what: string, who = ['Bram']): NewsRow => ({ id: 1, t: 0, kind, at, what, who });
  it('one teller a row, as the table says; a mark worn and a gift to a mark: nobody', () => {
    const cases: [NewsRow, SeatId, Facts][] = [
      [row('craft', 'forge', 'Iron Sword'), 'smith', { rare: { who: 'Bram', item: 'Iron Sword' } }],
      [row('craft', 'alembic', 'Mending Elixir'), 'apothecary', { strong: { who: 'Bram', item: 'Mending Elixir' } }],
      [row('gave', 'pot', 'fish_trout'), 'innkeeper', { gift: { who: 'Bram', mat: 'fish_trout' } }],
      [row('beast', 'wat_coppersmile', 'Wat Coppersmile', ['Bram', 'Ash']), 'gate_wardens', { fallen: { beast: 'Wat Coppersmile', who: 'Bram' } }],
      [row('fall', '', 'Hedge Bandit'), 'innkeeper', { fall: { who: 'Bram', mob: 'Hedge Bandit' } }],
      [row('mark', 'gate', 'whole'), 'smith', { gateTurns: { who: 'Bram' } }],
      [row('mark', 'awnings', 'whole'), 'trader', { clothTurns: { who: 'Bram' } }],
      [row('mark', 'lamps', 'whole'), 'gate_wardens', { lampsTurn: { who: 'Bram' } }],
    ];
    for (const [r, seat, facts] of cases) {
      expect(newsFacts(r)).toEqual({ seat, facts });
      const said = bubbleFor(seat, facts, 8);
      expect(said, seat).not.toBeNull();
      expect(bubbleFor(seat, facts, 8)).toEqual(said);
    }
    expect(newsFacts(row('mark', 'gate', 'worn'))).toBeNull();
    expect(newsFacts(row('gave', 'gate', 'bar_iron'))).toBeNull();
    expect(newsFacts(row('fall', '', 'Hedge Bandit', []))).toBeNull();
    // (a reply is no bubble)
    expect(bubbleFor('trader', { empty: {} }, 0)).toBeNull();
  });
  it('a herb gone up: Sabeth, then Dorcas; no iron ore: Sabeth, then Hilde; no raw trout: Sabeth, then Ressa', () => {
    const seats = (kind: 'up' | 'down' | 'none', mat: string) => priceFacts({ kind, mat, price: 12.25, was: 8 }).map((x) => x.seat);
    expect(priceFacts({ kind: 'up', mat: 'herb_mirewort', price: 12.25, was: 8 })).toEqual([
      { seat: 'trader', facts: { up: { price: '12.3g', mat: 'herb_mirewort', was: '8g' } } },
      { seat: 'apothecary', facts: { dear: { mat: 'herb_mirewort', price: '12.3g' } } },
    ]);
    expect(seats('none', 'ore_iron')).toEqual(['trader', 'smith']);
    expect(seats('none', 'bar_iron')).toEqual(['trader', 'smith']);
    expect(seats('none', 'fish_trout')).toEqual(['trader', 'innkeeper']);
    expect(seats('down', 'herb_mirewort')).toEqual(['trader']);
    expect(seats('up', 'ore_iron')).toEqual(['trader']);
    for (const t of priceFacts({ kind: 'none', mat: 'fish_trout', price: 1, was: 1 })) expect(bubbleFor(t.seat, t.facts, 1), t.seat).not.toBeNull();
  });
  it('a home with nobody named', () => {
    expect(homeLine('i')).toBe('Sabeth Crane lives here. The step is swept.');
    expect(homeLine('x')).toBe(`${NOBODY_HOME} Seeds are drying on the sill.`);
    expect(homeLine('e')).toBe(NOBODY_HOME);
  });
});
