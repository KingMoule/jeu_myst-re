// The Marchbook's words (docs/design/wiki.md §4, §6, §8), read from every file of src/data/wiki/: all five sections of every
// article, their lengths, the never-list and every link. A failure lists each fault by file, article and section.
// One file alone: npx vitest run tests/wikiwords.test.ts -t green.ts
import { describe, expect, it } from 'vitest';
import { NODE_AIMS } from '../src/data/aims';
import { HABITS } from '../src/data/beastlore';
import { CROPS, SHADE_CROPS } from '../src/data/crops';
import { FIRST_LANDS } from '../src/data/firstlands';
import { MAT, NODE_DEFS } from '../src/data/items';
import { PEATMAW } from '../src/data/keepingpool';
import { CLAYS, WARES } from '../src/data/kiln';
import { ALL_LORES, LORE_BY_KIND } from '../src/data/lore';
import { MONSTER, RIFT_BOSSES, ZONES } from '../src/data/monsters';
import { PLACES } from '../src/data/places';
import { PLAYER_RECIPES } from '../src/data/recipes';
import { SEASONS } from '../src/data/seasons';
import { SKILL_BY_ID } from '../src/data/skills';
import { BOSS_HORN, ELITE_FANG } from '../src/data/talismans';
import { TRAP_TIERS } from '../src/data/trapping';
import { UNIQUES } from '../src/data/uniques';
import { WB_TROPHY, WORLD_BOSSES } from '../src/data/worldbosses';

type Book = Record<string, Record<string, string>>;

// ------------------------------------------------------------------ which articles stand where (§8)

const ids = (kind: string, keys: string) => keys.split(' ').map((k) => `${kind}.${k}`);
const LOTS: Record<string, string[]> = {
  'green.ts': ids('beast', 'moss_slime boar wolf bandit thicket_whelp bramblekite mossweaver snagroot stonebrow_ram shingle_urchin reedback_snapper whinhare wat_coppersmile old_clatterjack gristlejaw'),
  'fen.ts': ids('beast', 'toad lurker husk mud_gulper fen_leaper siltcoil fen_tender hollin_stag filchbrock lampmoth hackthorn thrumgill'),
  'bosses.ts': ids('boss', 'wb_mossback wb_murkmother wb_kilnheart wb_shepherd rb_maw rb_veyr rb_gorrath rb_hollowbone rb_bell gw_den mf_pool stair_warden'),
  'ash.ts': ids('beast', 'imp golem raider ember_skulk kindlehound slagheaver sootshell cinder_mole ashrunner cairnback slagyoke ashbanner_vell'),
  'snow.ts': ids('beast', 'wraith troll stalker drift_lurker snowheaver hoarwisp rime_bulwark'),
  'grown.ts': ids('res', 'fish_minnow fish_trout fish_pike fish_glow herb_dawnpetal herb_mirewort herb_emberthistle herb_rimebell crop_hearthroot crop_moonbarley crop_cinderpepper crop_frostgourd warren_thistlehog warren_mirevole warren_smoulderfox warren_rimeowl'),
  'dug.ts': ids('res', 'tree_pine tree_oak tree_ash tree_iron rock_copper rock_iron rock_cobalt rock_star crag_field crag_slate clay_red clay_blue'),
  'trades.ts': [...ids('skill', 'combat logging mining fishing herbalism cultivation trapping'), ...ids('land', '1 2 3 4')],
  'crafts.ts': ids('skill', 'smithing cooking woodcraft alchemy enchanting talismanry leatherwork stonewright kilncraft'),
};

/** Every article the game's tables call for (§1.1): a new row there is named here until its words are written. */
const FROM_TABLES: string[] = [
  ...Object.keys(MONSTER).map((k) => `beast.${k}`),
  ...[...WORLD_BOSSES, ...RIFT_BOSSES].map((b) => `boss.${b.id}`),
  ...ids('boss', 'gw_den mf_pool stair_warden'),
  ...ALL_LORES.map((l) => `res.${l.node}`),
  ...NODE_DEFS.filter((d) => d.id.startsWith('crag_')).map((d) => `res.${d.id}`),
  ...Object.keys(CLAYS).map((k) => `res.${k}`),
  ...Object.keys(SKILL_BY_ID).map((k) => `skill.${k}`),
  ...ZONES.filter((z) => z.id > 0).map((z) => `land.${z.id}`),
];
const ARTICLES = new Set([...Object.values(LOTS).flat(), ...FROM_TABLES]);

// ------------------------------------------------------------------ what a thing can give (§4: never named in its words)

/** The plain yields, which may be named. */
const PLAIN = new Set<string>([...NODE_DEFS.map((d) => d.yields), ...CROPS.map((c) => c.id), ...TRAP_TIERS.map((t) => t.good), ...Object.keys(CLAYS)]);
const names = (goods: string[]) => goods.map((id) => MAT[id]?.name).filter((n): n is string => !!n);
const warrenOf = (key: string) => TRAP_TIERS.find((t) => key === `warren_${t.critter}`);

/** The goods and critters a gathering kind gives beside its plain yield. */
function resGives(key: string): string[] {
  const goods: string[] = [];
  const lore = LORE_BY_KIND[key];
  if (lore) goods.push(lore.curio);
  const node = NODE_DEFS.find((d) => d.id === key);
  if (node) {
    goods.push(...NODE_AIMS.filter((a) => a.node === key).map((a) => a.id));
    goods.push(...SEASONS.filter((s) => s.skill === node.skill).map((s) => s.mat));
    const next = NODE_DEFS.find((d) => d.skill === node.skill && d.tier === node.tier + 1);
    if (next) goods.push(next.yields);
  }
  const crop = CROPS.find((c) => c.id === key);
  if (crop) goods.push(crop.seed);
  const warren = warrenOf(key);
  if (!warren) return names(goods);
  goods.push(warren.rareGood);
  const [first] = warren.rareCritter.split(' ');
  // ("lantern" alone is a plain word)
  return [...names(goods), warren.rareCritter, ...(first === 'lantern' ? [] : [first])];
}

function skillGives(skill: string): string[] {
  const kinds = [
    ...ALL_LORES.filter((l) => (l.skill ?? NODE_DEFS.find((d) => d.id === l.node)?.skill) === skill).map((l) => l.node),
    ...NODE_DEFS.filter((d) => d.skill === skill && !LORE_BY_KIND[d.id]).map((d) => d.id),
  ];
  const made: string[] = [];
  for (const r of PLAYER_RECIPES.filter((x) => x.skill === skill)) {
    if (r.outMat && !PLAIN.has(r.outMat.id)) made.push(...names([r.outMat.id]));
    else if (!r.outMat) made.push(r.name);
  }
  if (skill === 'kilncraft') made.push(...names(WARES.map((w) => w.id)));
  if (skill === 'enchanting') made.push(...names(['mote_faint', 'mote_bright', 'mote_radiant']));
  if (skill === 'cultivation') made.push(...names(SHADE_CROPS.flatMap((c) => [c.id, c.seed])));
  return [...kinds.flatMap(resGives), ...made];
}

function landGives(land: number): string[] {
  const beasts = Object.values(MONSTER).filter((m) => m.zone === land);
  const nodes = NODE_DEFS.filter((d) => d.tier === land).map((d) => d.id);
  const warrens = TRAP_TIERS.filter((t) => t.zone === land).map((t) => `warren_${t.critter}`);
  const fallen = [...beasts.flatMap((m) => m.drops.map((d) => d.id)), ELITE_FANG].filter((id) => !PLAIN.has(id));
  return [...names(fallen), ...[...nodes, ...warrens].flatMap(resGives)];
}

const BOSS_GIVES: Record<string, string[]> = {
  ...Object.fromEntries(WORLD_BOSSES.map((b) => [b.id, [WB_TROPHY, BOSS_HORN]])),
  ...Object.fromEntries(RIFT_BOSSES.map((b) => [b.id, ['rift_ember', BOSS_HORN]])),
  gw_den: [],
  mf_pool: PEATMAW.drops.map((d) => d.id),
  stair_warden: ['warden_shard', ...SHADE_CROPS.map((c) => c.seed)],
};

const UNIQUE_NAMES = UNIQUES.map((u) => u.name.replace(/^The /, ''));

function givenBy(article: string): string[] {
  const [kind, key] = article.split('.');
  const own =
    kind === 'beast' ? names([...(MONSTER[key]?.drops.map((d) => d.id) ?? []), ELITE_FANG])
    : kind === 'boss' ? names(BOSS_GIVES[key] ?? [])
    : kind === 'res' ? resGives(key)
    : kind === 'skill' ? skillGives(key)
    : kind === 'land' ? landGives(Number(key))
    : [];
  return [...new Set([...own, ...UNIQUE_NAMES])];
}

// ------------------------------------------------------------------ names kept to their own article (§4)

/** [name, the articles that may say it]. */
const KEPT: [string, string[]][] = [
  ...WORLD_BOSSES.flatMap((b) => [b.name.replace(/^The /, ''), b.epithet.replace(/^the /, '')].map((n): [string, string[]] => [n, [`boss.${b.id}`]])),
  ...['Mossback:wb_mossback', 'Murkmother:wb_murkmother', 'Vessa:wb_murkmother', 'Hungering Maw:rb_maw', 'Veyr:rb_veyr', 'Gorrath:rb_gorrath', 'Hollowbone:rb_hollowbone', 'Ninth Bell:rb_bell', 'Rootgrubber:gw_den', 'Peatmaw:mf_pool'].map((s): [string, string[]] => {
    const [n, key] = s.split(':');
    return [n, [`boss.${key}`]];
  }),
  ...Object.values(MONSTER).flatMap((m) => {
    if (!m.regional) return [];
    const short = m.regional.title.split(' ').filter((w) => !['Old', 'Wat'].includes(w));
    return [...new Set([m.name, m.regional.title, ...short])].map((n): [string, string[]] => [n, [`beast.${m.id}`]]);
  }),
  // a hidden place: the two that are a boss's own ground may be named there
  ...[...PLACES, ...FIRST_LANDS].map((p): [string, string[]] => [p.name.replace(/^(The|A) /, ''), [`boss.${p.id}`]]),
];

// ------------------------------------------------------------------ the never-list and the lengths (§4)

const NUM = '(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|dozen)';
const NEVER: [string, RegExp][] = [
  ['a digit', /\d+/],
  ['an em dash', /—/],
  ['an interface word', /\b(?:drop(?:s|ped|ping)?|loot(?:s|ed|ing)?|xp)\b/i],
  ['a barred phrase', /\b(?:you will find|legend has it|adventurers?|respawn\w*)\b/i],
  ['a hint that it gives something', /\b(?:what (?:it|they) leaves?|worth the trouble)\b/i],
  ['a level', new RegExp(`\\blevel (?:one|${NUM})\\b|\\b${NUM} levels\\b`, 'i')],
  ['a chance', new RegExp(`%|\\bper ?cent\\b|\\bone (?:in|out of) (?:a |every )?${NUM}\\b|\\bchance in\\b`, 'i')],
  ['a price', new RegExp(`\\b(?:one|${NUM}) (?:gold|coins?)\\b`, 'i')],
  ['a duration', new RegExp(`\\b(?:one|${NUM}) (?:seconds?|minutes?)\\b`, 'i')],
];

/** §4's word counts, a fifth either way. */
const LENGTHS: Record<string, [number, number]> = { look: [16, 42], signs: [24, 60], life: [36, 84], tale: [28, 72], truth: [24, 60] };
const SECTIONS = Object.keys(LENGTHS);

const LINK = /\[\[([^[\]|]+)\|([^[\]]+)\]\]/g;
const nameRe = (name: string) =>
  new RegExp(`(?<![A-Za-z])${name.replace(/s$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ -]/g, '[\\s-]+')}(?:es|s)?(?![A-Za-z])`, 'i');

/** Every fault of one section's words. */
function faultsOf(article: string, section: string, text: string): string[] {
  const out: string[] = [];
  const at = `${article} ${section}`;
  for (const [, to] of text.matchAll(LINK)) if (!ARTICLES.has(to)) out.push(`${at}: link to "${to}", no such article in §8`);
  const plain = text.replace(LINK, '$2').replace(/’/g, "'");
  if (/\[\[|\]\]/.test(plain)) out.push(`${at}: a broken link (the form is [[id|words]])`);
  for (const [what, re] of NEVER) {
    const hit = re.exec(plain);
    if (hit) out.push(`${at}: ${what}, "${hit[0]}"`);
  }
  for (const good of givenBy(article)) {
    const hit = nameRe(good).exec(plain);
    if (hit) out.push(`${at}: names what it can give, "${hit[0]}"`);
  }
  for (const [name, own] of KEPT) {
    if (own.includes(article)) continue;
    const hit = nameRe(name).exec(plain);
    if (hit) out.push(`${at}: "${hit[0]}" outside its own article`);
  }
  return out;
}

/** A beast's look copied word for word from the game (§8) keeps its own length. */
const copiedLook = (article: string, section: string, text: string) => {
  const [kind, key] = article.split('.');
  return kind === 'beast' && section === 'look' && text === (HABITS[key] ?? MONSTER[key]?.lore);
};

function lengthFault(article: string, section: string, text: string): string[] {
  const [lo, hi] = LENGTHS[section];
  const n = text.replace(LINK, '$2').split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
  return (n >= lo && n <= hi) || copiedLook(article, section, text) ? [] : [`${article} ${section}: ${n} words (${lo} to ${hi})`];
}

// ------------------------------------------------------------------ the files

const MODULES = import.meta.glob<{ WORDS?: Book }>('../src/data/wiki/*.ts');
const BOOKS: Record<string, Book> = {};
const BROKEN: Record<string, string> = {};
for (const [path, load] of Object.entries(MODULES)) {
  const file = path.split('/').pop()!;
  if (file === 'index.ts') continue;
  try {
    const words = (await load()).WORDS;
    if (words) BOOKS[file] = words;
    else BROKEN[file] = 'no export WORDS';
  } catch (e) {
    BROKEN[file] = `does not load: ${String(e).split('\n')[0]}`;
  }
}

/** What is not there: the file, its articles, their sections. */
function missingIn(file: string): string[] {
  if (BROKEN[file]) return [`${file}: ${BROKEN[file]}`];
  const book = BOOKS[file];
  if (!book) return [`${file}: not written (${LOTS[file].length} articles)`];
  const out: string[] = [];
  for (const id of LOTS[file]) {
    if (!book[id]) out.push(`${file}: ${id} missing`);
    else {
      const gaps = SECTIONS.filter((s) => !book[id][s]?.trim());
      if (gaps.length) out.push(`${file}: ${id} lacks ${gaps.join(', ')}`);
    }
  }
  return out;
}

/** The faults of what is there: `words` (never-list and links) and `lengths`. */
function faultsIn(file: string): { words: string[]; lengths: string[] } {
  const words: string[] = [];
  const lengths: string[] = [];
  for (const [id, article] of Object.entries(BOOKS[file] ?? {})) {
    const known = LOTS[file] ? ARTICLES.has(id) : id.startsWith('item.') && !!MAT[id.slice(5)];
    if (!known) words.push(`${file}: ${id} is no article of ${LOTS[file] ? '§8' : 'a good'}`);
    else if (LOTS[file] && !LOTS[file].includes(id) && Object.values(LOTS).some((l) => l.includes(id))) words.push(`${file}: ${id} belongs in another file`);
    for (const [section, text] of Object.entries(article)) {
      if (!SECTIONS.includes(section)) words.push(`${file}: ${id}: unknown section "${section}"`);
      else if (text.trim()) {
        words.push(...faultsOf(id, section, text).map((f) => `${file}: ${f}`));
        lengths.push(...lengthFault(id, section, text).map((f) => `${file}: ${f}`));
      }
    }
  }
  return { words, lengths };
}

const none = (faults: string[]) => {
  if (faults.length) expect.fail(`${faults.length} to mend:\n${faults.join('\n')}`);
};

describe('the Marchbook words', () => {
  it('every file and article is written', () => {
    const inLots = new Set(Object.values(LOTS).flat());
    const elsewhere = new Set(Object.values(BOOKS).flatMap((b) => Object.keys(b)));
    none([
      ...Object.keys(LOTS).flatMap(missingIn),
      ...FROM_TABLES.filter((id) => !inLots.has(id) && !elsewhere.has(id)).map((id) => `${id}: a new row of the game's tables, no words anywhere`),
    ]);
  });

  it('the checker catches each rule', () => {
    const bad = (text: string, article = 'beast.wolf') => faultsOf(article, 'life', text).length;
    for (const text of ['It has 4 legs.', 'Grey — and lean.', 'Good loot.', 'Two coins a head.', 'One in ten of them.', 'Its rough hide.', 'Old Mossback knows.', 'By the Bee Tree.', '[[beast.dragon|it]]', '[[beast.boar]]', 'It carries Hearthstride.'])
      expect(bad(text), text).toBeGreaterThan(0);
    expect(bad('A [[beast.boar|boar]] goes to hide, [[boss.wb_mossback|as something older]] did.')).toBe(0);
    expect(bad('Old Mossback wakes.', 'boss.wb_mossback')).toBe(0);
    expect(bad('A pine log floats.', 'res.tree_pine')).toBe(0);
    expect(bad('A sapbound beetle.', 'res.tree_pine')).toBeGreaterThan(0);
  });

  for (const file of new Set([...Object.keys(LOTS), ...Object.keys(BOOKS), ...Object.keys(BROKEN)])) {
    describe(file, () => {
      if (LOTS[file]) it('has all five sections of every article', () => none(missingIn(file)));
      it('keeps to the never-list, and every link leads to an article', () => none(faultsIn(file).words));
      it('keeps to the lengths', () => none(faultsIn(file).lengths));
    });
  }
});
