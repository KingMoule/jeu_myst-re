/** What is said about the things that have a name of their own (docs/design/items2.md §4.5): trophies and lures. Each line on the real thing only. */

/** An adventurer who called an elite with a lure. {lure}. */
export const LURE_LINES = ['rang the {lure}. something answered. it has a NAME', 'who uses a {lure} at dusk. me, apparently'];
/** An adventurer who came by a trophy. {boss}, {trophy}. */
export const TROPHY_LINES = ['{boss} is down, and I have the {trophy}. I am going to be unbearable about this', 'they let me carry the {trophy} home. it is looking at me'];

/** An enchanter who took a curio apart. {curio}. */
export const UNPICK_LINES = ['unpicked a {curio} at the Circle. sorry, small wonder'];

/** Why Sabeth has a buyer today, by trophy; any other gets the last line. {trophy}. */
export const COLLECTOR_LINES: Readonly<Record<string, string>> = {
  tr_captainplume: 'Two would-be captains are bidding for a plume.',
  tr_coppertooth: 'A tinker wants a Copper Tooth back. She says it was her kettle.',
  tr_clatterclaw: 'A schoolroom would like a Clatter Claw, for the back row.',
  tr_hookedlip: 'Three anglers have put their purses together for the Hook-Scarred Lip.',
  tr_bogkey: "Somebody has a door, and is asking after a Bog Warden's Key.",
  tr_mantlesod: 'A garden at Highside has a bare square, and will pay for Mantle Sod.',
  tr_briarpelt: 'A coach wants a Briar Pelt for its step, to keep the boys off.',
  tr_drumskin: 'A band of four has a drum and no Drum Skin.',
  tr_thumbring: "A very large man would like to try on the Warlord's Thumb-Ring.",
  tr_siltcrown: 'The players need a crown for the last act, and will pay for a Silt Crown.',
  tr_stairseal: 'A locksmith wants to hold a Stair Seal, and then he wants to keep it.',
  tr_bannerscrap: 'An old soldier is asking for a Banner Scrap, and will not say from which side.',
  tr_frozenbeard: 'A barber has a bare wall, and has heard of the Frozen Beard.',
  tr_bankedcoal: 'An inn with a cold back room is asking for a Banked Coal.',
  tr_lostlamb: 'A shepherd is one short, and has asked for the Uncounted Lamb.',
  tr_mawtooth: 'A baker with mice will pay for a Hungering Tooth.',
  tr_secondstep: 'A cobbler wants a Second Footprint, to see who made the boot.',
  tr_unmadehand: 'A sculptor would like the Unfinished Hand, for company.',
  tr_reedbone: 'A piper has come a long way for a Reed of Bone.',
  tr_clapper: 'A bell tower is one Cracked Clapper short.',
};
export const COLLECTOR_ANY = 'Somebody is asking for a {trophy}, and has brought the money.';
