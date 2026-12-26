// The Marchbook's words: the beasts of the Ashen Reach (docs/design/wiki.md §4, §8).
import type { Words } from '../wikidefs';

export const WORDS: Words = {
  'beast.imp': {
    look: 'Stops five strides short of you and spits. It has no wish to learn what you are holding.',
    signs: 'Scorch marks on a rock, close together, all at about the height of a belt. They are from last time. It sees farther than it spits and makes up the difference at a run, so if you have noticed one on a slope, assume the matter is settled. [[beast.ember_skulk|The kind that live in dens]] throw. This one spits.',
    life: 'An imp is a small stove with opinions. It sleeps on a warm vent, eats beetles that the ground has already cooked, and keeps a mouthful of fire by it as other people keep a stick behind the door. Each has a hollow to itself, on the near edge of [[land.3|the Ashen Reach]], where things still wander in. Badly hurt, it bolts, and a moment later it is back, a little mended, like somebody who has just remembered the end of an argument.',
    tale: 'Carters on the ash road used to hang a wet blanket over the tailboard and call it the imp\'s supper. By the far side it was dry, and spotted like a cheese. There was a trade in those blankets once. People who had never left town hung them by the hearth, and grew vague when asked about the holes.',
    truth: 'I measured the holes in one of those blankets. They run in one row, a belt\'s height off the road, where there is nothing on a cart worth hitting, nor on a man. It is where another imp would keep its face. It takes us all for imps, and when it bolts, it has generally just seen the rest.',
  },
  'beast.golem': {
    look: 'Sits half buried and as still as a wall. Walk away, and it plods home and sits down again.',
    signs: 'A boulder with ash heaped all round it and none on its crown has been moving lately. Real rocks are grey to the top. Look too for a long groove that leads up to a stone and does not lead away, and give that stone more room than seems polite.',
    life: 'Nobody knows what set them walking, and I have four confident letters on the subject, all different. What is certain is that each has a spot, sits in it up to the waist, and wants nothing else. Come within a couple of strides, and it stands up into one enormous blow. When [[land.3|the hills]] breathe and [[skill.mining|the miners]] rejoice, it is said to wake in a worse temper.',
    tale: 'The first chart of the Reach, by Ludd Garrick, shows a handsome ring of standing stones west of the road. He drew them from a ridge, through a glass, in poor light. Then he went down to measure them. The chart was finished by his brother, who marks the ring with a small skull and gives no measurements.',
    truth: 'We call it an ambush, and I think we flatter ourselves. Strike while it still sits, and the great blow never comes: it gets up stiff and cross. A thing lying in wait would be ready. This one was asleep, and you were about to tread on it.',
  },
  'beast.raider': {
    look: 'Sees you from farther off than the golems do, and comes more than halfway to meet you.',
    signs: 'Boot prints in step, which nobody else in those hills troubles with. A cooking fire that shows no smoke. A whistle from one ridge, answered from the next. By the second whistle they have agreed about you, so touch nobody until you have counted the others.',
    life: 'They are people, which is the worst of it: burnt-out farmers, runaway soldiers, and the children of both, who never heard of another trade. They rub ash into skin and cloak until the hill cannot tell them from itself. They fight like [[beast.wolf|wolves]], and for the same reason. Hurt one, and everybody within earshot takes it personally. The larger dens keep [[beast.kindlehound|hounds]], and worse than hounds.',
    tale: 'They once stopped a carter named Jessamy Rudd, who was hauling turnips. They let her keep the horse, the cart and her purse, and took every turnip. A week later a note came to the Cartmarket with her name on it. It said, in full, "Woody." She had it framed, and she never bought from that farm again.',
    truth: 'Rudd\'s note came to the Hall when she died, and I took it out of the frame. On the back a child has drawn a cart. We call it greed that they come so far to meet you. They come so that you will not walk in.',
  },
  'beast.ember_skulk': {
    look: 'The quickest thing in its camp, and the only one to leave it when hurt. Give it a moment.',
    signs: 'Every ash den has a smell of hot iron and old stew, and round the edge of it a chittering, like a purse full of nails. That is the skulk on watch. The ears come over the rise first, then the grin. The coal has usually been thrown by then.',
    life: 'Smaller than [[beast.raider|the raiders]] it squats among, and much better informed. It keeps to the rim of the camp, hears everything, and throws coals at whatever it does not recognise, from well out of reach. Nobody feeds it and nobody shoos it off. Badly hurt, it does what no one else in the place has the sense to do, and leaves. Then it spoils this by coming back.',
    tale: 'Those who have been held in a den all speak of the game. A captive may walk free if he can get past the skulk with gravel in his boots. Nobody could, and the raiders wept with laughing. Then came a tinker, Nial Dunmow, who took his boots off. They let him go, as agreed. They kept the boots.',
    truth: 'Most take it for the raiders\' pet. It was there before them. Like [[beast.imp|its cousins on the slopes]], it settles only where the ground is dry and warm, and raiders look for the skulks first and pitch their tents second. As far as it is concerned, it keeps raiders. They are noisy, but one gets fond of them.',
  },
  'beast.kindlehound': {
    look: 'Bites, then dashes clean past you. That is no retreat: look at the ground under your feet.',
    signs: 'Paw prints burnt into the crust, not pressed, with edges like a brand. Round a den they run in long straight lines, wherever the pack has been at play. After sunset it looks like a lantern carried very low and very fast, which no honest person does with a lantern.',
    life: 'A mastiff by build, with a mane of coals and a fire you can see between the ribs. It sleeps where nobody else can bear to. In a fight it takes one bite and goes through to the far side of you, and what it sheds on the way lies under your feet for a breath before it catches. People turn round to see where the dog went. The dog is not the difficulty. Step off the line first, and admire the animal afterwards.',
    tale: '[[beast.raider|Raiders]] name their hounds after people they dislike. A spy sent up from Highside lay a night in the rocks and heard somebody bawl, "Alderman! Leave it! Bad Alderman!" The council that received his report spent an hour on it, and the minutes show that the time went on establishing which.',
    truth: 'Alderman has a grave up there. The spy went back to look for it in his old age: a cairn above [[land.3|the road]], out of the wind, and a board with the letters burnt in, not cut. I have his rubbing of it. GOOD ALDERMAN, it says. The council has asked more than once which one is meant.',
  },
  'beast.slagheaver': {
    look: 'Out in the hills it lives alone, with open ground all round. It likes a clear throw.',
    signs: 'A floor of flat ash with boulders set along one side in order of size, and long straight furrows running out from it. If you are standing in a furrow, you are standing where it practises. You hear a grunt. By the time you have wondered about it, it is your turn.',
    life: 'A patient creature with arms fit for a quarry. Most live alone, deep in [[land.3|the hills]], on ground they have cleared. A few have been coaxed down into the dens, where the meals are regular. It lifts, holds, and sends it through the place where you stood when it chose. One step to the side will do. Backing away will not, because the stone is going there too.',
    tale: 'Brindlehollow had a stone-rolling day in its honour once, on a harvest holiday, down the steepest lane anybody could find. The last winner was Barty Tull, who beat his own stone to the bottom by a stride. The slope, the stone, Tull and the cider stall are all mentioned by name in the order that put an end to it.',
    truth: 'I had one of its boulders whitewashed after a fight. By morning it was back in its place, wiped. So it is not throwing them at you. It is clearing [[skill.combat|a swordsman]] off its floor, to get on with the row. I have no idea what the row is for.',
  },
  'beast.sootshell': {
    look: 'No walker in the Reach is slower. Its smoke thins the moment it falls, so there is no rush.',
    signs: 'On a clear day, one thin column of smoke that keeps changing its mind about where it is. Close to, there is a scraping, and a wheeze like a bad bellows. It takes no notice of you until you are nearly on top of it, so stand and watch.',
    life: 'A tortoise, broadly, with a domed back and two vents in it that never quite go out. It ploughs [[land.3|the ash]] for the baked roots beneath. Pressed, it draws a long breath, and you can see the whole shell lift. Then the smoke rolls out all round it and stays. In there blows go wide and lungs give up. Walk back into clean air. It will follow, eventually.',
    tale: 'Dorcas Venn had a patient who went to live beside one for his cough. He wrote every month to say how well the smoke agreed with him. She answered that it did not. He is buried up there, at a great age, and she maintains to this day that it was a coincidence.',
    truth: 'People think the smoke is a weapon. Look at it when it is at peace: the same smoke, in a thread. It is [[skill.kilncraft|a kiln]] with legs, and a kiln that is shut goes out. Frightened, it breathes deep, as you would, and everything comes out at once.',
  },
  'beast.cinder_mole': {
    look: 'Never stays under for two breaths together. Watch the ground beside you, not the hole it left.',
    signs: 'Ground that lies round a den like a badly fitted carpet, all humps. The fresh ones steam. Hold your palm over a hump, and if it is warm in a line, something went that way not long ago. If the line is getting longer, take your hand and go.',
    life: 'A low velvet barrel of an animal with spades for front feet, a pale snout, and a glow in the cracks of its back. [[beast.raider|The dens]] put up with it because it keeps the cellars dug. Stand off, and it feels the snub, goes under, and comes up at your elbow, claws first. Half beaten, it goes down once more. [[beast.toad|A toad]] would do as much, but a toad would sulk.',
    tale: 'Diggers in the Reach leave the heel of a loaf at the mouth of any new working, for the mole. It began with Enoch Straw, who left his whole dinner there by mistake. He went back out for it, and so was standing in the open air when the roof came in. The mole has been owed bread ever since.',
    truth: 'I supposed, since it is never under for two breaths together, that it had poor lungs. It has excellent lungs. But the glow on its back dims when it is covered, and it comes up in a panic to keep it alight. It is a mole that minds the dark.',
  },
  'beast.ashrunner': {
    look: 'It never bites first. It draws a line round you and lets the hill do it.',
    signs: 'Circles on a hillside, all of one width, as if someone had set down a hot pan. An old one is the same grey inside and out. In a new one the inside is white. The runner looks like a crack in the hill, until the crack turns its head.',
    life: 'Longer than a man, a sooty salamander with a seam of live coals from nape to tail. It takes its place at one side of you and runs all the way round, trailing fire, and when the ends meet, the whole circle goes up. Get out before then. Or stand on the line ahead of it: it falls over your boots, the fire dies, and it lies there winded.',
    tale: 'Couples in [[land.3|the Reach]] used to be married inside a cold ring, on the principle that nothing burns there twice. Selah Orme and her husband were married in one that was only resting. Nobody was hurt. The veil, what is left of it, went to a niece, and the vows were found to be a good deal shorter than usual.',
    truth: 'Leave one alone, and it goes on drawing circles with nobody in them. A second runs the same circle the other way, and where they meet, both look pleased. It is courtship. Unlike [[beast.kindlehound|the hounds]], it never came for you. You were standing in the middle of somebody\'s evening.',
  },
  'beast.cairnback': {
    look: 'By day it marks the way. By night it is the reason you need the way marked.',
    signs: 'A cairn with no moss on it. A real one is green on its north side, and nobody up here has built a new one in my lifetime. Look for a heap that stands a step off the path, on ground pressed flat in two places. Count the ones you pass. Then count them again on the way down.',
    life: 'By day it sits with its back to the wind and is, for all purposes, a heap of stones. Strike it and you will be sorry for the sword, then for yourself: it can be woken. It stamps as it stands, all round it. At dusk it shakes the grit off and gets up unasked, and until dawn it goes about the ridge on slow, heavy feet. It hits like a landslip. It is no relation of [[beast.golem|the golems]], who burn, and shout.',
    tale: 'Carriers on [[land.3|the ridge]] put a stone on every cairn they pass, for the next one\'s luck. They do not do it once the sun is off the path. A boy on his first crossing did, out of politeness, and heard a deep voice say something. The others told him it was the wind. He maintains that it was thank you.',
    truth: 'They sit where the path is worst. I have plotted it: each has a cliff beside it, or a false turning. I do not say that they mean it. Three times in fog I have steered by a cairn that is on no map, and come down whole, and been chased that night by, I think, the same cairn.',
  },
  'beast.slagyoke': {
    look: 'They were hitched for a day of hauling. Nobody has come to say the day is over.',
    signs: 'Two tracks side by side, always the same five strides apart, and a smooth groove swept into the ash between them. Stumps along the way are ringed with rust at the height of a knee. If you find one track and no groove, go gently: that one has had bad news.',
    life: 'They graze like any old pair and quarrel like one. Trouble one, and both turn. Then they step apart, very politely, and the chain comes up off the ground between them: that is the moment to be somewhere else, and well to the side. They cannot steer once they run. Whatever the chain catches on, it catches on for both, and they go down in a heap and take their time about getting up.',
    tale: 'The kilns on [[land.3|the Reach]] were hauled up in pieces, they say, by forty pairs in one long day. At dusk the drovers went in to supper, and the ash came down on the road behind them. Thirty-nine pairs were unhitched. Some nights the smiths leave a gate open and a trough full, in case somebody comes home for the evening.',
    truth: 'I have watched one for a week after its fellow fell. It keeps to its own side of the path, and leaves room for the other. It could slip the yoke now: the pin is long gone, and I saw it lift the thing off to scratch, and then put its head back in.',
  },
  'beast.ashbanner_vell': {
    look: 'She has lost every fight she had without the banner. Both of them.',
    signs: 'Red on a ridge where nothing red grows. [[beast.raider|The raiders]] under it stand straighter than usual, and somebody has laid their fires in a row. When she drives the pole in, listen to your own blows: they start to land as if there were a mattress in the way.',
    life: 'Three villages claim her, and two would like it kept quiet. She plants the pole at her own back, and while it stands, half of every blow at her, or any raider near it, goes for nothing. Get to the foot of it and haul. It comes down, and she reels as if she had been handed a letter. Or back away, and see whether her temper brings her out.',
    tale: 'They say that there is no banner left, only the mending. Each patch is cut from the coat of a raider who fell beneath it. Whoever joins her is shown the hem and told to pick a place for later. Those who laugh are sent home. Those who choose with care, and ask about the stitching, are given a tent.',
    truth: 'I was brought one thread of it, out of [[land.3|the Reach]], at some cost. It is wool, and nothing else. The raiders stand fast because they believe she will never run while it is up. She never runs while it is up, because they are all looking at her.',
  },
};
