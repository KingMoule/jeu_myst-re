import { expect, it } from 'vitest';
import { LOOKOUT_VIEW } from '../src/data/places';
import { isViewLine, sideHtml, ViewLines } from '../src/ui/sidecard';

it('every line of the lookout is known, filled in; other words are not', () => {
  for (const t of Object.values(LOOKOUT_VIEW)) expect(isViewLine(t.replace(/\{\w+\}/g, 'north-east')), t).toBe(true);
  expect(isViewLine('Welcome back, Ash.')).toBe(false);
  expect(isViewLine('The Old Lookout: a watch platform.')).toBe(false);
});

it('the lines of one climb make one card, the next climb another', () => {
  const v = new ViewLines();
  const a = LOOKOUT_VIEW.cache.replace('{dir}', 'west');
  const b = LOOKOUT_VIEW.cairn.replace('{dir}', 'east');
  expect(v.hear(a, 1000)).toEqual([a]);
  expect(v.hear(b, 1010)).toEqual([a, b]);
  expect(v.hear('Goal complete', 1020)).toBe(null);
  expect(v.hear(a, 60000)).toEqual([a]);
});

it('a name in it is text', () => {
  expect(sideHtml({ id: 'welcome', icon: '', title: 'Hi <b>', lines: ['<i>'] })).not.toMatch(/<b>|<i>/);
});
