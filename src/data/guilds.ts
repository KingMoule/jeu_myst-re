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
};

/**
 * Guilds 4.0 — themed guild quest chains (questchains.ts): three linked guild quests in a fixed order of kinds.
 * Index = theme id (saved): append only, never reorder.
 */
export const CHAIN_THEMES: { name: string; kinds: ('skill' | 'craft' | 'slay')[]; steps: string[] }[] = [
  { name: 'The Kindling Oath', kinds: ['skill', 'craft', 'slay'], steps: ['Gather the fuel', 'Light the brands', 'Carry the flame out'] },
  { name: 'Salt and Rivets', kinds: ['skill', 'skill', 'craft'], steps: ['Stock the cellar', 'Fill the bins', 'Rivet the stores shut'] },
  { name: "The Warden's Round", kinds: ['slay', 'skill', 'slay'], steps: ['Walk the first mile', 'Mend the camp', 'Walk the last mile'] },
  { name: 'A Table for the Hall', kinds: ['skill', 'craft', 'craft'], steps: ['Bring in the harvest', 'Set the long table', 'Polish the cups'] },
  { name: 'Thorns at the Gate', kinds: ['slay', 'craft', 'slay'], steps: ['Clear the brambles', 'Sharpen the stakes', 'Hold the gate'] },
  { name: 'The Long Haul', kinds: ['skill', 'slay', 'craft'], steps: ['Load the carts', 'Guard the road', 'Unpack at home'] },
  { name: 'Ninth-Bell Muster', kinds: ['craft', 'slay', 'skill'], steps: ['Fit the kit', 'Drill in the wilds', 'Forage the way back'] },
];

/** Chain and race chat lines (questchains.ts), always triggered by a real chain/race event. */
export const CHAIN_LINES = {
  /** [Guild]: a chain begins with its first step. */
  begin: ['We\'re taking on "{chain}"! Step one: {step}.', 'New chain on the board: "{chain}". Three steps, big purse at the end.', '"{chain}" starts now. First up: {step}.'],
  /** [Guild]: the next step goes up. */
  next: ['Step {no} of "{chain}": {step}. Keep it rolling!', '"{chain}", step {no}: {step}. We\'re close.', 'On to step {no}: {step}.'],
  /** [Guild]: the chain is complete. */
  done: ['"{chain}" is DONE. Bonus purse shared out, ty all!', 'all three steps of "{chain}"! {top} was everywhere', 'chain complete! "{chain}" goes on the hall wall'],
  /** [Guild]: a step lapsed and the chain broke. */
  broken: ['we lost "{chain}" at step {no}... next time', '"{chain}" fell apart at step {no}. oh well'],
  /** World chat: a racing guild member at the start. */
  raceGo: ['race with <{foe}>, go go go', '<{foe}> wants a race? cute', 'first to finish takes it. move, {tag}!'],
  /** World chat: the winners. */
  raceWin: ['first across the line! gg <{foe}>', 'race won, sorry <{foe}> ;)', '{tag} takes the race!'],
  /** World chat: the losers. */
  raceLose: ['<{foe}> beat us to it. gg', 'so close... gg <{foe}>', 'next race is ours, <{foe}>'],
};
