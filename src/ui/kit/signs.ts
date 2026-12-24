/**
 * The interface's own signs, in place of the system font's emoji (docs/design/look2-ui.md, "Signs"). The game's data and
 * its lines keep their emoji, which plain text needs; where they become html, the drawing takes their place:
 *   signIcon('🎒')        one sign: a menu button, a crest
 *   signs(html)           every known emoji that html shows; its attributes, options and text fields stay as they are
 *   attuneIcon(node)      an attunement, by its id
 *   skillIcon('mining')   a skill, by its id
 * A new sign is one line of SIGNS: a look of the icon kit with its colour at the end. One that is not there stays an emoji.
 */
import { SKILL_BY_ID, type SkillId } from '../../data/skills';
import { signPicture } from '../maticon';

/** By emoji, without the "draw it in colour" that may follow it. */
export const SIGNS: Readonly<Record<string, string>> = {
  // the menu
  '☰': 'bars#e0b45c', '🎒': 'pack#b9783f', '🛡': 'shield#8fa6bf', '📜': 'scroll#ecd9a8', '🌍': 'world#4a8fc4', '📔': 'book~#e8c060#a8503c',
  '📖': 'openbook#7a4c8c', '⚙': 'cogwheel#a9adb8', '❔': 'question#f0c050', '🐞': 'ladybird#d8483c', '🗺': 'mapsheet#e6d3a0', '📍': 'mappin#dc4a3e',
  // skills and their tools
  '⚔': 'crossed#c4ccd8', '🪓': 'axe#b4bcc8', '⛏': 'pick#aab2c0', '🎣': 'fishrod#a8743c', '🌿': 'sprig#6fae5a', '🌱': 'seedling#7cc24e',
  '🕸': 'cobweb#d8d6e0', '🔨': 'hammer#a4a9b6', '🛠': 'hammer#c8a064', '🍳': 'pan#5d6070', '🏹': 'bow#b07a44', '⚗': 'flask#6fd0c0',
  '🧿': 'amulet#58a0e0', '🧵': 'spool#c8584c', '🧱': 'bricks#b8604a', '🏺': 'jar#c07a4c', '🔧': 'wrench#a9b4c2', '✂': 'shears#b4bcc8',
  '🔍': 'lens#d0a050', '🔎': 'lens#d0a050', '🔭': 'spyglass#c89a48', '🧭': 'compass#d0a050', '⏳': 'hourglass#a87444', '⚖': 'scales#d8a848',
  // what is carried, kept, given
  '💰': 'pouch#d0a048', '📦': 'crate#b98a56', '🎁': 'gift~#f0d070#b8443c', '🧺': 'basket#c89a58', '🛒': 'basket#c89a58', '🛢': 'barrel#a06c40',
  '🔒': 'padlock#d8a848', '🗝': 'key#d0a04a', '🔑': 'key#d0a04a', '🏆': 'trophy#f0c04c', '💎': 'gem#5cc0f0', '👑': 'crown#f0c04c',
  '🔮': 'orb#a878e8', '🔔': 'handbell#e0b04a', '📯': 'horn#d8b070', '🕯': 'candle#f0e4c0', '🏮': 'lamp#e8904a', '🔩': 'spike#a4a9b6',
  '🔗': 'chain#a9adb8', '🏷': 'label#e0c890', '🗑': 'bin#8f94a2', '🔘': 'coin#a88a68', '🗡': 'sword#c4ccd8', '🥾': 'treads#a06a40',
  // paper
  '📰': 'newsheet#ece4d0', '📃': 'sheet#efe6cc', '📒': 'book~#f0e4c0#c89038', '📓': 'book~#c8d0dc#4c6484', '📬': 'letter#efe6cc', '✉': 'letter#efe6cc',
  '📈': 'graph#efe6cc', '✏': 'quill#e8c060', '✒': 'quill#dfe4f0', '🖋': 'quill#dfe4f0', '💬': 'bubble#efe6d4', '📌': 'mappin#e0a03c',
  // food and drink
  '🍗': 'drumstick#c07a44', '🍖': 'meat#c06a48', '🍲': 'bowl#d89048', '🥣': 'bowl#e0c890', '🍯': 'crock#e0a030', '🍶': 'bottle#d8dce4',
  '☕': 'cup#c8a888', '🥚': 'egg#efe0c4', '🧪': 'phial#d85c8c', '🍄': 'mushroom#d0584c', '🌾': 'grain#e0b850', '🐟': 'fish#78a8c8',
  // places and land
  '🏡': 'house#c0603c', '🏛': 'hall#c8c0ac', '⛺': 'tent#c8a468', '🚪': 'door#9a6a40', '🌲': 'tree#4c8c4c', '⛰': 'mount#8a8a98', '🕳': 'pit#8a8490',
  '🟫': 'block:crust#8a5c3a', '🚩': 'pennant#d04c40', '⚑': 'pennant#d04c40', '🏁': 'pennant#e0b04a', '🏳': 'pennant#e6e2d6', '🎯': 'target#d04c40',
  // weather, light, force
  '🔥': 'blaze#ec6a2c', '💥': 'burst#ec6a2c', '✨': 'twinkle#ffe27a', '⚡': 'lightning#ffd84a', '🌀': 'swirl#6cb8e8', '❄': 'snowflake#bfe6fa', '💧': 'droplet#4a9ce0',
  '🩸': 'droplet#c8303c', '🌫': 'mist#c0c8d4', '🌕': 'coin:stone#efe6cc', '🔆': 'blaze#f0b040', '♾': 'loop#e0b45c', '🔁': 'cycle#a9c0a0', '⚠': 'warning#f0b83c',
  // living things
  '💀': 'deathhead#e4dcc8', '🦴': 'bone#e6dcc0', '❤': 'heart#d8404c', '💚': 'heart#5cb85c', '👁': 'eye#6cb070', '💪': 'gauntlets#b08a60', '🤝': 'mitts~#8a5c36#c89a6a',
  '👤': 'person#5c80b0', '🧑': 'person#8a9a5c', '👣': 'footprints#c8a070', '🐾': 'pawprint#b08058', '🕊': 'dove#eceaf0', '🐦': 'dove#6ca4d8', '🐔': 'hen#f0e8dc',
  '🐓': 'hen#c87840', '🐝': 'bee#f0b83c', '🐗': 'boarhead~#c88a80#7a5a48', '🐺': 'wolfhead#8a90a0', '🐉': 'drakehead#5ca86c', '🦌': 'antlers#d8b88c',
  '🌼': 'flower#f0c84a', '🍃': 'leafblade#7cb84c',
};

/** By the node's id (game/attune.ts): the family's own weapon or tool wherever the node changes how it is used. */
export const ATTUNE: Readonly<Record<string, string>> = {
  edge_deep: 'sword+blood#c4ccd8', edge_bulwark: 'shield/shield~#f0d890#5c7c9c', edge_wide: 'sweep#dfe6f2', edge_thirst: 'heart#d8404c', edge_tally: 'deathhead#e4dcc8',
  edge_unyield: 'mount#8a8a98', edge_riposte: 'cycle#c4ccd8', edge_headsman: 'axe+blood#a4a9b6', edge_titan: 'gauntlets#c89a58', edge_cleave: 'crossed#d8b060',
  string_pin: 'mappin#e0a03c', string_eye: 'eye#e0a83c', string_quick: 'arrow~#e8e0d0#c4ccd8', string_barb: 'hook#b4bcc8', string_quiver: 'quiver~#d04c40#a06a40',
  string_first: 'target#d04c40', string_split: 'forkarrow~#7cb84c#c4ccd8', string_wind: 'wingboot#9a7048', string_mark: 'pawprint#d04c40', string_dead: 'target#e0a83c',
  rod_well: 'droplet#4a9ce0', rod_frost: 'snowflake#bfe6fa', rod_flow: 'hourglass#a87444', rod_calm: 'candle#f0e4c0', rod_pyre: 'blaze#ec6a2c',
  rod_ward: 'shield/flame~#ffd070#b0503c', rod_siphon: 'droplet#c8303c', rod_static: 'lightning#ffd84a', rod_nova: 'burst#ec6a2c', rod_ever: 'loop+ember#f0903c',
  hew_rhythm: 'pick#aab2c0', hew_split: 'log#a8784c', hew_spare: 'feather#eceaf0', hew_seam: 'gem#5cc0f0', hew_heart: 'heart:gem#f0903c', hew_lore: 'scroll#ecd9a8',
  wild_still: 'fishrod#a8743c', wild_eye: 'eye#6cb070', wild_tend: 'seedling#7cc24e', wild_trove: 'basket#c89a58', wild_snare: 'snare#b08858', wild_lore: 'book~#c8d0dc#4c6c4c',
};

/** Two skills whose emoji is not a drawing of what they do. */
const SKILLS: Readonly<Record<string, string>> = { enchanting: 'mote#b088f0', talismanry: 'amulet#58a0e0' };

const plain = (emoji: string) => emoji.replace('\uFE0F', '');
const html = new Map<string, string>();
/** Made once each, and only when first shown. */
function picture(id: string, look: string): string {
  let h = html.get(id);
  if (h === undefined) html.set(id, (h = signPicture(id, look)));
  return h;
}
/** The sign of an emoji, or the emoji itself when it has none. */
export function signIcon(emoji: string): string {
  const e = plain(emoji), look = SIGNS[e];
  return look ? picture(`e${e.codePointAt(0)!.toString(16)}`, look) : emoji;
}
export const attuneIcon = (n: { id: string; icon: string }): string => (ATTUNE[n.id] ? picture(n.id, ATTUNE[n.id]) : signIcon(n.icon));
export const skillIcon = (id: string): string => (SKILLS[id] ? picture(`sk-${id}`, SKILLS[id]) : signIcon(SKILL_BY_ID[id as SkillId].icon));

/** What `signs` must step over (tags with their attributes, and what can only hold text), or a sign. */
const PARTS = new RegExp(`<(option|textarea|title|svg)\\b[\\s\\S]*?</\\1>|<(?:"[^"]*"|'[^']*'|[^>"'])*>|(?:${Object.keys(SIGNS).join('|')})\\uFE0F?`, 'gu');
/** Html with the drawing in place of every emoji that has one. */
export const signs = (text: string): string => text.replace(PARTS, (m) => (m[0] === '<' ? m : signIcon(m)));
