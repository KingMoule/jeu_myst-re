// Q9 part 1: chapter 2's data and words (docs/design/quests.md §3): the rites, the week's riddle templates, the quest chat
// lines, the quest-only uniques, and R3 played headless. The clue lint for the six quests is tests/questtext.test.ts.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame } from '../src/game/save';
import { RNG } from '../src/core/rng';
import { xpForLevel } from '../src/data/skills';
import { MAT } from '../src/data/items';
import { PLACE } from '../src/data/places';
import { SEASONS } from '../src/data/seasons';
import { UNIQUE, UNIQUES } from '../src/data/uniques';
import { KEEPSAKE } from '../src/data/homestead';
import { QUESTS } from '../src/data/quests';
import { RIDDLE_FRAMES, RIDDLE_PARTS, RIDDLE_SITES, RITES, RITE_BY_SEASON, riddleClue, riddleNudges } from '../src/data/questrites';
import { QUEST_BY_ID, QUEST_CLAIM_EXTRA, QUEST_TALK } from '../src/data/questchat';
import { DAY_CYCLE_MS, type DayPart } from '../src/render/daylight';
import { rollSpecialDrop } from '../src/game/sets';
import { accept, claim, questStatus, tickQuests } from '../src/game/quests';
import { chaseOf } from '../src/game/questrewards';
import { makeItem } from '../src/game/loot';
import { addMat } from '../src/game/inventory';
import { GOAL_ORDER } from '../src/game/goals';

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
    const ids = new Set(QUESTS.map((q) => q.id));
    for (const id of Object.keys(QUEST_BY_ID)) expect(ids.has(id), id).toBe(true);
    // chapter 2 has a claim line each; riddles with a tale-given hint have nudge lines
    for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count', 'q_masons_debt', 'q_kiln_letters', 'q_borrowed_beat']) expect(QUEST_BY_ID[id].claim.length, id).toBeGreaterThanOrEqual(2);
    for (const id of ['q_threefold', 'q_ring_company', 'q_sleepers_count']) expect(QUEST_BY_ID[id].nudge!.length, id).toBeGreaterThanOrEqual(2);
    expect(Object.keys(QUEST_TALK).sort()).toEqual(['accept', 'claim', 'ready', 'step']);
  });
  it('never hand over a riddle\'s answer (no item or place of its facts, no numbers)', () => {
    for (const d of QUESTS.filter((q) => q.kind === 'riddle' && q.id !== 'q_red_hour' && q.id !== 'q_drowned_asks')) {
      const mine = (QUEST_BY_ID[d.id]?.claim ?? []).concat(QUEST_BY_ID[d.id]?.nudge ?? []);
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
