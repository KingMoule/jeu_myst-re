// The Marchbook's pages of quests, people, the counter in town and named gear: each opens by what the reader did or saw, and
// names nothing they have not met, alone and in a realm.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { QUESTS } from '../src/data/quests';
import { PERSON, TOWNSFOLK } from '../src/data/townsfolk';
import { SETS, UNIQUES } from '../src/data/uniques';
import { ASKED, NAMED, QUEST_STATE, SHOP } from '../src/data/wiki/folk';
import type { Game } from '../src/game/game';
import { GOAL_ORDER } from '../src/game/goals';
import { addMat } from '../src/game/inventory';
import { newQuestSave, questView } from '../src/game/quests';
import { rewardBits } from '../src/game/questgives';
import { makeSetPiece, makeUnique } from '../src/game/sets';
import { known } from '../src/game/wikiknown';
import { listPage } from '../src/game/wikilists';
import { page } from '../src/game/wikipages';
import type { Page } from '../src/game/wikitypes';
import { questbookModel } from '../src/ui/questbook';
import { newsSource } from '../src/ui/wikinews';
import { asPage, faultsOf, field, inRealm, linksOf, strangersIn, textOf } from './fixtures/wikifield';

const WORLDS: [string, (g: Game) => Game][] = [['alone', (g) => g], ['in a realm', inRealm]];
const kinds = (g: Game, seen: string[] = []) => [...known(g, seen).entries.values()].filter((e) => ['quest', 'person', 'shop', 'unique', 'set'].includes(e.kind)).map((e) => e.id);
const past = (g: Game): Game => ((g.p.goalsDone = GOAL_ORDER.map((x) => x.id)), g);
/** `told`: names the page may say though they are not met, for the game itself has told them (a quest its giver and its own words). */
const sound = (g: Game, id: string, seen: string[] = [], told = ''): string => {
  const k = known(g, seen);
  const p = page(g, id, k)!;
  expect(p, id).toBeTruthy();
  expect(faultsOf(k, p), id).toEqual([]);
  expect(strangersIn(g, k, p).filter((n) => !told.includes(n)), id).toEqual([]);
  return textOf(p);
};

describe.each(WORLDS)('what is not met has no page, %s', (_, world) => {
  it('a new character: no quest but those on offer, nobody, no counter, no named gear', () => {
    const g = world(field());
    expect(kinds(g).filter((id) => !id.startsWith('quest.'))).toEqual([]);
    for (const id of ['person.smith', 'shop.counter', `unique.${UNIQUES[0].id}`, `set.${SETS[0].id}`]) expect(page(g, id), id).toBeNull();
    for (const l of ['people', 'named']) expect(listPage(g, `list.${l}`), l).toBeNull();
  });
  it('an id that is none, or only looks like one, opens nothing', () => {
    expect(kinds(world(field()), ['unique.x', 'set.x.y', `set.${SETS[0].id}`, `set.${SETS[0].id}.nothing`, 'person.constructor', 'unique.toString', 'shop.x', 'quest.x'])).toEqual(kinds(world(field())));
  });
});

/** The reward on a page, as it is written: its rows, and what is said of the uniques owed. */
const gives = (p: ReturnType<typeof asPage>): string[] => p.sections.filter((s) => s.id === 'reward' || s.id === 'owed').flatMap((s) => (s.table ? s.table.rows.map((r) => (typeof r.cells[0] === 'string' ? r.cells[0] : (r.cells[0] as { text: string }).text)) : [s.text!]));
/** The reward on the quest's card in the Questbook. */
const onCard = (g: Game, id: string): string[] => {
  const m = questbookModel(g);
  const c = [...m.active, ...m.available, ...m.done].find((x) => x.id === id)!;
  expect(c, id).toBeTruthy();
  return [...c.reward.map((w) => w[0].toUpperCase() + w.slice(1)), ...(c.owed ? [c.owed.length ? ['The chest may hold one of these:', ...c.owed.map((u) => `${u.name}: ${u.lore}`)].join('\n') : 'Nothing is owed to you now, so the chest holds a piece of gear rolled for your level.'] : [])];
};

/** What the Questbook says of a quest with `at` steps behind the running one; all of it with no `at`. */
const toldOf = (q: (typeof QUESTS)[number], at?: number): string =>
  JSON.stringify([q.clue, q.gloss, q.found, 'person' in q.giver ? PERSON[q.giver.person].name : '', q.steps.slice(0, at === undefined ? undefined : at + 1).map((s) => s.text), rewardBits(q.reward), at === undefined && q.journal]);

describe.each(WORLDS)('a quest, %s', (_, world) => {
  const start = (s: 'a' | 'd', id: string, step = 0) => {
    const g = past(field());
    g.p.quests = { ...newQuestSave(), ...(s === 'a' ? { a: { [id]: { s: step, c: 0, t: g.now } } } : { d: [id] }) };
    return world(g);
  };
  it('tells the steps done and the running one, never a word nor a count of those ahead, nor the story', () => {
    for (const q of QUESTS) {
      for (let at = 0; at < q.steps.length; at++) {
        const g = start('a', q.id, at);
        const p = page(g, `quest.${q.id}`)!;
        const steps = p.sections.find((s) => s.id === 'steps')!;
        expect(steps.table!.rows.length, `${q.id} ${at}`).toBe(at + 1);
        expect(p.sections.some((s) => s.id === 'story'), q.id).toBe(false);
        expect(textOf(p)).not.toContain(q.journal);
      }
    }
  });
  it('says of the reward and the level what the card says, no less and no more, in every state', () => {
    for (const q of QUESTS) {
      for (const g of [start('a', q.id), start('a', q.id, q.steps.length), start('d', q.id)]) {
        const p = page(g, `quest.${q.id}`)!;
        expect(gives(p), q.id).toEqual(onCard(g, q.id));
        const level = questView(g, q.id)!.level.replace('Level ', '').replace('-', ' to ');
        expect(p.facts.find((f) => f.label === 'Level')!.value, q.id).toBe(level);
        const l = listPage(g, 'list.quests')!.table;
        expect(l.rows.find((r) => r.id === `quest.${q.id}`)!.cells[l.cols.findIndex((c) => c.key === 'level')], q.id).toBe(level);
      }
    }
    const g = world(past(field()));
    for (const e of known(g).listed.filter((x) => x.kind === 'quest')) expect(gives(page(g, e.id)!), e.id).toEqual(onCard(g, e.key));
  });
  it('links the goods its steps and its clue name, once they have a page and never before', () => {
    const rich = (id: string, step: number) => {
      const g = start('a', id, step);
      for (const m of Object.keys(MAT)) addMat(g.p.stash, m, 1);
      return g;
    };
    const all = QUESTS.flatMap((q) => linksOf(page(rich(q.id, q.steps.length), `quest.${q.id}`)!).filter((r) => r.id.startsWith('item.') && !r.id.includes('#')));
    expect(all.length).toBeGreaterThan(20);
    for (const r of all) expect([MAT[r.id.slice(5)].name, `${MAT[r.id.slice(5)].name}s`]).toContain(r.text);
    const steps = (g: Game) => page(g, 'quest.q_masons_debt')!.sections.find((s) => s.id === 'steps')!.table!.rows.map((r) => (r.cells[0] as { line: string }).line);
    // (a crag is no good: "a Fenslate Crag" keeps its name whole)
    expect(steps(rich('q_masons_debt', 1))[0]).toBe('Cut 10 [[item.st_fenslate|Fenslate]] at a Fenslate Crag in the Mirefen.');
    // somebody who has met less reads the same words with fewer links
    let fewer = 0;
    for (const q of QUESTS) {
      const fresh = world(field());
      fresh.p.quests = { ...newQuestSave(), a: { [q.id]: { s: q.steps.length, c: 0, t: fresh.now } } };
      const [few, many] = [fresh, rich(q.id, q.steps.length)].map((g) => ({ k: known(g), p: page(g, `quest.${q.id}`)! }));
      const goods = (p: Page) => linksOf(p).filter((r) => r.id.startsWith('item.') && !r.id.includes('#')).map((r) => r.id);
      for (const id of goods(few.p)) expect(few.k.entries.has(id), id).toBe(true);
      fewer += goods(many.p).filter((id) => !few.k.entries.has(id)).length;
    }
    expect(fewer).toBeGreaterThan(0);
  });
  it('says its kind once, under its name', () => {
    const g = world(past(field()));
    for (const e of known(g).listed) expect((page(g, e.id)?.facts ?? []).map((f) => f.value), e.id).not.toContain(e.under);
  });
  it('shows what it is about: a good it names or a land it is in, and no picture where the reader has met neither', () => {
    const seen = new Set<string>();
    for (const q of QUESTS) {
      const g = start('a', q.id, q.steps.length);
      const { picture } = page(g, `quest.${q.id}`)!;
      expect(['item', 'land', 'none'], q.id).toContain(picture.kind);
      if (picture.kind !== 'none') expect(known(g).entries.has(`${picture.kind}.${picture.key}`), q.id).toBe(true);
      seen.add(`${picture.kind}.${picture.key}`);
    }
    expect(seen.size).toBeGreaterThan(5);
  });
  it('once done, tells its story; every page is sound at every state', () => {
    for (const q of QUESTS) {
      const text = sound(start('d', q.id), `quest.${q.id}`, [], toldOf(q));
      expect(text, q.id).toContain(q.journal);
      sound(start('a', q.id), `quest.${q.id}`, [], toldOf(q, 0));
    }
  });
  it('on offer, shows only what the Questbook does: no step', () => {
    const g = world(past(field()));
    const offered = known(g).listed.filter((e) => e.kind === 'quest');
    expect(offered.length).toBeGreaterThan(0);
    for (const e of offered) {
      sound(g, e.id, [], toldOf(QUESTS.find((q) => e.id === `quest.${q.id}`)!, -1));
      expect(page(g, e.id)!.sections.map((s) => s.id)).not.toContain('steps');
      expect(page(g, e.id)!.facts.at(-1)!.value).toBe(QUEST_STATE.available);
    }
    const l = listPage(g, 'list.quests')!;
    expect(l.table.rows.length).toBe(offered.length);
    expect(faultsOf(known(g), asPage(l))).toEqual([]);
  });
});

describe('the townsfolk', () => {
  it('have a page once spoken with, in the realm alone', () => {
    const seen = Object.keys(PERSON).map((id) => `person.${id}`);
    expect(kinds(field(), seen).filter((x) => x.startsWith('person.'))).toEqual([]);
    const g = inRealm(field());
    expect(kinds(g, ['person.smith']).filter((x) => x.startsWith('person.'))).toEqual(['person.smith']);
    for (const id of seen) expect(sound(g, id, [id]), id).toContain(PERSON[id.slice(7) as keyof typeof PERSON].name);
    expect(faultsOf(known(g, seen), asPage(listPage(g, 'list.people', known(g, seen))!))).toEqual([]);
  });
  it('are known by a quest of theirs that was taken, not by one on offer', () => {
    const q = QUESTS.find((x) => 'person' in x.giver)!;
    const giver = 'person' in q.giver ? q.giver.person : '';
    const g = inRealm(past(field()));
    expect(kinds(g)).not.toContain(`person.${giver}`);
    g.p.quests = { ...newQuestSave(), d: [q.id] };
    expect(sound(g, `person.${giver}`)).toContain(q.title);
    expect(sound(g, `quest.${q.id}`)).toContain(PERSON[giver as keyof typeof PERSON].name);
  });
  it('each have a sentence of their own', () => {
    expect(Object.keys(ASKED).sort()).toEqual(Object.keys(PERSON).sort());
    expect(Object.keys(TOWNSFOLK).every((id) => id in ASKED)).toBe(true);
  });
});

describe.each(WORLDS)('the counter in town, %s', (_, world) => {
  it('has a page once stood at: the stock and its prices as the counter has them, and what it pays for what is held', () => {
    const g = world(field());
    g.p.inv.fill(null);
    expect(sound(g, 'shop.counter', ['shop.counter'])).toContain(SHOP.paysNone);
    addMat(g.p.inv, 'ore_copper', 7);
    const text = sound(g, 'shop.counter', ['shop.counter']);
    expect(text).not.toContain(SHOP.paysNone);
    const p = page(g, 'shop.counter', known(g, ['shop.counter']))!;
    const table = (id: string) => p.sections.find((s) => s.id === id)!.table!;
    expect(table('sells').rows.map((r) => [r.id, r.cells[1]])).toEqual(g.vendorStock().map((s) => [s.id, s.price]));
    expect(table('pays').rows.map((r) => [r.id, r.cells[1], r.cells[2]])).toEqual([['ore_copper', 7, g.matVendorPrice('ore_copper')]]);
  });
});

describe.each(WORLDS)('named gear, %s', (_, world) => {
  const r = new RNG(7);
  it('a unique has a page once held, and keeps it once seen', () => {
    for (const u of UNIQUES) {
      const g = world(field());
      g.p.inv[0] = { kind: 'item', item: makeUnique(r, u, 30) };
      expect(kinds(g).filter((x) => /^(unique|set)\./.test(x)), u.id).toEqual([`unique.${u.id}`]);
      expect(sound(g, `unique.${u.id}`)).toContain(u.lore);
      const seen = newsSource(g).held!();
      expect(seen).toContain(`unique.${u.id}`);
      g.p.inv[0] = null;
      expect(sound(g, `unique.${u.id}`, [...seen])).toContain(NAMED.fromNone);
    }
  });
  it('a set names the pieces had, and neither the others nor how many', () => {
    for (const s of SETS) {
      const g = world(field());
      g.p.inv[0] = { kind: 'item', item: makeSetPiece(r, s, 1, 30) };
      const text = sound(g, `set.${s.id}`);
      expect(text).toContain(s.pieces[1].name);
      expect(text).not.toContain(s.pieces[0].name);
      const seen = newsSource(g).held!();
      g.p.inv[0] = null;
      expect(sound(g, `set.${s.id}`, [...seen])).toContain(s.pieces[1].name);
      const l = listPage(g, 'list.named', known(g, seen))!;
      expect(l.table.rows.map((x) => x.id)).toEqual([`set.${s.id}`]);
      expect(faultsOf(known(g, seen), asPage(l))).toEqual([]);
    }
  });
  it('one that fell is known from the record, with who left it', () => {
    const g = world(field());
    const u = UNIQUES[0];
    g.p.beasts = { wolf: 40 };
    g.p.felled = { wolf: [40, 100] };
    g.p.spoils = { wolf: { [u.id]: [1, 1, 12] } };
    expect(sound(g, `unique.${u.id}`)).toContain('Grey Wolf');
  });
});
