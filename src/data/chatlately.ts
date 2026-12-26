/**
 * Chat bank 4: what has just happened to somebody, told by them and by those near (game/chatter.ts `saw` and `follow`), and
 * the things of the later releases: the kiln and its wares, what one is after at a node, the red rags, beasts' tricks, the
 * quests of the web. Both games; the realm's own (homes, company with a player) are chatrealm.ts.
 *
 * Shapes and rules are chattalk.ts's (tests/chattalk.test.ts reads this too). Where a cause has two people (`deal.maker`,
 * `fight.*`, `learn.*`, `out.mates`), `B` is the other one and `{who}` their name in a line said alone.
 */
import type { Talk, TalkBank } from './chattalk';
import { BOOKSAID } from './names';

const under = (p: string, b: Record<string, Talk>): TalkBank => Object.fromEntries(Object.entries(b).map(([k, v]) => [`${p}.${k}`, v]));

// ---------------------------------------------------------------- an answer to a line just said
/**
 * Somebody a few steps away answers what `A` has just said aloud, and `A` may have the last word: so `B` begins. The slots are
 * the line's own. `bargain`: a fill well under what A thought it worth; `good`, `gear`: what A bought; `find`: what A got off a
 * beast; `need`: the good A goes to gather because nobody sells it.
 */
export const FOLLOW: Record<'bargain' | 'gear' | 'good' | 'find' | 'need', { slots: string; many: string[] }> = {
  bargain: {
    slots: 'item each worth',
    many: [
      'B {each}g each? and you tell us AFTER?|A before would have been foolish',
      'B somebody was in a hurry to go home|A bless their supper',
      'B:m {worth} it goes for. {each} you paid. I need to lie down|A lie down further off, I am counting',
      'B:m at {each}g I would have taken the lot|A that is why I was quick',
      'B is there a hole in it?|A there is a hole in the price. that is all',
      'B I walked past that. I walked PAST that|A I saw you do it. I waited',
      'B:c what will you make of it?|A a smug face, first',
      'B:g good. now buy me a drink with the difference|A what difference?|B the one you keep shouting about',
      'B:h quiet feet, quick hands. good hunting, {A}|A it never saw me coming',
      'B:a somebody carried that home on their back, you know|A and I shall think of them. cheaply',
      'B:w is {each}g good? everyone is making faces|A it goes for {worth}|B oh. OH',
      'B you are going to tell this one all week, {A}|A all month',
      'B the poor soul who sold it can hear you|A then thank you, poor soul',
      "B next time you see a price like that, elbow me|A next time I'll elbow you out of the way",
      'B {each}g. I have paid more for soup|A was it good soup?|B it was not',
      'B:m keep your voice down, {A}. the sellers will wake up|A too late. I am happy',
      'B:c {each}g apiece. there goes my excuse for not making anything|A come on then, race you to a bench',
      'B:a if they knew what it costs in blisters|A shh. let me have my moment',
      'B:g is this about buying things again?|A it is about WINNING|B ah. go on, then',
      'B:w I love it when somebody has a good day|A have some of it, {B}. it is cheap',
    ],
  },
  gear: {
    slots: 'item gold',
    many: [
      'B turn round, {A}. no, slowly. good|A good for {gold}g?|B I said good. I did not say {gold}g',
      'B {gold}g? for that? ...can I hold it|A no',
      'B:c who made it? the work is clean|A I only know who paid for it',
      'B:m {gold}g. they would have come down, you know|A NOW you say it',
      'B:g nice. go and dent it|A give me a minute to love it first',
      'B:w it suits you. what does it do?|A it makes people ask me questions',
      'B and the old one?|A we do not talk about the old one',
      'B:h will it keep you alive?|A for {gold}g it had better sing to me as well',
      'B:a all that gold, and you will only get mud on it|A expensive mud',
      'B stand back, all. there will be posing|A I am not posing. this is how I stand now',
      'B:m when you tire of it, talk to me first|A I have had it one minute, {B}|B I am early. it is my trade',
      'B one day I will have gear like that|A one day I will have gold again',
      'B:c bring it by when it starts to rattle|A it will not rattle|B they all rattle, {A}',
      'B:g so now you are out of excuses|A I have others',
    ],
  },
  good: {
    slots: 'item gold',
    many: [
      'B what is it for?|A if I say it out loud it sounds worse',
      'B:m {gold}g is about right|A about?|B go home happy, {A}',
      'B you could have gone and got that yourself|A and walk? no',
      'B:a people pay for that? I step over it|A step over some in my direction',
      'B:c good. somebody is going to do some work|A somebody is going to think about it',
      'B there goes your soup money|A soup was last week',
      'B:g does it hit things?|A no|B then {gold}g is a lot',
      'B:w I bought something once|A and?|B still have it. no idea',
      'B:h {gold}g. a beast gives you that for nothing|A a beast wants something for it too',
      'B did you need it, {A}?|A need is a strong word',
      'B:m I was about to buy that|A you were about to for an hour, {B}',
    ],
  },
  find: {
    slots: 'item mob',
    many: [
      'B:h off the first one, or did it make you work?|A do not ask how many. many',
      'B it had that on it? where?|A do you want to know?|B ...no',
      'B:m {item}? what do you want for it?|A let me wipe it first',
      'B I have hit a great many of those. nothing|A hit them nicer',
      'B:c get {item} to a bench before you lose it|A it has not left my hand',
      'B:g so that one paid its way|A the others still owe me',
      'B write that down somewhere, {A}|A I just told everyone. that is how I write things down',
      'B:w does it smell?|A it came off a {mob}|B so yes',
      'B lucky|A patient|B that is what lucky people say',
      'B:h they carry that? I have been leaving them alone|A go on leaving them. more for me',
      'B:a and I was picking flowers|A pick on, {B}. flowers do not bite back',
    ],
  },
  need: {
    slots: 'mat',
    many: [
      'B want company or want quiet?|A quiet. then company. then quiet',
      'B:c if you find spare {mat}, remember who was nice to you|A who was?|B give me a minute',
      'B:m bring back extra. trust me|A you always say that|B and I always mean it',
      'B:g if something bites, shout|A I always shout',
      'B you could wait for somebody to sell some|A I could also grow a beard',
      'B:w can I carry something?|A you can carry the complaining',
      'B:a start early, stop before your back does|A my back stopped yesterday',
      'B:h mind what lives by it|A I was hoping it would mind me',
    ],
  },
};

// ---------------------------------------------------------------- after a deal, after a fight
const DEAL: Record<string, Talk> = {
  /** A bought `{item}` of whoever made it: B. */
  maker: {
    slots: 'item gold who',
    one: ['{item} is by {who}. you can tell. somebody cared', 'whoever taught {who} to make things: thank you. {item} sits right', '{gold}g to {who} for {item}. gold well walked off with', 'if anyone asks who made {item}: {who} did. go and ask {who}'],
    by: { crafter: ['{who} made {item}. I turned it over twice, looking for a mistake. twice'], merchant: ['{item}, straight from {who}. no middleman. it hurt me, as a middleman'], grinder: ['{who} made {item}. I will go and test it on something'], casual: ['I have {item} and I know who made it! hello, {who}!'] },
    many: [
      'A {B}, did you make {item}?|B I did. what broke?|A nothing! I came to say thanks|B oh. nobody does that',
      'A {item} is your work, {B}?|B mine. be rough with it, it can take it',
      'A I have your {item} now, {B}|B I remember that one. it fought me',
      'A {gold}g for {item}, {B}. you could ask more|B please say that louder',
      'A how long did {item} take you, {B}?|B an afternoon and a lot of bad words|A I can see both',
      'A:g {B}, will {item} hold?|B longer than you will|A good enough',
      'A:m I may sell {item} on, {B}. dearer|B then I priced it wrong|A you priced it kindly',
      'A:w I just liked the look of {item}|B you are my favourite kind of customer',
      'A:h {item} sits quiet. good work, {B}|B a rattle is a mistake you can hear',
      'A if {item} comes apart, {B}, I know your face|B I will be behind you, picking up the pieces. with a bill',
      'A:c I looked for a fault in {item}, {B}|B and?|A I am annoyed|B thank you',
      'A do you miss it, {B}? {item}?|B the way one misses a wet dog',
      'A:a you made {item} and I only picked berries today|B somebody has to feed me, {A}',
      'A {B}, does {item} have a name?|B it has several. I shouted them',
    ],
  },
};

const FIGHT: Record<string, Talk> = {
  /** A and B, side by side, have each just put a {mob} down, or the same one. */
  both: {
    slots: 'mob who',
    one: ['whoever was beside me just now: good arm, {who}', '{who} hits a {mob} like it owes rent', 'that went better with {who} there', 'note for later: stand where {who} stands. it is quieter'],
    by: { grinder: ['{who} and me and a {mob}. two of us are still here'], hunter: ['{who} moves well. loud, but well'], gatherer: ['I only came for the walk. thank you, {who}'], merchant: ['if {who} charged by the {mob} I would still pay'] },
    many: [
      'A that {mob} looked at you first, {B}|B I have a kind face',
      'A was that yours or mine, {B}?|B it was its own, until we came along',
      'A:g I had it, {B}|B you had it by the wrong end',
      'A you duck well, {B}|B I trip well. it looks the same from there',
      'A {B}, was there a plan?|B there was shouting. is that not a plan?|A it is now',
      'A you hit a {mob}, I hit a {mob}. so who won?|B not the {mob}',
      'A:h next time go left, {B}|B I did go left|A MY left',
      'A:c mind that edge, {B}, I heard it chip|B that was my tooth',
      'A:m halves on whatever that {mob} had?|B there were halves?|A forget I spoke',
      'A:a I was only passing, and then: {mob}|B you pass very hard, {A}',
      'A:w did we win?|B we are the ones talking|A oh good',
      'A good to have somebody there, {B}|B likewise. tell nobody, it is bad for my name',
      'A another {mob}, {B}?|B let me find my breath. it went that way',
      'A:g {B}, how many was that?|B one. with help|A I was the help',
      'A are you bleeding, {B}?|B some of it is the {mob}|A SOME of it?',
      'A {B}, you shouted something in there|B I shouted "{A}"|A it sounded worse than that|B it usually does',
    ],
  },
  /** A and B both struck `{mob}`, an elite {kind}, and it fell. */
  elite: {
    slots: 'mob kind who',
    one: ['we got {mob}. we, as in {who} and me. I insist', '{mob} is down and so is my good arm. {who} still has two', 'if {who} says it was all {who}: it was some {who}', '{mob}! {who}, tell them. they never believe me'],
    many: [
      'A we got {mob}, {B}. say it with me|B we got {mob}|A again, louder',
      'A {B}, tell them how big {mob} was|B big|A bigger than that|B I was behind you. I mostly saw your back',
      'A which of us finished {mob}, {B}?|B you|A really?|B no, but you look tired',
      'A:g next time I take {mob} alone|B you say that now, with me standing here',
      'A I would not do {mob} again without you, {B}|B I would not do {mob} again',
      'A are your hands shaking, {B}?|B it is the cold|A it is not cold',
      'A a {kind} with a name, {B}. they get proud|B not so proud now|A no. flat',
      'A:h you saw it turn, {B}?|B I saw it turn towards ME',
    ],
  },
};

// ---------------------------------------------------------------- a beginner asks an old hand at the same work
const LEARN: Record<string, Talk> = {
  mining: {
    one: ['{who} makes the rock look soft. it is not soft. I checked', 'watching {who} swing. there is a trick and I do not have it'],
    many: [
      'A {B}, am I holding this pick right?|B does it hurt?|A yes|B then yes',
      'A how do you get so much ore, {B}?|B I stay when you go home',
      'A {B}, which rock is the good rock?|B one with colour in it. start with the easy ones',
      'A it only sparks at me, {B}|B hit where it cracked last time. rock remembers',
      'A:w do I keep the crumbs, {B}?|B keep everything. somebody melts it, somebody pays',
      'A how long until I am as good as you, {B}?|B how many arms have you got left?',
    ],
  },
  logging: {
    one: ['{who} fells one while I am still choosing where to stand', '{who} says let the axe do the work. my axe has not heard'],
    many: [
      'A {B}, how do I know which way it falls?|B stand on the other side, and hope with confidence',
      'A this tree is winning, {B}|B lower. and stop talking to it|A it started it',
      'A is it always pine first, {B}?|B pine teaches you. oak corrects you',
      'A {B}, how is your axe so quiet?|B swing slower. it is not a drum',
      'A {B}, what do I do with all these logs?|B sell half, saw half, trip over one',
    ],
  },
  fishing: {
    one: ['{who} sits down and fish arrive. I sit down and it rains', 'doing what {who} does. exactly what {who} does. nothing bites'],
    many: [
      'A {B}, nothing bites|B you are frowning at the water. fish can tell',
      'A how long do you wait, {B}?|B until it stops feeling like waiting',
      'A I caught one! {B}, look!|B small. put it in the pan, not on the wall',
      'A is there a trick to it, {B}?|B sit. breathe. eat before the bread gets wet|A that is the trick?|B that is the bread',
      'A {B}, does the bait matter?|B it matters to me. gives me something to talk to',
    ],
  },
  herbalism: {
    one: ['{who} picks three in the time I find one. and mine was a leaf', '{who} walks bent over all the time. I begin to see why'],
    many: [
      'A {B}, is this a herb or a weed?|B what does anybody pay for it?|A nothing|B weed',
      "A my knees, {B}|B everyone's knees. that is the trade",
      'A how do you see them, {B}? I see grass|B look for the grass that looks back',
      'A can I eat this one, {B}?|B once',
      'A {B}, why do you smell them all?|B so that my nose knows before my stomach does',
    ],
  },
  combat: {
    one: ['{who} does not even look worried. I look worried for both of us', 'standing near {who}. it is not cowardice, it is study'],
    many: [
      'A {B}, how do you not get hit?|B I get hit. I brought food',
      'A {B}, what do I do when two come at once?|B back up until it is one',
      'A {B}, is running allowed?|B encouraged',
      'A how do you know when to stop, {B}?|B when the food runs out. before that, if you are clever',
      'A do I need better gear or better arms, {B}?|B mend what you have first. a broken blade is a stick',
      'A it always hits me when I stand still, {B}|B ...say that again to yourself, slowly',
      'A:g {B}, how did you get so strong?|B the same way as you, only longer ago',
      'A:w {B}, does it ever stop being scary?|B no. you just get better at the face',
    ],
  },
  craft: {
    one: ['{who} did in one go what took me three. and hummed', 'I asked {who} for the secret. it was "again"'],
    many: [
      'A {B}, mine came out crooked|B sell it to somebody crooked. then make ten more',
      'A how many until they are good, {B}?|B I will tell you when I get there',
      'A {B}, what should I make first?|B what people use up. nobody buys the same chair twice',
      'A I ruined it, {B}|B you learned on it. costs the same',
      'A {B}, do you ever burn yourself?|B only on days with a name',
    ],
  },
};
for (const t of Object.values(LEARN)) t.slots = 'who';

// ---------------------------------------------------------------- out together, and the rags
const OUT: Record<string, Talk> = {
  /** A and B are out in one company. */
  mates: {
    slots: 'who',
    one: ['better out here with {who} along. even the mud is funnier', 'good company, {who}. bad jokes, good company', 'if we get lost it was {who} who had the map'],
    many: [
      'A still behind me, {B}?|B beside you. you walk slowly',
      'A:g {B}, you take the big one|B which is the big one?|A you will know',
      'A whose turn is it to carry the food?|B yours|A it was mine last time|B you are good at it',
      'A going out alone was never any fun|B say that again when I start singing',
      'A:h {B}, softer feet|B these are my soft feet',
      'A we split it even, {B}?|B even. with me counting',
      'A:c if you break that out here, {B}, I am not mending it on my knee|B you say that every time|A and every time I mend it',
      'A:m who pays for the food today?|B you|A I pay every time|B we noticed. thank you',
      'A:a can we stop? there is a good patch there|B we stopped at the last good patch|A this one is better',
      'A:w this is nice|B we are being hunted, {A}|A nicely, though',
    ],
  },
};

/** A stands by a red rag on a stake (data/firstwalks.ts), and `{what}` hunt past it. */
const RAG: Record<string, Talk> = {
  near: {
    slots: 'what',
    here: true,
    one: ['red rag on a stake. somebody was kind enough to warn us', 'I count the red rags on the way out, and again on the way back', 'past the red rag: {what}. I believe the rag', 'a red rag is somebody saying "I went first"', 'nobody wash the red rags. one of you will think of it. do not'],
    by: {
      grinder: ['red rag. good, this way then', '{what} past the rag? how many. be honest'],
      gatherer: ['rag on that side, trees on this side. I know which side I am on'],
      merchant: ['whoever plants those red rags does it for nothing. somebody buy them a drink'],
      hunter: ['read the rag, then read the ground. the ground is fresher'],
      casual: ["there is a red rag on a stick. I thought it was somebody's washing"],
      crafter: ['that stake wants a better point. the rag is doing its job, though'],
    },
    many: [
      'A what is past the red rag?|B {what}|A and past those?|B you tell us. you have the longer legs',
      'A who puts these red rags up?|B somebody who ran out of there|A and stopped to hammer in a stake?|B somebody tidy',
      'A:w is a red rag lucky?|B it is lucky if you turn round',
      'A I could take what is past that rag|B {what}?|A I could take SOME of what is past that rag',
      'A:g red rag|B:hac turn back?|A:g dinner bell',
      'A do the beasts know what a red rag means?|B no|A unfair|B to whom?',
      'A if I move the rag, do we get more forest?|B you get more {what}',
      'A:a the nice trees are always past the red rag|B funny how nobody cuts them',
      'A:h {what}, says the rag|B the rag talks?|A to those who can read a rag',
    ],
  },
};

// ---------------------------------------------------------------- what they are after at a node (data/aims.ts)
const AIM: Record<string, Talk> = {
  fish_perch: {
    one: ['after {mat} today. a slow hook and a slower hand', 'perch lie in the mud and look at you with one eye. rude fish', 'let the minnow go by. let the next one go by. there. perch'],
    by: { gatherer: ['anyone can catch minnow. perch you have to deserve'], casual: ['I am fishing for the ugly one. it tastes better'] },
    many: ['A not minnow today. perch|B what is wrong with minnow?|A nothing. that is what is wrong with it', 'A a perch wants a slow hook|B how slow?|A slower than that', 'A:a perch or minnow?|B whichever is awake|A then minnow. perch only look asleep'],
  },
  fish_bream: {
    one: ['bream: broad as a plate, which saves on plates', 'leaving the trout be. bream are bigger and not as clever. we suit each other', '{mat}, one after another. the trout look relieved'],
    many: ['A bream today|B not trout?|A trout are clever. I am tired', 'A:a how do you tell a bream from a trout on the line?|B a trout argues|A and a bream?|B sighs', 'A who eats bream?|B people with big pans'],
  },
  fish_eel: {
    one: ['after {mat}. they live under everything, so that is where the line goes', 'an eel does not want to be held. I do not want to hold it. and yet', 'clay on the line, line on the bottom, me on the bank. eel'],
    many: ['A eel today|B how do you hold one?|A briefly', 'A:a the minnow are up top and the eel are down below|B how far below?|A until it stops being nice', 'A who eats eel?|B anybody who did not see it first'],
  },
  fish_barbel: {
    one: ['{mat}. all whiskers and opinions', 'a barbel pulls like it is late for something', 'the trout are up there having a laugh. the barbel are down on the stones, and so is my line'],
    many: ['A a barbel has whiskers|B what for?|A feeling about in the dark|B so, like you and your boots', 'A it pulls and it pulls|B a trout?|A a barbel. a trout shows off', 'A:a barbel want the line right down on the stones|B and you?|A I want soup'],
  },
  resin_pine: {
    one: ['bleeding pines for resin. I will be sticky until I am old', 'not one log in the bag, and everything in it stuck to everything else. resin', 'you cut a little, you wait a lot. that is resin', 'pine resin on both gloves. waved at somebody and lost a glove'],
    by: { gatherer: ['a tree gives more when you do not ask for all of it. resin, for one'], crafter: ['getting my own {mat}. it glues, it glazes, it ruins shirts'] },
    many: ['A do not shake my hand|B why?|A resin|B ...too late', 'A a small cut, and then you wait. that is resin|B and if you cut deep?|A then you have a log and an apology', 'A:a the kiln folk want resin|B what for?|A glaze. goes on like syrup, comes out like glass'],
  },
  log_pitch: {
    one: ['after {mat}. you want the old pine, the heavy one, the one that grumbles', 'pitchwood burns low and long. I know people like that', 'the outside of a pine is a log. the middle is pitchwood. the middle takes longer'],
    many: ['A pitchwood is only the heart of the pine|B and the rest?|A the rest is exercise', 'A:a who buys pitchwood?|B anybody with a kiln and sore legs|A why the legs?|B you get up less', 'A heavy, this pitchwood|B then carry less|A then sell less'],
  },
  bark_oak: {
    one: ['taking the bark and leaving the oak. we are both happier', 'stripping bark. long curls. very satisfying. nobody judge me', 'oak bark by the armful. I smell like a tannery and I have not been near one'],
    many: ['A oak bark, by the armful|B what for?|A tanners|B and what do THEY do with it?|A make the smell worse, and then better', 'A peel it like an apple|B I eat apples whole|A do not do that with an oak', 'A:a every curl off in one piece|B is that hard?|A it is when somebody talks'],
  },
  burl_oak: {
    one: ['looking for burls. an oak keeps its grudges somewhere, and that is where', 'the grain in a burl goes every way at once. I respect that', 'a burl looks like a mistake until you see the price'],
    many: ['A a burl is a knot the tree grew round an old hurt|B that is sad|A it also sells|B that is less sad', 'A:a a burl will not split|B what good is it, then?|A that is what good it is', 'A found a burl shaped like your head, {B}|B is it handsome?|A it is hard'],
  },
};
for (const t of Object.values(AIM)) t.slots = 'mat place';

// ---------------------------------------------------------------- the kiln and its wares (data/kiln.ts)
const WARE_TALK: Record<string, Talk> = {
  /** A has just used one up: more came of the same batch. */
  used: {
    slots: 'ware wares',
    one: ['used my last {ware}? no. nearly. but no', 'you can tell a {ware} by how much you have left over afterwards', 'a {ware} goes in once and I am sorry every time'],
    by: { crafter: ['before {wares} I threw a third of it on the floor. I never told anyone'], merchant: ['a {ware} is the only thing I know that pays you back the same day'] },
    many: [
      'A that {ware} went further than I thought|B what did you do, lick it?|A wasted nothing. that is all it is',
      'A who fires these {wares}?|B somebody with no eyebrows|A bless them',
      'A:c with a {ware}, more comes out of the batch|B then why does not everybody use one?|A there are never enough {wares}',
      'A goodbye, {ware}. you were good|B it was a pot|A it was a GOOD pot',
      'A a {ware} is only good for one batch|B and then?|A then you miss it',
    ],
  },
  /** There are some for sale. */
  shelf: {
    slots: 'ware wares price',
    one: ['{wares} on the post, {price}g. somebody knows their fire', 'somebody is firing {wares} again. {price}g. about time', 'flicked one of the {wares} on the post. it rang. {price}g, that ring'],
    by: { merchant: ['{wares} at {price}g. a pot that earns. I like a pot that earns'], crafter: ['{wares} for sale, {price}g. out of my way, please. thank you. out of my way'] },
    many: [
      'A there are {wares} on the post, {price}g|B who makes them?|A somebody warm',
      'A:c {wares}! {price}g!|B what does one want with {wares}?|A more out of the same batch',
      'A:m {price}g for a {ware}. cheap or dear?|B:c it pays for itself|A:m then dear, shortly',
      'A {price}g for a pot?|B for a {ware}|A which is a pot|B do not let a potter hear you',
    ],
  },
  /** Asked for on the book, and none for sale. */
  none: {
    slots: 'ware wares',
    one: ['people are bidding for {wares} and nobody is firing any. potters, wake up', 'not one {ware} on the post. is the kiln cold?', 'if you have clay on your boots and nothing to do: {wares}. please'],
    by: { merchant: ['bids up for {wares}, shelf empty. that is a trade with nobody standing in it'], crafter: ['I would use a {ware} today, if somebody would only burn their fingers for me'] },
    many: [
      'A where do I get a {ware}?|B somebody has to fire one first|A who?|B that is the trouble',
      'A:m bids for {wares}, and not one for sale|B so make some|A:m I buy pots. I do not get hot',
      "A:c I'd use {wares} if somebody fired them|B the clay is free, they say|A the clay is. the back is not",
      'A does nobody fire {wares}?|B you have to watch the fire|A and?|B people here cannot watch soup',
    ],
  },
};
const KILN_TALK: Record<string, Talk> = {
  /** A player near them has just drawn `{n}` of a true fire. */
  true: {
    slots: 'p n ware wares',
    one: ['{p} drew {n} {wares} and not a dull one. I heard the ring from here', 'that was a true fire, {p}. one could hear it', '{n} {wares}, {p}, and all of them singing. show-off'],
    many: [
      'A did you hear that? {p}, at the kiln|B {n} {wares}|A {n}! out of a fire that stood still',
      'A {p} held that fire like a sleeping cat|B and?|A {n} {wares}|B I wake cats',
      'A how does {p} do it?|B looks at the colour. not at us|A we should stop waving, then',
    ],
  },
  /** ...of any other. */
  batch: {
    slots: 'p n ware wares',
    one: ['{p} is at the kiln. {n} {wares}, still ticking', 'warm hands, {p}? {n} {wares}, and nobody burnt', '{n} {wares} out of the kiln, thanks to {p}. do not touch them yet'],
    many: [
      'A {p} has {wares}, fresh out|B for sale?|A still too hot to ask',
      'A smell that? {p} is firing|B {wares}?|A {n}. I counted from upwind',
      'A:c {n} {wares} off {p}|B you want one|A:c I want {n}',
    ],
  },
};

// ---------------------------------------------------------------- the small places of the wild between the towns (data/wildlands.ts)
const WILD_TALK: Record<string, Talk> = {
  /** A player near them has just answered the last call of the reeds. */
  sung: {
    slots: 'p',
    one: ['the water sang and {p} sang back. I am walking home the long way', '{p} blew the reeds right to the end. something out there went quiet. PLEASED quiet', 'I have blown those reeds for years. {p} got an answer. I got wet'],
    many: [
      'A did you hear the reeds?|B {p} answered them|A all three calls?|B and then it stopped. as if it had what it came for',
      'A who taught {p} that tune?|B nobody. it is never the same tune|A then who is out there making them up?|B yes. that',
    ],
  },
  /** ...has just put a hand in one of the three doors of the sett. */
  door: {
    slots: 'p',
    one: ['{p} has an arm down a hole in that bank. up to the shoulder', 'three doors and {p} still did not knock', '{p} is reading a hole in the ground. reading it. lips moving'],
    many: [
      'A which door did {p} take?|B I was not looking|A you were|B I was looking at the other two. in case',
      'A who digs three doors?|B somebody who gets visitors|A like {p}|B like {p}',
    ],
  },
  /** ...has just counted the cairns of the row, with a hand on one. */
  count: {
    slots: 'p',
    one: ['I made it seven. {p} is counting them again. I am not stopping', '{p} just said good morning to a cairn. best to be polite', 'six on the map, {p}. SIX. come away from there'],
    many: [
      'A how many did {p} get?|B seven|A and you?|B I got as far as four and it was looking at me',
      'A {p} touched one|B which one|A does it matter?|B it matters to one of them',
    ],
  },
  /** ...has just lit the wreckers' lamp. */
  lit: {
    slots: 'p',
    one: ['{p} has lit the old lamp. nobody tell the boats', 'a light on the shore tonight, and {p} under it whistling', 'so THAT is what the pitchwood was for, {p}'],
    many: [
      'A who lit that lamp?|B {p}|A does {p} know what it is for?|B I think {p} knows exactly what it is for',
      'A there is a light on the shore|B {p} put it there|A for the ships?|B in a way',
    ],
  },
};

// ---------------------------------------------------------------- beasts' tricks: said at the beast (BEHAVIOR_HINTS)
const lore = (one: string[], many: string[]): Talk => ({ slots: 'mob', here: true, one, many });
const LORE: Record<string, Talk> = {
  pack: lore(['strike one {mob} and you have met the family', 'count them before you start, not after. every {mob} has kin'], ['A only one {mob}. easy|B look behind it|A oh. ohh', 'A do you fight a {mob} alone?|B nobody does. that is the point of them']),
  skittish: lore(['a {mob} runs when it is losing. then it comes back rested. I wish I could', 'do not cheer when a {mob} runs. it has only gone for a breath'], ['A it ran off! I won|B it will be back, mended|A then I half won']),
  ambush: lore(['if a place looks empty and quiet, that is a {mob}', 'poke first, walk second. a {mob} does not say hello'], ['A it came out of nowhere|B it was lying there the whole time|A it could have coughed', 'A how do you spot a {mob}?|B early, or once']),
  shield: lore(['you do not go through a {mob}, you go round it', 'let the {mob} swing. THEN hit it. I learned that slowly'], ['A it blocks everything!|B wait for its swing|A and then?|B then it is busy, and you are not']),
  mend: lore(['fell the {mob} first. or fell the others twice', 'the {mob} mends its friends. very sweet. stop it'], ['A why will this one not go down?|B the {mob} at the back|A the one that is waving?|B that is not waving, it is mending']),
  burrow: lore(['if a {mob} goes under, do not stand there thinking about it', 'a {mob} is worst when you cannot see it. watch your own feet'], ['A where did it go?|B down|A and now?|B move your feet, {A}']),
  leap: lore(['the ring on the ground is where the {mob} is going to be. so do not be', 'a {mob} in the air is a promise. step aside'], ['A how do you dodge a {mob}?|B look down, not up|A down?|B it tells you where it will land. very polite']),
  scorch: lore(['the {mob} is not the worst of it. the grass behind it is', 'mind the embers a {mob} leaves. they wait a breath, and then they do not'], ['A I beat it and I am still on fire|B you stood where it stood|A it looked warm']),
  hurl: lore(['when a {mob} lifts something, step to the side. not back. the SIDE', 'a {mob} throws in a straight line. be a crooked person'], ['A I ran from the boulder|B which way?|A away|B it rolls away too, {A}']),
  swoop: lore(['a {mob} is only a bird until you see the ring on the ground', 'hit the {mob} when it has landed. it is embarrassed then'], ['A how do you hit a {mob}?|B let it miss first|A and if it does not miss?|B then it is easy to reach']),
  web: lore(['a {mob} bites harder when you are stuck. so walk out first, be angry second', 'walk out of the silk. do not fight in the silk. I say it every time'], ['A I am stuck|B walk|A slowly?|B any way you like, but walk']),
  root: lore(['the {mob} is slow about it. see the roots creep, take one step back', 'a {mob} holds on by the feet. so keep the feet somewhere else'], ['A it got my ankles|B you saw them coming?|A I thought they were roots|B they WERE roots']),
  drag: lore(['when the silt starts to turn, leave. the {mob} is the middle of it', 'a {mob} does not come to you. you go to it. try not to'], ['A it pulled me in!|B walk against it|A I walked with it|B yes. we saw']),
  smoke: lore(['back out of the smoke and let the {mob} come and find you', 'nobody wins inside the smoke. not even the {mob}, I think'], ['A I cannot see it!|B come out here, then|A what if it stays in?|B then it is coughing alone']),
  split: lore(['keep a little strength for afterwards. a {mob} is two fights', 'one {mob}, two halves, and both of them cross'], ['A got it!|B now get the other one|A what other one|B turn round']),
  charge: lore(['a {mob} paws the ground first. that is your invitation to leave', 'get a rock behind you and let the {mob} come. then do not be there'], ['A what stops a {mob}?|B a rock|A I hit it with a rock?|B you stand by one, and then you do not']),
  rally: lore(['when a {mob} reaches for the horn, hit it. hard. manners later', 'stop the horn and you have one {mob}. do not, and you have a crowd'], ['A it blew something|B its horn|A nice sound|B you will not like the chorus']),
  volley: lore(['when a {mob} curls up, find a gap between the lit lines and stay in it', 'spines go out like spokes. be where the wheel is empty'], ['A it curled up. is it shy?|B stand between the lines|A what lin-|B those']),
  surge: lore(['get behind the wave, not in front of it. the dry side is the good side', 'a {mob} drums and then the water comes. count, then move'], ['A which way do I run?|B towards the dry|A it is all wet!|B not behind it, it is not']),
  sweep: lore(['stand behind a {mob}. the front is all antlers', 'when a {mob} puts its head down it is not bowing'], ['A it lowered its head at me|B and you?|A bowed back|B {A}...']),
  wary: lore(['when the ears of a {mob} go up, be a bush. a bush does not wave', 'walk while a {mob} eats. stand while it looks. that is all I know and it took a year'], ['A it ran before I got near!|B were its ears up?|A they were lovely|B {A}. they were looking at you', 'A how do you creep up on a {mob}?|B stop when it looks|A and when it does not?|B then you are not stopping']),
  pilfer: lore(['do not chase a {mob}. stand where it wants to go', 'a {mob} always knows the way home. so learn the way home'], ['A it had something in its mouth!|B did you run after it?|A of course|B {A}. go and stand on the hole', 'A where does a {mob} go?|B down|A and then?|B then you wait. it is in no hurry down there']),
  cairn: lore(['never lean on a cairn at dusk', 'when a {mob} gets up, get back. it puts its foot down first and looks afterwards'], ['A I sat on a {mob}|B when?|A before supper|B and after supper?|A I was running after supper', 'A which of these is a {mob}?|B wait until dark|A and then?|B then it will be the one behind you']),
  yoked: lore(['when two {mob}s walk apart, that is not manners. that is the chain', 'stand with a tree behind you when you fight a {mob}. the chain does not go round trees'], ['A it knocked me flat and never touched me|B that was the chain|A what chain?|B the one between them, {A}', 'A which {mob} do you hit first?|B either|A and then?|B then the other has a chain to drag. take your time']),
  thorns: lore(['when the thorns are up, put your hands down. wait', 'hitting a bristling {mob} is hitting yourself with extra steps'], ['A it hurts when I hit it|B are the thorns up?|A yes|B then stop hitting it, {A}|A oh']),
  lunge: lore(['ripples round your boots mean leave. now. not after this sentence', 'a {mob} comes up where you were. so be where you were not'], ['A pretty ripples|B MOVE|A they come with a {mob}?|B they are the front of one']),
  shellup: lore(['once a {mob} shuts, you are only knocking. have a sip, wait', 'patience beats a shell. and stand clear when it snaps'], ['A it closed|B wait|A I am hitting it anyway|B is anybody home?']),
  dust: lore(['stay close under the lamp of a {mob}, or get right out. halfway is the bad place', 'the dust of a {mob} sticks. to the boots, to the mood'], ['A why am I so slow?|B you have dust on you|A I washed!|B {mob} dust']),
  thrum: lore(['when a {mob} fills its throat, put a tree between you. say thank you to the tree', 'a {mob} does not shout at you, it shouts THROUGH you. find a rock'], ['A what was that noise?|B a {mob}. get behind something|A behind you?|B behind a TREE']),
  ringfire: lore(['a {mob} runs a ring round you. stand in its way or be out before it closes', 'if you see fire on three sides, use the fourth'], ['A it is running circles|B trip it|A trip it?|B stand where it is going. be brave about it']),
  banner: lore(['fight a {mob} away from its banner, or at the foot of it. not in between', 'the pole is half of the fight. pull it down'], ['A I hardly scratch it|B it has a banner up|A I do not mind flags|B you should mind that one']),
};

// ---------------------------------------------------------------- the open ground, and a night out on it
/** A stands a few steps from it (game/scenesaid.ts). */
const WILD: Record<string, Talk> = {
  boulder: {
    slots: '',
    here: true,
    one: ['big stone. no ore in it. I checked, I always check', 'that boulder was here before the road was. it has the better spot, too', 'warm side of the stone is taken. by me', 'I nod to the boulders. it costs nothing, and you never know', 'who put that stone there? nobody? NOBODY? that is worse'],
    by: {
      grinder: ['good stone. nothing can come at you through it'],
      gatherer: ['a boulder is just a mountain that gave up', 'moss on one side of that stone. so that is where the weather comes from'],
      crafter: ['I look at a stone like that and I see a doorstep. it would take me until spring'],
      merchant: ['there is a fortune in stone lying about out here. pity about the weight'],
      hunter: ['never walk past a boulder without looking behind it. twice'],
      casual: ['I have sat on worse chairs than that rock. I have PAID for worse chairs'],
    },
    many: [
      'A could you lift that?|B the stone?|A the stone|B I could lean on it',
      'A do boulders grow?|B no|A that one was smaller last time|B you were further away',
      'A:h look behind that stone|B why me?|A:h because I looked behind the last one',
      'A:c there is a good hearth inside that rock|B inside it?|A:c with a month of work round it',
      'A:w I am going to climb it|B why?|A:w it is there|B so is the ground',
    ],
  },
  reeds: {
    slots: '',
    here: true,
    one: ['where there are reeds there is a wet boot. mine, usually', 'the reeds are talking again. mostly "shh"', 'cut a reed once to make a whistle. it made a noise. not that noise', 'I like reeds. they bow to everybody', 'something moved in there. the wind. I have decided it was the wind'],
    by: {
      grinder: ['cannot see a thing over those reeds. neither can they, whatever they are'],
      gatherer: ['reeds stand where the water used to be, or where it is about to be'],
      crafter: ['a roof, a mat, a basket: it is all standing there, being rained on'],
      merchant: ['nobody ever got rich on reeds. somebody will, and I shall be cross'],
      hunter: ['listen for where the reeds are NOT rustling'],
      casual: ['if I lie down in there nobody will ask me to do anything'],
    },
    many: [
      'A is it deep in there?|B up to the knee|A yours or mine?|B we shall find out',
      'A did you hear that?|B the reeds|A the reeds do not cough',
      'A:h keep to this side of the reeds|B it is shorter through them|A:h so is a leash',
      'A I lost a shoe in reeds like those|B did you find it?|A I found A shoe',
    ],
  },
};
/** A sits up at a lit camp by the road (game/roadcamps.ts); `asleep`: somebody lies sleeping at the same fire. */
const CAMP_TALK: Record<string, Talk> = {
  fire: {
    slots: '',
    one: ['camped by the road. the fire is doing its half, I am doing mine', 'small fire, big dark. I like the fire', 'one more log and then I stop counting noises', 'sitting up with the fire. it is a good listener', 'the ground is not as soft as it looked by daylight', 'boots off, toes to the fire. nobody attack, please'],
    by: {
      grinder: ['let them come to the fire. saves me the walk'],
      gatherer: ['good dry wood on this one. I picked by the sound it makes when it snaps'],
      crafter: ['I have mended two straps by firelight and I hope they were both mine'],
      merchant: ['a bed in town costs money. this one costs sleep. I am still working out which is dearer'],
      hunter: ['back to a fire, eyes to the dark. never the other way round'],
      casual: ['why does food taste better when you have burnt it yourself, outside, in the dark'],
    },
    many: ['A anybody else awake?|B who is out?|A me, by a fire|B then no, go to sleep', 'A I can see one light from this camp|B is it moving?|A do not ask me that'],
  },
  asleep: {
    slots: '',
    one: ['somebody at this fire snores. I am not saying who. they cannot hear me anyway', 'somebody here went to sleep and left me the fire. it is the better company', 'people asleep right beside me. I could say anything. ...I like turnips', 'I watch, somebody else snores. a fair trade, I suppose'],
    many: ['A somebody is asleep right next to me|B then why are you talking?|A so that I am not', 'A how does anybody sleep through that?|B through what?|A ...never mind'],
  },
};

// ---------------------------------------------------------------- after a player's quest is done: nobody gives one away
const quest = (one: string[], many: string[]): Talk => ({ slots: 'p', one, many });
const QUEST: Record<string, Talk> = {
  q_feathers_opinion: quest(['I asked {p} how the tale of the feather ends. {p} smiled at me. smiled!', 'found a feather today. asked it something. nothing. how does {p} do it'], ['A {p} knows how the feather story ends|B did {p} tell you?|A no|B me neither. I bought {p} a drink for it', 'A do you believe that about the feather?|B I believe {p} came back|A from where?|B there you are']),
  q_pot_with_a_lid: quest(['stew with a lid on it. we have {p} to thank, and so has my shirt', "that new pot at the Hearth is {p}'s work. it is the only thing here that shuts"], ['A the stew is hotter lately|B it has a lid|A since when?|B since {p}', 'A:c did you see the pots {p} fired?|B I saw what was in them|A:c the LIDS, {B}']),
  q_not_even_the_smell: quest(['whatever {p} fetched for the apothecary, I would like some. I sleep like a gate', 'asked {p} what it was, for the apothecary. "nothing you can smell." well, good'], ['A {p} did an errand for the apothecary|B what was it?|A something quiet|B she could have sent anyone but you', 'A do you hear humming?|B ask {p}|A is it dangerous?|B only if you are rude to it, I am told']),
  q_held_to_straw: quest(["the smith nodded at {p}'s work. NODDED. I have been trying for a year", '{p} can hold a fire still. I cannot hold a conversation'], ['A the smith likes what {p} fired|B did she say so?|A she did not say anything|B oh, she LOVES it', 'A:c every piece rang the same|B is that good?|A:c it is like everyone in a tavern singing the same song|B so it never happens']),
  q_shell_side_out: quest(['{p} went and studied a beast before hitting it. we should all try that. not me, but all', "the brazier by the gate does not bother the wardens any more. {p}'s doing, they say"], ['A how did {p} come by that stuff at the gate?|B by looking at something for a very long time|A and not hitting it?|B now and then hitting it', 'A:h {p} knows how that beast lives|B you know how it dies|A:h that is the easy half']),
  q_cold_note: quest(['since {p} told that story I listen north before bed. it is very quiet up there. mostly', "nobody has signed {p}'s letter yet. I find I care about that"], ['A who wrote to {p}?|B no name on it|A and {p} answered?|B would you not?|A ...no', 'A have you heard about the letter?|B from {p}|A from the courier|B then you have heard it longer']),
  q_star_under_hammer: quest(['the smith let me look at it. LOOK at it. {p} got to hold it', 'star iron rings different. ask {p}. ask the smith. do not ask me, I cried a little'], ['A is it true about the star iron?|B {p} brought it in|A in what?|B both hands, I should think', 'A what was the smith making, with {p} standing there?|B she will not say|A and {p}?|B will not say either, but louder']),
  q_light_past_the_wall: quest(['two lights up there now. one of them is {p}\'s. that is all I know, and I like it', "somebody asked the wardens about {p}'s lamp. they went quite soft. the WARDENS"], ['A somebody answered {p}\'s lamp|B who?|A somebody with a lamp|B that is the best kind', 'A do you think they are friendly? up there?|B they hung a light|A so do anglers|B go to bed, {A}']),
  // (round the walls: data/questvale.ts)
  q_clean_enough: quest(['the water north of town tastes of nothing again. {p} did that. best nothing I ever had', "the apothecary drank a cup of water in front of everyone. {p} looked very proud"], ['A is the bowl safe to drink from?|B {p} washed it|A that is not what I asked|B the apothecary drank it. she is still up', 'A {p} smells of soap and slime|B in that order?|A the other way round, I think']),
  q_listen_first: quest(['the forge sounds different. ask {p}, there are new stones under it', "the smith moved her stool back. {p}'s doing. I did not know it had moved"], ['A hear that?|B the anvil?|A it goes right to the end now|B that will be {p}', 'A what did {p} do for the smith?|B carried stones, mostly|A and she smiled?|B she LISTENED. it is better']),
  q_priced_to_go: quest(['{p} made the market a snare. it is not for sale, I asked. twice', 'somebody paid for twine in the night. {p} knows more than they say'], ['A have you seen the coins at the market?|B the ones from under the stall?|A whose are they?|B {p} set the snare. ask there', 'A is anything still taking the twine?|B not since {p} helped|A so it stopped?|B no. it pays']),
  q_nobodys_supper: quest(["the stew goes further lately. {p} had a word with the cook, or the cook with {p}", '{p} put a seed back. just like that. I looked at my own hands for a while'], ['A who sows those rows?|B nobody|A then who did {p} give the seed back to?|B ...nobody. eat your stew', 'A the stew is different|B {p} cooked for her|A and she SAID so?|B she said nothing. that is how I know']),
  q_shoulder_high: quest(['{p} went to see how high that boar stands. on purpose. to measure it', 'the woodcutter has a new shoulder pad. {p} made it. nobody will say what it is for'], ['A did you see the marks out west?|B {p} did|A and?|B and now I walk home by the other road', 'A how tall is a boar?|B ask {p}|A I did|B and?|A they held their hand up and did not say anything']),
  q_one_too_many: quest(['the vault clerk counted his shelf and STOPPED. {p} has worked a wonder', '{p} gave a trophy to the vault, just to make a number come right. I respect that'], ['A the clerk looks rested|B {p} gave him one more|A one more what?|B it did not seem to matter', 'A how many on the shelf?|B twelve|A and the list?|B twelve. since {p}. do not breathe on it']),
  q_second_sack: quest(['two sacks at the ring now, so no queue. {p} has ruined a good excuse', 'I got hit twice this morning, both at once. I have {p} to thank'], ['A there are two of them now|B two what?|A sacks. ask {p}|B and you still got hit by both', 'A who is the new sack for?|B whoever is next. {p} saw to that|A I was next|B then duck']),
  q_slow_to_let_go: quest(['that cart got away in the end. {p} saw to it, and the carter has not looked back', 'one warden told {p} "well done". the other one said "nearly". that is high praise'], ['A is the south road safe?|B safer. {p} was down there|A how much safer?|B walk in the middle', 'A my uncle drives that cart|B then he owes {p} a drink|A he owes everybody a drink']),
  q_mended_twice: quest(['the man at the weir said a whole sentence to {p}. a WHOLE one', 'there is a net again, so there is fish again. thank {p}, then pass the fish'], ['A did he tell {p} who cut it?|B he finished his sentence|A and?|B and it was not about that', 'A the net at the weir is holding|B {p} helped with that|A how long do you think it will...|B now YOU are doing it']),
  q_next_boots: quest(['{p} filled the bag by the gate. I was new once. I had a hat and a stick', 'whoever comes in by that gate next will have a better first day than mine. thank {p}'], ['A whose is the bag by the gate?|B nobody\'s yet. {p} filled it|A can I have it?|B are you new?|A ...no', 'A did you move the bag?|B no|A did {p}?|B {p} filled it. nobody MOVED it']),
  q_far_hand: quest(["{p} left something out for whoever is up north. it was gone by morning", 'whoever is out there has manners. they tidied up after {p}'], ['A somebody took what {p} left out|B a fox?|A foxes do not wipe the rail', 'A did {p} see who came for it?|B nobody did|A that is worse, somehow']),
  q_enough_for_three: quest(['the apothecary made up three doses for somebody she has never met. {p} did the running', "{p} brought her the flowers and she counted out three. she would not say three of whom"], ['A who is ill up north?|B nobody knows. {p} helped pack for them|A and if they are not ill?|B then they have three spare', 'A {p} came back with an armful of flowers|B how sweet|A for medicine|B still sweet']),
  q_longer_wick: quest(['{p} and the smith mended a lamp that is not even ours', 'the smith was cross with a light. an actual light. {p} sorted it out'], ['A the smith is humming again|B {p} brought her what she wanted|A what was it?|B something very far away, done properly', 'A can you fix a lamp from here?|B {p} and the smith did|A how?|B she glared at it, mostly']),
  q_three_lights: quest(['{p} says there are three lights up north. the wardens count two, and believe {p} anyway', 'I asked {p} how many lights there are. {p} said three, and then went indoors'], ['A {p} says there is a third one|B a third what?|A I did not like to ask', 'A is three better than two?|B ask {p}|A I did. {p} said it depends who they are looking at']),
  // the longer errands: what the town made of them, never what they asked
  q_bread_bristles: quest(["the cook says {p}'s name before the word 'soup' now. that is a promotion", '{p} got to the end of the cook\'s list. I have only ever seen the top of it'], ['A the cook ran out of errands|B how?|A {p}|B quick, look busy', 'A where was {p} all week?|B on the cook\'s list|A which part of it?|B all the parts']),
  q_red_hour: quest(['the road north says hello to {p}. it nods at me', '{p} left something for the road, and at the right hour too. I am never anywhere at the right hour'], ['A they call {p} a friend of the road|B who does?|A the road, mostly', 'A does the road really remember people?|B it remembers {p}|A and me?|B it remembers your boots']),
  q_drowned_asks: quest(['{p} paid what was owed out in the fen. it said thank you. I would have run', 'someone finally answered that basin. {p}, of course. it is quieter out there since'], ['A {p} was out in the fen after dark|B on PURPOSE?|A with a list', 'A did it say anything to {p}?|B it left something on the stones|A that is not an answer|B it is out there']),
  q_palisade: quest(['the outpost stands straighter since {p}. so do the people in it', 'I leaned on the wall at the outpost and it did not lean back. good work, {p}'], ['A is the outpost still there?|B there is more of it. {p} saw to that|A more of it?|B more wall, less mud', 'A:c have you seen the joints on that wall?|B I have seen {p} asleep against them|A:c then they hold']),
  q_light_owed: quest(['the registrar closed a very old book and thanked {p}. in WORDS', '{p} paid off something older than my house. the clerk went pale, then pink'], ['A what did {p} owe?|B nothing. it was somebody else\'s|A and paid it anyway?|B that is {p} for you', 'A Pell looks pleased|B {p} brought a paper back signed|A that is all it takes?|B you try getting one signed']),
  q_light_kept: quest(['a second paper, a second signature. {p} will be asked to run the archive soon', 'the apothecary signed something for {p} without reading it twice. she reads soup twice'], ['A {p} is paying old debts again|B whose?|A hard to say. they were very polite about it', 'A do you keep your receipts?|B since {p} went round with one, yes|A all of them?|B I am in a room with them now']),
  q_gate_sticks: quest(['listen to that gate. nothing! {p}, you have ruined my alarm clock', 'the wardens let {p} through without looking up. that is how they say thank you'], ['A the gate used to tell me who was coming|B {p} mended it|A now it could be anyone|B it is always you', 'A:c who did the ironwork on the gate?|B {p}|A:c clean. tell them I said clean']),
  q_no_name: quest(['the courier read something out for {p} and had to stop in the middle. dust, he said', '{p} did what a letter asked, without knowing who asked it. I would have wanted a name'], ['A who were the flowers from?|B {p} knows|A and will not say?|B says it was not theirs to say', 'A Kit is walking lighter|B {p} brought him a letter for once|A nobody ever brings HIM one|B well. there you are']),
  q_old_patient: quest(['the apothecary has a patient who never complains. {p} did the dressing', '{p} was very gentle with somebody very old. they said nothing, but they never do'], ['A who was {p} nursing?|B you have walked past them a hundred times|A have I?|B you have LEANED on them', 'A the apothecary says her patient is mending|B thanks to {p}|A and what did the patient say?|B rustled, a bit']),
  q_twenty_three: quest(['there is one more place laid at the Hearth. ask {p} for whom. ask gently', '{p} had supper kept for somebody. Ressa has not let anyone take the chair'], ['A whose chair is that?|B sit in another one|A but whose is it?|B ask {p}. quietly', 'A Ressa hugged {p}|B Ressa hugs people?|A no. that is why I mention it']),
  q_three_answers: quest(['{p} gave the old stones an answer and they TOOK it. I once gave them a sandwich', 'Pell has written down what {p} told him, twice, in case he loses one'], ['A the stones asked {p} something|B stones do not ask|A these had been asking for years|B then somebody might have said', 'A what did {p} say to them?|B it was more what {p} brought|A it is always what you bring']),
  q_fair_day: quest(['{p} did a whole day of honest trade. I had to sit down', 'the trader gave {p} a proper handshake, and did not count any fingers after'], ['A:m the trader is telling everyone about {p}|B a good price?|A:m a FAIR one. it is much rarer', 'A {p} dealt with the trader all day|B and?|A and both of them came out smiling|B then one of them has not noticed yet']),
  q_left_over: quest(['an old account came out even, thanks to {p}. the clerk has read the page to me. twice', '{p} settled something the vault had carried for years. the shelves look lighter'], ['A Linus was humming over his locks|B {p} closed an account for him|A that is a reason to hum?|B for Linus it is a holiday', 'A I owe two people money|B ask {p}. good at that sort of thing|A at paying?|B at getting it all to come out even']),
  q_truer_note: quest(['there are two of them to listen for now, down at the forge. {p} heard the difference first', 'the smith asked {p} what THEY thought. the smith!'], ['A which one sounds better?|B ask {p}|A I asked you|B I said "the loud one" and was sent out', 'A:c {p} fetched and carried for days for that|B for one note?|A:c for the RIGHT note']),
  q_tibs_list: quest(['Tib is telling everybody about {p}. Tib was telling everybody anyway, but now it is about {p}', "{p} read young Tib's list out at the gate. nobody laughed. I had something in my eye"], ['A what is on Tib\'s list?|B {p} knows. ask Tib|A she will tell me all of it|B bring a chair', 'A is Tib leaving?|B she has a bag packed. {p} helped|A when does she go?|B when she has told everybody']),
  q_cold_morning: quest(["the bench at the Hearth does not rock any more. {p}'s doing. I miss it a little", "somebody's fire is laid for a cold morning. {p} did that and then went and made tea"], ['A I sat on that bench and stayed level|B {p} mended it|A I had learned to lean!', 'A {p} left a load of wood out there|B for whom?|A whoever is cold|B I am cold|A whoever ELSE is cold']),
  q_what_weir_keeps: quest(['the weir is catching supper again while everyone is asleep. thank {p}', 'the wardens ate standing up, as they do, and said {p} could cook. as they do not'], ['A the weir is shut|B is that bad?|A no, that is the point of it. {p} shut it', 'A how does he fish in his sleep?|B the weir does it. {p} helped|A could it do my work too?|B it has standards']),
  q_three_clean: quest(['{p} danced with that sack and never got touched. it still owes me a tooth', "Cobb says {p} has feet. I said we all have feet. he said no"], ['A did it hit {p}?|B not once at the end|A it hits me when I walk by', 'A what is the trick with that sack?|B {p} says watch, then step|A in that order?|B you see, that was my mistake']),
  q_button_short: quest(["a certain coat closes again. {p} went round the whole wood for it", '{p} found something THAT small, out there. I lose my hat in my own house'], ['A how do you find a button in a wood?|B you ask {p}|A how does {p}?|B by reading very slowly', 'A the coat is done up to the top|B {p} brought the last of them|A it does look smart|B do not tell him, he will stand differently']),
  q_one_gold_down: quest(['{p} went out past the old toll hut and came BACK. there is a board that says so', 'the wardens close one set of shutters early now. {p} talked to them. nobody tells me why'], ['A what does {p} pay a gold for, out there?|B to have their name down|A and then?|B then they come back. that is the hard part', 'A did you see a light out east?|B that was {p}, for the wardens|A how many lights?|B why does everybody ask me that']),
  q_other_glove: quest(['{p} got Sabeth to talk about something that was not a price. for a whole minute', "there is a glove on Sabeth's stall and she will NOT sell it. ask {p} why"], ['A Sabeth has a glove out with no price on it|B Sabeth has?|A since {p} came by|B this I have to see', 'A what did {p} do for Sabeth?|B went to see about a glove|A a pair?|B no. she was very clear about that']),
  q_hook_by_the_door: quest(['something hangs in the smith\'s house where there was only a nail. {p} put it there', 'the smith keeps looking at her door, and smiling. {p}, what did you DO'], ['A what did {p} make for the smith?|B something to hang up|A that is all?|B she stood there a good while', 'A there was a bare nail there for years|B there was. {p} came by|A about time|B nobody else had asked']),
  q_names_in_tin: quest(['{p} read names out on the guildhall steps. everybody stopped, even the carts', 'they were only scratches until {p} read them. now they are people'], ['A were you there when {p} read them?|B at the back|A me too|B I took my hat off. it was raining', 'A Pell has a new page of names|B {p} brought them in|A how did they find them?|B out where nobody looks']),
  q_fire_that_keeps: quest(['the back room at the Hearth is let again. warm, too. {p} knows why', 'it is warm in there at sunrise and nobody got up to feed it. {p} worked that out'], ['A Ressa has let the back room|B the cold one?|A not since {p}', 'A who gets up to mind that fire?|B nobody. {p} built it right|A I want one|B you want the room. get in line']),
  q_breath_let_go: quest(['the apothecary opened a window for {p} and we all heard it go. do not ask me what', '{p} let something go that most of us would have sold. I keep thinking about it'], ['A did you feel that? by the window?|B that was {p} and the apothecary|A it went straight past me|B it did look glad', 'A what did {p} get for it?|B a thank you|A from her?|B not from her']),
  q_threefold: quest(['the smiths have gone quiet about {p}. it is the respectful sort of quiet', "do not ask {p} to show you. no, do. it is worth it, just stand back"], ['A:c have you seen what {p} carries now?|B heard it|A:c you do not HEAR a blade|B I heard that one']),
  q_ring_company: quest(['{p} kept somebody company up there. nobody who talks, mind you', 'I went by the rings and they felt... friendlier? {p} was there before me'], ['A {p} sat among the stones for hours|B doing what?|A sitting|B is that all it takes?|A nobody else did it']),
  q_sleepers_count: quest(['{p} can count! I mean PROPERLY. in the snow, with somebody watching', 'an old sum came out, up in the cold. {p} did it. I still use my fingers'], ['A {p} came down out of the snow very quiet|B did it come out?|A to the last one|B then I would be quiet too']),
  q_masons_debt: quest(["the Yard owes {p} a nod. they are nodding. slowly, they are masons", '{p} paid for work done before any of us was born. that is manners'], ['A:c the Yard says {p} is square with them|B is that good?|A:c the Yard has never said it of ME']),
  q_kiln_letters: quest(['{p} answered letters for people who had stopped waiting. somebody should', 'you can see a fire a long way off in the Reach now. that will be {p}'], ['A who still sends letters out there?|B somebody did, once|A and who answered?|B {p}, in the end']),
  q_borrowed_beat: quest(['{p} gave back something most people would not lend', 'somebody is up and walking about who was not. ask {p}. bring a chair'], ['A how is that friend of {p}\'s?|B up. eating. complaining|A oh good|B yes, that is how you know']),
  q_smoke_first: quest(['the bees did not chase {p}. they chased me, and I was only watching', '{p} took an old man\'s advice, all of it, in the right order. unheard of'], ['A {p} smells of smoke|B best way, with bees|A who told you that?|B the same man who told {p}, I expect']),
  q_twice_lost: quest(['the fen gave somebody\'s name back. {p} went and asked for it', '{p} went out where the ground is not ground, for someone they never met'], ['A it is quieter out in the fen|B {p} settled something there|A for whom?|B for somebody who could not']),
  q_looping_hand: quest(['Pell has stopped eating. he is READING. thank {p}, and bring him some bread', '{p} read a wall out loud and the wall was right'], ['A can {p} really read that writing?|B one line of it|A is that a lot?|B it is one more than anybody']),
  q_door_below: quest(['{p} went down, and then went down some more. I get dizzy on the vault steps', 'there is always another door. {p} is the only one I know who knocks'], ['A what was behind it?|B {p} only smiled|A good smile or bad smile?|B a tired one']),
  q_laid_table: quest(['{p} laid a table and people came. that is all, and it is plenty', 'I was not even hungry and I stayed for the whole of it. thank you, {p}'], ['A were you at that supper?|B {p} gave me two helpings|A I had one|B you have to look thinner']),
  q_holds_water: quest(['a carter smiled at me. {p}, what did you PUT in it', 'no wet blankets on the road this week. that is {p}, and a good lid'], ['A the carters are cheerful|B {p} sent something along with them|A it will wear off|B then {p} had better send some more']),
};

export const LATELY: TalkBank = {
  ...under('deal', DEAL),
  ...under('fight', FIGHT),
  ...under('learn', LEARN),
  ...under('out', OUT),
  ...under('rag', RAG),
  ...under('wild', WILD),
  ...under('camp', CAMP_TALK),
  ...under('aim', AIM),
  ...under('ware', WARE_TALK),
  ...under('kiln', KILN_TALK),
  ...under('wild', WILD_TALK),
  ...under('lore', LORE),
  ...under('quest', QUEST),
  ...under('book', BOOKSAID),
};
