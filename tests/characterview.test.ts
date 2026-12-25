// The character sheet's numbers (docs/design/look2-ui.md, ticket A5): three cards, the last one only when it has something.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { statCards } from '../src/ui/panels/character';
import { footGap } from '../src/ui/panels/shared';

const fresh = () => new Game(newGame('Sheet', 5));

describe('where a list ends', () => {
  it('above a heading its foot would cut or leave alone, else where it is', () => {
    expect(footGap(400, [[10, 24], [380, 24]])).toBe(20);
    expect(footGap(400, [[350, 24]])).toBe(50);
    expect(footGap(400, [[300, 24], [410, 24]])).toBe(0);
    // (never a list cut short by half)
    expect(footGap(400, [[200, 220]])).toBe(0);
  });
});

describe('the character sheet numbers', () => {
  it('leads with damage a second, then guards, and leaves out an empty third card', () => {
    const cards = statCards(fresh());
    expect(cards.map((c) => c.title)).toEqual(['Strike', 'Guard']);
    const [strike, guard] = cards;
    expect(strike.big![0]).toBe('Damage / second');
    expect(Number(strike.big![1])).toBeGreaterThan(0);
    expect(guard.rows.map(([k]) => k)).toEqual(['Max health', 'Armor']);
  });
  it('shows what gear gives, each in its card', () => {
    const g = fresh();
    Object.assign(g.stats, { evasion: 3, goldFind: 5, regen: 1.25 });
    const [, guard, rest] = statCards(g);
    expect(guard.rows.slice(2)).toEqual([['Evasion', '+3%'], ['Health / sec', '+1.3']]);
    expect(rest.title).toBe('Craft and road');
    expect(rest.rows).toEqual([['Gold found', '+5%']]);
  });
});
