import type { Words } from '../wikidefs';

/** The nine crafts (docs/design/wiki.md). */
export const WORDS: Words = {
  'skill.smithing': {
    look: 'Making hard things soft for just long enough to change their minds. It is hot, loud and exact, and the good ones speak either very little or at the top of their voices.',
    signs: 'It begins at the Forge, with a sack of [[res.rock_copper|copper]] ore and a great deal of blowing. Hilde Toll keeps the fire. Everybody\'s first bar comes out crooked. She taps it, listens, and hands it back, and her face tells you what the bar said.',
    life: 'Ore goes in as dirt and comes out as a bar, always less of it than you hoped. The bar goes back, again and again, and is struck while the colour is right and never after. A blade wants little metal, a cuirass a heap, and boots a strip of [[skill.leatherwork|skin]] inside, or the wearer complains. Each harder metal asks for a better hand, and lets you know it.',
    tale: 'What a smith cools a blade in is a family secret. The Hobleys used rain from a north roof. The Tarrants put in salt and said grace over it. Old Ivo Hobley sent his apprentices out into the yard before he did it, every time, and took the mixture to his grave, as he had threatened to, in a jug.',
    truth: 'Five families\' secrets are in my desk, left to the Hall for want of heirs. I have read them all. They are water. But a smith who believes in his trough waits for the one right moment to use it, and the waiting makes the blade.',
  },
  'skill.cooking': {
    look: 'Fire, a pan, and something that was swimming this morning. No other craft takes such pains over a thing that is meant to be gone by nightfall.',
    signs: 'Catch a [[res.fish_minnow|minnow]], carry it to the Hearth, and hold it over the heat until it stops looking at you. That is the first lesson, whole. Mother Ressa gives it with a spoon in her hand, and she has yet to let a beginner go away with only a fish.',
    life: 'Raw, a fish does nobody any good. Cooked, it puts back what the day took out, and the bigger the fish, the more of the day. After fish come the crops, for a pot holds more than went in: [[res.crop_hearthroot|a root]] makes a minnow go round, and [[res.crop_moonbarley|barley]] makes a root respectable. A good cook sends people out heavier than they came in. It is the cheapest armour there is.',
    tale: 'There is one pot at the Hearth that belongs to nobody. People put in what they can spare, and people eat from it, and the two are not compared. "Sit down, and then tell me why you can\'t stay," says Mother Ressa. A man called Huw Prentiss once asked what was in it. He was handed the spoon.',
    truth: 'Somebody wrote a recipe down in the first winter, on the back of a wagon bill, and the Hall has it. Take flour, if there is any. Take fat, if there is any. It goes on so. At the foot: serve hot, and do not say what was left out. Ressa has never seen it. She cooks from it daily.',
  },
  'skill.woodcraft': {
    look: 'Planks first, and then everything else. A smith can bury a mistake under a polish. A joiner has to make a chair of his, and then somebody sits on it.',
    signs: 'Bring [[res.tree_pine|pine]] to the Workbench and saw it until you have a plank that is the same thickness at both ends. This takes longer than people allow for. Cooper Haldric works close by. If he passes you something and says hold, then hold it. He may be a while.',
    life: 'A plank is a log that has been reasoned with. Cut along the grain it is strong, and cut across it is kindling. From planks come bows, which must bend and come back, staves, which must do neither, and shields, which do the thinking for the arm behind them. Each finer wood wants a surer hand, and [[res.tree_ash|ashwood]] shows every slip. Nothing is wasted at a bench but afternoons.',
    tale: 'The commonest errand a joiner has is a stool that rocks. Haldric no longer looks up for it. "Hold it still," he says, and takes a shaving off one leg, and charges nothing. Simon Lathey, who had a bench in the town before him, kept a tally of stools on the wall behind it, and ran out of wall.',
    truth: 'I had one of those stools stood on the great table in the Hall, which is true. It did not rock. Neither did the next four. It is the floors. Every joiner knows it, and takes off the shaving regardless, because people like to see something done.',
  },
  'skill.alchemy': {
    look: 'Cooking for people who are already unwell. The bench is cleaner, the smells are worse, and everything is measured twice, once for its strength and once for whoever has to swallow it.',
    signs: 'A handful of [[res.herb_dawnpetal|dawnpetal]], the Alembic, and a steady wrist. Dorcas Venn has beginners brew the small red tonic, and stands near while they do. It should turn colour slowly. If it turns quickly, she says, open the door first and explain afterwards.',
    life: 'Leaves go in, heat goes under, and what climbs over the neck and comes down the other side is the part that matters. Draughts mend, there and then, and the stronger ones come from [[skill.herbalism|herbs]] that grow in worse places. Tonics lend: quicker hands, a harder skin, a better temper in a fight. What they lend, they take back. Nobody has yet brewed one that lets you keep it.',
    tale: 'Before the town had one apothecary it had two, the sisters Bassett, who stirred in opposite directions. Each said that the other\'s would turn the stomach, and patients were asked at the door which way they had been brought up. When Hester died, Alys stirred every second batch the other way round, and would not discuss it.',
    truth: 'Whatever mends a wound is sold red, and people trust the red. Boiled honestly, the herb comes out brown. The red goes in last and does nothing whatever. Leave it out, and the wounded mend more slowly. Both things are true, and no brewer will stay to hear them together.',
  },
  'skill.enchanting': {
    look: 'To take a thing apart so thoroughly that whatever made it good comes out as a light, and then persuade the light to live in something else. The stones help. Nobody knows why.',
    signs: 'It begins at the Runestone Circle, with a piece of gear that has seen you through a good deal and will not see you through the next thing. Set it among the stones and let it be broken. Vesper Ault, who sweeps there barefoot, says that the stones keep asking something. Beginners look at her to see what.',
    life: 'There are four works, learnt in order of regret. The first sharpens one virtue of a piece, or dulls it. The second throws them all in the air. The third writes in a new one, where there is room. The last asks a thing to be better than it is, and is paid whether or not the thing agrees. [[skill.smithing|Smiths]] regard all four as criticism, and so they are.',
    tale: 'Couples parting for good used to have the wedding cup broken at the stones, and share out the light evenly. It was thought kinder than a lawyer. Rafe and Merle Dell went up to do it, quarrelled over who should carry the cup, and were seen going home with it. Neither would ever say who had won.',
    truth: 'People suppose that enchanters put the light into things. It is what the maker left there by paying attention. I was present when a child\'s spoon went into the circle by mistake, one that her father had whittled. A plain [[skill.woodcraft|bit of pine]]. We all had to look away.',
  },
  'skill.talismanry': {
    look: 'Rings and pendants made from parts of animals that did not offer them. It is finer work than that sounds. The good ones look as if they had simply been found that way.',
    signs: 'Take something off the first beast that you are proud of, and go to the Trophy Lodge. The heads on the wall are spoken of there as neighbours who have moved, so wipe your feet and ask after them. The first band anybody makes is only plaited [[beast.boar|boar]]. It holds.',
    life: 'The carver works round what is there. A curve stays a curve, held in [[res.rock_iron|ore]] straight from the rock and never smelted, because the metal must keep its own shape too. Each piece has one virtue, and it is the beast\'s: quickness, stubbornness, a way of not letting go. A new hand brings out a little, a master far more. What was never in the beast, nobody can carve.',
    tale: 'At the first cut the carver says aloud how the beast died, and is expected to tell it fairly. Hob Winterly was a liar in every other department of his life, but he would not touch a piece if the story had been improved. He once sent a guild captain home, in front of the whole company, to think again.',
    truth: 'Half the talismans in the march are cut from something bought at a stall. I had two bands made up, one bought and one fought for, and no carver could tell them apart, even with a lens. The man who had done the fighting did not need the lens.',
  },
  'skill.leatherwork': {
    look: 'A skin wants to rot, and a tanner wants it not to, and the smell is the two of them arguing. What comes out at the end is soft, quiet, and will outlive them both.',
    signs: 'Follow your nose to where people stop talking and breathe through their mouths. That is the Tannery. A few skins, such as [[beast.boar|boars]] wear, and a log of pine are all that a first curing asks. Bring other clothes to go home in. Dogs will follow you for a week.',
    life: 'The skin is scraped, soaked and left with something bitter until it forgets itself. Each country has its way: pine in the wood, oak and bog leaf in [[land.2|the fen]], smoke in the Reach, ice water in the snow. Then it is cut. [[skill.smithing|A smith]] makes you a wall to stand behind. A tanner makes something to move in, and a good jerkin is not where the blow was going.',
    tale: 'A tanner never has to ask for room at the Hearth. Ansel Rudge turned this to account. For years he walked in on crowded nights, sat down among strangers, and had the whole table by the time his soup came. The house put up with it, and charged him for the other chairs.',
    truth: 'Buyers run a thumb over leather and pay less for a scar. Ansel Rudge paid more. He cut jerkins with the scar across the ribs, on the inside, where nobody would see it. Healed skin is thicker than skin never hurt. That part, he used to say, has been tried.',
  },
  'skill.stonewright': {
    look: 'One takes a stone that has no corners and gives it some. All the rest, bridges and towers and roads that stay where they are put, is the same thing done a great many times.',
    signs: 'Start at a [[res.crag_field|crag]] with chisel, wedge and low hopes, and bring what you cut to the Mason\'s Yard. Una Plumb is there. She lays a line along a beginner\'s first block. Silence is praise. If she says a word, it is the right one, and you begin again.',
    life: 'One face is cut flat, and the others are measured from it, so that a mistake made early is made six times. Good blocks go to the realm\'s works, course upon course, and whoever lays them is written on the plaque. Some stone is kept for edges, and a blade drawn over it bites better. [[res.crag_slate|Slate]] splits thinner and forgives less. The eye for it comes before the back does.',
    tale: 'When the last course of a wall is laid, the masons stand off, and the eldest of them kicks it. That is the whole ceremony. Dunmore Sprague kicked one so hard that he limped ever after, and was equally proud of the wall and the limp. Nobody else was ever allowed to repair it.',
    truth: 'The plaques name those whose blocks show. Break a wall open, and between its two good faces it is packed with rubble: the chipped, the crooked, everybody\'s first tries. Faces alone would fall apart by spring. What holds a wall up is the middle, and the middle is mistakes.',
  },
  'skill.kilncraft': {
    look: 'Mud, made permanent by fire. The shaping looks like the clever part. The clever part is standing in front of the heat, watching a colour, and not going to see about lunch.',
    signs: 'Cut [[res.clay_red|red clay]] from the bare bank beside the shallows, bring pine to burn, and go to the Kiln. Everybody fires a small flask first. Feed the fire, wait, and look in at the mouth. Dull is asleep. Cherry is what a flask wants. White has gone too far.',
    life: 'The potter has no measure but the eye. A fire climbs from dull to cherry, to orange, to straw, and every ware has its one colour and must be kept there, with a log thrown in time. Pine burns quick, oak burns hot, and [[res.clay_blue|blue clay]] asks for more of both. When it is done, it rings. The pots are used up in other people\'s trades, and no potter minds.',
    tale: 'At a firing, nobody may name the colour but the one who throws the logs. The others can see it, of course, and stand there with their mouths shut, swelling. Old Gaffer Reddaway dismissed three helpers for it in one winter. The fourth, a polite boy, was found to have written ORANGE on his hand.',
    truth: 'Cherry, orange, straw: every potter uses the words, and no two disagree about the colour. I have asked them all what a cherry is. None has ever seen one. It grows nowhere in the march. Somebody, once, stood in front of a fire here, and was reminded of home.',
  },
};
