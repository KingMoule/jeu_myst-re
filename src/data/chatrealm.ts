/**
 * Chat bank 5: the shared realm's own news of its adventurers (game/chatfolk.ts and game/chatter.ts `saw`): the homes they
 * put their gold into (game/homes.ts), and who went out with whom (realm/band.ts). The realm's server alone reads it, as it
 * does chattown.ts; shapes and rules are chattalk.ts's. `{home}`: "a cottage"; the first of
 * them is "a room".
 */
import type { Talk, TalkBank } from './chattalk';

const under = (p: string, b: Record<string, Talk>): TalkBank => Object.fromEntries(Object.entries(b).map(([k, v]) => [`${p}.${k}`, v]));

const HOUSE: Record<string, Talk> = {
  /** Their own: they have {home}. */
  mine: {
    slots: 'home',
    one: [
      'I have {home}, and I am standing out here. explain that',
      'the thing about having {home} is that something always drips',
      'I have {home} now. I still sleep in my boots',
      'every nail in it cost me a bruise. {home}. worth it',
      'I have {home} and one chair. guests stand',
      'left the shutters open. {home}, and it is raining in, I just know it',
    ],
    by: {
      merchant: ['{home}. it does not pay rent, it does not move, and I love it. do not tell the others'],
      crafter: ['I have {home}, and I built the shelf myself. the shelf is the good part'],
      grinder: ['{home}. I go there to drop things and leave again'],
      gatherer: ['I have {home}. it is mostly baskets'],
      casual: ['I have {home}! I keep forgetting which door'],
      hunter: ['I have {home}. too quiet. I sleep on the step'],
    },
    many: [
      'A I have {home}, you know|B you have said|A did I say about the window?|B twice',
      'A who lives in when you are out here?|B nobody|A then who shuts the door?|B ...',
      'A come and see it some time. I have {home}|B is there supper?|A there is a table|B that is not the same',
      'A:c my roof does not leak|B it has not rained|A:c do not spoil this',
      'A:m {home}. gold you can stand in|B and sit in|A:m I have not bought the chairs yet',
      'A do you ever go home just to look at it?|B every day|A me too. I touch the wall',
    ],
  },
  /** A teases B, who has {home}. */
  tease: {
    slots: 'home who',
    one: ['{who} has {home} and still borrows my spoon', 'saw {who} wiping their feet. {home} does that to people', 'if {who} says "my roof" once more today I am going to sit on it', 'good for {who}, though. {home}. who would have thought'],
    by: { merchant: ['{who} put all that into {home}. I asked what it sells for. we are not speaking'], grinder: ['{who} has {home}. I have two swords. we both sleep well'] },
    many: [
      'A {B}! how is the palace?|B it is {home}|A does it have a moat yet?|B it has a puddle',
      'A {B} has {home} now. do we bow?|B you wipe your feet|A that is worse',
      'A {B}, with all that gold you could sit down for ever|B I tried. it lasted till noon. never again',
      'A do you count your windows before bed, {B}?|B no|A how many?|B four',
      "A {B}, can I live in your shed?|B I have no shed|A so there is something you don't have",
      'A:m what did it cost you, {B}?|B you do not want to know|A:m it is all I want to know',
      'A {B} smells of fresh paint|B and you of wet dog|A one of those washes off',
      'A:g all that gold in a roof, {B}. you could have had a better sword|B a sword does not keep the rain off|A you are holding it wrong',
      'A {B}, is it true you have a rug?|B who told you|A so it is true|B it is a SMALL rug',
      'A:w {B}, what is it like, having {home}?|B you sit in it and think about nails',
      'A:c who did your door, {B}? it hangs crooked|B I did|A ...it has character',
      'A:a do you grow anything, {B}?|B a debt with the carpenter|A water it well',
      'A:h too many walls, {B}. you will go soft|B that is what they are for',
      'A {B}, remember when you slept behind the forge?|B it was warm there|A it was. I have your spot now',
    ],
  },
  /** They have just paid {gold}g for work on it. */
  work: {
    slots: 'gold',
    one: ['{gold}g. the carpenter smiled. that is how you know', 'another {gold}g into the house. it had better thank me in winter', '{gold}g for work on the house, and somehow there is more dust than before'],
    many: [
      'A {gold}g on the house today|B what do you get for that?|A a door that shuts|B you had a door|A it did not shut',
      'A do carpenters eat gold?|B how much was it?|A {gold}g|B then yes',
      'A:m {gold}g to the builders and I did not haggle|B are you ill?|A:m I am at home. it is different',
      'A what is a fair price for a wall?|B what did you pay?|A {gold}g|B not that',
      'A I could have bought gear with that {gold}g|B you did. you wear it on your roof',
    ],
  },
  /** What they have built up has earned a new name: {home}. */
  up: {
    slots: 'home',
    one: ['{home}. I walked round it twice to be sure', 'still getting used to it. {home}. me!', 'so the next one who says I cannot save gold gets shown {home}'],
    many: [
      'A did you hear? {home}!|B you?|A me!|C drinks at {A}, then|A one drink. bring a chair',
      'A {home}, all mine|B what will you do with it?|A sit in it. stand up. sit in it again',
      'A I started with a bedroll|B and now?|A {home}|B so where is the bedroll?|A do you want it?',
      'A:m {home}, paid in full|B by whom?|A:m by everyone who ever bought from me. thank you all',
      'A {home}. I keep saying it|B we keep hearing it|C let {A} have this',
    ],
  },
};

const COMPANY: Record<string, Talk> = {
  /** Seen from near: {who} has set out with the player {p}. */
  gone: {
    slots: 'who p',
    one: ['{who} went off with {p}. walking fast, both of them', 'there go {p} and {who}. that is somebody\'s bad day', '{p} asked, and {who} went. nobody asks me. I am only saying', 'if {p} brings {who} back in one piece I will be impressed'],
    by: { hunter: ['{p} and {who} went out together. good. two sets of eyes'], merchant: ['{p} took {who} along. whatever they bring back, I saw them first'], casual: ['bye {who}! bye {p}! bring me something!'], grinder: ['{p} took {who}. I was RIGHT here'] },
    many: [
      'A did {who} just leave with {p}?|B looked like it|A good. {who} talks less out there',
      'A where are {p} and {who} off to?|B out|A I can see that it is out',
      'A {p} picked {who}|B are you jealous?|A of the walk? of the mud?|B so, yes',
      'A:m halves for {who}, do you think? with {p}?|B ask when they are back|A:m IF they are back',
      'A does {p} know that {who} hums?|B {p} will|A for hours',
    ],
  },
  /** A was out with the player {p}, after {mobs}, and is back. */
  back: {
    slots: 'p mobs',
    one: ['back. {p} walks faster than you would think', 'I was out with {p}. would go again. after lunch', '{p} and I went looking for {mobs}. they were not hiding', 'my feet hurt, my arm hurts, {p} is good company. in that order'],
    by: { grinder: ['{p} hits properly. I would go out again'], hunter: ['{p} moves well. I did not have to say "quiet" once. well, once'], gatherer: ['went out with {p}. I only stopped for flowers twice'], merchant: ['out with {p}. I have not counted what I made. that is a lie, I have'], casual: ['I went out with {p}! on purpose!'], crafter: ['{p} is hard on gear. mine, too'] },
    many: [
      'A I am back|B how was it, with {p}?|A {mobs}|B that is not an answer|A it is if you were there',
      'A out with {p} today|B and?|A {p} goes first. I like that in a person',
      'A if {p} asks you along, eat first|B why?|A {mobs}, and no sitting down',
      'A:g {p} and I had a good one|B {mobs}?|A:g fewer of them now',
      'A:w guess who I went out with|B {p}. you have told everyone|A:w not everyone. {C}! guess who|C {p}',
      'A:c my edge is gone. {mobs}|B alone?|A:c with {p}|B then there is a second blunt edge walking about',
    ],
  },
};

/** ...after the named beast {mobs}: whether it fell is not said here (the news says so). */
COMPANY.beast = {
  slots: 'p mobs',
  one: ['I went and looked {mobs} in the eye, with {p}. I looked away first', 'out with {p}, after {mobs}. I am never complaining about slimes again', 'ask {p} about {mobs}. I am still working out what I saw'],
  many: [
    'A {p} and I went after {mobs}|B on purpose?|A {p} asked nicely',
    'A have you ever stood in front of {mobs}?|B no|A stand behind {p}. that is my advice',
    'A:g {mobs}, {B}. {mobs}!|B I heard you|A:g with {p}!|B I HEARD you',
  ],
};

export const REALM_TALK: TalkBank = { ...under('house', HOUSE), ...under('company', COMPANY) };
