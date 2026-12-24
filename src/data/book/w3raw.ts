import type { Shelf, Want } from '../itembook';

/** Those who were not there: a maker of means hangs one over the workbench, and asks no questions about who fought for it. */
const WALL: Want = { who: ['makers'], skill: 'total', from: 110, purse: 6000, oneIn: 3 };

/** Items 2, wave 3 (docs/design/items2.md), §4.1: what is found, fought for or gathered, with its odd ask. `goods` only. */
export const W3_RAW: Shelf = {
  goods: [
    {
      id: 'tr_captainplume', name: "Captain's Plume", tier: 1, worth: 55, icon: '🕊️', look: 'feather+gilt', color: '#6a9a3a', group: 'Trophies', recarve: 0.1,
      desc: 'Green, and far too good for the hat it came off. He had it brushed every morning by somebody who hated him.',
      hint: 'It was on the hat. The hat is gone.',
      from: [{ boss: 'camp:1', odds: 0.2, dry: 9 }],
    },
    {
      id: 'tr_coppertooth', name: 'Copper Tooth', tier: 1, worth: 60, icon: '🦷', look: 'fang:metal+gilt', color: '#d98a4a', group: 'Trophies', recarve: 0.1,
      desc: "One of eleven. He paid for each with somebody else's kettle.",
      hint: 'He smiled, and you saw how he spent it.',
      from: [{ beast: 'wat_coppersmile', odds: 0.35, dry: 5 }],
    },
    {
      id: 'tr_clatterclaw', name: 'Clatter Claw', tier: 1, worth: 60, icon: '🦀', look: 'claw:scale+gilt', color: '#c8583a', group: 'Trophies', recarve: 0.1,
      desc: 'It opens and shuts by itself for a day or so. After that it only does it when you are not looking.',
      hint: 'You heard this before you saw him.',
      from: [{ beast: 'old_clatterjack', odds: 0.35, dry: 5 }],
    },
    {
      id: 'tr_hookedlip', name: 'Hook-Scarred Lip', tier: 1, worth: 60, icon: '📎', look: 'hide:scale+gilt', color: '#6a8478', group: 'Trophies', recarve: 0.1,
      desc: 'Nineteen old scars, and one that is newer and a good deal wider. It makes a leather that has heard it all before.',
      hint: 'Every angler on the Levels has left something here.',
      from: [{ beast: 'gristlejaw', odds: 0.35, dry: 5 }],
    },
    {
      id: 'tr_bogkey', name: "Bog Warden's Key", tier: 2, worth: 95, icon: '🗝️', look: 'key:metal+moss', color: '#7f8f5a', group: 'Trophies', recarve: 0.15,
      desc: 'It opens a door that sank before your grandmother was born. He was still guarding it.',
      hint: 'He was guarding something. He had forgotten what.',
      from: [{ boss: 'camp:2', odds: 0.2, dry: 9 }],
    },
    {
      id: 'tr_mantlesod', name: 'Mantle Sod', tier: 2, worth: 130, icon: '🌱', look: 'block:leaf+moss+gilt', color: '#6f9a4a', group: 'Trophies', recarve: 0.15,
      desc: 'A square of turf that nobody cut. It has its own daisies, and one very confused beetle.',
      hint: 'A piece of the hill that got up.',
      from: [{ boss: 'wb_mossback', odds: 0.5, dry: 3, agents: 0.05 }],
    },
    {
      id: 'tr_briarpelt', name: 'Briar Pelt', tier: 2, worth: 125, icon: '🐻', look: 'hide+moss+gilt', color: '#6a4a34', group: 'Trophies', recarve: 0.15,
      desc: 'More thorn than fur by now. Fold it carefully. Then find something for your hands.',
      hint: 'He grew into the hedge, or it grew into him.',
      from: [{ beast: 'hackthorn', odds: 0.35, dry: 5 }],
    },
    {
      id: 'tr_drumskin', name: 'Drum Skin', tier: 2, worth: 120, icon: '🥁', look: 'roll:leather+gilt', color: '#4f8f7e', group: 'Trophies', recarve: 0.15,
      desc: 'Tight, damp and never quite still. Tap it and the frogs stop, for miles, to hear what you want.',
      hint: 'When this stops, so does the whole fen.',
      from: [{ beast: 'thrumgill', odds: 0.35, dry: 5 }],
    },
    {
      id: 'tr_thumbring', name: "Warlord's Thumb-Ring", tier: 3, worth: 160, icon: '💍', look: 'ring:metal+ember', color: '#c86a3a', group: 'Trophies', recarve: 0.22,
      desc: 'Big enough for a wrist. It is still too hot to put down and too heavy to keep holding.',
      hint: 'He pointed with it. People went.',
      from: [{ boss: 'camp:3', odds: 0.2, dry: 9 }],
    },
    {
      id: 'tr_siltcrown', name: 'Silt Crown', tier: 3, worth: 190, icon: '👑', look: 'crown:bone+moss', color: '#b8a860', group: 'Trophies', recarve: 0.22,
      desc: 'Eel bone, reed and river gold, all grown together. It drips. It has been out of the water for a week.',
      hint: 'She was a queen of something, and wore it.',
      from: [{ boss: 'wb_murkmother', odds: 0.5, dry: 3, agents: 0.05 }],
    },
    {
      id: 'tr_stairseal', name: 'Stair Seal', tier: 3, worth: 150, icon: '🔘', look: 'sigil:stone/rune+gilt', color: '#8a8aa0', group: 'Trophies', recarve: 0.22,
      desc: 'Round, flat, stamped with a stair that goes down on both sides.',
      hint: 'It let some people pass, once.',
      from: [{ boss: 'warden', odds: 0.2, dry: 9, agents: 0.02, depth: 5 }],
    },
    {
      id: 'tr_bannerscrap', name: 'Banner Scrap', tier: 3, worth: 200, icon: '🚩', look: 'roll:cloth/flame+gilt', color: '#d8482e', group: 'Trophies', recarve: 0.22,
      desc: 'A yard of red cloth. Hang it up and somebody down the street stands a little straighter.',
      hint: 'They followed this, and she only carried it.',
      from: [{ beast: 'ashbanner_vell', odds: 0.35, dry: 5 }],
    },
    {
      id: 'tr_frozenbeard', name: 'Frozen Beard', tier: 4, worth: 260, icon: '🧔', look: 'lock+frost+gilt', color: '#d8e8f4', group: 'Trophies', recarve: 0.3,
      desc: "Two winters' worth, in one piece. There is a spoon in it.",
      hint: 'He never cut it, and you did, rather.',
      from: [{ boss: 'camp:4', odds: 0.2, dry: 9 }],
      wanted: WALL,
    },
    {
      id: 'tr_bankedcoal', name: 'Banked Coal', tier: 4, worth: 270, icon: '🌋', look: 'ember+gilt+spark', color: '#ff8a3d', group: 'Trophies', recarve: 0.3,
      desc: 'It has been burning since before there was anybody to be warm. It is in no hurry about you.',
      hint: 'The last thing in there still lit.',
      from: [{ boss: 'wb_kilnheart', odds: 0.5, dry: 3, agents: 0.05 }],
      wanted: WALL,
    },
    {
      id: 'tr_lostlamb', name: 'Uncounted Lamb', tier: 4, worth: 300, icon: '🐑', look: 'orb:fur+frost+gilt', color: '#f0f6fa', group: 'Trophies', recarve: 0.3,
      desc: 'A lamb of snow, as long as your thumb. It does not melt. It would like to be counted.',
      hint: 'There was always one more than she thought.',
      from: [{ boss: 'wb_shepherd', odds: 0.5, dry: 3, agents: 0.05 }],
      wanted: WALL,
    },
    {
      id: 'tr_mawtooth', name: 'Hungering Tooth', tier: 4, worth: 280, icon: '🦷', look: 'fang:bone+blood+glow', color: '#ff7fd8', group: 'Trophies', recarve: 0.3,
      desc: 'Leave it by a loaf and see.',
      hint: 'It is not finished.',
      from: [{ boss: 'rift:The Hungering Maw', odds: 0.4, dry: 4, agents: 0.04 }],
      wanted: WALL,
    },
    {
      id: 'tr_secondstep', name: 'Second Footprint', tier: 4, worth: 280, icon: '👣', look: 'shard:glass/moon+glow', color: '#8a7dff', group: 'Trophies', recarve: 0.3,
      desc: 'A footprint, whole, and thin as a pane. It fits your boot. It fitted your boot before you tried.',
      hint: 'There were two of these for every one it made.',
      from: [{ boss: 'rift:Veyr, Who Walks Twice', odds: 0.4, dry: 4, agents: 0.04 }],
      wanted: WALL,
    },
    {
      id: 'tr_unmadehand', name: 'Unfinished Hand', tier: 4, worth: 280, icon: '✋', look: 'stone/hand+ember+glow', color: '#a87448', group: 'Trophies', recarve: 0.3,
      desc: 'Three fingers and the idea of a fourth.',
      hint: 'Somebody stopped halfway through him.',
      from: [{ boss: 'rift:Gorrath the Unmade', odds: 0.4, dry: 4, agents: 0.04 }],
      wanted: WALL,
    },
    {
      id: 'tr_reedbone', name: 'Reed of Bone', tier: 4, worth: 280, icon: '🦴', look: 'bone+blood+glow', color: '#efe8d8', group: 'Trophies', recarve: 0.3,
      desc: 'A finger bone with five neat holes. The tune is in there already. You only add the breath.',
      hint: 'She hummed through this.',
      from: [{ boss: 'rift:Sister Hollowbone', odds: 0.4, dry: 4, agents: 0.04 }],
      wanted: WALL,
    },
    {
      id: 'tr_clapper', name: 'Cracked Clapper', tier: 4, worth: 280, icon: '🔔', look: 'bell:metal+crack+glow', color: '#7aa0c0', group: 'Trophies', recarve: 0.3,
      desc: 'There were eight before it. Nobody will say what happens at ten.',
      hint: 'It rang, and you are still here, so keep this.',
      from: [{ boss: 'rift:The Ninth Bell', odds: 0.4, dry: 4, agents: 0.04 }],
      wanted: WALL,
    },
  ],
};
