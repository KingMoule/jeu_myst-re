// The keys and gestures taught one at a time (src/game/keyhints.ts), and the Trading Post's goal, which asks for one real
// look at a price (`lookPrice`). The realm's own count of that goal is walked in tests/qa_launch.test.ts.
import { describe, expect, it } from 'vitest';
import { windingUp } from '../src/game/behaviors';
import { Game } from '../src/game/game';
import { GOALS, goalText } from '../src/game/goals';
import { CARD_GAP, CARD_SECS, GOAL_CALM, IntroQueue, introSeen, loadIntros, keepIntros, markIntro, unmarkCard } from '../src/game/intros';
import { addMat } from '../src/game/inventory';
import { bookKnown, FIGHT_CALM, HINTS_END, KEY_HINT, KEY_HINTS, STAND_SECS, hintInTheWay, hintNow, knowBook, settleHints, type HintView } from '../src/game/keyhints';
import { OPS, act, opArgs, opAt } from '../src/game/ops';
import { marketBuy, marketSell } from '../src/game/playerops';
import { migrate, newGame } from '../src/game/save';

const SEED = 4242;
const fresh = () => new Game(newGame('Orla', SEED), SEED);
const CALM: HintView = { open: 60, sinceHurt: Infinity, marked: false, page: false };
const now = (g: Game, v: Partial<HintView> = {}) => hintNow(g, { ...CALM, ...v })?.id.slice(4) ?? null;
/** Everything taught but `ids`. */
const only = (g: Game, ...ids: string[]) => {
  for (const h of KEY_HINTS) if (!ids.includes(h.id.slice(4))) markIntro(g.s, 'card', h.id);
};

describe('key hints: the Marchbook', () => {
  it('is told of once, when its first page is open', () => {
    const g = fresh();
    only(g, 'book');
    expect(now(g)).toBeNull();
    expect(now(g, { page: true })).toBe('book');
    expect(now(g, { page: true, sinceHurt: 0 })).toBeNull();
    markIntro(g.s, 'card', 'key:book'); // (as the page does when the card goes up)
    expect(now(g, { page: true })).toBeNull();
    expect(bookKnown(g.s)).toBe(false); // the card is not the book: the Menu's dot stays
    knowBook(g.s);
    expect(bookKnown(g.s)).toBe(true);
  });

  it('is never told of to who has opened it, also after a reload', () => {
    const g = fresh();
    only(g, 'book');
    knowBook(g.s);
    const again = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    expect([now(again, { page: true }), bookKnown(again.s)]).toEqual([null, true]);
  });

  it('names the key', () => {
    expect(KEY_HINT['key:book'].card).toContain('Press L');
  });
});

describe('key hints: words', () => {
  it('are short', () => {
    for (const h of KEY_HINTS) {
      expect(h.card.length, h.card).toBeLessThanOrEqual(90);
      expect(h.card).toMatch(/^[\x20-\x7e]+\.$/);
      expect(h.id.length).toBeLessThan(40); // (ensureIntros keeps no longer id)
    }
  });
});

describe('key hints: each at its moment', () => {
  it('a newcomer is told nothing at once; how to walk, only if they stand still', () => {
    const g = fresh();
    expect(now(g, { open: 1 })).toBeNull();
    expect(now(g, { open: STAND_SECS })).toBe('walk');
    markIntro(g.s, 'card', 'key:walk');
    expect(now(g)).toBeNull();
  });

  it('to eat when hurt with food in the bags, in the fight itself, but not while a blow is marked', () => {
    const g = fresh();
    only(g, 'eat', 'drink');
    expect(now(g)).toBeNull();
    g.p.hp = g.stats.maxHp * 0.5;
    expect(now(g, { sinceHurt: 0 })).toBe('eat');
    expect(now(g, { sinceHurt: 0, marked: true })).toBeNull();
    g.p.inv = g.p.inv.map(() => null);
    expect(now(g)).toBeNull();
    addMat(g.p.inv, 'pot_heal_1', 1);
    expect(now(g)).toBe('drink');
    expect(hintNow(g, CALM)!.urgent).toBe(true);
  });

  it('the rest wait for the fight to be over', () => {
    const g = fresh();
    only(g, 'strike', 'bags');
    g.p.stats.kills = 1;
    g.p.stats.gathered = 2;
    expect(now(g, { sinceHurt: FIGHT_CALM - 1 })).toBeNull();
    g.action = { type: 'attack', monster: g.monsters[0] } as never;
    expect(now(g)).toBeNull();
    g.action = null;
    expect(now(g)).toBe('strike');
    markIntro(g.s, 'card', 'key:strike');
    expect(now(g)).toBe('bags');
  });

  it('the wider view, the map, the skills and company as the first goals fall; the list of places on the realm alone', () => {
    const g = fresh();
    only(g, 'zoom', 'map', 'skills', 'chat', 'places');
    expect(now(g)).toBeNull();
    g.p.goalsDone = ['chop'];
    expect(now(g)).toBe('zoom');
    markIntro(g.s, 'card', 'key:zoom');
    g.p.goalsDone = ['chop', 'slime'];
    expect(now(g)).toBe('map');
    markIntro(g.s, 'card', 'key:map');
    g.p.goalsDone = ['chop', 'slime', 'plank'];
    expect(now(g)).toBe('skills');
    markIntro(g.s, 'card', 'key:skills');
    for (const a of g.s.agents) a.online = false;
    expect(now(g)).toBeNull();
    Object.assign(g.s.agents[0], { online: true, x: g.p.x + 2, y: g.p.y });
    expect(now(g)).toBe('chat');
  });

  it('a marked blow is seen for what it is', () => {
    const g = fresh();
    const m = g.monsters[0];
    expect(windingUp(g.now, m)).toBe(false);
    m.swoopOff = g.now + 0.5;
    expect(windingUp(g.now, m)).toBe(true);
    expect(windingUp(g.now + 1, m)).toBe(false);
  });
});

describe('key hints: who sees them', () => {
  it('a character past the first goals sees none, nor one who has played for hours', () => {
    for (const set of [(g: Game) => (g.p.goalsDone = ['chop', 'slime', 'post', 'fish']), (g: Game) => (g.p.stats.playSeconds = 9000)]) {
      const g = fresh();
      set(g);
      settleHints(g);
      for (const h of KEY_HINTS) expect(introSeen(g.s, 'card', h.id), h.id).toBe(true);
    }
  });

  it('a reload halfway goes on with the rest, and none comes once the first goals are far behind', () => {
    const g = fresh();
    settleHints(g);
    expect(KEY_HINTS.some((h) => introSeen(g.s, 'card', h.id))).toBe(false);
    markIntro(g.s, 'card', 'key:walk');
    g.p.goalsDone = ['chop', 'slime', 'plank', 'post'];
    const back = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    settleHints(back);
    expect(introSeen(back.s, 'card', 'key:walk')).toBe(true);
    expect(now(back)).toBe('strike');
    markIntro(back.s, 'card', 'key:strike');
    expect(now(back)).toBe('zoom');
    back.p.goalsDone = GOALS.slice(0, HINTS_END).map((x) => x.id);
    expect(now(back)).toBeNull();
  });

  it('on the realm: kept by the browser; on another device a character past the first goals still sees none', () => {
    const kept: Record<string, string> = {};
    const store = { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) };
    const g = fresh();
    markIntro(g.s, 'card', 'key:bags');
    keepIntros(g.s, store);
    const again = fresh();
    loadIntros(again.s, store);
    expect(introSeen(again.s, 'card', 'key:bags')).toBe(true);
    const phone = fresh();
    phone.p.goalsDone = ['chop', 'slime', 'plank', 'post', 'sell'];
    loadIntros(phone.s, null);
    settleHints(phone);
    expect(now(phone)).toBeNull();
  });
});

describe('key hints: the queue', () => {
  it('food when hurt does not sit out the calm; it still waits for the card that is up, and for a toast', () => {
    const q = new IntroQueue();
    q.hold(0);
    q.near('key:zoom');
    expect(q.tick(1, false)).toBeNull();
    q.near('key:eat', true);
    expect(q.tick(1, true)).toBeNull();
    expect(q.tick(1, false)).toBe('key:eat');
    const r = new IntroQueue();
    r.near('yard');
    expect(r.tick(GOAL_CALM, false)).toBe('yard');
    r.near('key:eat', true);
    expect(r.tick(GOAL_CALM + 1, false)).toBe('yard');
    expect(r.tick(GOAL_CALM + CARD_SECS, false)).toBe('key:eat');
    r.near('key:zoom');
    expect(r.tick(GOAL_CALM + CARD_SECS * 2, false)).toBeNull();
    expect(r.tick(GOAL_CALM + CARD_SECS * 2 + CARD_GAP - 1, false)).toBeNull();
  });
});

describe('key hints: food takes the place of a tip that can wait', () => {
  it('at once, and the tip comes back only if it was not up long enough to be read', () => {
    const q = new IntroQueue();
    q.near('key:strike');
    expect(q.tick(0, false)).toBe('key:strike');
    expect(q.giveWay(1)).toBeNull(); // (nothing urgent waits: it stays)
    expect(q.tick(1, false)).toBe('key:strike');
    q.near('key:eat', true);
    expect(q.giveWay(1)).toBe('key:strike');
    expect(q.tick(1, false)).toBe('key:eat');
    const r = new IntroQueue();
    r.near('key:strike');
    r.tick(0, false);
    r.near('key:eat', true);
    expect(r.giveWay(CARD_SECS - 1)).toBeNull();
    expect(r.tick(CARD_SECS - 1, false)).toBe('key:eat');
  });

  it('a tip put back is told again', () => {
    const g = fresh();
    markIntro(g.s, 'card', 'key:strike');
    markIntro(g.s, 'card', 'key:walk');
    unmarkCard(g.s, 'key:strike');
    expect(introSeen(g.s, 'card', 'key:strike')).toBe(false);
    expect(introSeen(g.s, 'card', 'key:walk')).toBe(true);
  });
});

describe('key hints: a fight begins under a card', () => {
  it('a card of another key is in the way; the keys of the fight and the cards of places are not', () => {
    const g = fresh();
    expect(hintInTheWay(g, 'key:bags', CALM)).toBe(false);
    expect(hintInTheWay(g, 'key:bags', { ...CALM, sinceHurt: 0 })).toBe(true);
    expect(hintInTheWay(g, 'key:bags', { ...CALM, marked: true })).toBe(true);
    g.action = { type: 'attack', monster: g.monsters[0] } as never;
    for (const h of KEY_HINTS) expect(hintInTheWay(g, h.id, CALM), h.id).toBe(!['key:eat', 'key:drink', 'key:strike'].includes(h.id));
    expect(hintInTheWay(g, 'forge', CALM)).toBe(false);
    expect(hintInTheWay(g, null, CALM)).toBe(false);
  });

  it('it leaves at once, and is told again only if there was no time to read it', () => {
    const q = new IntroQueue();
    expect(q.withdraw(0)).toBeNull();
    q.near('key:bags');
    q.tick(0, false);
    expect(q.withdraw(1)).toBe('key:bags');
    expect(q.tick(1, false)).toBeNull();
    q.near('key:bags');
    expect(q.tick(1 + GOAL_CALM, false)).toBe('key:bags');
    const read = 1 + GOAL_CALM + CARD_SECS - 1;
    expect(q.withdraw(read)).toBeNull();
    q.near('key:map');
    expect(q.tick(read + CARD_GAP - 1, false)).toBeNull();
    expect(q.tick(read + CARD_GAP, false)).toBe('key:map');
  });
});

describe('the Trading Post asks for one look at a price', () => {
  const post = GOALS.find((x) => x.id === 'post')!;
  const ready = () => {
    const g = fresh();
    g.p.goalsDone = ['chop', 'slime', 'plank'];
    const st = g.world.station('market');
    g.p.x = st.x + 0.5;
    g.p.y = st.y + 1.5;
    return g;
  };

  it('to stand there is not enough; a good picked is, once, with its reward', () => {
    const g = ready();
    g.checkGoals();
    expect(g.p.goalsDone).not.toContain('post');
    const gold = g.p.gold;
    act(g, 'lookPrice', 'plank_pine');
    expect(g.p.goalsDone).toContain('post');
    expect(g.p.gold).toBe(gold + post.reward);
    act(g, 'lookPrice', 'log_pine');
    expect(g.p.gold).toBe(gold + post.reward);
  });

  it('a trade there counts as well', () => {
    const sold = ready();
    addMat(sold.p.inv, 'log_pine', 3);
    marketSell(sold, 'log_pine', 1, 3);
    expect(post.check(sold)).toBe(true);
    const bought = ready();
    marketBuy(bought, 'log_pine', 1, 1);
    expect(post.check(bought)).toBe(true);
  });

  it('the realm takes it from the Post alone, and only for a good there is', () => {
    const g = ready();
    expect(opAt(OPS.lookPrice, g)).toBe(true);
    expect(opArgs(OPS.lookPrice, ['log_pine'], g)).toEqual(['log_pine']);
    expect(opArgs(OPS.lookPrice, ['constructor'], g)).toBeNull();
    g.p.x += 40;
    expect(opAt(OPS.lookPrice, g)).toBe(false);
  });

  it('an old save keeps its place: done stays done, and what followed stays open', () => {
    const s = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    s.player.goalsDone = ['chop', 'slime', 'post', 'fish'];
    const g = new Game(migrate(s), SEED);
    const gold = g.p.gold;
    g.checkGoals();
    expect(g.p.goalsDone.slice(0, 4)).toEqual(['chop', 'slime', 'post', 'fish']);
    act(g, 'lookPrice', 'log_pine');
    expect(g.p.stats.priced).toBeUndefined();
    expect(g.p.gold).toBe(gold);
  });

  it('says what to do', () => {
    for (const realm of [false, true]) {
      expect(goalText(post, realm).hint).toMatch(/^Click the Trading Post.*pick any good/);
    }
  });
});
