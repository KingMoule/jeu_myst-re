import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { SNAP_CAP, SNAP_EVERY, takeSnapshot } from '../src/game/history';
import { ISSUE_CAP, fill, headName, printIssue } from '../src/game/chronicle';

/** Seed for the game + sim RNGs so these long runs are reproducible. */
const SEED = 1105;

const BAD = /\{|\}|NaN|undefined|Infinity|null/;

function checkSnaps(g: Game) {
  for (const sn of g.s.history!.snaps) {
    expect(Number.isFinite(sn.supply)).toBe(true);
    expect(Number.isFinite(sn.faucet) && sn.faucet >= 0).toBe(true);
    expect(Number.isFinite(sn.sink) && sn.sink >= 0).toBe(true);
    expect(Number.isFinite(sn.index) && sn.index > 0).toBe(true);
    for (const p of Object.values(sn.prices)) expect(Number.isFinite(p) && p > 0).toBe(true);
  }
}

describe('economy history & realm chronicle', () => {
  it('catch-up produces finite snapshots and chronicle issues', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    g.sim.catchUp(6 * 3600);
    const h = g.s.history!;
    expect(h.snaps.length).toBeGreaterThanOrEqual(30);
    checkSnaps(g);
    // snapshots are spaced and ordered
    for (let i = 1; i < h.snaps.length; i++) expect(h.snaps[i].t - h.snaps[i - 1].t).toBeGreaterThanOrEqual(SNAP_EVERY - 1);
    // money flows were observed and prices recorded
    expect(h.snaps.some((s) => s.faucet > 0)).toBe(true);
    expect(Object.keys(h.snaps[h.snaps.length - 1].prices).length).toBeGreaterThan(3);
    const c = g.s.chronicle!;
    expect(c.issues.length).toBeGreaterThanOrEqual(2);
    for (const iss of c.issues) {
      expect(iss.headline.length).toBeGreaterThan(5);
      expect(iss.headline).not.toMatch(BAD);
      expect(iss.stories.length).toBeGreaterThan(0);
      for (const st of iss.stories) expect(st).not.toMatch(BAD);
    }
    // the return was announced in chat as a system line
    expect(g.chat.some((m) => m.kind === 'system' && m.text.includes('Realm Chronicle'))).toBe(true);
  });

  it('caps snapshots and issues', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    g.sim.catchUp(3600);
    for (let i = 0; i < SNAP_CAP + 30; i++) (g.s.time += 60), takeSnapshot(g.s);
    expect(g.s.history!.snaps.length).toBe(SNAP_CAP);
    for (let i = 0; i < 15; i++) printIssue(g, false);
    expect(g.s.chronicle!.issues.length).toBe(ISSUE_CAP);
    expect(g.s.chronicle!.issues[0].no).toBeGreaterThan(g.s.chronicle!.issues[1].no);
    checkSnaps(g);
  });

  it('live play takes snapshots every 10 minutes and prints an issue', () => {
    const g = new Game(newGame('Tester', SEED), SEED);
    g.sim.catchUp(3600);
    const before = g.s.history!.snaps.length;
    const issues = g.s.chronicle!.issues.length;
    for (let t = 0; t < 2 * 3600 + 60; t += 1) g.history.tick(), (g.s.time += 1);
    expect(g.s.history!.snaps.length).toBeGreaterThanOrEqual(before + 12);
    expect(g.s.chronicle!.issues.length).toBe(issues + 1);
    expect(g.chat.some((m) => m.text.includes(`issue #${g.s.chronicle!.no}`))).toBe(true);
  });

  it('a nameless party is capitalised in the headline, and only there', () => {
    expect(headName('an absent wayfarer')).toBe('An Absent Wayfarer');
    expect(headName('a departed stranger')).toBe('A Departed Stranger');
    for (const n of ['Bryn', 'a bear', 'an absent wayfarer II']) expect(headName(n)).toBe(n);
    const g = new Game(newGame('Tester', SEED), SEED);
    printIssue(g, false);
    // a big gathering leads the issue; each headline of that kind comes up over a few issues
    const heads = new Set<string>();
    for (let i = 0; i < 24; i++) {
      g.s.time += 60;
      g.s.contracts.gatherLog = [{ t: g.s.time, patron: 'pell', guests: 40, gifts: 90, top: 'an absent wayfarer' }];
      const iss = printIssue(g, false);
      heads.add(iss.headline);
      expect(iss.stories.some((x) => x.includes('an absent wayfarer was toasted'))).toBe(true);
    }
    expect([...heads].some((h) => h.endsWith('; An Absent Wayfarer Toasted'))).toBe(true);
    for (const h of heads) expect(h).not.toMatch(/absent wayfarer/);
  });

  it('fill() refuses missing or non-finite values', () => {
    expect(fill('{Mat} up {pct}', { Mat: 'Copper Ore', pct: '12%' })).toBe('Copper Ore up 12%');
    expect(fill('{Mat} up {pct}', { Mat: 'Copper Ore' })).toBeNull();
    expect(fill('{n} fell', { n: NaN })).toBeNull();
  });

  it('old saves without history/chronicle load and start tracking', () => {
    const g0 = new Game(newGame('Old', SEED), SEED);
    g0.sim.catchUp(3600);
    const raw = JSON.parse(JSON.stringify(g0.s));
    delete raw.history;
    delete raw.chronicle;
    const s = migrate(raw);
    expect(s.history).toBeTruthy();
    expect(s.chronicle).toBeTruthy();
    const g = new Game(s);
    g.sim.catchUp(3 * 3600);
    expect(g.s.history!.snaps.length).toBeGreaterThan(5);
    // the first snapshot after load must not count the whole historical ledger as one interval's faucet
    const L = Object.values(raw.ledger.goldIn as Record<string, number>).reduce((a, b) => a + b, 0);
    expect(g.s.history!.snaps[0].faucet).toBeLessThan(L);
    expect(g.s.chronicle!.issues.length).toBeGreaterThan(0);
    checkSnaps(g);
  });
});
