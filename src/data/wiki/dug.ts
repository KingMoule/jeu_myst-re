import type { Words } from '../wikidefs';

/** What is felled, mined, cut and dug, pines to blue clay (docs/design/wiki.md). */
export const WORDS: Words = {
  'res.tree_pine': {
    look: 'A dark, straight tree with its needles held close and its lowest branches already dead. The first thing most people here ever take an axe to, and it seems to have been told so.',
    signs: 'From the town walls outward through [[land.1|the Greenwood]], on any ground that stays dry, and here and there along the near side of the fen. They stand a few paces apart and little grows under them. On a still morning you smell them before you count them.',
    life: 'A pine grows up rather than out, which is why a plank of it is long, light and never wide. The wood is soft and splits where it is asked to. Cut it and you have a stump. Turn away, tie your load, say something about the weather, and there is a pine there again, the same height and no wiser. None gives more than a handful of logs.',
    tale: 'Hessa Loy cuts most of what the town burns, and holds that a pine is the one tree that does not take it personally. In the early winters Corben Astley, keeper of the woodpile, gave out logs by the stick for fear the trees would run out, and slept on the pile to be sure of it.',
    truth: 'Corben Astley also counted, being that sort of man. His book has the number of pines outside the south gate in the second winter. I paid a boy to count them again. The number is the same. We have [[skill.logging|cut that wood]] every day since, and it has not noticed.',
  },
  'res.tree_oak': {
    look: 'Broad, crooked and in no hurry, with a crown wide enough to hold an argument under. It looks less like a tree than like a decision that somebody made a long time ago.',
    signs: 'Where the wood ends and the ground goes soft, oaks stand on whatever has not. They hold the humps and firm edges of [[land.2|the Mirefen]], and a few have followed dry ground on into the ash. If you have wet feet and can see an oak, walk to the oak.',
    life: 'An oak spends its youth on roots and only then looks up. The timber that comes of it is heavy, close and slow to do anything, burning included. It wants a practised arm: a beginner\'s axe bounces, and the whole fen hears it. Cut, it comes back, though it takes longer about it than [[res.tree_pine|a pine]] does, and leaves the impression that this was a favour.',
    tale: 'When a child is born at the edge of the fen, the family pushes an acorn into the ground and tells everybody which spot. The tree is the child\'s, and so is the shade. Old Tamsin Rook could point out hers from the door, and did, to anyone who stopped to ask the way.',
    truth: 'I went through the birth book and sent a man round with a list. Not one of those acorns came up. Tamsin Rook\'s oak was old before her grandmother was born. Jays plant the oaks: they bury their supper and forget where. We owe all that shade to bad memory.',
  },
  'res.tree_ash': {
    look: 'Pale leaves, grey trunk, grey branches: a tree that seems to have been drawn and never coloured in. Then the wind moves it, and a good deal of somebody else\'s hillside falls on your hat.',
    signs: 'Grey on grey is hard to see, so look for whatever does not smoke. Ashwoods keep to slopes in [[land.3|the Ashen Reach]] where the crust bears a man\'s weight, and some have gone over into the first of the snow. Under a stand of them a person can sit down.',
    life: 'Nothing else of any height grows in the Reach, and the ashwood manages it by being slow to catch. A spark lands on a leaf, considers, and goes out. The timber is light for its strength and very straight in the grain, and [[skill.woodcraft|joiners]] who have worked it are tiresome about all others. It takes a patient stroke. Swing in a temper and the axe comes back to discuss it.',
    tale: 'Families who lost someone in the Reach used to have a bowl turned from ashwood and set at supper, empty, for a year, so that the place should not close up. Edith Harbottle kept hers out for the rest of her life. Strangers took it for a spare, and she let them use it.',
    truth: 'For years I kept a saucer of ashwood seed on my sill, and watered it, and nothing came. Then I set a candle down in the wrong place. Within the week the saucer was green. We say that the tree survives the fires. It has been waiting for them.',
  },
  'res.tree_iron': {
    look: 'Black needles and a trunk like a cast pillar, with the snow piled round it and none upon it. You may lean on it. You may not carve your name.',
    signs: 'On the white ground of [[land.4|the Whitewold]] it is the one thing that is properly dark, so a fair day shows it from a long way off. In bad weather, listen. An axe on ironbark does not thud. It clangs, and the sound walks a mile over snow.',
    life: 'It puts on so little in a year that you need a lens to count it. The outside grows first, hard enough to turn a nail, and everything a tree does it then does behind that wall. Cutters open one notch and keep to it, since a blow is wasted anywhere else. The timber within is dark, and sinks in water. No tree in this book gives fewer logs.',
    tale: 'Cutters in the snow carry two axes: a good one, and one for the first blow of the day. Bertram Holt broke seven heads in a season and hung them from his porch, where they swung and clashed whenever the wind got up. His neighbours were fond of him. They moved, all the same, one at a time, upwind.',
    truth: '[[skill.logging|Cutters]] call the thick side the weather side. I had a slab sent down with the south marked in chalk, and the thick side is the sunny one. Cold it can bear. What splits it is a warm noon before a hard night. It is armoured against nice days.',
  },
  'res.rock_copper': {
    look: 'A brown boulder with orange in its cracks and green on its shoulders, as if something had been spilt on it and then regretted. Softer than it looks, and so is the beginner.',
    signs: 'Copper breaks the surface all through [[land.1|the Greenwood]], so close to town that on a still day the picks can be heard from the gate, and again along the near edge of the fen. Look for one rock in two colours, standing a little proud of the grass.',
    life: 'The ore runs in thin threads, and the stone round it is poor stuff that crumbles, which suits a first pick. A few honest blows open it, a few lumps come away, and then for a while it is only a rock. Walk on to the next. By the time you are back, frost and rain have worked another face loose. The metal melts easily and bends before it breaks.',
    tale: '"Green on the stone, gold in the glove" is the first thing anybody is taught about copper, generally by somebody with clean gloves. Luke Yarrow believed it. He dug all one summer under the greenest rock in the wood, and by autumn he had a hole so good that his sister kept apples in it.',
    truth: 'The green is copper that has already gone. Rain has been at it, and that is the stain it made going out. A green rock is where the copper was. [[skill.mining|Good miners]] look beside it, at the dull stone that nobody points to. So did Yarrow\'s sister, going for apples.',
  },
  'res.rock_iron': {
    look: 'Grey, heavy and streaked with red, like an old gate that never was a gate. Lift a piece, and your arm believes it before your eye does.',
    signs: 'Red water is the sign. Where a trickle in [[land.2|the Mirefen]] runs the colour of strong tea and leaves a crust on the reeds, there is iron near, and it will be the only hard thing about. The rock goes on up into the ash, drier there and no easier.',
    life: 'Iron lies in bands as thick as a wrist, and does not come away for being asked. The knack is to strike where the red meets the grey. Each lump is dirty and puts its colour on everything: an iron miner is told by the cuffs, and by the washing line. [[skill.smithing|The Forge]] beats the dirt out of it. Most of what holds this town up, and shut, is iron.',
    tale: 'Hilde Toll judges it by ear. "Copper chatters. Iron says one thing and means it." The fen folk put a lump of the ore under the hearth of a new house, for weight, so that it will still be there in the spring. Enough of their houses have wandered for nobody to laugh at it.',
    truth: 'Smiths treat rust as a sickness. In the fen it goes the other way about. The iron comes out of the water as rust first, a red scum, and hardens into ore after. So a sword left out in the rain is not falling apart. It is going home.',
  },
  'res.rock_cobalt': {
    look: 'Dark stone with a blue in it that does not belong to the sky or the sea. Stand close and it hums, on one low note, like a person who thinks he is alone.',
    signs: 'Let the noise go down first: boots, buckles, talk. Cobalt is felt in the teeth sooner than the ear, and in [[land.3|the Ashen Reach]], with no leaves and no birds to cover it, the note carries. Then look for blue in a dark rock, brightest where somebody has broken it.',
    life: 'The ash country has it, and so has the hard rock where that country climbs into the cold. The blue runs in knots, so a vein is mostly stone and then suddenly not. It wants a heavier pick than [[res.rock_iron|iron]] does, and a cloth over the mouth, because the dust is bitter. The metal stays cold to the touch and keeps a keener edge than anything from the fen.',
    tale: 'The first miners in the Reach threw it away. It would not melt for them, it stank, and they said that something in the hill had come by night and swapped the good ore for it. Their grandchildren went back and sifted the heaps. Three families grew rich on them, and none has ever told the story from the beginning.',
    truth: 'I asked six miners to hum me the note, and was given six notes. So I stood them by the lump on my desk, one at a time, with a clerk to listen. The stone takes up whatever the man beside it hums under his breath, and keeps it for days. Not one of them knew that he hummed.',
  },
  'res.rock_star': {
    look: 'Near-black rock full of small white points, so that at dusk it looks like a piece of the night, badly cut out and put down in the snow to be fetched later.',
    signs: 'Go in poor light, if you must go at all. The points hold on to what there is, and a vein shows on the dark side of a drift where by day you would have walked past. It lies only in [[land.4|the Whitewold]], and the wind keeps it swept.',
    life: 'Most blows do nothing, and then one takes off a piece the size of a plum. The metal is paler than silver, and so light that smiths reach for it too fast. Only a hard white fire will move it. It does not tarnish, it does not rust, and [[skill.mining|miners]] say it has no smell. Everyone agrees that it came down out of the sky. They agree on nothing else.',
    tale: 'Each herding family has a grandfather who saw it fall. He was out late, there was a light, and by morning there was a hole with steam in it. The trouble is the night. No two families have the same one, and at shearing time they come to blows about it. While they lived, the grandfathers were the worst.',
    truth: 'What falls once makes one hole. This lies in bands, thin and thin and thick, the way snow lies, winter upon winter. I wrote out the grandfathers\' nights in a column. Not one of them was lying. It never fell. It has been falling, a little, all along.',
  },
  'res.crag_field': {
    look: 'A hump of pale stone with grass up to its knees and moss down one side. It looks as if it had sat down for a moment and been forgotten by whatever it was with.',
    signs: 'Leave the road; crags do. They stand in the open parts of [[land.1|the Greenwood]], grey among the green, and mostly uphill of wherever you are. The ones nearest the walls have been cut so often that they have a front, and a back to sit behind out of the wind.',
    life: 'This is plain stone, hard enough to build with and soft enough to be talked into a shape. A cutter looks for the crack that is already there, sets a wedge to it, and lets the rock finish the thought. The lumps go to the [[skill.stonewright|Mason\'s Yard]], dressed square, and put into walls, where with luck nobody notices them again. The crag seems no smaller for it. Crags never do.',
    tale: 'On the outlying farms a new bride brought one stone for the hearth, carried by herself from as far off as she liked. A big one was a compliment to the house. Nell Garrow brought a pebble, set it in the middle of the hearth where everyone would trip on it, and ran that farm for fifty years.',
    truth: 'Masons call the lichen on a crag the idler, and scrape it off before they begin. It has been eating into that stone since before there were masons, and every crack that takes a wedge is one that the lichen started. We only come for the end.',
  },
  'res.crag_slate': {
    look: 'Dark, upright and built of sheets, like a shelf of wet books with the titles worn off. I am told that I say this about a good many things. This time I am right.',
    signs: 'In a country of mud, listen to your own feet. Where they stop squelching and start to clack there is slate under you, and the crag is near: a dark edge standing out of the reeds, streaming water on the driest day. It keeps to [[land.2|the Mirefen]] and nowhere else.',
    life: 'Across the grain you may hammer until supper. Along it, one tap with a thin blade, and a sheet lifts off as if it had been waiting. Cutters lay an ear to the crag between strokes, because a sound sheet rings and a flawed one mutters. It keeps out water, it bears a load without creeping, and it is a good deal fussier than [[res.crag_field|fieldstone]] about who cuts it.',
    tale: 'Fen houses are dated by the doorstep. When the slate at the door has sunk until the frogs walk in, another is laid on top, and nobody takes the old one up. A family of four slates is thought newly come. The Pettigrews had nine, and would lead a guest into the water to be shown the edge of them.',
    truth: 'Everybody in the fen wants something under his feet that is not the fen. Slate is mud. The fen laid it down sheet upon sheet, and leaned on it for longer than I can write. When they stand on a doorstep, dry and proud, the bog is holding them up.',
  },
  'res.clay_red': {
    look: 'Wet red earth, smooth as butter and about as loyal. It comes off the bank in one long curl, takes the mark of every finger, and goes home with you on both boots.',
    signs: 'Go to where the [[res.fish_minnow|minnows]] lie, and look at the bank instead of the water. Close beside them it has been cut open, bare and red and shining, with no grass on it. Step there, and your foot stays a moment longer than you meant it to.',
    life: 'Any stream takes a hill to pieces and sorts it as it goes. Stones first, then gravel, then sand. What is left is too fine to settle anywhere but in the quiet by the bank, and that is clay. A cut can be dug out in a morning, and the water fills it again without being asked. Wet, it takes any shape. Only [[skill.kilncraft|a fire]] makes it keep its word.',
    tale: 'No pot leaves the shed with a thumbprint on it: that is the first rule of the trade. Bettany Crake turned every one to the light, and for each mark she found, the boy who made it went without pudding. She had four boys over the years. All of them grew very careful, and later, I understand, very stout.',
    truth: 'The oldest pot in the Hall is a broken one, from the first winter here. There is a thumbprint on the rim. It is very small. They were snowed in, hungry, with one fire between them, and somebody let a child help. I have never shown it to a potter.',
  },
  'res.clay_blue': {
    look: 'The colour of a bruise on its second day, heavy, close, and so cold that you look round for the shade you must be standing in. There is no shade. It is the clay.',
    signs: 'Blue begins where the trout do. Beside the runs of [[land.2|the Mirefen]], and at the last still pool of the wood before the fen takes over, the bank lies open and shows blue-grey instead of red. The water there is slow, clear and deeper than it looks.',
    life: 'Streams leave [[res.clay_red|red clay]] in passing. Blue is what a fen keeps. The water hardly moves, so the finest of everything sinks, packs down, and lies in the dark with no air near it. It cuts like cheese and weighs like guilt. It asks for a steadier spade than the red and a fiercer fire, and it stands up to a heat that makes red clay sit down.',
    tale: 'Potters of the red and potters of the blue did not marry. The blue said that red was for flowerpots. The red said that blue was for people who enjoyed digging. When Ansa Marl did it anyway, the two sides sat at two tables with their own cups, and by morning had broken all of each other\'s.',
    truth: 'I left a lump of blue on my desk through a dry spring, under some letters. Its skin turned red. It is all one clay, and blue is only what red was before it met the air. Two families, two tables and all that crockery, for want of an open window.',
  },
};
