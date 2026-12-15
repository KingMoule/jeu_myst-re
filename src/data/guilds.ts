/** Word lists for procedurally named adventurer guilds (original). */
export const GUILD_ADJ = ['Ashen', 'Gilded', 'Hollow', 'Lantern', 'Mossbound', 'Quiet', 'Rusted', 'Saltworn', 'Thornlit', 'Ember', 'Wandering', 'Iron', 'Driftwood', 'Moonlit', 'Brackish', 'Copper', 'Last', 'Sleepless', 'Tidebound', 'Crooked'];
export const GUILD_NOUN = ['Lantern', 'Anvil', 'Kettle', 'Banner', 'Oath', 'Compass', 'Hearth', 'Ledger', 'Antler', 'Lockbox', 'Spade', 'Candle', 'Gauntlet', 'Rowan', 'Furnace', 'Keystone', 'Quill', 'Hook', 'Thistle', 'Crown'];
export const GUILD_GROUP = ['Order', 'Company', 'Fellowship', 'Circle', 'Society', 'Lodge', 'Covenant', 'Brigade', 'Guild', 'Wardens', 'Crew', 'Consortium'];
export const GUILD_PLACE = ['the Deep Stair', 'the Marsh Road', 'Low Hollow', 'the Ninth Bell', 'the Pale Ford', 'the Old Kiln', 'Greywater', 'the Long Night', 'the Ember Gate'];
export const GUILD_COLORS = ['#f0a35e', '#7fc8ff', '#b89cff', '#8be08b', '#ff8f8f', '#ffd36f', '#6fe3d0', '#e08fd8', '#c8d870', '#a0b4ff'];

/** Guild chat lines, always triggered by a real event. */
export const GUILD_LINES = {
  founded: ['{name} is open for business. Welcome, everyone!', 'We are {name} now. Banner is up.', 'Founded {name}. Recruiting good folk.'],
  join: ['hi all o/', 'glad to be here', 'hello {tag}!', 'thanks for the invite'],
  welcome: ['welcome {name}!', 'o/ {name}', 'welcome aboard {name}', 'another one! hi {name}'],
  leave: ['{name} left the guild.', '{name} has moved on.'],
  bye: ['take care {name}', 'rip, gl out there {name}'],
  level: ['gz {name}! {skill} {lvl}', 'grats on {skill} {lvl}, {name}', 'nice, {skill} {lvl}! gz'],
  loot: ['nice drop {name}! {item}', 'ooh {item}, gz', '{item}?! jealous'],
  ownLoot: ['look what dropped: {item}', 'guys. {item}.', 'finally, {item}'],
  elite: ['{name} took down {mob}! {tag} represent', 'gz on {mob}, {name}', '{mob} down, well played {name}'],
  grant: ['Sent {gold}g from the guild bank to {name}, gear up!', 'Bank is healthy, {name} gets {gold}g for repairs.'],
  leader: ['{name} now leads {guild}.'],
  hall: ['The {hall} is now level {lvl}: {perk} for all of us!', 'Bank paid for {hall} {lvl}. Enjoy, {tag}.', 'Workers just finished the {hall} (lvl {lvl}). {perk}!'],
  donate: ['thanks for the {gold}g, {name}!', 'generous! ty {name}', '{name} chipped in {gold}g, nice'],
  contestWin: ['WE WON THE WEEK! gg everyone', 'Contest is ours again. Proud of you all.', 'laurels for us! well earned'],
  contestLose: ['{winner} took the contest this week. Next one is ours.', 'gg {winner}. we go again', '{winner} won it... time to grind harder'],
  questPost: ['New guild quest on the board: {quest}. Everyone pitch in!', 'Posted a quest for {tag}: {quest}. Let\'s get it done.', 'Quest time: {quest}. Rewards for everyone who helps.'],
  questHalf: ['halfway there on the quest!', '{quest}: half done, keep going', 'nice pace on the quest, halfway'],
  questDone: ['QUEST DONE! {quest}. ty all, {top} carried', 'we did it: {quest}. purse is shared out!', 'gg {tag}, quest complete. top hand: {top}'],
  questLapse: ['ran out of time on the quest ({quest}). next one!', 'quest expired at {pct}%... we\'ll get the next'],
  boss: ['{boss} down and {tag} did the most damage! gg', 'world boss crown for {tag}! {boss} never stood a chance'],
  playerJoin: ['welcome {name}! dues are optional for you, just have fun', 'o/ {name}, glad to have you', 'hey {name}! ask if you need anything'],
};

/** Guild quest wording per skill: `{n}` is the amount. Unknown skills fall back to a generic line. */
export const GUILD_QUEST_TEXT: Record<string, string> = {
  logging: 'Fell {n} loads of timber',
  mining: 'Break {n} ore veins',
  fishing: 'Land {n} catches',
  herbalism: 'Pick {n} herb bundles',
  cultivation: 'Bring in {n} harvests',
  trapping: 'Empty {n} snare lines',
  smithing: 'Finish {n} pieces at the Forge',
  cooking: 'Cook {n} meals',
  woodcraft: 'Shape {n} works at the Workbench',
  alchemy: 'Brew {n} batches',
  enchanting: 'Work {n} enchantments',
  talismanry: 'Carve {n} talismans at the Lodge',
  leatherwork: 'Work {n} batches at the Tannery',
};

/** Guild feud lines (feuds.ts), always triggered by a real feud event. {foe} = the other guild's tag, {who} = the spark. */
export const FEUD_LINES = {
  /** World chat: a member declares the feud (the grudge that sparked it is real). */
  declare: ['<{foe}> thinks they own this realm. two hours. let\'s see.', 'that does it. {tag} vs <{foe}>, starting now', 'every kill, every ore, every stitch counts. <{foe}>, you\'re done', 'tell your guild, {who}: <{foe}> is going down'],
  /** World chat: a member of the guild that just took the lead. */
  lead: ['<{foe}> where did you go? ;)', '{tag} takes the lead. stay mad <{foe}>', 'ahead of <{foe}>! keep pushing', 'scoreboard says {tag}. sorry <{foe}>'],
  /** [Guild] channel when the feud starts. */
  rally: ['Feud with <{foe}>! Hunt, gather, craft: everything counts for two hours.', 'We\'re at war with <{foe}> (the friendly kind). Every deed counts!', '<{foe}> wants a feud? Let\'s bury them in points.'],
  win: ['gg <{foe}>. the banner stays with {tag}', 'feud won! <{foe}> can try again any time', 'and that\'s the feud. well fought, <{foe}>'],
  lose: ['<{foe}> took it. fair, we\'ll be back', 'gg <{foe}>... next feud is ours', 'lost to <{foe}>. back to the grind'],
  draw: ['dead even with <{foe}>. respect', 'a draw with <{foe}>? huh. gg'],
  /** World chat: a member of a guild that just put its bank on the line. */
  wager: ['{gold}g from our bank says {tag} wins. matched, <{foe}>?', 'put {gold}g on it. <{foe}> matched. no backing out now', 'the pot is {pot}g. <{foe}> will be paying for our next hall'],
  /** World chat: a member of the guild that took the pot. */
  pot: ['thanks for the {pot}g, <{foe}>. it\'s going on the hall', '{pot}g pot is ours. pleasure doing business <{foe}>', 'wager paid out. drinks on <{foe}> tonight'],
  /** World chat: the guild that sues for peace. */
  truce: ['enough. truce with <{foe}>, for a day at least', 'we\'re done fighting <{foe}>. shake hands, everyone', 'truce signed with <{foe}>. no hard feelings... mostly'],
  /** World chat: the other side answering the truce. */
  truceReply: ['fine by us. truce, <{foe}>', 'truce accepted. see you at the market <{foe}>', 'peace it is. good scrap, <{foe}>'],
};

/**
 * Guilds 4.0 — guild charters (charters.ts): a chain of three linked tasks handed down by the Guild Hall.
 * Index = theme id (saved): append only, never reorder. `kinds` is the step order; `steps` the flavour titles.
 */
export type CharterKind = 'gather' | 'slay' | 'craft' | 'deliver';
export const CHARTER_THEMES: { name: string; kinds: CharterKind[]; steps: string[] }[] = [
  { name: 'The Lamplighter\'s Charter', kinds: ['gather', 'craft', 'slay'], steps: ['Cut wicks and fuel', 'Fit the lamps', 'Light the dark road'] },
  { name: 'The Cellar Writ', kinds: ['gather', 'deliver', 'craft'], steps: ['Fill the baskets', 'Stock the cellar', 'Put up the stores'] },
  { name: 'The Boundary Walk', kinds: ['slay', 'deliver', 'slay'], steps: ['Walk the near stones', 'Mend the cairns', 'Walk the far stones'] },
  { name: 'The Founders\' Table', kinds: ['deliver', 'craft', 'gather'], steps: ['Haul the timber', 'Build the long table', 'Gather for the feast'] },
  { name: 'The Bellwarden Oath', kinds: ['slay', 'gather', 'craft'], steps: ['Silence the howlers', 'Dig for bell-metal', 'Recast the bell'] },
  { name: 'The Quiet Ledger', kinds: ['craft', 'deliver', 'slay'], steps: ['Make goods to trade', 'Fill the strongroom', 'Run off the cutpurses'] },
];

/** Charter chat lines, always triggered by a real charter event. */
export const CHARTER_LINES = {
  /** [Guild]: the leader (or a mate) reads out a new charter. */
  post: ['The hall sent us a charter: {chain}. First task: {step}.', 'New charter on the wall, {tag}! {chain}. Let\'s start with: {step}.', '{chain} is ours to seal. Step one: {step}.'],
  /** [Guild]: a mate puts in their first share on the current step. */
  pitch: ['putting my share into "{title}"', 'on it, {title}', 'doing my bit for the charter', 'count me in on {title}'],
  /** [Guild]: a step was finished. */
  step: ['"{title}" done! next up: {next}', 'step {n} of 3 sealed. now: {next}', 'nice work all. on to {next}'],
  /** [Guild]: the chain is sealed. */
  sealed: ['CHARTER SEALED! {chain}. proud of you {tag}', 'that\'s {chain} done. the hall will hear of this', 'sealed it! gg {tag}'],
  /** World chat: a member of the rival guild after their guild finished a step of the race. */
  rivalStep: ['step {n} of {chain} done. <{foe}>, keep up', '<{foe}> racing us for {chain}? cute. step {n} sealed', 'we\'re on step {n2} of {chain} already, <{foe}>'],
  /** [Guild]: the rival sealed first. */
  lost: ['<{foe}> sealed {chain} before us... we finish it anyway', 'beaten to it by <{foe}>. still, the rewards are ours if we finish'],
  /** World chat: a member of the race winner. */
  won: ['{chain} sealed first! better luck next time <{foe}>', 'first to seal {chain}. gg <{foe}>'],
};
