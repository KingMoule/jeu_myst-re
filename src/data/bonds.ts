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
