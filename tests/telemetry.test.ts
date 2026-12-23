import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, migrate, newGame } from '../src/game/save';
import { activityOf, buildReport, encodeReport, newTele, REPORT_TAG, SAMPLE, SNAP_EVERY, SNAPS_MAX, tele, teleError, thin } from '../src/game/telemetry';
import { digest } from '../src/game/teledigest';
import { issueUrl, reportBody, reportTitle, URL_MAX } from '../src/ui/report';

const fresh = (seed = 3) => new Game(newGame('Tester'), seed);

describe('play data (telemetry)', () => {
  it('is made on first use and survives a save round trip; old saves without it load', () => {
    const s = newGame('Old');
    delete s.tele;
    const g = new Game(migrate(JSON.parse(JSON.stringify(s))), 1);
    expect(g.s.tele).toBeUndefined();
    g.update(0.1);
    expect(g.s.tele?.v).toBe(1);
    const back = importSave(exportSave(g.s));
    expect(back.tele?.p.time).toEqual(g.s.tele!.p.time);
  });

  it('splits the player time by activity and zone, summing to the time played', () => {
    const g = fresh();
    for (let i = 0; i < 90; i++) g.update(1 / 30);
    const T = tele(g.s);
    const t = Object.values(T.p.time).reduce((a, b) => a + b, 0);
    const z = Object.values(T.p.zone).reduce((a, b) => a + b, 0);
    expect(t).toBeCloseTo(3, 5);
    expect(z).toBeCloseTo(3, 5);
    expect(activityOf(g)).toBe('idle');
  });

  it('counts xp, gold, kills with level and time to kill, damage by source and deaths', () => {
    const g = fresh();
    g.addXp('mining', 40);
    g.credit('player', 30, 'vendor');
    const m = g.monsters.find((x) => !x.boss && !x.worldBoss)!;
    m.contrib.clear();
    g.hitMonster(m, 5, 'player');
    g.s.time += 4;
    g.hitMonster(m, 1e6, 'player');
    g.hurtPlayer(10, 1, 'Grey Wolf');
    g.playerDie('Grey Wolf');
    const P = tele(g.s).p;
    expect(P.xp.mining).toBeGreaterThan(0);
    expect(P.gold.vendor).toBe(30);
    const id = Object.keys(P.kills)[0];
    expect(id.startsWith(m.def.id)).toBe(true);
    expect(P.killSec[id]).toBeCloseTo(4, 5);
    expect(P.killLv[id]).toBe(m.level - 1);
    expect(P.dmgBy.basic).toBeGreaterThan(0);
    expect(P.hits).toBe(2);
    expect(P.deaths['Grey Wolf']).toBe(1);
    expect(P.dmgIn['Grey Wolf']).toBeGreaterThan(0);
  });

  it('takes a progress snapshot every ten minutes played and keeps the list bounded', () => {
    const g = fresh();
    g.update(1 / 30);
    expect(tele(g.s).p.snaps.length).toBe(1);
    g.p.stats.playSeconds += SNAP_EVERY;
    g.update(1 / 30);
    expect(tele(g.s).p.snaps.length).toBe(2);
    const xs = Array.from({ length: SNAPS_MAX + 1 }, (_, i) => i);
    thin(xs);
    expect(xs.length).toBeLessThanOrEqual(SNAPS_MAX);
    expect(xs[xs.length - 1]).toBe(SNAPS_MAX);
    expect(xs[0]).toBe(0);
  });

  it("samples the adventurers' tasks and records their xp, kills and crafts through the catch-up", () => {
    const g = fresh(5);
    g.sim.catchUp(3 * 3600);
    const B = tele(g.s).b;
    expect(Object.values(B.time).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(Object.values(B.xp).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(Object.values(B.kills).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(tele(g.s).away).toBe(3 * 3600);
    expect(B.snaps.length).toBeGreaterThan(0);
    const there = g.s.agents.length; // (somebody new may come during the seconds below)
    for (let i = 0; i < (SAMPLE + 1) * 30; i++) g.update(1 / 30);
    expect(B.snaps[0].agents).toBe(there);
  });

  it('keeps the last errors once each', () => {
    const s = newGame('E');
    // the same error from the same place counts once (the last five come back after being pushed out)
    for (let i = 0; i < 30; i++) teleError(s, '1.0.0', new Error('boom ' + (i % 25)));
    for (let i = 0; i < 3; i++) teleError(s, '1.0.0', new Error('again'));
    const E = tele(s).errors;
    expect(E.length).toBe(20);
    expect(new Set(E.map((e) => e.m)).size).toBe(20);
  });

  it('builds a report that encodes, decodes and reads as a digest, small enough for an issue link', async () => {
    const g = fresh(9);
    g.sim.catchUp(6 * 3600);
    for (let i = 0; i < 60; i++) g.update(1 / 30);
    g.addXp('combat', 100);
    const r = buildReport(g, '0.0.0', { kind: 'bug' });
    const enc = await encodeReport(r);
    expect(enc.startsWith(REPORT_TAG)).toBe(true);
    const bin = Uint8Array.from(atob(enc.slice(REPORT_TAG.length)), (c) => c.charCodeAt(0));
    const back = JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
    expect(back.player.name).toBe('Tester');
    expect(back.tele.p.xp.combat).toBeGreaterThan(0);
    const text = digest(back);
    expect(text).toContain('## Kills');
    expect(text).toContain('Adventurers: time by task');
    const url = issueUrl(reportTitle('bug', 'It broke\nmore'), reportBody('It broke', '0.0.0', enc));
    expect(url.length).toBeLessThan(URL_MAX);
    expect(reportTitle('balance', 'x'.repeat(100)).length).toBeLessThan(90);
  });

  it('starts empty', () => {
    const t = newTele(5);
    expect(t.since).toBe(5);
    expect(t.p.loot).toEqual([]);
  });
});

describe('report robustness (QA)', () => {
  it('a title never cuts an emoji in two (encodeURIComponent would throw)', () => {
    const t = reportTitle('bug', '😀'.repeat(80));
    expect(() => encodeURIComponent(t)).not.toThrow();
  });
  it('a damaged tele block is replaced, not crashed on', () => {
    const g = new Game(newGame('Q'), 7);
    (g.s as any).tele = {};
    expect(() => g.update(0.1)).not.toThrow();
    expect(g.s.tele!.p.time).toBeDefined();
  });
});
