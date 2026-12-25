// S3.3: the solo save never changes (docs/design/server-s3.md "Build plan S3.3" §1). The v1 fixture (a real save) is
// loaded, played through the S3.3a systems (a ruin searched, the full moon's boon in a ring, Sallowmere found, a minute
// of play, the next realm day's search) and saved; the bytes are pinned by the sha1 main printed before S3.3 (v0.198.0).
// A change here means a solo save is written differently: the plan's invariant is broken (never re-pin to make it pass).
import './before-works2'; // the pins are older than the season's work
import './before-book'; // the pins are older than the item book
import './before-ml3'; // the pins are older than ML3 slice 2
import './before-t4'; // and older than Bounties 4 and Chat 8
import './before-beasts'; // and older than the beasts' revised tables
import './before-walks'; // the pins are older than the first walks (haunts that changed places, a goal)
import './before-bossfix'; // the pins are older than the bosses that no longer hide
import { oldGold } from './before-names'; // and than sums of gold said in every digit
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, saveJson, unpackSave } from '../src/game/save';
import { RUIN_DAY, isFullMoonNight, moonTick, searchRuin } from '../src/game/ruins';
import { ruinWalkRuntime } from '../src/game/ruinwalks';
import { outpostTick } from '../src/game/outpost';
import { DAY_CYCLE_MS } from '../src/render/daylight';

const FIXED = 1797000000000;
const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const load = () => migrate(JSON.parse(unpackSave(packed)));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

/** The first full-moon night at or after FIXED (its Night part). */
function moonNight(): number {
  let day = FIXED - (FIXED % DAY_CYCLE_MS);
  while (!isFullMoonNight(day + 0.8 * DAY_CYCLE_MS)) day += DAY_CYCLE_MS;
  return day + 0.8 * DAY_CYCLE_MS;
}

/** The scripted solo session: every S3.3a system touched once by the save's own player. */
function play(): Game {
  const g = new Game(load(), 3301);
  const moon = moonNight();
  g.wallClock = () => moon;
  ruinWalkRuntime(g).clock = () => moon;
  const ruin = g.world.ruins[0];
  g.p.x = ruin.x + 0.5;
  g.p.y = ruin.y + 0.5;
  searchRuin(g, 0);
  const ring = g.world.rings[0];
  g.p.x = ring.x + 0.5;
  g.p.y = ring.y + 0.5;
  moonTick(g, moon, true);
  const o = g.world.outpost!;
  g.p.x = o.fx + 0.5;
  g.p.y = o.fy + 1.5;
  outpostTick(g, true);
  for (let i = 0; i < 600; i++) g.update(0.1);
  g.s.time += RUIN_DAY;
  g.p.x = ruin.x + 0.5;
  g.p.y = ruin.y + 0.5;
  g.p.hp = Math.max(1, g.p.hp);
  searchRuin(g, 0);
  for (let i = 0; i < 100; i++) g.update(0.1);
  return g;
}

/** The bytes, but for the credit an older character gets once for the goods in their bags (spoils.ts, `adoptGoods`): newer than the pins. */
function bytes(g: Game): string {
  expect(g.s.player.got).toEqual({ food_minnow: 1 });
  delete g.s.player.got;
  return oldGold(saveJson(g.s));
}

let rnd = 12345;
beforeAll(() => {
  vi.useFakeTimers({ now: FIXED, toFake: ['Date'] });
  vi.spyOn(Math, 'random').mockImplementation(() => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x80000000));
});
afterAll(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('S3.3 the solo save keeps its bytes', () => {
  it('the v1 fixture loads into a Game and saves to the same bytes as main', () => {
    rnd = 12345;
    const g = new Game(load(), 3301);
    expect(sha1(bytes(g))).toBe(GOLD_LOAD);
  });

  it('a scripted session over ruins, the moon, the outpost and a minute of play saves to the same bytes as main', () => {
    rnd = 12345;
    const g = play();
    expect(g.s.ruins?.n).toBe(2);
    expect(g.s.outpost?.found).toContain(g.world.outpost!.id);
    expect(sha1(oldGold(bytes(g)))).toBe(GOLD_PLAY);
  });

  it('the save has no new top-level key and no actor field', () => {
    rnd = 12345;
    const keys = Object.keys(JSON.parse(saveJson(play().s))).sort();
    expect(keys).toEqual(KEYS);
  });
});

// pinned on main, before any S3.3 change: GOLD_LOAD at v0.198.0 (e99d07b); GOLD_PLAY and KEYS again at v0.205.1
// (d992838), by running this same file on main: the session now writes `bounties` (Q7, v0.199.0)
const GOLD_LOAD = 'bd9333c8d1aff9d69d49b0d6f6ed816abf2ceb91';
const GOLD_PLAY = '05e9371f1cb72f41965b66eced14e414f9b7094a';
const KEYS = ["agentCounter","agents","bounties","camps","chronicle","contracts","corners","favor","granary","guilds","history","idSeq","ledger","market","matKeys","nextAgentAt","outpost","places","player","rift","rivalry","ruins","savedAt","season","seed","settings","tele","time","version","worldBoss"];
