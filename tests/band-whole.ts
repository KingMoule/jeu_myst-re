// One whole evening in company as a test (docs/design/realm-parties.md §1): band-evening.test.ts and band-evening2.test.ts.
import { expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { BOND, affinity } from '../src/game/bonds';
import type { AgentState } from '../src/game/state';
import { TALLY_KILLS } from '../src/game/townkit';
import { evening, far, open, shut, type XY } from './band-stage';

export function whole(what: 'tally' | 'beast', seed: number) {
  it(`seed ${seed}: read on the card, asked, walked, done, sat, parted; the card; sold on foot, then the errand they had; the greeting`, () => {
    let e = evening(seed, what);
    let came = e.all();
    // (whether anybody has a reason to come goes by the realm, and which realm a seed is by every good there is: of 60, two
    // have nobody for the beast. Then it is another realm's evening, and there somebody must come)
    if (!came) {
      shut();
      open();
      e = evening(seed + 20, what);
      came = e.all();
    }
    const { g, f, band, mates, run } = e;
    expect(came).toBeGreaterThan(0);
    const folk = mates.map((m) => m.a);
    const names = folk.map((a) => a.name);
    // nobody else is offered for it than the second, and there is no third
    if (mates.length === 2) expect(e.row()).toBeUndefined();

    expect(e.walk(e.ground, 10)).toBeLessThanOrEqual(12);
    for (const a of folk) expect(far(a, [g.p.x, g.p.y]), a.name).toBeLessThan(12);
    expect(e.lag.walked).toBeGreaterThan(200);
    expect(e.lag.behind / e.lag.walked).toBeLessThan(0.05);

    if (what === 'tally') expect(g.p.town!.tally!.run!.n).toBeLessThan(TALLY_KILLS);
    expect(e.hunt(1200, e.isDone)).toBe(true);
    if (what === 'tally') expect(g.p.town!.tally!.run!.n).toBe(TALLY_KILLS);
    // by the fire (whatever comes at them first is fought off)
    g.action = null;
    expect(run(90, () => e.told().run?.mates.every((m) => m.doing === 'sitting') ?? true)).toBe(true);
    const { run: last } = e.told();
    expect([last!.done, last!.mates.map((m) => m.name)]).toEqual([1, names]);

    // parted: from here on their day is their own
    const from = folk.map((a): XY => [a.x, a.y]);
    expect(e.op('bandPart')).toBe('ok');
    folk.forEach((a, i) => {
      expect([band.has(a), f.body(a)!.act]).toEqual([false, 'trade']);
      expect(far(a, from[i])).toBeLessThan(1);
    });
    for (const { a, books } of mates) {
      books.close();
      // no act, no visit to the Post, and all that moved is in the realm's books
      expect([books.loose, books.books], a.name).toEqual([[], []]);
      expect(Math.abs(books.off()), a.name).toBeLessThan(0.01);
    }

    const { end } = e.told();
    expect(end!.kills).toBeGreaterThanOrEqual(what === 'tally' ? TALLY_KILLS : 1);
    expect([end!.xp > 0, end!.gold > 0]).toEqual([true, true]);
    // (three minutes with them, or a blow on the beast)
    for (const m of end!.mates) {
      if (what === 'beast' || end!.secs > 200) expect([m.name, m.kept], m.name).toEqual([m.name, 1]);
      expect(m.gold).toBeGreaterThan(0);
      if (m.kept) expect(m.bond, m.name).not.toBe('Neutral');
    }
    folk.forEach((a, i) => {
      if (!end!.mates[i].kept) return;
      expect(affinity(a, g.actor.ref)).toBeGreaterThanOrEqual(BOND.partyPlayer);
      if (what === 'beast') expect(a.deeds!.map((d) => d.text)).toContain(`Brought down ${MONSTER[e.mob].regional!.title} with ${g.p.name}.`);
    });
    expect(e.op('bandSeen', end!.id)).toBe('ok');
    expect(e.told().end).toBeNull();

    // to the Post, a step at a time, nothing booked before they are in the town; then what was drawn as they were first looked at
    const inside = (a: AgentState) => (f as unknown as { inside(x: number, y: number): boolean }).inside(a.x, a.y);
    const sold = new Map<AgentState, 'town' | 'seen' | 'unseen'>();
    const last2 = folk.map((a): XY => [a.x, a.y]);
    // (out of sight they take four seconds' steps at once, at 4 tiles/s, while the clock runs at 0.2 s a tick)
    let leap = 0;
    e.watch.push(() => folk.forEach((a, i) => (!sold.has(a) && (leap = Math.max(leap, far(a, last2[i]))), (last2[i] = [a.x, a.y]))));
    const sim = g.sim as unknown as { tradeAtPost(a: AgentState): void };
    const was = sim.tradeAtPost.bind(g.sim);
    sim.tradeAtPost = (a) => (folk.includes(a) && !sold.has(a) && sold.set(a, inside(a) ? 'town' : f.live(a) ? 'seen' : 'unseen'), was(a));
    e.walk(e.stand as XY, 3);
    if (what === 'tally') expect(e.op('tallyPay')).toBe('ok');
    const own = new Map<AgentState, { act: string; x: number; y: number }>();
    const done = new Set<AgentState>();
    const all = run(900, () => {
      for (const { a, drawn } of mates) {
        const b = f.body(a)!;
        if (b.act !== 'trade' && !own.has(a)) own.set(a, { act: b.act, x: b.x, y: b.y });
        // (at their work, wherever it is; a trade drawn is the one they were sent on)
        if (sold.has(a) && (drawn.act === 'trade' || (own.has(a) && b.act === drawn.act && b.phase === 'work'))) done.add(a);
      }
      return done.size === folk.length;
    }, 0.2);
    expect(all, JSON.stringify(mates.map(({ a, drawn }) => [drawn, own.get(a), sold.get(a), f.body(a), a.online, a.deaths, a.x, a.y]))).toBe(true);
    expect(leap).toBeLessThan(16.1);
    for (const { a, drawn } of mates) {
      // (one no player sees sells as everybody unseen does, by the step, wherever they are)
      expect(['town', 'unseen'], a.name).toContain(sold.get(a));
      if (drawn.act !== 'trade') expect(own.get(a)!.act).toBe(drawn.act);
      if (drawn.at) expect([own.get(a)!.x, own.get(a)!.y]).toEqual(drawn.at);
    }
    // every coin of the realm is where the books say
    expect(Math.abs(e.coin())).toBeLessThan(0.01);

    // the next day one of them comes by in the town
    const i = end!.mates.findIndex((m) => m.kept);
    if (i >= 0) {
      const a = folk[i];
      g.s.time += 86_400;
      g.sim.setOnline(a, true);
      g.sim.schedule(a, g.now + 1e6);
      const by = () => (([a.x, a.y] = [e.stand[0] + 1, e.stand[1]]), g.sim.grid.move(a), false);
      [g.p.x, g.p.y] = e.stand;
      // (away for good: a day later their next session is long due, and whoever is back first greets for both)
      for (const other of folk) if (other !== a) g.sim.setOnline(other, false), g.sim.schedule(other, g.now + 1e6);
      e.said.length = 0;
      by();
      const hello = () => e.said.filter((x) => x.startsWith(`${a.name}: `));
      run(12, () => by() || hello().length > 0);
      run(5, by);
      expect(hello()).toHaveLength(1);
    }
    expect(e.errors).toEqual([]);
  }, 120_000);
}
