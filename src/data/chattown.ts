/**
 * Chat bank 3: what the realm's adventurers say of the drawn town, its people, its gates, the roads and the lands beyond
 * (game/chatfolk.ts says when each is true). The realm's server alone reads it: the solo game carries none of it. The
 * shapes and rules are chattalk.ts's. The residents' own words are townlines.ts, never repeated here; what the town keeps
 * to itself (docs/design/town/voice.md §1, the mysteries) is nobody's to tell: no line hints at one.
 */
import { REALM_TALK } from './chatrealm';
import type { Talk, TalkBank } from './chattalk';

const under = (p: string, b: Record<string, Talk>): TalkBank => Object.fromEntries(Object.entries(b).map(([k, v]) => [`${p}.${k}`, v]));

/** Standing at a counter with a place at it, by station. */
const AT: Record<string, Talk> = {
  market: {
    here: true,
    one: ['at the post. elbows in, purse shut', 'the book is thicker every time I look at it', 'came to sell one thing. have now read every price twice', 'if you stand still at the post, somebody asks you what you are selling', 'you can tell a good day here by the noise'],
    by: { merchant: ['best seat in town is a standing one, right here at the post', 'I know that face. that is a face about to overpay'], casual: ['I do not need anything. I am looking. I like looking'], gatherer: ['emptying the bag at the post. hello, shoulders'], grinder: ['sell, sell, sell, gone. in and out'], crafter: ['reading prices so the bench knows what to be'] },
    many: [
      'A are you in the line or just standing?|B yes|A which|B I have not decided',
      'A excuse me, that is my foot|B lovely foot|C move along, some of us have goods',
      'A what are you selling?|B what are you buying?|A I asked first|C I will take it, whatever it is',
      'A:m buy when they shout, sell when they whisper|B:g what if I shout|A:m then I sell to you',
      'A who sets these prices?|B we do|A we should be ashamed',
      'A:w do you ever just come here for the noise?|B no|C:m every day',
    ],
  },
  forge: {
    here: true,
    one: ['at the forge. I can feel my eyebrows going', 'hot side, cold side, no good side', 'you never have to ask where the forge is, only how to leave it', 'hammer, hammer, hiss. I could listen to that all day'],
    by: { crafter: ['good heat today. you can tell by the colour, not the shouting', 'bellows, tongs, patience. in the wrong order it is just a fire'], grinder: ['getting my kit seen to. every dent has a story. most are the same story'], casual: ['is it always this warm or did I stand in it'], merchant: ['iron in, gold out. eventually'] },
    many: [
      'A mind the sparks|B what sparks?|A those. on your sleeve',
      'A:c you hold a hammer like a spoon|B:g it works like a spoon|A:c I believe you',
      'A how long does it take to learn this?|B:c I will tell you when I have|C then I will buy mine',
      'A who is next at the anvil?|B me|C me|A lovely. fight. I will wait',
      'A that is a big dent|B you should see the other one|A dent?|B no. the other fellow',
    ],
  },
  workbench: {
    here: true,
    one: ['sawdust in my hair, sawdust in my lunch', 'sanding. my arm has left without me', "Sawyers' Way smells of cut wood and it is the best smell in town", 'who keeps borrowing the good plane and returning the bad one'],
    by: { crafter: ['with the grain, always with the grain', 'a good joint makes no sound at all'], casual: ['I made a stick shorter. crafting!'], gatherer: ['I knew this plank when it was a tree'] },
    many: ['A does this look straight to you?|B from where?|A from anywhere', 'A hand me that clamp?|B this one?|A the one you are leaning on', 'A:c no, the other end|B this end?|A:c there are only two ends, {B}', 'A how many fingers do you have left?|B enough|C he counts them after every cut'],
  },
  hearth: {
    here: true,
    one: ['at the Hearth. nobody move, I have the warm spot', 'whatever is cooking, yes', 'smoke in my eyes, spoon in my hand. content', 'the Hearth fixes most things. the rest it feeds'],
    by: { crafter: ['stir slowly, taste often, blame the salt', 'low heat, long time. that is all cooking is'], grinder: ['eating. then fighting. then eating'], casual: ['I would live in this doorway'], gatherer: ['caught it, cleaned it, burned it. two out of three'], merchant: ['a hot meal is the only thing I never haggle over'] },
    many: [
      'A is that burning?|B it is browning|C it is on fire|B it is browning quickly',
      'A shove up, there is room|B there is not|C there is now',
      'A what are you cooking?|B dinner|A of what?|B hope',
      'A:g is it done?|B no|A:g is it done now?|C feed him before he starts on the furniture',
      'A who taught you to cook?|B hunger|C and it shows|B you ate two, {C}',
    ],
  },
  alembic: {
    here: true,
    one: ['drip. drip. drip. brewing is mostly watching', 'at the alembic. if I go green, do something', 'the trick is to breathe out near the still, never in', 'one drop too many and it is soup with opinions'],
    by: { crafter: ['cloudy is patience. clear is luck', 'write down what you did. future you is a stranger'], gatherer: ['all that picking and it fits in one little bottle'], casual: ['the bubbles are very pretty. is that bad?'] },
    many: ['A should it be that colour?|B what colour should it be?|A not that', 'A taste this|B no|C no|A cowards. ...oh. oh no', 'A how much is a pinch?|B:c less than you think|A too late'],
  },
  lodge: {
    here: true,
    one: ['at the Lodge. everything on the walls is looking at me', 'carving. small knife, small cuts, big smell', 'you get used to the smell up here. that is the worrying part'],
    by: { hunter: ['the Lodge keeps the old hunts better than we do', 'I nod to the big ones on the wall. manners'], casual: ['which one of these blinked'] },
    many: ['A did you hunt that yourself?|B:h with my own two hands|C and one bow|B:h and one bow', 'A which trophy is the ugliest?|B that one|C that is a mirror, {B}', 'A do they ever give you the creeps?|B:h only the ones I missed'],
  },
  tannery: {
    here: true,
    one: ['the tannery. you smell it, then you see it, then you smell it again', 'stitching with my nose shut', 'there is a reason this place is at the far end of town'],
    by: { crafter: ['scrape, soak, stretch, wait. nobody sings about the waiting'], hunter: ['good hide wants a clean shot and a slow knife'], casual: ['is it me or is it the vats'] },
    many: ['A how do you stand the smell?|B what smell?|A oh dear', 'A is this a glove or a hat?|B:c depends who is buying', 'A stand downwind, please|B of the vats?|A of you'],
  },
  contracts: {
    here: true,
    one: ['reading the board. every notice is somebody\'s bad week', 'at the board. small jobs, big jobs, and one I can not read', 'I like the board. it is the only list in town I did not write', 'pick a notice, any notice. preferably a near one'],
    by: { grinder: ['anything on here that needs hitting?'], gatherer: ['plenty of "bring me" on the board today. I am a bringer'], merchant: ['the board tells you what people lack. read it like a price'], casual: ['I read them all out loud in my head, with voices'] },
    many: ['A anything good up?|B define good|A near and easy|B then no', 'A you taking that one?|B thinking about it|C think faster, I am reading over your shoulder', 'A:g why is nobody ever asking for what I am good at?|B what are you good at?|A:g hitting|B it is the third one down'],
  },
  yard: {
    here: true,
    one: ['at the yard. chisel, dust, chisel, dust', 'stone does not care about your day', 'one block squared. my hands are square too now'],
    by: { crafter: ['tap where it wants to go. it always wants to go somewhere'] },
    many: ['A is it level?|B it is near level|A near is a word for horseshoes|B it is very near', 'A how heavy is that one?|B pick it up|A I asked so that I would not have to'],
  },
};

/** No place at the counter: they wait it out at a meeting spot, tools away. */
const FULL: Record<string, Talk> = {
  craft: {
    here: true,
    one: ['every place at the bench is taken. standing here looking useful', 'the bench is full. I will do my crafting in my head', 'waiting for a bench. again. I brought a sandwich this time', 'if anyone is nearly done at their bench: be nearly done faster'],
    by: { crafter: ['three at the bench and not one of them holding the file right', 'full up. fine. I sharpen, I wait, I judge'], casual: ['the bench is full, so I am free! wait, no, that is bad'] },
    many: ['A is the bench free?|B do I look like I am at it?|A you look like you are waiting|B then you have your answer', 'A how long have you been waiting?|B I had no beard when I started|C you still do not', 'A one more in front of me at the bench|B they all say one more|A I said it. it is a lie'],
  },
  trade: {
    here: true,
    one: ['can not get near the counter at the post. shouting my prices from here', 'the post is packed. I have been elbowed by experts', 'too many at the counter. trading from the back row', 'waiting for a gap at the post. there is no gap. there is only push'],
    by: { merchant: ['a crowd at the post is money. somebody else\'s, right now'], grinder: ['give me a wolf. a wolf does not push in'] },
    many: ['A is there a line for the post?|B there is a pile for the post', 'A busy in there?|B I went in with two sleeves|A ah', 'A who is holding everybody up?|B someone counting|C it is always someone counting'],
  },
};

/** Where they stand or walk in the streets, by the street's name in the plan (or the square's). `here` by nature. */
const STREET: Record<string, Talk> = {
  well_square: {
    one: ['Well Square. if you are lost, start here. if you are not, you will be', 'cutting across Well Square. somebody is always in the way and it is always me', 'all roads in this town end at the well sooner or later'],
    many: ['A meet at the well?|B I am at the well|A which side|B the wet side', 'A how do you find your way round this town?|B go to the well|C then ask someone|D then go back to the well'],
  },
  cartmarket: {
    one: ['the Cartmarket at this hour. bring elbows', 'three stalls, one road, a hundred opinions. I love the Cartmarket', 'bigger than Well Square and twice as loud'],
    by: { merchant: ['the Cartmarket has a sound when it is going well. this is nearly it'] },
    many: ['A lost you in the Cartmarket|B I was right behind you|A that is where I lost you', 'A Cartmarket or Well Square?|B:m Cartmarket. there is gold in it|C:w Well Square. there are places to sit'],
  },
  axle: {
    one: ['Axle Street, end to end. longer when you are carrying something', 'you can see the Bridge Gate all the way down Axle Street. it does not get closer, though', 'straightest street in town, and I still walked into someone on it'],
    many: ['A which way to the Bridge Gate?|B down Axle Street|A and then?|B then you are at it', 'A why is it called Axle Street?|B guess|C somebody broke one. ask the big one in the square'],
  },
  long_wait: {
    one: ['the Long Wait. good name. I have been walking it for ages', 'halfway down the Long Wait. it has been halfway for a while', 'carts, carts, and one goat\'s worth of smell. the Long Wait'],
    many: ['A why is it called the Long Wait?|B keep walking|A oh', 'A is this still the Long Wait?|B yes|A still?|B yes'],
  },
  nosebag: {
    one: ['taking Nosebag Lane. quieter round the back of the post', 'Nosebag Lane: iron rings in the wall and not one horse', 'short way to the Kindling Gate, this'],
    many: ['A where are you?|B Nosebag Lane|A where is that?|B behind the thing you are in front of'],
  },
  bell_yard: {
    one: ['Bell Yard. ringing in one ear, hammering in the other', 'passing the forge. free warmth', 'you can feel Bell Yard in your teeth'],
    many: ['A loud in Bell Yard|B what?|A I said it is LOUD|B no, thank you, I have eaten'],
  },
  wagon_row: {
    one: ['Wagon Row. not one straight wall in it and I would not change a brick', 'Wagon Row smells of soup. walking slower', 'mind your head on Wagon Row if you have a head at that height'],
    many: ['A who built Wagon Row, a snake?|B wagons|A snakes in wagons|B go home, {A}', 'A do you smell that?|B Wagon Row. supper|C whose?|B ours, if we are quick'],
  },
  tailboard: {
    one: ['Tailboard Lane. two people wide, if they like each other', 'got turned round on Tailboard Lane again. it is one lane. how'],
    many: ['A after you|B no, after you|C it is Tailboard Lane, one of you go'],
  },
  south: {
    one: ['down South Street. it goes south. finally a name that helps', 'South Street, then out by the Croft Gate. easy', 'whoever named South Street was having a tired day'],
    many: ['A which one is South Street?|B the one going south|A which way is south?|B oh dear'],
  },
  sawyers: {
    one: ["Sawyers' Way. sawdust, then the tannery. breathe early", "following Sawyers' Way by the nose. wood first, then regret"],
    many: ["A what is that smell?|B depends how far down Sawyers' Way you are|A far|B then: yes. that"],
  },
  quiet: {
    one: ['Quiet Street. shh', 'walking down Quiet Street in loud boots. sorry. sorry', 'I like it round the Backs. washing, cabbages, nobody selling anything'],
    many: ['A shh|B what|A Quiet Street|B oh. sorry|C WHAT'],
  },
  linen: {
    one: ['Linen Lane. got a wet sleeve in the face. not mine', 'somebody on Linen Lane owns a lot of socks'],
    many: ['A ducking under the washing on Linen Lane|B any good shirts?|A {B}, no'],
  },
  highside: {
    one: ['up on Highside. everyone here walks like they have a paper to sign', 'Highside. wiped my boots. twice', 'the Guild Hall makes me stand up straight. I resent it'],
    by: { merchant: ['Highside: more ink than gold, but the ink knows where the gold is'] },
    many: ['A what do they do up on Highside?|B write things down|C then write down that they wrote it down', 'A do I look tidy enough for Highside?|B no|A good'],
  },
  slack: {
    one: ['out on the Slack. you forget there is a wall round it', 'grass, wind, no walls in your face. the Slack is the best bit of town', 'the Slack: inside the wall and it still feels like getting out'],
    by: { gatherer: ['good soil on the Slack. somebody looks after it'], casual: ['lay down on the Slack for a minute. it was not a minute'] },
    many: ['A where is a good spot to sit?|B:w the Slack, under the big oak|C now everyone knows|B:w it is a big oak'],
  },
  home: {
    slots: 'n',
    one: ['good crowd in town. {n} of us round here at least', '{n} adventurers on one bit of paving. somebody say something clever', 'town is full. I count {n} from where I stand', 'busy today. {n} of us and one very patient street'],
    many: ['A there are {n} of us standing here|B doing what?|A standing|C it is going well', 'A {n} of us and nobody is working|B I am working|A on what|B on standing', 'A look at this lot. {n} heads, half a plan|B who has the half?|C not me'],
  },
};

/** A resident is a few steps away (out of doors, where their round has them). Adventurers' talk about them, never their words. */
const NEAR: Record<string, Talk> = {
  trader: {
    one: ['Sabeth Crane can price you by your boots', 'say good day to Sabeth Crane and she says a number back', 'never play cards with Sabeth Crane'],
    by: { merchant: ['Sabeth Crane is who I want to be when I grow up'], casual: ['Sabeth sighs at bags. kindly, I think'] },
    many: ['A is Sabeth always right about prices?|B yes|C and if you argue?|B then she is right slower', 'A is Sabeth polite when it is worthless?|B very|A then I have bad news about my hides'],
  },
  smith: {
    one: ['Hilde taps a blade once and knows its whole life', 'Hilde Toll listens to a helmet. LISTENS to it. then she tells you off', 'stood too near Hilde. warmed right through'],
    by: { crafter: ['watching Hilde work is a lesson. free, if you stay out of the way'], grinder: ['Hilde looks at a sword the way a healer looks at a leg'] },
    many: ['A is it bad when Hilde says nothing?|B yes|A and when she pats it?|B worse', 'A how does Hilde know it is cracked before she looks?|B:c the ring of it|A I heard a clang|B:c exactly'],
  },
  innkeeper: {
    one: ['Mother Ressa counts everyone who comes in. once you are counted, you are staying', 'you do not say no to Mother Ressa. you say "a small one, then"', 'when Ressa points the spoon, you sit down'],
    by: { casual: ['Ressa adopts people. nobody tell her I have a mother'], grinder: ['I will fight anything twice my size. I will not argue with Ressa'] },
    many: ['A I am not hungry|B say it quieter, Ressa is right there|A I am eating, I am eating', 'A does Ressa ever put that spoon down?|B no|C I think it is part of the arm', 'A who is scarier, a bear or Ressa?|B:h the bear lets you leave'],
  },
  apothecary: {
    one: ['never tell Dorcas Venn you slept badly unless you want a list', 'one does not argue with Dorcas Venn about how many', 'Dorcas counts draughts on belts. mine makes me nervous every time I pass'],
    many: ['A Dorcas always tells you how many|B how many of what?|A ask and she tells you twice', 'A:g I feel fine|B Dorcas is looking at you|A:g I feel less fine'],
  },
  vault_clerk: {
    one: ['Linus checks every lock twice, then checks that he checked. sleep well, everyone', 'if Linus is counting, do not breathe. do not even wave', 'if Linus says it is there, it is there. twice'],
    by: { merchant: ['say what you like about Linus, my shelves have never been a copper out'] },
    many: ['A can I say hello to Linus?|B not while he is counting|A when is he not counting?|B good point', 'A how many keys does Linus carry?|B he will tell you|C do not ask unless you have the afternoon'],
  },
  gate_wardens: {
    one: ['ask Wilf the way and you get two answers. both right. Tib\'s is better', 'I could listen to Wilf and Tib disagree all day', 'nod to the wardens: one nods back, one corrects the nod'],
    by: { hunter: ['always tell Tib what the road is like. she writes it down, and it is worth writing'] },
    many: ['A do Wilf and Tib ever agree?|B once|C they argued about which day it was', 'A should I ask the wardens?|B which one?|A both|B then you will need to sit down'],
  },
  courier: {
    one: ['Kit Arley: just gone past, or about to', 'you do not thank Kit. you thank the air where Kit was', 'red scarf, small dust cloud: that is Kit'],
    many: ['A have you seen Kit?|B yes|A where?|B no idea. it was quick', 'A I am lost|B ask Kit|A Kit was here a moment ago|B Kit is always here a moment ago'],
  },
  registrar: {
    one: ['Archivist Pell wrote something down as I walked by. now I need to know what', 'said good morning to Pell. it has been noted', 'Pell can close a book at you'],
    by: { casual: ['asked Pell how the day was going. there is a form'], merchant: ['Pell reads the small print out loud. I have never felt so safe or so tired'] },
    many: ['A does Pell ever smile?|B it is on file|A since when?|B page nine', 'A what is Pell writing?|B you, asking that|C and me, laughing', 'A is Pell cross with me?|B no, that is the face|A and when cross?|B same face, thicker pen'],
  },
};

// (talk of the spot, as at a counter: those who answer stand there too)
for (const t of [...Object.values(STREET), ...Object.values(NEAR)]) t.here = true;

/** By a gate, going out or coming in. `{place}`: where they are bound, or where they come from. */
const GATE: Record<string, Talk> = {
  out: {
    slots: 'gate place',
    one: ['out by the {gate}. {place}, here I come', 'at the {gate}. checked my food. checked it again. off we go', 'last look at town from the {gate}. {place} next', '{gate}, then {place}. see you all on the other side of supper'],
    by: { grinder: ['{gate}. {place}. swords out, gentlemen and others'], hunter: ['slipping out by the {gate}. quieter that way'], gatherer: ['through the {gate} with my gloves on and big plans'], merchant: ['out by the {gate}. if I am not back, my prices stand'], casual: ['left by the {gate}. was that the right gate?'], crafter: ['out by the {gate}. the bench can miss me for an hour'] },
    many: ['A heading out by the {gate}|B where to?|A {place}|B bring me something|C bring yourself back', 'A anyone else going out by the {gate}?|B not this time|A your loss|B your boots', 'A off to {place}, then|B food?|A yes|C draughts?|A ...one moment', 'A {gate}. deep breath|B it is only {place}|A that is why the breath'],
  },
  back: {
    slots: 'gate',
    one: ['back in by the {gate}. missed the paving. never thought I would say that', '{gate}! walls! soup!', 'in through the {gate}, mostly whole', 'nothing looks as good as the {gate} from the outside'],
    by: { gatherer: ['back through the {gate}. every bit of me is outdoors-coloured'], grinder: ['back by the {gate}. some of this is not my blood'], merchant: ['in by the {gate} and straight to the counter'], casual: ['found the {gate} again! all by myself!'] },
    many: ['A back in town|B how was it?|A long|C you smell of it', 'A who left the {gate} so far from the Hearth?|B the wall did|A move the wall', 'A made it. {gate}|B all of you?|A let me count. yes'],
  },
};

/** The marks of the town, by how they look now. `{n}`: goods still missing until it is whole. */
const MARK: Record<string, Talk> = {
  gate0: {
    slots: 'n',
    one: ['the Bridge Gate is still hanging off one hinge. {n} iron bars would see to it', '{n} bars and that gate would shut like a gate', 'every time I walk under that Bridge Gate I walk a bit faster', 'Hilde is taking iron bars for the gate hinges. {n} to go, somebody said, and it was right'],
    by: { crafter: ['{n} iron bars for the hinges. that is an honest number. I have made worse for less'], merchant: ['{n} iron bars. somebody rich should be embarrassed'], casual: ['is the gate meant to lean like that'] },
    many: ['A does that gate even close?|B in spirit|C it wants {n} iron bars and a kind heart', 'A:g I could hold the gate up|B forever?|A:g no. {n} bars, then', 'A who is mending the Bridge Gate?|B everyone|A so nobody|C {n} bars left. bring some', 'A I walked under the gate and it creaked|B it creaks at everyone|A it creaked at ME'],
  },
  gate2: {
    one: ['look at that. the Bridge Gate hangs straight', 'the hinges on the Bridge Gate do not even squeak. I tried', 'good solid gate, that. I sleep better'],
    many: ['A the gate shuts properly now|B I miss the creak|C nobody misses the creak'],
  },
  gate1: { slots: 'n', one: ['the gate hinges are wearing again. {n} bars would do it', 'heard the Bridge Gate groan. it is asking for iron. {n}, by the look'], many: ['A is the gate creaking again?|B {n} bars and it will stop|A and until then?|B it creaks'] },
  awnings0: { slots: 'n', one: ['you can count the sky through those awnings'], many: ['A is it an awning if it does not awn?|B {n} hides and it will'] },
  awnings1: {
    slots: 'n',
    one: ['the stalls could do with new awnings. {n} hides, Sabeth reckons', 'those awnings are more hole than cloth. hides wanted, {n} of them', 'if you have rough hides and a good heart: the awnings, {n} to go', 'stood under an awning. got the weather anyway'],
    by: { hunter: ['{n} hides for the awnings. that is a week of rude boars. I can do some'], merchant: ['nobody haggles well with the sun in their eyes. {n} hides, friends'], casual: ['I like the holes. you can see what the sky is up to. fine, {n} hides, I know'] },
    many: ['A is that awning mended yet?|B {n} hides to go|A it said that before|B it said more before', 'A I have some spare hides|B:m I will buy them|C the awnings will take them|B:m ...awnings first, then', 'A what is this patch made of?|B another patch|C it is patches all the way up'],
  },
  awnings2: { one: ['new awnings on the stalls. the whole square looks washed', 'proper shade in the Cartmarket at last'], many: ['A the awnings look good|B some of those were my boars|A they never looked better'] },
  lamps0: { slots: 'n', one: ['half the street lamps are sulking. tapers would help'], many: ['A dark street, that|B {n} tapers short of a bright one'] },
  lamps1: {
    slots: 'n',
    one: ['the street lamps want tapers. {n} more and we could see our feet', 'walked into a post. I blame the lamps. {n} tapers would fix the lamps', '{n} tapers for the lamps. small thing to carry, big thing to have'],
    by: { crafter: ['tapers are quick work. {n} for the lamps. an evening, between a few of us'], casual: ['the dim lamps are cosy. until you meet a bucket'] },
    many: ['A who looks after the lamps?|B we do, if we bring tapers|A how many?|B {n}', 'A what did I just step in?|B can not see|C {n} tapers and you would know|A maybe leave it'],
  },
  lamps2: { one: ['every lamp lit. the town looks like a birthday', 'you could read by the street lamps now. I did. it was a price list'], many: ['A look at the lamps|B I am looking|C I can see what I am eating. mixed feelings'] },
};
MARK.whole = {
  slots: 'who',
  one: ['three cheers for {who}. that is how you mend a town', '{who} is on the list of givers. drinks are on us', 'that got finished because {who} and a few others kept turning up. noted'],
  many: ['A it is mended! it is actually mended|B who do we thank?|A {who}, for a start|C and everyone\'s knees'],
};

/** The common pot at the Hearth. */
const POT: Record<string, Talk> = {
  empty: {
    one: ['the common pot is empty. I looked in and it echoed', 'nothing in the common pot. somebody has a spare fish, surely', 'an empty pot is the saddest thing in town'],
    by: { gatherer: ['pot is empty. right. where is my rod'], grinder: ['who ate the pot. who. own up'] },
    many: ['A what is in the pot?|B pot|A just pot?|B just pot', 'A the common pot is empty|B I had one bowl!|C we all had one bowl|A I see how it happened'],
  },
  some: {
    slots: 'n',
    one: ['{n} bowls in the common pot. I am being very strong about it', 'there is something in the pot at the Hearth. {n} bowls of it', 'the pot is going. {n} bowls. bring a fish, take a bowl, everybody wins'],
    by: { crafter: ['{n} bowls in the pot and it only wants a little salt'], casual: ['{n} bowls. I do not know what is in it and I do not want to know'] },
    many: ['A is there anything in the pot?|B {n} bowls|A of?|B yes', 'A {n} bowls left|B and how many of us?|A more than that|C I am walking faster', 'A what goes in the common pot?|B:a what you can spare|C:g what you can catch|A so, everything'],
  },
  full: {
    slots: 'n',
    one: ['the pot is nearly over the brim. {n} bowls! who has been so kind', '{n} bowls in the common pot. nobody is allowed to be hungry today'],
    many: ['A {n} bowls in the pot!|B {n}?|C I will get my big spoon', 'A somebody has filled the pot|B a lot of somebodies|A then a lot of thanks'],
  },
  by: {
    slots: 'who',
    one: ['{who} put something in the pot. good sort, {who}', 'whatever {who} gave the pot, it is working', 'a kind word for {who}, who feeds people without making a speech'],
    many: ['A who filled the pot?|B {who} did some of it|C then {who} gets the good chair', 'A {who} gave to the pot|B what did you give?|A ...moral support|C it needs salt'],
  },
};

/** What the town has just heard (the residents' news rows, ten minutes at most). Never told by the one it is about. */
const NEWS: Record<string, Talk> = {
  forge: {
    slots: 'who item',
    one: ['{who} just made {item} at the forge. I saw it still glowing', 'did you see what {who} pulled off the anvil? {item}', '{item}, by {who}. somebody has been practising'],
    by: { crafter: ['{who} made {item}. clean work. I looked for a fault. I am still looking'], merchant: ['{item} by {who}. do they know what that is worth? do not tell them'], grinder: ['{item}, made by {who}. I would like to hit something with that'] },
    many: ['A {who} made {item}!|B {who} did?|C I taught {who} that|B you did not', 'A how does {who} do it?|B:c patience|C:g big arms|D both', 'A {item}, fresh off the anvil. {who}, take a bow|B:c the smith bows after it is paid for'],
  },
  alembic: {
    slots: 'who item',
    one: ['{who} brewed {item}. the good stuff', '{item} from {who}. I could smell it from the lane', 'somebody is brewing properly today. {who}, {item}. respect'],
    many: ['A {who} just brewed {item}|B on purpose?|A apparently', 'A {item}? who made that?|B {who}|A and still has both eyebrows?|B both'],
  },
  pot: {
    slots: 'who qty mat',
    one: ['{who} just dropped {qty} {mat} in the pot. that is supper sorted', 'saw {who} feed the pot. {qty} {mat}. did not even make a fuss', '{qty} {mat} for everyone, from {who}. some people are alright'],
    many: ['A {who} gave {qty} {mat} to the pot|B to all of us?|A to all of us|C I like {who}', 'A smells better already|B {who} put {mat} in it|A bless {who}'],
  },
  mark: {
    slots: 'who qty mat what',
    one: ['{who} brought {qty} {mat} for {what}. one step nearer', 'that was {who}, with {mat} for {what}. good', '{what}: {qty} {mat} nearer, thanks to {who}'],
    many: ['A {who} just gave {mat} for {what}|B now I feel bad|A then bring some|B now I feel worse', 'A slowly, slowly, {what}|B who was it this time?|A {who}|C put {who} on the list'],
  },
  beast: {
    slots: 'who beast',
    one: ['{beast} is down. {who} did it. it is all anyone is talking about', 'they got {beast}! well fought, {who}', '{who} against {beast}, and {who} walked home. what a day', 'the road breathes easier without {beast}. thank {who}'],
    by: { grinder: ['{who} got {beast}. I had plans for {beast}. fine. good. well done'], hunter: ['{beast}, taken by {who}. I want to hear how. slowly, with all the details'], merchant: ['{beast} down. the carts will like that. well done {who}'], casual: ['somebody beat {beast}?? {who}, can I touch your sword', 'I met {beast} once. from a tree. well done {who}'] },
    many: ['A {beast} is down!|B who?|A {who}|C somebody get {who} a chair', 'A did you hear about {beast}?|B what now?|A nothing now. {who} happened', 'A:h {who} brought down {beast}|B with what?|A:h nerve, mostly', 'A will {beast} be back?|B they always come back|C not today, thanks to {who}'],
  },
  fall: {
    slots: 'who mob',
    one: ['{who} went down to a {mob}. everyone be nice for five minutes', 'a {mob} got {who}. watch yourselves out there', '{who} is back and not talking about the {mob}'],
    by: { crafter: ['a {mob} got {who}. bring the armor to somebody, {who}, before you go again'], hunter: ['{who} and a {mob}. give them room, eat first, that is all it takes'] },
    many: ['A never turn your back on a {mob}|B is that what {who} did?|A that is what we all did, once', 'A a {mob} put {who} on the floor|B:g where is it now?|A why?|B:g no reason. where'],
  },
};

/** The same news from one who was not there (chatfolk.ts): each says it is hearsay. */
const HEARD: Record<string, Talk> = {
  forge: {
    slots: 'who item',
    one: ['I heard {who} made {item}. somebody has been at it', '{item}, by {who}, or so I heard. I want to see it', 'there is {item} new off the anvil, I heard. {who} did it'],
    many: ['A I heard {who} made {item}|B {who} did?|A that is what I heard', 'A I heard about a new {item}|B whose?|A {who}|C good for {who}'],
  },
  alembic: {
    slots: 'who item',
    one: ['I heard {who} brewed {item}. the good stuff', '{item} from {who}, I heard. respect', 'somebody is brewing properly, I heard. {who}, {item}'],
    many: ['A I heard {who} just brewed {item}|B on purpose?|A I did not hear that part'],
  },
  pot: {
    slots: 'who qty mat',
    one: ['I heard {who} dropped {qty} {mat} in the pot. that is supper sorted', '{qty} {mat} for the pot from {who}, I heard. some people are alright', 'I heard the pot got {qty} {mat} from {who}. good'],
    many: ['A I heard {who} gave {mat} to the pot|B to all of us?|A to all of us|C I like {who}'],
  },
  mark: {
    slots: 'who qty mat what',
    one: ['I heard {who} brought {qty} {mat} for {what}. one step nearer', '{what}: {qty} {mat} nearer, thanks to {who}. or so I heard'],
    many: ['A I heard {who} gave {mat} for {what}|B now I feel bad|A then bring some|B now I feel worse'],
  },
  beast: {
    slots: 'who beast',
    one: ['I heard {beast} is down. {who} did it', 'I heard they got {beast}! well fought, {who}', '{who} got the better of {beast}, I heard. what a day'],
    many: ['A I heard {beast} is down|B who did it?|A {who}|C somebody get {who} a chair', 'A I heard {who} brought down {beast}|B with what?|A nerve, I expect'],
  },
  fall: {
    slots: 'who mob',
    one: ['I heard {who} went down to a {mob}. be nice for five minutes', 'I heard a {mob} got {who}. watch yourselves out there', '{who} and a {mob}, I heard. the {mob} won'],
    many: ['A I heard a {mob} got {who}|B is {who} alright?|A the pride took the worst of it'],
  },
};

/** The realm's own beasts, near by or in hand; and the named ones while they are up. */
const KIND: Record<string, Talk> = {
  stonebrow_ram: {
    slots: 'mob',
    one: ['{mob}s: head down means move. sideways. now', 'been knocked flat by a {mob}. admired the sky for a bit', 'a {mob} does not turn well. I do. barely', 'do not stand in front of a {mob}. do not stand behind me either', 'that thump was a {mob} missing me'],
    by: { hunter: ['wait for a {mob} to charge past, then take your shot. it needs a long time to feel silly'], grinder: ['headbutted a {mob} back. do not recommend it'], casual: ['the {mob} looked at me and scraped its foot. is that hello?'], gatherer: ['a {mob} is standing exactly where I want to dig'], crafter: ['{mob} horn against my buckler. the buckler has a new shape'], merchant: ['a {mob} charges more than I do'] },
    many: ['A how do you dodge a {mob}?|B late|C to the side|B yes, late and to the side', 'A a {mob} just ran past me|B at you|A at me, then past me|C best way round', 'A why is it called a {mob}?|B stand in front of one|A ow. oh', 'A:g who wins, me or a {mob}?|B the hill|C always the hill'],
  },
  shingle_urchin: {
    slots: 'mob',
    one: ['picking {mob} spines out of my sleeve. again', 'a {mob} throws its spines. nobody told me. I am telling you', 'if the shingle looks prickly, that is a {mob}', 'keep moving near a {mob}. standing still is asking for it'],
    by: { gatherer: ['reached for a shiny stone. it was a {mob}'], hunter: ['a {mob} shoots back. the cheek'], casual: ['the {mob} is actually quite pretty. OW'] },
    many: ['A trod on a {mob}|B which foot?|A both, by the end', 'A how do you fight a {mob}?|B from behind a rock|C from behind {B}', 'A:c what do I do with forty spines?|B whose spines?|A:c they were a {mob}\'s. now they are my coat\'s'],
  },
  hollin_stag: {
    slots: 'mob',
    one: ['a {mob} sweeps those antlers like a scythe. stay out of the curve', 'saw a {mob} in the trees. stood very still. so did it. it won', 'nothing that big should be that quiet. {mob}s', 'a {mob} is all grace until you are in the way'],
    by: { hunter: ['the {mob} hears you first, smells you second, forgives you never', 'step in under the antlers, not back. with a {mob}, back is where they reach'], grinder: ['took an antler to the ribs. good {mob}. strong {mob}'], casual: ['the {mob} is the prettiest thing that ever chased me'] },
    many: ['A there is a {mob} on the path|B go round|A it is a very wide {mob}', 'A do {mob}s always look that proud?|B you would too|C with a hat like that', 'A:h close in on a {mob}, that is the trick|B close?|A:h closer than you like|C I do not like any of it'],
  },
  reedback_snapper: {
    slots: 'mob',
    one: ['a {mob} shut itself in and I stood there hitting a rock. for a while', 'when a {mob} tucks in, stop swinging. have a drink. wait', 'that is not a mossy stone. that is a {mob}', 'patience beats a {mob}. I ran out first'],
    by: { hunter: ['wait for the {mob} to look out. everything looks out in the end'], grinder: ['who taught a {mob} to hide. come out and be hit'], gatherer: ['sat down on a stone by the reeds. {mob}. we both screamed'], casual: ['knocked on a {mob}. nobody home'], crafter: ['a {mob} shell would make a fine door. it certainly shuts like one'] },
    many: ['A how do you open a {mob}?|B wait|A and then?|B quickly', 'A the {mob} has gone in|B so?|A so now we both sit here', 'A:g I hit a {mob} for an hour|B and?|A:g and then it opened. and bit me'],
  },
  whinhare: {
    slots: 'mob',
    one: ['stood still for a {mob} so long that a bird sat on me', 'one {mob} saw me and they ALL left. I felt very unpopular', 'a {mob} can hear me think. so I try not to', 'nearly had a {mob}. it is always nearly'],
    by: { hunter: ['ears down, walk. ears up, stop. a {mob} teaches you patience or nothing'], grinder: ['ran after a {mob}. ran after it again. it got tired first. just'], casual: ['the {mob} and I looked at each other for a while. then it had somewhere to be'], gatherer: ['bent down for a flower and six ears came up. {mob}s'], merchant: ['a {mob} leaves faster than a customer who has seen the price'] },
    many: ['A shh|B what|A {mob}s|C WHERE|A gone, now', 'A how close did you get to the {mob}?|B close|A how close?|B I saw where it had been', 'A:h chase a {mob} twice and it stops running|B and then?|A:h then it kicks|C I would too'],
  },
  filchbrock: {
    slots: 'mob',
    one: ['a {mob} went by with something in its mouth. it did not stop to explain', 'a {mob} has a spoon, a button and half a comb. I have one of those', 'what does a {mob} want with a honeycomb. no, really', 'the {mob} looked at me, looked at the hole, and I knew who was going to win'],
    by: { hunter: ['find the hole. then the {mob}. in that order, or not at all'], grinder: ['waited at a hole for a {mob}. it waited too. I had more snacks'], casual: ['I let the {mob} go by. it looked so pleased with itself'], gatherer: ['a {mob} got to the honey before I did. it did not even have a basket'], merchant: ['a {mob} knows what is worth picking up. I have had worse partners'] },
    many: ['A what has the {mob} got?|B something nice|A how do you know?|B look how fast it is going', 'A I nearly had the {mob}|B where did it go?|A down a hole|B and you?|A I do not fit', 'A:h stand on the hole|B and the {mob}?|A:h it has to go past you|C I have seen its teeth. I would let it'],
  },
  cairnback: {
    slots: 'mob',
    one: ['counted the cairns going up. counted them coming down. one was a {mob}', 'sat on a {mob} to eat. it let me finish', 'the path marker followed us last night. {mob}', 'you can tell a {mob} from a cairn. the cairn does not mind'],
    by: { hunter: ['a {mob} by day is half stone. you can wake it that way. bring a spare edge'], grinder: ['waited all afternoon for a {mob} to be a {mob}'], casual: ['I put a stone on top of a {mob} for luck. it put it back'], gatherer: ['nice heap of loose stone up there. it was not loose. it was a {mob}'], merchant: ['sold a man a map of the cairns. he is back. he says the {mob}s are not on it'] },
    many: ['A is that a {mob}?|B no, a cairn|A it was over there before|B then yes', 'A let us rest by that heap|B what time is it?|A nearly dark|B that is a {mob}. let us not', 'A:g hit it and hit it. nothing|B and then?|A:g then it got up|C ah|A:g yes. ah'],
  },
  slagyoke: {
    slots: 'mob',
    one: ['two {mob}s, one chain. count both before you start', 'a {mob} by itself looks lost. I still ran', 'heard a chain go tight behind me. jumped. {mob}s', 'put a tree between you and the {mob}s. let the tree argue'],
    by: { hunter: ['step out wide when the {mob}s part. wider than that'], grinder: ['dropped one {mob}. the other just slowed down. did not like that'], casual: ['I thought the {mob}s were making room for me. how polite. no'], gatherer: ['the stump I was saving has a chain round it now. and two {mob}s'], merchant: ['forty links of good chain on that hill. a {mob} at each end. no sale'] },
    many: ['A why are the {mob}s walking apart?|B run|A which way?|B sideways', 'A who hitched the {mob}s?|B nobody living|C then who unhitches them?', 'A:h get a tree in the way of a {mob} chain|B and then?|A:h then take your time'],
  },
  beastUp: {
    slots: 'beast',
    one: ['{beast} is up and about. tell the new ones', 'nobody has dealt with {beast} yet. looking at you, strong people', 'they say {beast} is out there again. I say: good, stay there'],
    by: { grinder: ['{beast}. one of these days. bring friends'], hunter: ['somebody ought to go and have a word with {beast}. several somebodies'], casual: ['if anyone meets {beast}, say I am out'], merchant: ['{beast} on the loose is bad for the road and the road is good for me. so. anybody?'] },
    many: ['A is {beast} still out there?|B still out there|A alright. staying in here', 'A:g who wants to go after {beast}?|B how many of us?|A:g how many do you have?', 'A what is {beast} like?|B big|C cross|B and quick|A I meant as a person'],
  },
};

/** The lands past the gates, and the small places on their roads. */
const LAND: Record<string, Talk> = {
  A: { one: ['the Vale is showing off today. grass, trees, not much trying to eat me', 'good soft walking, the Vale', 'you never quite lose the smell of cut grass in the Vale'], many: ['A the Vale is the friendly bit, right?|B friendlier|C friendly-ish'] },
  B: { one: ['the Levels: water on the left, water on the right, water in the boots', 'flat as a plate out on the Levels. you can watch your lunch coming for an hour', 'reeds higher than my hat. lost the road twice'], by: { gatherer: ['good fishing on the Levels if you do not mind being part of the water'] }, many: ['A how wet are the Levels?|B yes', 'A is there a dry path across the Levels?|B there was|C I was on it'] },
  C: { one: ['out on the Shore. wind took my hat. the hat looked happy', 'you can hear the sea before you can see it on the Shore', 'salt on my lips, gulls in my lunch', 'long cliffs, short tempers. mind the edge'], by: { casual: ['sat on a cliff and looked at the sea for a bit. big'], hunter: ['the wind on the Shore ruins every shot. aim at next week'] }, many: ['A what is the Shore like?|B windy|C what?|B WINDY', 'A a gull stole my bread|B they do that|A it looked me in the eye'] },
  E: { one: ['Briarholt. everything has thorns, including the shade', 'you do not walk through the Briarholt, you negotiate', 'left half my cloak on the Briarholt. it can keep it', 'dark under those oaks even at noon'], by: { hunter: ['the Briarholt goes quiet just before it stops being quiet. listen for that'], gatherer: ['good oak in the Briarholt, if you can reach it'] }, many: ['A is there a path through the Briarholt?|B many|A which one is right?|B none of them', 'A something snapped behind me|B a twig?|A I hope a twig'] },
  G: { one: ['ash to the ankles in the Reach. my socks are a new colour', 'the Reach is warm in the wrong places', 'nothing grows out in the Reach except tempers'], by: { grinder: ['the Reach. everything in it hits back. lovely'] }, many: ['A how is the Reach?|B grey|A and?|B hot and grey'] },
  H: { one: ['up on the Kilnback. do not look down. do not look up either', 'one long ridge and the wind owns all of it'], many: ['A how high is the Kilnback?|B high enough to regret'] },
  sallowmere: { one: ['Sallowmere: everything on legs, including the houses', 'warm fire at Sallowmere, cold feet everywhere else', 'you can hear frogs from every bed in Sallowmere'], many: ['A anyone else at Sallowmere?|B if you can hear the frogs, yes'] },
  gullwick: { one: ['Gullwick. fish, rope, fish', 'the gulls run Gullwick. the people just live there', 'good bread in Gullwick, if you eat it with your back to a wall'], many: ['A how is Gullwick?|B it blew away|C it always comes back'] },
  hollin_cross: { one: ['Hollin Cross. woods on every side and a fire in the middle. good', 'made it to Hollin Cross with most of my cloak', 'everybody at Hollin Cross is on the way to somewhere else'], many: ['A stopping at Hollin Cross for a bit|B how are the woods?|A close'] },
  lampwrights_landing: { one: ["Lampwright's Landing. at last, a dry plank", "you can see the lights of the Landing long before your feet believe it"], many: ['A the Landing! dry boots!|B dry-ish|A dry-ish boots!'] },
  harpstead: { one: ['Harpstead. wool, wind, more wool'], many: ['A cold in Harpstead?|B bring wool|A they have wool|B then bring money'] },
  beaconhold: { one: ['Beaconhold. all wall and no small talk'], many: ['A how is Beaconhold?|B tall'] },
};

/** On a long road between two hubs, away from both. */
const ROAD: Record<string, Talk> = {
  long: {
    slots: 'place',
    one: ['nothing but road for a while now. good road, though', 'one foot, then the other foot. that is the whole secret of roads', 'long way to {place}. I have named the clouds', '{place} can wait for one more biscuit', 'you learn a lot about your boots on the way to {place}'],
    by: { merchant: ['every empty mile to {place} is why things cost what they cost'], hunter: ['roads are easy tracking. everybody goes the same way and nobody looks down'], casual: ['singing on the road. there is nobody here to stop me'], grinder: ['road is too quiet. somebody attack me'] },
    many: ['A what do you do on a long road?|B count|C sing|D count until {C} stops singing', 'A still walking|B to where?|A {place}|B still?|A STILL walking', 'A do you take the road or cut across?|B:h across|C:m the road. always|A and who gets there first?|C:m the one who gets there', 'A saw your boot prints, {B}|B how did you know they were mine?|A they stopped at every bush'],
  },
  home: {
    slots: 'place',
    one: ['on the way home to {place}. I can nearly smell the soup', 'turning back for {place}. my feet voted', 'back to {place}. walking like a very old person', '{place} by supper, if nothing with teeth objects'],
    by: { gatherer: ['sore back, road home, soup at the end of it. perfect day'], merchant: ['back to {place}. somebody warm the counter'], grinder: ['going home to {place}. ran out of things to hit, or arm to hit them with'] },
    many: ['A heading back to {place}|B keep me a seat|A keep me one, you are closer', 'A coming home|B bring anything?|A myself|C we had hoped for bread'],
  },
  bridge: {
    one: ['on the bridge. stopped to look at the water. everybody does', 'spat off the bridge. it is tradition. it is mine, anyway'],
    many: ['A do you stop on the bridge too?|B always|C why?|A look down|C ...oh, nice'],
  },
};

/** Every cause of the realm, by name. */
export const TOWN_TALK: TalkBank = {
  ...under('at', AT), ...under('full', FULL), ...under('street', STREET), ...under('near', NEAR), ...under('gate', GATE), ...under('mark', MARK),
  ...under('pot', POT), ...under('news', NEWS), ...under('heard', HEARD), ...under('kind', KIND), ...under('land', LAND), ...under('road', ROAD),
  ...REALM_TALK,
};
