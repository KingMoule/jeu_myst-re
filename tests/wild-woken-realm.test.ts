// What the two waking places of the wild (docs/design/wild2.md, release 2) come to with more than one player about: the
// Three-Door Sett and the Miscounted Row on the server, where any of them may leave, fall, walk off or be the wrong one.
import { describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { ROW_LEVELS, SETT_LEVELS } from '../src/data/wildlands';
import type { Actor } from '../src/game/actor';
import { landAct, landCard } from '../src/game/firstlands';
import type { Game, Monster } from '../src/game/game';
import { placeAt, placeSpent } from '../src/game/places';
import { RUIN_DAY } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import { WAKE_STAY, wokenAt } from '../src/game/wild/wake';
import { oddCairn } from '../src/game/wildplaces/row';
import { settRooms } from '../src/game/wildplaces/sett';
import { WILD_LOOKS } from '../src/render/wildlands';
import { by, tick } from './wild-kit';

const PLACES = [
  { id: 'wl_sett', cl: 24, levels: SETT_LEVELS, wake: (g: Game) => `door${settRooms(g).indexOf('tenant') + 1}` },
  { id: 'wl_row', cl: 48, levels: ROW_LEVELS, wake: (g: Game) => `cairn${oddCairn(g) + 1}` },
] as const;

/** A second player, `far` tiles east of the first. */
function join(g: Game, name: string, cl: number, far = 1): Actor {
  const ch = newGame(name, 7).player;
  Object.assign(ch, { x: g.p.x + far, y: g.p.y, hp: 1e6 });
  ch.xp.combat = xpForLevel(cl);
  return g.addActor(name, `p:${name}`, ch);
}

describe.each(PLACES)('$id, with other players about', ({ id, cl, levels, wake }) => {
  /** Ann (the first player) and Bryn at the place, both of its level. */
  function stage(brynCl = cl as number) {
    const s = by(id);
    const { g } = s;
    g.quietGround = () => false;
    for (const a of g.s.agents) a.online = false;
    g.p.xp.combat = xpForLevel(cl);
    g.p.hp = 1e6;
    return { ...s, b: join(g, 'Bryn', brynCl) };
  }
  const woken = (g: Game): Monster => wokenAt(g, id)!;
  const away = (g: Game, b?: Actor) => () => {
    g.p.y = g.world.places.find((p) => p.id === id)!.y + 60;
    if (b) b.ch.y = g.p.y;
  };

  it('what a page works out for itself is what the server has for that player', () => {
    // (a page calls its own player 'player'; the server, p:<n>)
    const page = by(id).g;
    page.p.xp.combat = xpForLevel(cl);
    const { g } = stage();
    const ch = newGame(page.p.name, 7).player;
    Object.assign(ch, { x: g.p.x, y: g.p.y });
    ch.xp.combat = xpForLevel(cl);
    const seat = g.addActor('seat', 'p:9', ch);
    for (let d = 0; d < 30; d++) {
      page.s.time = g.s.time += RUIN_DAY;
      expect(g.withActor(seat, () => landCard(g, id)!.acts)).toEqual(landCard(page, id)!.acts);
      expect(g.withActor(seat, () => wake(g))).toBe(wake(page));
    }
  });

  it('whoever called it up is gone from the realm: it stays for the other, and goes unpaid without', () => {
    for (const stays of [true, false]) {
      const { g, b } = stage();
      expect(g.withActor(b, () => landAct(g, id, wake(g)))).toBe(true);
      const m = woken(g);
      m.target = b.ref;
      if (!stays) away(g)();
      g.removeActor('Bryn');
      expect(m.target).toBeNull();
      const xp = g.p.xp.combat;
      tick(g, WAKE_STAY + 2, stays ? undefined : away(g), 0.05);
      if (stays) {
        expect(m.dead).toBe(false);
        g.hitMonster(m, 1e7, g.actor.ref);
        expect(m.dead).toBe(true);
        expect(g.p.xp.combat).toBeGreaterThan(xp);
      } else {
        expect(woken(g)).toBeUndefined();
        expect(g.p.xp.combat).toBe(xp);
      }
    }
  });

  it('called up and walked away from: it neither follows nor turns on a newcomer it would not fight', () => {
    const { g, b } = stage(1);
    landAct(g, id, wake(g));
    const m = woken(g);
    const hp = b.ch.hp;
    tick(g, WAKE_STAY + 20, away(g), 0.05);
    expect(m.dead).toBe(true);
    expect(b.ch.hp).toBe(hp); // (the newcomer stood by it the whole time)
    expect(g.monsters.filter((x) => x.woken && !x.dead)).toEqual([]);
  });

  it('whoever fell by it is let go, and a day of it is one beast and one pay, whoever asks', () => {
    const { g, b, site } = stage();
    landAct(g, id, wake(g));
    const m = woken(g);
    m.target = g.actor.ref;
    g.p.hp = 0;
    b.ch.y += 60;
    tick(g, WAKE_STAY + 2, () => (g.p.hp = 0), 0.05);
    expect(m.dead).toBe(true);
    g.p.hp = 1e6;
    expect(typeof landAct(g, id, wake(g))).toBe('string');
    expect(wokenAt(g, id)).toBeUndefined();
    // (Bryn has a day of their own, and it is one too)
    Object.assign(b.ch, { x: site.x + 0.5, y: site.y + 1.5 });
    g.withActor(b, () => {
      expect(landAct(g, id, wake(g))).toBe(true);
      g.hitMonster(woken(g), 1e7, b.ref);
      tick(g, 3);
      if (wokenAt(g, id)) g.hitMonster(woken(g), 1e7, b.ref);
      expect(wokenAt(g, id)).toBeUndefined();
      expect(typeof landAct(g, id, wake(g))).toBe('string');
    });
    tick(g, 300, undefined, 0.2);
    expect(g.monsters.filter((x) => x.woken && !x.dead)).toEqual([]);
  });

  it('both had a hand in it: both are paid, by the share rule of any beast', () => {
    const { g, b } = stage();
    landAct(g, id, wake(g));
    const m = woken(g);
    tick(g, 3);
    const xp = [g.p.xp.combat, b.ch.xp.combat];
    g.hitMonster(m, m.hp / 2, g.actor.ref);
    g.withActor(b, () => g.hitMonster(m, 1e7, b.ref));
    expect(m.dead).toBe(true);
    expect(g.p.xp.combat).toBeGreaterThan(xp[0]);
    expect(b.ch.xp.combat).toBeGreaterThan(xp[1]);
  });

  it('the ground goes to sleep under it: gone when its time is up, no haunt wakes with it', () => {
    const { g, b } = stage();
    landAct(g, id, wake(g));
    const m = woken(g);
    const far = () => {
      g.p.x = 200;
      g.p.y = 200;
      Object.assign(b.ch, { x: 202, y: 200 });
    };
    far();
    for (let i = 0; i < (WAKE_STAY + 3) * 10; i++) {
      far();
      g.p.hp = b.ch.hp = 1e6;
      g.update(0.1);
    }
    expect(m.dead).toBe(true);
    expect(g.monsters).not.toContain(m);
  });

  it('too much for the player: every row says so and from what level, and the day is not spent', () => {
    const { g } = stage();
    const seen = new Set<string>();
    for (let d = 0; d < 40; d++) {
      g.s.time += RUIN_DAY;
      for (const [over, open] of [[levels.least + levels.span - 1 - 12, true], [levels.least - 13, false]] as const) {
        g.p.xp.combat = xpForLevel(over);
        const acts = landCard(g, id)!.acts;
        if (open) expect(acts.every((a) => !a.why)).toBe(true);
        else {
          expect(new Set(acts.map((a) => a.why)).size).toBe(1);
          seen.add(acts[0].why!);
          expect(landAct(g, id, wake(g))).toBe(acts[0].why);
          expect(placeSpent(g, id)).toBe(false);
          expect(wokenAt(g, id)).toBeUndefined();
        }
      }
    }
    expect([...seen].sort()).toEqual(
      Array.from({ length: levels.span }, (_, i) => `What is up here today would not look at you below combat level ${levels.least + i - 12}.`).sort(),
    );
  });

  it('answers a click on all of its picture, end to end, and on no tile beside it', () => {
    const { g } = by(id);
    const { x, y } = g.world.places.find((p) => p.id === id)!;
    const wide = WILD_LOOKS[id === 'wl_sett' ? 'sett' : 'cairnrow'][id === 'wl_sett' ? 'open' : 'seven']()[0].length / 16;
    // (the middle of what stands at either end is half a tile in or more)
    const ends = [x + 0.5 - wide / 2 + 0.5, x + 0.5 + wide / 2 - 0.5].map(Math.floor);
    for (let tx = ends[0]; tx <= ends[1]; tx++) for (const ty of [y, y - 1]) expect(placeAt(g, tx, ty)?.id, `${tx - x},${ty - y}`).toBe(id);
    for (const [tx, ty] of [[ends[0] - 1, y], [ends[1] + 1, y], [x, y + 1], [x, y - 2]]) expect(placeAt(g, tx, ty)?.id).not.toBe(id);
  });
});
