// The character sheet's numbers (docs/design/look2-ui.md, ticket A5): three cards, the last one only when it has something.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { statCards } from '../src/ui/panels/character';

const fresh = () => new Game(newGame('Sheet', 5));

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
