// The season's marks owed to a player who was gone (WorksSave.owed, in the realm's document) and what they were paid (in their
// own): a server killed at any step of the save that follows pays them once. server/realm.ts `writeAll`, `unpack`.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mine } from '../src/game/actor';
import { seasonWorkTick } from '../src/game/seasonwork';
import { WICK, as, doc, open, type Opened } from './s36-kit';

const PLAYER = doc(`players/${WICK}`);
/** Plays it with the server killed as `step` of writing `name` is reached; the marks Wick has at the end, and what is still owed. */
async function killed(step: string, name: string): Promise<{ hit: number; marks: number; owed: unknown }> {
  const dir = mkdtempSync(join(tmpdir(), 'hm-owed-'));
  let armed = false, hit = 0;
  const failAt = (s: string, n: string) => {
    if (!armed || (!hit && (s !== step || n !== name))) return;
    hit++;
    // (from then on nothing more reaches the disk: the process is gone)
    throw new Error('killed');
  };
  const tick = (o: Opened) => seasonWorkTick(o.host.game, false);
  const wick = (o: Opened) => as(o.host, WICK, (g) => mine(g).works?.own?.marks ?? 0);
  try {
    let o = await open(dir, {}, { failAt });
    await o.host.join(WICK, 'Wick');
    tick(o);
    const g = o.host.game, ref = as(o.host, WICK, (x) => x.actor.ref);
    await o.host.leave(WICK);
    g.s.works!.owed = [[ref, g.s.works!.season!.idx, 40]];
    await o.host.save('test');
    await o.host.join(WICK, 'Wick');
    tick(o);
    expect([wick(o), g.s.works!.owed]).toEqual([40, undefined]);
    armed = true;
    await o.host.save('test').catch(() => {});
    await o.storage.close();
    armed = false;
    o = await open(dir);
    await o.host.join(WICK, 'Wick');
    tick(o);
    const out = { hit, marks: wick(o), owed: o.host.game.s.works!.owed };
    await o.close();
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('owed marks and a server killed while it saves', () => {
  for (const [step, name] of [['temp-written', doc('state')], ['version-copied', doc('state')], ['renamed', doc('state')], ['temp-written', PLAYER], ['renamed', PLAYER]] as const)
    it(`${step} ${name.split('/').slice(2).join('/')}: paid once`, async () => {
      const r = await killed(step, name);
      expect(r.hit).toBeGreaterThan(0);
      expect([r.marks, r.owed]).toEqual([40, undefined]);
    }, 60_000);
});
