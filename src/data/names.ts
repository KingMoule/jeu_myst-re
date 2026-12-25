/** Name parts for simulated adventurers. Combined to look like player-chosen handles. */
const PRE = ['Ash', 'Bram', 'Cor', 'Dun', 'El', 'Fen', 'Gal', 'Hal', 'Ive', 'Jor', 'Kae', 'Lor', 'Mor', 'Nyx', 'Ory', 'Pell', 'Quin', 'Rho', 'Syl', 'Tor', 'Ulf', 'Vex', 'Wyn', 'Xan', 'Yor', 'Zel', 'Bri', 'Cal', 'Dra', 'Ery', 'Fae', 'Gor', 'Hex', 'Kor', 'Lyr', 'Mal', 'Ner', 'Os', 'Pyr', 'Rav', 'Sar', 'Thal', 'Vor', 'Wren'];
const SUF = ['a', 'ric', 'wyn', 'dor', 'iel', 'ax', 'mund', 'ra', 'thas', 'ion', 'is', 'en', 'gar', 'ith', 'o', 'us', 'ka', 'rin', 'vash', 'elle', 'orn', 'ys', 'ek', 'ane'];
const HANDLES = ['xX', 'Lord', 'Sir', 'Lady', 'The', 'Big', 'Lil', 'Dark', 'Iron', 'Sneaky', 'Old', 'Mad', 'Lucky', 'Grim', 'Salty', 'Cozy', 'Pro', 'Not'];
const NOUNS = ['Toast', 'Goose', 'Badger', 'Pickle', 'Noodle', 'Wizard', 'Reaper', 'Fisher', 'Miner', 'Spoon', 'Mittens', 'Potato', 'Crow', 'Moth', 'Kettle', 'Gremlin', 'Bard', 'Yeti', 'Slime', 'Pebble'];

/**
 * Kilncraft (`wareused`, docs/design/skills-next.md §3.7): said as an adventurer really uses a ware up. Apart from `CHAT`:
 * `flask` is true of the plain Clay Flask only. {ware} is its name.
 */
export const WAREUSED: { any: string[]; flask: string[] } = {
  any: [
    'a proper {ware}. not one bubble in it',
    'that {ware} paid for itself',
    'who is selling {ware}s? I will take more',
    'one {ware} used up, and more to show for it',
    'whoever fires {ware}s, keep them coming to the post',
    'a {ware} goes in, more comes out. I do not ask the clay how',
  ],
  flask: ['six tonics out of eight petals. whoever fired this flask, thanks', 'eight petals, one flask, six tonics. I was used to four'],
};

/**
 * The item book (docs/design/items2.md §2.7): an adventurer's word on a part just got, a find, a named piece off their
 * bench, a tool worn out. Apart from `CHAT`, as `WAREUSED`: told as news (the talks `book.*`, chatter.ts `saw`), so on
 * the chat's own dice. `slots`: what the event fills.
 */
export const BOOKSAID: Record<'part' | 'find' | 'gear' | 'tool', { slots: string; one: string[] }> = {
  part: {
    slots: 'part beast',
    one: [
      'a {part}, off a {beast}. somebody will want that',
      'finally got a {part}. {beast} number I stopped counting',
      '{part}! straight to the Trading Post before I grow fond of it',
      'do smiths still ask for a {part}? asking for a friend. the friend is me',
      'one {beast} less, one {part} more. the world stays in balance',
      '{part}. there is always somebody who collects these. I hope it is me who meets them',
      'the {beast} was not using its {part} any more. I asked, in a way',
      'a {part}! most of a {beast} is only teeth and bad manners, but not this bit',
      'I have a {part} now, and a {beast} smell that will not wash out',
      'took a {part} off a {beast}. wrapped it in my other shirt',
    ],
  },
  find: {
    slots: 'find',
    one: ['split one open and there was a {find} in it', '{find}, just lying there. well, not lying. I had to work for it', 'my gran had a {find} on the shelf. now I have two', 'a {find}. finders, keepers, and I am both', 'nearly threw it away with the rest. it was a {find}', 'found a {find} today. I keep taking it out to look at it', 'there was a {find} in with the ordinary stuff. good day', 'my work turned up a {find}. my work never does that when somebody is watching'],
  },
  gear: { slots: 'gear', one: ['made a {gear} today. it has a look about it', '{gear}, done. do not ask what is in the grip', 'finished a {gear}. I keep walking past it to look at it by accident', 'a {gear}, off my own bench. pick it up. no, by the other end', 'I made a {gear} and I would like somebody to notice', '{gear}. took a while. worth the burnt thumb'] },
  tool: { slots: 'tool', one: ['there goes my {tool}. it had a good run', '{tool} finally gave up. so did my thumb, nearly', 'goodbye, {tool}. you were sharper than I was', 'wore out a {tool}. that is what they are for, I tell myself', 'my {tool} is no more. I have kept the handle. I do not know why', '{tool}: done. it did not even break in an interesting way'] },
};

export function makeName(r: () => number): string {
  const p = (a: string[]) => a[Math.floor(r() * a.length)];
  const roll = r();
  if (roll < 0.55) {
    let n = p(PRE) + p(SUF);
    if (r() < 0.25) n += Math.floor(r() * 99);
    return n;
  }
  if (roll < 0.8) return p(HANDLES) + p(NOUNS) + (r() < 0.4 ? Math.floor(r() * 999) : '');
  const n = p(PRE) + p(SUF);
  return r() < 0.5 ? n.toLowerCase() + '_' + p(NOUNS).toLowerCase() : n + n.slice(-1) + n.slice(-1);
}

export type Personality = 'grinder' | 'gatherer' | 'crafter' | 'merchant' | 'casual' | 'hunter';

export const PERSONALITIES: { id: Personality; weight: number; label: string }[] = [
  { id: 'grinder', weight: 3, label: 'Fighter' },
  { id: 'hunter', weight: 2, label: 'Hunter' },
  { id: 'gatherer', weight: 3, label: 'Gatherer' },
  { id: 'crafter', weight: 2, label: 'Artisan' },
  { id: 'merchant', weight: 1, label: 'Merchant' },
  { id: 'casual', weight: 2, label: 'Wanderer' },
];

/** Chat templates. Each is triggered by a real simulation event; {x} placeholders are filled by the sim. */
export const CHAT = {
  greet: ['hey all', 'evening everyone', 'o/', 'back again lol', 'hi', 'morning realm', 'yo', 'who else is up this late'],
  bye: ['gotta go, gn', 'afk dinner', 'logging off, cya', 'brb', 'night all', 'ok bed time for real'],
  levelUp: ['finally {skill} {lvl}!!', '{skill} {lvl} lets gooo', 'ding {lvl} {skill}', 'only took forever: {skill} {lvl}', '{lvl} {skill} :)'],
  rareDrop: ['WOW just got {item}', 'no way. {item}', '{item} dropped from a {mob} lmao', 'gz me, {item}'],
  death: ['died to a {mob} again...', 'that {mob} hits way too hard', 'rip me', 'lag. definitely lag.', 'who put a {mob} there'],
  wts: ['WTS {qty}x {mat} {price}g ea', 'selling {mat}, {price}g each, check the post', 'cheap {mat} on the post rn', 'dumping {mat} at {price}'],
  wtb: ['WTB {mat}, paying {price}', 'buying {mat} {price}g ea', 'anyone got {mat}? need {qty}', 'need {mat} for {skill}, paying well'],
  priceUp: ['{mat} prices are insane right now', 'who is buying all the {mat}??', '{mat} at {price}g? are you all crazy'],
  priceDown: ['{mat} is worth nothing now lol', '{mat} market crashed', 'stop dumping {mat} pls'],
  riftOpen: ['RIFT in {zone}!! go go', 'rift up, who is coming?', 'on my way to the rift', 'omw', 'rift again? love it', 'need dps at the rift'],
  riftDone: ['gg rift', 'that boss was nasty', 'what did everyone get?', 'gg wp', 'rift loot was trash this time lol'],
  idle: ['anyone know where the iron veins are?', 'mirefen is so ugly', 'is staff better than bow?', 'any tips for smithing xp?', 'this realm feels busy today', 'the wolves near the north road are rude', 'how do you guys make gold?', 'just vibing at the hearth', 'crafting is so relaxing', 'ashen reach is no joke', 'whos the top player rn?', 'when is the next rift', 'pike stew is underrated', 'saw something weird in the frost wastes', 'trading post is wild today', 'love fishing here tbh'],
  replyHi: ['hey {p}', 'hi {p}!', 'o/ {p}', 'welcome {p}', 'sup {p}'],
  replyQ: ['no idea tbh', 'try the trading post', 'just grind it out', 'depends on your build', 'ask in a rift lol', 'check the leaderboard', 'yes', 'nah', 'probably?'],
  newPlayer: ['new here, any tips?', 'hello! just started', 'first day, where do I go?'],
  trapline: ['checked my snares, {qty} {good} for the bag', 'a {critter} walked right into it. {qty} {good}', 'anyone buying {good}? got {qty} off the trap line', 'the {critters} are busy today, {qty} {good} so far', 'snares came up with {qty} {good}, worth the walk'],
  traprare: ['a {critter} in my snare!! {good} for sale soon', 'never seen a {critter} up close before. {good}, anyone?', 'the bait worked. a {critter}, finally', 'rare catch today: {critter}. selling the {good}'],
  trapraid: ['raiders at my warren, the critters all went to ground. moving my line', 'nothing in the snares, a {mob} pack is digging up the {warren}', '{mob}s at the {warren}. not checking snares with those around'],
  trapworn: ['my {kit} finally gave out. off to the workbench', 'need a new {kit}, anyone selling?', 'wore my {kit} to threads on that line'],
  granary: ['dropped {qty} {mat} off for {patron}. easy {gold}g', 'filled a granary order, {qty} {mat}. they pay better than the post', 'the order post by the field wanted {qty} {mat}, had them in my bag', '{patron} will eat well tonight. {qty} {mat} delivered'],
  granaryseason: ['the granary call is done, {qty} {mat} for {patron}. {gold}g!', 'answered the seasonal call. {qty} {mat}, my back is broken but {gold}g', 'grew {mat} for weeks for that call. worth every row', '{patron} got their {qty} {mat}. someone else can take the next one'],
  harvest: ['pulled {qty} {crop} out of the field, not bad', 'the field gave me {qty} {crop} today', 'anyone need {crop}? just harvested {qty}', 'back from the field with {qty} {crop}, my back hurts', '{qty} {crop}, all mine. the soil out there is good'],
  disenchant: ['broke down a {item} at the circle, {qty} motes', 'anyone else just disenchant every common drop?', '{item} -> motes. no regrets', 'the runestones ate my {item} lol'],
  enchantWin: ['finally got that {rarity} upgrade to stick!!', 'ascended my {item}, {rarity} now :D', 'the runes actually liked me today. {rarity} {item}', 'cost me a fortune in motes but {item} is {rarity} now'],
  enchantFail: ['ascend failed again. there go my motes', 'runestones hate me', 'another {op} fizzled... ugh'],
  talisman: ['carved a {item} from {trophy} at the lodge. the {virtue} took', 'fresh {item} off the lodge bench', 'the lodge reeks of {trophy}, but the {item} came out nice', 'anyone selling {trophy}? just carved a {item} and want another', '{item} done. a little {virtue} for whoever wears it'],
  leather: ['stitched a {item} at the tannery. {grain} worked right into it', 'fresh {item} off the tannery bench', 'the tannery stinks but the {item} came out lovely', 'anyone selling {leather}? got another {item} to stitch', '{item} done. light as anything, {grain} for whoever wears it'],
  // Monsters 6: said right after a Greenwood nester really caught them (behaviors.ts -> Sim.caught)
  swooped: ['a {mob} just dropped out of the sky on me', 'watch the ground when a {mob} circles. learned that the hard way', 'that {mob} dove straight onto my head', 'ow. {mob}. from above. again'],
  webbed: ['stuck in {mob} silk, my boots are glued', 'who keeps leaving {mob} webs on the path', 'a {mob} spat a web right under me. walking like a snail now', 'tip: dont stand in the {mob} web, it bites harder when you do'],
  rooted: ['that stump just grabbed my ankles. it was a {mob}', 'pro tip: not every stump in the greenwood is a stump. {mob}s', 'got rooted by a {mob}, could not move an inch', '{mob} roots out of nowhere, step back when the ground starts crawling'],
  // Monsters 7: said right after an outer zone's nester really caught them (behaviors.ts -> Sim.caught)
  dragged: ['a {mob} just dragged me right into its jaws', 'when the silt starts spinning round a {mob}, walk out. do not stand there', 'got reeled in by a {mob}. boots full of fen mud', 'that {mob} whirl pulls harder than it looks'],
  smoked: ['choking on {mob} smoke, cant see a thing in here', 'tip: back out of the {mob} smoke and let it waddle out to you', 'a {mob} belched right in my face. everything tastes of soot', 'never fight a {mob} inside its own cloud. learned that one'],
  splitwisp: ['killed a {mob} and now there are two of them', 'that {mob} just cracked in half on me. both halves still bite', 'heads up: a {mob} splits in two when it dies', 'two little {mob}s for the price of one. great'],
  repairBill: ['{gold}g to mend my kit. the smith eats well tonight', 'repair bill was {gold}g... ouch', 'why does armor cost {gold}g to fix but nothing to break', 'note to self: dying is expensive. {gold}g in repairs'],
  mendKit: ['patched my gear up with a {kit}, no walk back to town', 'a {kit} out here beats the smith any day', 'used a {kit} in the field. good as... well, better', 'glad I packed a {kit}, my armor was falling apart'],
  household: ['{goods} for the house, cheap as they come', 'got {goods} in for the house. shelves are full again', 'nobody wants {goods}? my house does', '{goods}, all used up at home before I sat down'],
  homeWork: ['paid the carpenters {gold}g. the roof is worth it', '{gold}g into the house again. I like coming home to it', 'the builders had {gold}g off me today, and I am not even sorry', 'what is gold for, if not a dry floor? {gold}g for mine'],
  homeUp: ['it took a while, but I have {home} now', 'look at me, {home}!', 'I started with a bedroll. now it is {home}', 'come by some time, I have {home} these days'],
  welcomeNew: ['welcome {p}!', 'hi {p}, kill slimes first', '{p} go chop some pines and sell em', 'welcome! dont go to mirefen yet {p}'],
};
