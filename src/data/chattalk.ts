/**
 * Chat bank 2: what adventurers say to one another, in the solo game and on the realm (the town's own talk is
 * chattown.ts, the realm's alone). Chosen by game/chatter.ts, each on a true fact of the sim: the cause's name says which.
 *
 * `one`: a line said alone. `by`: more of them for one personality. `many`: small exchanges of two to four people, turns
 * parted by `|`, each begun by who speaks: `A` (whom the fact is about) to `D`; `B:m` asks for a merchant there (g
 * fighter, h hunter, a gatherer, c artisan, m merchant, w wanderer; several letters: any of them). `{A}`..`{D}` are their
 * names, the other slots are the cause's (`slots`). `here`: the others must stand near.
 *
 * Rules (tests/chattalk.test.ts): a turn is 100 characters at most; no word of `CLOSED_TALK`; a line may add an opinion, a
 * joke or advice to its fact, never a second fact; an answer states nothing about its speaker the sim did not say.
 */
import { LATELY } from './chatlately';
import type { Personality } from './names';

export interface Talk {
  slots?: string;
  one: string[];
  by?: Partial<Record<Personality, string[]>>;
  many?: string[];
  here?: true;
}
export type TalkBank = Record<string, Talk>;

/** The letters of `many`, by personality. */
export const CAST: Readonly<Record<string, Personality>> = { g: 'grinder', h: 'hunter', a: 'gatherer', c: 'crafter', m: 'merchant', w: 'casual' };

// ---------------------------------------------------------------- after a trade (chatdirector.ts `thread`)
/**
 * Said once the trade is done: A bought `{qty} {mat}` of B at `{price}`g each, both really. By the kind of good (its id's
 * first word), `any` for all. `{mat}` may be one or many: no "it", no "them" for the goods.
 */
export const TRADE_WORDS: Record<string, string[]> = {
  any: [
    'A {B}, I looked all morning for {mat}|B I looked all week for you',
    'A was this {mat} yours, {B}? it is a good one|B they are all good ones. I said so in the price',
    'A {price}g to {B} and {mat} to me. what a day|B you should get out more|A I am out',
    'A {B}, tell me the {mat} did not fall off a cart|B it fell off my shoulder. several times',
    'A I have {mat}, {B} has {price}g, and the clerk has a headache|B and a cut',
    'A {B}, do you ever miss it? the {mat}, I mean|B not once',
    'A I would like to complain about the {mat}, {B}. it is too good|B I will do worse next time',
    'A {B}! {mat}! thank you!|B you are very loud for {price}g',
    'A quick, {B}, what do I do with {mat}?|B you bought it',
    'A {mat}, {B}, and still warm from your bag|B please do not smell it',
    'A:m I had you down for {price}g and not a copper less, {B}|B:m I had you down for more',
    'A:c the last {mat} I bought split in half. yours, {B}?|B mine does not split. I shout at it first',
    'A:w I bought {mat}, {B}! what is it for?|B being bought, so far',
    'A:h {mat}, {B}. sharp price|B sharp seller',
    'A:a you beat me to that {mat}, {B}, so I bought it off you|B:a that is the nicest way to lose',
    'A:g {B}. {mat}. good|B:g good|A good',
    'A {B}, there is a hair in my {mat}|B no charge for that',
    'A {price}g is a lot of soup, {B}|B {mat} is a lot of work',
    'A paid {B} for {mat}. my mother would be proud|B mine would ask for her share',
    'A next time bring twice as much {mat}, {B}|B next time bring twice as much gold',
    "A {B}, that was your {mat} on the post? good stuff|B it was. {price}g, and I'd do it again",
    'A nice doing business, {B}|B likewise. mind how you carry that {mat}',
    "A {price}g for {mat}, {B}. you drive a soft bargain|B I drive a fast one. it's sold, isn't it",
    'A so you are the {mat} person, {B}|B today I am. ask again tomorrow',
    'A bought your {mat}, {B}. no regrets so far|B give it an hour',
    "A {B}, I'd have paid more for that {mat}|B please never tell me that again",
    'A {B}, I nearly walked past that {mat}|B glad you have eyes. it was crowding my bag',
    'A {mat} from {B}. {price}g. I feel clever|B funny, so do I|A then one of us is wrong',
    'A thanks for the {mat}, {B}|B thank the post. I only priced and prayed',
    "A your {mat} is with me now, {B}|B look after it. or don't. it's yours",
    "A {B}, was {price}g your first price?|B it was my third. you missed the silly ones",
    'A {B}, who taught you to price {mat}?|B hunger',
    'A finally, {mat}. ty {B}|B took me longer to list it than it took you to buy it',
    "A {B} sold me {mat} and didn't even haggle|B there's no haggling with a book. I tried",
    'A:m {mat} at {price}g, {B}. we should talk more often|B every time we talk my things leave',
    'A:m pleasure, {B}. {price}g and nobody raised their voice|B:m the way it should be done',
    'A:c {mat} for the bench. good timing, {B}|B make something nice, then tell me what it cost',
    "A:c {B}, this {mat} becomes something by tonight|B then it's going up in the world. good",
    'A:g {mat}, thanks {B}. back to hitting things|B hit one for me',
    'A:w I saw {mat} and bought {mat}. hi {B}|B that is exactly how a market works, well done',
    'A:a I know, I know, I could have found {mat} myself|B and yet here we are. ty',
    'A:h quick sale, {B}. I like a quiet shop|B stand still long enough and somebody buys. like fishing',
    "A {B}, if you get more {mat}, shout|B I'll whisper. shouting costs extra",
    'A good price on that {mat}, {B}|B say it louder, near the next buyer',
    'A {qty} {mat} from {B}. that is me sorted|B that is my bag sorted. we both win',
    "A {B}, no refunds on {mat} I take it|B no refunds, no returns, no eye contact",
    'A bought {mat}. {B} is a bit richer now|B a bit is the right word',
    "A {price}g. fair is fair, {B}|B fair is when we both walk off grumbling. you're smiling",
  ],
  food: [
    "A {B}, did you cook the {mat} yourself?|B if it's good, yes",
    'A {mat}! {B}, my stomach thanks you|B tell it to tell its friends',
    'A I was going to save the {mat}, {B}. I was|B nobody saves a warm one',
    'A {price}g for {mat}. cheaper than dying hungry|B put that on my sign',
    "A:g {mat} for the next fight, ty {B}|B eat before you bleed, not after. everyone gets that wrong",
    'A {B}, is {mat} better hot?|B everything is better hot|A noted. walking faster',
  ],
  fish: [
    'A {B}, the {mat} still looks surprised|B so was I, when it bit',
    'A {mat} bought. my bag smells of you now, {B}|B you are welcome',
    'A where did you pull the {mat}, {B}?|B out of the water. that is all you get',
    'A:c {mat} for the pan, {B}|B:a you see to the pan, I see to the river. it works',
  ],
  log: [
    'A good straight {mat}, {B}|B I leave the crooked ones for the fire',
    'A {qty} {mat}, {B}? how is your back|B do not ask my back anything',
    'A:c {mat}, dry and heavy. {B} knows wood|B:a I know an axe. the wood does the rest',
    "A {B}, you sell {mat} faster than I burn it|B then burn faster. I've a living to make",
  ],
  plank: [
    'A {B}, that {mat} is cut true|B measured twice. swore once',
    'A {mat} from {B}. not a splinter|B give it time',
    'A:c whose saw did this {mat}, {B}? lovely edge|B mine, and my elbow is still talking about it',
  ],
  ore: [
    'A {mat}, {B}. my boots are heavier already|B you should try carrying it uphill',
    'A:c the furnace will like this {mat}, {B}|B it likes everything. it is a furnace',
    'A {B}, you smell of the vein|B and you of the purse. {price}g, ty',
    'A {qty} {mat}. dig any deeper and you will find neighbours, {B}|B they were not in',
  ],
  bar: [
    'A clean {mat}, {B}. no slag at all|B there was. it is on my sleeve',
    'A {mat} at {price}g and I did not have to stand near a furnace. bless you, {B}|B bless my eyebrows. what is left',
    'A:c {B}, this {mat} rings right|B you tapped it? good. I like a buyer who taps',
  ],
  herb: [
    'A the {mat} still has dew on, {B}|B that is sweat. mine',
    'A {B}, is {mat} meant to smell like that?|B yes. sadly',
    'A:c {mat} for the still. ty {B}|B careful with the leaves, they bruise if you look at them',
  ],
  pot: [
    'A {B}, how does the {mat} taste?|B like staying alive. so, bad',
    'A one {mat} between me and a bad day. ty {B}|B drink it before the bad day, not during',
    'A {mat}, {price}g. {B}, you brew a steady cup|B steady hands. shaky knees',
    'A:g {mat} on the belt. now I can be stupid|B please be stupid slowly',
  ],
  hide: ['A {B}, is the {mat} meant to be this stiff?|B so were you, before breakfast', 'A {mat}. I can still see the scratch on it, {B}|B you should see the one on me', 'A {mat} from {B}. what was it?|B quick. then slower. then {mat}', 'A:c good {mat}, {B}, no holes|B:h one arrow, right where it should be|A show off'],
  mote: ['A {B}, the {mat} hums|B only at night. mostly', 'A is one {mat} enough, {B}?|B nobody has ever told me yes', 'A {mat} glows in my pocket, {B}|B keep it off the bedding', 'A bought {mat} of {B}. now I need the courage|B that they do not sell at the post'],
  st: ['A {qty} {mat}, {B}. did you carry all that?|B a cart did. I encouraged it', 'A:c {mat} from {B}. good square stuff|B:a it was round when I met it'],
};
TRADE_WORDS.blk = TRADE_WORDS.st;
TRADE_WORDS.crop = [
  'A {B}, these are the good rows, I can tell|B you can tell nothing. but yes, they are',
  'A {mat}! {B}, your field was kind|B the field is never kind. I am stubborn',
  'A mud and all, {B}|B mud is free. the {mat} is {price}g',
];
TRADE_WORDS.essence = TRADE_WORDS.mote;
// (goods of the trap lines, the field, the kiln and the hunt)
TRADE_WORDS.trap = [
  'A {B}, did {mat} put up a fight?|B the snare did the fighting. I did the walking',
  'A:c {mat}, and clean. you know your snares, {B}|B the snare knows. I only visit',
  'A I would never have the patience for {mat}, {B}|B it is not patience. I forget where I put them',
  'A {price}g for {mat}. what did it cost you, {B}?|B a very early morning',
];
TRADE_WORDS.snare = [
  'A {B}, which way up does {mat} go?|B the way that does not catch your thumb',
  'A:a {mat}! good knots, {B}|B I tie them angry. they hold better',
  'A {mat} for {price}g. now I only need something stupid to walk by|B stand still, {A}, and we will see',
];
TRADE_WORDS.bait = [
  'A {B}, what is IN {mat}?|B supper, if you have four legs',
  'A {mat} bought. it smells like you mean it, {B}|B do not eat it. people ask',
  'A:h {mat}, {B}. something out there is hungry|B something always is. that is the whole trade',
];
TRADE_WORDS.leather = [
  'A:c {mat}, {B}. somebody took their time over this|B it took ITS time. I only turned it',
  'A {B}, {mat} still smells of the vat|B so do I. at least you can put it down',
  'A will {mat} keep the rain out, {B}?|B longer than you will stay in it',
  'A {price}g for {mat}. my boots are going to be jealous, {B}|B then do the boots next',
];
TRADE_WORDS.hone = [
  'A:g {mat}. I have been fighting with a spoon, {B}|B I saw. I put it up for sale out of pity',
  'A {B}, how often do I use {mat}?|B before. never during',
  'A {price}g and it is sharp again|B sharp costs less than sorry, {A}',
];
TRADE_WORDS.kit = [
  'A {mat}, {B}. now I can mend it out there|B you can hold it together out there. mend it here',
  'A bought {mat}. everything I own is mostly straps by now, {B}|B then you bought the right thing',
  'A:c {mat}? neat work, {B}|B from you I will take that. from anybody else I would ask what broke',
];
TRADE_WORDS.seed = [
  'A {B}, how deep do I put {mat}?|B not as deep as you are thinking',
  'A {mat}, and a whole field of nothing. wish me luck, {B}|B luck is water. go and carry some',
  'A {price}g for {mat}. so I am buying supper before it exists|B that is farming, {A}',
];
TRADE_WORDS.clay = [
  'A {price}g for {mat}. I walk on that for free, {B}|B you walk on mud. ask anybody with a kiln',
  'A:c {mat}, {B}, and no stones in it?|B two. I kept them, I am fond of them',
  'A it gets everywhere, {mat}|B it got to you, {A}. my work is done',
];
TRADE_WORDS.ware = [
  'A {mat}, {B}! and not one crack|B you should see the ones I did not sell',
  'A did you fire {mat} yourself, {B}?|B I bought or I fired, I am not telling. it holds, does it not',
  'A {price}g and it goes clink|B if it goes clonk, {A}, come back',
  'A I will carry {mat} home in both hands, {B}|B and mind the step. everybody forgets the step',
];
TRADE_WORDS.cur = [
  'A {B}, what does {mat} DO?|B it sits there. beautifully',
  'A {mat}! I have wanted one for the shelf, {B}|B I had it on mine. it stared',
  'A {price}g for {mat}. do not tell anyone I know, {B}|B everyone you know can see the post, {A}',
  'A:m {mat}. somebody will want that, {B}|B:m somebody did. you',
];
TRADE_WORDS.pt = [
  'A {B}, do I want to know where {mat} came from?|B off something that wanted it back',
  'A:c {mat}, exactly what I was short of. ty {B}|B it was hanging in my bag, looking at me',
  'A:h {mat}. clean cut, {B}|B it was the only clean part of the day',
  'A {price}g for {mat}. cheaper than going to ask in person, {B}|B it does bite when you ask',
];
TRADE_WORDS.fd = [
  'A {mat}! where does one even find that, {B}?|B looking for something else',
  'A:a I have walked past a hundred places for {mat}, {B}|B:a so had I. it was the next one',
  'A {price}g for {mat}. you nearly kept it, {B}|B I put it up twice and took it down once',
  'A:c {mat} at last, {B}|B at last for you. I only tripped over it',
];
TRADE_WORDS.tool = [
  'A {mat}, {B}. feels right in the hand|B it is meant to. mind the other end',
  'A {price}g for {mat}. now I have no excuse, {B}|B you will find one. good workers always do',
  'A:a mine wore down to a stub. {mat} just in time, {B}|B show me the stub, {A}. ...oh, that is a stub',
];
TRADE_WORDS.gift = [
  'A {mat}, {B}! it is not for me|B it never is, {A}. who is it?',
  'A {price}g on somebody else. I feel saintly|B {mat} is the cheap way to do it, {A}. good choice',
];
TRADE_WORDS.sigil = [
  'A {mat}, {B}. you did not want it yourself?|B I read what it does and sold it',
  'A {price}g to make my own day harder|B {mat} is honest about it, {A}. most things are not',
];
TRADE_WORDS.cup = TRADE_WORDS.ware;
// (what a tree gives beside its logs: data/aims.ts)
TRADE_WORDS.resin = [
  'A {B}, I have been stuck to your {mat} since noon|B then it is good {mat}',
  'A {mat}! how do you get it off your hands, {B}?|B you do not. you get used to it',
  'A:c {mat} for the pot, {B}. clean, too|B I picked the flies out. most of them',
  'A one tree gave you all this {mat}, {B}?|B no tree gives. I asked, and I waited',
];
TRADE_WORDS.bark = [
  'A {B}, you sold me the outside of a tree|B the inside costs more',
  'A:c good broad {mat}, {B}. the vats will be happy|B the tree was less so',
  'A {mat}, {price}g. it used to be what I threw away|B it used to be what I picked up behind you',
];
TRADE_WORDS.burl = [
  'A {B}, this {mat} looks like my uncle|B then be kind to it',
  'A how many oaks for one {mat}, {B}?|B I stopped counting when I started swearing',
  'A:c look at the grain in this {mat}, {B}!|B I did. I nearly kept it',
];

/** A bid is open: A wants `{qty} {mat}` at `{price}`g each, and B really has some in their bag. */
export const REQUEST_WORDS: string[] = [
  'A {B}, you look like someone with {mat}|B I have some. how many?|A {qty}, at {price}g. it is on the book',
  "A anyone near a pile of {mat}? {qty} wanted|B I've some in my bag|A {price}g each and my thanks",
  'A my bid for {mat} has been up so long it has moss|B {price}g, is it?|A {price}g. bring a brush',
  "A {B}, don't vendor your {mat}. I'm paying {price}g|B you are? then I won't",
  'A still short on {mat}. still paying {price}g|B I might part with a few|A part. please part',
  'A looking for {qty} {mat}. not in a hurry. that is a lie|B I have a few here|A {price}g each and I will stop pacing',
  'A:c the bench is waiting on {mat}, {B}|B then the bench can have some of mine|A {price}g on the book. you are saving my day',
  'A:m {mat}, {price}g, {qty} wanted. the offer stands|B standing offers get cold|A not mine. {price}g, look at the book',
  "A:w does {mat} grow on trees? I need {qty}|B some of it does. I've got a little|A I pay {price}g and ask no questions",
  'A {B}, what is that in your bag. is that {mat}|B maybe. what is it worth?|A {price}g on the book. each',
  'A who hoards {mat}? own up|B ...a small amount|A {price}g, {B}. no judgement',
  'A:g I would rather fight for {mat} than ask. but: {mat}, anyone?|B I have some, put the axe down|A {price}g. axe is down',
];

/** Two friends a few steps apart (their affinity says so). */
export const BOND_WORDS: string[] = [
  "A {B}! still alive|B don't sound so surprised",
  'A {B}, walk with me a bit?|B only if you do not talk about loot|A then I have nothing',
  "A {B}, you owe me a meal|B I owe you two. I'm hoping you forget one",
  "A look who it is|B it's {A}, being loud|A it's {B}, being right",
  "A {B}, honestly, how is my hair|B brave",
  'A if I go down out there, {B}, my boots are yours|B your boots are why you go down',
  'A good to have you about, {B}|B you say that before you ask for things|A ...how are you for food',
  'A {B}, do you ever just stop for a minute|B this is me stopping|A it looks like leaning|B advanced stopping',
  "A:g {B}, race you to the next fight|B:g you'd lose|A I'd lose first",
  'A:c {B}, bring me that gear before it falls off you|B it is held on by habit|A exactly my point',
  'A:m {B}, for you, friend price|B that is the same price with a smile|A the smile is extra',
  'A:h heard you coming, {B}|B I was tiptoeing|A like a cart',
  'A:a {B}, I found a spot. do not tell anyone|B who would I tell|A you have told me three of mine',
  'A:w {B}, what are we doing|B I thought you knew|A oh good, neither of us',
  'A {B}, remember when we knew nothing|B yes. yesterday',
  "A:g you hit it, I'll hit it too, {B}|B that is our whole plan every time|A it works every time",
  "A {B}, you've got something on your face|B it's experience|A it's soup",
  'A nice to see a face I like, {B}|B stop. people will hear',
  "A next round's on me, {B}|B you said that last time|A and I'll say it next time",
  'A {B}, if you hear me singing, stop me|B I would never. it scares the wolves',
  "A let's meet here again if we split up|B if?|A when",
  'A still wearing that, {B}?|B it has memories|A it has holes|B that is where the memories get in',
];

// ---------------------------------------------------------------- the feed's own causes (chatter.ts)
/** What is always true: a question, an opinion, a joke at nobody's cost. No fact of the realm is told. */
const BANTER: Talk = {
  one: [
    'is staff better than bow? asking before I buy both',
    'does anyone name their weapons or is that just me',
    'what do you all eat before a long walk',
    'I would like one day without mud. one',
    'how many boots do you go through? honest answers',
    'why does everything with teeth live near the good ore',
    'if you could only keep one tool, which one',
    'whoever invented pockets deserves a statue',
    'I keep telling myself: one more, then I rest. it is never one more',
    'somebody tell me I do not need another hat',
    'what is the oldest thing in your bag? mine frightens me',
    'I talk to my axe. it is a good listener',
    'any trick for blisters that is not "walk less"?',
    'you ever put something down and the realm just eats it',
    'I have a system for my bag. the system is shame',
    'is it bad luck to count your potions out loud',
    'one day I will read a map the right way up',
    'my left boot squeaks. everything hears me coming',
    'who else saves the good food for later and never eats it',
    'half my gear is lucky and I can no longer say which half',
  ],
  by: {
    grinder: ['if it bleeds, stumbles or swears, I can beat it', 'plan for today: hit things. plan for tomorrow: see today', 'nobody ever asks the hammer how its day was', 'I do not run from fights. I walk, briskly'],
    hunter: ['the trick is to stop before you think you should stop', 'if you can hear yourself, so can dinner', 'I never miss. I send warnings', 'wind first, then feet, then bow. always'],
    gatherer: ['a good node is worth two good fights', 'I like work where nothing screams', 'the realm gives. you just have to bend down a lot', 'people rush past the best patches. do not tell them'],
    crafter: ['measure twice, swear once', 'a thing made badly is made again. so make it once', 'I can hear bad stitching from here', 'nobody thanks the rivets. I thank the rivets'],
    merchant: ['everything has a price. most things have three', 'gold sleeps in a purse. mine has insomnia', 'never sell on an empty stomach', 'a smile costs nothing and sells everything'],
    casual: ['I came for one thing and forgot the thing', 'today I looked at a cloud for a while. good cloud', 'no goals, just boots', 'is there a prize for walking slowly'],
  },
  many: [
    'A staff or bow?|B:g axe|A that was not one of the choices|B it is always one of the choices',
    'A staff or bow?|B:h bow. the best fight is the one over there|A and if it comes over here?|B then: legs',
    'A what is the best food for the road?|B whatever you already have|C wrong. pie|B pie is what I have',
    'A how do you all carry so much?|B badly|C with regret|D on one shoulder, then the other, then the floor',
    'A does anybody actually like slimes?|B:a they are quiet neighbours|C:g they are soft neighbours',
    'A which skill first, if you started over?|B:a logging. trees do not hit back|C:c cooking. everyone needs you|D:g running',
    'A which skill first, if you started over?|B fishing. you can do it sitting|C sold',
    'A is it still a hat if it has horns|B it is a statement|C it is a hazard. ask the last door I met',
    'A what do you call your sword, {B}?|B:g "sword"|A no, its name|B:g ...it knows its name',
    "A tell me something wise|B never lend a good knife|A and something true?|B I've lent every knife I had",
    'A I think I am getting better at this|B at what?|A I had hoped you would notice',
    'A quick question|B no|C yes|A which of you is right|B me',
    'A:m what would you pay for a really good rope?|B is it magic?|A:m it is rope|B then rope money',
    'A:w do fish sleep?|B:a not when I am hungry|C I need to lie down now, thinking about it',
    'A:c who fixed this strap, a badger?|B I did|A:c it is... holding. credit to the badger',
    'A:h quiet out there|B do not say it|C now you have done it',
    'A how do you know when to go home?|B when the bag says so|C when the knees say so|D you go home?',
    'A cloaks: yes or no|B yes, for the entrance|C no, for the brambles|A so, yes until brambles',
    'A one word for your day. go|B mud|C mud|D profit|B of course, {D}',
    'A if I shout, does anyone come?|B depends what you shout|A "free pie"?|C on my way',
    'A anyone else keep a stone because it was a nice stone?|B no|C ...yes|B fine. yes',
    "A:g I've never lost a fight I won|B think about that one for a bit|A:g no",
    'A how old is that bread, {B}?|B old enough to defend itself',
    'A:w what are we all saving up for?|B:m more gold|C boots|D the feeling of having saved up',
  ],
};

const HOURS: TalkBank = {
  dawn: {
    one: ['light is coming. so is my excuse for sleeping in', 'sky just went the colour of a peach. worth being up for', 'first light. the good patches are still empty', 'morning. I use the word loosely', 'sun is up. my left eye is up. the other one is thinking', 'I love this hour. nobody has done anything stupid yet', 'dawn. everything looks possible until about breakfast', 'grey, then pink, then gold. every time. still good'],
    by: {
      gatherer: ['morning! first pick of everything', 'dew on the leaves. best hour to be bent double'],
      crafter: ['cold hands, warm bench. good morning', 'first light is the honest light. you see every crooked seam'],
      grinder: ['sun is up. so is my sword arm', 'morning. who wants hitting first'],
      hunter: ['tracks are fresh at first light. go now or go hungry'],
      merchant: ['early buyers pay the most. good morning, early buyers'],
      casual: ['I got up for the sunrise. now I am going back to bed'],
    },
    many: [
      'A morning, all|B is it|A look up|B I would rather not',
      'A look at that sky|B:h red in the east. good light for tracking|C:w pretty light for looking at, too',
      'A who else watched the sun come up?|B from the wrong side. never slept|C by accident. sat down, looked up, there it was',
      'A:a up before the birds today|B:g I am still up from yesterday|A:a that is not the same thing, {B}',
      "A what's for breakfast?|B ambition|A what's really for breakfast?|B cold leftovers",
    ],
  },
  day: {
    one: ['broad daylight and I still tripped on nothing', 'good clear hour for a long walk', 'sun is high, shadows are short, excuses are few', 'plenty of light left. no reason to hurry. I will hurry', 'I can see for miles and there is work in all of them'],
    by: { hunter: ['too bright. everything sees everything'], gatherer: ['light like this, you can tell ripe from nearly'], casual: ['nice day for doing nothing thoroughly'] },
    many: [
      'A lovely day|B you say that every day|A and one of us is always right',
      'A nothing beats working in good light|B:m being paid in good light|A fine. that too',
      'A plans for the afternoon?|B more of the morning|C less of the morning',
    ],
  },
  midday: {
    one: ['the middle of the day, when everything feels twice as far'],
    by: { hunter: ['midday. game lies low, and so should you'] },
  },
  dusk: {
    one: ['light is going. one more, then', 'that sunset is showing off', 'the long shadows are out. so are the long faces', 'evening. where did the day go and who sold it', 'sun is on its way down. my knees went first', 'best hour to be nearly home', 'everything is gold for a minute, even me', 'if you have got a lamp, now is the time to find it'],
    by: {
      grinder: ['light is going, I am not', 'dusk. the big ones get brave. good'],
      hunter: ['dusk. everything drinks before dark. sit near water and wait', 'the light goes flat about now. trust your ears'],
      gatherer: ['last light, last patch, last time I say last'],
      merchant: ['evening prices, friends. everyone is tired and generous'],
      casual: ['sat down to watch the sun go. ten out of ten'],
      crafter: ['no fine stitching after dusk. I have a scar about it'],
    },
    many: [
      'A one more before dark?|B you said that an hour ago|A and I was right then too',
      'A look west|B oh|C oh, that is nice|A told you',
      'A who has a light?|B I have half a candle|C I have a grudge against the dark, does that help',
      'A evening, everyone|B evening|C evening. feet up yet?|A one foot. working on the other',
      'A:h they come out about now|B who?|A:h all of them',
    ],
  },
  night: {
    one: ['dark out. the moon is doing her best', 'whoever is still up: well done, or go to bed', 'night walks: quieter, longer, and full of roots', 'I can hear my own boots. I do not like what they say', 'moon is out. shadows have opinions', 'nobody makes good choices at this hour. here I am', 'it is that hour when every bush looks like somebody', 'stars are free. best bargain in the realm'],
    by: {
      grinder: ['who else is still up? good. more for us', 'things that go bump in the night go bump twice near me'],
      hunter: ['night belongs to whoever sits still', 'no fire, no noise, no problem'],
      crafter: ['one lamp, one job, no visitors. perfect'],
      merchant: ['the book never sleeps. somebody should sit up with it'],
      gatherer: ['picked by moonlight. mostly leaves, some of them the right ones'],
      casual: ['can not sleep. counted stars. lost count. still can not sleep'],
    },
    many: [
      'A who is awake?|B nobody|C not me either',
      'A did you hear that?|B no|A good. neither did I|C I did',
      'A why do we do this at night?|B fewer people|C fewer witnesses|A {C}, what',
      'A is that a wolf or a bush?|B does it have eyes?|A not yet',
      'A go to sleep, {B}|B you first|A I asked first|B then we are both up',
      'A:w which one is the bright star?|B:h the bright one|A:w thanks, {B}',
      'A cold hands, warm soup. someone make that happen|B half of that is easy',
    ],
  },
};

const SEASON_TALK: TalkBank = {
  sapwake: {
    slots: 'season',
    one: ['everything I own is sticky. it must be {season}', '{season}: the trees leak, the bees sing, my gloves are ruined', 'you can hear the wood humming if you put your ear to it. do not put your ear to it', 'sap on the handle, sap on the hand, sap on the bread', 'good season for an axe', 'the beasts are restless this season. eat first, pat nothing', 'smells like cut pine and trouble out here'],
    by: { gatherer: ['{season}, best chopping of the year. my shoulders disagree', 'the trunks give more this season. so do I'], crafter: ['green wood, wet wood, sticky wood. patience, {season} is long'], hunter: ['beasts run hot this season. give them room'], merchant: ['everyone comes back with timber in {season}. guess what I am not buying'] },
    many: [
      'A is that sap in your hair?|B it is {season}. there is sap in everything|A it suits you|B it is never coming out',
      'A:a best logging of the year|B worst laundry of the year',
      'A why are the wolves so cross?|B {season}. beasts get restless|C so do I. nobody makes room for me',
      'A anyone have a rag?|B a clean one?|A in {season}?',
    ],
  },
  cinderwane: {
    slots: 'season',
    one: ['ground is warm through the boots. {season} all right', 'veins split like loaves this season. bring a pick', 'ash on my hat, ash in my tea. {season}', 'the hills are grumbling again', 'good season for ore. bad season for white shirts', 'golems wake up cross in {season}. I know the feeling', 'warm wind, warm rock, warm water. cold drink, anyone?'],
    by: { gatherer: ['pick goes in like butter this season', '{season}: when mining nearly feels fair'], crafter: ['all this fresh ore. the furnace and I are very happy'], grinder: ['golems hit harder this season. so do I'], merchant: ['ore will come in by the sack in {season}. sell early'] },
    many: [
      'A is it me or is the ground warm?|B {season}|C also you are standing in the fire|A oh',
      'A:a the rock practically opens for you this season|B:g so do the golems. angrily',
      'A what is that smell?|B {season}. hot stone and somebody\'s dinner|C mine. it is ruined',
      'A do you ever get used to the ash?|B you stop seeing it|C that is because it is in your eyes',
    ],
  },
  greyrun: {
    slots: 'season',
    one: ['drizzle again. my cloak weighs more than I do', 'it is not rain, it is just {season} being friendly', 'good season for a rod. bad season for socks', 'wet boots, wet bread, wet everything. {season}', 'the fish run well this season. they are the only ones enjoying it', 'can not see the far bank for mist. pretty, though', 'if it ever stops dripping I will not know what to do with my hood', 'I have been damp so long I think of it as a skill'],
    by: { gatherer: ['fish practically jump in the bucket this season', '{season}: sit, wait, drip, eat'], hunter: ['mist hides you. it hides them too', 'wet ground keeps a track for hours. bless {season}'], crafter: ['nothing dries in {season}. not glue, not leather, not me'], casual: ['I like the drizzle. there. I said it'] },
    many: [
      'A is it raining?|B that is just {season}|A so yes|B it prefers "mist"',
      'A how long does {season} last?|B until your socks give up|C then a bit',
      'A:a fish are running like mad|B so is my nose',
      'A got a dry spot under there, {B}?|B I have a less wet spot|A shove up',
      'A wraiths are bolder this season|B it is the mist. gives them confidence|C I could use some mist',
      'A my hat has filled up again|B free water|A everything is free water',
    ],
  },
  stillwhite: {
    slots: 'season',
    one: ['frost on everything. even the quiet is cold', '{season}. my breath arrives before I do', 'no wind, white grass, blue fingers', 'good season for picking herbs, if you can feel them', 'someone told me the cold builds character. I have enough now', 'the frost makes even the mud look tidy', 'ice in the bucket, ice in the beard, ice in the bucket again', 'bandits get bold when it freezes. watch the hedges'],
    by: { gatherer: ['the pale ones only open in the cold. worth numb fingers', '{season} is a herb picker\'s season. bring gloves, take them off, cry'], crafter: ['cold iron bites. warm the tools first'], hunter: ['every step crunches. try hunting like that'], grinder: ['cold? swing faster'], casual: ['drew a face in the frost. it looks disappointed'] },
    many: [
      'A who else can not feel their feet?|B whose feet?|C I found some feet, are these yours',
      'A:a best herbs of the year, right now|B best view of them is from indoors',
      'A how do you keep warm, {B}?|B:g fighting|C soup|D complaining|A {D} has it',
      'A it is so quiet in {season}|B it was|C sorry',
      'A is that frost or are you going grey?|B at this point, both',
    ],
  },
};

/** What is true of one adventurer: purse, bag, gear, trade. */
const SELF: TalkBank = {
  rich: {
    slots: 'gold',
    one: ['counted my purse. about {gold}g. counted it again for fun', '{gold}g, more or less, and I still pick up coppers', 'about {gold}g to my name. do not follow me', 'I remember when ten gold was a lot. {gold}g now, and I still feel poor'],
    by: { merchant: ['{gold}g idle in the purse. that is not savings, that is laziness', '{gold}g. a good start'], casual: ['somehow I have about {gold}g?? what do people buy'], grinder: ['{gold}g of loot money. somebody show me a bigger axe'] },
    many: ['A sitting on about {gold}g. what would you do with it?|B gear|C food|D sit on it somewhere nicer', 'A:m {gold}g and nothing worth buying|B buy me lunch|A:m like I said'],
  },
  poor: {
    slots: 'gold',
    one: ['purse check: {gold}g. purse check over', '{gold}g left. it is fine. it is a diet', 'I have {gold}g and a very good attitude', 'down to {gold}g. time to find somebody who overpays'],
    by: { merchant: ['{gold}g in hand, the rest is out working', 'low on coin: {gold}g. a trader\'s empty purse is a full shelf, I hope'], casual: ['how do people have gold? I have {gold} and a leaf'], gatherer: ['{gold}g. right. back to picking things up'] },
    many: ['A {gold}g to last me the day|B what is the plan?|A not eating|C bold', 'A how do you all make gold? I have {gold}g|B:a pick up everything|C:m sell it to people like {B}|A so, bend and smile', 'A I had gold this morning|B and now?|A {gold}g and boots|B good boots?|A it is too early to say'],
  },
  worn: {
    one: ['something on me is about to fall off. not saying what', 'my gear is held together by mud at this point', 'I rattle. I should not rattle', 'note to self: smith, before anything with teeth', 'one more good hit and this armor becomes a scarf'],
    by: { crafter: ['I mend for everyone else and look at the state of me'], grinder: ['armor is nearly gone. sword still works. it is fine'], casual: ['is it bad if you can see through a boot'] },
    many: ['A does this look worn to you?|B which part?|A oh no', 'A I keep meaning to get this mended|B:c and I keep wincing|A it adds character|B:c it adds draughts', 'A how do you know when armor is done?|B you hear it|C you feel it|D you wake up at home'],
  },
  goalFar: {
    slots: 'goal',
    one: ['still saving for {goal}. do not show me anything shiny', 'the dream: {goal}. the purse: no', '{goal}. one day. not this day', 'told myself no treats until {goal}. it has been very long'],
    many: ['A what are you saving for, {B}?|B I asked you first|A you did not. {goal}, since you ask', "A I want {goal} and I want it now|B so what's stopping you?|A gold. always gold", 'A:g {goal}. then nobody laughs|B who was laughing?|A:g you, just now'],
  },
  goalNear: {
    slots: 'goal',
    one: ['so close to {goal} I can smell it', 'nearly there: {goal}. nobody talk to me', '{goal}, almost. do not jinx it', 'a little more and {goal} is mine'],
    many: ['A this close to {goal}|B how close?|A holding my breath close|B breathe', 'A nearly at {goal}|B then what?|A then the next one|C it never ends|A I know. lovely'],
  },
  skill: {
    slots: 'skill lvl',
    one: ['{lvl} {skill} and still finding out I was doing it wrong', 'people ask how I got to {lvl} {skill}. slowly', '{skill} {lvl}. the first ten were a joke, the rest were not', 'my hands know {skill} better than my head does'],
    by: { crafter: ['{lvl} {skill}. ask me about it. please, somebody ask me about it'], casual: ['how did I end up with {lvl} {skill}? I was just passing the time'] },
    many: ['A any tips for {skill}?|B you have {lvl}, {A}. what do you want from me|A encouragement', 'A {lvl} {skill} now|B is that good?|A it is a lot of {skill}', 'A what is your best skill?|B asking you|A {skill}. {lvl}. since you ask', 'A I think I am the {skill} person now|B says who?|A {lvl} says so'],
  },
  deaths: {
    slots: 'n',
    one: ['that makes {n} times I have died. I am getting good at it', '{n} deaths. I have a favourite', 'died {n} times so far and I still go left', '{n} funerals, no flowers. rude'],
    by: { grinder: ['{n} deaths. the other lot are well ahead of that', 'they got me {n} times. I got them more'], casual: ['{n} deaths and every one of them was a surprise'], crafter: ['died {n} times. the gear walked home every time. that is craftsmanship'] },
    many: ['A how many times have you all died?|B we do not count|A {n}|B we especially do not count out loud', 'A {n} deaths and counting|B:g why counting?|A it is that or crying', 'A what is the trick to not dying?|B do what {A} does|C and then do not|A {n} times, {C}. {n}. I am an expert'],
  },
  kills: {
    slots: 'n',
    one: ['{n} kills. my arm has opinions', 'just worked out I have put down {n} things. sorry, things', '{n} and not one of them said thank you'],
    by: { grinder: ['{n} kills. warming up', '{n}. nobody writes songs about the first {n}'], hunter: ['{n} so far. I remember the clever ones'], gatherer: ['{n} kills and I swear they all started it'] },
    many: ['A {n} kills, I make it|B you count?|A do you not?|C I stopped when I ran out of fingers', 'A:g {n}|B {n} what?|A:g just {n}|C kills, {B}. it is always kills'],
  },
  bag: {
    slots: 'qty mat',
    one: ['{qty} {mat} in the bag. my shoulder would like a word', 'I am more {mat} than person right now. {qty} of them', 'somehow I am carrying {qty} {mat}. there was a reason', 'the bag says {qty} {mat}. the bag also says stop'],
    by: { gatherer: ['{qty} {mat} and I would still stop for one more', '{qty} {mat}, and a stitch in my side'], merchant: ['{qty} {mat} in the bag, waiting for the right fool'], casual: ['why do I have {qty} {mat}. who gave me {qty} {mat}'] },
    many: ['A what does one do with {qty} {mat}?|B:c make things|C:m sell things|D put them down|A {D} gets me', 'A {qty} {mat}. guess how my back is|B {qty} {mat} worth of bad|A exactly', 'A:a {qty} {mat}, picked with these hands|B they look it', 'A swap you {qty} {mat} for a chair|B I am sitting on the only one'],
  },
  hurt: {
    one: ['ow. nothing. carry on', 'that is a lot of blood for a small bite', 'walking it off. slowly. sideways', 'still standing. leaning. standing-ish'],
    many: ['A does anyone have something for a cut?|B how big?|A yes', 'A I am fine|B you are green|A it is the light', 'A:g it is only a scratch|B it goes all the way round|A:g a long scratch'],
  },
  weapon: {
    slots: 'item',
    one: ['{item} and I have been through things', 'cleaned {item} twice today. once for blood, once for love', 'if you find {item} lying about, that is because I am lying next to it', 'say what you like, {item} has never let me down. today'],
    by: { crafter: ['re-wrapped the grip on {item}. small things'], merchant: ['no, {item} is not for sale. how much?'], grinder: ['me and {item}. that is the whole plan'] },
    many: ['A what are you carrying these days?|B you first|A {item}|B nice. it looks heavy|A it looks worse from the other end', 'A {item}: keep or sell?|B:m sell|C:g keep|D ask it', 'A:g look at this. {item}|B:c who sharpened that?|A:g me|B:c give it here'],
  },
  debt: {
    slots: 'who gold',
    one: ['I still owe {who} {gold}g. saying it out loud so I behave', 'if {who} asks, I have not forgotten the {gold}g'],
    many: ["A {who} lent me gold once. {gold}g of it is still out|B then why are you telling me|A practice"],
  },
  guild: {
    slots: 'guild',
    one: ['{guild} till my boots give out', 'proud to wear the colours of {guild}. they hide the mud', 'anyone from {guild} about? just saying hello'],
    many: ['A what is it like in {guild}?|B you are in {guild}|A I know. I wanted to hear somebody say it', 'A {guild}! anyone?|B wrong crowd, {A}|A worth a shout'],
  },
  rival: {
    slots: 'who',
    one: ['{who} is about. I can feel it in my teeth', 'if {who} asks, I am doing very well', 'saw {who} up and about. day ruined, thanks'],
    // (B is that rival)
    many: [
      'A oh good. {B}|B oh wonderful. {A}',
      'A still at it, {B}?|B still ahead, {A}',
      'A nice boots, {B}. were they out of good ones?|B they were out of yours. too small',
      'A {B}, I would wave but my hand is full of winning|B funny, looks empty from here',
      'A do you practise being annoying, {B}?|B no, {A}. I just think of you',
      'A one of us should leave|B after you, {A}|A no no, {B}. after you',
    ],
  },
  friend: {
    slots: 'who',
    one: ['good to see {who} about today', 'if anyone sees {who}, tell them they still snore', 'glad {who} is on. the realm is better company with {who} in it'],
    many: [
      'A {B}! where have you been hiding|B in plain sight. you walk past me daily',
      'A {B}, got a minute?|B for you, half|A I will talk fast',
      'A thinking of a rest. {B}?|B you rest, I will hold your things|A you will sell my things|B some of your things',
      'A {B}, are we lucky or good?|B lucky|A good|C loud',
      'A {B} is the only sensible one here|B do not tell people that|C we would not have believed it',
    ],
  },
};

/** The market book, as anybody may read it. Prices of one, in gold. */
const MARKET: TalkBank = {
  up: {
    slots: 'mat price was',
    one: ['{mat} at {price}g? it was {was}g not long ago', '{mat} went from {was}g to {price}g while I was eating', '{price}g for {mat}. I remember {was}. I remember it fondly', 'the {mat} people are having a very good day', 'I had {mat} at {was}g. HAD. I sold it. ask me how I feel at {price}g', '{was}g then, {price}g now. {mat} has ideas about itself', 'not buying {mat} at {price}g. I will stand here not buying it until it is {was}g', 'somebody is making something, and it takes {mat}. {price}g, look at it'],
    by: { merchant: ['{mat}: {was}g to {price}g. told nobody, did nothing, regret everything', '{mat} climbing, {price}g. now everyone will bring some and spoil it'], gatherer: ['{mat} at {price}g? I know what I am picking today'], crafter: ['{mat} at {price}g. my poor margins'], casual: ['is {price}g a lot for {mat}? people look upset'] },
    many: [
      'A {mat} is {price}g now|B it was {was}!|A was|C I hate "was"',
      'A who bought all the {mat}?|B not me|C not me|A {price}g each. somebody is hungry',
      'A:m sell {mat} now or wait?|B:m wait|C:m now|A:m thank you both, very useful',
      'A:c {price}g for {mat}. {price}!|B:a I could go and get some|A:c do. run',
      'A does anybody have {mat} at {was}g?|B that was before|A before what?|B before {price}g',
      'A:g what does {mat} do, for {price}g?|B:c a lot, if you know how|A:g it did the same for {was}g',
      'A I am short of {mat}|B so is everyone. {price}g|A then I am not short of it. I am fine',
      'A {mat} up from {was} to {price}|B good for sellers|C bad for soup|A is there {mat} in soup?|C not at {price}g',
    ],
  },
  down: {
    slots: 'mat price was',
    one: ['{mat} is down to {price}g. it was {was}. if you need some: now', '{price}g for {mat}? was it something I said', 'whoever is dumping {mat}: breathe. one at a time', '{mat} at {price}g. a good day to be short of {mat}', 'I paid {was}g for {mat}. somebody just paid {price}. I would like to sit down', '{mat} for {price}g. at that price I shall find out what it is for', 'poor {mat}. {was}g once. now {price}g and nobody meets its eye', 'if {mat} drops any further they will pay me to take it. {price}g'],
    by: { merchant: ['{mat}, {was}g to {price}g. I buy when it is quiet', 'cheap {mat} is only expensive {mat} that has not waited yet'], gatherer: ['{mat} at {price}g. so I bent down for that'], crafter: ['{mat} at {price}g. the bench rejoices'], casual: ['{mat} got cheap. did it go off?'] },
    many: [
      'A {mat} is {price}g. it was {was}g!|B buy|C sell|B you have none, {C}|C then buy',
      'A:a I just gathered {mat}|B {price}g now|A:a do not tell me the number',
      'A who wants {mat} at {price}g?|B I wanted it at {was}|A you did not. I asked you|B I wanted it quietly',
      'A:c {mat} is down. stock up|B:c with what gold?|A:c with what shelf, in my case',
      'A I am keeping my {mat} until it is {was}g again|B and if it is never?|A then I have {mat}',
      'A:m {mat} at {price}g. do I dare?|B you always dare|A:m that is why I am asking',
      'A why is {mat} so cheap?|B everyone brought some|C I brought some|A thank you for your honesty',
    ],
  },
  none: {
    slots: 'mat',
    one: ['not one {mat} for sale. not one', 'looked for {mat} on the book. the book looked away', 'if you have {mat}, today you name the price'],
    by: { merchant: ['no {mat} on the book at all. an empty shelf is a loud thing'], crafter: ['no {mat} for sale. so I tidied the bench. twice'], gatherer: ['nobody selling {mat}? well. I have legs'] },
    many: ['A is anybody selling {mat}?|B book is bare|A so that is a no|B that is a business', 'A no {mat} on the post|B:a I could go looking|A:c go looking|B:a I said could', 'A who took the last {mat}?|B ...|C ...|A cowards'],
  },
};

/** An open notice of another adventurer, `{who}`: `{qty} {mat}` wanted, `{gold}`g for the lot. In `many` B is the poster. */
const BOARD: TalkBank = {
  need: {
    slots: 'who qty mat gold',
    one: ['{who} wants {qty} {mat}, {gold}g for the lot. it is on the board', 'notice from {who}: {qty} {mat}, {gold}g. not me, my bag is a mess', 'somebody help {who} out, {qty} {mat} for {gold}g', 'reading the board. {who}, {qty} {mat}? respect'],
    by: { merchant: ['{who} pays {gold}g for {qty} {mat}. I have done the sum. somebody else do it too'], gatherer: ['{qty} {mat} for {who}... {gold}g... let me look at my knees first'], casual: ['I read the notices like letters. {who} would like {qty} {mat}. best wishes, {who}'] },
    many: [
      'A {B}, is your notice still up? {qty} {mat}?|B still up. {gold}g|A tempting|B it is meant to be',
      'A what is the {mat} for, {B}?|B the notice says|A I wanted it in your own words|B "{mat}, please"',
      'A {gold}g for {qty} {mat}, {B}?|B is that low?|C it is not high|B it goes up if nobody bites',
      'A {B} needs {mat}. anyone?|B thank you, {A}. louder|A ANYONE?|B that will do',
    ],
  },
};

/** What they are out doing right now, `{place}`: where. */
const DOING: TalkBank = {
  fight: {
    slots: 'place',
    one: ['out in {place}, doing the usual. hitting it until it stops', '{place} is full of things that need a talking to', 'anyone else out in {place}? just checking who will hear me scream', 'swing, step, breathe, swing. {place} is good practice', 'clearing a bit of {place}. it will not stay clear. nothing does'],
    by: { grinder: ['{place}. sword. happy', 'still in {place}. I will leave when it is empty. it is never empty'], hunter: ['good cover in {place}. better targets', 'one shot, one step back. {place} suits me'], casual: ['I am in {place} and something is looking at me'], crafter: ['testing my own work in {place}. so far it holds'], gatherer: ['came to {place} to pick things. now I am fighting. how'], merchant: ['fighting in {place} for my stock like some kind of peasant'] },
    many: [
      'A anyone else out in {place}?|B not on purpose|A stay sharp then',
      'A how do you deal with the ones in {place}?|B:g face first|C:h from far away|D:w by leaving',
      'A {place} is busy today|B busy how|A teeth busy',
      'A if I am not back from {place} by dark|B we split your things|A I was going to say look for me',
    ],
  },
  fightMob: {
    slots: 'mob',
    one: ['{mob} in front of me. brb', 'this {mob} and I are having a disagreement', 'talking while fighting a {mob}. I am very talented', 'why does a {mob} smell like that up close', 'one {mob}, then a sit down'],
    by: { grinder: ['a {mob}. good. I was getting bored'], hunter: ['a {mob}. watch the shoulders, not the teeth'], casual: ['hello, {mob}. can we not', 'I think this {mob} is winning. no. yes. no'], gatherer: ['there is a {mob} standing on my patch and it will not listen'] },
    many: [
      'A any trick to a {mob}?|B hit it more than it hits you|A thank you, {B}. life changing',
      'A currently fighting a {mob}|B then why are you typing|A it is boring me',
      'A {mob}. again|B are they following you?|A I think I am following them',
      'A:c what does a {mob} think it is doing to my armor|B its best',
    ],
  },
  logging: {
    slots: 'mat place',
    one: ['tree one, me nil. trying again', 'chips in my collar, sap on my chin. {place} is lovely', 'cutting {mat}. the trick is to stand on the other side of it', '{mat}, and the good ache in the arms'],
    by: { gatherer: ['listen for the creak, then move. in that order', '{place} has good straight trunks. do not all come at once'], casual: ['timber. is that what you say? timber?'] },
    many: ['A chopping in {place}. good trunks here|B which way do they fall?|A down', 'A does anyone else say sorry to the tree?|B no|C every time', 'A:a sharp axe, short day. dull axe, long day|B and no axe?|A:a sit down, {B}'],
  },
  mining: {
    slots: 'mat place',
    one: ['tap tap tap. {mat}. tap tap', 'dust in my teeth. the vein is good though', '{place} rock is stubborn. so is my pick', 'found a decent vein of {mat}. humming at it'],
    by: { gatherer: ['a good vein sounds different. duller. sweeter', 'you do not fight the rock. you wear it down, like an aunt'], casual: ['mining is just hitting the ground until it pays you'] },
    many: ['A {mat} out here if you have a pick, in {place}|B how is the rock?|A rude', 'A how do you know where to hit?|B:a the crack|A what crack?|B:a the one you make', 'A my hands are still buzzing|B put the pick down|A it is down'],
  },
  stonewright: {
    slots: 'mat place',
    one: ['cutting stone in {place}. slow, loud, honest', '{mat}. every block weighs more than the last, I swear', 'you find the grain, then the grain finds your thumb'],
    many: ['A quarrying {mat} in {place}|B heavy?|A it is stone, {B}|B so, heavy', 'A what do you do with all that stone?|B:c stack it|C:c then stack it better'],
  },
  fishing: {
    slots: 'mat place',
    one: ['line is in. mind is empty. perfect', 'something is nibbling. or it is the river being funny', 'a {mat} just looked at my hook and laughed', 'sat by the water in {place}. do not need anything. maybe a sandwich'],
    by: { gatherer: ['fish the shade, not the sun', 'patience is a bait. {mat} love it'], casual: ['this is my favourite kind of work: the sitting kind'], hunter: ['fishing is hunting for people with chairs'] },
    many: ['A biting?|B not yet|A how long?|B do not ask a fisher that', 'A caught anything in {place}, {A}? yes, thank you, {A}|B are you alright out there|A it is very quiet', 'A:w do you talk to the fish?|B:a only to apologise', 'A quiet water today|B it was. hello, {A}'],
  },
  herbalism: {
    slots: 'mat place',
    one: ['on my knees in {place} looking at leaves. living the dream', '{mat}. pinch, do not pull', 'right leaf, wrong leaf, right leaf, nettle. ow', 'if you smell {mat}, that is my whole coat now'],
    by: { gatherer: ['leave a third, always. it will be there next time', '{mat} hides under its uglier cousin. look twice'], casual: ['is this {mat} or lunch'] },
    many: ['A does {mat} always smell like that?|B only when you touch it|C only when you wash it', 'A picking in {place}. so peaceful|B say that quieter|A why?|B so it stays that way', 'A is this one safe to eat?|B:a everything is safe to eat once'],
  },
  craft: {
    one: ['at the bench. do not talk to me. fine, talk to me', 'measuring. cutting. swearing. the usual order', 'a good hour of work and only one thumb hurt', 'sawdust in the tea again. adds body'],
    by: { crafter: ['cut, fit, look, sigh, fit again', 'the bench is warm, the tools are where I left them. bliss'], grinder: ['I hit metal now. it does not hit back. strange'], casual: ['I am making something. I will know what when it stops'] },
    many: ['A what are you making, {B}?|B a mess|A and after that?|B hopefully not a mess', 'A:c who moved my file?|B which file|A:c the good one|C ...it was the good one?', 'A do you ever get it right first time?|B:c no|C:c once. nobody was watching'],
  },
  trade: {
    one: ['at the post, reading prices like tea leaves', 'I came to sell. I am leaving with more than I brought. how', 'standing at the book doing sums on my fingers', 'one of these days I will list a thing at the right price'],
    by: { merchant: ['the post at a good hour: elbows, coughs, bargains', 'never look keen. I practise in a bucket'], casual: ['I like it here. everyone looks so worried'], grinder: ['too many numbers. where do I put the loot'], gatherer: ['here to turn dirt into gold, roughly speaking'] },
    many: ['A is it always this slow?|B is it always this fast?|C it is always this crowded', 'A what sells?|B:m everything|A what sells well?|B:m ah. that costs', 'A:m rule one: never buy the first one you see|B rule two?|A:m be the first one they see'],
  },
  farm: {
    one: ['in the field. the rows are straight if you squint', 'pulled weeds. the weeds pulled back', 'mud to the elbow. good mud though'],
    by: { gatherer: ['talk nicely to the seedlings. they hear everything'], casual: ['I planted something! I forget what! exciting!'] },
    many: ['A does anyone else count the sprouts?|B no|C every morning', 'A how is the soil?|B dirty|A thank you'],
  },
  trap: {
    one: ['walking the line. quiet feet', 'snares want patience and a poor sense of smell', 'every loop looks right until something walks round it'],
    by: { hunter: ['set it where they are lazy, not where they are clever'] },
    many: ['A do you feel bad for them?|B:h a little|A and then?|B:h and then supper'],
  },
  road: {
    slots: 'place',
    one: ['on the road to {place}. my feet have filed a complaint', 'off to {place}. if I took a wrong turn, nobody tell me yet', 'walking to {place}. counting steps. lost count. starting again', '{place} next. it was closer when I set out', 'long road, good boots, bad singing. bound for {place}'],
    by: { grinder: ['marching to {place}. things there need hitting'], hunter: ['cutting across to {place}. roads are for people who like company'], gatherer: ['off to {place} to see what is growing. best feeling there is'], merchant: ['to {place}. every mile is a cost, every cost is a price'], casual: ['going to {place}, I think. pretty either way'], crafter: ['walking to {place}. mending the strap as I go'] },
    many: [
      'A on my way to {place}. want anything?|B news|A what kind?|B the good kind',
      'A how far is {place}, really?|B further than it looks|C nearer than it feels',
      'A heading for {place}|B mind the hedges|C mind the puddles|A mind your own business, all of you. ty',
      'A anybody else bound for {place}?|B not today|A more road for me then',
      'A:w does this road go to {place}?|B:h the road stays where it is. you go|A:w thank you, {B}, very deep',
    ],
  },
  rest: {
    one: ['sitting down. it is an activity', 'five minutes. then something useful. maybe ten', 'boots off. nobody breathe in', 'watching people hurry. lovely'],
    by: { grinder: ['resting. do not get used to it'], casual: ['this is my best skill, honestly'], merchant: ['idle hands, busy eyes. I am watching all of you'] },
    many: ['A what are you up to?|B this|A it looks like nothing|B it is going very well', 'A is that seat taken?|B by my feet|A and if I asked nicely?|B by my foot', 'A shouldn\'t you be working?|B shouldn\'t you?|C shouldn\'t we all sit down'],
  },
};

const prefixed = (p: string, b: TalkBank): TalkBank => Object.fromEntries(Object.entries(b).map(([k, v]) => [`${p}.${k}`, v]));
/** Every cause of both games, by name. */
export const TALK: TalkBank = {
  banter: BANTER,
  ...prefixed('hour', HOURS),
  ...prefixed('season', SEASON_TALK),
  ...prefixed('self', SELF),
  ...prefixed('market', MARKET),
  ...prefixed('board', BOARD),
  ...prefixed('doing', DOING),
  ...LATELY,
};

// ---------------------------------------------------------------- hellos and goodbyes that keep the hour, and newcomers
/** Beside `greet` and `bye` (chatbank.ts), when it is that hour. */
export const GREET_HOUR: Record<string, string[]> = {
  dawn: ['morning realm', 'morning! the nodes are waiting', 'up with the sun, against my will. hi', 'good morning to whoever made tea', 'early start. regretting it already. hello', 'morning all. who left the sun on'],
  day: ['good day all', 'hi, slept late, missed nothing I hope', 'hello in broad daylight', 'here. sunlit. ready-ish', 'afternoon, folks'],
  dusk: ['evening everyone', 'evening, all. kettle on?', 'here for the evening shift', 'hello. just in time for the nice light', 'evening. what did the day break'],
  night: ['who else is up this late', 'evening. or is it morning. hi', 'night shift reporting', 'hello, fellow bad sleepers', 'could not sleep. hi', 'the moon and I say hello'],
};
export const BYE_HOUR: Record<string, string[]> = {
  dawn: ['sun is up, I am down. night all', 'stayed up all night by accident. bye', 'that is dawn. that is bed'],
  day: ['off for a bit, keep the sun warm', 'off, in broad daylight, like a scoundrel', 'the day can manage the rest without me. bye', 'half a day is still a day. bye all', 'going to go and be useful somewhere else. bye'],
  dusk: ['light is gone and so am I. bye', 'sun is going, I am going. bye', 'the lamps are coming on. that is my sign', 'that is supper. bye all', 'home before dark, for once. bye'],
  night: ['gotta go, gn', 'I have started reading signs twice. gn', 'the owl has the watch. gn', 'goodnight, whoever is still counting ore', 'too dark to find my own feet. night', 'night all', 'ok bed time for real', 'eyes closing. bye', 'if I sleep now I still count as sensible. gn'],
};

/** A newcomer's first words and what an old hand answers (`{p}`: the newcomer). `town`: true of the drawn town alone. */
export const NEWCOMER: { ask: string; say: string[]; town?: true }[] = [
  { ask: 'new here, any tips?', say: ['eat before you fight, {p}, not during', 'pick everything up, {p}. then learn what to keep', 'start small, {p}. slimes, then regrets', '{p}: spare food, sharp tool, no shame in running'] },
  { ask: 'hello! just started', say: ['welcome {p}! it only gets muddier', 'hi {p}, stay close to town at first', 'hey {p}. chop, sell, eat, repeat', 'welcome {p}, you picked a good day for it'] },
  { ask: 'first day, where do I go?', say: ['just outside the gate, {p}. not further. trust me', 'trees first, {p}. trees are patient teachers', '{p}, follow the sound of chopping'] },
  { ask: 'what should a beginner do first?', say: ['cut some pine and sell it, {p}. then buy lunch', 'learn to cook, {p}. thank me later', 'find a tool you like, {p}, and wear it out'] },
  { ask: 'is it normal to be this lost?', say: ['completely, {p}. it passes. mostly', '{p}, I have been lost since I got here', 'normal, {p}. pick a road, any road, come back before dark'] },
  { ask: 'hi everyone, just got here. is it always this busy?', say: ['wait until somebody drops something shiny, {p}', 'busier, {p}. hello!', 'this is the quiet version, {p}. welcome'] },
  { ask: 'just arrived. why is everyone carrying so many logs', say: ['you will be too by tonight, {p}', 'logs are gold that has not been to market yet, {p}'] },
  { ask: 'new face here, say hi', say: ['hi {p}!', 'hi, new face {p}', 'hello {p}. nice boots. they will not last'] },
  { ask: 'my first sword! which end do I hold', say: ['the end that is not in you, {p}', 'the short end, {p}. welcome!', '{p}: handle, blade, trouble, in that order'] },
  { ask: 'hello, somebody told me there was work here?', say: ['more than you have arms for, {p}. read the board', 'the board has notices, {p}. start with a small one', 'work, mud, soup, {p}. welcome'] },
  { ask: 'there is a red rag on a stake out there. do I take it?', say: ['leave it where it is, {p}. it is telling you something', 'no, {p}! somebody put that up so you would stop and think', 'read it, {p}. then decide how brave you are'] },
  { ask: 'what is the round brick thing that smokes?', say: ['that is the kiln, {p}. clay goes in, pots come out, eyebrows are extra', 'the kiln, {p}. dig clay first, then come and be patient', 'a kiln, {p}. stand back from the door'] },
  { ask: 'can you only get logs from a tree?', say: ['logs, resin, bark, {p}. a good axe asks the tree for more', 'no, {p}. get better at it and you can choose what you are after', 'at first, {p}. then you learn to look at the bark'] },
  { ask: 'is there a trick to not dying?', say: ['watch what it does before it does it, {p}', 'eat early, {p}. leave earlier', 'several, {p}. walking away is the best one'] },
  { ask: 'do people really live here all day?', say: ['some of us have a bed and everything, {p}', 'live, trade, complain, {p}. sit down, you will see'] },
  { ask: 'freshly off the road, where do I sell things?', town: true, say: ['the Cartmarket, {p}. big square, west of the well', 'trading post on the Cartmarket, {p}. follow the elbows', 'west from the well, {p}. if you see awnings, you are there'] },
  { ask: 'just arrived, where is the smith?', town: true, say: ['Bell Yard, {p}. east of the well, follow the ringing', 'east down Axle Street, {p}. Bell Yard. you will hear it', 'Bell Yard, {p}. bring what is broken'] },
  { ask: 'just got in. is there anything to eat in this town?', town: true, say: ['the Hearth, {p}, on Wagon Row. ask what is in the pot', 'Wagon Row, {p}. follow your nose to the Hearth', 'south of the well, turn right, {p}. Mother Ressa will find you'] },
  { ask: 'hello! what is that big gate over there?', town: true, say: ['east? that is the Bridge Gate, {p}. big road beyond it', 'gates have names here, {p}. Bridge is east, Levels is south-west'] },
];

/** Answers to a player who greets the realm or asks it something, beside chatbank.ts's. */
export const REPLY_HI: string[] = ['{p}! pull up a log', 'hello {p}, how are the boots', 'evening or whatever it is, {p}', 'oh good, {p} is here', 'hi {p}. behaving?', 'hey {p}, just in time for nothing much', '{p}, hello from the slow lane'];
export const REPLY_Q: string[] = ['I had an answer yesterday', 'short answer: maybe. long answer: also maybe', 'somebody at the hearth will swear they know', 'I would try it twice before asking me', 'if you find out, tell the rest of us', 'my cousin says yes. my cousin is often wrong', 'not a clue, but I admire the question', 'try it and shout if it bites'];

/** Far away, somebody answers what the whole realm just read: the player's rare find; the player's level (`{skill}` `{lvl}`). */
export const FAR_DROP: string[] = ['whoa gz', 'lucky!!', 'nice {rarity}', 'jealous', 'price check on that?', 'and I found a boot today. gz', 'what did you do, ask politely? gz', 'some people get {rarity}, some people get mud', 'gz! now hide it', 'that is somebody\'s good day', 'show it to us at the post'];
export const FAR_LEVEL: string[] = ['gz on {lvl} {skill}!', 'gz', 'nice, {lvl}!', 'grats', '{lvl} {skill}? do you sleep?', '{lvl}! save some for the rest of us', 'gz, that one is a slow climb', 'well earned. {lvl} is no joke', 'I remember my {skill} at {lvl}. no I do not. gz'];

/** More for what adventurers do every hour (chatbank.ts `chatPool` adds them; the slots are CHAT_SLOTS'). */
export const MORE: Record<string, string[]> = {
  greet: ['hello, who left all this work lying about', 'hi. I am only here because I said I would be', 'hello. do I smell soup', 'well, I am up. somebody make it worth it', 'hi all, did anybody feed the fire', 'hello, hello. same boots, new me', 'whatever the hour, I am here for all of it', 'oh good, it is all still here', 'hi. I had a plan, it was a good plan, it is gone', 'hi hi. what is on fire', 'back. where were we', 'hello all, be gentle', 'here and mostly awake', 'good to be back in my own boots', 'did it get bigger while I was away', 'hi. nobody look at my hair', 'reporting for whatever this is', 'made it. hello', 'hello realm, I brought nothing', 'right. let us see what broke'],
  bye: ['that is enough being brave for one day', 'right, that is me', 'I am off. if I left a boot somewhere, it is a gift', 'off home. do not solve anything without me', 'bye all. my knees voted', 'going. gone. nearly', 'enough. tomorrow the mud can have me again', 'my purse is empty and so am I. bye', 'off to lie down and think about sheep', 'I am leaving while I still like you all', 'that was a day. bye', 'if anybody asks, I left an hour ago', 'bye. keep a seat warm, not too warm', 'bag down, boots off, bye', 'off. nobody touch my spot', 'bye all. if I dream of ore I am sending a bill', 'time to go be a person. bye', 'going before I say "one more" again', 'leaving on a good note, for once', 'bye! do not have fun without me', 'my bed called. it was firm about it', 'see you all next time, same mud'],
  levelUp: ['{lvl} {skill}. somebody ring something', '{skill} {lvl}! I would like to thank my elbows', '{skill} {lvl}. it only took everything', 'and that makes {lvl} in {skill}. next', '{lvl}! {skill}! I am telling everyone I meet', 'my {skill} says {lvl} now. my back says stop', 'hey, {skill} {lvl}. felt that one', '{skill} went up to {lvl} while I was complaining about it', 'who has two thumbs and {lvl} {skill}', '{lvl} {skill}. the first cup is on me, the rest are on you'],
  rareDrop: ['{item}. from a {mob}. I am going to sit on the grass for a bit', 'I would like everyone to look at {item}. thank you', '{mob} down, {item} up. I love this job', 'is this real? {item}? it is real', 'a {mob} was carrying {item}. where was it even keeping it', '{item}! nobody breathe on it', 'today I was brave and got {item}. tomorrow I will be normal'],
  death: ['a {mob} and I disagreed. it was right', 'lost to a {mob}. do not ask for details', 'tell people it was something bigger than a {mob}', 'woke up at home. thanks, {mob}', 'the plan was good. the {mob} had not read it', 'I zigged. the {mob} also zigged', 'one {mob}, one mistake, one long walk back', 'I had food in my bag the whole time. the {mob} knew', 'I was winning. ask the {mob}. do not ask the {mob}'],
  wts: ['{mat} up on the post, {price}g. be kind', '{qty} {mat}, {price}g each, one careful owner', 'my bag says sell {mat}. {price}g says my bag', '{mat}, {price}g. I would keep it if I had shelves', 'fresh {mat} on the book, {price}g, going on looks alone', 'who needs {mat}? {price}g. I will not cry when it leaves', '{price}g for {mat}. my last price until the next one', 'if you were waiting for {mat}, stop waiting. {price}g'],
  wtb: ['need {qty} {mat}, {price}g each. my bench is judging me', 'paying {price}g for {mat}, no questions', '{mat}? anyone? {price}g and a firm handshake', 'I will take {mat} at {price}g, any shape, any smell', 'offer is up: {mat}, {price}g', '{qty} {mat} short of a finished job. {price}g each', 'still after {mat}. {price}g on the book', '{price}g for your {mat}. you were not using it'],
  priceUp: ['{mat} at {price}g. I should have hoarded', 'somebody explain {price}g for {mat}. slowly', 'I had {mat} last week. I had so much {mat}', '{price}g for {mat}. right. walking to get my own', 'the {mat} sellers are smiling. I do not like it', '{mat} costs {price}g and my heart'],
  priceDown: ['{mat} for next to nothing. who did this', 'everyone brought {mat} to market. everyone', 'I picked {mat} for THIS price?', 'good day to need {mat}. bad day to have it', 'you could pave a road with all this {mat}', '{mat} is so cheap I bought some out of pity'],
};
