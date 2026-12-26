// What the residents say (docs/design/town/voice.md §4, "Lines, slice B1", which rules every word here), and what the
// marks and the homes say of themselves. Data only: who says what, when it is true, which slots it needs. The rows'
// numbers (`Row 2, r1 3`: their second row in that table, tag r1, bold 3) lead back to the document.
// How a line is chosen: src/game/townvoice.ts. Which triggers are true: src/game/townanswers/.
import type { MarkId, SeatId } from './townsfolk';

/**
 * What fills a line's `{slots}` (voice.md "Slots"). Each is written as it is printed, but for one:
 * - `mat`: a **material id**. The filler prints its name, and `{qty} {mat}` side by side as `qtyName` does ("6 Iron Bars").
 * - `qty`, `n`: numbers. `gold`: a whole number, no letter ("1,234"). `price`, `was`, `shop`: one unit's, "6.2g" (townkit `each`).
 * - `items`: goods with their number or in the plural ("6 Iron Bars"). `item`, `mob`, `beast`, `camp`, `guild`, `who`: names.
 * - `slot`: townanswers/common.ts SLOT_WORDS. `dir`: townkit `compass`. `far`: townkit `farWord`.
 */
export type Slots = Readonly<Record<string, string | number>>;
/** The triggers that are true now, with their slots. A trigger another seat has is ignored. */
export type Facts = Record<string, Slots | undefined>;

export interface Bank {
  /** `r`: a reply on their card. `b`: a bubble over their head. */
  kind: 'r' | 'b';
  /** 1 your business, 2 an event of their trade (a bubble) or their hook (a reply), 3 a state, 4 the hour and the season. */
  rung: 1 | 2 | 3 | 4;
  /** The slots a fact must bring for this bank (space between; `player` is always there). */
  slots: string;
  /**
   * The variants, as in voice.md: ` / ` parts them, a `*` at the end marks the habit. The wardens' are pairs:
   * `W: ... T: ...` (Wilf, then Tib).
   */
  says: string;
  /** Said once to a player until the page is loaded again. */
  once?: true;
}
const r = (rung: Bank['rung'], slots: string, says: string, once?: true): Bank => ({ kind: 'r', rung, slots, says, ...(once && { once }) });
const b = (rung: Bank['rung'], slots: string, says: string): Bank => ({ kind: 'b', rung, slots, says });

/**
 * By seat, then by trigger: rung by rung, and inside a rung the first that is true wins (rung 4: all that are true
 * together). Trigger ids are the code's own, never shown: they may be renamed.
 *
 * The residents' eight quests (docs/design/town/quests2.md, ticket T4) are named by the quest, so whoever wires them can
 * build the name from its id:
 * - `<quest>_ask`: the card's quest row offers it. A word before the clue, which the row prints: it never repeats it.
 * - `<quest>_end`: its reward was just taken here.
 * - `<quest>_done`: the player has done it. A hook: those that pass (an hour, a season) come before it, lasting ones after.
 * - `q_tibs_list_1` to `_7`: that step is the last one done, and the quest still runs: one at a time.
 * - `<quest>_yes`: a right answer was just given here. (To a wrong one the quest's own `miss` line is said.)
 * A line that has one chance to be heard carries no `*`, habit or not: after a habit line, a `*` would silence it.
 */
export const LINES = {
  // Sabeth
  trader: {
    /** Round the walls (data/questvale.ts): on offer, just claimed. */
    q_priced_to_go_ask: r(1, '', "One ball of twine every night, {player}. No coin, no note. I'd have named a price.", true),
    q_priced_to_go_end: r(1, '', "Sprung, and paid for. A fair price, too. Don't ask me whose head is on the coins."),
    /** The first lands (data/questlands.ts): on offer, just claimed. */
    q_other_glove_ask: r(1, '', "You've been out by the Levels road, {player}? No? Would you like to have been?", true),
    q_other_glove_end: r(1, '', "A left. Mine was a left. I can price any glove, {player}. Not that one."),
    /** Row 2, r1 1: just sold here. */
    sold: r(1, 'gold', "{gold} gold, and nobody cried.* / Fair weight, fair coin. That's {gold}."),
    /** Row 4, r1 4: you just gave hides. */
    gaveHides: r(1, 'qty mat', "{qty} {mat}, {player}. That's a dry stall for somebody you'll never meet.* / Into the awnings it goes. I'll tell the stalls whose it was."),
    /** Quests2: just claimed. */
    q_fair_day_end: r(1, '', 'Not even. Closer than most. I was a boot once, {player}. I never got this close.'),
    /** Quests2: on offer. */
    q_fair_day_ask: r(1, '', "You have an honest face, {player}. I'd like the loan of it for a day.", true),
    /** Row 2, r1 3: an order of yours filled: gold waits in the mailbox. */
    filled: r(1, 'gold', '{gold} gold is waiting for you, {player}. Count it here, not in the street.'),
    /** Row 2, r1 2: your last sale here, on a later visit. */
    lastSale: r(1, 'mat gold', "Your {mat} went for {gold} last time. Let's see about today. / Back again. The scales remember your {mat}. What else?", true),
    /** Row 1, r1 2: the best row is worth more once made. */
    craft: r(1, 'items gold', "Don't sell that raw, {player}. Make {items} of it. You know how. / {gold} gold if you make {items} of it first. You have the hands for it.* / Raw is the lazy price. {items} would pay you better."),
    /** Row 1, r1 1: your best thing to sell (n: how many goods have a row). */
    sell: r(1, 'price mat shop qty n', "{price} for your {mat}, {player}. General Goods would say {shop}.* / Start with the {mat}. {price} each for {qty}. After that, the offers drop. / The {mat} first. The rest can wait. It isn't eating. / Somebody wants {mat} at {price}. That's better than the shop will do. / {n} things in that bag are worth my scales. {mat} leads.* / Sell {qty} {mat}, {player}. Keep the rest for a hungrier day."),
    /** Row 1, r1 3: no bid beats General Goods for what you carry. */
    shop: r(1, 'shop mat', "{shop} across the way for that {mat}, less here. Go on. I won't sulk.* / General Goods pays more for {mat} today. Take it there. I can bear it."),
    /** Row 1, r1 4: no bid on anything you carry. */
    nobid: r(1, '', 'Nobody is bidding on a thing you carry. List it, or General Goods pays at once. / No buyers today. Name your own price and let it sit, or General Goods pays at once.'),
    /** Row 1, r1 5: nothing to sell in your bags. */
    empty: r(1, '', 'An empty bag is a clean page, {player}. / Nothing to sell? Then look at what people are asking for.'),
    /** Beginners: nothing to sell yet. */
    emptyNew: r(1, '', "An empty bag is a clean page, {player}. Fill it, and I'll tell you what sells. / Nothing to weigh yet. Fill that bag, and I'll say what each thing fetches."),
    /** Row 4, r1 5: your name is among the givers. */
    clothMine: r(1, '', 'Some of that cloth is yours, {player}. I look up more than I admit.', true),
    /** Quests2: done. */
    q_fair_day_done: r(2, '', 'Six hides, start to end, {player}. When the offers get silly, I think of those.* / I kept your page. Paid on the left, got on the right, and nothing in the margin.'),
    q_priced_to_go_done: r(2, '', "I leave a ball of twine out now, with a price on it. Some mornings it's paid.* / Your snare hangs on a nail now, {player}. People ask. No, it isn't for sale."),
    q_other_glove_done: r(2, '', "The glove isn't for sale, {player}. I know. It surprised me too.* / I got as far as the gate last week. Next winter I may get as far as the thorn."),
    /** Row 7, r2 1: you wear a bow. */
    bow: r(2, '', "That bow is strung too tight. Don't ask me how I know, {player}."),
    /** Row 5, b2 1: the awnings turn whole. */
    clothTurns: b(2, 'who', 'The awnings are whole. {who} gave the most. Say so, if you see them.'),
    /** Row 3, b2 1: a price up. */
    up: b(2, 'price mat was', "{price}. That is {mat} now. It was {was}.* / {mat} has climbed to {price}. I only read the scales. I don't push them."),
    /** Row 3, b2 2: a price down. */
    down: b(2, 'price mat was', '{price} for {mat}, and it was {was}. Nobody tells a scale why.* / {mat} is down to {price} from {was}. Buyers, that was your bell.'),
    /** Row 3, b2 3: a good with no seller left. */
    none: b(2, 'mat', 'Not one {mat} on the book. If you have some, now would be polite. / The book has no {mat} at all. An empty shelf is news too.'),
    /** Row 4, r3 2: short of whole, a gift in the last ten minutes. */
    clothMending: r(3, 'n who', '{n} hides to go, and the stalls will look like stalls again.* / {who} gave hides for the awnings. I noticed. I notice everything with a price.'),
    /** Row 4, r3 1: worn. */
    clothWorn: r(3, '', "That cloth is more patch than awning. I take hides, {player}. / You can see the sky through my awnings. I'd rather you couldn't. / The awnings have had a long life. A few hides would give them another."),
    /** Row 4, r3 3: sound. */
    clothWhole: r(3, '', 'Look up. Whole cloth, and in colour. People haggle better under it. / Good awnings, those. The scales like a steady shade.'),
    /** Row 6, r4 1: always (n: orders on the book). */
    hour: r(4, 'n', "{n} orders on the book. Some of them are even sensible.* / Show me the bag, {player}. I don't bite, and I don't round up. / A fair price is one both sides grumble at. What have you got? / Good to see you, {player}. Put it on the scales, whatever it is. / I like a full bag and a short story. / The book is open. It's the only thing here that never sits down."),
    /** Row 6, r4 2. */
    dawn: r(4, '', 'I like the square at this hour. You can hear the coins think.'),
    /** Row 6, r4 3: (n: orders on the book). */
    dusk: r(4, 'n', "{n} orders open, and I'm for the Vault. The book stays up.* / The scales sleep in the Vault. I walk them over myself."),
    /** Row 6, r4 4. */
    greyrun: r(4, '', "One eave, one dry trader. The scales don't mind the drizzle.* / Wet hides weigh more, {player}. Don't try it."),
    /** Row 6, r4 5. */
    stillwhite: r(4, '', "Cold brass, cold fingers. Let's be quick and fair."),
  },
  // Linus
  vault_clerk: {
    /** Round the walls (data/questvale.ts): on offer, just claimed. */
    q_one_too_many_ask: r(1, '', "Would you count that shelf for me, {player}? Don't tell me what you get. No, do.", true),
    q_one_too_many_end: r(1, '', "There. Twelve and twelve. I've ruled a line under it, and I only measured it once."),
    /** Row 2, r1 1: just fetched. */
    fetched: r(1, 'qty mat', "{qty} {mat}, out. {qty}. The shelf will cope. I'll be fine.* / There. {mat}, out of the dark. Mind it on the way."),
    /** Row 2, r1 2: just now: the notice you fetched for is filled by another. */
    gone: r(1, '', 'Somebody filled that one first. Your goods are still yours, all of them.'),
    /** Row 2, r1 4: just stored (n: slots in use). */
    stored: r(1, 'n mat', "That's {n} on your shelves, {player}. {n}. Yes. I did check.* / I've put your {mat} next to something quiet."),
    /** Quests2: just claimed. */
    q_left_over_end: r(1, '', "It's right. It's right again. There's one key too many on this ring, but the sum is right."),
    /** Quests2: on offer. */
    q_left_over_ask: r(1, '', "One favour, {player}. One. It has seven parts, but I'm calling it one.", true),
    /** Row 1, r1 3: the first row is for a quest step. */
    errand: r(1, 'qty mat', "{qty} {mat}, for that errand of yours. You have enough. You can stop looking. / You already own the {mat} you need. Look no further."),
    /** Row 1, r1 4: the first row needs the Vault and the bags together. */
    together: r(1, 'qty', "Some on the shelf, some in your bag, {qty} together. {qty}. That's enough.* / Between my shelf and your bag, that makes {qty}. It'll do."),
    /** Row 1, r1 1: two rows or more (n: how many wants you can fill). */
    many: r(1, 'n', "{n} things you own are wanted, {player}. {n}. What's on my shelf, I'll fetch.* / Your shelf is more popular than you think, {player}. / Somebody wants what you've been keeping. If it's on my shelf, I'll fetch it. / You've been storing other people's wishes. {n} of them. Have a look."),
    /** Row 1, r1 2: one row. */
    one: r(1, '', "One thing you own is wanted. One. I looked twice, so it's one.* / Somebody asked for a thing you already own. If it's on my shelf, I'll fetch it."),
    /** Row 2, r1 3: your last fetch here, on a later visit. */
    lastFetch: r(1, 'qty mat', 'You took {qty} {mat} last time. The shelf looks thin without it.', true),
    /** Row 2, r1 5: under ten free slots in the Vault (n: free slots). */
    full: r(1, 'n', "Room for {n} more, {player}. Please don't test it."),
    /** Row 1, r1 5: no row. */
    nothing: r(1, '', "Nothing of yours is wanted. I looked. I looked again. I could look again.* / Nobody is asking for any of it today. It's quite safe, if that helps. / Nothing on the board for you, {player}. Your things are being very well behaved."),
    /** Beginners: no row. */
    nothingNew: r(1, '', "What you can't carry, I keep, {player}. If somebody asks for it, I'll tell you. / When somebody wants a thing you own, I tell you, and fetch it. Today nobody does."),
    /** Row 4, r2 4: the first realm day of a season. */
    season: r(2, '', 'New season, every box dusted. One of them was done before I got there.'),
    /** Quests2: done. */
    q_left_over_done: r(2, '', 'I look in the old ledger now and then, to see your seven lines closed. They are. They are.* / That old ledger sits flat on the shelf now, {player}. It never used to.'),
    q_one_too_many_done: r(2, '', "Twelve on the shelf, {player}. I only look twice a day now. Three times.* / The one with no label? It's happier. I didn't write that down anywhere."),
    /** Row 3, r3 1: your guild has a chest. */
    guild: r(3, 'guild gold', "{guild}: {gold} in the chest. {gold} exactly. I do love an exactly.* / {gold} in your guild's chest. It's a pleasure to dust."),
    /** Row 3, b4 2: Dusk, at each lock. */
    locks: b(4, '', "Locked. Locked. Did I do the first one? Locked. Good evening.* / That one's shut. That one's shut. I'll just do that one again.* / Once for the lock. Once for me. Good evening.*"),
    /** Row 3, r4 3: always. */
    hour: r(4, '', "Good day, {player}. One good day. Unless I've said it already.* / Everything you left is where you left it. I find that very soothing. / If you hear keys, it's me. If you stop hearing them, do tell me. / You'd be surprised what people store. I'm not allowed to be. / It's a good sort of quiet in there. Paper and iron. / Shelf, box or just the company, {player}? All three are free."),
    /** Row 4, r4 1. */
    dawn: r(4, '', 'I like the door best when nobody has used it yet.'),
    /** Row 4, r4 2. */
    greyrun: r(4, '', "It's dry inside. It is. I check the ceiling as well. / Drizzle again. I've counted the drops. No. I started to."),
    /** Row 4, r4 3. */
    stillwhite: r(4, '', 'The locks bite in this cold. I warm the keys in my sleeve.'),
  },
  // Dorcas
  apothecary: {
    /** Round the walls (data/questvale.ts): on offer, just claimed. */
    q_clean_enough_ask: r(1, '', "Hold this cup to the light, {player}. Look, don't drink. That was my breakfast.", true),
    q_clean_enough_end: r(1, '', "It tasted of nothing. Nothing at all. You've no idea how long I've waited for that."),
    /** Row 1, r1 3: the card: the op said the total rose. */
    rose: r(1, '', 'The price has moved. Look again, then decide once.'),
    /** Row 1, r1 2: the card: first press, the total is shown. */
    total: r(1, 'gold', '{gold} gold for the lot, taken once. Cheaper than a funeral.* / {gold} gold. I looked for the honest sellers first.'),
    /** Beginners: at the goal of the first brew, with the Dawnpetals for it. */
    petals: r(1, '', "Two Dawnpetals make a Mending Tonic, {player}. The Alembic is right here. Go on."),
    /** Quests2: just claimed. */
    q_old_patient_end: r(1, '', 'All three dressings? Good. For stings, a cold spoon, twice. For pride, nothing.'),
    /** The three threads (data/questweb.ts): on offer, just claimed. */
    q_not_even_the_smell_ask: r(1, '', "I need one breath fetched, {player}. One. Don't laugh. I've thought about the dose.", true),
    q_not_even_the_smell_end: r(1, '', 'One breath, well stoppered. At bedtime, twice a week. Never before a watch.'),
    q_shell_side_out_ask: r(1, '', "My sleeve? A lesson, {player}. It walks through its own smoke. I'd like to know how.", true),
    q_holds_water_ask: r(1, '', "Carters leak, {player}. I've tried telling them. Now I'm trying pottery. Yours.", true),
    q_holds_water_end: r(1, '', 'Dishes back clean, and not one cough on that road. I wrote it down. Twice.'),
    q_shell_side_out_end: r(1, '', "Three for the gate, one for you. Did it itch? Good. It ought to itch once, and only once."),
    q_enough_for_three_ask: r(1, '', "Count that light with me, {player}. Long, long, long. I don't like the third.", true),
    q_enough_for_three_end: r(1, '', "Packed for three, once a day, with food. I had to leave the name blank."),
    /** Quests2: on offer. */
    q_old_patient_ask: r(1, '', "One of my patients never visits, {player}. Not once. I've stopped taking it badly.", true),
    /** Row 1, r1 1: something to buy (n: how many draughts and meals you lack). */
    short: r(1, 'n', "Ten draughts, ten meals. Before the gate, not after it.* / You're {n} short of sensible, {player}. Let me fill that belt. / That belt has gaps. I can see daylight through it. / You'd go out like that? No. Look at the list first. / {n} more things on that belt and I'll stop frowning. / Nobody has ever come back to tell me they packed too much."),
    /** Row 2, r1 3: nothing to buy: a draught or a meal you lack is only sold too dear. */
    foolish: r(1, '', "I found sellers, at prices I won't touch. Wait, or make your own."),
    /** Row 2, r1 2: nobody sells what you lack, be it draughts, meals or both. */
    noSeller: r(1, '', "What you lack, nobody is selling today, and I won't pretend. Duck often.* / The book has nothing fit for that belt today. Careful steps, {player}."),
    /** Row 2, r1 5: you brewed at the Alembic lately. */
    brewed: r(1, 'item', "That {item} you made has a good colour. Sip it before the trouble. / One sip, {player}, before. None during. You brewed it, so you'll want to.*", true),
    /** Row 2, r1 4: your last filling here, on a later visit. */
    lastFill: r(1, '', "I filled that belt myself. Bring it back empty and yourself whole. / Did you use any? Good. That's what they're for.", true),
    /** Row 2, r1 6: nothing to buy, but a part of it lies in the Vault. */
    inVault: r(1, '', "The rest is in your own Vault, {player}. It heals nobody from there. / You own enough. You carry too little. Once to the Vault, then the road.*"),
    /** Row 2, r1 1: you lack nothing. */
    ready: r(1, '', "Nothing to add, {player}. I do hate to admit it. / A full belt. You look almost sensible. / Out, then back, in that order. That's the whole treatment.*"),
    /** Row 4, r2 4. */
    dusk: r(2, '', 'A short walk, once a day, at this hour. My own orders.*'),
    /** Row 4, r2 5: you carry Mirewort. */
    mirewort: r(2, '', "Is that Mirewort, {player}? If ever it's spare, I burn a little. Don't ask."),
    /** The three threads (data/questweb.ts): done. */
    q_not_even_the_smell_done: r(2, '', "It still hums, {player}. I hold it to my ear once a day. No more than that. / One hum, then the stopper back. I tell them that twice. It isn't soup.*"),
    q_holds_water_done: r(2, '', "A carter paid me in eels, {player}. Eels. I know whose doing that is. / Water, supper, sleep. It's the middle one that holds. They never believe me.*"),
    q_shell_side_out_done: r(2, '', "Tib asks for more. What for? In case, she says. That is not a dose, {player}. / Shell side out, on every jar. I say it aloud as I write it. It isn't soup either.*"),
    /** Quests2: done. */
    q_old_patient_done: r(2, '', 'Your patient is humming. Lower. That is good. / No change in your patient, {player}. At that age, I call that a cure.'),
    q_clean_enough_done: r(2, '', "I drink from the bowl now, {player}. One cup, mornings. I'm still counting.* / Three petals, two bottles. That's how I learned it, {player}. I was poor at the time."),
    q_enough_for_three_done: r(2, '', "My step faces north, {player}. I chose it for the morning light. I say so, anyway. / No flasks back yet. Patients never return the flasks. I find that a comfort.*"),
    /** Row 3, b2 2: a strong draught brewed at the Alembic. */
    strong: b(2, 'who item', "{who} brewed the {item} here. Rest, water, praise. In that order.* / That's a proper {item}, {who}. I'd drink it. I don't say that."),
    /** Row 3, b2 1: a herb is dear. */
    dear: b(2, 'mat price', '{mat} is at {price}. Use half, stir twice, waste none.* / {price} for {mat}. If you know a quiet patch of it, stay friends with it.'),
    /** Row 3, r4 3: always. */
    hour: r(4, '', "Turn round once. Good. You'll live. Now show me your belt. / Water, {player}. Before the road, not instead of it.* / Is that a cough or an opinion? / Sleep is free, and nobody ever asks me for it. / You look well. Don't waste it. / Tongue. Eyes. Boots. Fine, all three. Where are you off to?"),
    /** Row 4, r4 1. */
    sapwake: r(4, '', 'Sap weather. Steam, twice a day. Do not lick the trees.*'),
    /** Row 4, r4 2. */
    greyrun: r(4, '', 'No draught does what a dry sock does. / Drizzle gets in at the collar. Turn yours up. No, up.'),
    /** Row 4, r4 3. */
    stillwhite: r(4, '', 'Frost on the glass. Soup first, then courage.'),
  },
  // Hilde
  smith: {
    /** Round the walls (data/questvale.ts): on offer, just claimed. */
    q_listen_first_ask: r(1, '', "Put your hand on this anvil, {player}. Wait for the hammer. Did you feel it give?", true),
    q_listen_first_end: r(1, '', "Shh. Let it finish. Now, where did my stool use to stand?"),
    /** Row 2, r1 3: just repaired. */
    repaired: r(1, '', "There. Knock on it. Go on, everyone wants to.* / That's the wear out of it. Go and put some back in."),
    /** Row 4, r1 3: you just gave bars. */
    gaveBars: r(1, '', "Good iron, {player}. I'll put it where you can lean on it. / That's for the hinge. You'll walk past it for years."),
    /** Quests2: just claimed. */
    q_truer_note_end: r(1, '', "Nobody turned round. Only us two. If you still hear it, {player}, don't tell me."),
    /** The three threads (data/questweb.ts): on offer, just claimed. */
    q_held_to_straw_ask: r(1, '', "Somebody fired a pot that rings true, {player}. Hear it? I want a word with you.", true),
    q_held_to_straw_end: r(1, '', 'Flick the rim. No, listen. That is a pot nobody ever lied to.'),
    q_star_under_hammer_ask: r(1, '', "You pour clean now, {player}. There's a thing on my shelf that waited for it.", true),
    q_star_under_hammer_end: r(1, '', "Tap it. No, there. That is my mother's arm and mine, and they ring the same."),
    q_longer_wick_ask: r(1, '', "Watch that far light with me, {player}. There. It stumbles. That's a poor bracket.", true),
    q_longer_wick_end: r(1, '', "Level. That card hung crooked for a week, and nobody else could hear it."),
    /** Quests2: on offer. */
    q_truer_note_ask: r(1, '', "Come round this side, {player}. I don't like to say it where the bell can hear.", true),
    /** Row 2, r1 2: the card: first press on Repair all. */
    cost: r(1, 'gold', '{gold} gold for all of it, and you walk out whole.'),
    /** Beginners: at the goal of the first bars, with copper in the bags. */
    copper: r(1, '', "That's copper I hear, {player}. Into the Forge with it: bars first, then gear."),
    /** Row 1, r1 2: a slot with nothing in it (slot: SLOT_WORDS). */
    emptySlot: r(1, 'slot', "I can hear the wind on you. Nothing on your {slot}. Start there.* / Nothing at all on your {slot}? The weather gets in that way."),
    /** Row 2, r1 1: a worn piece under half its durability. */
    worn: r(1, 'item', "I can hear the {item} from here. That's wear, that is.* / The {item} did a fair share. Now let me do mine."),
    /** Row 1, r1 3: a better piece on the Post you can pay for. */
    better: r(1, 'item price', "The {item} at the Trading Post, {price}. A step up. / {item}, at the Trading Post, {price}. Tap before you buy.*"),
    /** Row 1, r1 4: a better one you can make now. */
    make: r(1, 'item', "You could make the {item} yourself. Nobody knows your fit like you. / You have the goods and the hands for the {item}. Go on."),
    /** Row 1, r1 1: your weakest piece, when a better one is at hand. */
    weakest: r(1, 'item', "You hum, {player}, all but the {item}. Hear that?* / Start with the {item}. That's where trouble gets in. / I'd change the {item}. The rest can wait its turn. / I'd look at the {item} before I looked at anything else."),
    /** Row 2, r1 4: your last repair here, on a later visit. */
    lastRepair: r(1, '', "Let me see that work of mine. Good. It's holding. / You're back, and so is everything I mended. That's a good day.", true),
    /** Row 2, r1 5: your last piece made here, on a later visit. */
    lastPiece: r(1, 'item', "I still think about the {item} you made. Good work. / Your {item}: I heard every blow. Most were right.*", true),
    /** Row 4, r1 4: your name is among the givers. */
    barsMine: r(1, '', "That's your iron in the gate. It'll outlast the pair of us.", true),
    /** Row 1, r1 6: nothing to buy or make now, but something better that asks more Combat than you have. */
    notYet: r(1, '', "There's better to be had, but it would wear you. Give it a few more fights. / I've better in mind for you, {player}. You're not ready for it yet."),
    /** Row 1, r1 5: nothing you can pay for or make beats what you wear. */
    nothing: r(1, '', "Nothing you could buy today beats what you have. That's rare. Enjoy it. / I can't fault it, {player}. I did try."),
    /** Row 5, r2 5: Dusk: the bell has rung. */
    dusk: r(2, '', 'That was the dusk bell. Tired? Yes. You have a good ear. Leave it there.*'),
    /** The three threads (data/questweb.ts): done. */
    q_held_to_straw_done: r(2, '', "Yours is on the nail, {player}. Quiet when it pours. Quiet iron is good iron.* / You can hear a cracked crucible across the street. I don't hear yours."),
    q_star_under_hammer_done: r(2, '', "That hook wants somewhere to hang. It told me so. I don't argue with iron.* / Forty years on that shelf. You can hear the gap where it was."),
    /** Quests2: done. */
    q_truer_note_done: r(2, '', "I tap the small one on my way past. Still true, {player}. That's your cobalt talking.* / I used to hold my breath at dusk. Now I only put the hammer down."),
    q_listen_first_done: r(2, '', "Four stones of yours under there, {player}. I hear them every time I'm right.* / That floor can sink all it likes. The anvil is standing on you now."),
    q_longer_wick_done: r(2, '', "That light keeps time now, {player}. I tap along, some nights. It hasn't missed one. / Good bracket, that. I'll never see it up close, and I still know it's level.*"),
    /** Row 4, b2 5: the gate turns whole. */
    gateTurns: b(2, 'who', "The gate's whole. {who} gave the most iron. Shake that hand, if you meet it."),
    /** Row 3, b2 1: a rare piece made at the Forge. */
    rare: b(2, 'who item', "The {item}, by {who}. I'd have signed that. / Fine {item}, {who}. Clean note all the way.*"),
    /** Row 3, b2 2: no ore or no bars on the book. */
    noOre: b(2, 'mat', "No {mat} at the Trading Post, so no hammer. I don't care for the quiet.*"),
    /** Row 4, r3 1: short of whole, a gift in the last ten minutes. */
    gateMending: r(3, 'n who', "{n} bars to go, and that gate will stand up straight. / {who} brought iron for the gate. That's how a thing gets mended."),
    /** Row 3, r3 3: broken. */
    gateBroken: r(3, '', "The Bridge Gate hangs by one hinge. I need iron bars, and I'm not proud. / One hinge, a beam and good luck. That's the gate. Bring me bars. / I walk past that gate with my eyes shut. Iron bars, {player}, if you can."),
    /** Row 3, r3 4: worn. */
    gateWorn: r(3, '', "The gate shuts, but it sings when it does, and it can't sing.* / Those hinges want iron. No shame in it. They work all day."),
    /** Row 4, r3 2: sound. */
    gateWhole: r(3, '', "Go and swing that gate. Hear that? Nothing. Best sound I make.* / The gate hangs true. I go and look at it when I'm cross."),
    /** Row 5, r4 1: always. */
    hour: r(4, '', "Listen. No, past the hammer. That's a good day, that is.* / Mind the sparks. They don't know you yet. / Stand where it's warm, {player}. Show me what you're wearing. / Iron's easy. It tells you when it's had enough. People, now. / Put it on the bench. We'll hear what it has to say. / Hands are black, so I'll nod. Good to see you."),
    /** Row 5, r4 2. */
    greyrun: r(4, '', 'Rain on the roof. The only hammering I never have to do.*'),
    /** Row 5, r4 3. */
    stillwhite: r(4, '', 'Best seat in town, this time of year. Mind the apron.'),
    /** Row 5, r4 4. */
    cinderwane: r(4, '', 'Kiln weather, and I work at a forge. Say something kind.'),
  },
  // Wilf and Tib
  gate_wardens: {
    /** B2, the tally 4: just paid. */
    tallyPaid: r(1, 'gold', "W: Tallied. {gold} gold. T: That's his pleased face. Look quickly."),
    /** Row 4, r1 4: you just gave tapers. */
    gaveTapers: r(1, '', "W: Much obliged for the light. T: That's him weeping, that is. / W: That'll burn a while. T: Walk home the long way. See."),
    /** Quests2: just claimed. */
    q_tibs_list_end: r(1, '', 'W: You can go, then. T: Tomorrow.'),
    /** Round the walls (data/questvale2.ts): on offer, just claimed. */
    q_slow_to_let_go_ask: r(1, '', "W: There's a cart at the gate. T: There's most of a cart at the gate.", true),
    q_slow_to_let_go_end: r(1, '', "W: South road's clear. T: Clearer. He's never seen it clear."),
    /** The first lands (data/questlands.ts): on offer, just claimed. */
    q_one_gold_down_ask: r(1, '', "W: Hold a moment, {player}. T: He has been doing sums. They came out badly.", true),
    q_one_gold_down_end: r(1, '', "W: That side is closed now. T: Barred, a chair too. The draught, he says."),
    q_next_boots_ask: r(1, '', "W: Lift that bag for me. T: One finger will do. That's the trouble.", true),
    q_next_boots_end: r(1, '', "W: That's a good bag. T: That's a heavy bag. It's better."),
    /** Quests2: step 1 is the last one done (the pike stews). */
    q_tibs_list_1: r(1, '', "W: Four. Sensible. T: He'd have said three.", true),
    /** Quests2: step 2 is the last one done (the parcel to the Redoubt). */
    q_tibs_list_2: r(1, '', "W: One well? I'd have built two. T: He would. He'd guard both.", true),
    /** Quests2: step 3 is the last one done (the twelve raiders). */
    q_tibs_list_3: r(1, '', "W: Twelve is a lot of men. T: He's impressed.", true),
    /** Quests2: step 4 is the last one done (the Banked Forge). */
    q_tibs_list_4: r(1, '', 'W: You did tell me. T: Still lit. I told you.', true),
    /** Quests2: step 5 is the last one done (the Ash Warlord). */
    q_tibs_list_5: r(1, '', 'W: Somebody did. T: Did, he says.', true),
    /** Quests2: step 6 is the last one done (the draughts or the hones). */
    q_tibs_list_6: r(1, '', 'W: For a dull watch? T: For mine.', true),
    /** Quests2: step 7 is the last one done (the notice). */
    q_tibs_list_7: r(1, '', "W: That is the job. T: That's his job.", true),
    /** Quests2: on offer. */
    q_tibs_list_ask: r(1, '', 'W: Tib has a thing to ask you. T: We both have. He told me to go first.', true),
    /** The three threads (data/questweb.ts): on offer, just claimed. */
    q_light_past_the_wall_ask: r(1, '', "W: Come and look at this map. T: At the top of it. Where it stops.", true),
    q_light_past_the_wall_end: r(1, '', "W: So that's two lamps. T: Ours, and theirs. He counted twice."),
    q_far_hand_ask: r(1, '', "W: That far light's blinking. T: It's not blinking. It's talking.", true),
    q_far_hand_end: r(1, '', "W: You left it on the rail? T: He went up to look. Somebody's wiped it."),
    q_three_lights_ask: r(1, '', "W: The card's full now. T: And the lamp's trimmed. I'm not climbing.", true),
    q_three_lights_end: r(1, '', "W: Three? I only count two. T: He's counted twice. He believes you."),
    /** Row 2, r1 2: you brought down the last named beast that fell. */
    mine: r(1, 'beast', "W: {player}. Who dropped {beast}. T: He's practised saying that."),
    /** Row 2, r1 1: your last pin here, on a later visit. */
    lastPin: r(1, 'beast dir', 'W: Still after {beast}? T: Same way as before. {dir}.', true),
    /** Row 1, r1 6: the first row is a beast more than 5 levels over the player. A warning, said plainly. */
    danger: r(1, 'beast', "W: {beast} is too strong for you yet. T: He's right. Stay away from it. / W: Not {beast}. Not yet. T: It would kill you. We mean that."),
    /** B2, the tally 3: one runs (qty: counted, n: to go). */
    tallyWay: r(1, 'qty n', "W: {qty} so far. {n} to go. T: He's only counting. He likes you."),
    /** B2, the tally 2: two wait. */
    tallyTwo: r(1, '', "W: Two tallies with your name on. T: No rush. They don't go off."),
    /** B2, the tally 1: one waits. */
    tallyNew: r(1, 'n mobs', 'W: {n} {mobs}, if you please. T: He says please now. I taught him.'),
    /** Row 1, r1 1: the first row is a beast that is up. */
    up: r(1, 'beast dir far', "W: {beast} is up, {dir} of here. T: {far}. Farther, running back. / W: {beast}. Walking about. T: Stalking about. It's different.* / W: I'd not go {dir} alone. T: He means {beast}. He won't say it.* / W: {beast} is out to the {dir}. T: {far}. Take bread."),
    /** Row 4, r1 5: your name is on the gate or the lamps. */
    mendMine: r(1, '', "W: You helped mend that. T: So lean on it. You've paid.", true),
    /** Beginners: no beast near their level. (Moss Slimes never strike first, and are all round the town.) */
    fair: r(1, '', "W: Moss Slimes, past the wall. T: They never start it. A good first fight. / W: Start with a Moss Slime. T: Slow, soft, and out in the grass."),
    /** Row 6, r2 5. */
    dusk: r(2, '', "W: I'll take the Bridge Gate tonight. T: He always does. Ask him why."),
    /** Quests2: done. */
    q_tibs_list_done: r(2, '', "W: What else is out there? T: Listen to him. He never used to ask. / W: Never mind the last line on that list. T: It's in his writing. I mind it daily."),
    /** The three threads (data/questweb.ts): done. */
    q_light_past_the_wall_done: r(2, '', "W: I look north now, last thing. T: He waves. He thinks I can't see. / W: Still two lights. T: Good night to them both."),
    q_slow_to_let_go_done: r(2, '', "W: That cart came by again. T: In the very middle of the road. / W: Nothing has hold of the carts now. T: Only the carters."),
    q_one_gold_down_done: r(2, '', "W: Both columns want watching. T: He asks all who come in by that road. By name. / W: One light last night. T: He said it twice. I think he was asking."),
    q_next_boots_done: r(2, '', "W: The bag's been out once. T: And come back. Flat. We were so proud. / W: Nobody signed for that bag. T: They buckled it up after. That'll do."),
    q_far_hand_done: r(2, '', "W: Somebody up there is tidy. T: He's wiped our rail twice since. In case. / W: I'd shake that hand. T: You'd salute it first."),
    q_three_lights_done: r(2, '', "W: I still count two. T: We wave at three. It's only polite. / W: Those tracks stopped. T: They didn't turn, though. We looked."),
    /** Row 1, b2 5: a named beast has fallen. */
    fallen: b(2, 'beast who', "W: {beast} fell to {who}. T: It's on the board. I spelled it right. / W: No more {beast}. T: For now, he means. Well done, {who}.* / W: {who} brought down {beast}. T: I'd have paid to watch."),
    /** Row 5, b2 1: the lamps turn whole (the gate's turn is Hilde's to tell). */
    lampsTurn: b(2, 'who', 'W: Lamps are all up. T: Thank {who}. In the light.'),
    /** Row 1, r3 2: a beast is due back. */
    due: r(3, 'beast', 'W: {beast} is due back. T: Any minute. Eat something. / W: Keep an ear out for {beast}. T: Both ears.'),
    /** Row 1, r3 4: a camp near the town is held. */
    camp: r(3, 'camp', "W: The {camp} is held again. T: Still. Not again. Take a friend.* / W: Somebody's sitting in the {camp}. T: Not the sort who share."),
    /** Row 1, r3 3: no named beast is up or due back. */
    clear: r(3, '', 'W: Nothing with a name out there. T: Plenty without one. Mind yourself. / W: A clean board. T: Enjoy it. We do.'),
    /** Row 3, r3 3: short of whole, a gift in the last ten minutes. */
    gateMending: r(3, 'n who', "W: Iron's coming in for the gate. T: {n} bars more, then supper. / W: {who} gave bars for the gate. T: He said thank you. Out loud."),
    /** Row 3, r3 1: broken. */
    gateBroken: r(3, '', "W: Gate's open. T: Gate's stuck. Open is luck.* / W: Mind the beam. T: The beam is the gate, for now."),
    /** Row 3, r3 2: worn. */
    gateWorn: r(3, '', 'W: Gate shuts. T: Eventually. With both of us on it.* / W: That hinge wants iron. T: It says so every time we shut it.'),
    /** Row 4, r3 2: short of whole, a gift in the last ten minutes. */
    lampsMending: r(3, 'n who', "W: {n} tapers to go. T: Then I'll see who's been waving. / W: {who} brought tapers. T: Say it louder. People should know."),
    /** Row 4, r3 1: worn (n: tapers to go). */
    lampsWorn: r(3, 'n', 'W: One lamp in three is dark. T: The dark bits are getting ideas. / W: We could do with tapers. T: We could do with {n}.'),
    /** Row 3, r3 4: sound. */
    gateWhole: r(3, '', 'W: Gate shuts. T: With one finger. He does it for fun. / W: Good gate, that. T: He says good night to it.'),
    /** Row 4, r3 3: sound. */
    lampsWhole: r(3, '', "W: Every lamp has its taper. T: Look at it. Go on, it's free. / W: Good light, now. T: I can read the board from here."),
    /** Row 6, b4 4: Night, once. */
    night: b(4, '', "W: Quiet night. T: You said it out loud. Now look. / W: Who goes there? T: Everyone, Wilf. It's a gate.* / W: One lantern between two. T: He holds it. I get the view."),
    /** Row 6, r4 1: always. */
    hour: r(4, '', "W: Boots. T: He means good day.* / W: Watch your step out there. T: And your back. And your pockets. / W: All well? T: It's a real question. He does ask them. / W: Which way are you headed? T: Don't say. He likes to guess. / W: You again, {player}. T: That's him being fond.* / W: Nothing to report. T: He's disappointed. Look at him."),
    /** Row 6, r4 2. */
    greyrun: r(4, '', "W: Drizzle. T: Under here it's only a rumour."),
    /** Row 6, r4 3. */
    stillwhite: r(4, '', 'W: Cold. T: My half of the lantern is warmer.'),
  },
  // Kit
  courier: {
    /** B2, parcels 2: just taken. */
    parcelTaken: r(1, 'dest', "Yours. {dest}. Don't shake it. Don't sit on it."),
    /** B2, parcels 3: its day ran out, since this page was loaded. */
    parcelBack: r(1, 'who', 'Back? Fine. No harm. {who} has the coin again.'),
    /** B2, parcels, second row 2: a parcel of yours reached Gullwick. */
    sawSea: r(1, '', 'Gullwick. You saw it. The sea. Loud? How loud?', true),
    /** Quests2: just claimed. */
    q_no_name_end: r(1, '', "Read it again. The bit about the water. Slower. Good. I've got it by heart now."),
    /** The three threads (data/questweb.ts): on offer, just claimed. */
    q_feathers_opinion_ask: r(1, '', "Got a tale. Not mine. A carter's. Got a minute? It's short. Most of it.", true),
    q_feathers_opinion_end: r(1, '', "North. Over the trees. You're sure? What's north, {player}? Nobody ever says."),
    q_cold_note_ask: r(1, '', "Letter. For you. No name. I had it read to me. Now I can't sleep. Go on. Look.", true),
    q_cold_note_end: r(1, '', "It rang back? Again. Tell it again. Slower. What did it sound like, {player}?"),
    /** Quests2: on offer. */
    q_no_name_ask: r(1, '', "Got a minute? Got a letter. Not yours. Not anybody's. That's the trouble.", true),
    /** B2, parcels, second row 1: a parcel of yours was delivered. */
    wentTo: r(1, 'dest', "{dest}. You went. All the way? What's it like? Quick.", true),
    /** Row 2, r1 2: you now carry the good you pinned. */
    have: r(1, 'mat', "You've got {mat}. So the road was right. What was it like?", true),
    /** Row 2, r1 1: your last pin here, on a later visit. */
    lastPin: r(1, 'mat dir', "Still after {mat}? The road hasn't moved. {dir}. / You're still here. The {mat} is still {dir}. One of you should move.", true),
    /** Row 1, r1 5: the first row is what the current goal needs, on a ground of level 1. */
    goal: r(1, 'mat dir far', "{mat} first? Good start. That's {dir} of here. {far}. / Everybody starts with {mat}. It's {dir} of here. Stay near the gate."),
    /** B2, parcels 4: three taken today, none in hand. */
    parcelsDone: r(1, '', 'Three. Done. Enough. Feet up.'),
    /** B2, parcels 1: one waits that you may take. */
    parcel: r(1, 'dest gold who', "Parcel. {dest}. {gold} gold. Clean hands? / {who} wants this in {dest}, and pays {gold}. I'd go myself. I can't."),
    /** Row 1, r1 1: the first row is a ground of your level. */
    found: r(1, 'mat dir far', "{mat}? {dir}. {far}. Go.* / For {mat}, go {dir}, and stay on the road. The short way isn't. / {mat} is {dir} of here. {far}. I'd run it for you, but look at me. / You want {mat}. That's {dir}, by the road. Tell me what it's like. / Easy one. {dir} for {mat}. The road does most of the work. / {mat}. {dir}. By road. Simple. Next.*"),
    /** Row 1, r1 2: its nearest ground is more than 5 levels over you. */
    hard: r(1, 'mat dir', "{mat}. {dir}. Teeth, though. Big ones. Take a friend.* / There's {mat} to the {dir}, but it's rough ground for you yet."),
    /** Row 1, r1 3: what you lack most grows on no open ground. */
    nowhere: r(1, 'mat', '{mat}? Nowhere. Nowhere you can walk. Try the Trading Post.* / Nobody can walk to {mat} just now. Try the Trading Post.'),
    /** Row 1, r1 4: you lack nothing. */
    nothing: r(1, '', "You don't need a thing. Strange. Go somewhere anyway."),
    /** The three threads (data/questweb.ts): done. */
    q_feathers_opinion_done: r(2, '', "Asked the next carter. Same tale. Same hush at the end. That makes two. And you.* / Your feather went north. I lean that way now. Have you noticed?"),
    q_cold_note_done: r(2, '', "Asked every carter. Nobody lives up there. Nobody. So who rang?* / Found a bell. Rang it north. Got a dog. Not the same, {player}."),
    /** Quests2: done. */
    q_no_name_done: r(2, '', "You can't see the water from the stable roof. I've checked. Twice. Taller roof, maybe.* / That letter's in my satchel. It's the only one I'm in no hurry to hand over."),
    /** Row 3, r2 4: you have pinned from the board's slate. */
    slate: r(2, '', 'The board says the same as me. I said it. Somebody else wrote it.'),
    /** Row 2, r4 3: always. */
    hour: r(4, '', "Lost? Ask. Not lost? Ask anyway.* / I know every road out of here. Somebody told me each one. / You've got road on your boots, {player}. Which one? / Can't stop. Well, I can. What are you after? / Quick one or a long one? / If you go far, look at it properly. Then come and tell me."),
    /** Row 3, r4 1. */
    dusk: r(4, '', "Supper. First in. Always. Where to?* / I'm off to be first at the Hearth. Ask me on the way."),
    /** Row 3, r4 2. */
    greyrun: r(4, '', 'Wet. Good. Empty streets. Where to?* / Puddles tell you where a road dips. Nobody believes me.'),
    /** Row 3, r4 3. */
    stillwhite: r(4, '', "Cold road's a quick road. Nobody stops to talk."),
  },
  // Ressa
  innkeeper: {
    /** Round the walls (data/questvale.ts): on offer, just claimed. */
    q_nobodys_supper_ask: r(1, '', "How are your manners, {player}? I've a place to send you where nobody's looking.", true),
    q_nobodys_supper_end: r(1, '', "Sit, love. I'm not cross. I only want to get this down before I lose it."),
    /** B2, the supper, r1: you gave, and came to eat it. */
    came: r(1, '', 'You put in, and you came to eat it. That bowl will last you longer.*'),
    /** Row 2, r1 1: you just put something in. */
    gave: r(1, 'qty mat', "{qty} {mat} from {player}. That's your name on the slate. / That's supper for somebody. The slate will say whose it was. / In it goes. I'll not say it needed it. It needed it."),
    /** Row 2, r1 2: you just ate. */
    ate: r(1, '', "All gone? Good. That'll hold you a while. Off with you.* / Clean bowl. That's all the thanks a pot wants."),
    /** Row 1, r1 4: just now: another took the last bowl. */
    lastBowl: r(1, '', 'Somebody beat you to the last bowl. Fill it up and be first.*'),
    /** Quests2: just answered, and right: "The one who was here." */
    q_twenty_three_yes: r(1, '', "That's all any of us know. Put the cup down there, love. Mind the crust."),
    /** Quests2: just claimed. */
    q_twenty_three_end: r(1, '', 'Take this hook home, {player}. Put your own cup on it. Then come back here and eat.'),
    /** The three threads (data/questweb.ts): on offer, just claimed. */
    q_pot_with_a_lid_ask: r(1, '', "There's clay on your sleeves, {player}. Good. Don't you dare wash it off yet.", true),
    q_pot_with_a_lid_end: r(1, '', 'Four pots, four lids. Now sit down, {player}, and let somebody feed you for once.'),
    /** Quests2: on offer. */
    q_twenty_three_ask: r(1, '', "Sit down, {player}. No, properly. This one isn't about soup.", true),
    /** Row 2, r1 3: you have had today's. */
    had: r(1, '', "You've had yours today. One each. I count, you know.* / One bowl a day, love. It's the rule, and it's mine."),
    /** Beginners: at the goal of the first meal, with fish for it. */
    catch: r(1, '', "Is that fish, love? My fire's lit. Cook it at the Hearth here, and eat it warm."),
    /** Beginners: no bowl in the pot, and nothing to put in. */
    emptyNew: r(1, '', "Pot's bare, love, but the fire's lit. Bring a catch, and cook it at the Hearth here."),
    /** Row 1, r1 3: no bowl in the pot. */
    empty: r(1, '', "Pot's bare, love. Fish, roots, anything honest. In it goes.* / Nothing in there but the spoon. We start again."),
    /** Row 1, r1 2: under five bowls. */
    low: r(1, '', "It's getting low, love. If you've a fish to spare, I've a pot."),
    /** Row 1, r1 1: a bowl for you (n: bowls). */
    bowls: r(1, 'n', "{n} bowls in the pot, {player}, and one's yours. Sit, then talk.* / There's a bowl for you. It isn't fancy, but it's been thinking all day. / Pot's warm. Take a bowl while there's a spoon to go with it. / You've the look of somebody who walked past breakfast. Bowl.* / {n} bowls left, and not a bad one among them. / Good timing, {player}. Or a good nose. Bowls are there."),
    /** Row 2, r1 4: your last gift here, on a later visit. */
    lastGift: r(1, 'mat', "Your {mat} went in last time. The pot was better for it. I told the spoon. / I know you. You're the one with the {mat}. Come in, come in.", true),
    /** B2, the supper 1: two names. */
    table: b(2, 'who who2', "{who} and {who2}. That's whose supper this is. Eat up. / Thank {who}, and thank {who2}. They're pretending not to hear. / {who} gave, and so did {who2}. That's how a table gets long."),
    /** B2, the supper 2: one name. */
    one: b(2, 'who', "This one's {who}'s doing. Lift your cups."),
    /** B2, the supper 3: 20 bowls or more. */
    full: b(2, '', "Every lamp lit and every bench full. Budge up, there's always one more."),
    /** B2, the supper 4: 5 to 19. */
    half: b(2, '', "Half a pot, and good company. That's most of a supper already."),
    /** B2, the supper 5: under five. */
    small: b(2, '', 'A small supper tonight. Small ones are easier to talk over.'),
    /** Row 4, r2 5: Night. */
    chair: r(2, '', "Sit anywhere. Not there. Anywhere else, love, there's plenty."),
    /** The three threads (data/questweb.ts): done. */
    q_pot_with_a_lid_done: r(2, '', "Your lids hold, {player}. I lift one and the steam says thank you.* / That cracked pot has a flower in it now. It suits it. Sit, sit."),
    /** Quests2: done. */
    q_twenty_three_done: r(2, '', "I lay that place last thing every night, love. It's no trouble. A cup's a cup. / You came in at dead of night with a pie, {player}. Are you sleeping at all?*"),
    q_nobodys_supper_done: r(2, '', "I make it your way on cold days, {player}. I've told them it's my way. / A seed back for every pull, love. That's all the rent those rows ever asked."),
    /** Row 2, b2 5: somebody gave. */
    gift: b(2, 'who mat', "That's {who}'s {mat} in the pot. Say thank you when you see them.* / {who} put in {mat}. Good manners make good soup. / {mat}, from {who}. That's on the slate, so nobody argue."),
    /** Row 3, b2 4: an adventurer fell to a real blow. */
    fall: b(2, 'who mob', '{who} met the wrong {mob}, and lost. Big bowl, please. No questions.'),
    /** Row 3, r3 1: you are under half your health. */
    hurt: r(3, '', 'Sit down before you fall down, {player}. Eat first. Explain after.* / You look like the road won. Come in out of it.'),
    /** Row 3, b3 2: eight people or more at the Hearth. */
    crowd: b(3, 'n', "That's {n} of you at my tables. Cups come back to me, not to the floor.* / {n} in, and room for more. I like a loud house."),
    /** Row 3, b3 3: a raw fish nobody sells. */
    noFish: b(3, 'mat', "No {mat} at the Trading Post. It'll be roots, then. Roots never let me down."),
    /** Row 3, r4 5: always. */
    hour: r(4, '', "Have you eaten? Don't tell me later. Tell me now.* / There you are. Wipe your feet and tell me one good thing. / The fire's in a good mood today. Go and agree with it. / You're thinner, or your bag's bigger. Which? / Come in, come in. Nobody pays for sitting. / Sit a while. Nothing out there spoils as fast as soup."),
    /** Row 4, r4 1. */
    dawn: r(4, '', "Early, aren't you. So is the kettle."),
    /** Row 4, r4 2. */
    night: r(4, '', "Late, {player}. The pot doesn't mind, and neither do I."),
    /** Row 4, r4 3. */
    greyrun: r(4, '', 'Wet things by the door. The drizzle stays outside.*'),
    /** Row 4, r4 4. */
    stillwhite: r(4, '', "There's frost on your collar. The fire's that way."),
  },
  // Pell (slice B2). Not typed, for want of what makes them true: a guild founded (no news tells it), Kit's letter.
  registrar: {
    /** r1 1: all right. */
    all: r(1, '', 'All of it. The place is not in this room, so why are you?'),
    /** r1 1: some right (n: two or more). */
    some: r(1, 'n', '{n} are right, {player}. Note: I shall not say which.* / {n} are sound. That is all I am permitted to say, and I do the permitting.'),
    /** r1 2: one. */
    one: r(1, '', 'One is right. You looked pleased at the wrong moment.'),
    /** r1 3: none. */
    none: r(1, '', 'None of it, {player}. Boldly done, all the same.'),
    /** Quests2: just claimed. */
    q_three_answers_end: r(1, '', 'Take the fourth rubbing, {player}. One name on it I shall not spell. Note: do not ask.'),
    /** Quests2: on offer. */
    q_three_answers_ask: r(1, '', 'I have the question at last, {player}. Note: only the question. One must not be greedy.', true),
    /** r1 5: you wear a title. */
    title: r(1, 'title', '{player}, called {title}. Entered. The ink is good for a century.', true),
    /** r1 4: a beginner, without the Questbook. */
    closed: r(1, '', 'No riddle is yours to weigh yet, {player}. Bring me one when you carry a Questbook.'),
    /** r1 4: no riddle runs. */
    noRiddle: r(1, '', 'You carry no riddle. The board keeps one a week. Read it slowly.'),
    /** r1 2: the day's first. */
    free: r(1, '', "The day's first weighing is free. Spend it on a doubt, not on a hope."),
    /** r1 3: the next has a price. */
    price: r(1, 'qty mat', '{qty} {mat} for another. Note: it is for the ink. Note: it is not.*'),
    /** r2 5: the Greyrun. */
    greyrun: r(2, '', 'Drizzle darkens the old stones. Note: only the old ones. Go and look.*'),
    /** Quests2: done. */
    q_three_answers_done: r(2, '', 'Every rubbing in the Hall now says TOP at the top. Note: it was thirty years, {player}.* / Your answer is entered, {player}. I left the line beneath it blank. It seemed polite.'),
    /** b2 1: the week's riddle was answered. */
    weekDone: b(2, '', "The board's riddle is answered. Note: not by me. Nobody enquired.*"),
    /** r4 3: always. */
    hour: r(4, '', 'The Hall is open. I am merely available. / You may look at anything, {player}. With the eyes. / I have read every book in here, {player}. I disagree with most of them. / Old letters on a stone, {player}? Read them aloud. Somebody ought to. / Quiet, please. Note: not you, {player}. The door.* / Questions are welcome, {player}. Answers are filed.'),
    /** r4 4. */
    dusk: r(4, '', "Supper. I dine alone. It isn't unfriendly. Note: it is filing.*"),
  },
} as const satisfies Record<SeatId, Record<string, Bank>>;

/** A seat's triggers. */
export type Trigger<S extends SeatId> = keyof (typeof LINES)[S] & string;
/** What a seat's answer says is true: only its own triggers. */
export type FactsOf<S extends SeatId> = { [K in Trigger<S>]?: Slots };

/** What a mark says of itself, on its hover, and the realm's line when it turns (voice.md "The three marks"). `{names}`: three at most. */
export interface MarkLines {
  /** Absent where a mark is never broken. */
  broken?: string;
  worn: string;
  mending: string;
  sound: string;
  turnsWhole: string;
  turnsWorn: string;
}
export const MARK_LINES: Readonly<Partial<Record<MarkId, MarkLines>>> = {
  gate: {
    broken: 'One hinge, one beam, and a rut where it drags.',
    worn: 'Both hinges hold. The rust shows.',
    mending: 'New iron on old wood, still bright.',
    sound: 'Mended with iron from {names}.',
    turnsWhole: 'The Bridge Gate hangs straight again. The iron came from {names}.',
    turnsWorn: 'The Bridge Gate has begun to rust. Hilde has noticed.',
  },
  awnings: {
    worn: 'Patches on patches. The sky looks in.',
    mending: 'New hide, not yet faded to match.',
    sound: 'Whole cloth, from {names}.',
    turnsWhole: "The Cartmarket's awnings are whole. The hides came from {names}.",
    turnsWorn: "The Cartmarket's awnings have begun to fade.",
  },
  lamps: {
    worn: 'Swept and empty. One in three is dark.',
    mending: 'A fresh taper, waiting for the dusk.',
    sound: 'Lit by {names}.',
    turnsWhole: 'Every street lamp in Brindlehollow has its taper, thanks to {names}.',
    turnsWorn: 'One lamp in three is dark again in Brindlehollow.',
  },
};
