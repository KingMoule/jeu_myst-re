// The Marchbook: the beasts of the wood, the hill and the shore, in Archivist Pell's words (docs/design/wiki.md §4, §8).
// `look` is the kind's habit line, word for word (data/beastlore.ts HABITS).
import type { Words } from '../wikidefs';

export const WORDS: Words = {
  'beast.moss_slime': {
    look: 'Starts no fights. Once struck, it leaves embers wherever it crawls, so mind the grass behind it.',
    signs: 'Grass pressed flat in a wet ribbon a hand wide, as if somebody had dragged a sack of porridge home. Follow the shiny end. In dry weather, look on the shaded side of things. After rain, look where you are about to sit.',
    life: 'It has no bones, no hurry, and no mouth that anyone has agreed upon. It takes in moss at the front and leaves lawn behind. What warms it is a slow smoulder, like the inside of a damp haystack, and a blow stirs that up. An angry one slides straight between your boots, and the ground it crossed catches a breath later. When it dies, the fire goes too.',
    tale: 'Children in the town keep them in buckets until a mother finds out. The rule of [[skill.cultivation|the garden lanes]] is that the bucket goes out of doors at dusk, the child says sorry, and nobody pokes. Gib Osgood had a hay barn there until somebody poked.',
    truth: 'It is thought mild, because it never strikes first. I kept one in a basin for a winter, and waved, and moved a lamp about. It has no idea that we are here. The first news it ever has of anybody in [[land.1|the wood]] is the blow.',
  },
  'beast.boar': {
    look: 'Minds its own business until struck. It runs only once: when it comes back, it has come to finish.',
    signs: 'Turned earth, in rows that would shame a ploughman, and bark rubbed smooth at the height of a thigh. If the soil is still dark and wet, the boar is within earshot. It has heard you already, and hopes that you are somebody else\'s business.',
    life: 'The day is spent head down, turning the wood over for beetles, roots and whatever the squirrels forgot. It is all armour above and none below, which it knows. Hurt badly, it bolts for the brush, lies up among the ferns and mends more than seems fair. Then it comes back at a trot. [[beast.wolf|Wolves]] have been known to see it coming back, and to remember an errand.',
    tale: 'One does not insult a boar in its hearing. Dickon Stott called one a bacon-faced thief across his own fence, in the early days. The fence was gone by morning, and [[res.crop_hearthroot|the whole root bed]] with it. For the rest of his life he wished boars good evening, and meant it.',
    truth: 'Its running is taken for fear. A boar that is only losing will stand there and lose. One that bolts has remembered the litter in the ferns, and gone to see that they are lying still. It comes back with its mind at rest, which is far worse than angry.',
  },
  'beast.wolf': {
    look: 'Its call carries seven strides and no farther. A wolf caught beyond that is only one wolf.',
    signs: 'A track like a dog\'s, but in a straight line: a dog goes and looks at things. If the birds along [[land.1|the wood\'s edge]] stop all at once, something has already counted you, and it is worth asking how many of it there are.',
    life: 'A pack is a family with one opinion. They sleep in a heap, nose to tail, but for one that lies apart, facing the wind. It is a different one each time, and I have heard of no fuss about whose turn it is. Strike one and you have struck them all. They will try [[beast.boar|a boar]] if it is old, and apologise to it if it is not.',
    tale: 'Wilf says that a wolf will walk beside a man on the road at night, keeping pace among the trees, as far as the gate. Tib says it was a dog. They have had this out on a good many watches, and neither of them has yet offered to go and look.',
    truth: 'I measured how far the call carries, with a pot, a ladle and a patient boy. It is no distance at all. So a wolf does not keep near its fellows because it is fond of them. It keeps near them because it knows exactly how far it can shout.',
  },
  'beast.bandit': {
    look: 'About a third of a blow gets past his shield. In the breath after he swings, all of it does.',
    signs: 'A hedge with a path trodden behind it, by feet that did not care for the road. A fire that smokes, since dry wood is a thing one has to plan for. If a man steps out and asks kindly where you are bound, he is counting your bags.',
    life: 'Most were carters, or farm hands let go after a harvest. They have learned one thing well, which is to stand behind a shield, and it serves until they have to hit somebody. Then the arm goes out and the shield goes with it, every time. From behind there is only a man in his shirt. They keep [[beast.thicket_whelp|whelps]] for company, and a captain to take the blame.',
    tale: 'Perrin Harrow was robbed by the same man three springs running. In the fourth he brought him a coat, since the one the fellow had on was Perrin\'s own and past mending. They were seen to shake hands. He was robbed again in the autumn, but very politely.',
    truth: 'Take the paint off a bandit\'s shield and there is a door under it. I have seen hinge marks, a latch, and once a knocker. They did not take to [[land.1|the hedges]] out of a liking for hedges. Each stands behind the only part of his house he could carry.',
  },
  'beast.thicket_whelp': {
    look: 'Fed by bandits, and fond of them. Strike the whelp, and its masters in the camp come too.',
    signs: 'Small prints in among big boots, going round and round the same fire. A whelp cannot keep from answering, so whistle low. If something yelps in the briars there is a camp there, and you have just told it where you are.',
    life: 'Any litter is half [[beast.wolf|wolf]] and half whatever was passing. They have a wolf\'s ears, a terrier\'s opinion of itself and the run of the camp. In the cold months they sleep on the men\'s feet, which both sides count as a kindness. Anything struck within their hearing is family. They come low and fast, all together, and never look first to see how big you are.',
    tale: 'The captains neither buy them nor breed them. A bowl is left outside the hedge overnight, and whichever pup is still there at sunrise belongs to the camp. Tam Stroud tried it on Nosebag Lane, with good mutton. He got a badger, and his neighbour\'s cat.',
    truth: 'They are said to stay for the scraps. The wardens watched [[beast.bandit|a camp]] from a ditch for a week and wrote down who ate first. It was the whelps, each evening, and on thin evenings it was only the whelps. The men told one another they had dined in town.',
  },
  'beast.bramblekite': {
    look: 'Struts about on foot until somebody strikes it. Only then does it remember the wings.',
    signs: 'Something is scratching in the bracken, and it sounds three times the size it is. Look for rust and cream, and a head going to and fro like a clerk\'s pen. It has seen you long since. It is carrying on with its lunch.',
    life: 'It eats beetles, snails and thorns, and nests on the ground in the middle of a bramble, where no sensible thing would follow. The wings are kept for quarrels. Once struck, it climbs, turns above your head, picks the spot where you are standing and falls on it. If you have moved, it meets [[land.1|the forest floor]] with its whole weight, and has to sit and think.',
    tale: 'A kite in the yard is said to bring a quarrel into the house, so most cooks shake a cloth at it. Mother Ressa does not. "It\'s eating my snails," she says. "Let it quarrel with those." Hers are the best [[skill.cultivation|greens]] in the lane, and no one has thought to ask why.',
    truth: 'Praise is always given to its aim. The aiming is all done at the top. Halfway down it shuts its eyes, since it cares for the rest no more than you do, and it keeps them shut until something stops it. I have that from a man who lay down to make sure.',
  },
  'beast.mossweaver': {
    look: 'Fell it, and its webs blow away with it. Until then, the bite is worse for anyone standing in silk.',
    signs: 'Dew shows up the webs and nothing else does, so go early. They lie flat on the moss like washing that has blown off a line. One old web means that a weaver has moved on. Two fresh ones mean that it is behind you, up on its toes.',
    life: 'House spiders hang a web and wait. This one rears, aims and spits, and then walks over to see how it did. A web will slow a grown man to a wade. The bite goes deeper in there too, for the weaver plants its feet on the threads and heaves. On bare ground it has nothing to pull against, and is only a large spider with a poor temper.',
    tale: 'Carters knock twice on a tree before they sit down under it. That is for the weavers, who dislike a surprise and have been known to leave. Joan Plumb knocked once, having her hands full. She was found at supper time, in excellent spirits, stuck to a beech from the hat down.',
    truth: 'Weaver is a slander on somebody else. This beast has never woven anything: no pattern, no thread crossed on purpose. The neat round webs in [[land.1|the thickets]] are made by a brown spider no bigger than [[skill.cultivation|a pea]], and she starts again whenever the great thing leans on one.',
  },
  'beast.snagroot': {
    look: 'Sleeps as a stump, and wakes when you brush past. Leave it alone and it goes back to being a stump.',
    signs: 'Count the stumps. A felled tree leaves chips, a flat top and [[skill.logging|a man with a sore back]]. A snagroot has moss on its crown, no chips round it, and a look of having been put down. If one stands in mid-path, the path was there first.',
    life: 'Feeding is done through the feet, in one spot, for as long as the spot is good. A step on its roots will wake it, and they run far. It draws them in, and whoever is inside when they close is held by the ankles and hit. They creep first, so there is time to step back. When the bother is over it goes home, settles, and is a stump.',
    tale: 'Hessa Loy says good morning to a stump before she sits on it. "If it answers, I\'ve lost a seat," she says. "If it doesn\'t, I\'ve lost a breath." She had the habit from the cutter before her, who ate his bread on the wrong one and wore the marks round both boots.',
    truth: 'Everybody takes the sleeping for a trap. Dig beside one, with a long trowel, and there is a true stump underneath, cut clean, with this creature planted square on top. By next spring the dead stump has a shoot. [[land.1|The wood]] has more old trees than it ought to.',
  },
  'beast.stonebrow_ram': {
    look: 'Backs up a few steps if you stand too close. It likes a proper run at things.',
    signs: 'Listen for a knock, stone on stone, and a pause after it as if for thought. Then look for short grass, and boulders with a pale bruise at the height of a ram\'s head. Sheep stand in a bunch. One that stands alone in the open, facing you, is measuring.',
    life: 'The horn grows a ridge each winter, as hard as the hill, until the beast can scarcely lift it to look at the sky. So it runs with its head down and sees nothing but turf. It goes for where you were, dead straight, and on past, until something stops it. [[res.crag_field|A crag]] stops it best. It then stands there with its legs apart, waiting for the hill to settle.',
    tale: 'An apprentice\'s first piece of [[skill.stonewright|walling]] is called the ram\'s wall. It is built where they run, and he is not a mason until it has stood a month. Hew Ault\'s stood. He was so proud that he leaned on it, one fine morning, in a red waistcoat.',
    truth: 'People put it down to temper. The ringing in that skull never quite stops, and what quiets it is another good hard knock. A ram that has just met a rock is the calmest animal on the hill. For a moment or two, it can hear the larks.',
  },
  'beast.shingle_urchin': {
    look: 'Looses its spines four ways at once. Every third time, it turns and fills the gaps as well.',
    signs: 'At low water, look for a stone that is dry when its neighbours are wet. Gulls will not stand on it. If the shingle rattles behind you, and there has been no wave to move it, that is feet. It has a great many, and they are all very small.',
    life: 'This is a dome of dark spines on a fringe of soft feet, grazing weed off the stones at a tide\'s pace. It has no back, so there is no creeping up on it. It does have gaps. The spines fly out in straight lines, and between the lines there is only air. At times it shifts round and looses again, for the benefit of whoever had found a gap.',
    tale: 'Shore children play a game called Sharp. One curls up in the middle, the others stand round, and at the shout everybody must be where the arms are not. [[skill.fishing|The fishing crews]] all played it once. It is the best lesson on the coast, and they take it for a holiday.',
    truth: 'Spite is the usual explanation. An old egg-gatherer told me to look at what the spines land in. It looses them to pin the weed down against the tide, all round, and comes back to eat. We are standing in [[skill.cultivation|a kitchen garden]], and will not get out of it.',
  },
  'beast.reedback_snapper': {
    look: 'The shell creaks one blow before it shuts. After that you are knocking on a door.',
    signs: 'One tuft of reeds stands a yard out from the bank, and when you look again it is a yard farther along. Ducks give it room. On a still day you can hear it shut, somewhere downstream, like the lid going down on a quarrel.',
    life: 'Low, broad and patient, this is a turtle with the riverbank growing on its back. It lies with its chin on the mud and takes [[res.fish_minnow|whatever swims by]]. When it has been hurt enough it closes, and does not care who hurt it or how quickly. Hit it then and you will only blunt something. It opens in its own time, and now and again it opens teeth first.',
    tale: 'Two neighbours who will not speak are said to be keeping snapper. The cure is to set a bowl outside the door and walk off whistling. It works on the turtles too, says Marten Withy, "only you want a longer whistle". He would not be drawn on how he came to know.',
    truth: 'Those reeds are taken for a disguise. They are lodgers. Their roots drink through a crack in the shell, and in a dry month the turtle walks all night to [[land.2|deeper water]] that it does not need itself. I have seen it called stupid. It has never lost a reed.',
  },
  'beast.wat_coppersmile': {
    look: 'Two calls for help a fight, and that is his lot. After those, the smile is all he has left.',
    signs: 'The birds stop, which might be anything, and then somebody is whistling, which could only be him. He likes a bend in the road and a low sun at his back. The hat comes round the hedge first, then the teeth, and by then the path behind is not empty.',
    life: 'He was a carter, and a good one, until one toll too many took his cart. So he went where the tolls come from. He fights with an eye on the hedge, and when it goes badly he steps back and blows his horn. [[beast.bandit|The men who come]] are fond of him, and run. A light tap will not stop the tune. A heavy one will, and hurts his feelings.',
    tale: 'A list is kept by the wardens of everybody he has robbed, for the day when there is a court. Most who sign it ask to add something. He told a lacemaker that she had beautiful handwriting. He let a carter\'s boy hold the hat. One old man wants it noted that he was asked after his knee.',
    truth: 'Vanity, people say, of the teeth. I had it from the man who fitted them, who was paid, thanked, and asked to keep quiet. Wat thought a robber needs a mark people can swear to, so that no poor devil in [[land.1|the hedges]] was taken up in mistake for him.',
  },
  'beast.old_clatterjack': {
    look: 'Every third wave he sends out comes back the other way, and the dry side changes with it.',
    signs: 'When the sea is late, that is how it begins. A wave that ought to have come in does not, and there is a drumming under the shingle, two slow and one quick. The gulls get up all together. Then some of the rocks below the cliff have legs.',
    life: 'He is a crab in the way that a barn is a shed. He came ashore to change his shell, found nothing to fit, and has been cross about it since. He drums, and the water comes to him, and he stands and faces it. Behind him it is perfectly dry. Now and then the sea goes back the way it came, and the dry place is in front.',
    tale: 'If a boat is overdue, each house on the shore beats a pan on the doorstep, two slow and one quick. It is older than the harbour wall. The boats that hear it come home. [[skill.fishing|The crews]] will not say whom they had it from, but they do not eat crab there, and they look at you if you ask.',
    truth: 'His waves have been compared with the tide tables. [[beast.shingle_urchin|The shore]] gets no more sea on his account than it was going to have. He feels it through the stones, before we can, and drums. He is quite certain that he does it. I would not tell him for anything.',
  },
  'beast.gristlejaw': {
    look: 'Under the water nothing can touch him. Every third time he goes down, the ripples run wider.',
    signs: 'Somewhere a duck goes under and does not come up, and the rings it leaves run inward, which is the wrong way. The channel is too quiet for the time of day. When ripples close round the place where you stand, and you stand on dry bank, stand somewhere else.',
    life: 'By all accounts he is not a pike but the pike. He has the whole delta to himself, and comes up under boats for the pleasure of the noise. A shadow on the water is an insult to him. He goes down, looks for it from below, and arrives. Up on the bank he is a great weight of [[skill.fishing|fish]] with nowhere to put it, and accounts may be settled.',
    tale: 'On the day he takes a boat, no net in [[land.2|the wet country]] is mended. The crew walk home, everyone they pass gives them food, and nobody asks how big he was. The oldest boat there has a patch in her side the shape of a grin. She was his first, and has been rowed very quietly ever since.',
    truth: 'Marked on a chart, by date, the sinkings run along the old sluices, one after another, in the same order each year. He was a small fish when those gates were shut, and he grew too big behind them. He has nothing against boats. He is trying the doors.',
  },
};
