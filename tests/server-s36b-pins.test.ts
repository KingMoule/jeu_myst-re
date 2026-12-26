// S3.6b pins (docs/design/server-s3.md "Build plan S3.6b" §3): one player on the realm host hears, walks and is sent the
// same before and after the sixteen seats. Recorded on the S3.6a host. tests/server-s36-pins.test.ts (a session frame by
// frame) stays as it is beside this file. A pin that moves is a defect of the edit: report both values, change neither.
// One decision is outside the pins: a whisper the realm says to nobody in particular (no player acting, no `to`) is
// heard by nobody from S3.6b on.
import './before-hunt'; // the pins are older than the posted hunt
import './before-kiln'; // the pins are older than Kilncraft
import './before-beasts'; // the pins are older than the beasts' revised tables
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ChatMsg } from '../src/game/game';
import { CLOCK, WICK, as, layOut, open, put, v1, viewer } from './s36-kit';
import { coarse } from './tzpin';

const root = mkdtempSync(join(tmpdir(), 'hm-s36bp-'));
beforeAll(() => void vi.useFakeTimers({ toFake: ['Date'], now: CLOCK }));
afterAll(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true, force: true });
});
// (the first page of the beast notes says where they are since: told in the old words, the camp's pin holds)
const hash = (v: unknown) => createHash('sha1').update(coarse(v).replaceAll(' Read it in the Marchbook.', '')).digest('hex').slice(0, 16);

/** S36_PRINT=1 prints the table. (near, far, walk re-pinned for the drawn capital, docs/design/town, end of wave 4: they set out from other ground;
 * the paths are as long as on v0.214.4, 6 and 347 tiles, in as many pieces. far, walk again for Bridge Gate's two
 * open leaves: the way steps round one, still 347 tiles; without them the older pins hold.)
 * walk again for the residents: the key `gs.town` is new, without it in viewer.ts the older pin holds. */
const PINS: Record<string, string> = {
  heard: 'b23d43b52bc3bd57',
  tail: '40 bf6ff3dceba9391b',
  near: '6 d144a4dd1a86e883',
  far: '347 d59eee56c6b2584c',
  walk: 'f048f81f207d77fe',
  stop: '[]',
  paths: '{"queued":0,"planned":2,"pieces":8,"deferred":0}',
};

describe('S3.6b: one player on the realm host is served as before', () => {
  it('what they hear as it is said and in the tail of a new view, a walk near and a walk far, an attack that replaces a walk', async () => {
    const dir = join(root, 'a');
    await layOut(dir, v1());
    const o = await open(dir, { pathBudgetMs: 1e9 });
    const { host } = o;
    const g = host.game;
    const got: Record<string, string> = {};
    const kinds: ChatMsg['kind'][] = ['world', 'trade', 'system', 'loot', 'me', 'event', 'party', 'guild'];
    const said = () => host.takeEvents(WICK).filter((e) => Array.isArray(e) && e[0] === 'c');

    // the realm speaks before they come, as they stand there, and they act: every kind of line
    for (const k of kinds) g.say('Realm', `before ${k}`, k, '#123456');
    await host.join(WICK);
    host.takeEvents(WICK);
    for (const k of kinds) g.say('Realm', `beside ${k}`, k);
    as(host, WICK, () => {
      for (const k of [...kinds, 'whisper' as const]) g.say('Wick', `own ${k}`, k);
      g.say('', 'Somebody bought your [Thing] for 5g.', 'trade', '#ffd700');
    });
    got.heard = hash(said());
    for (let i = 0; i < 60; i++) g.say('Realm', `line ${i}`, 'world');
    const v = viewer(host, WICK);
    const ch = (v.snap() as { ch: unknown[] }).ch;
    got.tail = `${ch.length} ${hash(ch)}`;

    // walks: the whole path of each, planned with a budget that never ends
    const at = as(host, WICK, () => ({ x: g.p.x, y: g.p.y }));
    const pathOf = () => as(host, WICK, () => g.path.slice());
    const goal = host.big.plan.hub('hollin_cross')!;
    host.walk(WICK, at.x + 6, at.y + 2);
    host.tick();
    got.near = `${pathOf().length} ${hash(pathOf())}`;
    host.walk(WICK, goal.musterX, goal.musterY);
    host.tick();
    got.far = `${pathOf().length} ${hash(pathOf())}`;
    const frames = Array.from({ length: 40 }, () => v.frame());
    got.walk = hash(frames);
    host.walk(WICK, at.x, at.y);
    host.intent(WICK, { t: 'stop' });
    host.tick();
    got.stop = JSON.stringify(pathOf());
    got.paths = JSON.stringify(host.status().paths);
    expect(o.errors).toEqual([]);
    await o.close();
    if (process.env.S36_PRINT) console.log(JSON.stringify(got, null, 2));
    expect(got).toEqual(PINS);
  }, 60_000);

  it('a camp they clear alone pays them once: the coin, the goods, the count, the lines, the dice after', async () => {
    const dir = join(root, 'b');
    await layOut(dir, v1());
    const o = await open(dir);
    const { host } = o;
    const g = host.game;
    await host.join(WICK);
    const { campRuntime, spawnCamp } = await import('../src/game/camps');
    const { realm2Anchors } = await import('../src/game/realm/content');
    for (const a of realm2Anchors(host.big.plan).filter((x) => x.kind === 'guard' || x.kind === 'lair')) {
      put(host, WICK, a.x, a.y);
      for (let i = 0; i < 10; i++) host.tick();
      if (g.world.awakeCamps!().length) break;
    }
    const c = g.world.awakeCamps!()[0];
    g.r.state = 7;
    g.s.time = 5000;
    g.monsters = g.monsters.filter((m) => m.camp !== c.i);
    campRuntime(g).live.delete(c.i);
    const members = spawnCamp(g, c).members;
    host.takeEvents(WICK);
    g.loot = [];
    for (const m of members) g.hitMonster(m, 1e9, 'p:2');
    const lines = host.takeEvents(WICK).filter((e) => Array.isArray(e) && (e[0] === 'c' || e[1] === 'toast'));
    const loot = g.loot.map((l) => [l.owner, l.gold, l.entry && (l.entry.kind === 'mat' ? [l.entry.id, l.entry.qty] : l.entry.item.name)]);
    const camps = as(host, WICK, () => g.p.stats.camps);
    const got = `${members.length} ${loot.length} ${camps} ${hash([lines, loot, g.r.state])}`;
    await o.close();
    if (process.env.S36_PRINT) console.log(got);
    expect(got).toBe('4 12 1 23362dc7935e1661');
  }, 60_000);
});
