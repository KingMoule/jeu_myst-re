// The Marchbook's words: the beasts of the Whitewold (docs/design/wiki.md §4, §8).
import type { Words } from '../wikidefs';

export const WORDS: Words = {
  'beast.wraith': {
    look: 'Has six mendings in it and no more. Count them, if you have that kind of patience.',
    signs: 'Watch the breath. Yours drifts off, and so does your friend\'s. If a third hangs in the air and stays there, nobody is breathing it. They stand about on the near edge of [[land.4|the Whitewold]], like washing somebody forgot, and are seldom the only thing there.',
    life: 'It hangs just over the snow, leaves no track, and throws cold from well out of reach. The other habit matters more. When one of its kin is hurt, it stops, lifts both sleeves, and a pale thread goes across and closes the wound. Any blow, even a rude one, puts a stop to that. [[beast.fen_tender|One in the fen]] has the same gift. Neither can use it on itself.',
    tale: 'Herders call to a wraith by name, on the chance. Every family keeps a list of those the snow took, and somebody reads down it, from a safe way off, to see whether the thing will turn its head. It hardly ever does. But they tell of one hard winter, and one wraith, that turned at every name.',
    truth: 'Left sleeve low, right one high, and only the wrist moves. I found that in a drawing far older than the town: it shows a nurse, sewing up a cut by lamplight. I do not say what a wraith was. I say that nobody does it that way by accident.',
  },
  'beast.troll': {
    look: 'A slow walker and a long jumper. Standing seven strides away is not standing clear.',
    signs: 'Round dents in the snow, each as wide as a cart, a long way apart, with nothing whatever in between. The smell is wet wool and cold stone. What you hear is a crunch, and then a silence, and it is the silence that you should act on.',
    life: 'Shaggy, stooped, tusked, and nearly all arms. It walks as if every step had to be approved by somebody. So it crouches, picks the spot where you are standing, and comes down on it with everything it owns. Be elsewhere, and it sits there winded, and for that moment your blows count for more. [[beast.fen_leaper|A thing in the fen]] does the same, with less to land.',
    tale: 'Whitewold children are measured against the dents. You lie down in one, and until head and heels both touch the rim, you may not go out alone. Nobody has ever touched both. A day comes when they are simply told that they have. Grown herders still lie down in them, when they think they are not watched.',
    truth: 'It passes for a fine judge of distance, and it can hardly see you. It goes by [[land.4|the snow]], through its soles, and jumps at the last place that creaked. So it sits very still when it has missed. It is listening, to find out whether it got you.',
  },
  'beast.stalker': {
    look: 'White on white, and then it is not. Nothing else in the Whitewold runs as fast.',
    signs: 'There are none, and that is the sign. Its paws are as broad as snowshoes and brush out their own prints. Be suspicious of snow that lies smoother than the wind would leave it, and of a line of hare tracks that makes a wide bend round nothing.',
    life: 'A long, low cat with tufted ears and a barred back, found in the deepest part of [[land.4|the Whitewold]]. It flattens itself into its bed and waits. Tread close, and the first blow is a terrible one. Spot it and strike before that, and you have only a large cat in a bad mood. Do not try to outrun it. [[beast.wolf|A wolf]] could not.',
    tale: 'A trapper\'s hood up there has a face sewn on the back, with the eyes wide open, because a stalker will not spring at anyone who is looking at it. Old Jory Pask wore his for forty winters and recommended it to everybody. He was never scratched. He did complain, as he got older, of a draught at the neck.',
    truth: 'Pask left me it. I counted nine sets of claw marks, every one across the sewn face. So the cat is not put off by being looked at. It is insulted. It went for the face that would not blink. Pask had nine warnings that way, and told nobody.',
  },
  'beast.drift_lurker': {
    look: 'Digs into the snow around its lair. Only the opening blow is a bad one, so mind that one.',
    signs: 'Count the drifts around [[beast.troll|a troll\'s lair]]. The wind builds them all alike, steep on the same side. One lies across the others, with a ridge of ice along the top, and was not built by the wind. It is also the one that breathes.',
    life: 'The big camps in the snow keep lurkers as a farm keeps geese, and for much the same purpose. Each has a bed at the edge of the lair, with the snow blown over it. Whatever treads close is bitten at once, and very hard. Struck first, it climbs out cross and quite ordinary. Afterwards it goes back to bed, turns round in it twice, and lets the snow settle.',
    tale: 'To test a snowfield, herders bowl a cheese across it. It has to be a hard one, and one that nobody will miss. This has given [[land.4|the Whitewold]] its only cheese, which is made for bowling and is not thought to be good for much else. A track that stops halfway across is considered an answer, and they go round.',
    truth: 'Only the opening bite is a bad one, and the reason is in its mouth. The long front teeth are ice. It grows them out of its own breath, jaws a little open, and they snap in the bite. That is not patience. It is waiting for its teeth.',
  },
  'beast.snowheaver': {
    look: 'Holds quite still from the lift to the throw, and for a moment after. Use the moment.',
    signs: 'High up, a wide flat place with no tracks in it is odd enough. If there is a ball of snow sitting there, higher than your knee and harder than a doorstep, somebody has been making it. Leave, and leave sideways. The far end is the wrong end.',
    life: 'Horns curled round a dark face, a coat to the knees, and arms to the ground. It rolls its own shot, packs it, breathes on it, and packs it again until it rings. Then up it goes, overhead, and the whole animal stops, sighting along the ground like a carpenter. It stays bent for a moment after the throw as well. Most live alone. Some live with [[beast.troll|the trolls]].',
    tale: 'Herder children have one rule in a snowball fight, and it is older than anybody: no breathing on the ball. A breathed ball is a heaver\'s ball, and whoever throws one goes indoors and washes up. Asked why, they say that it is cheating. Asked what else is cheating, they think hard, and cannot come up with anything.',
    truth: 'I have a tuft from this one and a tuft from [[beast.slagheaver|its cousin in the ash]], one white, one black. Washed, they are the same dull brown and smell of sheep. It is one animal, then, that went two ways at a fork and threw what was lying there.',
  },
  'beast.hoarwisp': {
    look: 'For a breath after it bursts, neither half moves. Left with nobody to fight, both melt away.',
    signs: 'Listen for a hum in two notes that do not quite agree. In the dark it is a pair of cold lights that keep the same distance from each other, whatever they do. The snow beneath it has fallen in splinters, not flakes, and crunches underfoot like sugar.',
    life: 'Two lumps of rime grown together, with a cold light and an eye in each and a dark seam between. It drifts over [[land.4|the snow]] at chest height. Hurt it badly, and the seam begins to flicker. Fell it, and there are two, each weaker than the whole and both with the same complaint. Most people have just put their sword away. [[beast.wraith|The wraiths]] have better manners.',
    tale: 'When two herders end a partnership, they say that it has gone to wisps. First the flock is shared out, then the dogs, then the kettle. Osric Vane, who judged such things, once ruled that a kettle might be sawn in half if both parties insisted. Both insisted. The halves are still about, and make very fair shovels.',
    truth: 'That hum is an argument. They pull apart all their lives, and the pulling is what cracks the seam. So for a breath after it bursts, neither moves: they have what they wanted, and are astonished. Left alone, they melt. Each was holding the other up.',
  },
  'beast.rime_bulwark': {
    look: 'Watches only whoever it is fighting. Bring a friend, and one of you will have its back.',
    signs: 'A lair in the snow has a wall that you do not remember, waist-thick, with battlements. Walk to one side and look again. Walls are built to face the enemy, but they do not as a rule shuffle round in order to go on doing it.',
    life: 'Packed snow and ice in the shape of a very stubborn person. It goes where the fight is, slowly, and stands in front of [[beast.wraith|whatever needs standing in front of]]. Blows on its face mostly glance away. Straight after a swing the guard hangs open, and then they do not. The back is never guarded. [[beast.bandit|Hedge bandits]] fight the same way, but they know that they are doing it.',
    tale: 'The sisters Ansa and Merrit Coll worked the lairs together for a dozen winters. Ansa stood in front and talked. Merrit went round behind. They shouted the same thing every time: "Is it looking?" "Only at me." They were buried a year apart, and the mason cut the question on one stone and the answer on the other.',
    truth: 'I had put down that soft back as bad workmanship. A mason set me right. You dress a wall where the enemy will see it, and leave rough the side that faces home. So it has not forgotten its back. It has turned it to the ones it trusts.',
  },
};
