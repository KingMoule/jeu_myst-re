// S3.6 pins (docs/design/server-s3.md "Build plan S3.6"): what one player's client is sent by the realm host, frame by
// frame, over a scripted session on the documents an S2 host wrote. Printed by the S2 host itself (one acting player whose
// world is the realm's GameState), before S3.6 gave every character an actor, a ref and a document of its own: the split
// must not show. A pin that moves is a defect of the edit, or a decision named beside it.
import './before-hunt'; // the pins are older than the posted hunt
import './before-kiln'; // the pins are older than Kilncraft
import './before-beasts'; // the pins are older than the beasts' revised tables
import './before-xpnote'; // and older than the XP in the record of a kind
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { REALM_OPEN } from '../src/data/realmclosed';
import { CLOCK, WICK, as, layOut, open, put, v1, viewer } from './s36-kit';
import { coarse } from './tzpin';

const root = mkdtempSync(join(tmpdir(), 'hm-s36p-'));
// (on the S2 host's map: the plot of S3.5b is one the pins never saw)
beforeAll(() => {
  REALM_OPEN.croft = false;
  vi.useFakeTimers({ toFake: ['Date'], now: CLOCK });
});
afterAll(() => {
  REALM_OPEN.croft = true;
  vi.useRealTimers();
  rmSync(root, { recursive: true, force: true });
});
/** The same value whatever the order its keys were written in (the client reads by key). */
const sorted = (_k: string, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
// (the first page of the beast notes says where they are since: told in the old words, `fight` holds)
const text = (v: unknown) => JSON.stringify(v, sorted).replaceAll(' Read it in the Marchbook.', '');
/** (the pins are older than the words a defeat now says: only the toast changed) */
const oldToast = (line: string) => line.replace(/"[^"]+ got the better of you\. You wake in [^"]+"/g, '"You died"');
const hash = (v: unknown) => createHash('sha1').update(oldToast(coarse(JSON.parse(text(v))))).digest('hex').slice(0, 16);

/** By part of the session: how many frames, and their hash. (Post, ruin, place, back re-pinned for the realm's towns: the
 * Trading Post stands elsewhere, so the explored mask does too, and the Contract Board posts notices. Ruin, place, fight
 * re-pinned for the verges, content.ts clearVerges: fewer haunts by the roads, so other monster ids, wanderings and rolls; with VERGE off the
 * old pins hold. Snap, post to back re-pinned for the drawn capital (docs/design/town, end of wave 4): against v0.214.4 every part has as many
 * frames as before; the nodes and haunts round the wall rolled anew, the Post stands two tiles off, and the fight is with a toad, not a boar.
 * Snap, rest, back re-pinned for the residents: `gs.town` is new; without that key in viewer.ts the old pins hold.
 * Fight, walk, back re-pinned for the waking place, 456a7b5f: the fallen wake in the nearest town they know, not always the capital; the first
 * frame that moved is the one after the fall, and there are as many frames as before.
 * Place to back re-pinned for the far lands' new creatures: the shrine stands in the Mirefen, whose haunts now hold lampmoths in the stead of
 * some toads and lurkers; as many frames as before, and nothing moved before the player went there.
 * Place to walk re-pinned for the creatures' blows: a creature with a foe says when its next blow is due (flag 4 and a time), so the page
 * can lean it back before the blow. That field is all that moved in any frame.
 * Ruin to back re-pinned for the first town's hunting grounds, realm/firsthaunts.ts: other haunts round the walls, so other monster ids and
 * rolls from there on; as many frames as before, and without `placeFirstHaunts` the old pins hold.)
 * Post to back re-pinned for the Trading Post's goal, which asks for a price looked at: a trade there notes `priced: 1` in the player's own
 * stats, and that word is all that moved in any frame.
 * Ruin to back re-pinned for the first walks, realm/firstwalks.ts: hunters and camps by the first places stand farther off, so other wanderings
 * and rolls once those chunks wake; as many frames as before, and without `settleWalks` and `calmAt` the old ruin, place and back hold. Fight
 * and walk had moved before it, with the first goals' new order.
 * Fight and back re-pinned for the record of what fell (spoils.ts) and the end of the old notes' own (beastlore.ts): `pk` holds `felled`,
 * `spoils` and `got`, `beastSeen` and the floating "New in your notes" are gone; nothing else moved in any frame.) S36_LOG=<file> writes every frame (diff two of them). */
const PINS: Record<string, string> = {
  snap: '1 4a04cc5166a28ec0',
  rest: '20 ddf66e8b875bf9fb',
  post: '95 8b67a83f9d66d07b',
  ruin: '84 5d3a68bd2ca8443f', // (Q11c: a searched ruin says "New finds in 23h."; the one frame that moved)
  place: '84 af9460971dd22509',
  fight: '183 628c6c7aefc70404',
  walk: '61 d3be8f422484f6b0',
  back: '41 70f173b7e70c6091',
};

describe('S3.6: one player on the realm host sees what the S2 host showed', () => {
  it('a session on the S2 documents: the post, a ruin, a place, a fight, a restart', async () => {
    const dir = join(root, 'a');
    // (without the adventurer's search in the ruins: on the realm, S3.3, it no longer closes a ruin to a player)
    const docs = v1();
    delete docs.state.world.ruins.by;
    delete docs.state.world.ruins.d.B_ruin_1;
    await layOut(dir, docs);
    const got: Record<string, string> = {};
    const log: string[] = [];
    let part: unknown[] = [];
    const cut = (name: string) => {
      got[name] = `${part.length} ${hash(part)}`;
      for (const f of part) log.push(`${name} ${text(f)}`);
      part = [];
    };
    let o = await open(dir);
    let { host } = o;
    const P = WICK;
    await host.join(P);
    let v = viewer(host, P);
    host.takeEvents(P);
    part.push(v.snap());
    cut('snap');
    const run = (n: number) => {
      for (let i = 0; i < n; i++) part.push(v.frame());
    };
    const op = (name: string, args: unknown[]) => {
      part.push([name, host.op(P, name, args)]);
      v.touch();
      run(6);
    };
    run(20);
    cut('rest');

    const market = host.world.stations.find((s) => s.id === 'market')!;
    put(host, P, market.x, market.y);
    run(4);
    op('marketSell', ['log_ash', 7, 10]);
    op('marketBuy', ['hide', 3, 5]);
    op('claimMailbox', []);
    const mine = JSON.parse(JSON.stringify(host.game.s.market.orders)) as { id: number; owner: string }[];
    for (const x of mine) op('cancelMyOrder', [x.id]);
    op('delistMine', [host.game.s.market.listings[0].id]);
    op('listGear', [10, 99]);
    op('partyLeave', []);
    op('guildDonate', [5]);
    cut('post');

    const around = (kind: 'ruins' | 'places', id: string) => {
      const list = host.world[kind] as { x: number; y: number; key?: string; id?: string }[];
      return list.find((s) => (s.key ?? s.id) === id);
    };
    /** Wick is put near a site of the plan until its chunk is awake, then clicks it. */
    const visit = (kind: 'ruins' | 'places', id: string, at: { x: number; y: number }) => {
      put(host, P, at.x, at.y);
      run(20);
      const s = around(kind, id)!;
      const t = host.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
      put(host, P, t[0], t[1]);
      run(2);
      part.push(['use', host.intent(P, { t: 'use', x: s.x, y: s.y })]);
      run(30);
      part.push(['again', host.intent(P, { t: 'use', x: s.x, y: s.y })]);
      run(30);
    };
    const { realm2Anchors } = await import('../src/game/realm/content');
    const anchors = realm2Anchors(host.big.plan);
    const ruin = anchors.find((a) => a.id === 'A_ruin_1')!;
    visit('ruins', 'A_ruin_1', ruin);
    cut('ruin');
    const look = anchors.find((a) => a.id === 'mf_shrine')!;
    visit('places', 'mf_shrine', look);
    cut('place');

    // a fight: beside the nearest monster outside the hub, until it falls
    for (let k = 0; k < 3; k++) {
      const m = as(host, P, (g) => g.monsters.filter((x) => !x.dead && !x.elite).sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y) || a.id - b.id)[0]);
      if (!m) break;
      part.push(['atk', host.intent(P, { t: 'atk', id: m.id }), m.def.id]);
      run(60);
    }
    cut('fight');
    part.push(['walk', host.walk(P, look.x + 20, look.y + 6)]);
    run(60);
    cut('walk');

    // out, the realm stopped and started, and in again
    await host.leave(P);
    for (let i = 0; i < 20; i++) host.tick();
    await o.close();
    o = await open(dir);
    host = o.host;
    await host.join(P);
    v = viewer(host, P);
    host.takeEvents(P);
    part.push(v.snap());
    run(40);
    cut('back');
    expect(o.errors).toEqual([]);
    await o.close();
    if (process.env.S36_LOG) (await import('node:fs')).writeFileSync(process.env.S36_LOG, log.join('\n') + '\n');
    if (process.env.S36_PRINT) console.log(JSON.stringify(got, null, 2));
    expect(got).toEqual(PINS);
  }, 120_000);
});
