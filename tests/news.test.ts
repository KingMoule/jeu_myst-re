import { describe, expect, it } from 'vitest';
import { NEWS, type NewsEntry } from '../src/data/news';
import { NEWS_KEY, NEWS_SHOW_MAX, cmpVersion, latestNews, markNewsSeen, NEWS_LATEST_MAX, newsSince, pendingNews, type NewsStore } from '../src/ui/news';

const pkg = JSON.parse(Object.values(import.meta.glob('../package.json', { query: '?raw', import: 'default', eager: true }))[0] as string) as { version: string };

const fakeStore = (seen?: string): NewsStore & { data: Record<string, string> } => {
  const data: Record<string, string> = seen ? { [NEWS_KEY]: seen } : {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
};

const SAMPLE: NewsEntry[] = [
  { v: '1.3.0', lines: ['Thirteen a.', 'Thirteen b.'] },
  { v: '1.2.1', lines: [] },
  { v: '1.2.0', lines: ['Twelve.'] },
  { v: '1.1.0', lines: ['Eleven.', 'Shared.'] },
  { v: '1.0.5', lines: ['Shared.'] },
  { v: '1.0.0', lines: ['One.'] },
];

describe('news: version compare', () => {
  it('compares numerically, part by part', () => {
    expect(cmpVersion('0.160.9', '0.161.0')).toBeLessThan(0);
    expect(cmpVersion('0.160.10', '0.160.9')).toBeGreaterThan(0);
    expect(cmpVersion('1.0.0', '0.999.999')).toBeGreaterThan(0);
    expect(cmpVersion('v0.3.0', '0.3.0')).toBe(0);
    expect(cmpVersion('0.3', '0.3.0')).toBe(0);
  });
});

describe('news: what a player sees on load', () => {
  it('a brand-new character sees nothing, and the version is recorded', () => {
    const st = fakeStore();
    expect(pendingNews(st, '1.3.0', undefined, true, SAMPLE)).toBeNull();
    expect(st.data[NEWS_KEY]).toBe('1.3.0');
    // even on a browser that once saw an old version (a new character after a wipe)
    const old = fakeStore('1.0.0');
    expect(pendingNews(old, '1.3.0', '1.0.0', true, SAMPLE)).toBeNull();
    expect(old.data[NEWS_KEY]).toBe('1.3.0');
  });

  it('an update shows the lines since the last seen version, newest first, each once', () => {
    const p = pendingNews(fakeStore('1.0.0'), '1.3.0', '1.3.0', false, SAMPLE)!;
    expect(p.lines).toEqual(['Thirteen a.', 'Thirteen b.', 'Twelve.', 'Eleven.', 'Shared.'].slice(0, NEWS_SHOW_MAX));
    expect(p.more).toBe(5 - NEWS_SHOW_MAX);
    expect(newsSince('1.0.0', '1.3.0', SAMPLE, 9).lines).toEqual(['Thirteen a.', 'Thirteen b.', 'Twelve.', 'Eleven.', 'Shared.']);
    expect(pendingNews(fakeStore('1.2.0'), '1.3.0', undefined, false, SAMPLE)!.lines).toEqual(['Thirteen a.', 'Thirteen b.']);
  });

  it('a browser without the key falls back to the version the save last ran', () => {
    expect(pendingNews(fakeStore(), '1.2.0', '1.1.0', false, SAMPLE)!.lines).toEqual(['Twelve.']);
    // neither: nothing to compare with, record and stay quiet
    const st = fakeStore();
    expect(pendingNews(st, '1.2.0', undefined, false, SAMPLE)).toBeNull();
    expect(st.data[NEWS_KEY]).toBe('1.2.0');
  });

  it('nothing new, or nothing to tell: no panel (a quiet release is recorded)', () => {
    expect(pendingNews(fakeStore('1.3.0'), '1.3.0', '1.3.0', false, SAMPLE)).toBeNull();
    expect(pendingNews(fakeStore('1.4.0'), '1.3.0', '1.3.0', false, SAMPLE)).toBeNull(); // an older build, cached
    const st = fakeStore('1.2.0');
    expect(pendingNews(st, '1.2.1', undefined, false, SAMPLE)).toBeNull();
    expect(st.data[NEWS_KEY]).toBe('1.2.1');
  });

  it('closing records the version: the same notes do not come back', () => {
    const st = fakeStore('1.0.0');
    expect(pendingNews(st, '1.3.0', undefined, false, SAMPLE)).not.toBeNull();
    expect(st.data[NEWS_KEY]).toBe('1.0.0'); // shown, not yet read
    markNewsSeen(st, '1.3.0');
    expect(pendingNews(st, '1.3.0', undefined, false, SAMPLE)).toBeNull();
  });

  it('a storage that refuses does not break the load', () => {
    const bad: NewsStore = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(pendingNews(bad, '1.3.0', '1.2.0', false, SAMPLE)!.lines).toEqual(['Thirteen a.', 'Thirteen b.']);
    expect(() => markNewsSeen(bad, '1.3.0')).not.toThrow();
    expect(pendingNews(null, '1.3.0', undefined, true, SAMPLE)).toBeNull();
  });

  it('the unreleased top entry belongs to the running build', () => {
    const withNext = [{ v: 'vNEXT', lines: ['Next one.'] }, ...SAMPLE];
    expect(newsSince('1.3.0', '1.4.0', withNext).lines).toEqual(['Next one.']);
    expect(newsSince('1.2.0', '1.4.0', withNext).lines).toEqual(['Next one.', 'Thirteen a.', 'Thirteen b.']);
    expect(latestNews('1.4.0', withNext)[0]).toBe('Next one.');
  });

  it('the line cap: at most NEWS_SHOW_MAX lines, the rest summed up', () => {
    const many: NewsEntry[] = Array.from({ length: 9 }, (_, i) => ({ v: `2.${9 - i}.0`, lines: [`Line ${9 - i}.`] }));
    const p = newsSince('1.0.0', '2.9.0', many);
    expect(p.lines.length).toBe(NEWS_SHOW_MAX);
    expect(p.lines[0]).toBe('Line 9.');
    expect(p.more).toBe(9 - NEWS_SHOW_MAX);
    expect(latestNews('2.9.0', many).length).toBe(NEWS_LATEST_MAX);
    expect(latestNews('2.5.0', many)[0]).toBe('Line 5.');
  });
});

describe('news: the data file keeps its rules', () => {
  it('versions are valid, newest first, none newer than package.json; vNEXT only at the top', () => {
    NEWS.forEach((e, i) => {
      if (e.v === 'vNEXT') expect(i, 'vNEXT is only the top entry').toBe(0);
      else expect(e.v, `entry ${i}`).toMatch(/^\d+\.\d+\.\d+$/);
    });
    const released = NEWS.filter((e) => e.v !== 'vNEXT');
    for (let i = 1; i < released.length; i++) expect(cmpVersion(released[i - 1].v, released[i].v), `${released[i - 1].v} before ${released[i].v}`).toBeGreaterThan(0);
    for (const e of released) expect(cmpVersion(e.v, pkg.version), `${e.v} is newer than package.json ${pkg.version}`).toBeLessThanOrEqual(0);
  });

  it('0 to 2 short lines per release', () => {
    for (const e of NEWS) {
      expect(e.lines.length, e.v).toBeLessThanOrEqual(2);
      for (const l of e.lines) {
        expect(l.trim().length, `${e.v}: empty line`).toBeGreaterThan(0);
        expect(l.length, `${e.v}: "${l}" is over 90 characters`).toBeLessThanOrEqual(90);
      }
    }
  });
  it('a tab closed with the panel open shows the notes again next time', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const cur = '0.160.2';
    const news = [{ v: '0.160.2', lines: ['Two.'] }, { v: '0.160.1', lines: ['One.'] }];
    // first boot after the update: no key yet, the save says 0.160.0; the save then records the new version
    expect(pendingNews(store, cur, '0.160.0', false, news)?.lines.length).toBe(2);
    // the tab is closed without closing the panel; next boot, the save already says 0.160.2
    expect(pendingNews(store, cur, cur, false, news)?.lines.length).toBe(2);
  });
});
