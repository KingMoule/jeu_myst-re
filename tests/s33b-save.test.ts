// S3.3b: solo play over the places never changes (docs/design/server-s3.md "Build plan S3.3b" §1). The v1 fixture (a
// real save) is loaded and played through every rule this ticket touches: each kind of place over four realm days,
// omens (a rift, a colossus; helped, read, left unread, reloaded), Old Rootgrubber (warned, asleep again, taken by an
// adventurer, beaten), the offline stones; then three live minutes of adventurers' visits. Pinned by the sha1 printed
// before the first S3.3b edit (S3.3a on main v0.205.1): what the script saved in `places` and everything said, toasted
// and emitted to the player (always checked); the whole save and every line after the live minutes (S33B_LIVE=1 only:
// any later ticket that touches the sim moves it). A failure on this branch means solo changed: never re-pin to pass.
// (Later, when another ticket rewrites goals, loot or a place's words on purpose: re-pin SCRIPT from main's output.)
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PLACES } from '../src/data/places';
import { Game } from '../src/game/game';
import { cairnStones, placeOmen, placeSite, placeStage, placesCoarse, placesRuntime, placesTick, rootgrubber, usePlace, SLEEP_RANGE } from '../src/game/places';
import { RUIN_DAY } from '../src/game/ruins';
import { migrate, saveJson, unpackSave } from '../src/game/save';
import { spawnWorldBoss } from '../src/game/worldboss';
import type { PlaceSite } from '../src/game/world';
import { oldLand } from './before-names';

// his weapon was uncommon or better when the pin was recorded (rare since): told with the old floor, the pin still holds
vi.mock('../src/data/places', async (old) => ({ ...(await old<typeof import('../src/data/places')>()), ROOTGRUBBER_RARITY: 1 }));

const FIXED = 1797000000000;
const packed: string = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'save-v1-quests.json'), 'utf8'));
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

/** A Game on `s` whose every line, toast and `places` event goes to `log`. */
function start(s: Game['s'], log: string[]): Game {
  const g = new Game(s, 3311);
  g.wallClock = () => FIXED;
  g.invuln = 1e9;
  g.on('chat', (m: { from: string; text: string }) => log.push(`${m.from}|${m.text}`));
  g.on('toast', (t: string) => log.push(`!${t}`));
  g.on('places', () => log.push('*'));
  return g;
}

function standBy(g: Game, s: PlaceSite) {
  const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
  g.action = null;
  g.p.hp = g.stats.maxHp;
}

function openRift(g: Game, s: PlaceSite) {
  const R = g.s.rift;
  R.active = true;
  R.x = s.x + 5;
  R.y = s.y + 3;
  R.zone = g.world.zoneAt(R.x, R.y);
  R.bossName = 'The Hollow Mother';
  R.closesAt = g.now + 480;
  R.contrib = {};
}

/** The scripted solo session. */
function play(log: string[]): Game {
  let g = start(migrate(JSON.parse(unpackSave(packed))), log);
  const use = (id: string) => {
    const s = placeSite(g, id)!;
    standBy(g, s);
    const did = usePlace(g, s);
    log.push(`${id}=${did}`);
    return did;
  };
  const tick = (seconds = 0) => {
    g.s.time += seconds;
    placesTick(g, true);
  };
  // every place, over four realm days
  for (let day = 0; day < 4; day++) {
    for (const [id, qty] of [['log_ash', 6], ['cinder', 1], ['hide', 2], ['herb_mirewort', 4], ['log_pine', 3 * (day % 2)]] as const) if (qty) g.giveMat('player', id, qty);
    for (const def of PLACES) {
      if (def.id === 'gw_den' || def.kind === 'pool' || !placeSite(g, def.id)) continue; // (the pool is newer than the pin)
      use(def.id);
      if (def.kind === 'beacon' || day === 0) use(def.id);
      tick();
    }
    g.s.time += RUIN_DAY;
  }
  // omens: a rift by the beacon (helped, read), a colossus by the harp (beaten without help, left unread)
  const beacon = placeSite(g, 'ar_beacon')!;
  const seer = g.s.agents[0];
  seer.online = true;
  seer.hp = Math.max(1, seer.hp);
  seer.x = beacon.x + 3.5;
  seer.y = beacon.y + 0.5;
  openRift(g, beacon);
  tick(2);
  g.p.stats.rifts++;
  g.s.rift.active = false;
  tick(2);
  use('ar_beacon');
  tick(2);
  const harp = placeSite(g, 'ww_harp')!;
  const boss = spawnWorldBoss(g, Math.floor(g.now / 3000) + 1, g.now + 900);
  boss.x = harp.x + 4;
  boss.y = harp.y + 0.5;
  tick(2);
  // reloaded while it is abroad: the omen goes on, then passes
  g = start(migrate(JSON.parse(saveJson(g.s))), log);
  log.push(`live ${placeOmen(g, 'ww_harp')?.kind}`);
  tick(2);
  // Old Rootgrubber: warned, woken, asleep again; taken by an adventurer; beaten
  const den = placeSite(g, 'gw_den')!;
  g.p.xp.combat = 0;
  use('gw_den');
  use('gw_den');
  g.p.x = den.x + SLEEP_RANGE + 2;
  tick(2);
  g.p.xp.combat = 9000;
  g.recalc();
  use('gw_den');
  g.hitMonster(rootgrubber(g)!, 1e6, g.s.agents[1].id);
  use('gw_den');
  g.hitMonster(rootgrubber(g)!, 1e6, 'player');
  use('gw_den');
  placesCoarse(g, 3700); // stones laid offline
  return g;
}

/** Three live minutes: adventurers' visits near and far, a rift that opens by the cairn while they walk. */
function live(g: Game, log: string[]) {
  const rt = placesRuntime(g);
  openRift(g, placeSite(g, 'gw_cairn')!);
  for (let i = 0; i < 1800; i++) {
    if (i % 300 === 0) rt.nextVisitAt = rt.nextWildAt = 0;
    g.update(0.1);
  }
  log.push(`visits ${rt.visits} ${rt.wildVisits}`);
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

describe('S3.3b solo places keep their bytes', () => {
  it('a scripted session over every place, omens and Old Rootgrubber, then live visits: the same save and the same lines as before', () => {
    rnd = 12345;
    const log: string[] = [];
    const g = play(log);
    // the script really went through it all
    expect(placeStage(g, 'ar_beacon')).toBe(3);
    expect(placeStage(g, 'mf_shrine')).toBe(3);
    expect(placeStage(g, 'ww_harp')).toBe(3);
    expect(placeStage(g, 'mf_lantern')).toBe(3);
    expect(cairnStones(g)).toBeGreaterThan(8);
    expect(g.s.places?.found).toContain('gw_den');
    expect(g.s.places?.om?.length).toBeGreaterThan(0);
    for (const s of ['ar_beacon=omen', 'live boss', 'gw_den=warn', 'gw_den=wake', 'gw_den=done']) expect(log).toContain(s);
    // (v0.228.1: the great boar's sure weapon goes into the bags, and his toast says so. Told in the old words, the pin
    // holds as recorded: nothing else moved.)
    const now = /^!Old Rootgrubber is down! It had (\w+) gear under it: yours now\.$/;
    expect(log.filter((l) => now.test(l))).toHaveLength(1);
    // (and the goal "Breaking It In", new since, is paid on the way to them)
    const steel = /Breaking It In/;
    expect(log.filter((l) => steel.test(l))).toHaveLength(2); // (its toast and its line)
    const then = log.filter((l) => !steel.test(l)).map((l) => oldLand(l).replace(now, '!Old Rootgrubber is down! It drops $1 gear.'));
    expect(sha1(JSON.stringify([g.s.places, g.p.tonics, then]))).toBe(SCRIPT);
    if (!process.env.S33B_LIVE) return;
    live(g, log);
    expect([sha1(saveJson(g.s)), sha1(log.join('\n'))]).toEqual(LIVE);
  }, 60000);
});

// pinned before the first S3.3b edit (fed28a9)
const SCRIPT = 'fae85ef2289cfd347f22381348ba6c81096a61d9';
const LIVE = ['9a8c18f18b20a24279b206b923737db6920746fd', '2fca82f01b59ce99c3f104afc482b115bdfb474e'];
