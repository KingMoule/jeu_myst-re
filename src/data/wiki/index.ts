import type { Words } from '../wikidefs';

/**
 * Every written article, one `WORDS` a file beside this one (docs/design/wiki.md §6, §8). Loaded when the book is first opened
 * (a dynamic import of this module): the game's start and the server never carry the words.
 */
const files = import.meta.glob<Words | undefined>('./*.ts', { eager: true, import: 'WORDS' });

export const WORDS: Words = Object.assign({}, ...Object.values(files));
