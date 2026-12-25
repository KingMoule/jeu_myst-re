/**
 * Quest chat (Q9 part 1; docs/design/quests.md §4): what adventurers say about the player's quests. Every line is a
 * template for a real event the quest runner emits (`g.emit('quest', kind, id)`, game/quests.ts): the player took a
 * quest (`accept`), finished a step (`step`), finished the last one (`ready`), claimed the reward (`claim`), or a camp
 * tale gave a riddle's hint (`nudge`). The chat director (Q7) picks them; nothing here fires on its own, and a line
 * never says more than the event gave: a claim line may know the quest's name and its reward, never the riddle's answer.
 * Slots: {p} the player, {quest} the quest's title, {title} the title it paid, {item} a keepsake or unique it paid.
 * Max ~120 characters, no dashes, no emoji. Same shape as the other banks (tone by relation, a few personality lines).
 */
import type { Personality } from './names';
import type { AnswerTone } from './chatbank';

/** The `quest` events the runner emits that adventurers may remark on. */
export type QuestCause = 'accept' | 'step' | 'ready' | 'claim' | 'nudge';

export const QUEST_TALK: Record<Exclude<QuestCause, 'nudge'>, { slots: string[]; open: Record<AnswerTone, string[]>; byPers: Partial<Record<Personality, string[]>> }> = {
  accept: {
    slots: ['p', 'quest'],
    open: {
      friend: ['{p} took up "{quest}"! save me a seat when you tell it', 'so {p} is chasing "{quest}". count me in for the first round after'],
      rival: ['"{quest}", {p}? bold. I will watch from the hearth'],
      plain: ['{p} is on "{quest}", I hear', 'someone said {p} took "{quest}". good luck with that', 'a new errand for {p}: "{quest}". the book fills up'],
    },
    byPers: {
      hunter: ['"{quest}" is a trail like any other, {p}. follow it'],
      merchant: ['{p} on "{quest}"? mind the costs, and keep the receipts'],
      gatherer: ['"{quest}", {p}. pack more than you think you need'],
    },
  },
  step: {
    slots: ['p', 'quest'],
    open: {
      friend: ['saw you cross another line off "{quest}", {p}. well done'],
      rival: ['{p} is still on "{quest}"? some of us finish things'],
      plain: ['{p} is making headway on "{quest}"', 'another step of "{quest}" done, {p}? steady work', 'word is {p} is halfway through "{quest}", or near it'],
    },
    byPers: {},
  },
  ready: {
    slots: ['p', 'quest'],
    open: {
      friend: ['{p} has done everything "{quest}" asked. go collect, you have earned it', 'did it, {p}! "{quest}" is waiting for you to claim'],
      rival: ['"{quest}" finished, {p}? I hope the pay was worth the walk'],
      plain: ['{p} finished "{quest}". the book is waiting', 'every step of "{quest}" ticked off, I hear. nice, {p}'],
    },
    byPers: {},
  },
  claim: {
    slots: ['p', 'quest'],
    open: {
      friend: ['{p}! "{quest}" is done and paid. drinks, now', 'you finished "{quest}", {p}, and I never doubted it', 'proud of you, {p}. "{quest}" is not a small one', 'gz {p} on "{quest}", the whole camp heard'],
      rival: ['"{quest}" done, {p}? I would have been quicker, but congratulations', 'fine, {p}. "{quest}" was well played', 'enjoy "{quest}", {p}. the next one is mine'],
      plain: ['{p} finished "{quest}". gz', 'saw the notice: {p} closed "{quest}"', 'well done on "{quest}", {p}', 'another one for the book, {p}: "{quest}"'],
    },
    byPers: {
      grinder: ['"{quest}" cleared. you do not rest, {p}, and I respect it'],
      gatherer: ['{p} walked every mile of "{quest}", and it shows. gz'],
      crafter: ['a job like "{quest}" is built, not rushed. gz {p}'],
      merchant: ['"{quest}" paid out, {p}? good return on the legwork'],
      casual: ['oh, "{quest}" is done! {p}, how did you stay with it?'],
      hunter: ['{p} tracked "{quest}" to the end. a hunter\'s patience'],
    },
  },
};

/** After a claim that also paid a title, a keepsake or a chase unique (said by a second adventurer, or the same). */
export const QUEST_CLAIM_EXTRA: Record<'title' | 'keepsake' | 'unique', { slots: string[]; lines: string[] }> = {
  title: {
    slots: ['p', 'title'],
    lines: [
      '{title} {p}. it suits you',
      'I will have to call you "{title}" now, {p}',
      '"{title}", is it? the name carries, {p}',
      '{p}, {title}. even the fire at the hearth leaned in',
    ],
  },
  keepsake: {
    slots: ['p', 'item'],
    lines: [
      'the {item} on your wall, {p}? I will come and look',
      'a {item} for the croft. now that is a story to hang',
      '{p} earned the {item} the hard way. hang it high',
      'give the {item} a good hook, {p}',
    ],
  },
  unique: {
    slots: ['p', 'item'],
    lines: [
      '{item} out of a quest chest?? {p}, sit down',
      'the realm stirred for {p}, and now there is {item}',
      '{p} got {item}. nobody say luck, it was a long road',
    ],
  },
};

/**
 * What is said of one quest (by its id, or a notice's: `rq_week`, `rt_*`) when it is taken (`accept`, optional) and
 * claimed. No answers given away, only what the quest was like. The only slot is {p}; game/questtalk.ts reads both.
 */
export const QUEST_BY_ID: Record<string, { claim: string[]; accept?: string[]; nudge?: string[] }> = {
  q_threefold: {
    claim: ['{p} has a threefold edge now. it hums when it is drawn', 'three bars and a patient hammer. nicely done, {p}'],
    nudge: ['the old forge talks to those who bring it something, if you can read its coals', 'a smith told me the Banked Forge wants a recipe, not a gift'],
  },
  q_ring_company: {
    claim: ['{p} sat up with the old stones, I hear. they do like company', 'the rings are less lonely now, {p}. well done'],
    nudge: ['the old rings are lonelier than people think, and they keep their own hours', 'wear something you made yourself, my gran said, and the old stones will know you'],
  },
  q_sleepers_count: {
    claim: ['{p} paid the Sleeper his due. the count came out true', 'somebody finished the Sleeper\'s sum. the snow went still for a moment'],
    nudge: ['his pages count things, if you are the patient sort and can multiply', 'the man in the snow left numbers, and a stair is a good place for a number'],
  },
  q_masons_debt: {
    claim: ['{p} paid the mason\'s debt in full, and the Waystone knows it', 'dressed, laid, and read at dusk. the Yard is square with you, {p}'],
  },
  q_kiln_letters: {
    claim: ['the Scorchwell letters were answered. {p} carried them, and the beacon burned', 'a warlord quiet, a beacon warm: {p} had a busy Reach'],
  },
  q_borrowed_beat: {
    claim: ['{p} lent a heart and it was returned. somebody is on their feet again', 'a cordial given, a stair walked, a harp heard. {p} is the kind of friend you want'],
  },
  // ---- Chapter 3 ----
  q_smoke_first: {
    accept: [
      '{p} is out to mend the honey-hunter\'s pouch. about time somebody did',
      'heard {p} took up the bee tree\'s errand. green pine, {p}, and plenty of it',
      'smoke first, {p}. the man cut it into a tree so you would not have to learn it',
      'going back to that bee tree on purpose, {p}? you have my respect',
      '{p} is running errands for a tree now. I have worked for worse',
    ],
    claim: [
      'the honey-hunter\'s pouch has its patch, and {p} cured the leather. nice work',
      'bait, leather, a trade by the fire: {p} put in the old hunter\'s whole day. gz',
      'that bee tree finally got its patch. {p} brought it, stings or no stings',
      '{p} did right by a man who only left us good advice. gz',
      'you smell of bark and wet hide, {p}. wear it proudly',
    ],
  },
  q_twice_lost: {
    accept: [
      '{p} is reading the scratches under the stilt lantern. better eyes than mine',
      'a half-cut notch, and {p} cannot leave it alone. I know the feeling',
      'that count at the stilt lantern has waited long enough. go on, {p}',
      '{p} is puzzling over Hesk\'s tally. slowly, {p}, Hesk did not waste words',
      'if you want help with that lantern, {p}, I only know it is green and a long walk',
    ],
    claim: [
      '{p} finished the count at the stilt lantern. that last notch always bothered me',
      'Hesk can rest. {p} closed the tally',
      'no half notches left at the stilt lantern. well done, {p}',
      'the old bell in the fen rang for {p}, they say. twice',
      '{p} remembered somebody the fen forgot. gz, and I mean it',
    ],
  },
  q_looping_hand: {
    accept: [
      'a note from Archivist Pell at the cairn, and {p} is the one who bent down to look',
      'that looping hand has beaten everyone I know. your turn, {p}',
      '{p} is moving lips over an old line of Pell\'s. leave them be, it is going well',
      'Archivist Pell never wastes a word, {p}. I would read that note twice',
      'I only ever left a stone at that cairn. {p} came away with homework',
    ],
    claim: [
      '{p} answered a line that had been waiting longer than the town has. gz',
      'Archivist Pell will talk of nothing else for weeks. well done, {p}',
      'so the looping hand does say something. trust {p} to find out what',
      '{p} can read old stones, and I can barely read my own shopping list',
      'one line read, {p}. the cairn is still keeping the rest to itself',
    ],
  },
  q_door_below: {
    accept: [
      '{p} saw something in the banked forge\'s coals and has gone to look for it',
      'a door in the coals, {p}? I only ever see my own supper in there',
      'so Edda sold somebody a way through. {p} wants to know through what',
      'careful, {p}. the old forge never shows anyone the hard half first',
      'if you do find that door, {p}, knock',
    ],
    claim: [
      '{p} found the door, went through it, and came back to tell the fire. gz',
      'whatever Edda sold, {p} has walked it now. well done',
      '{p} knows what was behind that door and will not tell me. fair enough',
      'a door below a door, {p}? I would have stopped at the first one',
      'Edda Coalhand would have liked {p}. she never liked anybody, they say',
    ],
  },
  q_laid_table: {
    accept: [
      '{p} took the quest about the table. I am hungry already',
      'a table for strangers, {p}? I can be a stranger. I have had practice',
      'somebody is laying a table at Thistledown at last, and it is {p}',
      'good of {p} to take that one. half of us live on trail bread',
      '{p} is out to feed people. somebody tell the bees to hurry up',
    ],
    claim: [
      'Thistledown has its table. well done, {p}',
      'gz {p}. that was a lot of honey to spend on other people',
      '{p} fed somebody and never asked where they came from',
      'they will be talking about that supper for a week, {p}',
      'next time I am hungry, {p}, I know whose gate to walk past slowly',
    ],
  },
  // ---- Notices (the week's riddle and the season rites, by their notice ids) ----
  rq_week: {
    accept: [
      '{p} took the week\'s riddle. no hints from me, that would spoil it',
      'the board\'s riddle has {p} now. read every word twice',
      'look at {p}, squinting at the week\'s riddle. a place, an hour and a thing, as ever',
      '{p} is on the week\'s riddle. if you know it, keep it to yourself',
      'good luck with the board\'s riddle, {p}. it means exactly what it says',
    ],
    claim: [
      '{p} cracked the board\'s riddle. do not tell me, I am still thinking',
      'the riddle paid out for {p}. so it did have an answer',
      'riddle answered, {p}. the board will have to try harder',
      'gz {p} on the riddle. I would have stood in the wrong place all day',
      '{p} got the riddle\'s gold, fair and square. the next one is mine',
    ],
  },
  rq_round: {
    accept: [
      '{p} took the long round. pack a second pair of socks',
      'the board\'s long round has {p} now. see you when you are back, then',
      'three jobs in one round, {p}. the board drives a hard bargain',
      'I read the long round, sat down again, and then {p} took it',
      'somebody has to walk the long round, {p}. good of you to be somebody',
    ],
    claim: [
      '{p} finished the long round. somebody give up the good chair',
      'the long round is done and {p} is still upright. gz',
      'well walked, {p}. the board will have another round up, it always does',
      '{p} did the whole long round and never once complained. not near me, anyway',
      'long round done, {p}? come on then, what was in the chest',
    ],
  },
  // ---- The three threads (data/questweb.ts) ----
  q_feathers_opinion: {
    accept: [
      '{p} is off to ask a feather for directions. I have followed worse guides',
      'so {p} heard the carter\'s tale too. nobody ever gets the end of it out of him',
      'ask it nicely, {p}. a feather remembers who was rude to it',
    ],
    claim: [
      '{p} let a feather go and will not say which way it went. typical',
      'gz {p}. I would have kept the feather',
      'the carter\'s tale has an end now, and {p} knows it',
      'a feather with an opinion, {p}? you should have asked it about prices',
    ],
  },
  q_pot_with_a_lid: {
    accept: [
      'clay up to the elbows and in a hurry, {p}? somebody must have asked you nicely',
      '{p} is firing pots for the Hearth. about time that stew had a lid',
      'a pot with a lid, {p}. there are harder ways to earn a supper',
    ],
    claim: [
      'the stew stays in the pot these days. that is {p}\'s doing',
      'gz {p}. a good lid beats a good sword, if you are hungry enough',
      '{p} fired the new pots at the Hearth. square work, and the lids fit',
      'first pots, first customer. watch out, {p}, it only gets busier',
    ],
  },
  q_not_even_the_smell: {
    accept: [
      '{p} is after something a cork cannot hold. I gave up after the first cork',
      'an errand for the apothecary, {p}? do exactly what she says, and only as often',
      'go gently, {p}. her patients do not like to be hurried',
    ],
    claim: [
      '{p} came back with something that hums. I am not asking',
      'gz {p}. who else would carry a breath across a wood',
      'the apothecary has something new for bad sleepers. ask {p} how it got there',
      '{p} has held something to one ear all evening. it must be good',
    ],
  },
  q_holds_water: {
    accept: [
      '{p} is making supper for carters. somebody warn the carters',
      'a flask that does not leak, {p}? I will believe it when my boots are dry',
      'the apothecary has {p} running between the Kiln and the water. that is a lot of mud',
    ],
    claim: [
      'the carters are asking who cooked. it was {p}, and I am asking too',
      'gz {p}. first time I have heard a carter say please',
      'no drips, no crumbs, and nobody coughing on the road. well done, {p}',
      '{p} got a whole road fed and never had to stop a cart',
    ],
  },
  // (round the walls, data/questvale.ts: the first of them has its own words, the others the general ones)
  q_clean_enough: {
    accept: ['the bowl again, {p}? slimes first. trust me, I did it the other way', 'you are off to wash a bowl, {p}? take a brush. take two'],
    claim: ['{p} got the water clean. I may start washing', 'the apothecary put a date on your label, {p}? she keeps those'],
  },
  q_far_hand: {
    accept: ['the wardens found some old card, and now {p} is learning to read it', '{p} is off to watch a light blink. somebody has to'],
    claim: ['gz {p}. somebody out there said thank you, more or less', '{p} left something for the light, and the light came and got it'],
  },
  q_held_to_straw: {
    accept: [
      '{p} wants a fire that does not wander. good luck, mine all do',
      'blue clay on your boots, {p}? then it is the smith who is asking',
      'a whole batch and not one dull piece, {p}? that I would like to see',
    ],
    claim: [
      '{p} held a fire steady from the first log to the ring. the smith went quiet',
      'gz {p}. iron runs out of those as clean as water',
      'every one of {p}\'s pots rang the same note. I heard the smith checking',
      '{p} fires, the forge pours. I would not stand between them',
    ],
  },
  q_shell_side_out: {
    accept: [
      '{p} is off to learn how a beast lives. most of us only learn the other half',
      'the apothecary has a burnt sleeve and {p} has an errand. I see how that went',
      'if it smokes, {p}, stand somewhere else. that is all I know about it',
    ],
    claim: [
      'the gate smells of something new, and nobody there minds the brazier now. ask {p}',
      'gz {p}. tried on your own skin first, I hear. good manners',
      '{p} knows those shells better than they do',
      'one of the wardens keeps putting a hand over the coals to show people. thanks, {p}',
    ],
  },
  q_cold_note: {
    accept: [
      'somebody wrote to {p}. no name on it. I would have slept badly',
      '{p} has a letter with no name and is going to answer it anyway',
      'who writes to {p} from up there? nobody lives up there',
    ],
    claim: [
      '{p} answered that letter. and got an answer. I am not joking',
      'gz {p}. somebody is still there, then. good',
      'the courier has made {p} tell it four times now',
      'I listened north for an hour after what {p} said. nothing. I will try again',
    ],
  },
  q_star_under_hammer: {
    accept: [
      '{p} is pouring stars for the smith. mind your feet',
      'that ore fell a long way to be hit with a hammer. be kind, {p}',
      '{p} has the good ore and a hard errand. fair trade',
    ],
    claim: [
      'the smith finished something today that has sat on her shelf forty years. {p} brought the metal',
      'gz {p}. star iron, and it sang when she tapped it',
      '{p} hit something hard with something harder',
      'she will not say what it is for. {p} might, if you ask nicely',
    ],
  },
  q_light_past_the_wall: {
    accept: [
      'the wardens and {p} are bent over a map with nothing on the top of it',
      '{p} is making a lamp for somebody nobody has met',
      'good glass, star iron, and {p} to carry it. I would sleep better for that',
    ],
    claim: [
      '{p} hung a lamp for whoever is out there. and whoever is out there hung one back',
      'gz {p}. there are two lights now, and we only know one of them',
      'I always thought the map just stopped. {p} says it does not',
      'the wardens look north now, too. that is {p}\'s doing',
    ],
  },
  rt_sapwake: {
    accept: [
      '{p} took the Sapwake rite. the woods are loud, go and listen',
      'the Sapwake rite, {p}? mind the sap, it never washes out',
      'good of {p} to keep the Sapwake rite. too many of us forget it',
      'the Sapwake asks for small things, {p}, but it does ask',
    ],
    claim: [
      '{p} gave the Sapwake its due. may the sap run sweet',
      '{p} kept the Sapwake rite. the woods notice that sort of thing',
      'sap on your sleeves and a rite well kept, {p}',
      'that is the Sapwake thanked properly. cheers, {p}',
    ],
  },
  rt_cinderwane: {
    accept: [
      '{p} took the Cinderwane rite. warm hills, warm hands, off you go',
      'the Cinderwane rite, {p}? bring gloves, that glass holds its heat',
      'glad to see {p} keep the Cinderwane rite. old fires like good manners',
      'the hills are smoking and {p} has a rite to keep. fitting',
    ],
    claim: [
      '{p} kept the Cinderwane rite. a little warmth goes a long way',
      'the Cinderwane is paid its courtesy, and {p} did the paying',
      'soot on your nose, {p}, and a rite well kept',
      'somebody will be glad of what {p} did for the Cinderwane rite',
    ],
  },
  rt_greyrun: {
    accept: [
      '{p} took the Greyrun rite. if you lose the path in that mist, shout',
      'the Greyrun rite, {p}? go slowly. the mist does',
      'mist up to the knees and {p} has a rite to keep. rather you than me',
      'the mist has a visitor coming. be polite to it, {p}',
    ],
    claim: [
      '{p} kept the Greyrun rite. now go and wring out that cloak',
      'the mist got its due from {p}. it is owed more than people think',
      'the Greyrun rite, done? then the valleys are in good hands, {p}',
      'well kept, {p}. the Greyrun has time for patient people',
    ],
  },
  rt_stillwhite: {
    accept: [
      '{p} took the Stillwhite rite. wear the thick socks',
      'the Stillwhite rite for {p}, then. quiet work for cold fingers',
      'frost on every bough, and {p} has the Stillwhite rite to keep. good',
      'the Stillwhite likes things done quietly, {p}. so do I',
    ],
    claim: [
      '{p} kept the Stillwhite rite. come and thaw out',
      'somebody gave the Stillwhite something for once, and it was {p}',
      'that was a cold errand kept well, {p}',
      '{p} did right by the Stillwhite. the frost has no complaints, and it would say',
    ],
  },
};
