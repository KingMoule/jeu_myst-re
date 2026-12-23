// Ticket C, the rub. docs/design/first-lands.md §2, §5
import { describe, expect, it } from 'vitest';
import { QUEST } from '../src/data/quests';
import { mine } from '../src/game/actor';
import { landCard } from '../src/game/firstlands';
import { ensurePlaces, placeFound, placeSeen, usePlace } from '../src/game/places';
import { newQuestSave } from '../src/game/quests';
import { peopled } from './r2live-kit';

function player() {
  const g = peopled(0);
  g.monsters.length = 0;
  const at = g.world.placeSpot!('fl_rub', true)!;
  g.p.x = at.x + 0.5;
  g.p.y = at.y + 1.5;
  g.world.follow?.(g.p.x, g.p.y, 99);
  const site = g.world.places.find((p) => p.id === 'fl_rub')!;
  const heard: string[] = [];
  g.on('toast', (t: string) => heard.push(t));
  return { g, site, heard };
}

describe('Ticket C, the rub', () => {
  it("a click reads the marks and pins gw_den on the player's map, once found it says so", () => {
    const { g, site, heard } = player();
    expect(placeSeen(g, 'gw_den')).toBe(false);
    expect(usePlace(g, site)).toBe('land');
    expect([placeSeen(g, 'gw_den'), placeFound(g, 'gw_den'), placeFound(g, 'fl_rub')]).toEqual([true, false, true]);
    expect(heard.at(-1)).toMatch(/on your map/);
    ensurePlaces(mine(g)).found.push('gw_den');
    usePlace(g, site);
    expect(heard.at(-1)).toMatch(/been to his wallow/);
    expect(mine(g).places!.seen.filter((id) => id === 'gw_den')).toHaveLength(1);
  });

  it("it asks for no goods, calls no boar, and is a plain use", () => {
    const { g, site } = player();
    const acts: unknown[][] = [];
    g.on('act', (kind: string, id: string, n: number, extra?: string) => acts.push([kind, id, n, extra]));
    const bag = JSON.stringify(g.p.inv);
    usePlace(g, site);
    expect(JSON.stringify(g.p.inv)).toBe(bag);
    expect(g.monsters).toHaveLength(0);
    expect(landCard(g, 'fl_rub')!.acts.map((a) => [a.act, a.cost, a.why])).toEqual([['read', '', undefined]]);
    // (a plain use: none of the second night's `mash` or `called`)
    expect(acts).toEqual([['use', 'fl_rub', 1, undefined]]);
  });

  it("a quest's step `use fl_rub` (q_button_short) is done by the same click, read before or not", () => {
    const { g, site } = player();
    usePlace(g, site);
    const [st] = QUEST.q_three_clean.steps;
    const was = st.goal;
    try {
      st.goal = { act: 'use', id: 'fl_rub', n: 1 };
      g.p.quests = { ...newQuestSave(), a: { q_three_clean: { s: 0, c: 0, t: 0 } } };
      usePlace(g, site);
      expect(g.p.quests!.a.q_three_clean.s).toBe(1);
    } finally {
      st.goal = was;
    }
  });
});
