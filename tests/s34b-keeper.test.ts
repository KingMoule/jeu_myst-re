// S3.4b: the board in realm phases with a keeper (docs/design/server-s3.md "Build plan S3.4b" §1). Worked example:
// tests/s34b-board.test.ts, first test; the stray collector: tests/s34-keeper.test.ts.
import { describe, expect, it } from 'vitest';
import { KEEPER_REF, SOLO_REF } from '../src/game/actor';
import { postAftermath } from '../src/game/aftermath';
import { PATRONS } from '../src/game/contracts';
import type { Game } from '../src/game/game';
import { GATHER_ATTEND_REP, SPONSOR_REP } from '../src/game/gatherings';
import { postRoleNeed } from '../src/game/needs';
import { as, heard, withKeeper } from './s33b-kit';
import { drift, inRealm, leave, rejoin } from './s34-kit';
import { gather, goTo, pin, request, sponsor, standing } from './s34b-kit';

const honoured = Object.fromEntries(PATRONS.map((p) => [p.id, 400]));

/** A stack that runs through the board's code. */
const BOARD_CODE = /game[\\/](contracts|needs|gatherings|aftermath|mail)\.ts/;

/** `fn` with every stray read from the board's five files collected (whole stacks, as tests/s34-keeper.test.ts does). */
function watch(g: Game, fn: () => void): string[] {
  const bad: string[] = [];
  g.onStray = () => {
    const st = new Error().stack ?? '';
    if (BOARD_CODE.test(st)) bad.push(st);
  };
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 60;
  try {
    fn();
    return bad;
  } finally {
    Error.stackTraceLimit = limit;
    g.onStray = null;
  }
}

function longRun() {
  const s = withKeeper();
  const { g, a, b } = s;
  standing(a, honoured);
  standing(b, honoured);
  const G = gather(g, 'pell');
  G.ends = g.now + 80;
  goTo(g, a, G);
  goTo(g, b, G);
  g.s.contracts.open = [];
  const asked = request(g);
  const [w, v, x] = g.s.agents;
  const need = pin(g, w);
  const roles = [
    { by: a, poster: v },
    { by: b, poster: x },
  ].map(({ by, poster }) => {
    poster.gold = 5000;
    return as(g, by, () => postRoleNeed(g, poster, 'q', 'hide', 4, 'the drums'))!;
  });
  const said = heard(g);
  g.s.contracts.aftermathAt = 0;
  let order!: ReturnType<typeof postAftermath>;
  let d0 = 0;
  const bad = watch(g, () => {
    order = inRealm(g, () => postAftermath(g, 'boss', 1, 'the Colossus'));
    d0 = drift(g);
    for (let i = 0; i < 1200; i++) g.update(0.1);
  });
  return { ...s, G, asked, need, roles, order, said, d0, bad };
}

/** The 1200 updates of the first two tests, played once. */
let shared: ReturnType<typeof longRun> | undefined;
const theRun = () => (shared ??= longRun());

describe('S3.4b with a keeper', () => {
  it('two minutes of realm time (1,200 updates of 0.1 s) with a keeper, two Honoured players at an open gathering that ends on the way, a request, an adventurer\'s need, a role need of each player and an aftermath order: zero strays from contracts.ts, needs.ts, gatherings.ts, aftermath.ts or mail.ts', () => {
    const { g, a, b, G, asked, need, roles, order, bad } = theRun();
    // the staging held: every notice was pinned, and the gathering ran out during the updates
    expect(asked).toMatchObject({ patron: 'the Quartermaster', mat: 'hide' });
    expect(need.id).toBeGreaterThan(0);
    expect(order).toMatchObject({ from: 'boss' });
    expect(G.done).toBe(true);
    expect(g.now).toBeGreaterThan(G.ends);
    // each player's role need still hangs after the needs' ticks
    expect(roles.map((n) => n.to ?? SOLO_REF)).toEqual([a.ref, b.ref]);
    for (const n of roles) expect(g.s.contracts.needs!.open).toContain(n);
    // the hook did run (the keeper's realm phases do read the acting player elsewhere), and none came from the board
    expect(g.strayP).toBeGreaterThan(0);
    expect(bad[0] ?? '').toBe('');
    expect(bad).toEqual([]);
  }, 120000);

  it('the same run: both players are in came and have the attendance standing, the keeper\'s own mine has no contracts key, no notice or log entry names "~keeper", and coin drift is 0', () => {
    const { g, a, b, k, G, said, d0 } = theRun();
    expect(G.came.filter((id) => id === a.ref || id === b.ref).sort()).toEqual([a.ref, b.ref].sort());
    for (const x of [a, b]) expect(x.mine.contracts!.rep!.pell).toBe(honoured.pell + GATHER_ATTEND_REP);
    expect(k.mine).not.toHaveProperty('contracts');
    // (the board's document holds the requests, gear orders, needs and their log, the gathering and its log)
    expect(g.s.contracts.gatherLog![0]).toMatchObject({ patron: 'pell', you: true, who: [b.ref] });
    expect(JSON.stringify(g.s.contracts)).not.toContain(KEEPER_REF);
    expect(said.length).toBeGreaterThan(0);
    expect(said.filter((l) => l.text.includes(KEEPER_REF))).toEqual([]);
    expect(Math.abs(drift(g) - d0)).toBeLessThan(1e-6);
  }, 120000);

  it('b leaves in the middle of a gathering they sponsored and rejoins after it, all in the same kind of run: paid their thanks once, zero strays from the five files', () => {
    const { g, a, b } = withKeeper();
    const G = sponsor(g, b, 'ressa');
    G.ends = g.now + 40;
    goTo(g, a, G);
    goTo(g, b, G);
    const said = heard(g);
    let actor = b;
    let gone: ReturnType<typeof leave> | undefined;
    let atLeave = 0;
    let doneAtLeave: boolean | undefined;
    let cameAtLeave: string[] = [];
    let held: Record<string, number> | undefined;
    const bad = watch(g, () => {
      for (let i = 0; i < 900; i++) {
        if (i === 200) {
          doneAtLeave = !!G.done;
          cameAtLeave = [...G.came];
          atLeave = b.mine.contracts!.rep!.ressa;
          gone = leave(g, b);
        }
        if (i === 600) {
          held = { ...g.s.market.away?.[b.ref]?.rep };
          actor = rejoin(g, gone!);
          actor.rt.invuln = 1e9;
        }
        g.update(0.1);
      }
    });
    // they left in the middle of it (there already, and it not over), and it ended while they were away
    expect(doneAtLeave).toBe(false);
    expect(cameAtLeave).toContain(b.ref);
    expect(G.done).toBe(true);
    // the sponsor's thanks: the base and one per other guest (far under the cap on guests here)
    expect([...G.came].sort()).toEqual([a.ref, b.ref].sort());
    const pts = SPONSOR_REP + G.came.filter((id) => id !== b.ref).length;
    expect(held).toEqual({ ressa: pts });
    expect(actor).not.toBe(b);
    expect(actor.mine.contracts!.rep!.ressa).toBe(atLeave + pts);
    expect(said.filter((l) => l.text.includes(`(+${pts} standing)`)).map((l) => l.ref)).toEqual([b.ref]);
    expect(g.s.market.away).toBeUndefined();
    expect(g.strayP).toBeGreaterThan(0);
    expect(bad[0] ?? '').toBe('');
    expect(bad).toEqual([]);
  }, 120000);
});
