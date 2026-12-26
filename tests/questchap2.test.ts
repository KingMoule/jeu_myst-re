// Q9 part 1: chapter 2's data and words (docs/design/quests.md §3): the rites, the week's riddle templates, the quest chat
// lines, the quest-only uniques, and R3 played headless. The clue lint for the six quests is tests/questtext.test.ts.
// Q9 part 2: R4 (the stone rings at Night) and R5 (the Sleeper's tally, the loose flagstone on Hollow Stair depth 12)
// played headless to the claim, and where the flagstone lies on floor 12.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { MAT } from '../src/data/items';
import { DELVE_HIDDEN, HIDDEN_DEF, PLACE, SLEEPER_TALLY } from '../src/data/places';
import { SEASONS } from '../src/data/seasons';
import { UNIQUE, UNIQUES } from '../src/data/uniques';
import { KEEPSAKE } from '../src/data/homestead';
import { QUESTS } from '../src/data/quests';
import { RIDDLE_FRAMES, RIDDLE_PARTS, RIDDLE_SITES, RITES, RITE_BY_SEASON, riddleClue, riddleNudges } from '../src/data/questrites';
import { QUEST_BY_ID, QUEST_CLAIM_EXTRA, QUEST_TALK } from '../src/data/questchat';
import { WEEK_ID } from '../src/game/notices';
import { ROUND_ID } from '../src/game/longround';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { rollSpecialDrop } from '../src/game/sets';
import { accept, claim, questStatus, tickQuests } from '../src/game/quests';
import { chaseOf } from '../src/game/questrewards';
import { makeItem } from '../src/game/loot';
import { addMat } from '../src/game/inventory';
import { GOAL_ORDER } from '../src/game/goals';
import { TALISMANS } from '../src/data/talismans';
import { BOONS } from '../src/data/items';
import { makeTalisman } from '../src/game/talismanry';
import { MOON_BOON, RING_BARE, RING_VIGIL_MUL, isFullMoonNight, moonTick } from '../src/game/ruins';
import { hiddenAt, hiddenSites, searchHidden, usePlace } from '../src/game/places';
import { bfs, enterDelve, generateFloor, leaveDelve } from '../src/game/dungeon';
import { QUEST } from '../src/data/quests';

const BAD = /[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{200D}]|\u2014|\u2013/u;
const norm = (s: string) => s.replace(/[\u2018\u2019]/g, "'").toLowerCase();

describe('Q9 rites: one per season', () => {
  it('has four, one for each season, with three steps and real ids', () => {
    expect(RITES.map((r) => r.season).sort()).toEqual(SEASONS.map((s) => s.id).sort());
    for (const s of SEASONS) expect(RITE_BY_SEASON[s.id as keyof typeof RITE_BY_SEASON], s.id).toBeTruthy();
    for (const r of RITES) {
      expect(r.id).toMatch(/^rt_[a-z]+$/);
      expect(r.steps.length, r.id).toBe(3);
      expect(r.reward.thread).toBe(r.season);
      const season = SEASONS.find((s) => s.id === r.season)!;
      // the season's own material and tonic, and its fair place
      expect(JSON.stringify(r.steps)).toContain(season.mat);
      expect(JSON.stringify(r.steps)).toContain(season.tonic);
      const last = r.steps[2];
      expect(PLACE[last.where!.site!], r.id).toBeTruthy();
      expect(last.holding?.length, r.id).toBe(1);
      expect(last.take).toBe(true);
      expect(last.miss?.items && last.miss.place, r.id).toBeTruthy();
      if (last.when) expect(last.miss?.time).toBeTruthy();
      for (const h of last.holding!) expect(MAT[h.id], h.id).toBeTruthy();
      // every step before the place has a plain branch (gather or buy; brew or buy)
      for (const st of r.steps.slice(0, 2)) expect('any' in st.goal, `${r.id}: ${st.text}`).toBe(true);
      // the second nudge names the thing outright; the clue does not
      expect(norm(r.nudges[1])).toContain(norm(MAT[last.holding![0].id].name));
      expect(norm(r.clue)).not.toContain(norm(MAT[last.holding![0].id].name));
      const all = [r.title, r.found, r.clue, r.journal, ...r.nudges, ...r.steps.flatMap((s) => [s.text, ...Object.values(s.miss ?? {})])];
      for (const t of all) {
        expect(BAD.test(t), t).toBe(false);
        expect(t.length, t).toBeLessThanOrEqual(230);
      }
      for (const st of r.steps) expect(st.text.length, st.text).toBeLessThanOrEqual(100);
    }
  });
});

describe('Q9 riddle templates (the week\'s riddle)', () => {
  it('use real places and items, and every combination reads as a fair clue', () => {
    expect(RIDDLE_SITES.length).toBeGreaterThanOrEqual(6);
    expect(RIDDLE_FRAMES.length).toBeGreaterThanOrEqual(3);
    let n = 0;
    for (const site of RIDDLE_SITES) {
      const place = PLACE[site.place];
      expect(place, site.place).toBeTruthy();
      expect(site.items.length, site.place).toBeGreaterThanOrEqual(2);
      for (const it of site.items) expect(MAT[it.item], it.item).toBeTruthy();
      for (const [part, pv] of Object.entries(RIDDLE_PARTS) as [DayPart, (typeof RIDDLE_PARTS)[DayPart]][]) {
        for (const frame of RIDDLE_FRAMES)
          for (const pvia of site.via)
            for (const it of site.items)
              for (const ivia of it.via) for (const tvia of pv.via) {
                const clue = riddleClue(frame, pvia, tvia, ivia);
                n++;
                expect(clue.length, clue).toBeLessThanOrEqual(280);
                expect(clue).not.toMatch(/[{}]/);
                expect(BAD.test(clue), clue).toBe(false);
                // a clue never spells a fact out: not the place's name, not the item's name, not the day part
                expect(norm(clue), clue).not.toContain(norm(place.name.replace(/^The /, '')));
                expect(norm(clue), clue).not.toContain(norm(MAT[it.item].name));
                expect(clue, clue).not.toMatch(new RegExp(`\\b${part}\\b`));
              }
        const [n1, n2] = riddleNudges(site, 0, part, { place: place.name, item: MAT[site.items[0].item].name });
        expect(n1.length).toBeLessThanOrEqual(230);
        expect(n2).toContain(place.name);
        expect(n2).toContain(MAT[site.items[0].item].name);
        expect(n2).toContain(part);
        expect(norm(n1)).not.toContain(norm(MAT[site.items[0].item].name));
      }
    }
    expect(n).toBeGreaterThan(1000);
  });
  it('phrases are plain words, with no dashes or emoji, and points at one thing each', () => {
    for (const site of RIDDLE_SITES) {
      const all = [...site.via, site.hint, ...site.items.flatMap((i) => [...i.via, i.hint])];
      for (const t of all) expect(BAD.test(t) || t.length > 80, t).toBe(false);
      expect(new Set(site.via).size).toBe(site.via.length);
    }
  });
});

describe('Q9 chat lines about quests', () => {
  const lines: { s: string; slots: string[]; at: string }[] = [];
  for (const [cause, v] of Object.entries(QUEST_TALK)) {
    for (const [tone, ls] of Object.entries(v.open)) for (const s of ls) lines.push({ s, slots: v.slots, at: `${cause}.${tone}` });
    for (const [pers, ls] of Object.entries(v.byPers)) for (const s of ls ?? []) lines.push({ s, slots: v.slots, at: `${cause}.${pers}` });
  }
  for (const [k, v] of Object.entries(QUEST_CLAIM_EXTRA)) for (const s of v.lines) lines.push({ s, slots: v.slots, at: `extra.${k}` });
  for (const [id, v] of Object.entries(QUEST_BY_ID)) {
    for (const s of v.claim) lines.push({ s, slots: ['p'], at: `${id}.claim` });
    for (const s of v.accept ?? []) lines.push({ s, slots: ['p'], at: `${id}.accept` });
    for (const s of v.nudge ?? []) lines.push({ s, slots: [], at: `${id}.nudge` });
  }
  it('are about sixty, short, plain, unique, and fill only their slots', () => {
    expect(lines.length).toBeGreaterThanOrEqual(60);
    expect(new Set(lines.map((l) => l.s)).size).toBe(lines.length);
    for (const l of lines) {
      expect(l.s.length, l.s).toBeLessThanOrEqual(120);
      expect(BAD.test(l.s), l.s).toBe(false);
      expect(/  |^\s|\s$/.test(l.s), l.s).toBe(false);
      for (const m of l.s.matchAll(/\{(\w+)\}/g)) expect(l.slots, `${l.at}: ${l.s}`).toContain(m[1]);
    }
  });
  it('tie to events the runner emits, and to quests that exist', () => {
    const ids = new Set([...QUESTS.map((q) => q.id), WEEK_ID, ROUND_ID, ...RITES.map((r) => r.id)]);
    for (const id of Object.keys(QUEST_BY_ID)) expect(ids.has(id), id).toBe(true);
    // chapter 2 has a claim line each; riddles with a tale-given hint have nudge lines
    for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat']) expect(QUEST_BY_ID[id].claim.length, id).toBeGreaterThanOrEqual(2);
    for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count']) expect(QUEST_BY_ID[id].nudge!.length, id).toBeGreaterThanOrEqual(2);
    // chapter 3 and the notices have both; every rite and the week's riddle is there
    for (const id of ['q_smoke_first', 'q_twice_lost', 'q_looping_hand', 'q_door_below', 'q_laid_table', WEEK_ID, ROUND_ID, ...RITES.map((r) => r.id)]) for (const k of ['accept', 'claim'] as const) expect(QUEST_BY_ID[id]?.[k]?.length, `${id}.${k}`).toBeGreaterThanOrEqual(4);
    expect(Object.keys(QUEST_TALK).sort()).toEqual(['accept', 'claim', 'ready', 'step']);
  });
  it('never hand over a riddle\'s answer (no item or place of its facts, no numbers)', () => {
    for (const d of QUESTS.filter((q) => q.kind === 'riddle' && q.id !== 'q_red_hour' && q.id !== 'q_drowned_asks')) {
      const mine = [...(QUEST_BY_ID[d.id]?.claim ?? []), ...(QUEST_BY_ID[d.id]?.accept ?? []), ...(QUEST_BY_ID[d.id]?.nudge ?? [])];
      for (const s of mine) {
        expect(/\d/.test(s), s).toBe(false);
        for (const f of d.facts ?? []) expect(norm(s), `${d.id}: ${s}`).not.toContain(norm(f.v));
      }
    }
  });
});

describe('Q9 rewards of chapter 2', () => {
  it('name keepsakes and chase items that exist, and the quest-only uniques stay out of the drops', () => {
    for (const d of QUESTS) {
      if (d.reward.keepsake) expect(KEEPSAKE[d.reward.keepsake]?.quest, d.id).toBe(d.id);
      const c = d.reward.chest;
      if (c && c !== true && c.chase) {
        expect(UNIQUE[c.chase], c.chase).toBeTruthy();
        for (const u of Object.values(c.chaseBy ?? {})) expect(UNIQUE[u], u).toBeTruthy();
      }
    }
    const only = UNIQUES.filter((u) => u.quest);
    expect(only.map((u) => u.id).sort()).toEqual(['u_cobaltbough', 'u_fenn_tally']);
    expect(UNIQUE.u_cobaltbough.base).toBe('staff');
    expect(UNIQUE.u_fenn_tally.base).toBe('ring');
    const r = new RNG(99);
    for (let i = 0; i < 4000; i++) {
      const it = rollSpecialDrop(r, 70, 'elite' as never, 150);
      if (it?.uniqueId) expect(only.some((u) => u.id === it.uniqueId)).toBe(false);
    }
  });
  it('R3\'s chase item follows the worn weapon\'s family', () => {
    const g = new Game(newGame('F', 4242), 4242);
    const spec = (QUESTS.find((q) => q.id === 'q_threefold')!.reward.chest as { chase: string; chaseBy: Record<string, string> });
    expect(chaseOf(g, spec)).toBe('u_mournspike');
    g.p.equip.weapon = makeItem(new RNG(1), 'bow', 3, 30, 2);
    expect(chaseOf(g, spec)).toBe('u_whisperwillow');
    g.p.equip.weapon = makeItem(new RNG(1), 'staff', 3, 30, 2);
    expect(chaseOf(g, spec)).toBe('u_cobaltbough');
    g.p.equip.weapon = makeItem(new RNG(1), 'axe', 3, 30, 2);
    expect(chaseOf(g, spec)).toBe('u_mournspike');
  });
});

describe('Q9 R3 "The Threefold Edge" played headless', () => {
  it('three bars at the Banked Forge, then a forged blade, then the claim', () => {
    const T0 = 1_800_000_000_000;
    const g = new Game(newGame('R3', 4242), 4242);
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    g.p.xp.combat = xpForLevel(34);
    expect(questStatus(g, 'q_threefold')).toBe('available');
    expect(accept(g, 'q_threefold')).toBe(true);
    const site = (g.world.places ?? []).find((p) => p.id === 'ar_forge')!;
    g.p.x = site.x + 0.5;
    g.p.y = site.y + 0.5;
    g.wallClock = () => T0 - (T0 % DAY_CYCLE_MS) + DAY_CYCLE_MS * 0.3;
    const heard: string[] = [];
    g.on('toast', (t: string) => heard.push(t));
    g.act('use', 'ar_forge');
    expect(heard.pop()).toContain('three metals');
    addMat(g.p.inv, 'bar_copper', 1);
    addMat(g.p.inv, 'bar_iron', 1);
    g.act('use', 'ar_forge');
    expect(heard.pop()).toContain('one of each');
    addMat(g.p.inv, 'bar_cobalt', 1);
    g.act('use', 'ar_forge');
    expect(questStatus(g, 'q_threefold')).toBe('active');
    expect(g.p.quests!.a.q_threefold.s).toBe(1);
    g.act('craft', 'helm', 1);
    expect(g.p.quests!.a.q_threefold.s).toBe(1);
    g.act('craft', 'axe', 1);
    expect(questStatus(g, 'q_threefold')).toBe('ready');
    tickQuests(g);
    expect(claim(g, 'q_threefold')).toBe(true);
    expect(questStatus(g, 'q_threefold')).toBe('done');
  });
});

const T9 = 1_800_000_000_000;
const partAt = (part: DayPart, day = 0) => T9 - (T9 % DAY_CYCLE_MS) + DAY_CYCLE_MS * (day + { Dawn: 0.02, Day: 0.3, Dusk: 0.6, Night: 0.8 }[part]);

/** A character past every guided goal at combat level `lvl`, with quest `id` taken. */
function taken(id: string, lvl: number, seed = 4242): Game {
  const g = new Game(newGame('Q9', seed), seed);
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(lvl);
  expect(questStatus(g, id)).toBe('available');
  expect(accept(g, id)).toBe(true);
  return g;
}

describe('Q9 R4 "Company for the Stones" played headless', () => {
  const R4 = 'q_ring_company';
  /** Stand in the first stone ring at `ms` (the moon's tick, forced past its throttle). */
  const standIn = (g: Game, ms: number, ring = g.world.rings[0]) => {
    g.wallClock = () => ms;
    g.p.x = ring.x + 0.5;
    g.p.y = ring.y + 1.5;
    moonTick(g, ms, true);
  };

  it('a carved talisman, then a stone ring at Night: by day the near miss, bare-necked the stones say so, then the claim', () => {
    const g = taken(R4, 30);
    const heard: string[] = [];
    g.on('toast', (t: string) => heard.push(t));
    expect(g.world.rings.length).toBeGreaterThan(0);
    // not on the step yet: a ring says nothing
    standIn(g, partAt('Night'));
    expect(heard).toEqual([]);
    g.act('carve', 'ring', 1);
    expect(g.p.quests!.a[R4].s).toBe(1);
    // no talisman worn: the stones want one
    const day = partAt('Day', 1);
    standIn(g, day);
    expect(heard.pop()).toBe(RING_BARE);
    // worn, by day: the step's own near miss, and only once while nothing changes
    g.p.equip.ring = makeTalisman(new RNG(3), TALISMANS[0], 30, 1);
    standIn(g, day);
    expect(heard.pop()).toBe(QUEST[R4].steps[1].miss!.time);
    standIn(g, day + 1000);
    expect(heard).toEqual([]);
    // away from every ring at Night: nothing
    g.p.x = g.world.rings[0].x + 12;
    g.wallClock = () => partAt('Night', 1);
    moonTick(g, partAt('Night', 1), true);
    expect(questStatus(g, R4)).toBe('active');
    // night falls while standing in the ring: the stones have company
    standIn(g, day);
    standIn(g, partAt('Night', 1));
    expect(questStatus(g, R4)).toBe('ready');
    tickQuests(g);
    expect(claim(g, R4)).toBe(true);
    expect(questStatus(g, R4)).toBe('done');
    // done: the rings say nothing more
    heard.length = 0;
    standIn(g, partAt('Night', 2));
    expect(heard.filter((t) => t === RING_BARE)).toEqual([]);
  });

  it('under a full moon the Moonlit Vigil comes twice as long', () => {
    let full = -1;
    for (let d = 0; d < 12 && full < 0; d++) if (isFullMoonNight(partAt('Night', d))) full = d;
    expect(full).toBeGreaterThanOrEqual(0);
    const g = taken(R4, 30);
    g.act('carve', 'ring', 1);
    g.p.equip.amulet = makeTalisman(new RNG(4), TALISMANS[0], 30, 1);
    standIn(g, partAt('Night', full));
    expect(questStatus(g, R4)).toBe('ready');
    const vigil = g.p.tonics!.find((t) => t.id === MOON_BOON)!;
    expect(vigil.until).toBe(g.now + BOONS[MOON_BOON].buff.dur * RING_VIGIL_MUL);
    // on any other night: no vigil from the quest
    const g2 = taken(R4, 30);
    g2.act('carve', 'ring', 1);
    g2.p.equip.amulet = makeTalisman(new RNG(4), TALISMANS[0], 30, 1);
    standIn(g2, partAt('Night', full + 1));
    expect(questStatus(g2, R4)).toBe('ready');
    expect((g2.p.tonics ?? []).some((t) => t.id === MOON_BOON)).toBe(false);
  });
});

describe('Q9 R5 "The Sleeper\'s Count": the loose flagstone on Hollow Stair depth 12', () => {
  const R5 = 'q_sleepers_count';
  const FLAG = 'dg_flagstone';

  it('is a hidden thing of depth 12 with no host place, and lies on every floor 12 in a quiet, reachable corner', () => {
    expect(DELVE_HIDDEN.map((h) => h.id)).toEqual([FLAG]);
    expect(HIDDEN_DEF[FLAG].depth).toBe(12);
    expect(HIDDEN_DEF[FLAG].host).toBeUndefined();
    expect(PLACE[FLAG]).toBeUndefined();
    for (let k = 0; k < 40; k++) {
      const seed = (k * 2654435761) >>> 0;
      const f = generateFloor(12, seed);
      expect(f.world.hidden.map((h) => h.id), `seed ${seed}`).toEqual([FLAG]);
      const h = f.world.hidden[0];
      expect(f.world.walkable(h.x, h.y)).toBe(true);
      expect(bfs(f.world, f.start[0], f.start[1])[f.world.idx(h.x, h.y)]).toBeGreaterThan(0);
      for (const p of [f.start, f.stairs, f.chest]) expect(Math.max(Math.abs(p[0] - h.x), Math.abs(p[1] - h.y))).toBeGreaterThan(1);
      // the same floor again: the same spot; a sigil's floor 12 too
      expect(generateFloor(12, seed).world.hidden).toEqual(f.world.hidden);
      expect(generateFloor(12, seed, 'sigil_gloam').world.hidden).toEqual(f.world.hidden);
      for (const d of [11, 13]) expect(generateFloor(d, seed).world.hidden).toEqual([]);
    }
  });

  it('the pages give up his count while it runs; floor 12 shows the flagstone only on its step; lifting it finishes the quest', () => {
    const g = taken(R5, 50);
    const chat: string[] = [];
    g.on('chat', (m: { text: string }) => chat.push(m.text));
    // a weighted page, read or not, gives up the tally while the quest runs
    const page = (g.world.places ?? []).find((p) => p.id === 'ww_page_a')!;
    g.p.x = page.x + 0.5;
    g.p.y = page.y + 0.5;
    usePlace(g, page);
    usePlace(g, page);
    expect(chat.filter((t) => t.includes(SLEEPER_TALLY[0])).length).toBe(2);
    expect(chat.filter((t) => t === SLEEPER_TALLY[1]).length).toBe(2);
    // step 1 not done: floor 12 hides it
    const seed = 777;
    enterDelve(g, 12, seed);
    expect(g.world.hidden!.length).toBe(1);
    expect(hiddenSites(g)).toEqual([]);
    leaveDelve(g);
    // down to 12 (the deepest floor counts), then the floor shows it, and only there
    g.p.deepest = 12;
    tickQuests(g);
    expect(g.p.quests!.a[R5].s).toBe(1);
    enterDelve(g, 11, seed);
    expect(hiddenSites(g)).toEqual([]);
    leaveDelve(g);
    expect(hiddenSites(g)).toEqual([]);
    enterDelve(g, 12, seed);
    const [h] = hiddenSites(g);
    expect(h?.id).toBe(FLAG);
    expect(hiddenAt(g, h.x, h.y)).toBe(h);
    expect(g.walkTo(h.x, h.y)).toBe(true);
    g.p.x = h.x + 4.5;
    g.p.y = h.y + 0.5;
    expect(searchHidden(g, h)).toBe('far');
    g.p.x = h.x + 0.5;
    expect(searchHidden(g, h)).toBe('opened');
    expect(chat).toContain(HIDDEN_DEF[FLAG].opened);
    expect(questStatus(g, R5)).toBe('ready');
    expect(hiddenSites(g)).toEqual([]);
    leaveDelve(g);
    tickQuests(g);
    expect(claim(g, R5)).toBe(true);
    expect(questStatus(g, R5)).toBe('done');
    // done: the pages are only stones again
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    g.p.x = page.x + 0.5;
    g.p.y = page.y + 0.5;
    usePlace(g, page);
    expect(toasts).toContain('Only the stone is left. You have read this page.');
  });
});

it('no rite and no riddle sends anyone to the Greenwood, a land the realm does not have: the same words serve both worlds', () => {
  expect(JSON.stringify([RITES, RIDDLE_SITES])).not.toContain('Greenwood');
});
