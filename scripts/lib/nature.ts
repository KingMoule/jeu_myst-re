/** Trees, stones and small plants of every land, for scripts/spritesheet.ts. */
import { grow, plantPalette, VARIANTS, type PlantKind } from '../../src/render/plants';
import { cragSprite, fromMatrix, rockSprite, smallSprite, treeSprite } from '../../src/render/sprites';

/** The last: paints of its own over the plant's (a crag's moss is not its stone). */
const GROWN: [PlantKind, string, string, Record<string, string>?][] = [['oak', '#3a7a2e', '#5a3a22'], ['mast', '#4f862c', '#6b4423', { O: '#c89a52', q: '#75482a' }], ['pine', '#1f4a36', '#4a3020'], ['snowpine', '#427468', '#4a3020'], ['birch', '#7a9a3a', '#cfc8b8'], ['willow', '#5f7a3a', '#5a4630'], ['ash', '#c9c3a4', '#4f463e'], ['iron', '#3e4a52', '#2a2a30'], ['dead', '#4a3a2a', '#4a3a2a'], ['bush', '#748f38', '#4a3020'], ['rock', '#6a625c', '#4a3020'], ['split', '#6c6861', '#4a3020'], ['slab', '#6c6861', '#4a3020'], ['stones', '#6c6861', '#4a3020'],
  ['stump', '#3a7a2e', '#8a5c36'], ['rubble', '#8a8078', '#4a3020'], ['reed', '#7a8a3a', '#7a4a28'], ['cane', '#7a8a3a', '#8a7a50'], ['sedge', '#7a8a3a', '#4a3020'], ['fern', '#4a8a3a', '#4a3020'], ['flower', '#3f7a35', '#e0607a'], ['crystal', '#a6e4ff', '#4a3020'], ['crag', '#8a8474', '#8a8474', { g: '#5f8a3a' }]];
export const NATURE = (): [string, HTMLCanvasElement][] => [
  ['oak', treeSprite('oak', '#3a7a2e', '#5a3a22')], ['pine', treeSprite('pine', '#1f4a36', '#4a3020')], ['snowpine', treeSprite('snowpine', '#427468', '#4a3020')], ['dead', treeSprite('dead', '#000', '#4a3a2a')], ['stump', treeSprite('stump', '#3a7a2e', '#5a3a22')],
  ['rock', rockSprite('#6a625c', '#6a625c', false)], ['copper', rockSprite('#6a625c', '#c47a45', false)], ['rubble', rockSprite('#6a625c', '#c47a45', true)], ['crag', cragSprite('#8a8474', '#5f7a3a', false)], ['crag cut', cragSprite('#8a8474', '#5f7a3a', true)],
  ['bush', smallSprite('bush', '#748f38')], ['reed', smallSprite('reed', '#7a8a3a')], ['flower', smallSprite('flower', '#3f7a35')], ['crystal', smallSprite('crystal', '#a6e4ff')],
  ...GROWN.flatMap(([k, leaf, bark, own]) => Array.from({ length: VARIANTS }, (_, v): [string, HTMLCanvasElement] => [`${k} ${v}`, fromMatrix(`grown:${k}:${v}`, grow(k, v), { ...plantPalette(leaf, bark), ...own })])),
];
