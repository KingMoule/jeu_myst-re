/**
 * Chat bank 1 (population2 N5): more templates for the kinds in `CHAT` (names.ts), personality variants, party talk
 * and short threads. Every line is a template fired by a real sim event; `{slot}` names must be among the slots the
 * call site fills (`CHAT_SLOTS`), and a line never states a fact the event did not give. Max ~120 characters.
 * The sim draws from today's `CHAT` plus this bank through `pickChatLine` (one helper, one repetition guard).
 */
import { CHAT, type Personality } from './names';

export type ChatKind = keyof typeof CHAT;

/** The slots each call site in sim.ts fills (a template may use any subset, never another name). */
export const CHAT_SLOTS: Record<ChatKind, string[]> = {
  greet: [], bye: [], idle: [], replyQ: [], newPlayer: [], riftDone: [],
  replyHi: ['p'], welcomeNew: ['p'],
  levelUp: ['skill', 'lvl'],
  rareDrop: ['item', 'mob'],
  death: ['mob'],
  wts: ['qty', 'mat', 'price'],
  wtb: ['mat', 'price', 'qty', 'skill'],
  priceUp: ['mat', 'price'],
  priceDown: ['mat'],
  riftOpen: ['zone'],
  trapline: ['qty', 'good', 'critter'],
  traprare: ['critter', 'good'],
  trapraid: ['mob', 'warren'],
  trapworn: ['kit'],
  granary: ['qty', 'mat', 'patron', 'gold'],
  granaryseason: ['qty', 'mat', 'patron', 'gold'],
  harvest: ['qty', 'crop'],
  disenchant: ['item', 'qty'],
  enchantWin: ['rarity', 'item'],
  enchantFail: ['op'],
  talisman: ['item', 'trophy', 'virtue'],
  leather: ['item', 'leather', 'grain'],
  swooped: ['mob'], webbed: ['mob'], rooted: ['mob'], dragged: ['mob'], smoked: ['mob'], splitwisp: ['mob'],
  repairBill: ['gold'],
  mendKit: ['kit'],
};

/** Extra lines per kind, drawn together with today's `CHAT[kind]`. */
export const BANK: Partial<Record<ChatKind, string[]>> = {
  greet: ['good to see the fire lit', 'hello hello', 'morning. or whatever it is', 'sorry, late. what did I miss?', 'ahoy, hearth crowd', 'back from the road, hi all', 'quiet in here, or is it just me?', 'evening, all. kettle on?'],
  bye: ['heading out, mind the wolves', 'bag is full, so am I. night', 'off to bed, the road will keep', 'later all, save me a rift', 'that is my cue. cya', 'sleep time. see you at the hearth'],
  levelUp: ['{skill} {lvl}, my hands finally know what they are doing', 'just hit {lvl} in {skill}, tea is on me', 'oh nice, {skill} {lvl}', '{skill} is {lvl} now. slow but sure', 'one more nudge and {skill} {lvl} is done. wait. it is done', '{lvl} {skill}! the old me would be proud', '{skill} {lvl}. the night is young'],
  rareDrop: ['{item}?? from a {mob}?? sit down everyone', 'a {mob} just handed me {item}, I am shaking', 'look what the {mob} left behind: {item}', '{item}. I will be thinking about this all week', 'ok the {mob} can keep living, it gave me {item}', 'I did not even want to fight a {mob}, and now {item}', 'checking my bag twice: yes, {item}'],
  death: ['and the {mob} wins again', 'did not see the {mob} until it was too late', 'respawning, thanks to a {mob}', 'the {mob} had a good day, I did not', 'note to self: do not poke the {mob}', 'ok that {mob} is not for my level yet', 'lost to a {mob}, walking back with dignity', 'my armor and I both regret that {mob}'],
  wts: ['{qty}x {mat} for sale, {price}g, fair and square', 'got {qty} {mat} too many. {price}g ea, no haggle', 'clearing my bag: {mat} at {price}g', 'WTS {mat}. {qty} of them, {price}g a piece', 'fresh {mat}, {qty} on the post at {price}g', 'bag space needed: {qty}x {mat}, {price}g ea', 'who wants {mat}? {price}g and they are yours'],
  wtb: ['looking for {mat}, {price}g each if good', 'WTB {qty} {mat}, will pay {price}', 'my {skill} is stalled for want of {mat}', 'need {qty}x {mat}, name your price near {price}g', 'anyone sitting on {mat}? {price}g waiting', 'short on {mat} for {skill}. paying {price}', 'buying {mat}, {qty} please, {price}g ea'],
  priceUp: ['{mat} at {price}g, the post has lost its mind', 'sold {mat} too early, now it is {price}g', 'did something happen to {mat}? {price}g!', 'the {mat} price is a rumor I cannot afford', 'hold your {mat}, it is climbing: {price}g', '{price}g for {mat}. I will gather it myself, thanks', 'someone has been hoarding {mat}, I can tell'],
  priceDown: ['bought {mat} cheap today, thank you sellers', '{mat} is sliding again', 'everyone and their cousin has {mat} to sell now', 'if you need {mat}, now is the time', 'selling {mat} feels like giving it away', 'the {mat} market is asleep', '{mat} prices fell off a cliff, mind your step'],
  riftOpen: ['{zone} is cracked open, bring a friend', 'a rift in {zone}! coming from the town', 'rift at {zone}, I need a few more hands', 'who is near {zone}? something just tore open', '{zone} rift is up. heal me and I will hit things', 'rift! {zone}! keep your potions close'],
  riftDone: ['it is closed, back to the hearth', 'that was close at the end', 'the rift has shut. everyone alive?', 'nice work, all of you', 'my arms are tired. good rift though', 'loot was fine, company was better', 'rift down, feet up'],
  idle: ['does anyone actually read the notice board?', 'the hearth is the best seat in town', 'my boots have not been dry in a week', 'anyone else hear that humming at night?', 'bread tastes better after a long walk', 'I swear the road is longer today', 'the market square smells like rain', 'what is everyone saving up for?', 'this season suits the croft folk', 'quiet day. I like those'],
  replyHi: ['well met, {p}', 'hello {p}, come sit', 'oh hey {p}', 'good day {p}', 'there you are, {p}', 'hi {p}, mind the mud'],
  replyQ: ['could be, could be', 'ask at the hearth, they know', 'I wondered that too', 'give it a day and see', 'wish I knew', 'maybe? I would not bet gold on it', 'good question, honestly'],
  newPlayer: ['hello, is the road safe to the south?', 'just arrived, where is the smith?', 'new face here, say hi', 'freshly off the road, any advice?', 'hi everyone, first time in the market', 'what should a beginner do first?', 'is it normal to be this lost?', 'hello! what is that big gate over there?'],
  trapline: ['walked the line: {qty} {good} from the {critter}s', 'the {critter}s kept me busy, {qty} {good}', '{qty} {good} from the snares, quiet morning', 'line check done. {qty} {good} and sore feet', 'the {critter} traffic is good: {qty} {good}', '{qty} {good}, fresh from the trap line'],
  traprare: ['look at that, a {critter}. the {good} is mine now', 'a {critter} in the snare, luck of the year', 'caught a {critter}! {good} for the right buyer', 'the {critter} walked right in. {good} on offer', 'a real {critter}, and {good} to boot', 'I will remember this {critter}. {good} for sale'],
  trapraid: ['the {warren} is crawling with {mob}s, leaving the snares', 'a {mob} pack tore through the {warren}. back later', 'no catch, the {mob}s raided the {warren}', '{mob}s at the {warren} again. someone help?', 'cannot set snares with {mob}s around the {warren}', 'my line at the {warren} is ruined by {mob}s'],
  trapworn: ['{kit} is done, I can feel it', 'the old {kit} just snapped. need a spare', 'anyone selling a {kit}? mine gave out', 'my {kit} lasted longer than I did. gone now', 'out of {kit}, so out of work', 'time to replace the {kit}. again'],
  granary: ['{patron} took {qty} {mat}. {gold}g, thank you', 'delivered {qty} {mat} to {patron}, paid {gold}g', 'the granary post is honest: {gold}g for {qty} {mat}', '{qty} {mat} for {patron}, done and paid', 'easy work today: {mat} to {patron}, {gold}g', '{patron} sent me off with {gold}g for {qty} {mat}', 'filled {patron}s order. {gold}g and a nod'],
  granaryseason: ['the call for {mat} is answered, {patron} paid {gold}g', '{qty} {mat} for {patron}, season done, {gold}g', 'whole season for {gold}g, and I would do it again', 'delivered {qty} {mat}. {patron} nodded. that is enough', 'the {patron} call took weeks, {gold}g makes it fair', '{mat} delivered to {patron}. field is resting now', 'what a season. {qty} {mat}, {gold}g, one tired back'],
  harvest: ['got {qty} {crop} off the rows', '{qty} {crop} in the basket, good soil', 'finished the field: {qty} {crop}', 'the {crop} came up well, {qty} of them', 'my {qty} {crop} are ready for the post', '{crop} season is generous. {qty} so far', '{qty} {crop}, and the sun was kind'],
  disenchant: ['{item} gone to motes, {qty} of them', 'broke a {item}, got {qty} motes', 'the circle took my {item}. {qty} motes, fair', 'goodbye {item}. hello {qty} motes', 'nobody wanted the {item}, now {qty} motes', 'motes are worth more than the {item} was', 'the {item} is dust, {qty} motes in the bag'],
  enchantWin: ['{item} is {rarity} now, my hands are shaking', 'a {rarity} {item}! the circle was kind', 'ascension done: {rarity} {item}', 'the {item} glows {rarity}. I did not expect that', '{rarity}! for a {item}! I will frame it', 'runestones liked me tonight: {rarity} {item}'],
  enchantFail: ['{op} fizzled and my motes with it', 'the circle just coughed. {op} failed', 'well, that {op} was a waste', 'the runestones say no to my {op}', '{op} did not take. back to the grind', 'dust, smoke, nothing. {op} failed'],
  talisman: ['the lodge bench gave me a {item}. {virtue} inside', 'a {item} from {trophy}, and the {virtue} took', 'carving {trophy} is smelly work, the {item} is worth it', '{item} done, {virtue} and all', 'new {item}, built around {trophy}', 'the {virtue} on this {item} is subtle but real'],
  leather: ['{item} stitched from {leather}. {grain} showed up nicely', 'tannery bench gave me a {item}, {grain} and all', 'the {leather} turned into a lovely {item}', 'stitched a {item}, {grain} clear in the hide', '{item} finished. {leather} is a good material', 'new {item}, with {grain} in the weave'],
  swooped: ['{mob} again, from the sky, always from the sky', 'was minding my business and a {mob} said no', 'look up when a {mob} is near. I did not', 'a {mob} dive costs more than it looks', 'the {mob} came down like a dropped stone', 'my hat is gone and so is the {mob}'],
  webbed: ['a {mob} web has my feet. send help', 'hate those {mob} webs, sticky as a bad idea', 'the {mob} left its silk on the path, I am in it', 'stuck in {mob} web, wiggling nobly', 'if you see {mob} silk, walk around it', '{mob} spat at me and my boots are glued'],
  rooted: ['the {mob} grabbed my feet, and it did not look like a tree', '{mob} roots. never trust a quiet stump', 'rooted by a {mob}, could only wave', 'the ground woke up: a {mob}', '{mob}s hide in plain sight in the woods', 'held fast by a {mob}, ankles hate me'],
  dragged: ['pulled in by a {mob}, I hate the fen', 'a {mob} drag is stronger than it looks', 'got hauled by a {mob} halfway across the mud', 'the {mob} tugs and tugs. out is the only way', 'the fen tried to keep me, thanks to a {mob}', 'mud to my knees and a {mob} grinning'],
  smoked: ['the {mob} smoke got in my eyes and my pack', 'a {mob} cloud is not a place to fight', 'coughing from the {mob} smoke, leaving', 'smoke from a {mob} sticks to everything', 'step out of the {mob} cloud first, fight second', 'the {mob} blew smoke and I lost it'],
  splitwisp: ['killed a {mob}. then two {mob}s. fun', 'the {mob} split and doubled my work', 'one {mob} becomes two, count them', 'mind the {mob}, it divides when it dies', 'I only wanted one {mob}', 'a {mob} in two parts is still a {mob}'],
  mendKit: ['{kit} saved me the walk home', 'stitched and riveted in the mud with a {kit}. back to it', 'always carry a {kit}, trust me', 'my gear was hanging by a thread. one {kit} later, fine'],
  repairBill: ['{gold}g at the smith, my wallet cries', 'fixing my gear cost {gold}g today', 'smith took {gold}g and gave me back my armor', 'repairs: {gold}g. worth it, I suppose', '{gold}g to mend. fighting is not cheap', 'I paid {gold}g for a bit of stitching, honestly'],
  welcomeNew: ['welcome {p}, the hearth is warm', 'hello {p}, ask if you get lost', 'hey {p}, stay near the town first', 'welcome {p}! gather a little before you fight', 'good to see you, {p}', 'hi {p}, the smith is just by the gate'],
};

/** Lines only a given personality says (the union with the general pool is drawn, so tone varies, not volume). */
export const BANK_BY_PERSONALITY: Partial<Record<ChatKind, Partial<Record<Personality, string[]>>>> = {
  greet: {
    grinder: ['ready to hit something', 'fresh sword, fresh start. hi'],
    hunter: ['tracks on the north road, hi all', 'back with a full quiver, hello'],
    gatherer: ['baskets are empty, so hello', 'morning! the nodes are waiting'],
    crafter: ['the bench is warm, hi everyone', 'hello, I have a queue of orders'],
    merchant: ['market is open, hello all', 'greetings, may your margins be thick'],
    casual: ['oh hi! just wandering', 'no plan today. hello!'],
  },
  idle: {
    grinder: ['a good fight clears the head', 'the next boss is mine, you will see'],
    hunter: ['wolves leave better tracks than people', 'a quiet bow is a happy bow'],
    gatherer: ['the nodes respawn faster than I expected', 'ore, wood, fish. a calm life'],
    crafter: ['a proper joint beats a loud hammer', 'the bench is my favorite place in the realm'],
    merchant: ['the spread on some goods is a gift', 'I read the board before I read the sky'],
    casual: ['I just like walking around here', 'is there a nice spot to watch the sun go down?'],
  },
  death: {
    grinder: ['again! I will get that {mob} next time', 'the {mob} got lucky'],
    hunter: ['the {mob} saw me first. my bad', 'tracked a {mob} and became the track'],
    gatherer: ['I only wanted herbs and a {mob} showed up', 'a {mob} ruined a perfectly good node'],
    crafter: ['the {mob} did not care how good my gear was', 'my fine work met a {mob}, and lost'],
    merchant: ['a {mob} and my purse took a hit', 'deaths are a cost of business, damn that {mob}'],
    casual: ['oops. a {mob}. lovely walk though', 'the {mob} was not a friendly one'],
  },
  levelUp: {
    grinder: ['{skill} {lvl}, the numbers go up', 'my {skill} is {lvl} and I am not done'],
    hunter: ['{skill} {lvl} and a fine day to be out', 'a bit of {skill} {lvl} on the trail'],
    gatherer: ['{skill} {lvl}, the work paid off', 'every node counts. {skill} {lvl}'],
    crafter: ['{skill} {lvl}, the steady hand wins', 'my {skill} reached {lvl}, one cut at a time'],
    merchant: ['{skill} {lvl}. an investment that paid', '{lvl} in {skill}, and I did not even sell it'],
    casual: ['oh, {skill} {lvl}. lovely', '{skill} {lvl}? I did not even notice'],
  },
  rareDrop: {
    grinder: ['{item} from a {mob}! that is the grind', 'the {mob} paid out: {item}'],
    hunter: ['a {mob} gave me {item}. a good hunt', '{item} from the {mob}, clean shot'],
    gatherer: ['a {mob}? and a {item}? I was just passing', 'got {item}, off a {mob}, totally by accident'],
    crafter: ['{item} from a {mob}. the bench will love this', 'a {item}! a nice base for later'],
    merchant: ['{item}. I know a buyer, from a {mob} no less', '{item} dropped. that is pure margin'],
    casual: ['oh, a {item}? from a {mob}? neat', 'I have no idea what {item} does but yay'],
  },
  wts: {
    grinder: ['loot clearing: {qty}x {mat}, {price}g', 'selling {mat} I picked up, {price}g'],
    hunter: ['{mat} from the hunt, {qty} at {price}g', 'trophies and {mat}, {price}g each'],
    gatherer: ['{qty} {mat}, hand-gathered, {price}g', 'straight from the node: {mat} at {price}g'],
    crafter: ['spare {mat} off the bench, {qty} at {price}g', 'have {mat} after a batch: {price}g ea'],
    merchant: ['quality {mat}, {qty} at {price}g, shop around', '{mat}, {price}g, volume discount if you ask'],
    casual: ['I have {mat} I do not need: {price}g?', 'someone take my {mat}, {price}g ea'],
  },
  riftOpen: {
    grinder: ['rift in {zone}! this is what I live for', 'rift! who is hitting hard?'],
    hunter: ['{zone} is open. I will watch the flanks', 'heard a rift in {zone}, bow ready'],
    gatherer: ['a rift in {zone}? well, I have a sword too', 'rift in {zone}, bring bandages'],
    crafter: ['rift at {zone}, and I did not repair my gear yet', 'a rift in {zone}, cheer for me, I guess'],
    merchant: ['rift in {zone}! prices will bounce, mark my words', '{zone} rift means loot, and loot means trade'],
    casual: ['a rift in {zone}? I have time. coming', 'can someone tell me what to do at the {zone} rift?'],
  },
  bye: {
    grinder: ['see you in the next fight', 'resting my arm, cya'],
    hunter: ['quiet night out there, going to bed', 'back to camp. cya'],
    gatherer: ['nodes will wait. night all', 'baskets full, bed calls'],
    crafter: ['the bench can rest, so can I', 'closing up the workshop, night'],
    merchant: ['stalls closed, prices open. night', 'books balanced, going to sleep'],
    casual: ['bye bye! it was nice', 'time to nap. cya'],
  },
};

// ---------------------------------------------------------------- party talk (spoken by game/parties.ts)
export type PartyIntent = 'invite' | 'accept' | 'refuse' | 'leaveSoon' | 'joined' | 'thanks' | 'regroup';
/** Slots: {p} the player or the addressee, {leader} the leader, {place} where the party is, {goal} what it is doing. */
export const PARTY_SLOTS: Record<PartyIntent, string[]> = {
  invite: ['p', 'place', 'goal'], accept: ['p', 'leader'], refuse: ['p'], leaveSoon: ['p', 'leader'],
  joined: ['p', 'leader'], thanks: ['p'], regroup: ['p', 'place', 'goal'],
};
export const PARTY_LINES: Record<PartyIntent, string[]> = {
  invite: ['{p}, want to join us? we are heading to {place}', 'room in the party, {p}. going to {place}', '{p}, come along, {goal}', 'hey {p}, we could use you for {goal}', '{p}, join up? we leave for {place} now', 'party has a seat free, {p}. {goal}'],
  accept: ['yes, count me in, {p}', 'sure thing, {p}. lead on', 'gladly. thanks for the invite, {leader}', 'in. let us go', 'happy to, {p}', 'ok, I am coming along'],
  refuse: ['sorry {p}, not now', 'cannot join, {p}, maybe later', 'thanks {p}, but I am in the middle of something', 'not this time, {p}. good luck out there', 'I would, {p}, but I am almost out of time', 'next time, {p}, promise'],
  leaveSoon: ['{leader}, I have to go soon, last stretch only', 'one more fight and I am off, {p}', 'heads up, {p}, I will log out soon', 'need to head home shortly, {leader}', 'I can do a bit more, then I am out', 'running short on time, sorry'],
  joined: ['hello {leader}, thanks for having me', 'I am in. what is the plan?', 'joined up, {p}. ready', 'hi all, glad to be here', 'party member reporting, {leader}', 'in the party now. lead on, {leader}'],
  thanks: ['thanks for the help, {p}', 'good run, {p}', 'that went smoothly, thanks {p}', 'cheers {p}, I owe you one', 'well fought, {p}', 'nice teamwork, everyone'],
  regroup: ['{p}, back to me, regroup at {place}', 'let us regroup near {place}', 'gather up, {goal} next', 'wait for me, {p}', 'we split up. meet at {place}', 'everyone here? ok, {goal}'],
};
/** Refusal reasons (a refusal always carries its real reason; the sim passes the matching key). */
export type RefuseReason = 'busy' | 'tired' | 'gear' | 'far' | 'party' | 'role';
export const REFUSE_REASONS: Record<RefuseReason, string[]> = {
  busy: ['sorry {p}, I am busy with a job right now', 'I am in the middle of a task, {p}'],
  tired: ['{p}, I am about to log off', 'I am winding down, {p}, not tonight'],
  gear: ['{p}, my gear is nearly broken, repairs first', 'I need to fix my gear before I join anyone, {p}'],
  far: ['I am too far away to reach you in time, {p}', '{p}, I am on the other side of the realm'],
  party: ['I am already in a party, {p}', 'sorry {p}, my party is full already'],
  role: ['{p}, I would be dead weight in a group right now', 'not my fight, {p}. try someone else'],
};

// ---------------------------------------------------------------- threads (picked by game/chatdirector.ts)
export type ThreadCause = 'trade' | 'request' | 'bond';
/** A thread is 2-3 turns, A then B then (maybe) A. Slots: {p} the other speaker, {mat} {qty} {price} (trade: the amount and price just traded; request: the open bid's amount and price). */
export const THREADS: Record<ThreadCause, { slots: string[]; threads: string[][] }> = {
  trade: {
    slots: ['p', 'mat', 'qty', 'price'],
    threads: [
      ['{p}, still selling {mat}?', 'yes, same as last time, {price}g', 'sold, sending the gold now'],
      ['how much for {qty} {mat}, {p}?', '{price}g each, the usual', 'fair. I will take them'],
      ['{p}, is {mat} at {price}g firm?', 'firm. it is what I paid in time', 'ok, I will think about it'],
      ['{p} did you get my gold for the {mat}?', 'got it, thanks. all yours'],
      ['I have {qty} {mat}, {p}, {price}g?', 'too much. {price}g feels high', 'then someone else will take them'],
      ['{p} your {mat} was good, thanks', 'glad. come again when you need {mat}'],
    ],
  },
  request: {
    slots: ['p', 'mat', 'qty', 'price'],
    threads: [
      ['{p}, can you find {qty} {mat} for me?', 'I will check my bag and the post', 'any luck? I will pay {price}g'],
      ['anyone have {mat}? I need {qty}', '{p}, I have some, {price}g?', 'deal, sending you the coin'],
      ['{p}, I am short on {mat} for a job', 'how many? I have some', 'perfect, bring them to the post'],
      ['looking for {mat}, {p}, ever see it?', 'in the market, yes, not cheap', 'then I will bid {price}g'],
      ['{p}, do you know who sells {mat}?', 'try the post, I saw some listed'],
    ],
  },
  bond: {
    slots: ['p'],
    threads: [
      ['{p}, good to see you again', 'and you. been a while', 'let us catch up at the hearth'],
      ['{p}, remember the last fight?', 'how could I forget that one', 'anytime, friend'],
      ['hey {p}, thanks for earlier', 'no trouble at all, friend'],
      ['{p}, are you coming to the next rift?', 'if I am online, yes', 'then I will save a spot'],
      ['{p}, still want to team up some day?', 'sure, just whistle', 'whistling now, ha'],
      ['{p}, how is your day?', 'quiet, and yours?', 'same. that is not bad'],
    ],
  },
};

// ---------------------------------------------------------------- talk about the player (picked by game/chatdirector.ts)
/** A notable thing the player really just did where adventurers could see it (chat7). */
export type PlayerCause = 'level' | 'drop' | 'elite';
/** How the opener feels about the player (bonds.ts affinity): fond, cold, or neither. */
export type PlayerTone = 'fond' | 'cold' | 'plain';
/** How the one who answers feels about the opener: a friend, a rival, or neither. */
export type AnswerTone = 'friend' | 'rival' | 'plain';
/**
 * Two-line threads about the player: a nearby adventurer comments (by tone, plus a few personality lines) and maybe a
 * second one answers the first (by their relation). Slots: {p} the player, {a} the opener (answers only), and per cause
 * level: {skill} {lvl}; drop: {item} {rarity}; elite: {mob} (the elite's name) {kind} (its kind, lower case).
 * A line only says what the onlookers saw: the level announcement, the item in the player's hands, the elite falling.
 */
export const PLAYER_TALK: Record<PlayerCause, { slots: string[]; open: Record<PlayerTone, string[]>; byPers: Partial<Record<Personality, string[]>>; answer: Record<AnswerTone, string[]> }> = {
  level: {
    slots: ['p', 'a', 'skill', 'lvl'],
    open: {
      fond: ['{skill} {lvl}! well earned, {p}', 'there it is, {p}. {lvl} {skill}, I saw the glow', 'gz {p}! {skill} {lvl} suits you', 'proud of you, {p}. {skill} {lvl}', '{p} just lit up like a lantern. {lvl}, nice'],
      cold: ['{skill} {lvl}, {p}? took you long enough', 'oh look, {p} found the next {skill} level', '{lvl} {skill}. do not let it go to your head, {p}', 'hm. {p} hit {lvl}. the bar is low today'],
      plain: ['gz on {skill} {lvl}, {p}', 'saw that glow. {lvl} {skill}?', 'nice one, {p}. {skill} {lvl}', 'gz {p}', 'grats on {lvl}, {p}', '{skill} {lvl}, nice. the next one is slower'],
    },
    byPers: {
      grinder: ['{lvl} {skill}, {p}. now keep the pace', 'gz {p}. {lvl} is where the real work starts'],
      crafter: ['{skill} {lvl}, {p}. steady hands pay off', 'a fine {lvl}, {p}. the bench notices these things'],
      merchant: ['{skill} {lvl}, {p}? that will show in your prices', 'gz {p}. {lvl} {skill} is worth gold, you know'],
      casual: ['oh! {p} leveled. yay, {lvl}', 'what was that sparkle? ah, {skill} {lvl}. gz {p}'],
      gatherer: ['{skill} {lvl}, {p}. the nodes will treat you kinder now'],
      hunter: ['{lvl} {skill}, {p}. a good day on the trail'],
    },
    answer: {
      friend: ['what {a} said. gz {p}', 'agreed, {a}. well done {p}', 'ha, {a} is right, gz', '{a} cheering means it was earned'],
      rival: ['gz {p}. {a}, take notes', 'gz {p}. not you, {a}', '{a}, your turn next. if ever', 'nice {p}. {a}, still waiting on yours'],
      plain: ['gz from me too', 'grats {p}', 'nice, {p}', '+1, gz', 'well played, {p}', 'gz gz'],
    },
  },
  drop: {
    slots: ['p', 'a', 'item', 'rarity'],
    open: {
      fond: ['{p}! is that {item}? oh that is lovely', '{item}, {p}! you deserve it', 'look at {p} with a {rarity} in hand. gz', 'wear the {item} well, {p}', 'saw it drop! {item}, {p}, nice'],
      cold: ['{item}? of course it went to {p}', 'some of us farm all week. {p} trips over {item}', 'a {rarity} for {p}. the realm is unfair', 'enjoy the {item}, {p}. while it lasts'],
      plain: ['whoa, {item}? gz {p}', 'is that a {rarity}? lucky, {p}', 'nice {item}, {p}', 'saw the shine from here. gz on {item}', 'gz on the {rarity}, {p}', '{item}! what are the odds, {p}'],
    },
    byPers: {
      merchant: ['{item}, {p}? if you ever sell, talk to me first', 'a {rarity} like that moves fast at the post, {p}'],
      crafter: ['that {item} is a fine base, {p}', 'nice {item}, {p}. I would not touch a thread of it'],
      grinder: ['{item}. that is what the grind is for, {p}', 'gz {p}. now go get a second one'],
      casual: ['ooh shiny. what is {item}? gz {p}!', 'that {item} looks pretty, {p}'],
    },
    answer: {
      friend: ['{a} is right, that {item} is a beauty', 'ha, {a} spotted it first. gz {p}', 'what {a} said. gz', 'drinks on {p} then, right {a}?'],
      rival: ['gz {p}. {a}, keep dreaming', '{a}, do not even ask to borrow it', 'nice {p}. not a word, {a}', 'gz {p}. {a} will want a price check'],
      plain: ['gz {p}', 'lucky!', 'jealous, honestly', 'nice drop, {p}', 'grats on the {rarity}', 'gz on the {item}'],
    },
  },
  elite: {
    slots: ['p', 'a', 'mob', 'kind'],
    open: {
      fond: ['{p} took down {mob}! that is my friend', 'great fight, {p}. {mob} had it coming', 'did you all see {p} drop {mob}?', '{mob} is down. nice work {p}'],
      cold: ['fine, {p} got {mob}. the next one is mine', 'took {p} a while with {mob}, but fine', '{mob} down. even {p} gets lucky'],
      plain: ['{mob} is down, gz {p}', 'nice kill on {mob}, {p}', 'that elite {kind} was no joke. well fought {p}', 'gz on {mob}, {p}', 'saw {p} drop {mob}. clean'],
    },
    byPers: {
      grinder: ['{mob} down. who is next, {p}?', 'good kill, {p}. I want a {kind} like that too'],
      hunter: ['a fine hunt, {p}. {mob} will not be missed', 'clean work on {mob}, {p}'],
      merchant: ['{mob} down, {p}. anything good in the loot?'],
    },
    answer: {
      friend: ['{a} is not wrong, that was a great kill', 'what {a} said. well fought, {p}', 'ha, {a} cheering louder than {p}', 'agreed, {a}. {p} made it look easy'],
      rival: ['well fought {p}. {a}, that is how it is done', 'gz {p}. not a word, {a}', '{a}, take notes', 'gz {p}. {a} was watching from a safe distance'],
      plain: ['gz {p}', 'nice kill', 'that {kind} hits hard. well done', 'gz on {mob}', 'clean, {p}'],
    },
  },
};

// ---------------------------------------------------------------- the picker with the repetition guard
/** How many recent templates (realm-wide) are kept out of the draw. */
export const CHAT_RECENT = 30;

/** Every template for a kind: today's lines, the bank, and the speaker's personality lines. */
export function chatPool(kind: ChatKind, personality?: Personality): string[] {
  const p = personality ? BANK_BY_PERSONALITY[kind]?.[personality] : undefined;
  return [...CHAT[kind], ...(BANK[kind] ?? []), ...(p ?? [])];
}

/**
 * Draws one template for `kind`, skipping the templates in `recent` unless nothing else is left. `pick` is the
 * seeded rng's pick (one draw). The chosen template is pushed onto `recent` and the list is trimmed.
 */
export function pickChatLine(kind: ChatKind, personality: Personality | undefined, pick: (a: string[]) => string, recent: string[]): string {
  const pool = chatPool(kind, personality);
  const fresh = pool.filter((t) => !recent.includes(t));
  const t = pick(fresh.length ? fresh : pool);
  recent.push(t);
  if (recent.length > CHAT_RECENT) recent.splice(0, recent.length - CHAT_RECENT);
  return t;
}
