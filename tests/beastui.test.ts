// Monster lore, the view (docs/design/monster-lore.md, ticket A4): HTML strings from tests/beast-fixture.ts, no DOM.
import { describe, expect, it } from 'vitest';
import type { BeastPage } from '../src/game/beastlore';
import { beastTabHtml, beastTipHtml, favourLine, readable, sourcesLine } from '../src/ui/beastlore';
import type { LoreView } from '../src/ui/lore';
import { LANDS, PAGES } from './beast-fixture';

const page = (kind: string): BeastPage | null => PAGES[kind] ?? null;
const tab = (view?: LoreView, lands = LANDS, of = page): string => beastTabHtml(lands, of, () => 't1', view);
const kinds = (html: string): string[] => [...html.matchAll(/data-beast="(\w+)"/g)].map((m) => m[1]);
/** What is read on the screen, tags dropped. */
const text = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const labels = (html: string): string[] => [...html.matchAll(/role="img" aria-label="([^"]*)"/g)].map((m) => m[1]);

describe('monster lore: the Beasts half (A4)', () => {
  it('a row a met kind, by land; each land ends with the kinds not met, without a name', () => {
    const html = tab();
    expect(kinds(html)).toEqual(['wolf', 'bandit', 'lurker', 'siltcoil', 'husk']);
    const t = text(html);
    const order = ['The Greenwood', 'Hedge Bandit', '6 more kinds you have not met', 'Mirefen', 'Rotting Husk', '4 more kinds you have not met', 'The Ashen Reach', '8 kinds you have not met'];
    const at = order.map((s) => t.indexOf(s));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(t).toContain('An elite teaches as much as five.');
    expect(text(tab('all', [{ ...LANDS[0], unmet: 1 }]))).toContain('1 more kind you have not met');
    expect(text(tab('all', [{ ...LANDS[0], unmet: 0 }]))).not.toContain('not met');
    // where a realm tells the nearest place, its button stands beside the row, not in it
    expect(html.match(/data-beast-mark="\w+"/g)).toEqual(['data-beast-mark="lurker"']);
    expect(html).toMatch(/<\/button><button type="button" class="small bl-mark"/);
  });

  it('a dark box is a silhouette whose name gives nothing away; a dark unique has the gold edge; a told box is grey', () => {
    const only = (kind: string): string => tab('all', [{ zone: 2, name: 'Mirefen', met: [kind], unmet: 0 }]);
    const coil = only('siltcoil');
    expect(labels(coil)).toEqual([
      'Siltcoil Skin', 'Something not seen yet', 'Something not seen yet', 'Not seen yet: a weapon', 'Not seen yet: something for the hands',
      'One thing of its own, not seen yet: something for the chest',
    ]);
    expect(coil.match(/class="lore-unk"/g)).toHaveLength(PAGES.siltcoil.dark);
    expect(coil.match(/class="bl-box dark uq"/g)).toHaveLength(1);
    expect(only('lurker').match(/class="bl-box told"/g)).toHaveLength(1);

    const lurker = beastTipHtml(PAGES.lurker);
    expect(lurker).toContain('<b class="dim">Bright Mote</b>');
    expect(text(lurker)).toContain('Wren Tallow had one');
    expect(text(beastTipHtml(PAGES.siltcoil))).toContain('Your 2nd siltcoil');
    const bandit = text(beastTipHtml(PAGES.bandit));
    for (const s of ['about 1 in 6', '×1-2', 'It had been setting these', 'rarely', 'Only its elites carry it']) expect(bandit).toContain(s);
    for (const p of Object.values(PAGES)) expect(text(beastTipHtml(p))).not.toMatch(/%|undefined|null/);
  });

  it('the page of the wolf (one good, no gear, no unique) has no empty heading', () => {
    const html = beastTipHtml(PAGES.wolf);
    expect(text(html)).toContain('What it leaves');
    expect(text(html)).toContain('Something you have not seen fall.');
    expect(html.match(/class="bl-part"/g)).toHaveLength(1);
    expect(text(html)).not.toMatch(/gear it favours|of its own|📍|💰/);
    expect(beastTipHtml({ ...PAGES.wolf, boxes: [], dark: 0 })).not.toContain('bl-part');
    // Steeped: nothing left to promise
    expect(text(beastTipHtml(PAGES.husk))).toContain('Nothing about it is news to you.');
    expect(text(beastTipHtml(PAGES.husk))).not.toContain('Know it better');
  });

  it('a Seasoned page with no unique to come promises nothing; a colour too dark for the page is lifted there', () => {
    const seasoned = { ...PAGES.bandit, boxes: PAGES.bandit.boxes.filter((b) => b.what !== 'unique') };
    expect(text(beastTipHtml(seasoned))).toContain('What is still dark here, you have not seen fall.');
    expect(text(beastTipHtml({ ...seasoned, dark: 0, nextTells: '' }))).toContain('Nothing on this page is kept from you.');
    expect(text(beastTipHtml(seasoned))).not.toContain('Know it better');
    // (a dark unique is named at Steeped: that much may be said)
    expect(text(beastTipHtml(PAGES.bandit))).toContain('Know it better to learn everything that is left.');
    expect(readable('#e0cf62')).toBe('#e0cf62');
    expect(readable('#8b5a3c')).not.toBe('#8b5a3c');
    // 4.5:1 on the page's ground, #120e0b
    const lum = (c: string) => [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => {
      const v = parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
      return sum + w * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    }, 0);
    for (const c of ['#8b5a3c', '#4f5560', '#000000']) expect((lum(readable(c)) + 0.05) / (lum('#120e0b') + 0.05), c).toBeGreaterThanOrEqual(4.5);
  });

  it('Unfound shows only the pages with a dark box, In progress leaves Steeped out; each has its own line when empty', () => {
    expect(kinds(tab('missing'))).toEqual(['wolf', 'bandit', 'lurker', 'siltcoil']);
    expect(kinds(tab('started'))).toEqual(['wolf', 'bandit', 'lurker', 'siltcoil']);
    expect(text(tab('missing'))).not.toMatch(/have not met|Ashen Reach/);
    const husk = [{ ...LANDS[1], met: ['husk'] }];
    expect(text(tab('missing', husk))).toContain('Nothing dark on the pages you have opened.');
    expect(text(tab('started', husk))).toContain('No page under way. Fell something you have not met.');
    // (Steeped with a dark box left, or none dark before Steeped: the two views do not follow each other)
    const quick = (): BeastPage => ({ ...PAGES.bandit, dark: 0 });
    expect(kinds(tab('missing', husk, quick))).toEqual([]);
    expect(kinds(tab('started', husk, quick))).toEqual(['bandit']);
    const none = LANDS.map((l) => ({ ...l, met: [] }));
    expect(text(tab('missing', none))).toContain('Your notes are empty. The first beast you fell opens a page.');
    expect(text(tab('started', none))).toContain('No page under way.');
    expect(text(tab('all', none))).toContain('Your notes are empty.');
  });

  it('names that come from players or data are escaped', () => {
    const bad = '<img src=x onerror="a">';
    const p: BeastPage = {
      ...PAGES.lurker, name: bad, levels: bad, habits: bad, trick: bad, where: bad, coin: bad, nextTells: bad, at: { district: bad, x: 1, y: 1 },
      boxes: [
        { what: 'good', dark: false, icon: bad, id: 'essence', name: bad, color: bad, from: bad, often: bad, qty: bad },
        { what: 'unique', dark: true, icon: bad, slot: 'feet', hint: bad, note: bad },
      ],
    };
    const all = beastTipHtml(p) + tab('all', [{ zone: 2, name: bad, met: ['lurker'], unmet: 0 }], () => p) + sourcesLine([bad]) + favourLine([bad]);
    expect(all).not.toContain('<img src=x');
    expect(all).not.toContain('onerror="a"');
  });

  it('the lines on other tips name the beasts, and are nothing for none', () => {
    expect(text(sourcesLine(['Siltcoil', 'Mossweaver']))).toContain('From: Siltcoil, Mossweaver');
    expect(text(favourLine(['Grey Wolf', 'Fen Leaper']))).toContain('Known to favour it: Grey Wolf, Fen Leaper');
    expect(sourcesLine([]) + favourLine([])).toBe('');
  });
});
