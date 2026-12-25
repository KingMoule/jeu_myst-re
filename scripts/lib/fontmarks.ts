/** Which characters a typeface of ours must draw: what the sources print and no sign (`ui/kit/signs.ts`) replaces by a picture. */
import { ACCENTED, type FontSource } from './ttf';
import { signOf } from '../../src/ui/kit/signs';

const ASCII = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('');
/** Always there, printed by the sources today or not. */
const MARKS = '’‘“”–—…·•×÷−✕✓★✦▲▼◆←→↑↓½¼¾°';
/** What players type: French and its neighbours, in chat and in names. */
const TYPED = `${ACCENTED}ŒœÆæ«»¿¡`;
/** Arrows that Unicode calls pictures and we write as letters (the same list as tests/emoji.test.ts). */
const LETTERS = '↖↗↘↙';

/** The characters beyond ASCII that these source texts print: comments left out, and emoji that become pictures. */
export function gameMarks(sources: string[]): string[] {
  const seen = new Set<string>(), out = new Set<string>();
  for (const s of sources) for (const line of s.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')) for (const c of line.replace(/(^|\s)\/\/.*$/, '')) if (c > '~') seen.add(c);
  for (const c of seen) if (c.codePointAt(0)! > 0xa0 && c !== '\ufe0f' && !signOf(c) && (LETTERS.includes(c) || !/\p{Extended_Pictographic}/u.test(c))) out.add(c);
  return [...out];
}
export const wanted = (marks: string[]): string[] => [...new Set([...ASCII, ...MARKS, ...TYPED, ...marks])];

/** No false bold or slant from the browser, ever: a family without a heavy face answers for every weight. */
export const fontCss = (fonts: FontSource[]): string => {
  const face = (family: string, file: string, weight: string) => `@font-face { font-family: '${family}'; src: url('./${file}.ttf') format('truetype'); font-weight: ${weight}; font-display: block; }`;
  return `/* Written by scripts/font.ts: change the drawings in this folder, not this file. */\n:root { font-synthesis: none; }\n${fonts.flatMap((f) => (f.heavy ? [face(f.family, f.file, `${f.weight}`), face(f.family, `${f.file}-bold`, '700')] : [face(f.family, f.file, '1 1000')])).join('\n')}\n`;
};
