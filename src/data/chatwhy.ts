/**
 * Why somebody bought: the words for a trade that was really made at the Trading Post, by the reason that was true of it at
 * that moment (game/tradewhy.ts reads it off the book). `many`: the two of the trade talk it over, `A` the buyer and `B` the
 * seller. `one` and `by`: the buyer's own word on it. Every line may use `{mat}`, `{qty} {mat}` and `{price}`g each; the slots of
 * the reason itself stand beside it. The rules of a line: the head of chattalk.ts.
 */
import type { TalkBank } from './chattalk';

export type Why = 'up' | 'down' | 'under' | 'over' | 'last' | 'plenty' | 'waited' | 'use' | 'friend' | 'rival' | 'home' | 'heap';
/** The slots every one of these has. */
export const WHY_SLOTS = 'mat qty price';

export const WHY: Record<Why, TalkBank[string]> = {
  // dearer than a day ago: `{was}`g then
  up: {
    slots: `${WHY_SLOTS} was`,
    one: [
      '{price}g for {mat}. it was {was} yesterday. I paid anyway and I am not proud',
      '{mat}: {was}g yesterday, {price}g today, and I still wanted some',
      'note to self: {mat} was {was}g yesterday. buy things yesterday',
      '{qty} {mat}. at {was}g it was a purchase, at {price}g it is a story',
      '{mat} went from {was}g to {price}g in a day. I got on halfway up, I hope',
      'bought {mat} on the climb. {was}g, then {price}g, then me',
      '{price}g each, up from {was}. the {mat} did not get any bigger',
      'somebody paid {was}g for {mat} yesterday and is being quiet about it',
    ],
    by: {
      merchant: ['{mat}, {was}g yesterday, {price}g now. I bought. draw your own conclusions, I did', 'never chase a price, they say. {mat}, {price}g. I jogged'],
      crafter: ['the bench does not care that {mat} was {was}g yesterday. the bench has no purse', '{mat} up to {price}g. I will be sawing, hammering and stirring very carefully'],
      gatherer: ['{price}g for {mat}, up from {was}. next time I do my own bending'],
      grinder: ['{mat} was {was}g yesterday. {price}g now. no time to be sad about it'],
      casual: ['is it me or was {mat} {was}g yesterday? it was me. it was also {was}g'],
    },
    many: [
      'A {price}g? it was {was} yesterday|B you should have come yesterday',
      'A {was}g yesterday, {price}g today|B prices walk. I only follow them|A follow them downhill some time',
      'A what happened to {was}g?|B yesterday happened to it',
      'A {price}g for {mat}. it was {was} a day ago|B I know|A and you are sorry|B I am {price}g sorry',
      'A up from {was}g. I blame you|B blame whoever took the cheap ones|A where are they?|B ahead of you',
      'A:m {was} to {price} in one day. a handsome climb|B handsome for one of us|A:m I know which',
      'A:c I liked {mat} better at {was}g|B funny, I like this side of it',
      'A if I had come a day sooner?|B {was}g|A do not tell me things like that',
      'A still climbing?|B {was} yesterday, {price} now. you tell me|A I would rather not',
      'A:g {price}g, fine, done|B it was {was} yesterday|A:g I did not need to hear that',
      'A a day ago this was {was}g|B a day ago we were all younger',
      'A:w is {price}g a lot for {mat}?|B it was {was} yesterday|A:w so, yes|B so, yes',
      'A your {mat} has ideas above its station, {B}|B {was}g was the old station',
      'A:h I have fought things more reasonable than {price}g for {mat}|B did they give change?',
    ],
  },
  // cheaper than a day ago
  down: {
    slots: `${WHY_SLOTS} was`,
    one: [
      '{mat} was {was}g yesterday. {price}g today. sometimes being late is a plan',
      'one day late to market, and {mat} is down from {was}g to {price}. I will call it wisdom',
      '{price}g each for {mat}. yesterday that bought you a look at one',
      '{qty} {mat} at {price}g. if you paid {was} yesterday, please do not read this',
      '{mat} dropped from {was}g to {price}g, so I did my part and stood underneath',
      'the {mat} got cheaper overnight and nobody told my purse. told it now',
      'to everyone who bought {mat} at {was}g: thank you for going first',
      '{was}g yesterday, {price}g today. {mat} is having a worse week than I am',
    ],
    by: {
      merchant: ['{mat} down to {price}g from {was}. buy the sulk, sell the smile', 'somebody panicked with a bag of {mat}. I was standing nearby, {price}g in hand'],
      crafter: ['{mat} at {price}g, down from {was}. now I can afford to make mistakes'],
      hunter: ['{mat}, {price}g, was {was}. finally something came down without a fight'],
      casual: ['{mat} for {price}g! yesterday it was {was}! I did nothing right and it worked'],
    },
    many: [
      'A {price}g? it was {was} yesterday|B please do not say it out loud',
      'A down from {was}g. are you well, {B}?|B I had a bag to empty|A bless your bag',
      'A yesterday {mat} was {was}g|B yesterday I had hopes',
      'A it was worth waiting a day|B for you|A for me, yes',
      'A:m {was} down to {price}. will it go lower?|B do I look like I want it lower?',
      'A you could have had {was}g for this yesterday|B you are a cruel sort of customer|A I paid, did I not?',
      'A:w so {mat} is just cheap now?|B for now|A:w I love "for now"',
      'A:c at {price}g I can spoil one or two|B at {was}g?|A:c at {was}g I hold my breath',
      'A what did {mat} do to deserve {price}g?|B there was a lot of it, suddenly|A that will do it',
      'A {was}g yesterday, {B}. shall I feel bad?|B a little, if you have the time',
      'A:g {price}g each. good. more tomorrow?|B at this rate you can have me with it',
      'A I will not haggle|B at {price}g, after {was}? I should think not',
    ],
  },
  // the next one on the shelf is dearer: `{who}`, at `{ask}`g
  under: {
    slots: `${WHY_SLOTS} who ask`,
    one: [
      '{who} wants {ask}g for {mat}. I paid {price}. sorry, {who}',
      '{mat} for {price}g, with {who} sitting at {ask}. have a think, {who}',
      'took the {mat} at {price}g. {who}, yours is next, once it stops being {ask}g',
      'the gap between {price}g and {ask}g is called {who}',
      '{price}g, not {ask}. read the whole list, friends. {who} hopes you will not',
      'if {who} wonders why the {mat} is still there at {ask}g: {price}g is why',
    ],
    by: {
      merchant: ['{who} asks {ask}g, I paid {price}. one of us has read the book today', 'let {who} hold out for {ask}g. somebody has to hold up the shelf'],
      casual: ['there were two prices for {mat}, {price}g and {ask}g. I am no scholar, but'],
      grinder: ['{price}g beats {ask}g. took a breath, took the {mat}, gone'],
    },
    many: [
      'A {who} wants {ask}g for {mat}|B {who} can go on wanting',
      'A {price}g? {who} is at {ask}|B I can read a list too',
      'A you are cheaper than {who}|B please tell {who}. slowly',
      'A {who} asks {ask}g, you ask {price}. what is wrong with yours?|B the price|A apart from the price',
      'A:m {ask}g from {who}, {price}g from you. I do like a quarrel|B it is not a quarrel. it is {price}g',
      'A does {who} know you let {mat} go at {price}g?|B {who} will by supper',
      'A {mat} at {price}g. {who} will be cross|B {who} may come and be cross at {ask}g',
      'A:a same {mat}, and {who} wants {ask}|B same mud on it too, I expect',
      'A:w I just took the top line|B that is how it works|A:w {who} is the line under|B that is how it works for {who}',
      'A {price} here, {ask} from {who}. easy choice|B tell your friends|A and spoil it?',
      'A you undercut {who}|B I sold {mat}. {who} did not. use what word you like',
      'A:h poor {who}, {ask}g and nobody biting|B you could go and bite|A:h I said poor {who}, not poor me',
    ],
  },
  // somebody else is still bidding less: `{other}`, at `{bid}`g
  over: {
    slots: `${WHY_SLOTS} other bid`,
    one: [
      '{other} bids {bid}g for {mat}. I paid {price}. that is the whole secret',
      'if {other} asks, the {mat} went for {price}g. {bid} was never going to do it',
      'got the {mat} ahead of {other}. {price}g to {bid}g. I will be gracious in a minute',
      '{other}, your {bid}g was a lovely thought. the {mat} came to me',
      'to the one still after {mat} at {bid}g: hello, {other}. try {price}',
    ],
    by: {
      merchant: ['{other} saves a coin and has no {mat}. I spent {price}g and have some. discuss'],
      gatherer: ['{other} offers {bid}g for {mat}. for that I would not even crouch. {price}g it was'],
    },
    many: [
      'A {other} only offered {bid}g|B {other} may keep offering',
      'A so I beat {other} to the {mat}|B {price} to {bid}|A a win is a win',
      'A was {other} after {mat} too?|B at {bid}g. still is',
      'A {other} is still there at {bid}g|B {other} is patient|A {other} is cheap|B same thing, slower',
      'A:m {bid}g from {other}, {price}g from me. you chose well|B I chose the bigger number',
      'A will {other} be angry?|B {other} will be waiting at {bid}g. that is worse',
      'A:w did I take that from under {other}?|B from over {other}, really. {price} is over {bid}',
      'A {other} wanted this {mat}|B {other} wanted it at {bid}g. wanting is free|A and having?|B {price}g',
    ],
  },
  // nothing of it is left on the shelf
  last: {
    slots: WHY_SLOTS,
    one: [
      'that was the last {mat} on the post. whoever is next: sorry. a little',
      'bought the end of the {mat}. behind me there is only shelf',
      'no more {mat} for sale. I looked into it and it was me',
      'last {mat} on the book, {price}g. somebody go and find more before I want more',
      'if you came for {mat}: you have just missed it, and I am walking away quickly',
      'I have emptied the {mat} shelf. it was not a tall order, but it was mine',
    ],
    by: {
      merchant: ['took the last of the {mat}. an empty line on the book is the best line on the book'],
      gatherer: ['the post is out of {mat}. so that is somebody\'s walk decided'],
      crafter: ['last {mat} on the post is in my bag. nobody sneeze near the bench'],
    },
    many: [
      'A was that the last of the {mat}?|B the very last|A then I will not grumble about {price}g',
      'A the {mat} shelf is empty now|B you emptied it|A I prefer "finished"',
      'A no more {mat} on the post|B there was some. then there was you',
      'A:m so the next {mat} on the book can cost what it likes|B and you have some|A:m and I have some',
      'A:a the book is out of {mat}|B you have legs and a bag|A:a I was afraid you would say that',
      'A did I just buy the whole shelf?|B it was a short shelf',
      'A:c please say there is more {mat} somewhere|B out there, yes. on the post, no',
      'A who sells {mat} now?|B nobody|A who sold {mat} a moment ago?|B a legend',
    ],
  },
  // `{n}` others are selling the same
  plenty: {
    slots: `${WHY_SLOTS} n`,
    one: [
      '{n} more people selling {mat} behind this one. take your time, friends. I did',
      'bought {mat}, {price}g. {n} others would like you to do the same',
      'so much {mat} on the book that I felt rude taking only this',
      '{price}g for {mat}, and {n} sellers left looking at me. I cannot save you all',
      'if you are thinking of selling {mat}: {n} people thought of it first',
    ],
    by: {
      merchant: ['{n} sellers of {mat} and all of them blinking. I took the one who blinked first'],
      gatherer: ['{n} others selling {mat}. is there any left standing out there?'],
      casual: ['{n} people sell {mat}?? I picked the first one. I panicked'],
    },
    many: [
      'A there are {n} others selling {mat}|B and you came to me|A you were on top|B nobody says kinder things on the post',
      'A {mat} everywhere I look|B {n} more behind me|A do you all talk to each other?|B we should',
      'A:m {n} more sellers of {mat}. you must be worried|B I was. then you paid me',
      'A why is everybody selling {mat}?|B ask the other {n}',
      'A plenty of {mat} left|B plenty of sellers left. that is the trouble',
      'A:w I was spoiled for choice|B {n} others, and you still frowned at mine',
      'A one down, {n} to go|B you want {mat} from all of them?|A no. they want it of me',
      'A:g {mat}, {price}g, next|B there are {n} more after me|A:g then why are we talking',
    ],
  },
  // the buyer's own bid stood on the book for `{wait}` ("20 minutes") before anybody took it
  waited: {
    slots: `${WHY_SLOTS} wait`,
    one: [
      '{wait} on the book, and my {mat} came in. patience costs {price}g a piece',
      'somebody sold me {mat} at my price. it took {wait} and most of my faith',
      'my bid for {mat} is filled. {wait}. I had begun to think of it as furniture',
      '{mat}, {price}g, {wait}. you can have it cheap or you can have it now',
      'whoever sold me {mat} after {wait}: a good person, with poor timing',
    ],
    by: {
      merchant: ['put {price}g on the book for {mat}, sat on my hands for {wait}. that IS the work'],
      grinder: ['{wait} for {mat}. do you know how many wolves that is'],
    },
    many: [
      'A my bid for {mat} sat there {wait}|B it was a shy sort of number',
      'A I waited {wait} for this {mat}|B you could have gone and got some|A in {wait}? yes. I know',
      'A at last, {mat}|B how long were you on the book?|A {wait}|B you look it',
      'A:m {wait} on the book and I never raised it a coin|B and then I came along|A:m and then you came along',
      'A thank you, {B}. nobody else would touch my {price}g|B {wait} is a long time to be ignored',
      'A:w I forgot I had asked for {mat}|B {wait} ago, it says here|A:w then well done me',
      'A what made you take {price}g?|B it had stood there {wait}. I felt sorry for it',
    ],
  },
  // what they can make of it at a bench: `{make}` ("an Iron Sword")
  use: {
    slots: `${WHY_SLOTS} make`,
    one: [
      '{qty} {mat} in the bag. somewhere in there is {make}',
      '{mat} bought. now to talk some of this into being {make}',
      '{price}g of {mat} and a head full of {make}',
      'people see {mat}. I see {make}, and a floor to sweep',
      'next time you admire {make}, spare a thought for the {mat} inside. {price}g each',
      '{mat}, {price}g. what it takes to get {make} out of that is my own business',
      'somebody asked what {mat} is even for. {make}, for one. sit down, there is a list',
      'the short way to {make}: be rich. the long way: {mat}, {price}g, and a bench',
    ],
    by: {
      crafter: ['got the {mat}. if you hear swearing from the bench, that is {make} beginning', '{mat} for {make}. measure twice, cut once, sigh throughout', 'good {mat}, this. it would be a shame to turn it into bad {mat}'],
      casual: ['I have {mat} and I half remember how {make} goes. stand well back'],
      merchant: ['{mat} costs {price}g. {make} costs more. somewhere in between is me, sweating'],
      hunter: ['{mat} today, {make} if the bench behaves, and then something out there gets a surprise'],
      grinder: ['{mat}. bench. {make}. again. do not wait up'],
    },
    many: [
      'A this could be {make} soon|B lucky {mat}. in my bag it was only {mat}',
      'A what would you make of {mat}, {B}?|B a profit|A I was thinking {make}',
      'A there is {make} in this somewhere|B I only saw {mat}|A that is why I am buying and you are selling',
      'A:c {make}, with any luck|B and without?|A:c then we never spoke',
      'A do you know what {mat} is good for?|B {price}g|A {make}, {B}|B that too',
      'A one step nearer {make}|B how many steps are there?|A nobody tells you that',
      'A if this turns into {make}, you may come and look|B may I hold it?|A you may look',
      'A:m {mat} here, {make} there, and a price in between|B you make it sound like a road|A:m with a toll',
      'A why sell {mat} and not {make}?|B this way I am done already',
      'A will this do for {make}?|B it is {mat}. it will do what {mat} does|A you should write that on a sign',
      'A:w how hard can {make} be?|B do you want your gold back now or later?|A:w it says no returns|B it does',
      'A:c good grain, good weight. {make} will be pleased|B {make} does not exist yet|A:c it is pleased in advance',
      'A:h I would sooner carry {make} than {mat}|B then walk past a bench on the way',
      'A:g {mat}, then {make}, then more {mat}|B and rest?|A:g is that sold here?',
    ],
  },
  // the two are friends; alone, the buyer names them: `{who}`
  friend: {
    slots: `${WHY_SLOTS} who`,
    one: [
      'bought {mat} off {who}, who did not drop one coin for friendship. respect',
      '{who} sold me the {mat}. any complaint, and I know where {who} sits',
      '{mat}, from {who}, {price}g. nice when the gold stays among friends',
      'I would have bought {mat} anyway. from {who} it is almost a visit',
      'the post says seller: {who}. the post does not say: friend. the price does not either',
    ],
    many: [
      'A oh, this was yours, {B}|B you could have asked me|A I would have talked you down|B you would have lost',
      'A so friends pay {price}g as well|B friends pay first',
      'A I thought you might drop a coin for me, {B}|B I thought you might add one for me',
      'A {mat} from {B}! now I know whom to blame|B blame me over a drink|A your round|B with your gold, yes',
      'A no discount?|B you get my company|A and without the company?|B {price}g as well. that part is free',
      'A you never said you had {mat}|B you never said you wanted any|A we should talk more|B we are talking',
      'A:m {price}g, {B}? to ME?|B I wrote it on the book before I knew|A:m and now that you know?|B still {price}g',
      'A:w I would have paid you double, {B}|B say that BEFORE you pay, next time',
    ],
  },
  // the two cannot stand each other
  rival: {
    slots: `${WHY_SLOTS} who`,
    one: [
      'paid {who} {price}g for {mat}. I have washed my hands since',
      'nothing wrong with this {mat} except whose it was. hello, {who}',
      'for the record, {who}: I was buying {mat}, not making peace',
      'of everyone on the post, {who} had the {mat}. of course. of course',
    ],
    many: [
      'A you|B you|A {price}g, then|B {price}g, and we never met',
      'A had I known this was yours|B you would have paid {price}g all the same|A slower',
      'A my gold in your purse, {B}. I feel ill|B {price}g each. I feel fine',
      'A this changes nothing between us|B it changed {mat} into gold. I ask no more of you',
      'A the book should warn people whose {mat} they are buying|B it does. there is a name on it. try reading',
      'A do not smile, {B}|B I am not smiling. this is how I look when I am paid',
      'A I counted the {mat} twice, seeing the name|B I counted the gold twice, seeing yours',
    ],
  },
  // their house takes it (homes.ts)
  home: {
    slots: WHY_SLOTS,
    one: [
      'the {mat} is for the house. everything is for the house. I am for the house',
      '{price}g each for {mat}, so that one day I can complain about my own draughts',
      'carrying {mat} home. the house will say thank you by wanting something else',
      'I own four walls, and {qty} {mat} that are meant to improve them',
      'other people buy {mat} and make money. I buy {mat} and make a doorstep',
    ],
    many: [
      'A this {mat} is for the house|B how is the house?|A hungry',
      'A the house wants {mat} now|B what did it want before?|A gold|B and after?|A gold',
      'A:c I know just where this {mat} goes at home|B you measured?|A:c twice. it still will not fit',
      'A do not laugh. {mat}, for my own four walls|B I would never|A you are smiling|B at the {price}g',
      'A one more load of {mat} and the house is done|B done?|A do not say it like that',
      'A:w a house takes a lot of {mat}|B did nobody tell you?|A:w everybody told me',
    ],
  },
  // twenty and more in one go
  heap: {
    slots: WHY_SLOTS,
    one: [
      '{qty} {mat}. my bag has made a small sound and gone quiet',
      'bought {qty} {mat} in one go. if I walk strangely, that is why',
      '{qty} {mat} at {price}g each. do the sum for me. no, do not',
      'nobody NEEDS {qty} {mat}. anyway, I have {qty} {mat}',
      '{qty} {mat}, please, I said, like a person with a plan',
    ],
    by: {
      merchant: ['{qty} {mat} in one line of the book. small orders are for people with small evenings'],
      grinder: ['{qty} {mat}. that should last me until I sit down'],
    },
    many: [
      'A that makes {qty} {mat}|B and you will carry all that?|A I will carry some of that, several times',
      'A {qty}. count, if you like|B I counted when I let go of them',
      'A will this be enough?|B {qty} {mat}? for whom? the whole town?|A for me',
      'A:g {qty} {mat}|B all at once?|A:g I dislike queues',
      'A:m I buy by the heap|B I noticed. {qty}|A:m a heap cannot be argued with',
      'A I may have overdone it|B {qty} {mat}|A yes, that is the number I was afraid of',
      'A:w it looked like less on paper|B {qty} always does',
    ],
  },
};
