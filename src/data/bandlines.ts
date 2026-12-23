// What an adventurer who goes out with a player says (docs/design/realm-parties.md §1, §2.7), and why they would come in the
// words of a card's row. Six lines for each moment, two of each tone (tests/band-lines.test.ts). Never on a screen: weight,
// present, purpose, lead, a share in per cent. A line says only what is sure: a named beast may be a man (no "it", no "he"),
// and an outing that is remembered may have ended before its twelve or before the beast fell (no greeting claims either).
import type { RNG } from '../core/rng';
import type { Why } from '../game/realm/bandkit';
import type { Personality } from './names';

/** §2.1's table: "Mara: heading there anyway". */
export const WHY_WORDS: Readonly<Record<Why, string>> = {
  way: 'heading there anyway',
  beast: 'wants a go at it',
  friend: 'glad of your company',
  before: 'went out with you before',
  fight: 'out for a fight anyway',
  coin: 'short of coin',
  goods: 'needs {of}',
  save: 'saving for {of}',
};
/** Why they would come, on a card's row: "Mara: saving for a fine Copper Helm". */
export const whyWords = (o: { why: Why; of?: string }): string => WHY_WORDS[o.why].replace('{of}', o.of ?? 'something');

/** How they speak: `easy` and warm, `dry`, `blunt` and short. */
export type BandTone = 'easy' | 'dry' | 'blunt';
export const TONE: Readonly<Record<Personality, BandTone>> = { casual: 'easy', gatherer: 'easy', crafter: 'dry', merchant: 'dry', hunter: 'blunt', grinder: 'blunt' };

/**
 * A moment, and the slots its lines may use besides `{p}`, the player's name (every line does without what is not listed).
 * - `joined_<why>`: the yes. `{mobs}`: the beasts of the tally ("Hedge Bandits"), or the named beast's name. Of `joined_goods` and
 *   `joined_save` also `{of}`: the good they need ("Weaver Silk"), what they save for ("a fine Copper Helm": never first in a line).
 * - `hurt`: under 20% health or without food, they step back. `fell`: they were struck down and are home.
 * - `twelve`: the tally is full. `{mobs}`. `down`: the named beast fell. `{beast}`: its name.
 * - `rare`: they found a rare piece or better. `{item}`: its name, brackets and all.
 * - `sits`: the player is still, they sit down. `bored`: still for five minutes, they leave. `warns`: too long apart, they part soon.
 * - `parts`: the outing is over, they go to sell what they won.
 * - `greetTally` `{mobs}`, `greetBeast` `{beast}`: on a later day in the town, what was done together.
 */
export type BandMoment = `joined_${Why}` | 'hurt' | 'spent' | 'home' | 'fell' | 'twelve' | 'down' | 'rare' | 'sits' | 'bored' | 'warns' | 'parts' | 'greetTally' | 'greetBeast';
export type ToneLines = Readonly<Record<BandTone, readonly string[]>>;

export const BAND_LINES: Readonly<Record<BandMoment, ToneLines>> = {
  joined_way: {
    easy: ['{mobs}? I was going that way.', 'That is my road too, {p}. Better with company.'],
    dry: ['I was headed there anyway. You may as well have me.', 'Same road, same hour. It would be odd to walk it ten steps apart.'],
    blunt: ['{mobs}? My way too. Walk.', 'Going there already. After you.'],
  },
  joined_beast: {
    easy: ['{mobs}! I hoped somebody would ask.', 'I have wanted a go at {mobs} for a while. Coming, {p}!'],
    dry: ['{mobs}? Everybody talks. I would rather go and see.', '{mobs}. Sensible people stay home. Give me a moment.'],
    blunt: ['{mobs}? I want a go at that one.', '{mobs}. Finally. Do not start without me.'],
  },
  joined_friend: {
    easy: ['With you, {p}? Gladly.', 'You need not ask twice, {p}. You hardly need ask once.'],
    dry: ['For you, {p}, I will even hurry.', 'I have had worse company, {p}. Most of it, in fact.'],
    blunt: ['You, {p}? Yes.', 'Anybody else, I would think about it. Coming.'],
  },
  joined_before: {
    easy: ['Out again, {p}? I am with you.', 'I was hoping we were not done, you and I.'],
    dry: ['Again, {p}? My boots had only just forgiven you.', 'Last time did not put me off. Let us try once more.'],
    blunt: ['Same as before, {p}. You walk, I follow.', 'You again. Good.'],
  },
  joined_fight: {
    easy: ['I was off to a fight anyway. Yours sounds better, {p}.', 'One fight is as good as another, and this one has you in it.'],
    dry: ['I had a fight picked out already. It will keep.', 'I meant to hit something today. You have saved me choosing.'],
    blunt: ['I was after a fight anyway. Yours will do.', 'A fight is a fight. Go on, I am behind you.'],
  },
  joined_coin: {
    easy: ['I could use the coin, {p}, and the walk.', 'My purse is all lining today. Yes, please.'],
    dry: ['My purse and I have talked it over. We are coming.', 'I would say it is not about the coin. It is about the coin.'],
    blunt: ['I am short. I will come.', 'Coin is coin. Let us go.'],
  },
  joined_goods: {
    easy: ['I am all out of {of}, {p}. You come just in time!', 'I need {of}, and here you are. Lucky me.'],
    dry: ['The bench wants {of}. It never asks where I get it.', 'I could buy {of} at the Post. I could also have some fun. Coming.'],
    blunt: ['I need {of}. Walk.', 'Short of {of}. Not for long.'],
  },
  joined_save: {
    easy: ['I am saving for {of}, {p}. Every coin helps!', 'Do you know how long I have wanted {of}? Coming!'],
    dry: ['Standing here will not buy me {of}. I will come.', 'I am saving for {of}. My purse has not been told.'],
    blunt: ['I want {of}. That costs. Coming.', 'Saving for {of}. I need the work.'],
  },
  hurt: {
    easy: ['I need a moment, {p}. Only a moment.', 'That one hurt. Let me get my breath.'],
    dry: ['I am stepping back before I am carried back.', 'Most of me would like a short rest.'],
    blunt: ['Hurt. Stepping back.', 'Cover me, {p}. I need air.'],
  },
  spent: {
    easy: ['My lunch is gone, {p}. I will stay behind you until I feel better.', 'Nothing left to eat! Let me hang back a little.'],
    dry: ['I have eaten everything I brought. I will admire you from further off.', 'My bag is empty and I am not well. I shall stand back a while.'],
    blunt: ['Out of food. Hanging back.', 'No food left. I stay behind you till I mend.'],
  },
  home: {
    easy: ['I cannot go on, {p}. I am going home while I can walk.', 'That is all I have in me today. Be careful, {p}!'],
    dry: ['I would like to be carried home tomorrow, not today. I am off, {p}.', 'Hurt, and nothing to eat. I know when a day is over, {p}.'],
    blunt: ['Done in, {p}. Going home.', 'Hurt, no food. I walk while I can.'],
  },
  fell: {
    easy: ['I fell, {p}. I am home, and in one piece. Another day.', 'That is me done, {p}. Sorry to leave you out there.'],
    dry: ['I fell. The ceiling here is very familiar.', 'I meant to come home today, {p}. Only not like that.'],
    blunt: ['I fell. Another day.', 'Down. My own fault. Go on without me.'],
  },
  twelve: {
    easy: ['That is twelve. Good hunting, {p}.', 'Twelve, {p}! I lost count at seven and hoped.'],
    dry: ['Twelve {mobs}. The wardens can put their chalk down.', 'That makes twelve. I counted twice, so nobody else has to.'],
    blunt: ['Twelve. Done.', 'Twelve down, {p}. Clean work.'],
  },
  down: {
    easy: ['{beast} is down! Well fought, {p}.', 'We did it, {p}. We really did. {beast}!'],
    dry: ['{beast} is down. I will be insufferable about this.', 'So that was {beast}. I expected to enjoy it less.'],
    blunt: ['{beast} is down. Good.', 'Down. Well struck, {p}.'],
  },
  rare: {
    easy: ['Oh, look at this: {item}!', '{item}! I could dance.'],
    dry: ['{item}. I shall try to look modest.', 'Well, now. {item}.'],
    blunt: ['{item}. Mine.', 'Look: {item}. Worth the walk.'],
  },
  sits: {
    easy: ['I will sit a while. No hurry, {p}.', 'Let us catch our breath. The road will keep.'],
    dry: ['If we are stopping, I am sitting.', 'My feet have asked for a word. Take your time.'],
    blunt: ['Sitting. Say when.', 'Stopping? Good. My feet hurt.'],
  },
  bored: {
    easy: ['I will leave you to it, {p}. It was good to be out.', 'You look settled, {p}. I will get along now.'],
    dry: ['I have counted every stone here, {p}. I will be off.', 'A fine place to stand, {p}, and I have stood in it. I am off.'],
    blunt: ['Long enough, {p}. I am going.', 'Nothing doing here. Off I go.'],
  },
  warns: {
    easy: ['Where are you, {p}? I cannot wait much longer.', 'I am still here, {p}, but I will have to go soon.'],
    dry: ['One of us is lost, {p}. I will wait a little longer to learn who.', 'I am still waiting, {p}. I am not known for it.'],
    blunt: ['Where are you, {p}? I go soon.', 'I will not wait all day, {p}. Hurry.'],
  },
  parts: {
    easy: ['I have things to sell. Until next time, {p}.', 'I am off to the Post, {p}. Come and find me again.'],
    dry: ['The Post will not haggle with itself. Until next time.', 'My bags want a word with the Post. It was a pleasure, {p}.'],
    blunt: ['Off to sell. Good company, {p}.', 'That is me. Ask again, {p}.'],
  },
  greetTally: {
    easy: ['{p}! It was {mobs}, was it not? I never forget good company.', 'There you are, {p}! I still look over my shoulder for {mobs}.'],
    dry: ['Ah, {p}. The {mobs} have not written to complain.', '{p}! Each time I tell it, the {mobs} get bigger.'],
    blunt: ['{p}. You, me, {mobs}. I remember.', '{p}! I have walked with worse. Ask the {mobs}.'],
  },
  greetBeast: {
    easy: ['{p}! I still think of {beast}. So do my knees.', 'There you are, {p}! {beast}, you and I. I would go again.'],
    dry: ['Ah, {p}. I still check behind the door for {beast}.', '{p}! I have stopped telling people about {beast}. They asked me to.'],
    blunt: ['{p}. You stood up to {beast}. I saw it.', '{p}! Find me another like {beast}.'],
  },
};

/** What `pers` says at that moment: one of their tone's lines, the slots filled. One roll. */
export function bandLine(r: RNG, moment: BandMoment, pers: Personality, slots: Readonly<Record<string, string | number>>): string {
  let t = r.pick(BAND_LINES[moment][TONE[pers]]);
  for (const k in slots) t = t.split(`{${k}}`).join(String(slots[k]));
  return t;
}
