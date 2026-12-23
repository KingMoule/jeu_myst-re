// A click on a resident who is walking (docs/design/town/ui.md §2): the player goes after them until their card opens.
import { expect, it } from 'vitest';
import { TOWN_BODIES } from '../src/data/townsfolk';
import { clickAt, type ClickUi } from '../src/game/townpick';
import { DAWN_AT, DUSK_AT } from '../src/game/realm/townsfolk';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { townOpts } from '../src/render/hover';
import { peopled } from './r2live-kit';

it('every click on a walking resident opens their card within ten seconds, wherever they are going', () => {
  const g = peopled(3);
  const t = g.world.towns![0];
  for (const a of g.s.agents) a.online = false;
  let wall = 0;
  g.wallClock = () => wall;
  const met: string[] = [];
  g.on('resident', (seat: unknown) => met.push(String(seat)));
  const ui: ClickUi = { post: () => true, profile: () => {} };
  const missed: string[] = [];
  let clicks = 0;
  let doors = 0;
  let farthest = 0;
  for (const at of [DAWN_AT, DUSK_AT])
    for (const { seat, body } of TOWN_BODIES)
      for (let k = 1; k <= 32; k++) {
        const start = at * DAY_CYCLE_MS + k * 1500;
        wall = start;
        const from = g.residentAt(body.key);
        if (!from) continue;
        const { x, y } = from;
        wall = start + 200;
        const next = g.residentAt(body.key);
        if (!next || Math.hypot(next.x - x, next.y - y) < 0.1) continue;
        wall = start;
        g.monsters.length = 0;
        const tile = g.world.approachTile(Math.floor(x) + 5, Math.floor(y) + 4, x, y);
        // (not from beyond the wall: the way round is a long one)
        if (!tile || (g.world.findPath(tile[0], tile[1], Math.floor(x), Math.floor(y))?.length ?? 99) > 14) continue;
        [g.p.x, g.p.y] = [tile[0] + 0.5, tile[1] + 0.5];
        g.path = [];
        g.action = null;
        met.length = 0;
        clickAt(g, x, y - 0.5, townOpts(g, true), ui);
        const act = g.action as { type: string } | null;
        clicks++;
        for (let n = 0; n < 200 && !met.length; n++) {
          wall += 50;
          g.update(0.05);
          g.monsters.length = 0;
        }
        // (crossing a doorway: the door has the click, always)
        if (act?.type === 'station') {
          doors++;
          continue;
        }
        const now = g.residentAt(body.key);
        if (met[0] !== seat) missed.push(`${body.key} ${at} k${k} ${act?.type} from ${(x - t.x).toFixed(1)},${(y - t.y).toFixed(1)} me ${(g.p.x - t.x).toFixed(1)},${(g.p.y - t.y).toFixed(1)} them ${now ? (now.x - t.x).toFixed(1) + ',' + (now.y - t.y).toFixed(1) : 'home'} act ${(g.action as { type: string } | null)?.type} path ${g.path.length}`);
        // one walks along with them: the card has them near until they stand, and so does one then
        let far = 0;
        for (let n = 0; n < 1200 && g.residentAt(body.key)?.moving; n++) {
          wall += 50;
          g.update(0.05);
          g.monsters.length = 0;
          const w = g.residentAt(body.key);
          if (w) far = Math.max(far, Math.hypot(w.x - g.p.x, w.y - g.p.y));
        }
        farthest = Math.max(farthest, far);
        for (let n = 0; n < 20; n++) g.update(0.05);
        expect(g.action, `${body.key} k${k}`).toBeNull();
      }
  expect(clicks).toBeGreaterThan(80);
  expect(missed).toEqual([]);
  expect(doors).toBeLessThan(6);
  expect(farthest).toBeLessThan(3.5);
}, 120_000);
