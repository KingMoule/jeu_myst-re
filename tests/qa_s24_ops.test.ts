// QA gate for S2.4 (docs/design/s24-ops.md): the homestead, guild and party ops on a real RealmHost (no sockets):
// hostile arguments never throw nor change state, a burst of the same op answers once done then refused, the seat is
// freed on leave and on a quick rejoin, the social mirror stays small and holds nothing of another player.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RealmHost } from '../server/realm';
import { openStorage } from '../server/storage';
import { OPS, type OpName } from '../src/game/ops';
import { applySocial, socialOf } from '../src/game/socialview';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { PartyApi } from '../src/ui/partyapi';
import { oneActs } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-qa-s24-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const S24: OpName[] = (Object.keys(OPS) as OpName[]).filter((k) => /^(home|guild|party)/.test(k));
const HOSTILE: unknown[] = ['constructor', '__proto__', 'toString', 'hasOwnProperty', -1, -1e9, 1e12, NaN, Infinity, 1.5, '5', null, true, {}, [], 'x'.repeat(200)];

describe('QA S2.4: the new ops on the realm host', () => {
  let host: RealmHost;
  const errors: unknown[] = [];

  beforeAll(async () => {
    const storage = await openStorage({ dataDir: join(root, 'data'), saveVersionsKeep: 2 });
    host = oneActs(await RealmHost.open({ storage, log: () => {}, warm: 'none', loop: false, onError: (e) => errors.push(e) }));
    host.game.wallClock = () => 1_800_000_000_000;
    await host.join('qa1', 'Qatester');
  }, 120_000);
  afterAll(async () => {
    await host?.close?.();
  });

  it('hostile arguments on every home/guild/party op: no throw, no state change, never done', () => {
    const g = host.game;
    const before = JSON.stringify({ p: g.p, h: g.s.homestead ?? null, gu: g.s.guilds ?? null, party: g.sim.parties.playerParty?.id ?? null });
    let n = 0;
    for (const op of S24) {
      const k = OPS[op].args.length;
      const shapes: unknown[][] = [[], ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], 'notarray' as never, null as never];
      for (const v of HOSTILE) shapes.push(Array.from({ length: Math.max(1, k) }, () => v));
      for (const a of shapes) {
        const r = host.op('qa1', op, a);
        n++;
        // a no-arg op takes anything as nothing: it may run, but on this seat nothing it does may succeed
        // (partyDecline always answers ok, as PartyApi.decline did before S2.4)
        if (op === 'partyDecline') continue;
        expect(r.err, `${op} ${JSON.stringify(a)}`).not.toBeNull();
      }
    }
    expect(n).toBeGreaterThan(400);
    expect(errors).toEqual([]);
    const after = JSON.stringify({ p: g.p, h: g.s.homestead ?? null, gu: g.s.guilds ?? null, party: g.sim.parties.playerParty?.id ?? null });
    expect(after).toBe(before);
  });

  it('the mat kind refuses prototype names; party refs that are no adventurer answer none', () => {
    for (const id of ['constructor', '__proto__', 'valueOf'])
      expect(host.op('qa1', 'homeTake', [id, 1]).err).toBe('bad');
    for (const id of ['__proto__', 'constructor', 'player', 'nobody']) {
      const r = host.op('qa1', 'partyInvite', [id]);
      expect(r.err).toBe('refused');
      expect(typeof r.msg).toBe('string');
    }
  });

  it('a burst of partyAccept: one done, the rest refused with the game words; the mirror shows the party; leave/rejoin frees the seat', async () => {
    const g = host.game;
    const P = g.sim.parties;
    const mates = [g.sim.addAgent(20), g.sim.addAgent(22)];
    for (const a of mates) {
      g.sim.setOnline(a, true);
      a.x = g.p.x + 1;
      a.y = g.p.y + 1;
      a.toggleAt = g.now + 99999;
      a.task = { kind: 'fight', until: g.now + 9999 };
    }
    const p = P.form(mates)!;
    expect(p).toBeTruthy();
    P.sendInvite(p);
    const answers = [0, 1, 2, 3].map(() => host.op('qa1', 'partyAccept', []));
    expect(answers.filter((r) => r.err === null).length).toBe(1);
    for (const r of answers.slice(1)) expect(r).toMatchObject({ err: 'refused', msg: 'That group has moved on.' });
    expect(P.playerParty?.members).toContain('p:1');

    // the social mirror: small, the partymates' health, nothing of another player
    const m = host.mirrorState('qa1') as { social: { party: { members: { ref: string }[] } }; guilds: unknown };
    const sz = JSON.stringify(m.social).length;
    expect(sz).toBeLessThan(2000);
    expect(m.social.party.members.map((x) => x.ref).sort()).toEqual(p.members.map((r) => (r === 'p:1' ? 'player' : r)).sort());

    // a client game takes it, then a malformed one does not crash the party api
    const cg = new Game(newGame('Client', 7), 7);
    applySocial(cg, m.social);
    const api = new PartyApi(cg);
    expect(api.view()?.members.length).toBe(p.members.length);
    for (const bad of [5, 'x', [], { party: null }, { invite: null }, {}]) {
      applySocial(cg, bad);
      expect(() => (api.view(), api.invite(), api.comp(), cg.sim.guilds.nameOf('a_zzz'))).not.toThrow();
    }
    expect(socialOf(cg)).toBeTruthy();

    // a quick reconnect (join while the leave is saving) is the same character; the leave ended their part in the party
    // (S3.6a: a leave is whole at once; S3.6b's grace keeps the seat through a dropped line)
    const leaving = host.leave('qa1');
    await host.join('qa1');
    await leaving;
    expect(host.player).toBe('qa1');
    expect(P.playerParty).toBeNull();
    await host.leave('qa1');
    expect(host.player).toBeNull();
    expect(P.playerParty).toBeNull();
    expect(P.invite).toBeNull();
    expect(host.op('qa1', 'partyLeave', [])).toEqual({ err: 'not_in' });
    // the next player in the seat inherits nothing
    await host.join('qa2', 'Second');
    const s2 = (host.mirrorState('qa2') as { social: { party: unknown; invite: unknown } }).social;
    expect(s2.party).toBeNull();
    expect(s2.invite).toBeNull();
    for (let i = 0; i < 40; i++) host.tick();
    expect(errors).toEqual([]);
    await host.leave('qa2');
  }, 120_000);

  it('the mirror social key in a fighting party over 60 s: bytes per second', async () => {
    await host.join('qa3', 'Thirdone');
    const g = host.game;
    const P = g.sim.parties;
    const mates = [g.sim.addAgent(25), g.sim.addAgent(25), g.sim.addAgent(25)];
    for (const a of mates) {
      g.sim.setOnline(a, true);
      a.x = g.p.x + 1;
      a.y = g.p.y + 1;
      a.toggleAt = g.now + 99999;
    }
    const p = P.form(mates)!;
    P.sendInvite(p);
    expect(host.op('qa3', 'partyAccept', []).err).toBeNull();
    let last = '';
    let bytes = 0;
    let sends = 0;
    let gbytes = 0;
    let glast = '';
    const hz = 20;
    for (let s = 0; s < 60; s++) {
      for (let t = 0; t < hz; t++) host.tick();
      const m = host.mirrorState('qa3');
      const j = JSON.stringify(m.social);
      if (j !== last) (bytes += j.length), sends++, (last = j);
      const gj = JSON.stringify(m.guilds);
      if (gj !== glast) (gbytes += gj.length), (glast = gj);
    }
    // eslint-disable-next-line no-console
    console.log(`QA S2.4 mirror: social ${sends} sends / 60 s, ${bytes} B (${Math.round(bytes / 60)} B/s); guilds ${gbytes} B in 60 s`);
    expect(bytes / 60).toBeLessThan(1500);
    expect(errors).toEqual([]);
    await host.leave('qa3');
  }, 120_000);
});
