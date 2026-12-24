// "From:" on a good's tip, by the player's own record, and "Mark on map". No DOM: the UI's methods on stand-ins.
import { describe, expect, it, vi } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { LORE_BY_CURIO } from '../src/data/lore';
import { pinHunt } from '../src/game/beastlore';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { setTownWire } from '../src/game/townkit';
import { UI } from '../src/ui/ui';

type Proto = Record<string, (...a: unknown[]) => unknown>;
const proto = UI.prototype as unknown as Proto;
const fresh = () => new Game(newGame('Wick', 3), 3);

describe('the player\'s own record, on other views', () => {
  it('a good\'s tip says what it is from once it has fallen from it, whatever the rank; a curio says where from once found', () => {
    const g = fresh();
    const id = MONSTER.wolf.drops[0].id;
    // (the tip's key hints ask what kind of pointer this is)
    vi.stubGlobal('window', {});
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const tip = () => proto.matTip.call({ g }, id) as string;
    expect(tip()).not.toContain('From:');
    g.p.beasts = { wolf: 100 };
    g.p.felled = { wolf: [80, 0], 'wolf*': [1, 0], camp1: [1, 0] };
    expect(tip()).not.toContain('From:');
    g.p.spoils = { wolf: { [id]: [1, 1, 80] }, 'wolf*': { [id]: [1, 2, 1] }, camp1: { [id]: [1, 1, 1] } };
    expect(tip()).toContain('From: Grey Wolf<');
    const curio = 'cur_sapbeetle';
    const about = () => proto.matTip.call({ g }, curio) as string;
    expect(about()).not.toContain(LORE_BY_CURIO[curio].from);
    g.p.lore = { n: { tree_pine: 3 }, dry: {}, found: [curio] };
    expect(about()).toContain(LORE_BY_CURIO[curio].from);
    vi.unstubAllGlobals();
  });

  it('"Mark on map" pins the nearest ground of the kind for the road guide', () => {
    const g = fresh();
    g.p.beasts = { wolf: 20 };
    const setGround = vi.fn();
    Object.defineProperty(g.world, 'guide', { value: { setGround, update: () => {} }, configurable: true });
    expect(pinHunt(g, 'wolf')).toBe(false);
    expect(setGround).not.toHaveBeenCalled();
    setTownWire(g, { hunts: { wolf: [['Alder Reach', 120, 80, 4, 9, 33]] } } as never);
    expect(pinHunt(g, 'wolf')).toBe(true);
    expect(setGround).toHaveBeenCalledWith({ x: 120, y: 80, name: 'Grey Wolf', band: [4, 9] });
  });
});
