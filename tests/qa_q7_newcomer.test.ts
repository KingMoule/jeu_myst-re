// QA gate Q7 (regression, expected to fail until fixed): a brand-new realm is forged with a 6 h catch-up
// (main.ts, 'Forging the realm'); that forge must not claim the first notices before the player ever saw them.
import { expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { ensureBounties, liveNotices } from '../src/game/questboard';

it('a new player opens the Notices tab after the realm forge: every notice is still open', () => {
  for (const seed of [7, 4242, 99]) {
    const g = new Game(newGame('Newcomer', seed), seed);
    g.sim.catchUp(6 * 3600);
    g.update(0.05);
    expect(ensureBounties(g.s).claims, `seed ${seed}`).toEqual([]);
    expect(liveNotices(g).every((n) => !n.claim), `seed ${seed}`).toBe(true);
  }
});

it('notice copy uses "an" before a vowel ("an ironhide rotting husk"), on the card and in the posted line', async () => {
  const { noticeCards } = await import('../src/ui/questbook');
  const g = new Game(newGame('Reader', 4242), 4242);
  const said: string[] = [];
  g.on('chat', (c: { text: string }) => said.push(c.text));
  let checked = 0;
  for (let slot = 1; slot < 40; slot++) {
    g.s.time = slot * 43200 + 5;
    g.update(0.05);
    for (const n of noticeCards(g)) (expect(n.what).not.toMatch(/\b[Aa] [aeiouAEIOU]/), checked++);
  }
  expect(checked).toBeGreaterThan(0);
  expect(said.filter((t) => t.startsWith('A new bounty')).length).toBeGreaterThan(0);
  for (const t of said.filter((t) => t.startsWith('A new bounty'))) expect(t).not.toMatch(/\ba [aeiou]/);
});
