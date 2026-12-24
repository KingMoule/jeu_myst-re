/** Chat lines for adventurer bonds (friends, rivals, goals). Only ever used on real sim events. */
export const BOND_LINES = {
  /** A friend logs in and spots a friend online. {f} = friend's name. */
  greetFriend: ['o/ {f}', 'hey {f}! you on too?', '{f}! good timing', 'hello {f}, old friend', 'look who is here, {f} :)', '{f}! the day just got better', 'well well, {f}', '{f}, there you are. I was about to have a dull time', 'oi {f}! over here! well, not here. you know', 'it is {f}! hide the good biscuits'],
  /** The friend greeted back. {f} = the one who greeted. */
  greetBack: ['hey {f}!', 'o/ {f}', 'yo {f}, group later?', '{f}!! hi', '{f}! still in one piece?', 'hello {f}, you old trouble', 'there you are, {f}', '{f}! what did I miss?', '{f}, behave'],
  /** A friend found something rare. {f} = finder, {item} = item. */
  friendGz: ['gz {f}!!', 'nice one {f}', 'let\'s gooo {f}', 'gz, you earned that {f}', '{f} carrying the luck today', '{f}!!! show me show me', 'could not happen to a better {f}', '{f}, I am so happy I am only a little jealous', 'about time, {f}. gz'],
  /** A rival found something rare. {f} = finder, {item} = item. */
  rivalJab: [
    'of course {f} gets {item}. unreal',
    '{f} again? the dice hate me',
    'enjoy it {f}, you won\'t keep the lead',
    'lucky. that\'s all that was, {f}',
    'pfft. I\'d have done more with {item}',
  ],
  /** A rival snatched an elite kill. {f} = killer, {mob} = elite. */
  kSteal: ['{f} sniped {mob} from me. noted.', 'had {mob} at half hp and {f} swoops in. classy', 'thanks for the kill steal {f}', 'wow {f}. {mob} was MINE'],
  /** Whisper sent with a small gift. {mat}, {q}. */
  gift: [
    'had a few spare {mat}, sent {q} your way',
    'you seem alright. {q}x {mat} for you, no charge',
    'cleaning out my bags, here, {q} {mat}',
    'figured you could use {q} {mat}. pay it forward',
  ],
  /** Announcing a reached goal. {goal} */
  goalDone: ['{goal}! I did the sum three times and the third time it was enough', 'it is done. {goal}. I may cry, look at a tree', 'no more soup for supper. {goal} is done', 'if you hear singing, that is me, about {goal}', '{goal}. I thought I would feel taller', 'they said it would take me a year. {goal}. it took me most of one', 'so that is what all those coppers were for: {goal}', '{goal}! right. what does a person want next', 'slept, ate, saved, {goal}. in that order, for ever', 'I have {goal}. ask me about it. please ask me', 'one thing off the list: {goal}. the list noticed and grew', 'FINALLY. {goal}, done!', 'saved up for weeks... {goal} acquired', 'goal reached: {goal} :)', 'it\'s mine at last, {goal}', '{goal}. done. what do I do with my hands now', 'I said I would, and I did: {goal}', '{goal}! all those cold suppers were worth it', 'cross it off the list: {goal}', '{goal}. mine. now I need a new dream', 'took me long enough: {goal}', '{goal}, at last. somebody hug me. not you, you are muddy'],
};

/** A friend who lent the player gold has left the realm (S3.5a: told at the first upkeep after a join too). */
export const LOAN_GONE = (lender: string, gold: number) => `${lender} has left the realm; the ${gold}g you owed is forgotten.`;
/** S3.5a: told to a player who joins after their hunting contest ended without them (or their rival left the realm). */
export const CONTEST_OFF = (rival: string) => `Your hunting contest with ${rival} was called off while you were away. No gold changed hands.`;
/** The rival left the realm in the middle of a hunting contest, the player there to see it. */
export const CONTEST_LEFT = (rival: string) => `${rival} has left the realm: your hunting contest is called off. No gold changed hands.`;
/** The same rival's challenge was not answered yet. */
export const CHALLENGE_LEFT = (rival: string) => `${rival} has left the realm; their challenge goes with them.`;
/** Chat lines for challenges between rivals, friendly loans and contests with the player (ties.ts). Real events only. */
export const TIE_LINES = {
  /** A rival issues a challenge. {f} = rival, {what} = bout name, {stake} = " for 40g" or "". */
  challenge: [
    '{f}. you and me, {what}{stake}. now.',
    'alright {f}, let\'s settle this. {what}{stake}',
    'enough talk {f}: {what}{stake}?',
    'hey {f}, put your gold where your mouth is. {what}{stake}',
  ],
  /** The challenged rival accepts. {f} = challenger. */
  accept: ['you\'re on, {f}', 'fine. don\'t cry after, {f}', 'deal, {f}. bring a healer', 'heh. sure, {f}'],
  /** The winner gloats. {f} = loser, {gold} = wager text ("40g" or "bragging rights"). */
  win: ['{f} down. {gold}, thank you very much', 'told you {f}. {gold} is mine', 'and THAT is how it\'s done, {f}', 'gg {f}. {gold}, easy'],
  /** A close bout: grudging respect. {f} = the other one. */
  close: ['ok {f}... that was close. respect', 'gg {f}, honestly. we\'re square', 'not bad {f}. not bad at all', 'that went down to the wire, {f}. gg'],
  /** The loser grumbles. {f} = winner. */
  lose: ['rematch, {f}. soon', 'lucky, {f}. pure luck', 'whatever {f}. I was warming up', 'next time, {f}. next time'],
  /** Asking a friend for a loan (then thanking them). {f} = lender, {gold}. */
  borrow: ['{f} you legend, thanks for the {gold}g! I\'ll pay you back', 'owe you one {f}, {gold}g well spent', 'thanks for the loan {f}! paying it back soon'],
  /** Paying a loan back in full. {f} = lender, {gold} = total. */
  repaid: ['{f}, that\'s the last of the {gold}g. we\'re even!', 'debt cleared, {f}. thanks again', 'sent you the rest {f}. {gold}g, all square'],
  /** A lender forgives an old loan. {f} = borrower. */
  forgive: ['{f}, forget the loan. consider it a gift', 'keep it {f}. that\'s what friends are for', 'hey {f}, I\'m writing off what you owe me. go do something good with it'],
  /** A lender gives up on an unpaid loan, bitterly. {f} = borrower. */
  sour: ['still waiting on my gold, {f}. never lending you a copper again', 'guess {f} forgot about the loan. noted.', 'pro tip: don\'t lend {f} anything'],
  /** Whispered to the player by a rival. {what}, {stake}. */
  playerChallenge: [
    'you. me. {what}{stake}. open my profile if you dare',
    'think you\'re tough? {what}{stake}. answer on my profile',
    'let\'s see what you\'ve got: {what}{stake}. my profile, your call',
  ],
  playerAccept: ['good. clock starts now', 'heh. you\'ll regret that', 'let\'s go. count your kills'],
  playerDecline: ['thought so', 'scared? fine', 'another time then'],
  /** Contest with the player is over (said by the rival). */
  playerWon: ['...fine. you won this one. respect', 'ugh. well hunted', 'gg. I\'ll get you next time'],
  playerLost: ['ha! better luck next time', 'that\'s what I thought', 'easy. keep practising'],
  playerDraw: ['a draw? huh. not bad', 'dead even. respect'],
};

/** Bonds 3.0 — a close friend lending the player gold (favors.ts). Whispered; real events only. {gold}, {mins}. */
export const FAVOR_LINES = {
  /** The offer, when the player is running low. */
  offer: [
    'you look a bit light on coin. want {gold}g? pay me back within {mins} minutes of adventuring, no interest',
    'friends help friends. I can lend you {gold}g, just pay it back in the next {mins} minutes or so',
    'saw your purse. {gold}g is yours on loan if you want it. my profile, whenever',
  ],
  accepted: ['there you go. spend it well', 'sent. no rush, just don\'t forget me :)', 'done. go get \'em'],
  declined: ['no worries, offer stands another time', 'fair enough, proud one', 'ok! shout if you change your mind'],
  /** Paid back before the due time. */
  onTime: ['right on time. you\'re good people', 'paid back early, wow. lend you anything, anytime', 'thanks! knew I could count on you'],
  /** Paid back after the due time. */
  lateRepaid: ['ah, there it is. took a while but thanks', 'better late than never, friend', 'got it. we\'re square'],
  /** The due time passed (gentle). {gold} = still owed. */
  reminder: ['hey, about those {gold}g... no stress, just when you can', 'friendly nudge: still {gold}g on my tab', 'not chasing you, but {gold}g is still out there :)'],
  /** Long overdue: the friend lets it go, a little cooler. */
  forgive: ['forget the loan. but next time, talk to me, ok?', 'keep the gold. I just miss the old days', 'let\'s call it a gift and move on'],
};
