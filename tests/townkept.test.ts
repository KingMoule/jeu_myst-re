// What slice B2 adds to the saved town (docs/design/town/people.md §8): all of it optional, so an older save loads as it was;
// a damaged field goes and the rest stays, never in the player's favour, and no sound parcel (there is gold in it) is lost.
import { describe, expect, it } from 'vitest';
import { sanitizeTown } from '../src/game/save';
import type { PlayerTown, TownSave } from '../src/game/townkit';
import { newTown } from '../src/game/townwork';

const load = (town: unknown, mine: unknown) => {
  const raw = JSON.parse(JSON.stringify({ player: { town: mine }, town }));
  sanitizeTown(raw);
  return raw as { player: { town?: PlayerTown }; town?: TownSave };
};
const parcel = { id: 7, by: 'a12', name: 'Bram', to: 'hollin_cross', gold: 41, at: 5000, who: 'p1' };

describe('the saved town, slice B2', () => {
  it('a town and a player of slice B1 load as they were, with nothing added', () => {
    const was = { ...newTown(), day: 3 };
    const { town, player } = load(was, { bowl: 3 });
    expect(town).toEqual(was);
    expect(player.town).toEqual({ bowl: 3 });
    expect(load(undefined, undefined)).toEqual({ player: {} });
  });
  it('everything of slice B2 comes back the same, twice', () => {
    const was: TownSave = { ...newTown(), day: 3, parcels: [parcel, { ...parcel, id: 9, to: 'brindlehollow', gold: 20, back: 1 }], sent: 9, supper: { dusk: 812, givers: [['p1', 'Maelis'], ['a12', 'Bram']] } };
    was.pot = { pts: 48, by: ['Bram', 'Maelis'], players: ['Maelis'], day: 3 };
    was.marks.gate.last = 'Bram';
    const mine: PlayerTown = { bowl: 3, tally: { day: 3, left: 1, run: { mob: 'boar', lv: 9, n: 7 } }, parcel: { day: 3, n: 2, id: 7 }, weigh: { day: 3, said: ['q_red_hour', 2, 0] } };
    const once = load(was, mine);
    expect(once.town).toEqual(was);
    expect(once.player.town).toEqual(mine);
    const twice = load(once.town, once.player.town);
    expect(JSON.stringify(twice.town)).toBe(JSON.stringify(once.town));
    expect(JSON.stringify(twice.player)).toBe(JSON.stringify(once.player));
  });
  it('damaged: a broken row goes and the sound ones stay, the next number is over the highest, counts are held to their limits', () => {
    const bad = [null, 4, { ...parcel, gold: -5 }, { ...parcel, gold: 1.5 }, { ...parcel, id: 'x' }, { ...parcel, at: null }, { ...parcel, by: '' }];
    const { town, player } = load(
      { ...newTown(), parcels: [...bad, parcel, { ...parcel, gold: 99 }], sent: 'many', supper: { dusk: 4, givers: [['p1', 'Maelis'], ['p1', 'Maelis'], 'Bram', [1, 2]] } },
      { tally: { day: 2, left: 50, run: { mob: 'constructor', lv: 9, n: 3 } }, parcel: { day: -1, n: 0 }, weigh: { day: 2, said: ['q', 9, 1] } },
    );
    expect(town!.parcels).toEqual([parcel]);
    expect(town!.sent).toBe(7);
    expect(town!.supper).toEqual({ dusk: 4, givers: [['p1', 'Maelis']] });
    expect(player.town).toEqual({ tally: { day: 2, left: 2 }, weigh: { day: 2 } });
    expect(load({ ...newTown(), parcels: 'none', supper: 3 }, { tally: 'all' }).town).toEqual({ ...newTown(), parcels: [] });
    expect(load(undefined, { tally: 'all' }).player.town).toEqual({});
  });
});
