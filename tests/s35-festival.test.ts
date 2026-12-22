// S3.5a: a festival with several players (docs/design/server-s3.md "Build plan S3.5" §1, §2). Staging: tests/s35-kit.ts. Texts come from
// `FEST_SAID` (src/data/seasons.ts), numbers from seasons.ts: type neither.
import { describe, expect, it, vi } from 'vitest';
import { FEST_LINES, FEST_SAID } from '../src/data/seasons';
import { charOf, type Actor } from '../src/game/actor';
import { affinity } from '../src/game/bonds';
import { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import {
  FEST_GENEROUS, FEST_GOAL, FEST_MIN, FEST_TONICS, FEST_WARM_MAX, keepsakesFree, ownSeason, wearFlourish, weaveFlourish, wornFlourish,
} from '../src/game/seasons';
import { migrate, saveJson } from '../src/game/save';
import { seasonRealmHtml } from '../src/ui/seasons';
import { SEED, as, fresh, heard, second } from './s33b-kit';
import { leave, rejoin } from './s34-kit';
import { closeFest, feels, nameOf, offers, openFest } from './s35-kit';

const tonics = (g: Game, a: Actor, mat: string) => countMat(charOf(g, a).inv, mat);

describe('S3.5a festivals by player', () => {
  // The worked example: what the realm holds for an absent player, then their join, then a second join.
  it('a keepsake given to a player who is away waits on the realm and is theirs, told once, as they join', () => {
    const g = fresh();
    const b = second(g);
    const def = openFest(g);
    const line = FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, nameOf(def.tonic));
    const gone = leave(g, b);
    g.giveKeepsake(gone.ref, line);
    expect(g.s.market.away![gone.ref]).toMatchObject({ keepsakes: 1, notes: [line] });
    const said = heard(g);
    const back = rejoin(g, gone);
    expect(g.s.market.away).toBeUndefined();
    expect([keepsakesFree(back.mine), keepsakesFree(g.s)]).toEqual([1, 0]);
    expect(as(g, back, () => ownSeason(g))).toEqual({ keepsakes: 1 });
    const again = rejoin(g, leave(g, back));
    expect(keepsakesFree(again.mine)).toBe(1);
    expect(said.filter((m) => m.text === line)).toEqual([{ ref: gone.ref, text: line }]);
  });

  it('two players and an absent one gave enough and the goal is met: each gets FEST_TONICS tonics and one keepsake, the absent one at the join', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cade');
    const def = openFest(g);
    expect(offers(g, a, FEST_GOAL)).toBeGreaterThanOrEqual(FEST_GOAL);
    for (const x of [b, c]) expect(offers(g, x, FEST_MIN * 2)).toBeGreaterThanOrEqual(FEST_MIN);
    const gone = leave(g, c);
    closeFest(g);
    expect(g.s.season!.fest).toMatchObject({ done: true, ok: true });
    expect([tonics(g, a, def.tonic), tonics(g, b, def.tonic)]).toEqual([FEST_TONICS, FEST_TONICS]);
    expect([keepsakesFree(g.s), keepsakesFree(b.mine)]).toEqual([1, 1]);
    const line = FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, nameOf(def.tonic));
    expect(g.s.market.away![gone.ref]).toMatchObject({ keepsakes: 1, mats: { [def.tonic]: FEST_TONICS }, notes: [line] });
    const back = rejoin(g, gone);
    expect(g.s.market.away).toBeUndefined();
    expect(tonics(g, back, def.tonic)).toBe(FEST_TONICS);
    expect(keepsakesFree(back.mine)).toBe(1);
  });

  it('a player who gave less than FEST_MIN, or any player when the goal is not met, gets nothing and hears nothing of thanks', () => {
    // the goal met: the two who gave crumbs, one of them away
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cade');
    const def = openFest(g);
    expect(offers(g, b, FEST_GOAL)).toBeGreaterThanOrEqual(FEST_GOAL);
    for (const x of [a, c]) {
      expect(offers(g, x, 1)).toBeLessThan(FEST_MIN);
      expect(g.s.season!.fest!.by[x.ref]).toBeGreaterThan(0);
    }
    const gone = leave(g, c);
    const said = heard(g);
    closeFest(g);
    const back = rejoin(g, gone);
    expect(g.s.season!.fest!.ok).toBe(true);
    expect([tonics(g, a, def.tonic), tonics(g, back, def.tonic)]).toEqual([0, 0]);
    expect([keepsakesFree(g.s), keepsakesFree(back.mine)]).toEqual([0, 0]);
    expect(g.s.market.away).toBeUndefined();
    expect(said.filter((m) => m.ref !== b.ref && m.text.includes(def.fest.keepsake))).toEqual([]);
    expect(said.filter((m) => m.ref === b.ref && m.text.includes(def.fest.keepsake))).toHaveLength(1);

    // the goal not met: all three gave enough, and none of them is thanked
    const h = fresh();
    const x = h.actor;
    const y = second(h);
    const z = second(h, 'Cade');
    const short = openFest(h);
    for (const p of [x, y, z]) expect(offers(h, p, FEST_MIN * 2)).toBeGreaterThanOrEqual(FEST_MIN);
    const away = leave(h, z);
    const all = heard(h);
    closeFest(h);
    const home = rejoin(h, away);
    expect(h.s.season!.fest).toMatchObject({ done: true, ok: false });
    expect([x, y, home].map((p) => tonics(h, p, short.tonic))).toEqual([0, 0, 0]);
    expect([keepsakesFree(h.s), keepsakesFree(y.mine), keepsakesFree(home.mine)]).toEqual([0, 0, 0]);
    expect(h.s.market.away).toBeUndefined();
    expect(all.filter((m) => m.text.includes(short.fest.keepsake))).toEqual([]);
  });

  it('with two players in the game the realm\'s closing line is said once, without "You receive", and each giver hears FEST_SAID.thanked alone', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const def = openFest(g);
    offers(g, a, FEST_GOAL);
    offers(g, b, FEST_MIN * 2);
    const said = heard(g);
    closeFest(g);
    const line = FEST_SAID.thanked(def.fest.keepsake, nameOf(def.tonic));
    const closing = said.filter((m) => m.text.includes(`${def.fest.name} ends`));
    expect(closing).toHaveLength(1);
    // the thanks' opening words, up to the keepsake's name
    expect(closing[0].text).not.toContain(line.slice(0, line.indexOf(def.fest.keepsake)));
    expect(said.filter((m) => m.text.includes(line))).toEqual([{ ref: a.ref, text: line }, { ref: b.ref, text: line }]);
  });

  it('alone in the game, the giver hears it inside the realm\'s closing line, as in solo; an absent giver\'s thanks are never in that line', () => {
    const g = fresh();
    const def = openFest(g);
    const line = FEST_SAID.thanked(def.fest.keepsake, nameOf(def.tonic));
    offers(g, g.actor, FEST_GOAL);
    const said = heard(g);
    closeFest(g);
    const closing = said.filter((m) => m.text.includes(`${def.fest.name} ends`));
    expect(closing).toHaveLength(1);
    expect(closing[0].ref).toBe(g.actor.ref);
    expect(closing[0].text.endsWith(` ${line}`)).toBe(true);
    expect(said.filter((m) => m.text.includes(line))).toEqual(closing);

    // an absent giver: with the player in the game giving nothing, then giving enough too
    for (const gives of [false, true]) {
      const h = fresh();
      const b = second(h);
      const d = openFest(h);
      offers(h, b, FEST_GOAL);
      if (gives) offers(h, h.actor, FEST_MIN * 2);
      const gone = leave(h, b);
      const all = heard(h);
      closeFest(h);
      const thanks = FEST_SAID.thanked(d.fest.keepsake, nameOf(d.tonic));
      const theirs = FEST_SAID.thankedAway(d.fest.name, d.fest.keepsake, nameOf(d.tonic));
      const end = all.filter((m) => m.text.includes(`${d.fest.name} ends`));
      expect(end).toHaveLength(1);
      expect(end[0].text.includes(thanks)).toBe(gives);
      expect(end[0].text.split(d.fest.keepsake)).toHaveLength(gives ? 2 : 1);
      expect(all.filter((m) => m.text.includes(d.fest.keepsake))).toEqual(gives ? end : []);
      expect(h.s.market.away![gone.ref].notes).toEqual([theirs]);
    }
  });

  it('the most generous hand is a player who is away: the toast and the Chronicle name them, and nothing throws', () => {
    const g = fresh();
    const b = second(g);
    const def = openFest(g);
    offers(g, g.actor, FEST_MIN * 2);
    offers(g, b, FEST_GOAL);
    const gone = leave(g, b);
    feels(g, 2, 100, {});
    const queued = vi.spyOn(g.sim, 'queueLine');
    expect(() => closeFest(g)).not.toThrow();
    const toasts = FEST_LINES.toast.map((t) => t.split('{f}').join(gone.ch.name).split('{fest}').join(def.fest.name));
    expect(queued.mock.calls.filter((c) => toasts.includes(c[1]))).toHaveLength(1);
    queued.mockRestore();
    const stories = g.s.chronicle!.issues[0].stories;
    expect(stories.find((t) => t.startsWith(FEST_SAID.thanksStory))).toContain(gone.ch.name);
    expect(stories.find((t) => t.startsWith(FEST_SAID.toastedStory))).toContain(gone.ch.name);
    expect(() => rejoin(g, gone)).not.toThrow();
  });

  it('each player\'s offerings warm the town FEST_WARM_MAX times a festival: one player at the cap takes nothing from the other', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    openFest(g);
    for (const x of g.s.agents) x.online = false;
    const w = feels(g, 2, 100, { [a.ref]: 0, [b.ref]: 0 });
    // how much the only witness warmed to `p` at one generous offering of theirs
    const gain = (p: Actor) => {
      const before = affinity(w, p.ref);
      expect(offers(g, p, FEST_GENEROUS)).toBeGreaterThanOrEqual(FEST_GENEROUS);
      return affinity(w, p.ref) - before;
    };
    for (let i = 0; i < FEST_WARM_MAX; i++) expect(gain(a)).toBeGreaterThan(0);
    expect(gain(a)).toBe(0);
    expect(g.s.season!.fest!.warm).toBe(FEST_WARM_MAX);
    expect(g.s.season!.fest!.warmBy).toBeUndefined();
    for (let i = 0; i < FEST_WARM_MAX; i++) expect(gain(b)).toBeGreaterThan(0);
    expect(gain(b)).toBe(0);
    expect(g.s.season!.fest!.warm).toBe(FEST_WARM_MAX);
    expect(g.s.season!.fest!.warmBy).toEqual({ [b.ref]: FEST_WARM_MAX });
  });

  it('the Chronicle tells the thanks of the three most generous players at most', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cade');
    const d = second(g, 'Dara');
    const def = openFest(g);
    offers(g, a, FEST_MIN * 8);
    offers(g, b, FEST_GOAL);
    offers(g, c, FEST_MIN * 4);
    offers(g, d, FEST_MIN);
    closeFest(g);
    const thanks = g.s.chronicle!.issues[0].stories.filter((t) => t.startsWith(FEST_SAID.thanksStory));
    expect(thanks).toHaveLength(3);
    [b, a, c].forEach((p, i) => expect(thanks[i]).toContain(charOf(g, p).name));
    expect(thanks.join(' ')).not.toContain(charOf(g, d).name);
    // the fourth is thanked all the same
    expect([tonics(g, d, def.tonic), keepsakesFree(d.mine)]).toEqual([FEST_TONICS, 1]);
  });

  it('the turn of the season, the festival\'s opening and the goal met are toasted once to every player', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const toasts: { ref: string; text: string }[] = [];
    g.on('toast', (text: string) => toasts.push({ ref: g.actor.ref, text }));
    const to = (p: Actor) => toasts.filter((t) => t.ref === p.ref).map((t) => t.text);
    const def = openFest(g);
    expect(to(a)).toEqual([FEST_SAID.begins(def), FEST_SAID.opens(def)]);
    expect(to(b)).toEqual(to(a));
    offers(g, a, FEST_GOAL);
    offers(g, b, FEST_MIN * 2);
    expect(to(a)).toEqual([FEST_SAID.begins(def), FEST_SAID.opens(def), FEST_SAID.met(def)]);
    expect(to(b)).toEqual(to(a));
    expect(toasts).toHaveLength(6);
  });

  it('a flourish is woven from one\'s own keepsake and worn by its owner only', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cade');
    const def = openFest(g);
    offers(g, a, FEST_MIN * 2);
    offers(g, b, FEST_GOAL);
    closeFest(g);
    // no keepsake of one's own, nothing to weave
    expect(as(g, c, () => weaveFlourish(g)).ok).toBe(false);
    expect(wornFlourish(c.mine)).toBeNull();
    expect(as(g, b, () => weaveFlourish(g)).ok).toBe(true);
    expect(wornFlourish(b.mine)?.id).toBe(def.id);
    expect([wornFlourish(g.s), wornFlourish(c.mine)]).toEqual([null, null]);
    expect([keepsakesFree(b.mine), keepsakesFree(g.s)]).toEqual([0, 1]);
    expect(as(g, a, () => wearFlourish(g, def.id))).toBe(false);
    expect(as(g, a, () => weaveFlourish(g)).ok).toBe(true);
    expect(wornFlourish(g.s)?.id).toBe(def.id);
    expect(as(g, a, () => wearFlourish(g, null))).toBe(true);
    expect(wornFlourish(g.s)).toBeNull();
    expect(wornFlourish(b.mine)?.id).toBe(def.id);
  });

  it('a festival that closes in a catch-up pays the players in the game and the absent ones alike; only the absent are told, at the join', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const c = second(g, 'Cade');
    const def = openFest(g);
    offers(g, a, FEST_GOAL);
    offers(g, b, FEST_MIN * 2);
    offers(g, c, FEST_MIN * 2);
    const gone = leave(g, c);
    const said = heard(g);
    closeFest(g, true);
    expect(g.s.season!.fest).toMatchObject({ done: true, ok: true });
    expect([tonics(g, a, def.tonic), tonics(g, b, def.tonic)]).toEqual([FEST_TONICS, FEST_TONICS]);
    expect([keepsakesFree(g.s), keepsakesFree(b.mine)]).toEqual([1, 1]);
    expect(said.filter((m) => m.text.includes(def.fest.keepsake))).toEqual([]);
    const back = rejoin(g, gone);
    expect([tonics(g, back, def.tonic), keepsakesFree(back.mine)]).toEqual([FEST_TONICS, 1]);
    const line = FEST_SAID.thankedAway(def.fest.name, def.fest.keepsake, nameOf(def.tonic));
    expect(said.filter((m) => m.text.includes(def.fest.keepsake))).toEqual([{ ref: gone.ref, text: line }]);
  });

  it('the realm saved with an absent giver, loaded and joined: caps and names kept, their thanks handed over once', () => {
    const g = fresh();
    const b = second(g);
    const def = openFest(g);
    offers(g, b, FEST_GOAL);
    const gone = leave(g, b);
    // saved while the festival still runs: the loaded realm closes it
    const h = new Game(migrate(JSON.parse(saveJson(g.s))), SEED);
    expect(h.s.season!.fest).toEqual(g.s.season!.fest);
    expect(h.s.season!.fest).toMatchObject({ warmBy: { [gone.ref]: 1 }, names: { [gone.ref]: gone.ch.name } });
    closeFest(h);
    closeFest(h); // (a second step in the same hours: nothing twice)
    expect(h.s.chronicle!.issues[0].stories.find((t) => t.startsWith(FEST_SAID.thanksStory))).toContain(gone.ch.name);
    // saved again with the thanks waiting
    const k = new Game(migrate(JSON.parse(saveJson(h.s))), SEED);
    const back = rejoin(k, gone);
    expect([tonics(k, back, def.tonic), keepsakesFree(back.mine)]).toEqual([FEST_TONICS, 1]);
    expect(k.s.market.away).toBeUndefined();
    const again = rejoin(k, leave(k, back));
    expect([tonics(k, again, def.tonic), keepsakesFree(again.mine)]).toEqual([FEST_TONICS, 1]);
  });

  it('the Realm panel shows each player their own keepsakes and flourishes', () => {
    const g = fresh();
    const b = second(g);
    const def = openFest(g);
    offers(g, b, FEST_GOAL);
    closeFest(g);
    const html = (x: Actor) => as(g, x, () => seasonRealmHtml(g));
    expect(html(b)).toContain('Festival keepsakes: 1');
    expect(html(b)).toContain('data-weave');
    expect(html(g.actor)).not.toContain('Festival keepsakes');
    expect(html(g.actor)).not.toContain('data-weave');
    expect(as(g, b, () => weaveFlourish(g)).ok).toBe(true);
    expect(html(b)).toContain(`data-flourish="${def.id}"`);
    expect(html(g.actor)).not.toContain('data-flourish');
  });
});
