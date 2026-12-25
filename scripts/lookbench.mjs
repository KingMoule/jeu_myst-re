// The look bench: contact sheets of everything the game draws, the same on every run, and what a machine can measure
// on them (docs/LOOKBENCH.md says how to read and judge them).
//   npm run look                                    everything, into shots/look/now
//   npm run look -- --only creatures,icons          some families: creatures characters nature buildings lands scenes hours motion icons panels map
//   npm run look -- --out before                    another name for the run
//   npm run look -- --out after --against before    and sheets of what changed since that run (a name, or a folder)
//   npm run look -- --view 3d                       one view only (3d or 2d)
//   npm run look -- --out after --score 3,3,2,3,2,3 --note "words"   no run: adds the judge's marks to docs/look/history.md
// Dev only: the pages load scripts/lib/look from the dev server; nothing of it is in the players' build.
import { execSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { stageUi, UI_SCENES } from './lib/uiscenes.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const DRAWN = ['creatures', 'characters', 'nature', 'buildings', 'lands', 'scenes', 'hours', 'motion'];
const SCENES = ['scenes'];
const ALL = [...DRAWN, 'icons', 'panels', 'map'];
const only = opt('only', ALL.join(',')).split(',');
for (const f of only) if (!ALL.includes(f)) throw new Error(`No family "${f}": ${ALL.join(', ')}`);
const views = opt('view', '3d,2d').split(',');
const dirOf = (name) => (/[\\/]/.test(name) ? resolve(name) : resolve('shots/look', name));
const out = dirOf(opt('out', 'now'));
const mean = (l) => l.reduce((s, v) => s + v, 0) / Math.max(1, l.length);
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0;

/** The few numbers of a run the history keeps. */
function digest(run) {
  const of = (base, key, keep = () => true) => run.sheets.filter((s) => s.base === base).flatMap((s) => s.cells).filter((c) => key in c.read && keep(c.id)).map((c) => c.read[key]);
  const idle = (id) => id.endsWith('.idle');
  const r = {
    'creatures day': mid(of('creatures-3d-day', 'edge', idle)), 'lost day %': 100 * mean(of('creatures-3d-day', 'lost', idle)),
    'creatures night': mid(of('creatures-3d-night', 'nightEdge', idle)), 'lost night %': 100 * mean(of('creatures-3d-night', 'nightLost', idle)),
    'houses flat %': 100 * mean(of('buildings-3d-day', 'flat')), 'lands flat %': 100 * mean(of('lands-3d-day', 'flat')),
    'square ms': of('scenes-3d', 'ms', (id) => id === 'square.day')[0] ?? 0, calls: of('scenes-3d', 'calls', (id) => id === 'square.day')[0] ?? 0,
  };
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(1)]));
}

if (opt('score', '')) {
  const run = JSON.parse(readFileSync(join(out, 'look.json'), 'utf8')), marks = opt('score', '').split(',').map(Number);
  if (marks.length !== 6 || marks.some((m) => !(m >= 0 && m <= 5))) throw new Error('--score takes six marks of 0 to 5: readability,silhouette,light,detail,motion,coherence');
  const d = digest(run), file = resolve('docs/look/history.md');
  mkdirSync(resolve('docs/look'), { recursive: true });
  if (!existsSync(file)) writeFileSync(file, `# The look bench's history\n\nOne line a judged run (docs/LOOKBENCH.md). The marks are a judge's, 0 to 5; the rest is measured (0: not in that run).\n\n| Date | Version | Read. | Silh. | Light | Detail | Motion | Coher. | ${Object.keys(d).join(' | ')} | Note |\n|${' --- |'.repeat(8 + Object.keys(d).length + 1)}\n`);
  appendFileSync(file, `| ${run.when.slice(0, 10)} | ${run.version} ${run.commit} | ${marks.join(' | ')} | ${Object.values(d).join(' | ')} | ${opt('note', '').replace(/\|/g, '/')} |\n`);
  console.log(`Added to ${file}`);
  process.exit(0);
}

const t0 = Date.now();
mkdirSync(out, { recursive: true });
// (the last run's own files, nothing else: --out may name any folder)
if (existsSync(join(out, 'look.json'))) for (const f of readdirSync(out)) if (f === 'look.json' || f.endsWith('.png')) rmSync(join(out, f));
const server = await createServer({ server: { port: 5230, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await launch();
const errors = [], sheets = [], findings = [], took = {};

/** A page of the game with its clock and its dice pinned, and its loop held once it is up. */
async function open({ query = '', width = 1280, height = 720, mobile = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage(), who = query || 'solo';
  page.on('pageerror', (e) => errors.push(`[${who}] ${e.stack || e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${who}] ${m.text()}`));
  await page.addInitScript(() => {
    // 23 December 2026, noon: the same second for every run
    const at = 1798027200000;
    Date.now = () => at;
    let s = 1;
    window.__lookSeed = (n) => (s = n >>> 0);
    Math.random = () => {
      let t = (s = (s + 0x6d2b79f5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const raf = window.requestAnimationFrame.bind(window);
    // the game's loop (main.ts `frame`) gets counted frames of a sixtieth, and is held when they are used up
    let clock = 0, left = 40, held = null;
    window.requestAnimationFrame = (f) => raf((t) => (f.name !== 'frame' ? f(t) : left > 0 ? (left--, f((clock += 1000 / 60))) : (held = f)));
    window.__lookGo = (n) => {
      const f = held;
      (left = n), (held = null);
      window.requestAnimationFrame(f);
    };
    window.__lookHeld = () => !!held;
  });
  await page.goto(url + query);
  await page.waitForSelector('#nm', { timeout: 60000 });
  await page.fill('#nm', 'Lookbench');
  await page.click('#go');
  await page.waitForFunction(() => window.__game && window.__renderer && window.__ui, null, { timeout: 90000 });
  await page.waitForFunction(() => window.__lookHeld(), null, { timeout: 60000 });
  return page;
}
const keep = (r) => {
  sheets.push(...r.sheets);
  findings.push(...(r.findings ?? []).map((f) => ({ ...f, view: r.view ?? '' })));
};
const timed = async (name, f) => {
  const at = Date.now();
  await f();
  took[name] = +((Date.now() - at) / 1000).toFixed(1);
};

/** The families the renderer draws, in one view. */
async function drawn(view, families = DRAWN.filter((f) => f !== 'scenes')) {
  const list = families.filter((f) => only.includes(f)), withIcons = families !== SCENES && view === '3d' && only.includes('icons');
  if (!list.length && !withIcons) return;
  let page;
  await timed(`open ${view}`, async () => (page = await open({ query: view === '2d' ? '?realm=big&2d' : '?realm=big' })));
  await page.evaluate(async () => (await import('/scripts/lib/look/stage.ts')).setup());
  for (const f of list)
    await timed(`${f} ${view}`, async () => {
      try {
        keep({ ...(await page.evaluate(async (f) => (await import('/scripts/lib/look/families.ts')).FAMILIES[f](), f)), view });
      } catch (e) {
        errors.push(`[${f} ${view}] ${e.message}`);
      }
    });
  if (withIcons)
    await timed('icons', async () => {
      const lay = async (filled) => {
        const size = await page.evaluate(async (filled) => (await import('/scripts/lib/look/icons.ts')).layIcons(filled), filled);
        await page.setViewportSize({ width: 1280, height: Math.max(720, size.h) });
        return (await page.screenshot({ clip: { x: 0, y: 0, width: size.w, height: size.h } })).toString('base64');
      };
      const full = await lay(true), empty = await lay(false);
      keep(await page.evaluate(async ([a, b]) => (await import('/scripts/lib/look/icons.ts')).readIcons(a, b), [full, empty]));
    });
  await page.context().close();
}

const contact = (page, ...a) => page.evaluate(async (a) => (await import('/scripts/lib/look/compare.ts')).contact(...a), a);
const still = async (page) => {
  await page.evaluate(() => {
    for (const a of document.getAnimations()) try { a.finish(); } catch { a.cancel(); }
  });
  return (await page.screenshot({ animations: 'disabled' })).toString('base64');
};
/** The panels of the solo game (its people, prices and stations are all there from the first second). */
async function panels(phone) {
  await timed(phone ? 'panels phone' : 'panels', async () => {
    const page = await open(phone ? { width: 390, height: 844, mobile: true } : {}), shots = [];
    await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((m) => m.remove()));
    await stageUi(page);
    // (one plain ground under them all: the world's own frames come when they come)
    await page.evaluate(() => {
      const r = window.__renderer;
      for (const c of [r.canvas, r.three?.canvas]) if (c) c.style.visibility = 'hidden';
      document.documentElement.style.background = document.body.style.background = '#4c5a48';
    });
    for (const [name, js, asked] of UI_SCENES) {
      if (asked) continue;
      try {
        await page.evaluate(js);
        await page.evaluate(() => (window.__renderer.render(0), window.__ui.update(1)));
        shots.push({ id: name, png: await still(page) });
      } catch (e) {
        errors.push(`[panels ${name}] ${e.message}`);
      }
      await page.evaluate(() => window.__stage.reset());
    }
    keep({ sheets: await contact(page, phone ? 'panels-phone' : 'panels', phone ? 'Panels on a phone' : 'Panels', shots, phone ? 8 : 3, phone ? 0.5 : 0.42) });
    await page.context().close();
  });
}
/** The realm's map, whole and near, and the corner of the screen it lives in; on a phone too. */
async function map() {
  await timed('map', async () => {
    const shots = [];
    let page;
    for (const phone of [false, true]) {
      if (page) await page.context().close();
      page = await open(phone ? { query: '?realm=big', width: 390, height: 844, mobile: true } : { query: '?realm=big' });
      await page.evaluate(() => (document.querySelectorAll('.modal-back').forEach((m) => m.remove()), (window.__renderer.dayOverride = 0.3)));
      const go = async (n) => (await page.evaluate((n) => window.__lookGo(n), n), await page.waitForFunction(() => window.__lookHeld()));
      const who = phone ? 'phone' : 'desktop';
      await go(30);
      shots.push({ id: `screen ${who}`, png: await still(page) });
      await page.evaluate(() => window.__ui.toggleMap());
      await go(60);
      await page.waitForTimeout(400);
      shots.push({ id: `map ${who}`, png: await still(page) });
    }
    keep({ sheets: [...(await contact(page, 'map', 'The screen and the map', shots.slice(0, 2), 2, 0.6)), ...(await contact(page, 'map-phone', 'The screen and the map on a phone', shots.slice(2), 2, 0.8))] });
    await page.context().close();
  });
}

let changes = null;
try {
  // (side by side, but for the scenes: what a frame costs is measured with nothing else running)
  await Promise.all([...views.map((v) => drawn(v)), only.includes('panels') && panels(false), only.includes('panels') && panels(true), only.includes('map') && map()]);
  for (const v of views) await drawn(v, SCENES);
  if (opt('against', '')) {
    const old = dirOf(opt('against', '')), was = JSON.parse(readFileSync(join(old, 'look.json'), 'utf8')), page = await (await browser.newContext()).newPage();
    await page.route('**/look-blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(url + 'look-blank');
    changes = { against: `${was.version} ${was.commit}`, moved: [], gone: [], added: [] };
    for (const base of new Set(sheets.map((s) => s.base))) {
      const before = was.sheets.filter((s) => s.base === base).map((s) => ({ ...s, png: readFileSync(join(old, `${s.name}.png`)).toString('base64') }));
      if (!before.length) continue;
      const r = await page.evaluate(async ([a, b]) => (await import('/scripts/lib/look/compare.ts')).compare(a, b), [before, sheets.filter((s) => s.base === base)]);
      changes.moved.push(...r.moved);
      changes.gone.push(...r.gone.map((id) => `${base}: ${id}`));
      changes.added.push(...r.added.map((id) => `${base}: ${id}`));
      sheets.push(...r.sheets.map((s) => ({ ...s, change: true })));
    }
    // (findings the change brought, and those it did away with)
    const key = (f) => `${f.view} ${f.kind}: ${f.what}`, a = new Set(was.findings.map(key)), b = new Set(findings.map(key)), ran = new Set(findings.map((f) => f.kind.split(':')[0]));
    changes.newFindings = [...b].filter((k) => !a.has(k));
    changes.fixedFindings = was.findings.filter((f) => ran.has(f.kind.split(':')[0]) && !b.has(key(f))).map(key);
  }
} finally {
  await browser.close();
  await server.close();
}

for (const s of sheets) writeFileSync(join(out, `${s.name}.png`), Buffer.from(s.png, 'base64'));
const git = (c) => {
  try {
    return execSync(c, { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};
const run = {
  when: new Date().toISOString(), version: JSON.parse(readFileSync('package.json', 'utf8')).version, commit: git('git rev-parse --short HEAD') + (git('git status --porcelain src') ? '+' : ''),
  took, sheets: sheets.filter((s) => !s.change).map(({ png, ...s }) => s), findings, changes, errors: [...new Set(errors)],
};
writeFileSync(join(out, 'look.json'), JSON.stringify(run));

// ---- what to look at first
const say = (t) => console.log(t);
say(`${run.version} ${run.commit}, ${Math.round((Date.now() - t0) / 1000)} s (${Object.entries(took).map(([k, v]) => `${k} ${v}`).join(', ')})`);
say(`Sheets, in ${out}:`);
for (const f of readdirSync(out)) if (f.endsWith('.png')) say(`  ${f}`);
const cells = run.sheets.flatMap((s) => s.cells.map((c) => ({ ...c, sheet: s.name })));
const worst = (title, key, up, n = 8, fmt = (v) => v.toFixed(0)) => {
  const l = cells.filter((c) => key in c.read && !c.sheet.startsWith('icons') && !/\.(walk|attack|hurt|strike)$/.test(c.id)).sort((a, b) => (up ? 1 : -1) * (a.read[key] - b.read[key])).slice(0, n);
  if (l.length) say(`${title}: ${l.map((c) => `${c.id} ${fmt(c.read[key])} [${c.sheet}]`).join(', ')}`);
};
const pct = (v) => `${(100 * v).toFixed(0)}%`;
worst('Melt into the ground by day (share of the outline lost)', 'lost', false, 10, pct);
worst('Melt into the ground by night', 'nightLost', false, 10, pct);
worst('Flat (blocks with nothing in them)', 'flat', false, 10, pct);
for (const c of cells) if (c.read.ms) say(`  ${c.sheet} ${c.id}: ${c.read.ms.toFixed(1)} ms${c.read.calls ? `, ${c.read.calls} calls, ${Math.round(c.read.triangles / 1000)}k triangles` : ''}`);
// each hour's middle edge and mean share lost, beside the same before (hours family)
const hourTable = (list) => {
  const t = new Map();
  for (const c of list) {
    if (!('hourEdge' in c.read)) continue;
    const [, land, hour] = c.id.match(/@(\w)\.(.*)$/), k = `${c.sheet.endsWith('2d') || c.sheet.includes('2d-') ? '2d' : '3d'} ${hour}`;
    for (const key of [`${k}|${land}`, `${k}|all`]) t.set(key, [...(t.get(key) ?? []), c.read]);
  }
  return new Map([...t].map(([k, l]) => [k, `e${mid(l.map((r) => r.hourEdge)).toFixed(1)} l${(100 * mean(l.map((r) => r.hourLost))).toFixed(0)}`]));
};
const now = hourTable(cells), was = opt('against', '') ? hourTable(JSON.parse(readFileSync(join(dirOf(opt('against', '')), 'look.json'), 'utf8')).sheets.flatMap((s) => s.cells.map((c) => ({ ...c, sheet: s.name })))) : new Map();
if (now.size) say('Hour by hour (middle edge, % of the outline lost):');
for (const k of new Set([...now.keys()].map((k) => k.split('|')[0]))) say(`  ${k.padEnd(24)} ${['all', 'A', 'D', 'G', 'J'].filter((l) => now.has(`${k}|${l}`)).map((l) => `${l} ${was.has(`${k}|${l}`) ? `${was.get(`${k}|${l}`)} > ` : ''}${now.get(`${k}|${l}`)}`).join(' | ')}`);
const kinds = new Map();
for (const f of findings) kinds.set(`${f.kind}${f.view ? ` (${f.view})` : ''}`, [...(kinds.get(`${f.kind}${f.view ? ` (${f.view})` : ''}`) ?? []), f]);
for (const [k, l] of kinds) say(`${k}: ${l.sort((a, b) => b.value - a.value).slice(0, 14).map((f) => `${f.what}${f.value <= 1 && f.value > 0 ? ` ${pct(f.value)}` : ''}`).join(', ')}${l.length > 14 ? `, and ${l.length - 14} more (look.json)` : ''}`);
if (changes) {
  say(`Against ${changes.against}: ${changes.moved.length} pictures changed, ${changes.added.length} new, ${changes.gone.length} gone (sheets changed-*.png)`);
  for (const m of changes.moved.filter((m) => Object.keys(m.read).length).slice(0, 40)) say(`  ${m.sheet} ${m.id}: ${Object.entries(m.read).map(([k, [a, b]]) => `${k} ${+a.toFixed(2)} > ${+b.toFixed(2)}`).join(', ')}`);
  for (const f of changes.newFindings) say(`  now: ${f}`);
  for (const f of changes.fixedFindings) say(`  no longer: ${f}`);
}
if (run.errors.length) {
  process.exitCode = 1;
  say('Page errors:');
  for (const e of run.errors.slice(0, 12)) say('  ' + e);
} else say('No page errors.');
