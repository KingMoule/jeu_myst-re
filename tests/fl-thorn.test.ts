// The Lost-and-Found Thorn (docs/design/first-lands.md §2, ticket M): what may hang there, what a swap takes and gives, that
// the pegs are everybody's, and the passers-by who swap too. Its quest's own test plays the whole story.
import { describe, expect, it } from 'vitest';
import { sitesFor } from '../server/viewer';
import { FIRST_LAND, THORN } from '../src/data/firstlands';
import { MAT, MATERIALS } from '../src/data/items';
import { landAct, landCard, landPlate } from '../src/game/firstlands';
import { mendPegs, passerSwap, thornOffer, thornPass, thornPegs, thornTakes } from '../src/game/firstlands/thorn';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { mailboxOf } from '../src/game/mail';
import { ensurePlaces } from '../src/game/places';
import { BigWorld } from '../src/game/realm/bigworld';
import { recSites } from '../src/game/realm/chunkstore';
import { firstLandChunk } from '../src/game/realm/firstlands';
import { realm2Plan } from '../src/game/realm/plan';
import { townOf } from '../src/game/realm/town';
import { realmDay, untilNextDay } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';

const ID = 'fl_thorn';
const T0 = 1_800_000_000_000;
const stand = (g: Game) => {
  const at = g.world.placeSpot!(ID, true)!;
  [g.p.x, g.p.y] = [at.x + 0.5, at.y + 1.5];
  g.world.follow?.(g.p.x, g.p.y, 99);
};
function player(folk = 0) {
  const g = peopled(folk);
  g.wallClock = () => T0;
  g.p.inv.fill(null);
  stand(g);
  return g;
}
const ids = (g: Game) => thornPegs(g).map((p) => p.id);
const value = (g: Game) => ids(g).map((id) => MAT[id].baseValue);
const row = (g: Game, act: string) => landCard(g, ID)!.acts.find((a) => a.act === act);
const bags = (g: Game) => Object.fromEntries(MATERIALS.map((m) => [m.id, countMat(g.p.inv, m.id)]).filter(([, n]) => n));
const tomorrow = (g: Game) => void (g.s.time += untilNextDay(g.now) + 1);

describe('a swap', () => {
  it('shows a row a good, each with what would be hung and whose it was', () => {
    const g = player();
    expect(ids(g)).toEqual([...THORN.pegs]);
    expect(THORN.pegs.every(thornTakes)).toBe(true);
    addMat(g.p.inv, 'log_oak', 2);
    addMat(g.p.inv, 'hide', 1);
    const acts = landCard(g, ID)!.acts;
    expect(acts.map((a) => a.act)).toEqual([...new Set(THORN.pegs)].map((id) => `swap:${id}`));
    expect(new Set(acts.map((a) => a.label)).size).toBe(acts.length);
    // (the least that is worth as much, and never the good itself)
    expect(row(g, 'swap:log_pine')).toEqual({ act: 'swap:log_pine', label: `Take ${MAT.log_pine.name}`, cost: `1 ${MAT.hide.name}`, gain: MAT.log_pine.name });
    expect(row(g, 'swap:hide')!.cost).toBe(`1 ${MAT.log_oak.name}`);
    expect(landPlate(g, ID)).toMatchObject({ line: FIRST_LAND.fl_thorn.hint, spent: false });
  });

  it('takes the one, gives the other, once a realm day', () => {
    const g = player();
    addMat(g.p.inv, 'hide', 3);
    const gold = g.p.gold;
    expect(landAct(g, ID, 'swap:log_pine')).toBe(true);
    expect(bags(g)).toEqual({ hide: 2, log_pine: 1 });
    expect(thornPegs(g)[0]).toEqual({ id: 'hide', by: g.p.name });
    expect(thornPegs(g)).toHaveLength(6);
    expect(g.p.gold).toBe(gold);
    expect(g.s.ledger.matOut!.firstlands - g.s.ledger.matIn!.firstlands).toBe(MAT.hide.baseValue - MAT.log_pine.baseValue);
    expect(row(g, 'swap:hide')!.gain).toBe(`${MAT.hide.name}, hung by ${g.p.name}`);
    expect(landAct(g, ID, 'swap:ore_copper')).toMatch(/had your swap today/);
    expect(bags(g)).toEqual({ hide: 2, log_pine: 1 });
    expect(landPlate(g, ID)).toMatchObject({ line: FIRST_LAND.fl_thorn.spent, spent: true });
    tomorrow(g);
    expect(landAct(g, ID, 'swap:ore_copper')).toBe(true);
  });

  it('refuses in words when nothing carried is worth as much, or may hang there', () => {
    const g = player();
    expect(landAct(g, ID, 'swap:hide')).toMatch(/Nothing you carry is worth as much/);
    addMat(g.p.inv, 'st_fieldstone', 9);
    addMat(g.p.inv, 'gift_taper', 1);
    addMat(g.p.inv, 'log_ash', 1);
    const had = bags(g);
    for (const a of landCard(g, ID)!.acts) expect(a.why).toMatch(/worth as much/);
    for (const act of ['swap:hide', 'swap:', 'swap:nothing', 'swap:__proto__', 'swap:gift_taper', 'taper', 'x']) expect(landAct(g, ID, act)).not.toBe(true);
    expect(bags(g)).toEqual(had);
    expect(g.s.places?.pegs).toBeUndefined();
  });

  it('hangs their food only when they carry nothing else worth as much', () => {
    const g = player();
    const food = MATERIALS.find((m) => m.heal && thornTakes(m.id) && m.baseValue >= MAT.log_pine.baseValue)!;
    addMat(g.p.inv, food.id, 1);
    expect(thornOffer(g, 'log_pine')).toBe(food.id);
    addMat(g.p.inv, 'leather_barktan', 1);
    expect(thornOffer(g, 'log_pine')).toBe('leather_barktan');
  });

  it('hangs no gift, curio, keepsake, or good past the second tier', () => {
    const all = MATERIALS.filter((m) => thornTakes(m.id));
    expect(all.length).toBeGreaterThan(30);
    for (const m of all) {
      expect([1, 2]).toContain(m.tier);
      expect(m.baseValue).toBeGreaterThanOrEqual(3);
      expect(m.baseValue).toBeLessThanOrEqual(20);
      expect(m.id).not.toMatch(/^(gift|cur|ks)_/);
    }
  });

  it('is never worth less for a swap; the dearest are claimed at each turn of the day, so that it never shuts', () => {
    const g = player();
    const first = value(g);
    for (let i = 0; i < 40; i++) {
      const was = value(g);
      for (const m of MATERIALS) if (thornTakes(m.id)) g.p.inv[i % 5] = { kind: 'mat', id: MATERIALS.filter((x) => thornTakes(x.id))[(i * 7) % 60].id, qty: 1 };
      const open = landCard(g, ID)!.acts.filter((a) => !a.why);
      if (open.length) expect(landAct(g, ID, open[i % open.length].act)).toBe(true);
      value(g).forEach((v, k) => expect(v).toBeGreaterThanOrEqual(was[k]));
      tomorrow(g);
      value(g).forEach((v, k) => expect(v).toBeGreaterThanOrEqual(first[k]));
    }
    // all six as dear as may hang: two a night go back to what hung there at first, and whose the others were is kept
    const dear = MATERIALS.filter((m) => thornTakes(m.id)).sort((a, b) => b.baseValue - a.baseValue)[0].id;
    const s = ensurePlaces(g.s);
    [s.pegs, s.pegDay] = [THORN.pegs.map(() => ({ id: dear, by: 'Una' })), realmDay(g.now)];
    const kept = JSON.stringify(s);
    for (const left of [6, 4, 2, 0, 0]) {
      expect(thornPegs(g).filter((p) => p.id === dear && p.by === 'Una')).toHaveLength(left);
      expect(thornPegs(g).filter((p, i) => p.id === THORN.pegs[i] && !p.by)).toHaveLength(6 - left);
      tomorrow(g);
    }
    // (looking changes nothing that is saved; a list from before the day was kept stays as it is until a swap)
    expect(JSON.stringify(s)).toBe(kept);
    delete s.pegDay;
    expect(thornPegs(g).every((p) => p.id === dear)).toBe(true);
  });

  it('with full bags, what does not fit waits in the mailbox', () => {
    const g = player();
    for (let i = 0; i < g.p.inv.length; i++) g.p.inv[i] = { kind: 'mat', id: 'hide', qty: 5 };
    const n = countMat(g.p.inv, 'hide');
    const pouch = countMat(g.p.inv, 'ore_copper');
    expect(landAct(g, ID, 'swap:ore_copper')).toBe(true);
    expect(countMat(g.p.inv, 'hide')).toBe(n - 1);
    expect(countMat(g.p.inv, 'ore_copper') - pouch + (mailboxOf(g).mats.ore_copper ?? 0)).toBe(1);
  });

  it('lights no taper outside of the quest', () => {
    const g = player();
    expect(landCard(g, ID)!.acts.some((a) => a.act === 'taper')).toBe(false);
    g.p.quests = { ...(g.p.quests ?? { d: [] }), a: { q_other_glove: { s: 4, n: 0 } } } as unknown as typeof g.p.quests;
    expect(landCard(g, ID)!.acts[0]).toMatchObject({ act: 'taper', cost: `1 ${MAT.gift_taper.name}` });
    // (from noon to midnight there is one Dusk, and only in it the carried taper is what lacks)
    const whys = new Set<string>();
    for (let h = 0; h < 24 * 6; h++) {
      g.wallClock = () => T0 + h * 600_000;
      whys.add(landCard(g, ID)!.acts[0].why!.replace(/\d+/, 'n'));
    }
    expect([...whys].sort()).toEqual(['Six pegs, and all of them what they seem. Dusk is in n min.', 'The light is going, and you carry no Tallow Taper.']);
  });
});

describe('the pegs are the realm\'s', () => {
  it('an act nobody was shown changes nothing, whatever a page sends, nor does a press by the dead or from afar', () => {
    const g = player();
    addMat(g.p.inv, 'hide', 3);
    const was = JSON.stringify([g.s.places, g.p.inv]);
    for (const act of ['swap', 'swap:', 'swap:constructor', 'swap:__proto__', 'swap:gift_taper', 'swap:ore_iron', 'swap:hide ', `swap:${'x'.repeat(100_000)}`, 'taper']) expect(landAct(g, ID, act), act.slice(0, 30)).not.toBe(true);
    const hp = g.p.hp;
    g.p.hp = 0;
    expect(landAct(g, ID, 'swap:log_pine')).toBe('Go closer first.');
    g.p.hp = hp;
    g.p.x += 9;
    expect(landAct(g, ID, 'swap:log_pine')).toBe('Go closer first.');
    expect(JSON.stringify([g.s.places, g.p.inv])).toBe(was);
  });

  it('two players share them; the second to reach for one is told so, and keeps everything', () => {
    const g = player();
    addMat(g.p.inv, 'log_oak', 1);
    const name = g.p.name;
    const b = g.addActor('bryn', 'p:Bryn', newGame('Bryn', 7).player);
    g.withActor(b, () => {
      stand(g);
      g.p.inv.fill(null);
      addMat(g.p.inv, 'ore_iron', 1);
      expect(row(g, 'swap:hide')!.why).toBeUndefined();
    });
    expect(landAct(g, ID, 'swap:hide')).toBe(true);
    g.withActor(b, () => {
      expect(landAct(g, ID, 'swap:hide')).toMatch(/Somebody took that one first/);
      expect(bags(g)).toEqual({ ore_iron: 1 });
      expect(landCard(g, ID)!.acts.every((a) => !/today/.test(a.why ?? ''))).toBe(true);
      expect(row(g, 'swap:log_oak')).toMatchObject({ gain: `${MAT.log_oak.name}, hung by ${name}` });
      expect(sitesFor(g)).toMatchObject({ places: { pegs: thornPegs(g), pegDay: realmDay(g.now) } });
      expect(landAct(g, ID, 'swap:log_oak')).toBe(true);
      expect(bags(g)).toEqual({ log_oak: 1 });
    });
    expect(ids(g)).toContain('ore_iron');
  });

  it('an old save has the first six; a restart keeps the pegs and the day; a damaged one is mended', () => {
    const g = player();
    const save = ensurePlaces(g.s);
    expect(save.pegs).toBeUndefined();
    expect(sitesFor(g)).not.toHaveProperty('places.pegs');
    addMat(g.p.inv, 'hide', 1);
    landAct(g, ID, 'swap:log_pine');
    ensurePlaces(g.s).passers = { d: 3, who: ['a1'] };
    const back = JSON.parse(JSON.stringify(g.s)) as typeof g.s;
    expect(ensurePlaces(back)).toEqual(g.s.places);
    for (const bad of ['x', 5, {}]) {
      const s = JSON.parse(JSON.stringify(g.s));
      s.places.pegs = bad;
      s.places.passers = bad;
      expect([ensurePlaces(s).pegs, ensurePlaces(s).passers]).toEqual([undefined, undefined]);
    }
    expect(mendPegs([{ id: 'log_oak', by: 'Una' }, { id: 'gift_taper', by: 'x' }, null, { id: 'hide', by: 7 }])).toEqual([
      { id: 'log_oak', by: 'Una' }, { id: THORN.pegs[1], by: '' }, { id: THORN.pegs[2], by: '' }, { id: 'hide', by: '' }, { id: THORN.pegs[4], by: '' }, { id: THORN.pegs[5], by: '' },
    ]);
  });
});

describe('passers-by', () => {
  /** Everything the pegs and these bags hold, by good. */
  const held = (g: Game, who: AgentState[]) => {
    const n: Record<string, number> = {};
    for (const id of ids(g)) n[id] = (n[id] ?? 0) + 1;
    for (const a of who) for (const id in a.bag) n[id] = (n[id] ?? 0) + a.bag[id];
    return n;
  };
  const passBy = (g: Game, who: AgentState[], secs: number) => {
    const at = g.world.placeSpot!(ID, true)!;
    let n = 0;
    for (let t = 0; t < secs; t++) {
      g.s.time += 1;
      for (const a of who) {
        [a.x, a.y] = [at.x + 5, at.y];
        if (thornPass(g, a)) n++;
      }
    }
    return n;
  };

  it('one swaps now and then, once a realm day each, six in all, and no good is made or lost', () => {
    const g = player(12);
    g.s.time += untilNextDay(g.now) + 1;
    const who = g.s.agents.slice(0, 12);
    // (dearer than anything there at first, and of several kinds: no more than two alike go up)
    const EVEN = MATERIALS.filter((m) => thornTakes(m.id) && m.baseValue >= 10 && m.baseValue <= THORN.folkMost).slice(0, 4).map((m) => m.id);
    expect(EVEN).toHaveLength(4);
    who.forEach((a, i) => ((a.bag = { [EVEN[i % EVEN.length]]: 2, ore_cobalt: 1, gift_taper: 1 }), (a.beliefs = {}), delete a.goal));
    // (at the catalogue's prices none of them gains: nothing is swapped)
    expect(passBy(g, who, 600)).toBe(0);
    for (const a of who) a.beliefs = Object.fromEntries(EVEN.map((id) => [id, 0.5]));
    const before = held(g, who);
    const was = value(g);
    const n = passBy(g, who, 80_000);
    expect(n).toBe(THORN.folkADay);
    const swapped = g.s.places!.passers!.who;
    expect(new Set(swapped).size).toBe(THORN.folkADay);
    expect(held(g, who)).toEqual(before);
    value(g).forEach((v, k) => expect(v).toBeGreaterThanOrEqual(was[k]));
    expect(thornPegs(g).every((p) => !p.by || who.some((a) => a.name === p.by))).toBe(true);
    for (const a of who) expect([a.bag.ore_cobalt, a.bag.gift_taper]).toEqual([1, 1]);
    // a restart does not begin the day again
    const cap = JSON.parse(JSON.stringify(g.s.places)) as typeof g.s.places;
    expect(ensurePlaces({ places: cap } as Parameters<typeof ensurePlaces>[0]).passers!.who).toHaveLength(THORN.folkADay);
  }, 30_000);

  it('hangs nothing dear, whatever its bag holds: the pegs stay in reach of a player\'s goods', () => {
    const g = { s: {} } as unknown as Game;
    const has = (id: string) => ({ bag: { [id]: 5 }, beliefs: { [id]: 0.1 } }) as unknown as AgentState;
    const dear = MATERIALS.filter((m) => thornTakes(m.id) && m.baseValue > THORN.folkMost), plain = MATERIALS.filter((m) => thornTakes(m.id) && m.baseValue === THORN.folkMost);
    expect([dear.length > 0, plain.length > 0, THORN.folkMost < MAT.leather_barktan.baseValue]).toEqual([true, true, true]);
    for (const m of dear) expect(passerSwap(g, has(m.id)), m.id).toBeNull();
    for (const m of plain) expect(passerSwap(g, has(m.id))?.hang, m.id).toBe(m.id);
  });
  it('hangs no third of a kind, and always names the player whose good they take', () => {
    const g = player(1);
    const a = g.s.agents[0];
    const s = ensurePlaces(g.s);
    const at = g.world.placeSpot!(ID, true)!;
    const said: string[] = [];
    g.sim.queueLine = ((_who: string, text: string) => void said.push(text)) as typeof g.sim.queueLine;
    a.online = true;
    [a.bag, a.beliefs] = [{ log_oak: 9 }, { log_oak: 1 }];
    s.pegs = THORN.pegs.map((id, i) => ({ id: i < 2 ? 'log_oak' : id, by: '' }));
    expect(passerSwap(g, a)).toBeNull();
    // (a tree shut before the day was kept with its pegs: whoever stops there starts the count, and it opens again)
    s.pegs = THORN.pegs.map(() => ({ id: 'leather_barktan', by: '' }));
    for (let t = 0; t < 600; t++) {
      g.s.time += 1;
      [a.x, a.y, a.hp] = [at.x + 2, at.y, 50];
      expect(thornPass(g, a)).toBe(false);
    }
    expect(s.pegDay).toBe(realmDay(g.now));
    tomorrow(g);
    expect(passerSwap(g, a)).not.toBeNull();
    for (let d = 0; d < 8; d++) {
      tomorrow(g);
      g.s.time += 3000;
      s.pegs = THORN.pegs.map((id) => ({ id, by: g.p.name }));
      delete s.pegDay;
      said.length = 0;
      for (let t = 0; t < 600; t++) {
        g.s.time += 1;
        [a.x, a.y, a.hp] = [at.x + 2, at.y, 50];
        if (thornPass(g, a)) break;
      }
      expect(s.passers?.who).toEqual([a.id]);
      expect(said).toHaveLength(1);
      expect(said[0]).toContain(g.p.name);
      expect(said[0]).not.toMatch(/[{}]/);
    }
  });
  it('takes what they are after even at a loss, and never hangs it', () => {
    const g = player(1);
    const a = g.s.agents[0];
    a.bag = { log_oak: 1 };
    a.beliefs = { log_oak: 50, hide: 1 };
    a.goal = { kind: 'mat', label: '', set: 0, mat: 'hide', qty: 5 };
    expect(passerSwap(g, a)).toEqual({ take: 'hide', hang: 'log_oak' });
    a.goal.mat = 'log_oak';
    expect(passerSwap(g, a)).toBeNull();
  });

  it('far from it, nobody swaps; by a player standing there, the realm\'s own tick lets them', () => {
    const g = player(6);
    const a = g.sim.online()[0];
    a.bag = { log_oak: 2 };
    a.beliefs = { log_oak: 1 };
    const at = g.world.placeSpot!(ID, true)!;
    [a.x, a.y] = [at.x + THORN.near + 3, at.y];
    for (let t = 0; t < 400; t++) ((g.s.time += 1), expect(thornPass(g, a)).toBe(false));
    a.toggleAt = g.now + 1e6;
    let done = false;
    for (let t = 0; t < 6000 && !done; t++) {
      [a.x, a.y] = [at.x + 3.5, at.y + 3.5];
      a.hp = 50;
      g.s.time += 0.05;
      g.sim.folk!.tick(0.05);
      done = !!g.s.places?.passers?.who.includes(a.id);
    }
    expect(done).toBe(true);
  }, 30_000);
});

describe('where it stands', () => {
  it.each([1122, 2, 42])('seed %i: on open ground, a walk from the gate', (seed) => {
    const plan = realm2Plan(seed);
    const big = new BigWorld(plan);
    const hub = plan.hub('brindlehollow')!;
    const [cx, cy] = firstLandChunk(plan, ID)!;
    const s = recSites(big.store.rec(cy * 32 + cx)).find((x) => x.id === ID)!;
    expect(s, 'stands').toBeTruthy();
    const [ax, ay] = townOf('brindlehollow')!.plan.arrive;
    const path = big.findPath(hub.x + ax, hub.y + ay, s.x, s.y + 1, 400_000);
    expect(path?.length, 'steps from the gate').toBeGreaterThan(40);
    expect(path!.length).toBeLessThan(260);
  }, 60_000);
});
