// The game's sound measured without a speaker: each scene below is rendered by the game's own audio code in a headless,
// muted browser (an OfflineAudioContext: nothing is played), then its levels, spectrum, voices and jumps are printed.
//   node scripts/soundcheck.mjs [--only pattern] [--wav shots/sound]     (--only 'woods|wild:|warn:': scenes and sounds alone
//   by name; --without 'town,field+cues': again without those parts, to see what each costs; --times n: the costs are the least of n runs; --fine: as before `slow`; --times n: the costs are the least of n runs; --wav: also writes each scene, to be listened to)
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { launch } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (k) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : '');
const wanted = (name) => new RegExp(opt('only')).test(name);
const NOON = 0.3, DAWN = 0.985, DUSK = 0.64, NIGHT = 0.82;
const market = { n: 14, at: [-16, 0] };
const guests = { n: 8, at: [-6, 16] };
const SCENES = [
  { name: 'well-square-noon', at: [0, 1], phase: NOON, folk: [market] },
  { name: 'bell-yard-noon', at: [12, -1], phase: NOON },
  { name: 'cartmarket-noon', at: [-16, 3], phase: NOON, folk: [market] },
  { name: 'cartmarket-empty', at: [-16, 3], phase: NIGHT },
  { name: 'nosebag-lane-noon', at: [-13, -12], phase: NOON },
  { name: 'slack-dawn', at: [14, -14], phase: DAWN },
  { name: 'slack-noon', at: [12, -11], phase: NOON },
  { name: 'rinse-noon', at: [0, 12], phase: NOON },
  { name: 'sawyers-way-work', at: [17, 14], phase: NOON, folk: [{ n: 2, at: [12, 12], craft: true }, { n: 2, at: [23, 13], craft: true }] },
  { name: 'wagon-row-supper', at: [-9, 17], phase: DUSK, folk: [guests] },
  { name: 'wagon-row-noon', at: [-9, 17], phase: NOON },
  { name: 'backs-night', at: [8, 27], phase: NIGHT },
  { name: 'bridge-gate-broken', at: [42, 0], phase: NOON, wind: 0.95, marks: 0 },
  { name: 'bridge-gate-mended', at: [42, 0], phase: NOON, wind: 0.95, marks: 2 },
  { name: 'dusk-bell', at: [0, 1], phase: 0.5475 },
  { name: 'dusk-lamps', at: [4, 1], phase: 0.592, secs: 90 },
  { name: 'rain-lane', at: [-9, -7], phase: NOON, season: 2 },
  { name: 'rain-square', at: [0, 1], phase: NOON, season: 2 },
  { name: 'walk-well-to-forge', at: [0, 1], to: [13, -1], phase: NOON, secs: 12 },
  { name: 'cut-and-back', at: [12, -1], phase: NOON, cut: [8, 14], alone: true, secs: 22 },
  { name: 'walk-out-and-in', at: [14, 0], to: [94, 0], phase: NOON, alone: true, secs: 60 },
  { name: 'beyond-the-town', at: [100, 0], phase: NOON },
  { name: 'all-at-once', at: [2, 2], phase: 0.5494, season: 2, wind: 1, marks: 0, folk: [{ n: 40, at: [-3, 2], walk: true }, { n: 30, at: [-15, 0] }, { n: 3, at: [12, -3], craft: true }, { n: 12, at: [-6, 15] }] },
  // ---- the realm's own lands (tiles of its map)
  { name: 'gate-to-woods', at: [40, 0], to: [90, 0], phase: NOON, hub: true, secs: 40 },
  { name: 'woods-dawn', lands: true, at: [628, 1000], phase: DAWN },
  { name: 'woods-noon', lands: true, at: [628, 1000], phase: NOON },
  { name: 'woods-gust', lands: true, at: [628, 1000], phase: NOON, wind: 1 },
  { name: 'woods-calm', lands: true, at: [628, 1000], phase: NOON, wind: 0.55 },
  { name: 'forest-night', lands: true, at: [528, 900], phase: NIGHT },
  { name: 'river-near', lands: true, at: [1198, 893], phase: NOON, wind: 0.55 },
  { name: 'river-walk', lands: true, at: [528, 1060], to: [528, 1118], phase: NOON, wind: 0.55, secs: 40 },
  { name: 'reeds-night', lands: true, at: [344, 1259], phase: NIGHT },
  { name: 'reeds-noon', lands: true, at: [344, 1259], phase: NOON },
  { name: 'shore-noon', lands: true, at: [710, 1137], phase: NOON },
  { name: 'heath-noon', lands: true, at: [893, 527], phase: NOON },
  { name: 'heath-gust', lands: true, at: [893, 527], phase: NOON, wind: 1 },
  { name: 'ridge-gust', lands: true, at: [1320, 527], phase: NOON, wind: 1 },
  { name: 'meadow-night', lands: true, at: [1564, 893], phase: NIGHT },
  { name: 'woods-rain', lands: true, at: [628, 1000], phase: NOON, season: 2 },
  { name: 'danger-in-a-gust', lands: true, at: [628, 1000], phase: NOON, wind: 1, danger: 'mine', secs: 50 },
  { name: 'danger-to-others', lands: true, at: [628, 1000], phase: NOON, wind: 0.55, danger: 'others', secs: 50 },
  // ---- company: others' fights, their work, the beasts that stand about
  { name: 'melee-of-20', lands: true, at: [628, 1000], phase: NOON, melee: 20, mask: true },
  { name: 'melee-of-6', lands: true, at: [628, 1000], phase: NOON, melee: 6, mask: true },
  { name: 'gang-of-8', lands: true, at: [628, 1000], phase: NOON, gang: 8 },
  // ---- the player's own work: one's strokes and harvests, by day, by night, in company, on a phone
  ...['logging', 'mining', 'herbalism', 'fishing'].map((toil) => ({ name: `toil-${toil}`, lands: true, at: [628, 1000], phase: NOON, toil, secs: 60, mask: true })),
  ...[['forge', 3], ['bellows', 2], ['hearth', 1.6], ['workbench', 1.8], ['alembic', 2], ['lodge', 3], ['tannery', 3], ['yard', 2.2]].map(([at, secs]) => ({ name: `craft-${at}`, lands: true, at: [628, 1000], phase: NOON, bench: { at, secs }, secs: 60, mask: true })),
  ...['axe', 'bow', 'staff', 'fist'].map((arm) => ({ name: `melee-of-20-${arm}`, lands: true, at: [628, 1000], phase: NOON, melee: 20, arm, mask: true })),
  { name: 'toil-night', lands: true, at: [528, 900], phase: NIGHT, toil: 'mining', secs: 60, mask: true },
  { name: 'toil-in-gang', lands: true, at: [628, 1000], phase: NOON, toil: 'mining', gang: 8, secs: 60, mask: true },
  { name: 'toil-in-gang-phone', lite: true, lands: true, at: [628, 1000], phase: NOON, toil: 'mining', gang: 8, secs: 60, mask: true },
  { name: 'herd-noon', lands: true, at: [628, 1000], phase: NOON, herd: ['boar', 'boar', 'bramblekite', 'stonebrow_ram', 'wolf', 'moss_slime', 'mossweaver'] },
  { name: 'woodcutter', at: [-2, 43], to: [-2, 43], phase: NOON, hub: true, secs: 60 },
  { name: 'sack', at: [63, -16], to: [63, -16], phase: NOON, hub: true },
  { name: 'weir', at: [-35, 55], to: [-35, 55], phase: NOON, hub: true },
  { name: 'home-at-night', at: [33, 0], phase: 0.698, secs: 90 },
  { name: 'out-at-dawn', at: [33, 0], phase: 0.928, secs: 60 },
  // ---- the busiest minutes there are: what they cost
  { name: 'busiest-field', lands: true, at: [628, 1000], phase: DUSK, wind: 1, season: 2, melee: 20, gang: 8, herd: ['boar', 'wolf', 'moss_slime'], danger: 'mine', secs: 60 },
  { name: 'busiest-town', at: [-13, 6], phase: 0.5455, folk: [{ n: 20, at: [-16, 0], walk: true }, guests, { n: 2, at: [12, 12], craft: true }], melee: 4, secs: 60 },
  { name: 'busiest-field-phone', lite: true, lands: true, at: [628, 1000], phase: DUSK, wind: 1, season: 2, melee: 20, gang: 8, herd: ['boar', 'wolf', 'moss_slime'], danger: 'mine', secs: 60, wagon: { from: [-12, -8], to: [24, -8] }, fire: [5, 4], mask: true },
  { name: 'busiest-field-road', lands: true, at: [628, 1000], phase: DUSK, wind: 1, season: 2, melee: 20, gang: 8, herd: ['boar', 'wolf', 'moss_slime'], danger: 'mine', secs: 60, wagon: { from: [-12, -8], to: [24, -8] }, fire: [5, 4], mask: true },
  { name: 'busiest-town-phone', lite: true, at: [-13, 6], phase: 0.5455, folk: [{ n: 20, at: [-16, 0], walk: true }, guests, { n: 2, at: [12, 12], craft: true }], melee: 4, secs: 60 },
  // ---- the roads
  { name: 'wagon-goes-by', lands: true, at: [628, 1000], phase: NOON, wind: 0.55, secs: 90, wagon: { from: [-58, -2], to: [58, -2] } },
  { name: 'wagon-beside', lands: true, at: [628, 1000], to: [686, 1000], phase: NOON, wind: 0.55, secs: 60, wagon: { from: [2, 1], to: [60, 1] } },
  { name: 'wagon-stands', lands: true, at: [628, 1000], phase: NOON, wind: 0.55, secs: 60, wagon: { from: [4, 1], to: [4, 1] } },
  { name: 'roadfire-night', lands: true, at: [628, 1000], phase: NIGHT, wind: 0.55, secs: 60, fire: [2, 0] },
  { name: 'woods-cut-and-back', lands: true, at: [528, 1105], phase: NOON, cut: [8, 14], secs: 22 },
].flatMap((s) => (opt('without') ? ['', ...opt('without').split(',')].map((k) => ({ ...s, name: `${s.name}-${k}`, without: k.split('+') })) : [s])).map((s) => (args.includes('--fine') ? { ...s, fine: true } : s)).map((s) => (s.hub ? { ...s, lands: true, at: [528 + s.at[0], 1000 + s.at[1]], to: [528 + s.to[0], 1000 + s.to[1]] } : s)).filter((s) => wanted(s.name));

const { outputFiles } = await build({ entryPoints: [resolve('scripts/lib/soundscenes.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', define: { __APP_VERSION__: '"check"' }, logLevel: 'error' });
const browser = await launch(['--mute-audio']);
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.stack ?? e));
  await page.setContent('<!doctype html><title>soundcheck</title>');
  await page.addScriptTag({ content: outputFiles[0].text });
  // each sound alone, against the town's bed (about -58 dBA at night)
  for (const k of ['hammer', 'bell', 'saw', 'scrape', 'chisel', 'brew', 'pestle', 'pot', 'keys', 'cup', 'pop', 'drop', 'lamp', 'creak', 'bird', 'cricket', 'open', 'shut', 'cloth', ...(await page.evaluate(() => window.soundkinds))].filter(wanted)) {
    const r = await page.evaluate((k) => window.soundsolo(k), k);
    console.log(`alone ${k.padEnd(20)} ${String(r.dBA).padStart(6)} dBA  peak ${r.peak}` + (r.secs === undefined ? '' : `  ${r.secs} s  centre ${r.mid} Hz  from play to play: level ${r.spread} dB, centre ${r.hue}%`));
  }
  const dir = opt('wav');
  if (dir) mkdirSync(dir, { recursive: true });
  console.log('scene                 peak   rms   dBA  most  R-L  bands% <200 <800 <3k <6k >6k  strokes sources  scan ms frame ms  x-real  jump@s  played');
  for (const s of SCENES) {
    const r = await page.evaluate(([s, w]) => window.soundcheck(s, w), [s, !!dir]);
    // (the least of a few runs: what it costs, not what else the machine was at)
    for (let i = 1; i < (+opt('times') || 1); i++) {
      const q = await page.evaluate((s) => window.soundcheck(s, false), s);
      r.pageMs = Math.min(r.pageMs, q.pageMs), (r.drawMs = Math.min(r.drawMs, q.drawMs));
    }
    if (r.wav) writeFileSync(resolve(dir, `${s.name}.wav`), Buffer.from(r.wav, 'base64'));
    console.log([s.name.padEnd(20), ...[r.peak, r.rms, r.dBA, r.most, r.side].map((x) => String(x).padStart(5)), '  ', r.bands.map((x) => String(x).padStart(3)).join(' '), '  ', `${r.voices}/${r.held}`, String(r.sources).padStart(3), '  ',
      r.scanMs.toFixed(3), r.frameMs.toFixed(4), ' ', Math.round(((s.secs ?? 30) * 1000) / r.took), ' ', `made ${r.made} page ${r.pageMs.toFixed(2)} draw ${r.drawMs.toFixed(2)} ms/s`, `${r.jump}@${r.jumpAt}`, `top@${r.peakAt}`, r.bad ? 'NOT A NUMBER' : '', JSON.stringify(r.played).replace(/["{}]/g, '')].join(' '));
    if (s.mask) for (const c of await page.evaluate((s) => window.soundmask(s), s)) console.log(`   the player's ${c.kind.padEnd(5)} x${String(c.n).padEnd(3)} over all the rest: ${c.over.half} dBA (least ${c.over.least}); in its own band ${c.band.half} (least ${c.band.least})`);
  }
} finally {
  await browser.close();
}
