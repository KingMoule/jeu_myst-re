// Monster lore, the wiring of the view (docs/design/monster-lore.md, ticket A6): the two halves of the Lore tab, "From:" on a
// good's tip, "Mark on map" as the wardens' tally pins. No DOM: the UI's methods on stand-ins.
import { describe, expect, it, vi } from 'vitest';
import { BEAST_TAB } from '../src/data/beastlore';
import { MONSTER } from '../src/data/monsters';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { setTownWire } from '../src/game/townkit';
import { beastTabHtml } from '../src/ui/beastlore';
import { loreHalvesHtml } from '../src/ui/lore';
import { UI } from '../src/ui/ui';

type Proto = Record<string, (...a: unknown[]) => unknown>;
const proto = UI.prototype as unknown as Proto;
const fresh = () => new Game(newGame('Wick', 3), 3);

describe('monster lore: the panel (A6)', () => {
  it('the Lore tab has two halves, the one shown pressed', () => {
    const html = loreHalvesHtml('beasts');
    expect(html).toContain('data-lore-half="harvests" aria-pressed="false"');
    expect(html).toContain('data-lore-half="beasts" aria-pressed="true"');
  });

  it('the Beasts half takes its words from the data', () => {
    const none = beastTabHtml([], () => null, () => 't0');
    for (const word of [BEAST_TAB.all, BEAST_TAB.started, BEAST_TAB.missing, BEAST_TAB.intro, BEAST_TAB.emptyNotes]) expect(none).toContain(word);
    expect(beastTabHtml([], () => null, () => 't0', 'started')).toContain(BEAST_TAB.emptyStarted);
  });

  it('a good\'s tip says which beasts it is from, once it is named on a page', () => {
    const g = fresh();
    const id = MONSTER.wolf.drops[0].id;
    // (the tip's key hints ask what kind of pointer this is)
    vi.stubGlobal('window', {});
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const tip = () => proto.matTip.call({ g }, id) as string;
    expect(tip()).not.toContain('From:');
    g.p.beasts = { wolf: 1 };
    g.p.beastSeen = { wolf: { [id]: 1 } };
    expect(tip()).toContain('From: Grey Wolf');
    vi.unstubAllGlobals();
  });

  it('"Mark on map" pins the nearest ground of the kind for the road guide', () => {
    const g = fresh();
    g.p.beasts = { wolf: 20 };
    const setGround = vi.fn();
    const toast = vi.fn();
    Object.defineProperty(g.world, 'guide', { value: { setGround, update: () => {} }, configurable: true });
    proto.markBeast.call({ g, toast }, 'wolf');
    expect(setGround).not.toHaveBeenCalled();
    setTownWire(g, { hunts: { wolf: [['Alder Reach', 120, 80, 4, 9, 33]] } } as never);
    proto.markBeast.call({ g, toast }, 'wolf');
    expect(setGround).toHaveBeenCalledWith({ x: 120, y: 80, name: 'Grey Wolf', band: [4, 9] });
    expect(toast).toHaveBeenCalledWith('Pinned. Follow the gold arrow.');
  });
});
