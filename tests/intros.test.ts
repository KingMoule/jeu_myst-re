import { describe, expect, it } from 'vitest';
import { OUTPOST_ID, SCORCH_ID } from '../src/data/outpost';
import { Game } from '../src/game/game';
import {
  CARD_SECS,
  FOLK_INTRO,
  GOAL_CALM,
  INTRO,
  INTROS,
  CARD_GAP,
  IntroQueue,
  ensureIntros,
  introNear,
  introSeen,
  keepIntros,
  loadIntros,
  markIntro,
  settleKnownIntros,
  takePanelIntro,
} from '../src/game/intros';
import { ensureOutpost } from '../src/game/outpost';
import { TOWN_BODIES } from '../src/data/townsfolk';
import { peopled } from './r2live-kit';
import { WORLD_SEED, migrate, newGame } from '../src/game/save';
import { CHAT_PLACES, placeHint, placeSpot, placesHtml, tokenizePlaces } from '../src/ui/chatplaces';

const fresh = () => new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
function beside(g: Game, id: string) {
  const st = g.world.stations.find((s) => s.id === id)!;
  g.p.x = st.x + 0.5;
  g.p.y = st.y + 1.5;
}

describe('first-visit intros: text', () => {
  it('every station with an intro exists in the world, and each line is short plain English', () => {
    const g = fresh();
    for (const d of INTROS) {
      expect(g.world.stations.some((s) => s.id === d.id), d.id).toBe(true);
      for (const line of [d.card, d.sub]) {
        expect(line.length, line).toBeLessThanOrEqual(90);
        expect(line).toMatch(/^[\x20-\x7e]+$/);
        expect(line).toMatch(/\.$/);
      }
    }
    for (const id of ['scorch_factor', 'yard', 'homestead']) expect(INTRO[id]).toBeTruthy();
  });
});

describe('first-visit intros: show once', () => {
  it('a new station within reach is offered until its card has been shown, then never again', () => {
    const g = fresh();
    beside(g, 'yard');
    expect(introNear(g)?.id).toBe('yard');
    markIntro(g.s, 'card', 'yard');
    expect(introNear(g)).toBeNull();
    // the Factor's Counter out in the Reach, too
    beside(g, 'scorch_factor');
    expect(introNear(g)?.id).toBe('scorch_factor');
  });

  it('nothing is offered far from any station, nor below ground', () => {
    const g = fresh();
    const st = g.world.stations.find((s) => s.id === 'yard')!;
    g.p.x = st.x + 30;
    g.p.y = st.y + 30;
    expect(introNear(g)?.id ?? null).not.toBe('yard');
  });

  it("the window's first-open line comes once, and settles the card as well", () => {
    const g = fresh();
    expect(takePanelIntro(g.s, 'scorch_factor')).toBe(INTRO.scorch_factor.sub);
    expect(takePanelIntro(g.s, 'scorch_factor')).toBeNull();
    expect(introSeen(g.s, 'card', 'scorch_factor')).toBe(true);
    beside(g, 'scorch_factor');
    expect(introNear(g)).toBeNull();
    // stations without an intro have no line
    expect(takePanelIntro(g.s, 'forge')).toBeNull();
  });

  it('an older save that already uses a station gets no card for it', () => {
    const g = fresh();
    g.s.homestead = { claimed: 0 } as any;
    g.p.xp.stonewright = 100;
    settleKnownIntros(g);
    expect(introSeen(g.s, 'card', 'homestead')).toBe(true);
    expect(introSeen(g.s, 'panel', 'yard')).toBe(true);
    expect(introSeen(g.s, 'card', 'scorch_factor')).toBe(false);
  });
});

describe('first-visit intros: saves', () => {
  it('an old save without the flags loads with none seen, and keeps them once set', () => {
    const old = JSON.parse(JSON.stringify(newGame('Old', WORLD_SEED)));
    delete old.intros;
    const s = migrate(old);
    expect(s.intros).toBeUndefined();
    expect(introSeen(s, 'card', 'yard')).toBe(false);
    markIntro(s, 'card', 'yard');
    const back = migrate(JSON.parse(JSON.stringify(s)));
    expect(back.intros).toEqual({ card: ['yard'], panel: [] });
  });

  it('damaged flags are repaired', () => {
    const s = newGame('Odd', WORLD_SEED) as any;
    s.intros = { card: ['yard', 'yard', 7, null], panel: 'oops' };
    expect(ensureIntros(s)).toEqual({ card: ['yard'], panel: [] });
    s.intros = [1, 2];
    expect(ensureIntros(s)).toEqual({ card: [], panel: [] });
  });
});

describe('first-visit intros: the queue', () => {
  it('waits out the calm after a goal change and any toast, then shows one card at a time', () => {
    const q = new IntroQueue();
    q.hold(0);
    q.offer('yard');
    q.offer('yard');
    q.offer('vault');
    expect(q.queue).toEqual(['yard', 'vault']);
    expect(q.tick(1, false)).toBeNull(); // the goal card speaks first
    expect(q.tick(GOAL_CALM + 0.1, true)).toBeNull(); // a toast is up
    expect(q.tick(GOAL_CALM + 0.2, false)).toBe('yard');
    q.offer('yard'); // showing: not queued again
    expect(q.queue).toEqual(['vault']);
    // a goal changing while it shows does not cut it, but the next card waits its calm
    q.hold(GOAL_CALM + 1);
    expect(q.tick(GOAL_CALM + 2, false)).toBe('yard');
    // and the goal has its place back for a while before the next one
    const over = GOAL_CALM + 0.2 + CARD_SECS;
    expect(q.tick(over, false)).toBeNull();
    expect(q.tick(over + CARD_GAP - 1, false)).toBeNull();
    expect(q.tick(over + CARD_GAP, false)).toBe('vault');
    q.dismiss();
    expect(q.tick(over + CARD_GAP + 1, false)).toBeNull();
  });

  it('a street of new places: one card, for where the player stands, and what was walked past is not kept waiting', () => {
    const q = new IntroQueue();
    q.near('yard');
    expect(q.tick(1, false)).toBe('yard');
    for (const id of ['yard', 'vault', 'field', null, 'runestone']) q.near(id);
    expect(q.queue).toEqual(['runestone']);
    q.near(null);
    expect(q.tick(1 + CARD_SECS + CARD_GAP, false)).toBeNull();
    expect(q.tick(2 + CARD_SECS + CARD_GAP * 2, false)).toBeNull();
  });

  it('a card whose window opened first is dropped', () => {
    const q = new IntroQueue();
    q.offer('field');
    q.drop('field');
    expect(q.tick(10, false)).toBeNull();
  });
});

describe('place names in chat', () => {
  it('finds whole place names, the longest spelling first, and leaves bracketed names alone', () => {
    const segs = tokenizePlaces('Off to Scorchwell Redoubt, then Scorchwell again past the Mirefen. [Ashen Reach Blade]');
    expect(segs.filter((s) => s.key).map((s) => [s.t, s.key])).toEqual([
      ['Scorchwell Redoubt', `outpost:${SCORCH_ID}`],
      ['Scorchwell', `outpost:${SCORCH_ID}`],
      ['Mirefen', 'zone:2'],
    ]);
    expect(segs.map((s) => s.t).join('')).toBe('Off to Scorchwell Redoubt, then Scorchwell again past the Mirefen. [Ashen Reach Blade]');
    expect(tokenizePlaces('An Ashen Raider by the Greenwoods').some((s) => s.key)).toBe(false);
    expect(tokenizePlaces("Trading at Scorchwell's factor").filter((s) => s.key).map((s) => s.t)).toEqual(['Scorchwell']);
    expect(tokenizePlaces('the Old Lookout and the Ashen Reach').filter((s) => s.key).map((s) => s.key)).toEqual(['place:gw_lookout', 'zone:3']);
  });

  it('builds escaped hint spans', () => {
    const html = placesHtml("Blocks for Mason's Yard <now>");
    expect(html).toBe('Blocks for <span class="cplace" data-tip="pl:site:yard" data-place="site:yard">Mason&#39;s Yard</span> &lt;now&gt;');
    expect(placesHtml('nothing here')).toBe('nothing here');
  });

  it('every place key has a hint; a place off your map gives only its zone, a known one the way', () => {
    const g = fresh();
    for (const p of CHAT_PLACES) expect(placeHint(g, p.key), p.key).toBeTruthy();
    const unknown = placeHint(g, `outpost:${SCORCH_ID}`)!;
    expect(unknown.lines).toEqual(['In the Ashen Reach (levels 27-44)', 'Not on your map yet.']);
    expect(unknown.ping).toBe(false);
    expect(placeSpot(g, `outpost:${SCORCH_ID}`)).toBeNull();
    ensureOutpost(g.s).seen.push(OUTPOST_ID);
    const known = placeHint(g, `outpost:${OUTPOST_ID}`)!;
    expect(known.ping).toBe(true);
    expect(known.lines[1]).toMatch(/^\d+ tiles (north|south|east|west|north-east|north-west|south-east|south-west) of you$/);
    // a zone: its edge from where you stand, or that you are in it
    expect(placeHint(g, 'zone:0')!.lines[1]).toBe('You are in it.');
    expect(placeHint(g, 'zone:4')!.lines[1]).toMatch(/^Its edge: \d+ tiles /);
    // town sites are always on the map
    expect(placeSpot(g, 'site:yard')).toBeTruthy();
    expect(placeSpot(g, 'site:stair')).toBeTruthy();
  });
});

describe('first-visit intros: the townsfolk', () => {
  it('beside the first resident out of doors, once; its line is short; a solo game has none', () => {
    expect(FOLK_INTRO.card.length).toBeLessThanOrEqual(90);
    expect(introNear(fresh())?.id).not.toBe(FOLK_INTRO.id);
    const g = peopled(1);
    const { x, y } = TOWN_BODIES.map((b) => g.residentAt(b.body.key)).find(Boolean)!;
    [g.p.x, g.p.y] = [x + 60, y + 60];
    expect(introNear(g)?.id).not.toBe(FOLK_INTRO.id);
    [g.p.x, g.p.y] = [x + 2, y + 2];
    expect(introNear(g)).toBe(FOLK_INTRO);
    markIntro(g.s, 'card', FOLK_INTRO.id);
    expect(introNear(g)?.id).not.toBe(FOLK_INTRO.id);
  });

  it("a realm's page remembers in its browser what it was shown, and lives without a store", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    const [a, b, c] = [fresh().s, fresh().s, fresh().s];
    loadIntros(a, store);
    markIntro(a, 'card', FOLK_INTRO.id);
    keepIntros(a, store);
    loadIntros(b, store);
    expect(introSeen(b, 'card', FOLK_INTRO.id)).toBe(true);
    kept.forEach((_, k) => kept.set(k, '{oops'));
    loadIntros(c, store);
    expect(c.intros).toEqual({ card: [], panel: [] });
    loadIntros(c, null);
    keepIntros(c, null);
  });
});
