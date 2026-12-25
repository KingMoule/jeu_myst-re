/**
 * Our own typefaces (`src/ui/font/`), from drawings in the sources to TrueType files. No download, no dependency.
 *
 *   npx vite-node scripts/font.ts [file...]                 writes src/ui/font/<file>.ttf and font.css, lists what is missing
 *   npx vite-node scripts/font.ts [file...] --proof [out]   and a proof sheet: every glyph, three sizes, a paragraph, the missing
 *                                                           (out: shots/font-proof.html, or a .png, which needs a browser)
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { FONTS } from '../src/ui/font';
import { fontCss, gameMarks, wanted } from './lib/fontmarks';
import { faces, writeTtf, type BuiltFont } from './lib/ttf';

const args = process.argv.slice(2), at = args.indexOf('--proof'), out = at < 0 ? '' : args[at + 1] ?? 'shots/font-proof.html', only = at < 0 ? args : args.slice(0, at), dir = 'src/ui/font';
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : /\.ts$/.test(e.name) ? [join(d, e.name)] : []));
const need = wanted(gameMarks(files('src').filter((f) => !/[\\/]font[\\/]/.test(f)).map((f) => readFileSync(f, 'utf8')))), made: { f: BuiltFont; ttf: Uint8Array; missing: string[] }[] = [];
for (const f of faces(FONTS)) {
  const { src } = f;
  if (only.length && !only.includes(src.file)) continue;
  const ttf = writeTtf(f), has = new Set(f.glyphs.map((g) => g.char)), missing = need.filter((c) => !has.has(c.codePointAt(0)!));
  writeFileSync(`${dir}/${f.file}.ttf`, ttf);
  made.push({ f, ttf, missing });
  console.log(`${dir}/${f.file}.ttf  '${src.family}' ${f.weight}  ${f.glyphs.length} glyphs  ${f.kern.length} pairs  ${ttf.length} bytes (${gzipSync(ttf).length} gzip)${missing.length ? `  missing ${missing.length}: ${missing.join('')}` : '  nothing missing'}`);
}
writeFileSync(`${dir}/font.css`, fontCss(FONTS));

if (out) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), text = 'The March wakes before its people do. Ovens first, then the forge, then the long wagons rolling out with 1,284 bricks and 36 crowns’ worth of rope — “home by dusk”, they say, and it is never dusk. Was it 3½ days? 4 × 25 = 100; 60% of nothing (or less) is still a bargain… Forêt d’Élise, « ça brûle » : Noël à l’île, cœur, ÇA GÈLE, señor ¿qué? ¡olé!';
  const sheet = made.map(({ f, ttf, missing }) => {
    const lack = new Set(missing), px = [13, 24, 56], t = (s: string) => [...s].map((c) => (lack.has(c) ? `<b class="no">${esc(c)}</b>` : esc(c))).join('');
    const line = 'Hollowmarch 0123456789', cells = [...need, ...f.glyphs.map((g) => String.fromCodePoint(Math.max(32, g.char))).filter((c) => c.trim() && !need.includes(c))].map((c) => `<i${lack.has(c) ? ' class="no"' : ''}><u>${esc(c)}</u><s>${esc(c)}</s></i>`).join('');
    return `<style>@font-face{font-family:'${f.src.family}';src:url(data:font/ttf;base64,${Buffer.from(ttf).toString('base64')}) format('truetype');font-weight:${f.weight}}</style>
<section style="font-family:'${f.src.family}',monospace;font-weight:${f.weight}"><h1>${t(`${f.src.family} ${f.weight}`)}</h1><p class="info">${f.file}.ttf, ${f.glyphs.length} glyphs, ${ttf.length} bytes, missing ${missing.length}. Red = not drawn yet, shown in another font.</p>
<div class="all" style="font-size:${px[1]}px">${cells}</div>${px.map((s) => `<p style="font-size:${s}px"><span class="info">${s}px</span> ${t(line)}</p>`).join('')}
<div class="two"><p style="font-size:${px[0]}px">${t(text)}</p><p style="font-size:${px[1]}px">${t(text)}</p><p class="dark" style="font-size:${px[0]}px">${t(text)}<br>AVAILABLE To. We, LT 1111 / 8888 / 0,25 / 9,40</p></div></section>`;
  }).join('');
  const html = `<!doctype html><meta charset="utf-8"><title>Proof</title><style>body{margin:0;background:#efe9dc;color:#1b1917;width:1280px}section{padding:20px 28px;border-bottom:6px solid #1b1917}h1{font-size:52px;font-weight:inherit;margin:0}p{margin:10px 0}.info{font:12px monospace;color:#6a5f50}.all{display:flex;flex-wrap:wrap;gap:4px}.all i{font-style:normal;width:46px;height:56px;background:#fff9ec;text-align:center;position:relative}.all u{text-decoration:none;line-height:42px}.all s{position:absolute;right:3px;bottom:1px;font:10px monospace;color:#a4977f;text-decoration:none}.no{color:#d11;background:#ffd9d2!important;font-weight:inherit}.two{display:grid;grid-template-columns:1fr 1.5fr 1fr;gap:28px}.dark{background:#1d2126;color:#efe6d0;padding:12px}</style>${sheet}`;
  mkdirSync(dirname(out), { recursive: true });
  if (out.endsWith('.png')) {
    const { launch } = await import('./browser.mjs'), b = await launch();
    try { const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), bad: string[] = []; p.on('console', (m: { text(): string }) => bad.push(m.text())); await p.setContent(html); await p.evaluate('document.fonts.ready'); const st = await p.evaluate('[...document.fonts].map((f) => f.family + " " + f.status).join(", ")'); await p.screenshot({ path: out, fullPage: true }); console.log(`browser ${b.version()}: ${st}${bad.length ? `\n${bad.join('\n')}` : ''}`); } finally { await b.close(); }
  } else writeFileSync(out, html);
  console.log(out);
}
