// The HUD in a fight: news that can wait is kept until the blows stop, and is one line long.
import { describe, expect, it } from 'vitest';
import { FIGHT_REST, FightNews, KEPT_GAP, canWait, inFight, oneLine, type News } from '../src/ui/fightnews';

const page = (name: string): News => ({ text: `📜 A new page in your notes: ${name} (L)`, color: '#fff', page: name });
const book = () => {
  const said: News[] = [];
  return { said, news: new FightNews((n) => said.push(n)) };
};
/** The fight is over: the HUD looks again and again until all is said. */
const peace = (news: FightNews) => {
  for (let t = 0; t < 60; t += 0.2) news.tick(false, t);
};

describe('news in a fight', () => {
  it('knows a fight by the blow given or the blow taken', () => {
    expect(inFight(100, -99, false)).toBe(false);
    expect(inFight(100, -99, true)).toBe(true);
    expect(inFight(100, 100 - FIGHT_REST, false)).toBe(true);
    expect(inFight(100.1, 100 - FIGHT_REST, false)).toBe(false);
  });
  it('is said at once in peace, and after the fight in the order it came', () => {
    const { said, news } = book();
    news.tell(page('Moss Slime'), false);
    expect(said.map((n) => n.page)).toEqual(['Moss Slime']);
    news.tell(page('Grey Wolf'), true);
    news.tick(true, 0);
    // (peace came between two looks: it does not overtake what waits)
    news.tell(page('Thornback Boar'), false);
    expect(said).toHaveLength(1);
    peace(news);
    expect(said.map((n) => n.page)).toEqual(['Moss Slime', 'Grey Wolf', 'Thornback Boar']);
  });
  it('a long hunt ends in one line that counts, not in a pile', () => {
    const { said, news } = book();
    for (const n of ['A', 'B', 'C', 'D']) news.tell(page(n), true);
    peace(news);
    expect(said).toEqual([{ text: '📜 4 pages of your notes have news (L)', color: '#fff', page: 'D' }]);
  });
  it('holds what has nothing to do with the blows, and never a warning or a refusal', () => {
    for (const t of [
      '2 goals complete (+35g)', 'Goal complete: Pest Control (+20g)', 'Quest complete: A Title', 'Combat level 12!', 'New technique: Rend [1]',
      'Contract fulfilled: +20g, +30 Mining xp', 'Charter sealed: The Long Road +90g', 'Wren sent you 3x Copper Ore', 'A Rift opened in Mirefen!',
      'The Briar Hideout is held again.',
    ]) expect(canWait(t), t).toBe(true);
    for (const t of [
      'Not enough gold', 'Your bags are full!', 'Old Rootgrubber wakes!', "Camp cleared: Briar Hideout! Briar Captain's cache lies by the banner.",
      'Sealed. Slay the warden of this depth first.', 'Bounty: +12g', 'Requires Cultivation level 12',
    ]) expect(canWait(t), t).toBe(false);
  });
  it('says every announcement kept, a skill once at its last level, and counts the pages alone', () => {
    const { said, news } = book();
    const goal = { text: '2 goals complete (+35g)', color: '#fff' };
    news.tell(goal, true);
    news.tell({ text: 'Combat level 12!', color: '#fff' }, true);
    for (const n of ['A', 'B', 'C']) news.tell(page(n), true);
    news.tell({ text: 'Combat level 13!', color: '#fff' }, true);
    expect(said).toEqual([]);
    peace(news);
    expect(said.map((n) => n.text)).toEqual([goal.text, 'Combat level 13!', '📜 3 pages of your notes have news (L)']);
  });
  it('says a long list line after line, so that none pushes another off the screen, and stops if a new fight begins', () => {
    const { said, news } = book();
    for (let i = 0; i < 7; i++) news.tell({ text: `Sold: ${i}`, color: '#fff' }, true);
    news.tick(false, 10);
    news.tick(false, 10.1);
    expect(said).toHaveLength(1);
    news.tick(false, 10 + KEPT_GAP);
    expect(said).toHaveLength(2);
    news.tick(true, 20);
    expect(said).toHaveLength(2);
    for (let t = 30; t < 60; t += 0.2) news.tick(false, t);
    expect(said.map((n) => n.text)).toEqual(Array.from({ length: 7 }, (_, i) => `Sold: ${i}`));
    // (each is up for 3 s: never more than three at once)
    expect(3 / KEPT_GAP).toBeLessThan(3);
  });
  it('keeps what is new and leaves the rest to the page', () => {
    expect(oneLine('📜 A new page in your notes: Moss Slime. Read it in the Marchbook.')).toBe('📜 A new page in your notes: Moss Slime (L)');
    expect(oneLine('📜 A new page in your notes: Grey Wolf.')).toBe('📜 A new page in your notes: Grey Wolf (L)');
    expect(oneLine('📜 Grey Wolf: Practised. You know where it lives now.')).toBe('📜 Grey Wolf: Practised (L)');
    expect(oneLine('📖 Pine Tree: A new page')).toBe('📖 Pine Tree: A new page (L)');
  });
});
