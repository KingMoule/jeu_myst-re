/**
 * The laws of The Cut (docs/design/menus-cut.md) that a machine can check, over css and over code that writes css: what
 * breaks one is told with its file, line and words. The look itself is checked by eye.
 */
export type Law = 'round' | 'gradient' | 'blur' | 'face' | 'small' | 'colour';
export interface Offence { law: Law; file: string; line: number; text: string }

/** The faces, and what may stand behind them until they are there. */
const OURS = /^(['"]?Cut (Line|Block)['"]?|sans-serif|inherit|var\(--(cut|block|font-body|font-title|font-code)\))$/;
export const LEAST = 13;

/** Splits at `sep`, but not inside brackets. */
function split(s: string, sep: RegExp): string[] {
  const out: string[] = []; let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++; else if (s[i] === ')') depth--;
    else if (!depth && sep.test(s[i])) { out.push(s.slice(from, i)); from = i + 1; }
  }
  return [...out, s.slice(from)].map((t) => t.trim()).filter(Boolean);
}
const HEX = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|lab|lch)a?\(|\b(?:white|black|red|gold|orange|yellow|green|blue|gray|grey|silver|crimson|brown|purple)\b/i;
/** Is this shadow soft? (its third length: the blur) */
export const soft = (shadow: string): boolean => split(shadow, /,/).some((one) => {
  const n = split(one, /\s/).filter((t) => /^(-?[\d.]+[a-z]*$|(var|calc)\()/.test(t) && !/^var\(--(?!sp|blur)/.test(t));
  return n.length > 2 && parseFloat(n[2]) !== 0;
});
/** A size that is too small to read, in px; relative sizes count when they shrink. 0 hides a word: that is no text. */
const small = (v: string): boolean => {
  const m = /^(-?[\d.]+)(px|em|rem|%|pt)?$/.exec(v.trim());
  if (!m || !+m[1]) return false;
  return m[2] === 'em' ? +m[1] < 1 : m[2] === '%' ? +m[1] < 100 : m[2] === 'rem' ? +m[1] * 16 < LEAST : m[2] === 'pt' ? (+m[1] * 4) / 3 < LEAST : +m[1] < LEAST;
};

/** One ink laid as an image (a rule of a given thickness): flat, so no gradient. */
const FLAT = /linear-gradient\(\s*((?:[^(),]|\([^()]*\))+?)\s*,\s*\1\s*\)/g;
/** What one declaration breaks. `kit`: the inks are mixed in this file. */
export function breaks(prop: string, value: string, kit: boolean): Law[] {
  const v = value.replace(/!important/, '').trim(), out = new Set<Law>();
  if (/radius/.test(prop) && !/^(0(px|%)?[\s/]*)+$/.test(v) && v !== 'inherit') out.add('round');
  if (/gradient\(/.test(v.replace(FLAT, '')) && !/mask/.test(prop)) out.add('gradient');
  if (/blur\(\s*(?!0(px)?\s*\))/.test(v) || (/^(box|text)-shadow$/.test(prop) && soft(v)) || [...v.matchAll(/drop-shadow\(((?:[^()]|\([^()]*\))*)\)/g)].some((m) => soft(m[1]))) out.add('blur');
  const font = prop === 'font' && !/^(inherit|initial|unset)$/.test(v);
  const size = font ? /(?:^|\s)((?:[\d.]+(?:px|em|rem|%|pt)|var\(--fs-[\w-]+\)|calc\([^)]*\)))(?:\s*\/\s*(?:var\([^)]*\)|[\w.%-]+))?\s+(.+)$/.exec(v) : null;
  const faces = font ? size?.[2] ?? v : /^(font-family|--(font-\w+|cut|block))$/.test(prop) ? v : '';
  if (faces && !split(faces, /,/).every((f) => OURS.test(f))) out.add('face');
  if (small(font ? size?.[1] ?? '' : prop === 'font-size' || prop.startsWith('--fs-') ? v : '')) out.add('small');
  if (!kit && !/^(--mk|mask|-webkit-mask|font|grid|animation|transition|content|will-change)/.test(prop) && HEX.test(v.replace(/--[\w-]+|url\([^)]*\)|'[^']*'|"[^"]*"/g, ''))) out.add('colour');
  return [...out];
}

const blank = (s: string) => s.replace(/[^\n]/g, ' ');
const PROPS = 'border(?:-[a-z]+)*-radius|font(?:-family|-size)?|(?:box|text)-shadow|(?:-webkit-)?(?:backdrop-)?filter|background(?:-color|-image)?|color|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke|(?:-webkit-)?mask(?:-image)?|accent-color|caret-color|scrollbar-color';
const CAMEL = 'borderRadius|fontFamily|fontSize|font|boxShadow|textShadow|filter|background|backgroundColor|color|borderColor';

/** Everything that breaks a law in one file. In code: css in strings, `style=`, `el.style.x = '...'` and canvas `font = '...'`. */
export function offences(file: string, text: string, kit = false): Offence[] {
  const out: Offence[] = [], css = file.endsWith('.css');
  const src = text.replace(/\r\n/g, '\n').replace(/\/\*[^]*?\*\//g, blank).replace(css ? /$^/ : /(^|\s)\/\/.*/g, blank);
  const at = (i: number) => src.slice(0, i).split('\n').length;
  const add = (i: number, prop: string, value: string) => { for (const law of breaks(prop, value, kit)) out.push({ law, file, line: at(i), text: `${prop}: ${value.trim().slice(0, 90)}` }); };
  if (css) {
    for (const m of src.matchAll(/(?<=[{;]\s*)([\w-]+)\s*:\s*((?:[^;{}"']|"[^"]*"|'[^']*')+)(?=[;}])/g)) add(m.index, m[1], m[2]);
    return out;
  }
  for (const m of src.matchAll(new RegExp(`(?<![\\w.$-])(${PROPS}|--[a-z][\\w-]*):[ ]?([^;"\`<>{}]*?)(?=[;"\`}<]|\\$\\{)`, 'g'))) {
    if (/^\s*('|$)/.test(m[2]) || !/[;"'`{\s]/.test(src[m.index - 1] ?? ' ')) continue; // (`{ color: '#fff' }` is data, not css)
    add(m.index, m[1], m[2]);
  }
  for (const m of src.matchAll(new RegExp(`(?:\\.style)\\.(${CAMEL})\\s*=\\s*(['"\`])(.*?)\\2`, 'g'))) add(m.index, m[1].replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), m[3]);
  // (on a canvas: the size and the face stand in one string, and a face may stand alone in another)
  for (const m of src.matchAll(/(['"`])((?:(?:bold|italic|normal|\d{3}|\$\{\w+\}) )*(?:[\d.]+|\$\{[^}]+\})px [^'"`]*?(?:'[^']*'[^"`]*?|serif|monospace|system-ui))\1/g)) add(m.index, 'font', m[2].replace(/\$\{[^}]+\}(?=px)/, '20').replace(/\$\{[^}]+\}/g, 'inherit'));
  for (const m of src.matchAll(/['"`][^'"`\n]*\b(Georgia|Segoe UI|Tahoma|Times New Roman|Consolas|system-ui|(?<!sans-)serif|monospace)\b/g)) if (!out.some((o) => o.law === 'face' && o.line === at(m.index))) add(m.index, 'font-family', m[1]);
  return out;
}

/** A window's root, as the code writes it: its name (null: none), and whether a sheet lies under it (the kit's `.frame`, or `dress`). */
export interface Root { line: number; menu: string | null; sheet: boolean }
/**
 * The roots in a file of code: each tag that is a `panel`, a `modal` or bears `data-menu`, and each element made by hand that
 * is given one of those (`nameMenu`, `className`), read with the eight lines around it. Such a root may leave the sheet to the
 * element right inside it (the map of the great world).
 */
export function roots(text: string): Root[] {
  const out: Root[] = [], lineOf = (i: number) => text.slice(0, i).split('\n').length, words = (c: string) => c.split(/\s+/);
  const isWindow = (c: string) => words(c).some((w) => w === 'panel' || w === 'modal');
  for (const m of text.matchAll(/<\w+\s[^<>]*>/g)) {
    const cls = /\bclass="([^"]*)"/.exec(m[0])?.[1] ?? '', menu = /\bdata-menu="([^"]*)"/.exec(m[0])?.[1] ?? null;
    if (menu === null && !isWindow(cls)) continue;
    out.push({ line: lineOf(m.index), menu, sheet: words(cls).includes('frame') });
  }
  const lines = text.split('\n'), name = '((?:this\\.)?\\w+)';
  lines.forEach((l, i) => {
    const near = lines.slice(Math.max(0, i - 8), i + 9).join('\n');
    const named = new RegExp(`\\bnameMenu\\(${name}, '([\\w-]+)'\\)`).exec(l), made = new RegExp(`${name}\\.className = '([^']*)'`).exec(l);
    const of = (v: string, rest: string) => new RegExp(`(?<![\\w.])${v.replace('.', '\\.')}${rest}`).test(near);
    if (named) out.push({ line: i + 1, menu: named[2], sheet: of(named[1], "\\.className = '([^']* )?frame[ ']") || of(named[1], '\\.innerHTML = `<div class="([^"]* )?frame[ "]') || near.includes(`dress(${named[1]},`) });
    else if (made && isWindow(made[2]) && !near.includes(`nameMenu(${made[1]},`)) out.push({ line: i + 1, menu: null, sheet: words(made[2]).includes('frame') });
  });
  return out;
}
