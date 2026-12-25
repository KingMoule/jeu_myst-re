import { MAT } from '../data/items';
import { ZONES } from '../data/monsters';
import { PERSON } from '../data/townsfolk';
import { QUEST, QUEST_STATE, type QuestState } from '../data/wiki/folk';
import { COLS, FACTS, linked } from '../data/wiki/site';
import type { Game } from './game';
import { OWED_SAY, rewardOf } from './questgives';
import { defOf, questView, type QuestView } from './quests';
import { catsOf, crumbs, fact, own, plain } from './wikikit';
import { ref, type Known } from './wikiknown';
import type { Entry, Navbox, Page, Ref, Row, Section } from './wikitypes';

/**
 * The page of a quest (docs/design/wiki2.md §4.8): what the Questbook has told of it, kept for good. The steps ahead are
 * neither written nor counted; its reward stands here as it stands on the card. DOM-free; reads only.
 */

const state = (v: QuestView): QuestState => (v.status === 'ready' || v.status === 'active' || v.status === 'done' ? v.status : 'available');
export const questState = (g: Game, id: string): QuestState => state(questView(g, id)!);

/** Who gave it, or the place it was found at. */
export function givenBy(g: Game, k: Known, id: string): Ref {
  const def = defOf(g, id)!;
  if ('person' in def.giver && k.entries.has(`person.${def.giver.person}`)) return own(k, `person.${def.giver.person}`, PERSON[def.giver.person].name);
  const said = (def.found ?? '').replace(/^Found /, '');
  return plain(said && said[0].toUpperCase() + said.slice(1));
}

/** "8 to 14", "46+", "Any level": the levels on its card. */
export const questLevel = (v: QuestView): string => v.level.replace(/^Level /, '').replace('-', ' to ');

/** Every good by its name; the longest first in the pattern, and none before one more capital ("a Fenslate Crag"): no name is cut out of a longer one. */
const NAMES = new Map(Object.entries(MAT).map(([id, m]) => [m.name, id]));
const NAMED_GOOD = new RegExp(`(?<![\\p{L}'’-])(${[...NAMES.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})s?(?![\\p{L}'’-]| \\p{Lu})`, 'gu');
/** The words of a quest, each good a link that has a page for this reader. */
const withGoods = (k: Known, text: string): string =>
  text.replace(NAMED_GOOD, (said: string, name: string) => (k.entries.has(`item.${NAMES.get(name)}`) ? linked({ id: `item.${NAMES.get(name)}`, text: said }) : said));

/** The reward as the Questbook's card has it, in every state. */
function rewardSections(g: Game, k: Known, id: string, done: boolean): Section[] {
  const { parts, owed } = rewardOf(g, id, done);
  const rows = parts.map((p): Row => {
    const said = p.words[0].toUpperCase() + p.words.slice(1);
    return { id: p.id, cells: [p.skill ? own(k, `skill.${p.skill}`, said) : said] };
  });
  const out: Section[] = [];
  if (rows.length) out.push({ id: 'reward', title: done ? QUEST.gave : QUEST.gives, table: { id: 'reward', cols: [{ key: 'thing', title: COLS.thing }], rows } });
  if (owed) out.push({ id: 'owed', title: '', text: owed.length ? [OWED_SAY.some, ...owed.map((u) => `${linked(own(k, `unique.${u.id}`, u.name))}: ${u.lore}`)].join('\n') : OWED_SAY.none });
  return out;
}

/** What it is about: the first good it names that has a page for this reader, or else the first of its lands they have been to. */
function pictureOf(k: Known, told: readonly string[], lands: readonly number[]): Page['picture'] {
  const good = /\[\[item\.(\w+)\|/.exec(told.map((t) => withGoods(k, t)).join(' '))?.[1];
  const land = lands.find((z) => k.entries.has(`land.${z}`));
  return good ? { kind: 'item', key: good } : land !== undefined ? { kind: 'land', key: String(land) } : { kind: 'none', key: '' };
}

export function questPage(g: Game, k: Known, e: Entry): Page | null {
  const def = defOf(g, e.key), v = questView(g, e.key);
  if (!def || !v) return null;
  const now = state(v);
  const taken = now !== 'available';
  const lands = (def.zones ?? []).map((z) => own(k, `land.${z}`, ZONES[z].name));
  const sections: Section[] = [];
  if (def.clue) sections.push({ id: 'clue', title: QUEST.clue, text: withGoods(k, def.clue) });
  if (def.gloss?.length) sections.push({ id: 'known', title: QUEST.known, text: withGoods(k, def.gloss.join('\n')) });
  const steps = v.steps.filter((s) => s.state !== 'ahead');
  if (taken && steps.length) {
    sections.push({
      id: 'steps',
      title: QUEST.steps,
      table: {
        id: 'steps',
        cols: [{ key: 'step', title: QUEST.step }, { key: 'state', title: QUEST.state }],
        rows: steps.map((s, i) => ({ id: String(i), cells: [{ line: withGoods(k, s.text) }, s.state === 'current' && v.need && v.need > 1 ? `${v.have ?? 0} of ${v.need}` : QUEST.stepState[s.state]] })),
      },
    });
  }
  if (taken && v.nudges.length) sections.push({ id: 'hints', title: QUEST.hints, text: withGoods(k, v.nudges.join('\n')) });
  sections.push(...rewardSections(g, k, e.key, now === 'done'));
  if (now === 'done') sections.push({ id: 'story', title: QUEST.story, text: def.journal });
  const given = givenBy(g, k, e.key);
  return {
    entry: e,
    crumbs: crumbs(k, 'list.quests'),
    picture: pictureOf(k, [...(taken ? steps.map((s) => s.text) : []), def.clue ?? ''], def.zones ?? []),
    ...(now === 'done' && { gilt: true }),
    facts: [
      ...fact(FACTS.level, questLevel(v)),
      ...fact(FACTS.land, lands.length > 1 ? lands : lands[0]),
      ...fact(given.id ? QUEST.by : QUEST.found, given.text ? given : undefined),
      ...fact(QUEST.state, QUEST_STATE[now]),
    ],
    lead: QUEST.lead({ title: e.title, kind: def.kind, state: now }),
    ...(!taken && { stub: QUEST.stub }),
    sections,
    nav: navOf(g, k),
    see: given.id ? [given] : [],
    cats: catsOf(k, e),
  };
}

/** All the reader's quests, by how they stand. */
function navOf(g: Game, k: Known): Navbox[] {
  const by = new Map<QuestState, Ref[]>();
  for (const x of k.listed) if (x.kind === 'quest') by.set(questState(g, x.key), [...(by.get(questState(g, x.key)) ?? []), ref(k, x.id)!]);
  return [{ title: QUEST.others, rows: (Object.keys(QUEST_STATE) as QuestState[]).flatMap((s) => (by.has(s) ? [{ label: QUEST_STATE[s], refs: by.get(s)! }] : [])) }];
}
