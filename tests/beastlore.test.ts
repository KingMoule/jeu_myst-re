// Monster lore, the module (docs/design/monster-lore.md, ticket A1). Release B's things are staged here on a cloned def
// ({ ...MONSTER.siltcoil, lean, carry }) or by BEAST_TUNING, put back in afterEach.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BEAST_AT, SHED_BEFORE, beastAt, howOften, oddsWords } from '../src/data/beastlore';
import { BASE, MAT } from '../src/data/items';
import { MONSTER, type MonsterDef } from '../src/data/monsters';
import { ROOTGRUBBER } from '../src/data/places';
import { UNIQUE } from '../src/data/uniques';
import { adoptBeasts, beastBadge, beastKills, beastLands, beastPage, beastRank, carryChance, favouring, noteBeast, noteDrop, noteHearsay, rollCarried, sourcesOf } from '../src/game/beastlore';
import { Game, type Monster } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { tele } from '../src/game/telemetry';

describe('monster lore: scales and words (wave 0)', () => {
  it('a kind reads its rank on its own scale', () => {
    expect(beastAt(MONSTER.siltcoil)).toBe(BEAST_AT.common);
    expect(beastAt(MONSTER.wolf)).toBe(BEAST_AT.quick);
    expect(beastAt(MONSTER.fen_tender)).toBe(BEAST_AT.camp);
    expect(beastAt(MONSTER.gristlejaw)).toBe(BEAST_AT.named);
    const p = newGame('T').player;
    expect(beastRank(p, 'wolf')).toBe(0);
    p.beasts = { wolf: 100, siltcoil: 100, gristlejaw: 3 };
    expect([beastRank(p, 'wolf'), beastRank(p, 'siltcoil'), beastRank(p, 'gristlejaw')]).toEqual([4, 3, 2]);
  });
  it('kills come from the play data: elites too, halves not', () => {
    const g = new Game(newGame('T'));
    Object.assign(tele(g.s).p.kills, { wolf: 30, 'wolf*': 1, hoarwisp: 4 });
    expect([beastKills(g, 'wolf'), beastKills(g, 'hoarwisp'), beastKills(g, 'boar')]).toEqual([31, 2, 0]);
  });
  it('odds are words', () => {
    expect([0.65, 0.5, 0.4, 0.35, 0.3, 0.07, 0.03, 0.015].map(oddsWords)).toEqual(['about 2 in 3', 'about 1 in 2', 'about 2 in 5', 'about 1 in 3', 'about 1 in 3', 'about 1 in 14', 'about 1 in 35', 'about 1 in 65']);
    expect([0.4, 0.15, 0.05, 0.04].map(howOften)).toEqual(['often', 'now and then', 'seldom', 'rarely']);
  });
});

// kinds staged for a test (release B's `lean`, `carry` and rare rows), put back after it
const released = new Map<string, MonsterDef>();
const stage = (id: string, extra: Partial<MonsterDef>): MonsterDef => {
  if (!released.has(id)) released.set(id, MONSTER[id]);
  return (MONSTER[id] = { ...MONSTER[id], ...extra });
};
afterEach(() => {
  for (const [id, def] of released) MONSTER[id] = def;
  released.clear();
  vi.restoreAllMocks();
});

const game = () => new Game(newGame('T', 7), 7);
const foe = (g: Game, id: string, extra: Partial<Monster> = {}): Monster => Object.assign(g.spawnLoose(MONSTER[id], 30, g.p.x, g.p.y), extra);
const elite = { mods: [], title: 'X', shield: 0, shieldTimer: 0, enraged: false, atkMul: 1, color: '#fff' };
const heard = (g: Game, ev: string): string[] => {
  const got: string[] = [];
  g.on(ev, (v: string) => got.push(v));
  return got;
};
const newNotes = (g: Game) => g.floaters.filter((f) => f.text.startsWith('New in your notes')).map((f) => f.text);

describe('monster lore: the notes (A1)', () => {
  it('for each kind and rank, the JSON of beastPage holds no id and no name of a dark box, with the kind given lean, carry and a rare row', () => {
    const g = game();
    let darkSeen = 0;
    for (const id of Object.keys(MONSTER)) {
      const def = stage(id, { lean: ['ring', 'sword'], carry: 'u_bramblecoat', drops: [...MONSTER[id].drops, { id: 'fish_pike', chance: 0.03, min: 1, max: 1 }] });
      const hidden = [
        ...def.drops.map((d) => [d.id, MAT[d.id].name]),
        ...def.lean!.map((b) => [b, BASE[b].name]),
        [def.carry!, UNIQUE[def.carry!].name],
      ];
      for (let rank = 1; rank <= 4; rank++) {
        g.p.beasts = { [id]: beastAt(def)[rank] };
        const page = beastPage(g, id)!;
        expect([page.rank, page.boxes.length]).toEqual([rank, hidden.length]);
        // (a slot and an icon are the silhouette itself: a ring's slot is called ring)
        const json = JSON.stringify({ ...page, boxes: page.boxes.map(({ slot, icon, ...b }) => b) });
        page.boxes.forEach((box, i) => {
          if (!box.dark) return;
          darkSeen++;
          const [what, name] = hidden[i];
          for (const key of ['id', 'name', 'color', 'from', 'qty']) expect(box, `${id} ${rank} ${what}`).not.toHaveProperty(key);
          for (const text of [box.hint, box.note, box.often]) expect(text ?? '').not.toMatch(new RegExp(`\\b${name}\\b`, 'i'));
          expect(json).not.toContain(JSON.stringify(what));
          expect(json).not.toContain(JSON.stringify(name));
        });
        expect(page.dark).toBe(page.boxes.filter((b) => b.dark).length);
        if (rank === 4) expect(page.dark).toBe(0);
      }
    }
    expect(darkSeen).toBeGreaterThan(0);
  });

  it('ranks at 1, 15, 60, 200, on the camp, quick and named scales; counting stops at Steeped and writes nothing more', () => {
    for (const [id, at] of [['siltcoil', [1, 15, 60, 200]], ['fen_tender', [1, 8, 30, 100]], ['wolf', [1, 15, 60, 100]], ['gristlejaw', [1, 3, 8, 20]]] as const) {
      const g = game();
      const toasts = heard(g, 'toast');
      const sounds = heard(g, 'sfx');
      const m = foe(g, id);
      const ups: number[] = [];
      for (let k = 1; k <= at[3]; k++) {
        const before = beastRank(g.p, id);
        noteBeast(g, m);
        if (beastRank(g.p, id) > before) ups.push(k);
      }
      expect(ups).toEqual(at);
      expect(toasts.length).toBe(4);
      expect(sounds).toEqual(['levelup', 'levelup']);
      Object.freeze(g.p.beasts);
      const redraws = heard(g, 'lore');
      noteBeast(g, m);
      expect([g.p.beasts![id], toasts.length, redraws.length]).toEqual([at[3], 4, 0]);
    }
    const g = game();
    const toasts = heard(g, 'toast');
    const m = foe(g, 'siltcoil');
    for (let k = 0; k < 200; k++) noteBeast(g, m);
    expect(toasts).toEqual([
      '📜 A new page in your notes: Siltcoil. Read them under Skills, Lore, Beasts.',
      '📜 Siltcoil: Practised. You know where it lives now.',
      '📜 Siltcoil: Seasoned. You know its goods by name.',
      '📜 Siltcoil: Steeped. Nothing about it is news to you.',
    ]);
  });

  it('an elite and a camp leader give 5, a half 0, a named beast 1; a rift boss, a colossus and a place foe open no page', () => {
    const g = game();
    noteBeast(g, foe(g, 'boar', { elite }));
    noteBeast(g, foe(g, 'husk', { leader: true }));
    noteBeast(g, foe(g, 'hoarwisp', { half: true }));
    noteBeast(g, foe(g, 'gristlejaw', { elite }));
    expect(g.p.beasts).toEqual({ boar: 5, husk: 5, gristlejaw: 1 });
    noteBeast(g, g.spawnBoss(g.p.x, g.p.y, 20, 'Maw', '#000', '#fff'));
    const colossus = g.spawnBoss(g.p.x, g.p.y, 20, 'Colossus', '#000', '#fff');
    colossus.def = { ...colossus.def, id: 'wb_test' };
    noteBeast(g, colossus);
    noteBeast(g, g.spawnLoose(ROOTGRUBBER, 10, g.p.x, g.p.y));
    expect(g.p.beasts).toEqual({ boar: 5, husk: 5, gristlejaw: 1 });
  });

  it('a drop is named at once at Acquainted, with the number of its kill; its news comes once; a good or base the kind does not list is not noted', () => {
    const g = game();
    Object.assign(tele(g.s).p.kills, { wolf: 31 });
    const m = foe(g, 'wolf');
    noteBeast(g, m);
    noteDrop(g, m, 'hide');
    expect(g.p.beastSeen).toEqual({ wolf: { hide: 31 } });
    expect(beastPage(g, 'wolf')!.boxes[0]).toMatchObject({ dark: false, id: 'hide', name: MAT.hide.name, from: 'Your 31st grey wolf' });
    tele(g.s).p.kills.wolf = 40;
    noteDrop(g, m, 'hide');
    noteDrop(g, m, 'essence');
    noteDrop(g, m, 'sword');
    expect(g.p.beastSeen).toEqual({ wolf: { hide: 31 } });
    expect(newNotes(g)).toEqual([`New in your notes: ${MAT.hide.name}`]);
    // (its own row over the player, drawn as bold as the loot's)
    const note = g.floaters.find((f) => f.text.startsWith('New in your notes'))!;
    expect([note.x, note.y, note.small]).toEqual([g.p.x, g.p.y - 2.6, undefined]);
    expect(g.floaters.at(-1)!.of).toBe(g.actor.ref);
  });

  it('the fanfare (toast, rare sound) for a unique and for a good worth twice the mean kill; any other first drop only floats; no draw of g.r', () => {
    const g = game();
    const def = stage('siltcoil', { carry: 'u_bramblecoat', drops: [...MONSTER.siltcoil.drops, { id: 'frost_shard', chance: 0.03, min: 1, max: 1 }] });
    const toasts = heard(g, 'toast');
    const sounds = heard(g, 'sfx');
    const m = foe(g, 'siltcoil');
    const draw = vi.spyOn(g.r, 'next');
    noteDrop(g, m, 'coil_skin');
    noteDrop(g, m, 'essence');
    expect([toasts, sounds]).toEqual([[], []]);
    noteDrop(g, m, 'frost_shard');
    noteDrop(g, m, def.carry!);
    expect(toasts).toEqual([`📜 Siltcoil: a first ${MAT.frost_shard.name}.`, '📜 Siltcoil: a first Bramblecoat.']);
    expect(sounds).toEqual(['rare', 'rare']);
    expect(newNotes(g).length).toBe(4);
    expect(draw).not.toHaveBeenCalled();
  });

  it('without lean and carry the page has goods only (and a signature unique), and no empty box', () => {
    const g = game();
    for (const id of Object.keys(MONSTER)) {
      const def = stage(id, { lean: undefined, carry: undefined });
      for (let rank = 1; rank <= 4; rank++) {
        g.p.beasts = { [id]: beastAt(def)[rank] };
        const page = beastPage(g, id)!;
        expect(page.boxes.map((b) => [b.what, !!b.icon])).toEqual([...def.drops.map(() => ['good', true]), ...(def.carry ? [['unique', true]] : [])]);
        expect(page.nextTells).not.toContain('gear');
      }
    }
  });

  it('hearsay: only a kind already met; in sight or in the party, or to all; a kill of one\'s own replaces it, it never replaces a kill', () => {
    const g = game();
    const far = { id: 'a1', name: 'Wren Tallow', x: g.p.x + 100, y: g.p.y };
    noteHearsay(g, 'wolf', 'hide', far, true);
    expect(g.p.beastSeen).toBeUndefined();
    g.p.beasts = { wolf: 1, boar: 1, toad: 1 };
    noteHearsay(g, 'wolf', 'hide', far, false);
    noteHearsay(g, 'wolf', 'essence', far, true);
    expect(g.p.beastSeen).toBeUndefined();
    noteHearsay(g, 'boar', 'hide', { ...far, x: g.p.x + 3 }, false);
    noteHearsay(g, 'toad', 'hide', far, true);
    vi.spyOn(g.sim.parties, 'partyOf').mockReturnValue({ members: [g.actor.ref, 'a1'] } as never);
    noteHearsay(g, 'wolf', 'hide', far, false);
    expect(g.p.beastSeen).toEqual({ wolf: { hide: 'Wren Tallow' }, boar: { hide: 'Wren Tallow' }, toad: { hide: 'Wren Tallow' } });
    expect(beastPage(g, 'wolf')!.boxes[0]).toMatchObject({ dark: false, told: true, from: 'Wren Tallow had one' });
    Object.assign(tele(g.s).p.kills, { wolf: 2 });
    noteDrop(g, foe(g, 'wolf'), 'hide');
    expect(newNotes(g)).toEqual([`New in your notes: ${MAT.hide.name}`]);
    noteHearsay(g, 'wolf', 'hide', far, true);
    expect(g.p.beastSeen!.wolf.hide).toBe(2);
    expect(beastPage(g, 'wolf')!.boxes[0].told).toBeUndefined();
  });

  it('rollCarried: no draw without carry, for a half, or under its minIlvl; 1% + 0.1% an elite since, 3% + 1% for a named beast; back to 0 when it falls', () => {
    const g = game();
    const plain = foe(g, 'toad', { elite, level: 30 });
    const def = stage('siltcoil', { carry: 'u_bramblecoat' });
    const m = foe(g, 'siltcoil', { elite, level: 19 });
    const draw = vi.spyOn(g.r, 'next');
    expect([plain, foe(g, 'siltcoil', { level: 30 }), foe(g, 'siltcoil', { elite, half: true }), foe(g, 'siltcoil', { elite, level: 18 })].map((x) => rollCarried(g, x))).toEqual([null, null, null, null]);
    expect(draw).not.toHaveBeenCalled();
    expect(g.p.beastDry).toBeUndefined();
    expect(carryChance(g.p, def.id)).toBeCloseTo(0.01);
    // a chunked realm has fewer elites: a dry one counts ten times as much there
    g.p.beastDry = { siltcoil: 10 };
    expect([carryChance(g.p, def.id), carryChance(g.p, def.id, true)]).toEqual([expect.closeTo(0.02), expect.closeTo(0.11)]);
    delete g.p.beastDry;
    draw.mockReturnValueOnce(0.999).mockReturnValueOnce(0.999);
    expect([rollCarried(g, m), rollCarried(g, m)]).toEqual([null, null]);
    expect(draw).toHaveBeenCalledTimes(2);
    expect([g.p.beastDry!.siltcoil, carryChance(g.p, 'siltcoil')]).toEqual([2, expect.closeTo(0.012)]);
    draw.mockReturnValueOnce(0.0119);
    expect(rollCarried(g, m)!.name).toBe('Bramblecoat');
    noteDrop(g, m, 'u_bramblecoat');
    expect(g.p.beastDry!.siltcoil).toBe(0);
    stage('gristlejaw', { carry: 'u_old_wren' });
    expect(carryChance(g.p, 'gristlejaw')).toBeCloseTo(0.03);
    draw.mockReturnValueOnce(0.999);
    rollCarried(g, foe(g, 'gristlejaw', { elite }));
    expect(carryChance(g.p, 'gristlejaw')).toBeCloseTo(0.04);
    expect(carryChance(g.p, 'wolf')).toBe(0);
  });

  it('an old save with play data gets its marks and boxes once, and one line; one without gets nothing; a new game saves none of the three fields', () => {
    const old = newGame('T', 7);
    Object.assign(tele(old).p.kills, { wolf: 10, 'wolf*': 1, boar: 2, hoarwisp: 9, 'hoarwisp*': 1, 'gristlejaw*': 3, rift_boss: 1 });
    const g = new Game(migrate(JSON.parse(JSON.stringify(old))), 7);
    adoptBeasts(g);
    adoptBeasts(g);
    expect(g.p.beasts).toEqual({ wolf: 15, boar: 2, hoarwisp: 8, gristlejaw: 3 });
    expect(g.p.beastSeen).toEqual({ wolf: { hide: 0 } }); // (11 wolves at 0.6 make 3; 4 hoarwisps at 0.35 do not)
    expect(g.chat.filter((c) => c.text.includes('keeping notes')).map((c) => c.text)).toEqual(['You find you have been keeping notes all along: 4 beasts.']);
    expect(beastPage(g, 'wolf')!.boxes[0].from).toBe('From before your notes');
    const fresh = game();
    adoptBeasts(fresh);
    for (const key of ['beasts', 'beastSeen', 'beastDry']) expect(fresh.s.player).not.toHaveProperty(key);
    expect(fresh.chat.some((c) => c.text.includes('keeping notes'))).toBe(false);
  });

  it("an older save's kills say nothing of goods the kind has only had since v0.229.0", () => {
    for (const def of Object.values(MONSTER)) {
      const old = SHED_BEFORE.get(def.id);
      if (old) for (const id of old) expect(MAT[id], `${def.id}: ${id}`).toBeTruthy();
    }
    const g = new Game(newGame('Wick', 5), 5);
    g.p.beasts = undefined;
    g.p.beastSeen = undefined;
    tele(g.s).p.kills = { moss_slime: 1000 };
    adoptBeasts(g);
    expect(MONSTER.moss_slime.drops.length).toBeGreaterThan(1);
    expect(Object.keys(g.p.beastSeen!.moss_slime)).toEqual(['essence']);
  });

  it('damaged fields are mended through migrate, unknown kinds and ids go, nothing is made; a save round-trip keeps all three', () => {
    const load = (fields: object) => {
      const s = newGame('T', 7);
      Object.assign(s.player, fields);
      return migrate(JSON.parse(JSON.stringify(s))).player;
    };
    const p = load({
      beasts: { wolf: 1e9, siltcoil: 3.7, boar: -1, toad: 'x', dragon: 5 },
      beastSeen: { wolf: { hide: 4, essence: 2, bogus: 1 }, siltcoil: { coil_skin: 'Wren Tallow', essence: -1 }, boar: { hide: 1 }, dragon: { hide: 1 } },
      beastDry: { siltcoil: 5000, wolf: 'a', dragon: 1 },
    });
    expect(p.beasts).toEqual({ wolf: 100, siltcoil: 3 });
    expect(p.beastSeen).toEqual({ wolf: { hide: 4 }, siltcoil: { coil_skin: 'Wren Tallow' } });
    expect(p.beastDry).toEqual({ siltcoil: 1000 });
    const broken = load({ beasts: 4, beastSeen: [1], beastDry: 'no' });
    for (const q of [broken, load({})]) for (const key of ['beasts', 'beastSeen', 'beastDry']) expect(q).not.toHaveProperty(key);
    const kept = { beasts: { wolf: 30 }, beastSeen: { wolf: { hide: 0 } }, beastDry: { wolf: 2 } };
    expect(load(kept)).toMatchObject(kept);
  });

  it('two players on one kill each have their own page', () => {
    const g = game();
    const ch = newGame('Bryn', 7).player;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    const m = foe(g, 'wolf');
    noteBeast(g, m);
    noteDrop(g, m, 'hide');
    g.withActor(b, () => {
      expect(beastPage(g, 'wolf')).toBeNull();
      noteBeast(g, m);
      expect(beastPage(g, 'wolf')!.boxes[0].dark).toBe(true);
    });
    expect([g.p.beasts, ch.beasts]).toEqual([{ wolf: 1 }, { wolf: 1 }]);
    expect(beastPage(g, 'wolf')!.boxes[0].dark).toBe(false);
  });

  it('beastLands counts the unmet, realm kinds only on a chunked realm; sourcesOf and favouring list only named boxes; beastBadge in its four states', () => {
    const g = game();
    expect(beastLands(g).map((l) => [l.zone, l.met.length, l.unmet])).toEqual([[1, 0, 8], [2, 0, 7], [3, 0, 8], [4, 0, 7]]);
    g.p.beasts = { bandit: 60, wolf: 1, moss_slime: 1, stonebrow_ram: 1 };
    expect(beastLands(g)[0]).toEqual({ zone: 1, name: 'The Greenwood', met: ['moss_slime', 'wolf', 'bandit'], unmet: 5 });
    (g as { chunked: boolean }).chunked = true;
    // the realm's own regions, by level, under the names its map gives them
    expect(beastLands(g).map((l) => [l.name, l.met.length + l.unmet])).toEqual([
      ['Brindle Vale', 10], ['Sallowmere Levels', 9], ['Gullwick Shore', 2], ['Mirefen', 2], ['Briarholt', 2], ['Ashen Reach', 10], ['Greyfell', 7],
    ]);
    expect(beastLands(g)[0].met).toContain('stonebrow_ram');
    g.p.beasts = { toad: 1, hackthorn: 1 };
    expect(beastLands(g).filter((l) => l.met.length).map((l) => [l.name, l.met])).toEqual([['Sallowmere Levels', ['toad']], ['Briarholt', ['hackthorn']]]);
    g.p.beasts = { bandit: 60, wolf: 1, moss_slime: 1, stonebrow_ram: 1 };

    stage('wolf', { lean: ['boots'] });
    stage('bandit', { lean: ['sword'], carry: 'u_hearthstride', drops: MONSTER.wolf.drops });
    expect(sourcesOf(g.p, 'hide')).toEqual(['Hedge Bandit']);
    expect([sourcesOf(g.p, 'u_hearthstride'), favouring(g.p, 'feet'), favouring(g.p, 'weapon')]).toEqual([[], [], ['Hedge Bandit']]);
    g.p.beastSeen = { wolf: { hide: 1, boots: 'Wren Tallow' } };
    expect(sourcesOf(g.p, 'hide')).toEqual(['Grey Wolf', 'Hedge Bandit']);
    expect(favouring(g.p, 'feet')).toEqual(['Grey Wolf']);

    expect(beastBadge(g, foe(g, 'boar'))).toBe('Not in your notes yet');
    expect(beastBadge(g, foe(g, 'lampmoth'))).toBe(MONSTER.lampmoth.lore);
    expect(beastBadge(g, foe(g, 'wolf'))).toBe('Grey Wolf lore · Acquainted · 1/15');
    g.p.beasts.wolf = BEAST_AT.quick[4];
    expect(beastBadge(g, foe(g, 'wolf'))).toBe('Grey Wolf lore · Steeped');
    expect(beastBadge(g, g.spawnBoss(g.p.x, g.p.y, 20, 'Maw', '#000', '#fff'))).toBe('');
  });
});
