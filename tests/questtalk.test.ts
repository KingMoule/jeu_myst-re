// Q11 A1 (H8, H13): what the realm says of the player's quests. docs/design/quests3a-build.md §2.1, ticket A1.
import { describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { LATELY } from '../src/data/chatlately';
import { OMEN_LORE } from '../src/data/places';
import { QUEST_BY_ID, QUEST_TALK } from '../src/data/questchat';
import { QUESTS } from '../src/data/quests';
import { AREA_GAP, ChatDirector, PLAYER_QUIET, Prio, QUEST_GAP, type ChatHost, type ChatRng } from '../src/game/chatdirector';
import { turnsOf } from '../src/game/chatter';
import type { Game } from '../src/game/game';
import { abandon, accept, claim } from '../src/game/quests';
import { BELL_COLOR, BELL_LINE } from '../src/game/questtalk';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { SEED, hero } from './questkit';

const always: ChatRng = { pick: <T,>(a: T[]) => a[0], range: (a: number) => a, chance: () => true };

function host() {
  const q: { from: string; text: string; delay: number }[] = [];
  let mainDraws = 0;
  const h: ChatHost & { t: number } = {
    t: 0,
    get now() {
      return this.t;
    },
    quiet: false,
    pick: <T,>(a: T[]) => (mainDraws++, a[0]),
    range: (a: number) => (mainDraws++, a),
    chance: () => (mainDraws++, true),
    side: always,
    queue: (from, text, delay) => q.push({ from, text, delay }),
  };
  return { h, q, draws: () => mainDraws };
}
const ag = (name: string, x = 10, personality = 'casual') => ({ id: name, name, x, y: 10, online: true, lastChat: -999, personality, hp: 50 }) as unknown as AgentState;
const said = () => 'hello';

const NAME = 'Wenlock';
/** A hero with `n` adventurers online 2 tiles away and free to speak; `near` puts them back there. */
function realm(n = 1) {
  const g = hero(20, newGame(NAME, SEED));
  const out = g.s.agents.slice(0, n);
  for (const a of out) {
    a.online = true;
    a.toggleAt = g.now + 1e9;
    a.quitAt = Infinity;
    a.hp = 999;
  }
  const near = () => {
    for (const a of out) {
      a.x = g.p.x + 2;
      a.y = g.p.y;
      a.lastChat = -999;
    }
  };
  near();
  const lines: { from: string; text: string }[] = [];
  g.on('chat', (m: { from: string; text: string; out?: boolean }) => {
    if (m.from && !m.out && m.text.includes(g.p.name)) lines.push({ from: m.from, text: m.text });
  });
  return { g, out, near, lines };
}
const step = (g: Game, s: number) => {
  for (let i = 0; i < s * 10; i++) g.update(0.1);
};
/** Mark every step of a running quest done, so it can be claimed. */
const finish = (g: Game, id: string) => {
  g.p.quests!.a[id].s = QUESTS.find((d) => d.id === id)!.steps.length;
};

describe('the chat director: questSaid', () => {
  it('says one line, drawn from the side rng only, and never writes lastChat or a shared budget', () => {
    const { h, q, draws } = host();
    const d = new ChatDirector(h);
    const a = ag('Ann');
    expect(d.questSaid(10, 10, [a], said)).toBe(true);
    expect(q).toEqual([{ from: 'Ann', text: 'hello', delay: 1.5 }]);
    expect(d.questLines).toBe(1);
    expect(d.said).toBe(1);
    expect(draws()).toBe(0);
    expect(a.lastChat).toBe(-999);
    // the area's shared budget was not spent: a line of the lowest priority still passes at once
    expect(d.allow(ag('Zed'), 0)).toBe(true);
  });

  it('one line per area of the player per QUEST_GAP; another area may speak; a quiet realm says nothing', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    expect(d.questSaid(10, 10, [ag('Ann')], said)).toBe(true);
    expect(d.questSaid(10, 10, [ag('Bo')], said)).toBe(false);
    expect(d.dropped).toBe(1);
    h.t = QUEST_GAP - 1;
    expect(d.questSaid(10, 10, [ag('Bo')], said)).toBe(false);
    expect(d.questSaid(500, 10, [ag('Cy', 500)], said)).toBe(true); // another area
    h.t = QUEST_GAP;
    expect(d.questSaid(10, 10, [ag('Di')], said)).toBe(true);
    expect(q.map((x) => x.from)).toEqual(['Ann', 'Cy', 'Di']);
    (h as { quiet: boolean }).quiet = true;
    h.t = 1e4;
    expect(d.questSaid(10, 10, [ag('Ed')], said)).toBe(false);
    expect(q.length).toBe(3);
  });

  it('a remark on the claim\'s own pay, this very moment, goes first; somebody else still speaks of the quest, never the one who has just spoken; a moment later the area is quiet as ever', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    h.t = 100;
    const [a, b, c] = [ag('Ann'), ag('Bo'), ag('Cy')];
    expect(d.aboutPlayer('drop', 10, 10, a, 'plain', null, 'plain', { item: 'x', rarity: 'rare' })).toBe(true);
    expect(d.questSaid(10, 10, [a], said)).toBe(false);
    expect(d.questSaid(10, 10, [a, b], said)).toBe(true);
    expect(q.map((x) => x.from)).toEqual(['Ann', 'Bo']);
    // elsewhere, or once time has moved, the area's own silence holds
    const e = new ChatDirector(h);
    const f = ag('Flo');
    expect(e.aboutPlayer('drop', 10, 10, f, 'plain', null, 'plain', { item: 'x', rarity: 'rare' })).toBe(true);
    h.t += 1;
    expect(e.questSaid(10, 10, [c], said)).toBe(false);
  });

  it('a speaker who talked under PLAYER_QUIET s ago, or whose area just heard a line, is passed over', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    h.t = 100;
    const a = ag('Ann');
    a.lastChat = h.t - PLAYER_QUIET + 1;
    expect(d.questSaid(10, 10, [a], said)).toBe(false);
    expect(d.allow(ag('Zed', 500), 0)).toBe(true); // fills that area's shared budget
    const b = ag('Bo', 500);
    expect(d.questSaid(10, 10, [a, b], said)).toBe(false);
    expect(q.length).toBe(0);
    expect(d.dropped).toBe(0); // nobody was free: the quest gap is not spent
    expect(d.questSaid(10, 10, [a, b, ag('Cy', 200)], said)).toBe(true);
    expect(q[0].from).toBe('Cy');
    h.t += Math.max(PLAYER_QUIET, AREA_GAP[Prio.Need], QUEST_GAP);
    expect(d.questSaid(10, 10, [a], said)).toBe(true);
    expect(q[1].from).toBe('Ann');
  });
});

describe('remarks on real quest events', () => {
  it('accept and claim each bring one line from an adventurer in sight, with the player\'s name and no open slot', () => {
    const { g, out, near, lines } = realm(2);
    const names = out.map((a) => a.name);
    expect(accept(g, 'q_red_hour')).toBe(true);
    step(g, 6);
    expect(lines.length).toBe(1);
    g.s.time += QUEST_GAP + 1;
    near();
    finish(g, 'q_red_hour');
    expect(claim(g, 'q_red_hour')).toBe(true);
    step(g, 6);
    expect(lines.length).toBe(2);
    for (const l of lines) {
      expect(names).toContain(l.from);
      expect(l.text).toContain(NAME);
      expect(l.text).not.toMatch(/\{\w+\}/);
    }
    expect(g.sim.director.questLines).toBe(2);
  });

  it('step, ready, tick, nudge and abandon bring none; a set-aside quest taken up again brings none', () => {
    const { g, near } = realm();
    const count = () => g.sim.director.questLines;
    const later = () => {
      g.s.time += QUEST_GAP + 1;
      near();
    };
    expect(accept(g, 'q_red_hour')).toBe(true);
    expect(count()).toBe(1);
    for (const kind of ['step', 'ready', 'tick', 'nudge']) {
      later();
      g.emit('quest', kind, 'q_red_hour');
      expect(count(), kind).toBe(1);
    }
    later();
    expect(abandon(g, 'q_red_hour')).toBe(true);
    expect(count()).toBe(1);
    later();
    expect(accept(g, 'q_red_hour')).toBe(true);
    expect(count()).toBe(1);
  });

  it('nobody in sight: a friend far off speaks; no friend either: silence', () => {
    const run = (bonds: Record<string, number> | undefined) => {
      const { g, out, lines } = realm();
      out[0].x = g.p.x + 60;
      out[0].bonds = bonds;
      expect(accept(g, 'q_red_hour')).toBe(true);
      step(g, 6);
      return { lines, name: out[0].name, n: g.sim.director.questLines };
    };
    const friend = run({ player: 30 });
    expect(friend.lines.map((l) => l.from)).toEqual([friend.name]);
    expect(run(undefined).n).toBe(0);
    // somebody in sight: it is they who speak, not the friend far off
    const { g, out, lines } = realm(2);
    out[0].x = g.p.x + 60;
    out[0].bonds = { player: 30 };
    expect(accept(g, 'q_red_hour')).toBe(true);
    step(g, 6);
    expect(lines.map((l) => l.from)).toEqual([out[1].name]);
  });

  it('every line said is a line of the bank for that event: the quest\'s own, or the general one with its title', () => {
    const { g, near, lines } = realm(2);
    const title = QUESTS.find((d) => d.id === 'q_threefold')!.title;
    const fill = (t: string) => t.split('{p}').join(g.p.name).split('{quest}').join(title);
    const bank = QUEST_TALK.claim;
    const own = QUEST_BY_ID.q_threefold.claim.map(fill);
    const general = [...Object.values(bank.open).flat(), ...Object.values(bank.byPers).flat()].map(fill);
    for (let seed = 0; seed < 40; seed++) {
      ((g.sim as any).director.h as { side: ChatRng }).side = new RNG(seed);
      g.s.time += QUEST_GAP + 1;
      near();
      g.emit('quest', 'claim', 'q_threefold');
      step(g, 5);
    }
    expect(g.sim.director.questLines).toBeGreaterThanOrEqual(30);
    // (people may also speak of the quest among themselves, later: those words are of the talk's own bank)
    const talk = LATELY['quest.q_threefold'];
    const among = [...talk.one, ...Object.values(talk.by ?? {}).flat(), ...(talk.many ?? []).flatMap((t) => turnsOf(t).map((x) => x.text))].map(fill);
    const told = lines.filter((l) => !among.includes(l.text));
    expect(told.length).toBe(g.sim.director.questLines);
    for (const l of told) expect([...own, ...general]).toContain(l.text);
    expect(lines.some((l) => own.includes(l.text))).toBe(true);
    expect(lines.some((l) => general.includes(l.text))).toBe(true);
  });

  it('the realm\'s client (remoteOp set) and a coarse catch-up (isQuiet) say nothing', () => {
    const client = realm();
    client.g.remoteOp = () => undefined;
    expect(accept(client.g, 'q_red_hour')).toBe(true);
    expect(client.g.sim.director.questLines).toBe(0);
    const away = realm();
    (away.g.sim as any).quiet = true;
    expect(accept(away.g, 'q_red_hour')).toBe(true);
    expect(away.g.sim.director.questLines).toBe(0);
  });
});

describe('the reader never moves the sim', () => {
  it('reader on against off, a quest taken and claimed, 90 s of live play: same adventurers, market, lastChat and rng', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    try {
      const run = (reader: boolean) => {
        const g = hero(20);
        if (!reader) (g as any).listeners.quest = [];
        g.sim.catchUp(6 * 3600, { step: 600 });
        const beside = () => {
          const three = g.sim.online().slice(0, 3);
          expect(three.length).toBe(3);
          for (const a of three) {
            a.x = g.p.x + 2;
            a.y = g.p.y;
          }
        };
        const live = (s: number) => {
          for (let i = 0; i < s * 20; i++) g.update(0.05);
        };
        beside();
        expect(accept(g, 'q_red_hour')).toBe(true);
        live(65);
        beside();
        finish(g, 'q_red_hour');
        expect(claim(g, 'q_red_hour')).toBe(true);
        live(25);
        return {
          lines: g.sim.director.questLines,
          agents: JSON.stringify(g.s.agents),
          market: JSON.stringify(g.s.market),
          simRng: (g.sim as any).r.state,
          gameRng: (g.r as any).state,
        };
      };
      const on = run(true);
      const off = run(false);
      expect(on.lines).toBeGreaterThanOrEqual(1);
      expect(off.lines).toBe(0);
      expect(on.agents).toBe(off.agents);
      expect(on.market).toBe(off.market);
      expect(on.simRng).toBe(off.simRng);
      expect(on.gameRng).toBe(off.gameRng);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('the bell (H13)', () => {
  it('ready of q_twice_lost says BELL_LINE once with the solver\'s name, in BELL_COLOR; ready of any other quest does not', () => {
    const { g } = realm(0);
    const heard: { text: string; color?: string }[] = [];
    g.on('chat', (m: { from: string; text: string; color?: string }) => void (m.from || heard.push({ text: m.text, color: m.color })));
    g.emit('quest', 'ready', 'q_twice_lost');
    expect(heard).toEqual([{ text: BELL_LINE.split('{p}').join(NAME), color: BELL_COLOR }]);
    g.emit('quest', 'ready', 'q_red_hour');
    expect(heard.length).toBe(1);
  });

  it('BELL_LINE names its cause, never the skiff, and is not the shrine\'s rift omen in other words', () => {
    expect(BELL_LINE).toContain('last notch');
    expect(BELL_LINE.indexOf('last notch')).toBeLessThan(BELL_LINE.indexOf('bell'));
    expect(BELL_LINE).not.toMatch(/skiff|boat|ferryman|on its own|no hand/i);
    expect(BELL_LINE).not.toMatch(/[-–—]/);
    expect(BELL_LINE).not.toBe(OMEN_LORE.mf_shrine.rift);
    expect(BELL_COLOR).toBe('#cfe0d0');
  });
});
