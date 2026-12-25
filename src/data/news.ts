/**
 * "While you were away": the teaser notes a returning player reads once after an update (src/ui/news.ts).
 *
 * The owner plays this game as a mystery: these lines are the only window into development they want, so every
 * line is a TEASER, never an explanation. Rules for each release (add the entry at the top, newest first):
 * - 0 to 2 lines, English, in the realm's own voice (calm, a little mysterious, warm), at most 90 characters each.
 * - Hint at the KIND of change (something new, steadier, quieter, livelier, fixed) and its AREA (the croft, the
 *   market, the wilds, the sound, the view, saving), never at mechanics, numbers, names of new things or how
 *   they work. "Something new has taken root around the croft." is right; "Hens now drop feathers" is not.
 * - Fixes are reassuring, not technical ("Fewer hiccups when saving long journeys."). Pure tech or server releases
 *   share the generic line below, or have no entry at all.
 * - Write `v: 'vNEXT'` on a branch; the release replaces it with the version, like in docs/DEVLOG.md (a test
 *   checks the order, the cap and that no entry is newer than package.json).
 */
export interface NewsEntry {
  /** The release, 'x.y.z' (or 'vNEXT' at the top before the release names it). */
  v: string;
  lines: string[];
}

/** For releases that only change things behind the scenes. */
export const NEWS_QUIET = 'Quiet work behind the scenes, for things to come.';

/** Newest first. */
export const NEWS: NewsEntry[] = [
  { v: '0.259.0', lines: ['The wilds give up more than they used to, and someone will want all of it.'] },
  { v: '0.258.0', lines: ['The book you carry has been bound anew, and is far easier to find your way in.'] },
  { v: '0.257.1', lines: ["The realm's papers, slates and signs have been tidied; they read more easily."] },
  { v: '0.257.0', lines: ['For seasoned hands, the town keeps a stranger sort of errand.'] },
  { v: '0.256.0', lines: ['Some favours round the walls run longer than an afternoon.'] },
  { v: '0.255.1', lines: ['Evenings are worth stopping for, out where no lamp is lit.'] },
  { v: '0.255.0', lines: ['The town has more to ask of a newcomer, and remembers who helped.'] },
  { v: '0.254.1', lines: ['Honest work has a sound to it now.'] },
  { v: '0.254.0', lines: ['The land has softer edges now, and in places a harder spine.'] },
  { v: '0.253.0', lines: ['Things worth a name now look worth one.'] },
  { v: '0.252.0', lines: ['Off a road few take, there is a quiet stretch of water.'] },
  { v: '0.251.0', lines: ['The book you were left introduces itself properly now.', 'Reaching for a thing on the ground goes where you meant it to.'] },
  { v: '0.250.0', lines: ['A fight looks more like one, and the moon does its part.'] },
  { v: '0.249.0', lines: ['The march has more to look at, by day and at your feet.', 'What you carry has a face of its own now.'] },
  { v: '0.248.0', lines: ['The wilds leave stranger things behind than they used to.', 'Somebody, somewhere, wants every one of them.'] },
  { v: '0.247.0', lines: ['Someone has left you a book. Most of its pages are still shut.', 'What a beast carries, you will know by having it.'] },
  { v: '0.246.0', lines: ['Counters and bags are tidier, and easier on a small screen.'] },
  { v: '0.245.0', lines: ['The benches in town have been put in better order.', 'What is truly great no longer troubles to hide.'] },
  { v: '0.244.0', lines: ['People have more to say to each other, and more of it is about what just happened.', 'The people of the town no longer only stand about: look at their hands.'] },
  { v: '0.243.0', lines: ['Those who rest in town have found something to do with their hands.'] },
  { v: '0.242.0', lines: ['There is more in the water than you thought, and more ways to cook it.', 'Dorcas has a longer favour to ask of anyone with clay under their nails.'] },
  { v: '0.241.0', lines: ['The road can be heard coming.'] },
  { v: '0.240.0', lines: ['Someone has marked where the woods stop being kind.'] },
  { v: '0.238.0', lines: ['Two long stories in the Questbook can be brought to their end.'] },
  { v: '0.237.0', lines: ['The realm explains itself a little at a time now.', 'Friends and foes are easier to tell apart, even after dark.'] },
  { v: '0.236.0', lines: ['On the shared realm, you need not walk alone.'] },
  { v: '0.235.0', lines: ['Two of the townspeople have more on their minds than they let on.', 'The Questbook says what it is waiting for.'] },
  { v: '0.234.0', lines: ['An old fire has been lit again in town, and someone will teach you to read it.', 'The woods and waters let you choose a little more.'] },
  { v: '0.233.0', lines: ['People wear what they own, and it shows.', 'Some creatures look more like themselves.'] },
  { v: '0.232.0', lines: ['The first steps in the realm are clearer, and shorter.', 'Trees are easier to reach for.'] },
  { v: '0.231.0', lines: ['Close your eyes near a fight: you may know what is in it.'] },
  { v: '0.230.0', lines: ['New riddles are on their way to the board, for those who have seen a little.', 'Deep places are not as dry as they were.'] },
  { v: '0.229.0', lines: ['Not every beast carries the same things any more. Your notes will tell.'] },
  { v: '0.228.1', lines: ['Long journeys pack lighter, and what you win stays won.'] },
  { v: '0.228.0', lines: ['The longest errands have learned a few new turns.', 'What is built out there looks more like itself now.'] },
  { v: '0.227.0', lines: ['There is more beyond the gates than pines. Someone out there is waiting for company.'] },
  { v: '0.226.0', lines: ['Word of the realm has spread: more travellers are on the road every day.', 'Keep an eye on what falls: you are taking notes now.'] },
  { v: '0.225.0', lines: ['What is built together out there has begun to give something back.'] },
  { v: '0.224.0', lines: ['Everyone moves with a little more life, and has a little more to say.', 'The gates of the realm open faster.'] },
  { v: '0.223.0', lines: ['What slipped past you once may yet find its way back.', 'The screen explains itself a little better when the realm stirs.'] },
  { v: '0.222.0', lines: ['On the server, danger now shows itself on the ground before it lands.', 'Travellers speak of new shapes in the far marsh and the ash.'] },
  { v: '0.221.1', lines: [NEWS_QUIET] },
  { v: '0.221.0', lines: ['The country beyond the walls has found its voice. Some of it is a warning.'] },
  { v: '0.220.0', lines: ['The town board has started looking farther north.', 'Evenings are gentler in the cold country.'] },
  { v: '0.218.0', lines: ['The town keeps its evenings now. Be there when the light goes.', 'Ask around: more than one of them could use a hand.'] },
  { v: '0.217.0', lines: ['Stand still in the square a moment, and listen.'] },
  { v: '0.216.0', lines: ['The town has a few new faces. Some of them have been expecting you.', 'What many hands share, many hands look after.'] },
  { v: '0.215.0', lines: ['The town where every road begins has grown up. Take the long way round.', 'Lost among the new streets? Look for the post in the square.'] },
  { v: '0.214.4', lines: ['The book no longer forgets a far errand when you wander off.'] },
  { v: '0.214.3', lines: ['The road runs smoother, and everyone on it walks a little lighter.'] },
  { v: '0.214.2', lines: ['The view breathes easier when you step back to take it all in.'] },
  { v: '0.214.0', lines: ['Goods from far below have started changing hands in the market.', 'Coming home, you hear a little more of what you missed.'] },
  { v: '0.212.0', lines: ['Something in the wet country rewards those who can wait.', 'Small notices keep out of the way, and the screen remembers what you like to watch.'] },
  { v: '0.210.0', lines: ['Old stories in the realm have found their next page.', 'The book and the other windows read more cleanly as you scroll.'] },
  { v: '0.209.0', lines: ['There is a fresh reason to look at the board now and then.', 'The realm has a longer memory than it lets on.'] },
  { v: '0.208.0', lines: ['New quests are out there, for those who read their clues closely.', 'Adventurers have started talking about the quests you take on.'] },
  { v: '0.207.4', lines: ['The shores and the ice have lost their straight edges.', 'Some answers now ring a little truer.'] },
  { v: '0.207.1', lines: ['A handful of quest snags have been smoothed out.'] },
  { v: '0.207.0', lines: ['Something tucked among the lore pages has begun to hum.'] },
  { v: '0.205.0', lines: ['Something new from the depths has found its way to the croft.'] },
  { v: '0.204.0', lines: ['Adventurers go a little further to finish what they set out to make.'] },
  { v: '0.203.0', lines: ['The waters of that far land are less still than they looked.'] },
  { v: '0.202.1', lines: ['Small finds along the way have a sound of their own now.'] },
  { v: '0.202.0', lines: ['Far off, in lands not yet open, something patient has settled by the water.'] },
  { v: '0.201.0', lines: ['Listen in town: folk have started talking about what they carry home.'] },
  { v: '0.200.2', lines: ['The book of errands has found a small voice of its own.'] },
  { v: '0.200.1', lines: ['Old journeys with a few torn pages open a little more safely now.'] },
  { v: '0.200.0', lines: ['The town board seems willing to wait a little for those who come home.'] },
  { v: '0.199.2', lines: ['The skills page answers a touch a little more warmly now.'] },
  { v: '0.199.0', lines: ['Something new is pinned up in town, and you are not the only one reading it.'] },
  { v: '0.198.1', lines: ['Travellers say the land looks softer at its edges lately.'] },
  { v: '0.197.1', lines: ['A few small things read a little clearer now, on a phone too.'] },
  { v: '0.195.0', lines: ['A puzzle now changes with the weeks, and the seasons ask for small things.', 'Your book is a little better at pointing the way.'] },
  { v: '0.194.0', lines: ['The book has more pages now. Some only make sense at night.'] },
  { v: '0.193.0', lines: ['Finished quests now leave something behind for those who look.'] },
  { v: '0.191.0', lines: ['Somewhere in town, a book has started keeping track of you.', 'Some things the realm asks for are written plainly. Others you will have to read twice.'] },
  { v: '0.185.0', lines: ['The chat now steps aside when the realm is quiet, and taps back in when someone calls.'] },
  { v: '0.184.0', lines: ['A crowded market square is easier on the eyes, and on your machine.'] },
  { v: '0.183.0', lines: ['The town shopkeeper has grown wary of anyone emptying a whole cart at once.'] },
  { v: '0.182.0', lines: ['Adventurers have more to brag about, and your companions more to say.'] },
  { v: '0.181.0', lines: ['Something sweet hums in the woods not far from town.'] },
  { v: '0.180.0', lines: ['Some beasts of a land still to come got a sharper look.'] },
  { v: '0.179.0', lines: ['Something new stirs in the woods of a land still to come.'] },
  { v: '0.178.0', lines: ['The people around you have more to say about what you do.'] },
  { v: '0.177.0', lines: ['Your skills are a little easier to read at a glance.'] },
  { v: '0.176.0', lines: ['When great things fall out in the wilds, the town remembers what it needs.'] },
  { v: '0.175.0', lines: ['Some adventurers have started giving back to the town.'] },
  { v: '0.174.0', lines: ['Look up again when the cold sets in.'] },
  { v: '0.173.0', lines: ['New places now tell you what they are for, and talk of far places points the way.'] },
  { v: '0.172.0', lines: ['Playing on a phone? The screen breathes a little easier.'] },
  { v: '0.171.0', lines: ['Look up when the wet season comes.'] },
  { v: '0.170.0', lines: ['The forge, the tannery and the yard have something new for the road.'] },
  { v: '0.169.0', lines: ['Fortune is kinder to those who travel in good company.'] },
  { v: '0.168.0', lines: ['The workbench has learned a new trick for those starting out.'] },
  { v: '0.167.0', lines: ['Listen when the weather turns, and when the evening settles in.', 'A clearer view of the realm when you step back.'] },
  { v: '0.166.0', lines: ['Folk around the realm have started asking for a hand.'] },
  { v: '0.165.1', lines: ['Item details keep out of your way near the edge of the screen.'] },
  { v: '0.165.0', lines: ['Companions who join you now keep your pace, wherever the day takes you.'] },
  { v: '0.163.0', lines: ['Talk in the realm flows more freely, and sometimes it turns into a conversation.'] },
  { v: '0.162.0', lines: ['The roads and the square have more to say.', 'Company in the wilds is easier to find, and to keep.'] },
  { v: '0.161.0', lines: ['Returning travellers now hear a word of what changed while they were away.'] },
  { v: '0.160.3', lines: [NEWS_QUIET] },
  { v: '0.160.2', lines: ['The far view holds steadier when you step back to take it all in.'] },
  { v: '0.160.1', lines: ['The realm carries its long memory more lightly.'] },
  { v: '0.160.0', lines: ['Something new has taken root around the croft.', 'A homestead can grow grander, in more ways than one.'] },
  { v: '0.159.2', lines: ['Listen closely: the realm has found more of its voice.'] },
  { v: '0.159.1', lines: ['Fewer hiccups when saving the longest journeys.'] },
  { v: '0.159.0', lines: ['The folk who pass your gate have picked up a few new habits.'] },
];
