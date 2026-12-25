// The laws of The Cut (docs/design/menus-cut.md, "Laws" 12 to 14) over every css file, every inline style and every window's root.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { offences, roots, soft, type Law } from '../scripts/lib/cutlaws';
import { MENUS } from '../src/ui/kit/menus';

// (read from the disk: vitest gives '' for a css file that a module imports, even with `?raw`)
const files = Object.fromEntries((readdirSync('src/ui', { recursive: true }) as string[]).map((f) => `src/ui/${f.replace(/\\/g, '/')}`).concat('src/main.ts').filter((f) => /\.(css|ts)$/.test(f)).map((f) => [f, readFileSync(f, 'utf8')]));
/** Where the inks are mixed: colours are written in these folders, the rest calls them by name. */
const KIT = /^src\/ui\/(kit|cut)\//;

/** What may stay, for good: round things that are round, and a clock hand (two flat inks, one hard edge). */
const ALLOWED: { law: Law; file: string; has: string; why: string }[] = [
  { law: 'gradient', file: 'src/ui/cut/hud.css', has: 'conic-gradient(#7d7c70 var(--remaining), #0000 0)', why: 'the time left on a slot' },
  { law: 'round', file: 'src/ui/realmmap.css', has: '50%', why: "the map's round marks: hub, crossing, fire" },
];
/** Windows not done yet: this list only gets shorter, and is empty when the last one is. */
const LATER: Record<string, Law[]> = {};

/** The windows opened every day, each with a silhouette of its own: a file in `src/ui/cut/sheets/`, laid with `dress`. */
const DRAWN = ['bags', 'skills', 'character', 'worldmap', 'quests', 'marchbook', 'realm', 'forge', 'market', 'vault'];
/** Silhouettes not cut yet: this one empties too. */
const UNCUT: string[] = [];

const found = Object.entries(files).flatMap(([file, text]) => offences(file, text, KIT.test(file)))
  .filter((o) => !ALLOWED.some((a) => a.law === o.law && a.file === o.file && o.text.includes(a.has)));
const told = (law: Law) => found.filter((o) => o.law === law && !LATER[o.file]?.includes(law)).map((o) => `${o.file}:${o.line} ${o.text}`);

describe('the laws of the look', () => {
  it('reads every file', () => {
    expect(Object.keys(files).filter((f) => f.endsWith('.css')).length).toBeGreaterThan(15);
    expect(Object.entries(files).filter(([, text]) => !text.trim()).map(([file]) => file)).toEqual([]);
  });
  it('no rounded corner', () => expect(told('round')).toEqual([]));
  it('no gradient', () => expect(told('gradient')).toEqual([]));
  it('no blur, no glow, no soft shadow', () => expect(told('blur')).toEqual([]));
  it('no face but ours, no serif', () => expect(told('face')).toEqual([]));
  it('no text under 13 px', () => expect(told('small')).toEqual([]));
  it('no colour written outside the kit', () => expect(told('colour')).toEqual([]));
  it('a window that is done leaves the list of those to do', () => {
    expect(Object.entries(LATER).flatMap(([file, laws]) => laws.filter((law) => !found.some((o) => o.file === file && o.law === law)).map((law) => `${file} ${law}`))).toEqual([]);
  });
});

describe('every window', () => {
  const code = Object.entries(files).filter(([path]) => path.endsWith('.ts') && !path.endsWith('/kit/sheet.ts')).map(([file, text]) => ({ file, text }));
  const all = code.flatMap(({ file, text }) => roots(text).map((r) => ({ ...r, at: `${file}:${r.line}` })));
  it('has its name on its root, and a sheet under it', () => {
    expect(all.length).toBeGreaterThan(20);
    expect(all.filter((r) => !r.menu).map((r) => `${r.at} no data-menu`)).toEqual([]);
    expect(all.filter((r) => !r.sheet && !UNCUT.includes(r.menu ?? '')).map((r) => `${r.at} ${r.menu}: no sheet`)).toEqual([]);
  });
  it('is on the list of names, and the list has no name without a window', () => {
    const src = code.filter((c) => !c.file.endsWith('/kit/menus.ts')).map((c) => c.text).join('\n');
    expect(all.filter((r) => !r.menu?.includes('$') && !(MENUS as readonly (string | null)[]).includes(r.menu)).map((r) => `${r.at} ${r.menu}`)).toEqual([]);
    expect(MENUS.filter((m) => !src.includes(`'${m}'`) && !src.includes(`data-menu="${m}"`))).toEqual([]);
  });
  it('that is opened every day has a silhouette of its own', () => {
    const laid = (name: string) => !!files[`src/ui/cut/sheets/${name}.ts`] && code.some((c) => new RegExp(`import \\{[^}]*\\} from '[^']*/sheets/${name}'`).test(c.text) && /\bdress\(/.test(c.text));
    expect(DRAWN.filter((n) => !laid(n) && !UNCUT.includes(n))).toEqual([]);
    expect(UNCUT.filter(laid), 'done: take them out of UNCUT').toEqual([]);
  });
});

describe('the eye that checks them', () => {
  it('finds the root of a window, named or not, with a sheet or without', () => {
    const seen = (t: string) => roots(t).map((r) => [r.menu, r.sheet]);
    expect(seen('<div id="a" class="panel frame" data-menu="bags"></div><div class="modal"></div><div data-menu="tip"></div>')).toEqual([['bags', true], [null, false], ['tip', false]]);
    expect(seen("const el = d();\nnameMenu(el, 'town');\nel.className = 'panel frame';")).toEqual([['town', true]]);
    expect(seen("const el = d();\nel.className = 'panel';\nreturn el;")).toEqual([[null, false]]);
    expect(seen("nameMenu(el, 'link');\nel.id = 'x';")).toEqual([['link', false]]);
    expect(seen('<b class="frame k-panel-x"></b> document.querySelector(".panel")')).toEqual([]);
  });
  const css = (d: string, kit = false) => offences('a.css', `.a { ${d}; }`, kit).map((o) => o.law), code = (t: string) => offences('a.ts', t).map((o) => o.law);
  it('sees each fault in css', () => {
    expect([css('border-radius: 4px'), css('border-top-left-radius: var(--r)'), css('background: linear-gradient(red, var(--b))').sort(), css('filter: blur(2px)'), css('box-shadow: 0 0 9px var(--a)'), css('text-shadow: 0 1px 2px var(--a)')])
      .toEqual([['round'], ['round'], ['colour', 'gradient'], ['blur'], ['blur'], ['blur']]);
    expect([css('font-family: Georgia, serif'), css('font: 700 14px/1 Arial'), css('font: 400 12px/1.2 var(--cut)'), css('font-size: 11px'), css('font-size: 0.9em'), css('--fs-xs: 11px'), css('color: #fff'), css('border: 1px solid rgba(0, 0, 0, 0.5)'), css('color: white')])
      .toEqual([['face'], ['face'], ['small'], ['small'], ['small'], ['small'], ['colour'], ['colour'], ['colour']]);
  });
  it('lets flat print through', () => {
    for (const d of ['border-radius: 0', 'border-radius: 0 0 0 0', 'background: linear-gradient(var(--soot), var(--soot)) 0 0 / 34px 2px no-repeat', 'box-shadow: inset 0 -3px 0 var(--on)', 'text-shadow: 1px 0 var(--a), -1px 0 var(--a)', 'filter: drop-shadow(1px 0 0 var(--a))',
      "font: 400 13px/1.2 'Cut Line', sans-serif", 'font: inherit', 'font: 700 var(--fs-md)/1 var(--block)', 'font-size: 0', 'color: var(--gold)', 'background: var(--red-soft)', 'color: transparent']) expect(css(d), d).toEqual([]);
    expect(css('color: #fff', true)).toEqual([]);
    expect(soft('0 2px 0 0 #000, inset 0 0 3px #000')).toBe(true);
  });
  it('sees them in code: a style in html, a property set, a canvas; data and comments are no style', () => {
    expect([code('`<i style="border-radius:3px;color:#fff">`'), code("el.style.fontSize = '11px'"), code("ctx.font = '10px sans-serif'"), code('ctx.font = "400 13px Georgia, serif"'), code("put(name, 'Georgia, serif')")])
      .toEqual([['round', 'colour'], ['small'], ['small'], ['face'], ['face']]);
    for (const t of ["const a = { color: '#fff' }", '// color: #fff; font: 9px serif', "ctx.font = \"400 13px 'Cut Line', sans-serif\"", '`<b style="color:${c}">`']) expect(code(t), t).toEqual([]);
  });
});

describe('what keeps the page quick', () => {
  it('no module of the page waits at its top level: Rollup then cuts the bundle in twenty more files', () => {
    for (const [f, text] of Object.entries(files)) expect(f.endsWith('.ts') ? text.match(/^(?:export )?(?:(?:const|let) .*= )?await /m) : null, f).toBeNull();
  });
  it('the bars of the player’s frame are scaled: a width that moves lays the page out at every frame', () => {
    expect(files['src/ui/ui.ts']).not.toMatch(/pf-(?:hpc?|xp)[^\n]*style\.width/);
    expect(files['src/ui/style.css'].match(/#pframe[^{]*\{[^}]*transition:[^;}]*\bwidth\b/)).toBeNull();
  });
});
