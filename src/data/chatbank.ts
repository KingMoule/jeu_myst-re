/**
 * Chat bank 1 (population2 N5): more templates for the kinds in `CHAT` (names.ts), personality variants, party talk
 * and short threads. Every line is a template fired by a real sim event; `{slot}` names must be among the slots the
 * call site fills (`CHAT_SLOTS`), and a line never states a fact the event did not give. Max ~120 characters.
 * The sim draws from today's `CHAT` plus this bank through `pickChatLine` (one helper, one repetition guard).
 */
import { MORE } from './chattalk';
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
  trapline: ['qty', 'good', 'critter', 'critters'],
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
  household: ['goods'], homeWork: ['gold'], homeUp: ['home'],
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
  idle: ['does anyone actually read the contract board?', 'the hearth is the best seat in town', 'my boots have not been dry in a week', 'anyone else hear that humming at night?', 'bread tastes better after a long walk', 'I swear the road is longer today', 'the market square smells like rain', 'what is everyone saving up for?', 'this season suits the croft folk', 'quiet day. I like those'],
  replyHi: ['well met, {p}', 'hello {p}, come sit', 'oh hey {p}', 'good day {p}', 'there you are, {p}', 'hi {p}, mind the mud'],
  replyQ: ['could be, could be', 'ask at the hearth, they know', 'I wondered that too', 'give it a day and see', 'wish I knew', 'maybe? I would not bet gold on it', 'good question, honestly'],
  newPlayer: ['hello, is the road safe to the south?', 'just arrived, where is the smith?', 'new face here, say hi', 'freshly off the road, any advice?', 'hi everyone, first time in the market', 'what should a beginner do first?', 'is it normal to be this lost?', 'hello! what is that big gate over there?'],
  trapline: ['the {critters} do not learn. {qty} {good}', '{qty} {good} off the line. I said sorry to each of them', 'quiet feet, full snares: {qty} {good}', 'went round the snares and came home with {qty} {good}', '{qty} {good}. one snare empty, one snare insulted', 'the line held. {qty} {good}, and all my fingers', 'walked the line: {qty} {good} from the {critters}', 'the {critters} kept me busy, {qty} {good}', '{qty} {good} from the snares, quiet morning', 'line check done. {qty} {good} and sore feet', 'the {critter} traffic is good: {qty} {good}', '{qty} {good}, fresh from the trap line'],
  traprare: ['look at that, a {critter}. the {good} is mine now', 'a {critter} in the snare, luck of the year', 'caught a {critter}! {good} for the right buyer', 'the {critter} walked right in. {good} on offer', 'a real {critter}, and {good} to boot', 'I will remember this {critter}. {good} for sale'],
  trapraid: ['the {warren} is crawling with {mob}s, leaving the snares', 'a {mob} pack tore through the {warren}. back later', 'no catch, the {mob}s raided the {warren}', '{mob}s at the {warren} again. someone help?', 'cannot set snares with {mob}s around the {warren}', 'my line at the {warren} is ruined by {mob}s'],
  trapworn: ['{kit} is done, I can feel it', 'the old {kit} just snapped. need a spare', 'anyone selling a {kit}? mine gave out', 'my {kit} lasted longer than I did. gone now', 'out of {kit}, so out of work', 'time to replace the {kit}. again'],
  granary: ['{patron} took {qty} {mat}. {gold}g, thank you', 'delivered {qty} {mat} to {patron}, paid {gold}g', 'the granary post is honest: {gold}g for {qty} {mat}', '{qty} {mat} for {patron}, done and paid', 'easy work today: {mat} to {patron}, {gold}g', '{patron} sent me off with {gold}g for {qty} {mat}', 'filled {patron}s order. {gold}g and a nod'],
  granaryseason: ['the call for {mat} is answered, {patron} paid {gold}g', '{qty} {mat} for {patron}, season done, {gold}g', 'whole season for {gold}g, and I would do it again', 'delivered {qty} {mat}. {patron} nodded. that is enough', 'the {patron} call took weeks, {gold}g makes it fair', '{mat} delivered to {patron}. field is resting now', 'what a season. {qty} {mat}, {gold}g, one tired back'],
  harvest: ['{qty} {crop}. I talked to every one of them', 'weeded, watered, waited: {qty} {crop}', 'the crows got some. I got {qty} {crop}', '{qty} {crop} up, and the row looks lonely now', 'dirt to the elbow, {qty} {crop} to the good', 'I had nearly forgotten that row, and look: {qty} {crop}', '{crop}, {qty}. the biggest one is not for sale', 'who said the {crop} would not come? they came. {qty}', 'my {crop} are better looking than I am. {qty}', '{qty} {crop}, and every worm sends regards', '{qty} {crop} in there after all. I never doubted it. I doubted it', 'row is bare, basket is not: {qty} {crop}', '{qty} {crop}. next time I plant something that picks itself', 'got {qty} {crop} off the rows', '{qty} {crop} in the basket, good soil', 'finished the field: {qty} {crop}', 'the {crop} came up well, {qty} of them', 'my {qty} {crop} are ready for the post', '{crop} season is generous. {qty} so far', '{qty} {crop}, and the sun was kind'],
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
  household: ['bought {goods} for the house. someone has to use them', '{goods} went home with me today', 'the house eats more than I do: {goods} this time', 'thank you to whoever sold me {goods}, the house needed them'],
  homeWork: ['new shutters, new door, {gold}g lighter', '{gold}g for work on the house. next time I learn to do it myself', 'saved up, spent {gold}g on the house, slept well', 'my purse is {gold}g lighter and my walls are straighter'],
  homeUp: ['all those hours of work, and there it stands: {home}', 'never thought I would own {home}', 'the last nail is in. {home}, all mine', 'if you had told me I would have {home} one day'],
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
  leaveSoon: ['{leader}, I have to go soon, last stretch only', 'one more fight and I am off, {p}', 'heads up, {p}, I will log out soon', 'need to head home shortly, {leader}', 'I can do a bit more, then I am out', 'running short on time, sorry', 'I have a little left in me, {leader}, not a lot', 'my bed is calling, {p}. a bit longer, then I answer it', 'soon I turn for home, {p}. telling you now so nobody shouts', 'not long now for me, {leader}. use me while you have me', 'last stretch for me, {p}, make it a good one', 'I will need to slip away before long, {leader}', 'my eyes are closing, {p}. a little further, then home'],
  joined: ['hello {leader}, thanks for having me', 'I am in. what is the plan?', 'joined up, {p}. ready', 'hi all, glad to be here', 'party member reporting, {leader}', 'in the party now. lead on, {leader}'],
  thanks: ['thanks for the help, {p}', 'good run, {p}', 'that went smoothly, thanks {p}', 'cheers {p}, I owe you one', 'well fought, {p}', 'nice teamwork, everyone', 'same again some day, {p}', 'you were good company, {p}', 'that is how it should go every time, {p}', 'I would walk with you again, {p}', 'thanks {p}. my feet thank you less', 'learned a thing or two from you, {p}', 'safe road home, {p}', 'we made a decent crew, all told', 'you can stand next to me any time, {p}', 'not a bad outing, {p}, not bad at all', 'we all came back, {p}. I count that', 'glad I came along, {p}', 'off I go then. take care, {p}', 'well, that beat staying at home. thanks {p}'],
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

// ---------------------------------------------------------------- deeds of adventurers (chat8, picked by game/chatdirector.ts)
/** Something an adventurer really just did that others notice: a big sale on the post, a rare or epic off the bench. */
export type DeedCause = 'sale' | 'craft';
/**
 * Either the doer brags (`self`, plus a few personality lines) and a nearby onlooker may answer (`cheer`, by the
 * onlooker's relation to the doer), or the onlooker opens (`open`, same tone) and the doer may answer (`reply`, by the
 * doer's relation to the onlooker). Slots: {d} the doer, {o} the onlooker (replies only), and per cause
 * sale: {item} (what sold: "[Name]" or "12x Ore") {gold} (the price); craft: {item} ("[Name]") {rarity} (lower case) {ar} (the rarity with its article: "a rare", "an epic").
 */
export const DEED_TALK: Record<DeedCause, { slots: string[]; self: string[]; byPers: Partial<Record<Personality, string[]>>; cheer: Record<AnswerTone, string[]>; open: Record<AnswerTone, string[]>; reply: Record<AnswerTone, string[]> }> = {
  sale: {
    slots: ['d', 'o', 'item', 'gold'],
    self: ['sold {item} for {gold}g. the post is kind today', '{item}, out of my bag and into somebody else\'s. {gold}g', '{gold}g. I had stopped believing in {item}', 'they took {item}! {gold}g! quick, before they think about it', 'my bag is lighter by {item} and my purse is not. {gold}g', '{gold}g for {item}. I would have taken less. do not tell them', 'found a home for {item}, and {gold}g for myself', '{gold}g in, {item} out, me to the baker', 'that was {item}. {gold}g. I had almost got used to the company', '{gold}g for {item}! someone wanted it badly', 'off it goes: {item}, {gold}g in my purse', 'the post took {item}. {gold}g, not bad at all', '{item} sold. {gold}g richer and a lighter bag', 'finally sold {item}. {gold}g, worth the wait', 'a buyer for {item} at {gold}g. good day', '{gold}g just landed for {item}', 'whoever bought {item}: thank you, {gold}g is lovely', '{item} gone for {gold}g. time for new boots', 'sold: {item}, {gold}g. somebody out there has taste', '{gold}g! for {item}! I had it down as junk', 'goodbye {item}, hello {gold}g, hello supper', '{item} went for {gold}g and I only checked the book nine times', 'that is {item} gone and {gold}g in. light bag, light heart', 'who bought {item}? I would like to shake your hand. {gold}g'],
    byPers: {
      merchant: ['{item} at {gold}g. buy low, sell to whoever blinks', 'margins, friends. {item} for {gold}g', 'told you {item} would move. {gold}g'],
      grinder: ['loot to gold: {item}, {gold}g. back to the fight'],
      crafter: ['the bench pays: {item} sold for {gold}g'],
      casual: ['oh! someone bought {item}. {gold}g? yay'],
      gatherer: ['{gold}g for {item}. the nodes thank you'],
      hunter: ['{item} sold, {gold}g. a good hunt pays twice'],
    },
    cheer: {
      friend: ['gz {d}, drinks are on you then', 'well sold, {d}', 'knew that would go, {d}', 'look at you, {d}, a trader now', '{d}, that is supper for both of us, yes?', 'ha! knew you would shift it, {d}', '{d} is rich. be nice to {d}', 'lovely, {d}. now put half away'],
      rival: ['{gold}g? {d}, the buyer got robbed', 'enjoy it, {d}. I sell mine cheaper', 'lucky buyer. lucky seller, I mean, {d}', 'some of us earn our gold, {d}', '{d} sold something. mark the day', 'what did you do, {d}, hide the crack?', '{gold}g. and still that hat, {d}'],
      plain: ['nice sale, {d}', 'gz on the {gold}g', 'good price, {d}', 'not bad at all', 'the post giveth, gz', 'somebody paid {gold}g? good for you, {d}', 'that is a proper sale, {d}', '{gold}g, eh. what is next, {d}', 'tidy, {d}'],
    },
    open: {
      friend: ['{d} just sold {item} for {gold}g! dinner on you', 'look at {d}, {gold}g richer. well done', '{gold}g for {item}, {d}? you clever thing', 'saw your sale on the post, {d}. proud of you', '{gold}g! {d}, you are buying', 'somebody finally saw sense about {item}. well done {d}'],
      rival: ['{d} got {gold}g for {item}? the post has gone soft', 'someone paid {d} {gold}g. some people have all the luck', '{gold}g for {item}. {d} will be unbearable now', 'who paid {d} {gold}g? I have questions', '{gold}g for {item}, {d}? did they have the light on?', '{d} sold {item}. I did better. nobody asked, I know'],
      plain: ['{d} sold {item} for {gold}g? good price', 'saw that on the post, {d}. {gold}g, nice', '{gold}g for {item}, {d}. not bad', 'nice sale, {d}', '{item} moved fast, {d}. gz', '{item} for {gold}g, {d}? I should list mine', 'there goes {item}. {gold}g to {d}, fair and square'],
    },
    reply: {
      friend: ['ha, ty {o}. dinner it is', 'thanks {o}, I got lucky with the buyer', 'ty {o}! I will get you a cup', 'you are next, {o}, list something', 'half of that is your nagging, {o}. thank you', 'supper it is, {o}. you choose, I regret'],
      rival: ['jealous, {o}?', 'list yours then, {o}', 'luck had nothing to do with it, {o}', 'the post knows quality, {o}', 'read the price and weep, {o}', 'I would teach you, {o}, but I charge'],
      plain: ['ty! a good day at the post', 'thanks {o}', 'ty, it took a while', 'the post was kind, ty', 'ty {o}, rent is paid', 'ty. I was starting to talk to it', 'ty {o}, I nearly gave up on it'],
    },
  },
  craft: {
    slots: ['d', 'o', 'item', 'rarity', 'ar'],
    self: ['crafted {ar} {item}! the bench sang today', '{ar} off my bench: {item}', 'my hands made {item}. {rarity}. I need to sit down', 'the hammer hit just right: {rarity} {item}', '{item} came out {rarity}. best craft this week', 'look at this {rarity} {item}, fresh from the bench', '{ar} {item}! all that practice paid off', 'not every day the bench gives {ar}. {item}!', 'finished {item} and it is {rarity}. I am grinning', '{rarity} {item}. I will remember this batch', '{ar} {item}, and I made it, and I am not going to be calm about it', 'I looked away for one moment and it came out {rarity}. {item}', '{item}. {rarity}. nobody touch it, nobody breathe', 'there it is. {item}. all those bad ones were for this', '{rarity}! I felt it in the last stroke. {item}'],
    byPers: {
      crafter: ['{ar} {item}. this is why I keep the bench warm', 'patience, then {item}. {rarity}, as it should be'],
      merchant: ['{rarity} {item}, crafted and soon priced. who is buying?'],
      grinder: ['made my own {rarity}: {item}. now to use it'],
      casual: ['I made {ar}? {item}! oh wow'],
      gatherer: ['gathered it, crafted it: {rarity} {item}'],
      hunter: ['{item}, {rarity}. a proper kit for the trail'],
    },
    cheer: {
      friend: ['gz {d}! that is beautiful work', 'told you your hands were good, {d}', 'frame it, {d}', 'that is my friend {d} at the bench, everyone', '{d}! hold it up, let us see it', 'that is going to outlive all of us, {d}', 'the best hands I know, {d}', 'I will say I knew you, {d}'],
      rival: ['{ar}, {d}? the bench must be broken', 'fine work. for you, {d}', 'beginner luck, {d}', 'I will make two of those, {d}, watch', '{ar}. well. even the bench has accidents, {d}', 'nice {item}, {d}. did somebody help?', 'put it away, {d}, we have all seen it'],
      plain: ['gz on the {rarity}', 'nice craft, {d}', 'oh nice, {ar}', 'gz {d}', 'the bench was generous, gz', 'that is good work, {d}', '{rarity}! what does one pay for that, {d}?', 'clean lines on that, {d}', 'somebody has been practising. gz {d}'],
    },
    open: {
      friend: ['{d} just pulled {ar} {item} off the bench!', 'look at the {item} {d} just made. {rarity}, and well made', '{ar} from {d}? proud of you', 'everyone look, {d} made {ar}', '{d} made {item}! {d} made it! that is my friend', 'come and see what {d} has done. {rarity}!'],
      rival: ['{ar} for {d}? the bench is generous to some', '{d} made {item}. fine. it is {rarity}. fine', 'some of us craft all week. {d} gets {ar}', 'the bench likes {d} today. it will pass', '{rarity}. from {d}. I need to sit down for other reasons', 'fine, {item} is good, {d}. do not make me say it twice'],
      plain: ['nice {rarity}, {d}. is that {item}?', 'saw the bench flash. gz {d}', '{d} crafted {ar}! gz', '{ar} {item}, {d}? nicely done', 'that {item} glows, {d}. gz', 'that {item} is {rarity}? steady hands, {d}', 'well now. {d} and {item}. that turned out right'],
    },
    reply: {
      friend: ['ty {o}! the next one is for you', 'aw, ty {o}', 'thanks {o}, my hands are still shaking', 'come by the bench, {o}, I will show you', '{o}, you may hold it. for a bit', 'ty {o}. I am going to look at it all day'],
      rival: ['the bench is fine, {o}. my hands are better', 'watch and learn, {o}', 'luck? try it yourself, {o}', 'two of those, {o}? I will wait', 'say it again, {o}. slower', 'you noticed, {o}. that is all I wanted'],
      plain: ['ty!', 'thanks {o}', 'ty, the bench was kind', 'ty {o}, finally a good one', 'ty, still warm from the forge', 'ty {o}. ask me about the ten before it', 'ty! my hands did it, I only watched'],
    },
  },
};

// ---------------------------------------------------------------- the player's party talks about its deeds (chat8)
/** A deed of the player's party: an elite falls, a member levels up, a member wins a loot roll. */
export type PartyDeedCause = 'elite' | 'level' | 'roll';
/**
 * Party channel: a partymate comments on what another member (or the player) really just did, in the tone of their
 * relation to the doer (`open`), and the doer, when an adventurer, may answer (`reply`, by their relation to the
 * speaker). Slots: {d} the doer, {o} the speaker (replies only); elite: {mob} {kind}; level: {skill} {lvl}; roll: {item}.
 */
export const PARTY_DEEDS: Record<PartyDeedCause, { slots: string[]; open: Record<AnswerTone, string[]>; reply: Record<AnswerTone, string[]> }> = {
  elite: {
    slots: ['d', 'o', 'mob', 'kind'],
    open: {
      friend: ['{mob} down! that was all you, {d}', 'did you all see that? {d} finished {mob}', 'knew you had it, {d}. {mob} never stood a chance', 'great finish on {mob}, {d}. I owe you a drink', 'that {kind} was huge. well struck, {d}'],
      rival: ['fine, {d} got the last hit on {mob}. I softened it up', '{mob} down. {d} will talk about it all week', 'lucky swing, {d}. I had {mob} at a sliver', 'ok {d}, that one counts. the next elite is mine'],
      plain: ['{mob} is down! nice one, {d}', 'elite {kind} cleared. good work, {d}', 'well fought, {d}. that {kind} hit hard', 'and that is {mob}. gz party', 'clean kill on {mob}, {d}', 'one elite less in the wilds. nice, {d}'],
    },
    reply: {
      friend: ['could not have done it without you, {o}', 'ha, thanks {o}. you kept it busy', 'team effort, {o}. drinks later'],
      rival: ['say that again louder, {o}', 'a sliver, {o}? sure', 'you can have the next one, {o}. if you can'],
      plain: ['thanks {o}. it fought hard', 'ty! everyone ok?', 'good pull, all of us', 'phew. thanks {o}'],
    },
  },
  level: {
    slots: ['d', 'o', 'skill', 'lvl'],
    open: {
      friend: ['{skill} {lvl}, {d}! knew it was close', 'there goes {d}, {skill} {lvl}. proud of you', 'gz {d}! {lvl} {skill}, we celebrate at the hearth', '{d} hit {skill} {lvl} mid-run, look at that glow'],
      rival: ['{skill} {lvl}, {d}? catching up at last', 'gz {d}. do not get cocky with that {lvl}', '{lvl} {skill}. I was there ages ago, {d}', 'hm, {d} leveled. fine. gz'],
      plain: ['gz on {skill} {lvl}, {d}', 'level up in the party! gz {d}', 'grats {d}, {lvl} {skill}', 'saw the glow. gz {d}', '{skill} {lvl}, nice one {d}', 'gz {d}, the party gets stronger'],
    },
    reply: {
      friend: ['thanks {o}! half of that is yours', 'aw, ty {o}', 'ty {o}, keep pulling like that'],
      rival: ['your turn soon, {o}. maybe', 'catching up? watch your back, {o}', 'ty {o}. I think'],
      plain: ['ty!', 'thanks {o}', 'ty all, onward', 'finally. ty {o}'],
    },
  },
  roll: {
    slots: ['d', 'o', 'item'],
    open: {
      friend: ['[{item}] went to the right hands, {d}', 'gz {d}! wear [{item}] well', 'that roll was meant to be, {d}', 'happy for you, {d}. it looks good on you'],
      rival: ['{d} wins again. the dice love you', 'of course {d} rolls high on [{item}]', 'gz {d}. I want a recount', 'enjoy [{item}], {d}. I will be watching it'],
      plain: ['gz on [{item}], {d}', 'nice roll, {d}', 'fair and square. gz {d}', '[{item}] found a home. gz {d}', 'the dice have spoken. gz {d}', 'good roll, {d}. the next one is anyone\'s'],
    },
    reply: {
      friend: ['thanks {o}, you get the next one', 'ty {o}! it will see good use', 'ha, ty {o}'],
      rival: ['the dice do not lie, {o}', 'no recounts, {o}', 'watch all you want, {o}'],
      plain: ['ty!', 'lucky day, ty {o}', 'ty, the dice were kind', 'thanks {o}'],
    },
  },
};

/**
 * Chat 9: an adventurer talks about a purchase they really just made. `good`: a fill on the post as the buyer, slots
 * {item} ("12x Ore") {gold} (what it cost); `bargain`: the same, well under what they thought it worth, slots {item}
 * {each} (paid per unit) {worth} (their belief per unit); `gear`: a gear listing they bought, slots {item} ("[Name]")
 * {gold}. `any` lines suit everyone; `byPers` adds a voice per personality.
 */
export type BuyCause = 'good' | 'bargain' | 'gear';
export const BUY_TALK: Record<BuyCause, { slots: string[]; any: string[]; byPers: Partial<Record<Personality, string[]>> }> = {
  good: {
    slots: ['item', 'gold'],
    any: ['picked up {item} off the post for {gold}g', '{item}. {gold}g. do not ask me to do the sum out loud', 'that is {gold}g I will never see again. hello, {item}', 'one of us had to go, {gold}g or my peace of mind. {item}, everybody', 'bought {item}. {gold}g. now I own things', '{gold}g and I did not even haggle. {item}', 'I needed {item}. I needed it at {gold}g, apparently', 'all this way for {item}. {gold}g. worth the boots', 'paid for {item}, {gold}g. now to carry it home', '{gold}g on {item}. supper will be a small one', 'somebody picked {item}, somebody carried it, and I only had to pay {gold}g', 'clicked my purse shut on {gold}g less. {item} in hand', '{item}, before anybody else saw it. {gold}g', 'well. {gold}g. at least I can hold {item}', 'got my {item}. {gold}g well spent, I hope', 'bought {item}, {gold}g. now to put it to use', 'there goes {gold}g on {item}. worth it', 'finally found a seller for {item}. {gold}g', '{item}, mine now. {gold}g lighter', 'right, {item}. what did I need it for again', '{gold}g on {item} and I would do it twice', 'came for a look, left with {item}. {gold}g', '{item} in the bag, {gold}g out of the purse. a fair swap', 'I told myself no more shopping. {item}, {gold}g', '{gold}g for {item}. my purse made a small sound', 'nobody else wanted {item}? good. {gold}g and done', '{item}! exactly what I was short of. {gold}g'],
    byPers: {
      grinder: ['grabbed {item} for {gold}g, back to the grind'],
      gatherer: ['buying {item} for once instead of picking it myself. {gold}g'],
      crafter: ['{item} for the bench, {gold}g. something good is coming', 'stocked {item} for {gold}g. the anvil is hungry'],
      merchant: ['{item} at {gold}g. I know where that goes next', 'bought {item} for {gold}g. patience, it will pay'],
      casual: ['treated myself to {item}. {gold}g, oops'],
      hunter: ['{item} for {gold}g. supplies for the hunt'],
    },
  },
  bargain: {
    slots: ['item', 'each', 'worth'],
    any: ['{item} at {each}g each?? that is worth {worth}g easy', '{each}g each for {item} and nobody stopped me', '{item}, {each}g apiece. I looked over my shoulder first', 'I came to pay {worth}g each. I paid {each}. {item}, and a very good mood', 'whoever priced {item} at {each}g each was thinking of lunch', 'someone just let {item} go at {each}g apiece. thanks, stranger', 'what a steal: {item}, {each}g each', 'got {item} way under price. {each}g each, I was ready to pay {worth}', 'whoever sold {item} at {each}g each, I owe you one', '{each}g each for {item}. I checked twice. I ran', 'I would have paid {worth}g and smiled. got {item} at {each}g', '{item}, {each}g each. somebody is having a clear-out', 'is {each}g a typing mistake? too late, {item} is mine', '{each}g apiece for {item}! best thing to happen to me today', 'paid {each}g each for {item}. they are worth {worth}. shh', 'I had {worth}g each ready for {item}, and {each}g did it. supper is on me. a small supper', 'somebody wanted {item} gone. {each}g each and it is gone', '{item} at {each}g each. I was only looking! I am always only looking', 'the last time I waited, somebody else got it. {item}, {each}g each, no waiting', 'I say {worth}g, the post says {each}g. I did not argue. {item}', '{item} for {each}g apiece. checked it for holes. no holes'],
    byPers: {
      grinder: ['{item} cheap at {each}g each. more time to fight, less to farm'],
      gatherer: ['{each}g each for {item}? I would charge {worth}. not complaining though'],
      crafter: ['{item} at {each}g each. my margins thank whoever sold it'],
      merchant: ['{item} at {each}g each. the book will be back at {worth} by tonight', 'snapped up {item} at {each}g each. someone priced in a hurry'],
      casual: ['lol {item} for {each}g each, nice'],
      hunter: ['cheap {item}, {each}g each. the hunt is half paid already'],
    },
  },
  gear: {
    slots: ['item', 'gold'],
    any: ['just bought {item} off the board for {gold}g. finally an upgrade', '{item}. {gold}g. nobody spill anything on me', 'I had {gold}g this morning. now I have {item}. better', '{gold}g, and {item} did not even come with a bag', 'goodbye {gold}g. hello {item}. hello, whoever is looking at me', 'it took me a month to earn {gold}g and a breath to buy {item}', '{item}! {gold}g! I am walking slower so people can see', 'somebody wore {item} before me, or nobody did. {gold}g either way', '{gold}g for {item}. let the wilds come and look at it', 'new {item}! {gold}g, but look at it', '{item} is mine. {gold}g lighter, a lot stronger', 'bought {item} for {gold}g. the old one goes in the bag', 'trying on {item} now. {gold}g well spent', '{item}, {gold}g. I stood straighter at once', 'meet {item}. {gold}g. we are very happy', '{gold}g for {item}. now I have to be good enough for it', 'my purse may never forgive me for {item}. {gold}g', 'I walked past {item} three times. the fourth time cost me {gold}g', '{item} fits like it was waiting for me. {gold}g', '{gold}g for {item}. the old one had a hole where I am', 'I kept saying next week. it is next week. {item}, {gold}g', 'somebody else was looking at {item}. I looked faster. {gold}g', '{gold}g is a lot. so is getting hit. {item} it is', '{item}. {gold}g. if I die in it, somebody please say it suited me'],
    byPers: {
      grinder: ['{item} for {gold}g. kills go faster now'],
      gatherer: ['splurged {gold}g on {item}. the wilds feel safer already'],
      crafter: ['{item} for {gold}g. I could have made it, but not this week'],
      merchant: ['{item} at {gold}g. if it does not fit me, it sells again'],
      casual: ['shiny {item}! {gold}g, do not tell anyone'],
      hunter: ['{item}, {gold}g. now the big ones can come', 'bought {item} for {gold}g. the next elite is mine'],
    },
  },
};

/**
 * Chat 8: the seller of that very fill, standing near, answers a `bargain` line once. Slots {b} (the buyer) {each} (what
 * was paid per unit, before the tax). `any` suits everyone; `byPers` adds a voice per personality.
 */
export const SELLER_ANSWER: { slots: string[]; any: string[]; byPers: Partial<Record<Personality, string[]>> } = {
  slots: ['b', 'each'],
  any: ['that was mine, {b}. enjoy it before I regret it', '{each}g each and it is off my back. fair deal, {b}', 'oh, so it was you, {b}. put it to good use', 'you are welcome, {b}. I think', 'I wanted the shelf empty, {b}, and it is empty. we are both happy', 'I priced it to be gone by supper, {b}. it is gone by supper', 'I wrote {each}g and went to lunch. that will teach me, {b}', 'no, no. {b} should have it. I am being brave about this', '{each}g now, or more some day, {b}. I like now', 'look after it, {b}. it was cheap, but it was mine', 'I heard that, {b}. I am standing right here', 'and at {each}g each I would do it again, {b}. probably. ask me tomorrow'],
  byPers: {
    grinder: ['{each}g in hand beats carrying it, {b}', 'I do not haggle, {b}. I hit things. {each}g is fine'],
    gatherer: ['plenty more where that came from, {b}', 'it grows back, {b}. my knees do not, but it does'],
    crafter: ['make something good out of it, {b}', '{each}g each clears my bench, {b}. a clear bench is worth a lot'],
    merchant: ['laugh now, {b}. I still made my {each}g each', 'sold is sold, {b}. next time I read the book first'],
    casual: ['wait, it was worth how much, {b}??', '{b} is smiling. why is {b} smiling. what did I do'],
    hunter: ['{each}g each buys arrows, {b}. we both win', 'light bag, quiet feet. {each}g is just a bonus, {b}'],
  },
};

// ---------------------------------------------------------------- the picker with the repetition guard
/** How many recent templates (realm-wide) are kept out of the draw. */
export const CHAT_RECENT = 40;

/** Every template for a kind: today's lines, the bank, and the speaker's personality lines. */
export function chatPool(kind: ChatKind, personality?: Personality): string[] {
  const p = personality ? BANK_BY_PERSONALITY[kind]?.[personality] : undefined;
  return [...CHAT[kind], ...(BANK[kind] ?? []), ...(MORE[kind] ?? []), ...(p ?? [])];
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

/**
 * Needs follow-up: an adventurer heads out to gather the raw input of their own inputs Need (needgather.ts), said once
 * per Need when the trip starts. Slots: {mat} (the material's name). `any` suits every node; `bySkill` adds a voice.
 */
export const NEED_GATHER_TALK: { any: string[]; bySkill: Record<string, string[]> } = {
  any: ["nobody's selling {mat}, guess I'll cut it myself", 'my Need for {mat} is still up. fine, off to get it', 'bench is waiting on {mat}. heading out', "no {mat} for sale. so it's me, then", 'I asked the board for {mat}. the board looked at me', 'off to find {mat} the old way: walking', 'if you want {mat} done right, or at all', '{mat} will not come to me. boots on', 'my own Need says {mat}. my own legs say sigh'],
  bySkill: {
    mining: ['no {mat} on the post again. pick and patience then', 'swinging for my own {mat}. how hard can rock be'],
    logging: ["can't buy {mat} for love or gold. axe it is", 'right, trees. I need {mat} and you have {mat}'],
    fishing: ['{mat} nowhere on the book. rod out, back soon', 'nobody sells {mat}, so I shall sit by the water and call it work'],
    herbalism: ['out of {mat} and nobody picks it. into the brush', 'picking {mat} for myself. knees, forgive me'],
  },
};
