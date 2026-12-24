/**
 * For save pins older than v0.245.0: until then the world bosses and rift guardians lay hidden like the golem they are
 * made from. Now they stand and walk, which draws other dice for everybody after them. Here they hide as they did, so
 * that the old pins go on proving what they were made for (tests/bossopen.test.ts proves the new way).
 */
import { Game } from '../src/game/game';

const spawnBoss = Game.prototype.spawnBoss;
Game.prototype.spawnBoss = function (this: Game, ...at: Parameters<Game['spawnBoss']>) {
  const m = spawnBoss.apply(this, at);
  m.def.behavior = 'ambush';
  return m;
};
