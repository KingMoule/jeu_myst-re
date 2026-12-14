/** Chat lines for adventurer bonds (friends, rivals, goals). Only ever used on real sim events. */
export const BOND_LINES = {
  /** A friend logs in and spots a friend online. {f} = friend's name. */
  greetFriend: ['o/ {f}', 'hey {f}! you on too?', '{f}! good timing', 'evening {f}', 'look who is here, {f} :)'],
  /** The friend greeted back. {f} = the one who greeted. */
  greetBack: ['hey {f}!', 'o/ {f}', 'yo {f}, group later?', '{f}!! hi'],
  /** A friend found something rare. {f} = finder, {item} = item. */
  friendGz: ['gz {f}!!', 'nice one {f}', 'let\'s gooo {f}', 'gz, you earned that {f}', '{f} carrying the luck today'],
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
  goalDone: ['FINALLY. {goal}, done!', 'saved up for weeks... {goal} acquired', 'goal reached: {goal} :)', 'it\'s mine at last, {goal}'],
};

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
