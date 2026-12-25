// What the three people outside the walls say (docs/design/first-lands.md §3; the voice: docs/design/town/voice.md §4). Data
// only, in the residents' form (townlines.ts): who says what, when it is true, which slots it needs. Which triggers are
// true: src/game/townanswers/wayside.ts. Every fact below must be true at that moment; a trigger nobody can prove is left
// out of the facts, and its lines are never said.
import type { Bank } from './townlines';
import type { WaysideId } from './waysiders';

const r = (rung: Bank['rung'], slots: string, says: string, once?: true): Bank => ({ kind: 'r', rung, slots, says, ...(once && { once }) });
const b = (rung: Bank['rung'], slots: string, says: string): Bank => ({ kind: 'b', rung, slots, says });

/**
 * By person, then by trigger; order, rungs, ` / ` and `*` as in townlines.ts LINES. The habits: Hessa weighs all things in
 * loads, Marten lets the water decide, Dunstan names the part of him that learned it.
 *
 * - `first_<goal>`: the first word, a bubble only that player's page shows, once, while `<goal>` is their current goal: one
 *   for each of `WAYSIDERS[id].goals`. One sentence, a true thing that makes the goal easier, never an order.
 * - `hour`, `dawn`, `dusk`, `night` and the seasons' ids: townanswers/common.ts `hourFacts`.
 * - `<quest>_ask`, `_<n>` (it runs, step n the last one done), `_end`, `_done`: as `questFacts` builds them.
 * - Slots as townlines.ts `Slots`. Beside `{qty}`, the good is `{mat}`.
 */
export const WAYSIDE_LINES = {
  // Hessa Loy. Which one?
  cutter: {
    /** Round the walls (data/questvale.ts): on offer, just claimed. */
    q_shoulder_high_ask: r(1, '', "Stand by that post, {player}. No, straight. I'm only seeing how high you come.", true),
    q_shoulder_high_end: r(1, '', "It fits. Thank you, {player}. I'll wear it on the side that faces the trees."),
    first_chop: b(1, '', 'A pine runs out after a handful of logs, so it pays to start where two stand close together.'),
    first_plank: b(1, '', "Every plank eats two logs, so six on your back is one walk to the Workbench and not two."),
    first_slime: b(1, '', "Slimes keep straight south, and Dunstan, past Bridge Gate, shows how not to be hit by the rest."),
    /** Just claimed. */
    q_cold_morning_end: r(1, '', "I cut any pine but the one nearest the gate. You go ahead, {player}. It's only me."),
    /** On offer. */
    q_cold_morning_ask: r(1, '', "You've a good back, {player}, and I've been looking at it. Kindly.", true),
    /** At the goal `plank`, with the logs for it (qty: Pine Logs carried, 6 or more). */
    enough: r(1, 'qty mat', "Enough for your planks, {qty} {mat}. The Workbench is south-east of the well."),
    /** The fullest pine near (dir: `compass`; n: the logs left in it). */
    pine: r(1, 'dir n', "That one to the {dir} is ripe. {n} logs in it, or I'm no cutter. / Go {dir} a little. There's a pine with wood in it, and nobody's name on it. / The {dir} one. I'd have it myself if I had a second back.*"),
    /** No pine with a log left near. */
    bare: r(1, '', "Stumps, all of them. They fill again while you stand and talk, so talk. / Nothing ripe just here. A pine is never long about it."),
    /** Goal `plank` done, said once. */
    planked: r(2, '', "So you've sawn your own planks. Now you'll look at every table and count.", true),
    /** Logging 10 or more, said once. */
    practised: r(2, '', "Your feet are right now, {player}. The tree can tell, and so can I.", true),
    /** Done. */
    q_cold_morning_done: r(2, '', "Ressa's bench has all its legs. I sat on it to be sure. / Twenty doors, and one of them asked who carried the wood. I said you, {player}."),
    q_shoulder_high_done: r(2, '', "Fits me nicely, that rub, when I lean there. The top line's still over my head. / Out there I sing a bit louder now, that's all. Kind songs."),
    /** Always: the sign at Kindling Gate. */
    sign: r(2, '', "What you carry is yours, says Kindling Gate. I read that sign and bought a frame.*"),
    /** The gauge's boon runs. */
    light: r(3, '', "Look at you, walking like you left the house without your coat. That's the Gauge."),
    /** Ten Pine Logs or more, and the gauge not yet used today. */
    load: r(3, 'qty mat', "{qty} {mat} is a load. The Back-Load Gauge takes ten, and your legs get the change.* / Past Kindling Gate there's a gauge for a load like that. It pays in easy walking."),
    /** Four Pine Logs or more (n: the planks they make, two logs each). */
    planks: r(3, 'n', "Sawn, those would be {n} planks. Unsawn, they're only firewood, and I say that with love."),
    /** No log in the bags. */
    empty: r(3, '', "An empty back is a fine thing. I give it until the first tree."),
    hour: r(4, '', "Mind the chips, {player}. They go where they like. / Pine's a kind wood. It splits where you ask, and it forgives you. / Half a load, two loads, it's the setting down that hurts.* / Good day. I'd wave, but I'm holding the hatchet. / There's a warm room at the end of every one of these. / If you hear a crack, look up first and be brave after."),
    dawn: r(4, '', "First light. You can hear all the doors in town wanting wood."),
    dusk: r(4, '', "Chimneys are starting. I like to stand here and count the ones I fed."),
    night: r(4, '', "It's the lantern that's heavy. The dark weighs nothing.* / Oh, it's you, {player}. Trees don't cough, so I knew it was somebody."),
    sapwake: r(4, '', "Sap's up. More wood in every pine, and all of it sticks to you."),
    cinderwane: r(4, '', "Kiln weather, and still they want firewood. People like to be ready."),
    greyrun: r(4, '', "Wet bark, wet sleeves. The drizzle gets a ride home for nothing."),
    stillwhite: r(4, '', "Frost makes it split clean. It's the one good word I have for frost."),
  },
  // Marten Withy. What does the water give?
  weirkeeper: {
    first_fish: b(1, '', "A rested shoal holds five fish at the least, so whoever stays put goes home with supper."),
    first_cook: b(1, '', "My fire does one minnow at a time, but Ressa's Hearth, south-west of the well, does a bagful."),
    /** Just claimed. */
    q_button_short_end: r(1, '', "Wilf's, then. Five sewn on, and one loop left empty. He isn't a careless man, {player}."),
    /** On offer. */
    q_button_short_ask: r(1, '', "Here, {player}. The water's brought me something, and it isn't a fish.", true),
    /** It runs: the button on the Lookout is found. */
    q_button_short_1: r(1, '', "So it went up for the view. That button's seen more of the Vale than I have.", true),
    /** It runs: the one on the cairn too. */
    q_button_short_2: r(1, '', "Left on the cairn, was it? Good manners, for a button.", true),
    /** It runs: all four are found, and the coat is not. */
    q_button_short_3: r(1, '', "Four buttons and no coat. Ask about, {player}. Somebody's standing in a draught.", true),
    /** Just claimed. */
    q_what_weir_keeps_end: r(1, '', "Found my old stone, {player}. Up on the bank, set down neatly. Stones don't do that."),
    /** On offer. */
    q_what_weir_keeps_ask: r(1, '', "You've the hands for a stone, {player}, and I've the gap for one.", true),
    /** He just swapped a grilled minnow for your raw one. */
    swapped: r(1, '', "There. Now you know why people cook. / Eat it while it's hot. The next one's for you to do."),
    /** Your basket holds fish. */
    weirFull: r(1, '', "Hear that thumping in the weir? That's yours, {player}. I only listened to it. / Full basket. The water kept its side of it.*"),
    /** You carry a Raw Minnow, and today's swap is not made. */
    swap: r(1, '', "Is that a raw one? I've a grilled one here that would trade places with it. / One of yours for one of mine, {player}. Mine's had the fire already."),
    /** The nearest shoal with fish in it (dir: `compass`; n: how many). */
    shoal: r(1, 'dir n', "Quiet water to the {dir}, with {n} fish in it. They aren't clever. Sit. / {n} fish to the {dir}, if the water's in a mood to give.* / Try {dir} along the bank. There's a shoal dozing in the shallows."),
    /** No shoal near holds a fish. */
    still: r(1, '', "All fished out just now. They drift back in once you stop staring. / Nobody home under there. It fills up again by itself, like a good pot."),
    q_mended_twice_ask: r(1, '', "Hold this end, {player}. Good. Now tell me that hole isn't...", true),
    q_mended_twice_end: r(1, '', "Said it, didn't I? All the way to the end. I'll not make a habit of..."),
    /** Goal `cook` done, said once. */
    cooked: r(2, '', "You smell of Ressa's Hearth, {player}. That's the best thing a fish can come to.", true),
    /** Fishing 10 or more, said once. */
    practised: r(2, '', "No more staring at the line, I see. That's when it starts to work, {player}.", true),
    /** Done. */
    q_button_short_done: r(2, '', "Somebody scratched that button small and tidy. I weave. I know a patient hand. / Buttons, stones. The water brings me things, and I've stopped calling it luck."),
    /** Done. */
    q_what_weir_keeps_done: r(2, '', "Water can carry a stone off. It can't set one down tidy. I think about that. / Wilf and Tib ate them standing, you say. Well. The fish never knew."),
    q_mended_twice_done: r(2, '', "Holds all night now, that net. The water's had a good look at it, and thinks...* / Finished a sentence for you once, {player}. I've been resting since."),
    /** Always: the pipe. */
    pipe: r(2, '', "The pipe? It's never been lit. I like to have something to put down when a fish comes."),
    /** The gap is shut, and its Dawn not yet come. */
    weirShut: r(3, '', "Your stone's holding. By first light there'll be fish behind it. / Shut tight. From here on it's the water's work, not ours.*"),
    /** The gap is open, and you carry Fieldstone. */
    weirStone: r(3, '', "That's fieldstone in your bag, and that's a gap in my weir. I only mention it."),
    /** The gap is open, and you carry none. */
    weirOpen: r(3, '', "That gap wants a fieldstone. Any crag has them, and every crag is uphill."),
    hour: r(4, '', "Sit if you like, {player}. The bank's as dry here as it gets. / Boots off is best. But I see you're attached to them. / I've made a great many baskets, and the fish have liked every one. / Ask the water. I just sit next to it.* / Most of fishing is having somewhere good to look. / Some come for the fish and some come for the sitting. I don't ask which."),
    dawn: r(4, '', "This is the hour a shut weir pays, {player}. Listen for the basket. / Light on the water. I never get any work done in it."),
    dusk: r(4, '', "They rise a little at dusk. I don't fish then. I just like to see who's in."),
    night: r(4, '', "Come in by the fire. It's a small one, but it knows its business. / Dark water's the same water. It only talks more.*"),
    sapwake: r(4, '', "Withies bend like string in sap weather. I could weave a boat."),
    cinderwane: r(4, '', "Warm stones, cool feet. There's no better seat in the Vale."),
    greyrun: r(4, '', "Mist on the stream, and the fish follow it up. You'll catch more in this, and get wet."),
    stillwhite: r(4, '', "Cold enough for shoes, they tell me. My feet haven't been told."),
  },
  // Dunstan Cobb. How do I not get hit?
  sparrer: {
    first_pinion: b(1, '', "The ring is where the kite comes down, so one step out of it leaves the bird on the grass."),
    first_rootgrubber: b(1, '', "Old Rootgrubber draws no ring, he only outlasts people, and a bag of food outlasts him."),
    /** Just claimed. */
    q_three_clean_end: r(1, '', "So that's what it's like. I'd put by for a sword. I've bought more flour instead."),
    /** On offer. */
    q_three_clean_ask: r(1, '', "Got a moment, {player}? It's only flour. Mostly flour.", true),
    /** Your run stands at two or more (n). */
    run: r(1, 'n', "{n} clean so far. Don't let me talk you out of it. / You're on {n}, {player}. I've stopped breathing, but you carry on."),
    /** Always: the answer to his question. */
    how: r(1, '', "First the ring, then the blow. Out for the one, back in for the other. / See a ring, leave the ring. My ribs worked that out before I did.* / It lands where you were. So be somewhere else, and then come back and hit it. / Whatever drops on an empty ring is slow to get up. That's your turn."),
    q_second_sack_ask: r(1, '', "Do you sew, {player}? My thumbs have started to. Nobody asked them.", true),
    q_second_sack_end: r(1, '', "Left one, right one, me. My ribs learned something there."),
    /** You are in the chalk and a clean swing just made the run longer (count: COUNT_WORDS, from the second on). */
    count: b(2, 'count', '{count}.'),
    /** The sack just caught you. */
    hit: b(2, '', "That was flour. The next one has tusks. / Flour washes out. That's why we start with flour. / Caught you. It got me there too, just under the ear.*"),
    /** You just beat the best run on the post (n: the run). */
    record: b(2, 'n', "Give me the chalk. {n} clean, and that goes on the post."),
    /** Goal `pinion` done, said once. */
    feathers: r(2, '', "Kite feathers. So you stepped out, and you went back in. I only do the first.", true),
    /** Old Rootgrubber has fallen to you (`gw_den` found), said once. */
    boar: r(2, '', "You woke Rootgrubber and walked home. I'd have managed the waking.", true),
    /** You have fallen at least once, said once. */
    fell: r(2, '', "Everybody goes down once, {player}. You got up, and that's the half they don't teach.", true),
    /** Done. */
    q_three_clean_done: r(2, '', "I'm sewing a second sack. This one's started to flinch when it sees you. / Three clean, and then a real one with feathers. I tell people. I leave out my part."),
    q_second_sack_done: r(2, '', "Two can be hit at once now, {player}. Nobody waits. I call that a kindness. / Which sack is yours? The one that hits harder. My shoulder can tell them apart.*"),
    /** Always: the boots. */
    boots: r(2, '', "Once I was a boot. It didn't take. The boots were good, though, so I kept those."),
    /** The sack's boon runs. */
    light: r(3, '', "Up on your toes. Good. Go and spend that on something with a beak."),
    /** The nearest kites (dir, far: townkit `compass`, `farWord`), when they are not too strong. */
    kites: r(3, 'dir far', "Bramblekites, {dir} of here. {far}. They ring the ground before they drop. / Same ring as the sack's, {dir} of here, only with a kite on the end of it."),
    /** A best run stands on the post, not yours (who, n). */
    best: r(3, 'who n', "{who} has the post, with {n} clean. It's only chalk, and chalk comes off."),
    /** The best run on the post is yours (n). */
    mine: r(3, 'n', "That's your name on the post, {player}, with {n} beside it. I go round it when I dust."),
    hour: r(4, '', "Stand in the chalk or out of it. It's the edge that gets people. / Good boots, those. Trust them before you trust your arm. / Hello, {player}. Don't mind the sack. It says hello to everyone. / I fill it, I hang it, it hits me. It's honest work. / No sword, no. My left knee talked me out of it.* / Nobody ever laughs at the second swing. Only the first."),
    dawn: r(4, '', "Morning. The rope's stiff, and so am I, so we're even."),
    dusk: r(4, '', "Low sun. The ring's easier to see now than at noon, if you ask me."),
    night: r(4, '', "Lantern's up, so you can see it coming. My shins asked for that.* / Even at night it's the ring you watch, and never the sack."),
    sapwake: r(4, '', "Beasts are restless in sap weather. Stay loose, {player}."),
    cinderwane: r(4, '', "Dry air, dry flour. You'll be wearing it all the way home."),
    greyrun: r(4, '', "Drizzle turns the flour to paste. It still counts as a hit."),
    stillwhite: r(4, '', "A frozen sack is just a rock with a rope on. My nose can tell you.*"),
  },
} as const satisfies Record<WaysideId, Record<string, Bank>>;

/** A waysider's triggers. */
export type WaysideTrigger<W extends WaysideId> = keyof (typeof WAYSIDE_LINES)[W] & string;

/** Dunstan's `{count}` by the run; past the last, the number itself. */
export const COUNT_WORDS: readonly string[] = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
