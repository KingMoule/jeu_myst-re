// The Marchbook: the beasts of the fen and of the deep woods, in Archivist Pell's words (docs/design/wiki.md §4, §8).
// `look` is the kind's habit line, word for word (data/beastlore.ts HABITS, else MonsterDef.lore).
import type { Words } from '../wikidefs';

export const WORDS: Words = {
  'beast.toad': {
    look: 'Stand well off, and it comes to you underground. Half beaten, it goes down there once more.',
    signs: 'A wet cough, out of the ground. If it comes from the left, look right, for by then the toad has usually gone under. A line of soft earth heaving along towards you, with nothing on top of it, is a toad being discreet.',
    life: 'Most of it is water, and the rest is grudge. It drinks all spring and is round by summer. Walking takes it past things, so it goes under them. The feet are spades. It can hold a breath through as much of [[land.2|the fen]] as lies between you, though never for long, and it comes up swinging, since it cannot see who is there and has decided not to ask.',
    tale: 'When the toads sit up, fen folk bring the washing in. Mother Ressa keeps a small one in a jar on the sill and consults it before she hangs a sheet. "He\'s never wrong," she says. "He\'s only ever rude." [[skill.cultivation|Growers]] have been known to call in, on the pretext of soup.',
    truth: 'Bloated is an unkind word. That belly is a well. In a drought the toad lies down in the lowest place it can find and lets it all go, and every small thing in the hollow lives until the rain. I found this in a turf-cutter\'s diary, under Nuisances.',
  },
  'beast.lurker': {
    look: 'Lies so low that only a dim shape shows. Strike the shape, and you spare yourself its best blow.',
    signs: 'Gnats stop at an edge, as though there were a wall there, and will not cross it. Past that edge the water is a shade too dark and has no sky in it. Throw something. Mud splashes. A lurker takes offence, and offence is better met from over there.',
    life: 'It has the outline of a person and none of the particulars. It sinks until there is only a dimness, and then it waits, and it is better at waiting than anything else alive, if it is alive. The first blow has the whole of that patience behind it. Those that follow are ordinary. Disturb it before it has finished waiting, and its heart is never quite in [[skill.combat|the fight]].',
    tale: 'Fen folk never say that a man has drowned. They say he is waiting for someone, and they leave the door on the latch for him until spring. The custom is a kind one and has a single drawback. On foggy evenings, more than one family has looked up from supper and told him to wipe his feet.',
    truth: 'An old ferryman, blind in the fog, used to count them with his pole. They stand in two rows, evenly spaced, from shore to shore, a cart\'s width apart. There was a road there once. So [[land.2|the fen folk]] have it right: they are waiting. People line a road like that to see somebody go by. He is late.',
  },
  'beast.husk': {
    look: 'Slow enough to walk away from. The trouble is that they walk together.',
    signs: 'The footfalls try to come in step, and one is always late. There is a smell of wet sacking, and of a cellar opened after a long while. In a hard frost you can hear them a good way off, because they creak.',
    life: 'A husk is what [[land.2|the fen]] sends back: a body gone to root and peat, in what was once somebody\'s good coat. They stand about in company, all facing the same way, and all set off together when one is touched. None of them hurries and none of them stops. Strong men with a long start have been overtaken by husks. It is done by sitting down.',
    tale: 'The fen buries its dead with [[skill.stonewright|a stone]] at the head and a stone at the feet, and the name is spoken at each. It is good manners, and it is also ballast. Old Amos Reed, a modest man, had asked for one small stone. It had to be done again in the autumn.',
    truth: 'They are called mindless, for the way they walk together. Watch the hands, a warden told me, and he was right. Each has hold of the sleeve in front. Some bad night, in fog, they were told to keep hold until they were home. Nobody has told them anything since.',
  },
  'beast.mud_gulper': {
    look: 'Half sunk in its wallow, it passes for mud. It lets you come within two strides before it objects.',
    signs: 'Bubbles come up two at a time, side by side, and there is no frog anywhere. The mud in a wallow ought to be flat. Where it is domed, and glistens, and has a fly walking carefully round the edge of something, keep to the path.',
    life: 'This is the largest of the [[beast.toad|toads]] and the least ambitious. It digs a bath, gets in, and gives up everything above the eyelids. There is no cunning in it. Mud is simply where it lives, and you are standing in the doorway. The first swallow is a strong one. What comes after is a wet, heavy, reluctant sort of fight, conducted mostly sitting down.',
    tale: 'Corrin Dace, a ferryman, once slept off a good market day on what he took for the bank. It carried him across the marsh in the night and set him down outside his sister\'s. He maintained ever after that he had walked. His sister had seen the bank go home.',
    truth: 'The name is wrong, and so is the fear. Ibbot Stagg, who had seen inside more [[skill.trapping|creatures]] than anyone, wrote that there is never a thing in there but mud. It eats mud. It has preferences in mud. It goes for feet because they stir up the good layer.',
  },
  'beast.fen_leaper': {
    look: 'Lands hard. If it lands on nobody, it sits there winded, and blows on it count for more.',
    signs: 'Look for two deep prints, side by side and full of water, and then for the next two, which are much too far away. A croak that breaks off short means that it has seen you. A croak that starts again behind you means that you have met.',
    life: 'Picture a lean [[beast.toad|toad]] on legs borrowed from something taller. It folds up, fixes on the spot where you stand, and is in the air before the reeds have stopped moving. It cannot steer. All its thinking is done on the ground, and if you have walked off meanwhile it comes down in the wet with a smack, and sits there blowing, with no idea what to do next.',
    tale: 'Every midsummer the reed-cutters\' children race over the ditches, and whoever wins is Leaper for the year and carries no water. Emmot Reeve won it as a child and again as a grandmother. She had stopped jumping at the ditch, she said, and begun jumping at the far side of it.',
    truth: 'Here is a toad that cannot swim. I have two witnesses to it, and one wet sleeve. Each leap is from a dry hump to the next, and when the humps run out it has to make do. From the air, the driest thing in [[land.2|the marsh]] is the top of your head.',
  },
  'beast.siltcoil': {
    look: 'Keeps to wet ground and crawls slowly out of it. When its jaws close on nobody, it gulps silt.',
    signs: 'Still water that is turning, very slowly, round nothing, with every straw on it pointing the same way. On the bank, look for a winding groove as wide as a cartwheel\'s and quite smooth at the bottom. If the groove is wet, its owner has only just stepped out.',
    life: 'Here is a heavy snake, olive and yellow, with no use for chasing. It lies in loops and stirs. The silt goes round, and the reeds and [[res.fish_pike|fish]] and boots go round with it, always a little nearer to the middle. A steady walk takes a person out. Stopping to consider does not. Then the jaws shut, on somebody or on nothing, and it must swallow before it stirs again.',
    tale: 'Eel-men stir their porridge only the one way, and will take the spoon from a guest who stirs it back. Unwinding, they call that. Ask them what gets unwound and they look at [[land.2|the water]]. Ask Marten Withy, and he says, "The porridge," and moves his stool a little farther off.',
    truth: 'Uncoiled, it is quite short. I have a drawing, made by a man with more patience than sense. Most of those great lower loops are silt, packed round by the turning and smoothed to match. It has a very fair idea of what it looks like from the bank.',
  },
  'beast.fen_tender': {
    look: 'Mends every beast in the camp but itself. It has not thought that through.',
    signs: 'A hum, as of a woman with pins in her mouth. It goes about among the big beasts of a wallow at the height of your shoulder, and stops over each. Where it has stopped, the mud is trampled and nothing is bleeding. Look for whichever of them seems busy.',
    life: 'Thin, pale green and never still, it keeps to the back and throws what it has from there, without much conviction. Its mind is on the others. When [[beast.mud_gulper|one of them]] is hurt it turns that way entirely, and the wound closes from across the camp. It can do this only so often, and any knock will break the thread. It always looks surprised, and it always begins again.',
    tale: 'Healers in the fen tie a green rag to the door when they are tired. It means come back tomorrow, unless it is bad. Dorcas Venn has one, washed and folded, at the back of a drawer in [[skill.alchemy|the still-room]]. "I know where it is," she says, and that is all anyone has got from her on the subject.',
    truth: 'It is said, and by better heads than mine, that it forgets itself. I have an account of one that was hurt, and alone, and tried. It bent to its wound, and hummed, and nothing came. Whatever it is that it gives, it has to be looking at somebody else.',
  },
  'beast.hollin_stag': {
    look: 'Lowers its head and then stands stock still. There is time to walk round to the quiet end.',
    signs: 'Bark hanging in strips, higher than you can reach, and a clearing with the grass laid over in one long curve, like a page half turned. Do not stand on the page. At dusk the crown is heard knocking through [[res.tree_oak|the oaks]], well before there is any stag beneath it.',
    life: 'Red-brown, pale behind, and so heavy about the head that it must think before using it. It keeps a glade, and everything in it. When something stands too near it lowers its crown, holds it there, and then clears the whole front of the place in one swing. Behind, it is quite unguarded. Sometimes it rears first, and then the swing comes round nearly to its own shoulders.',
    tale: 'A young forester is sworn in under a crown that a stag has shed, nailed to a beam, and has to come at it from behind. That is held to be good practice for [[skill.combat|the rest]]. The old ones reach up and touch it on the way out. It is bad luck to hang one that was not given.',
    truth: 'All the drawings are of the front. Behind the stag, in the one safe place, there is usually a hind, a fawn, and not seldom a badger. They worked it out before we did. The beast knows. It faces the way it does so that there will be a behind.',
  },
  'beast.filchbrock': {
    look: 'It is carrying something home. It has been carrying something home all its life.',
    signs: 'A round hole under a root, swept clean, and a path to it no wider than a hand. Beside it, a row of small things set out by size: a button, a spoon, half a comb. None of it was ever worth stealing. All of it was worth finding.',
    life: 'A badger, near enough, brindled, broad as a keg, and always with something in its mouth. It never goes far from its door. The moment it is noticed it runs for the hole by the shortest way, and once it is in, that is that, until it feels like coming out. Most know only the one way home. Stand on that, and it has nothing left to do but [[skill.combat|fight]]. The careful ones dig a back door, a few strides off.',
    tale: 'Charcoal burners in [[land.1|the deep wood]] leave a spoon out on the last night of autumn, a poor one, so that the good ones are let alone. Dorrit Hale once put out her wedding spoon by mistake, and would not eat soup for a year. It came back to the step the next autumn, polished, with a second one beside it. She has never found out whose.',
    truth: 'It does not eat what it takes. I have watched one carry a candle-end out in the morning, show it to the wood, and carry it home again at night. I believe it is taking its things for a walk. What you see in its jaws when it runs is not plunder. It is whatever was next in turn.',
  },
  'beast.lampmoth': {
    look: 'Ferrymen used to steer by them. The fen kept the ferrymen.',
    signs: 'After sunset, a warm light low over the reeds, swinging a little, like a lamp in a hand. There is no hand. By day, look under the leaning trees for something grey and folded, the size of a tablecloth. The eye on either side of it is only a marking.',
    life: 'Wings as broad as a barn door, a furred body, and under that a lamp of its own making. Followed, it goes backwards, shaking out a dust that settles on the arms and legs like sleep, and whoever hangs back in that must wade. Right beneath the lamp the air is clear. The answer, against every instinct of [[skill.combat|a careful person]], is to keep up with it.',
    tale: 'Each ferry on [[land.2|the fen]] has one blue pane in its bow lamp. No moth shines blue, and a boat that shows none is not hailed, however well it is rowed. It cost a good many boats to settle on the colour. The first tin of paint is kept at the landing, empty, with the names written round it.',
    truth: 'Leading boats astray is the charge. But a frightened moth flies home, and home is a dry tree. The ferrymen who kept up all the way were found in the morning, very cold, on the only firm ground there was. Those who lost their nerve, and turned aside, were not.',
  },
  'beast.hackthorn': {
    look: 'Fights on with his thorns up, three breaths at a time. An arrow does not mind thorns.',
    signs: 'A thicket that was not there last week. Blackberries, trodden flat on one side. He snores, which carries, and wakes badly, which carries farther. If the briars ahead of you draw themselves up all at once, like the back of a cat, leave by the way you came.',
    life: 'A bear slept too long against a hedge, one winter, and the hedge took. The stems go in at the shoulder, and he no longer minds. When he is roused they rise, and each close blow costs the striker blood. They are heavy to hold up, so they soon lie down again, though now and then he lets them fly. He does not stop [[skill.combat|fighting]] to do any of it.',
    tale: 'Berry-pickers leave him the top of every bush, and he, they say, leaves them the bottom. A dyer, Maudlin Crewe, was once scratched by him from elbow to wrist, and had it pricked over in green when it healed. It was the fashion for years, among people who had never been near [[land.1|a wood]].',
    truth: 'He could have been rid of them. A trapper with tongs found him asleep, drew a dozen thorns, and was allowed to. Next day the bear was back at the hedge, his bare patch pressed to the stems. There are wrens in there. They had made a lot of noise.',
  },
  'beast.thrumgill': {
    look: 'On still nights Mirefen counts his beats. Nobody likes it when he stops.',
    signs: 'It is in the feet before it is in the ears. Puddles shiver. Herons leave, and a heron does not like to be seen leaving. Then the beat itself, slow, somewhere in the reeds. If it grows louder and does not grow quicker, he is walking, and this way.',
    life: 'He is a newt as long as a ferry, with a throat the colour of hot coals. He fills it like a drum, and lets go, and the sound crosses [[land.2|the fen]] as a wall would. It will throw a grown man on his back. A stout trunk or a boulder stops it, and water does not. Now and then there is another beat, for those who had stood up.',
    tale: 'On fen farms they count him aloud at supper, one beat each, round the table, and whoever has the last before the silence washes up. It began as a joke. It has not been one since the night he stopped almost at once. The cups from that supper are still on [[skill.cooking|the kitchen]] shelf, unwashed.',
    truth: 'What they fear, at those suppers, is the silence, and they are right. He is neither calling nor angry. He beats to hear how the ground rings back. When it rings full he falls silent and makes for high ground, and by morning the fen is under water.',
  },
};
