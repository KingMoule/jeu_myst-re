import { describe, expect, it } from 'vitest';
import { MONSTER, MONSTERS, REALM2_MONSTERS } from '../src/data/monsters';
import { makeDelveMonster } from '../src/game/dungeon';
import { Game } from '../src/game/game';
import { MONSTER_FIELDS } from '../src/game/monstershape';
import { monsterExtra } from '../src/game/realm/wire';
import { newGame } from '../src/game/save';

// One shape for every monster (monstershape.ts): a creator that forgets it would make the tick slow again, not wrong,
// so nothing else would tell.
describe('the shape of a monster', () => {
  const g = new Game(newGame('Orla', 7), 7);

  it('is the same from every place that makes one, and stays so as they live', () => {
    g.spawnLoose(MONSTER['golem'], 9, 60, 60);
    g.spawnBoss(62, 60, 20, 'Test', '#fff', '#000');
    for (let i = 0; i < 400; i++) g.update(0.05);
    const made = [...g.monsters, makeDelveMonster(MONSTER['golem'], 5, 3, 3), makeDelveMonster(MONSTER['golem'], 5, 3, 3, true)];
    expect(made.length).toBeGreaterThan(50);
    for (const m of made) expect(Object.keys(m)).toEqual(MONSTER_FIELDS);
  });

  it('is the same for every kind of beast', () => {
    const keys = Object.keys(MONSTERS[0]);
    for (const d of [...MONSTERS, ...REALM2_MONSTERS]) expect(Object.keys(d), d.id).toEqual(keys);
  });

  it('sends on the wire only the fields that are set', () => {
    const m = g.spawnLoose(MONSTER['golem'], 9, 60, 60);
    m.slowUntil = undefined;
    m.burnAt = 12;
    m.summoned = undefined;
    const x = monsterExtra(m)!;
    expect(x.burnAt).toBe(12);
    expect(Object.values(x)).not.toContain(undefined);
    expect('hp' in x || 'bounty' in x).toBe(false);
  });
});
