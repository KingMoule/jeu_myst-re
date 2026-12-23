import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { spawnWorldBoss } from '../src/game/worldboss';
import { bannerAttrs, bannerHint } from '../src/ui/bannerhints';

describe('event banner hints', () => {
  it('every banner has its tip and can take the keyboard focus', () => {
    for (const [el, tip] of [['rift', 'ev:rift'], ['wboss', 'ev:wboss'], ['cvhud', 'ev:caravan']]) {
      expect(bannerAttrs(el)).toContain(`data-tip="${tip}"`);
      expect(bannerAttrs(el)).toContain('tabindex="0"');
    }
  });

  it('one short line each; the world boss has one for before it wakes and one for the fight', () => {
    const g = new Game(newGame('Tester'));
    const before = bannerHint('ev:wboss', g)[1];
    expect(before).toContain('about to wake');
    spawnWorldBoss(g, 1, g.now + 600);
    const live = bannerHint('ev:wboss', g)[1];
    expect(live).not.toBe(before);
    for (const line of [before, live, bannerHint('ev:rift', g)[1], bannerHint('ev:caravan', g)[1]]) {
      expect(line.length).toBeLessThanOrEqual(110);
      expect(line).toMatch(/^[A-Z].*\.$/);
    }
  });
});
