// S3.3a: what was already each player's (PlayerState) stays theirs with two actors: goals, lore, attune, sets.
// docs/design/server-s3.md "Build plan S3.3" §3 W1.3. Travel holds no player state (S3.1b audit): no test.
// (The "outpost" goal per player is pinned in tests/s33-outpost.test.ts.)
import { describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { BASE } from '../src/data/items';
import { SET } from '../src/data/uniques';
import { charOf, type Actor } from '../src/game/actor';
import { attunePicks, pickAttunement, techniqueTuning } from '../src/game/attune';
import { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { addMat } from '../src/game/inventory';
import { curioSalt, ensureLore, loreCount, loreTuning, playerHarvest } from '../src/game/lore';
import { makeItem } from '../src/game/loot';
import { newGame } from '../src/game/save';
import { makeSetPiece } from '../src/game/sets';

const SEED = 3303;
const fresh = (seed = SEED) => new Game(newGame('Wick', seed), seed);
/** A second player on the solo map, with their own (fresh) PlayerWorld: `addActor`'s default. */
const second = (g: Game, name = 'Bryn') => {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x;
  ch.y = g.p.y;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch);
};
/** Ask `fn` as actor `a` (reads of the acting player's state). */
const as = <T,>(g: Game, a: Actor, fn: () => T): T => g.withActor(a, fn);

describe('S3.3 goals per player', () => {
  it('b holds 5 pine logs, a none: after 2.1 s of g.update, b has goal "chop" in goalsDone and its reward in gold, a has neither', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const reward = GOALS.find((x) => x.id === 'chop')!.reward;
    addMat(charOf(g, b).inv, 'log_pine', 5);
    const goldA = charOf(g, a).gold;
    const goldB = charOf(g, b).gold;
    for (let i = 0; i < 21; i++) g.update(0.1);
    expect(charOf(g, b).goalsDone).toContain('chop');
    expect(charOf(g, a).goalsDone).not.toContain('chop');
    expect(charOf(g, b).gold).toBe(goldB + reward);
    expect(charOf(g, a).gold).toBe(goldA);
  });

  it('the goal toast and "Goal complete" line are said as the finisher (g.toast spied: g.actor is b when b completes)', () => {
    const g = fresh();
    const b = second(g);
    addMat(charOf(g, b).inv, 'log_pine', 5);
    const toasts: { by: string; text: string }[] = [];
    const lines: { by: string; text: string }[] = [];
    vi.spyOn(g, 'toast').mockImplementation((text: string) => void toasts.push({ by: g.actor.id, text }));
    vi.spyOn(g, 'system').mockImplementation((text: string) => void lines.push({ by: g.actor.id, text }));
    for (let i = 0; i < 21; i++) g.update(0.1);
    const t = toasts.filter((x) => x.text.startsWith('Goal complete'));
    const l = lines.filter((x) => x.text.startsWith('Goal complete'));
    expect(t.length).toBe(1);
    expect(l.length).toBe(1);
    expect(t[0].by).toBe(b.id);
    expect(l[0].by).toBe(b.id);
    expect(l[0].text).toContain('First Timber');
  });
});

describe('S3.3 lore per player', () => {
  it('as b, playerHarvest on a pine tree raises b\'s lore count of tree_pine by 1; a\'s lore stays undefined', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const node = g.world.nodes.find((n) => n.def.id === 'tree_pine')!;
    as(g, b, () => playerHarvest(g, node));
    expect(loreCount(charOf(g, b), 'tree_pine')).toBe(1);
    expect(charOf(g, a).lore).toBeUndefined();
    expect(loreCount(charOf(g, a), 'tree_pine')).toBe(0);
  });

  it('curio salt is each character\'s own: curioSalt(charOf(a)) differs from curioSalt(charOf(b)) for different `created`', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    charOf(g, b).created = charOf(g, a).created + 123456;
    expect(curioSalt(charOf(g, a))).not.toBe(curioSalt(charOf(g, b)));
  });

  it('loreTuning(g.s, def) inside withActor(b) reads b\'s rank (g.s.player is b\'s character while b acts)', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const node = g.world.nodes.find((n) => n.def.id === 'tree_pine')!;
    ensureLore(charOf(g, b)).n.tree_pine = 1000;
    expect(g.withActor(b, () => loreTuning(g.s, node.def).speed)).toBeGreaterThan(0);
    expect(g.withActor(a, () => loreTuning(g.s, node.def).speed)).toBe(0);
  });
});

describe('S3.3 attune and sets per player', () => {
  it('b (Combat 10, a sword) picks an attunement: attunePicks(charOf(b), "sword") has it, a\'s picks are empty; recalc as each gives each their own stats', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const ch = charOf(g, b);
    ch.xp.combat = xpForLevel(10);
    ch.equip.weapon = makeItem(new RNG(3), 'sword', 1, 10, 0);
    as(g, b, () => g.recalc());
    expect(as(g, b, () => pickAttunement(g, 'sword', 'edge_deep'))).toBe('ok');
    expect(attunePicks(charOf(g, b), 'sword')).toEqual(['edge_deep']);
    expect(attunePicks(charOf(g, a), 'sword')).toEqual([]);
    expect(charOf(g, a).attune).toBeUndefined();
    // each recalc reads its own character: b's technique is tuned (a's starter weapon is a sword too), a's is not
    as(g, a, () => g.recalc());
    as(g, b, () => g.recalc());
    expect(as(g, b, () => techniqueTuning(g).rendMul)).toBe(3.0);
    expect(as(g, a, () => techniqueTuning(g).rendMul)).toBe(2.2);
    expect(as(g, b, () => g.stats.weapon)).toBe('sword');
  });

  it('set powers per actor: b wears a full set, a nothing: g.withActor(b, () => g.stats.powers) has the set\'s power, a\'s stats.powers has not', () => {
    const g = fresh();
    const a = g.actor;
    const b = second(g);
    const vigil = SET['s_ashen_vigil'];
    const ch = charOf(g, b);
    for (let i = 0; i < 4; i++) {
      const it = makeSetPiece(new RNG(7), vigil, i, 30);
      ch.equip[BASE[it.base].slot] = it;
    }
    g.withActor(b, () => g.recalc());
    expect(g.withActor(b, () => g.stats.powers?.killMend)).toBe(3);
    expect(g.withActor(a, () => g.stats.powers?.killMend)).toBeUndefined();
  });
});
