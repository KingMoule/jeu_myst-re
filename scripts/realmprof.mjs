// Frame profiler on the real GPU, for a page that is already served (a home server's realm, or any build of the game).
// `npm run prof` stages a solo scene and finds slow functions; this one finds slow FRAMES: how they spread, what the
// graphics card spends on them, and which part of the view costs it (interleaved A/B switches).
// Usage: node scripts/realmprof.mjs --url http://127.0.0.1:8896 [--keyfile <file with an invite key>] [--query '?realm=off']
//   [--zooms 2.5,1.6,1.25] [--secs 3] [--settle 4] [--cap] [--day 0.8] [--at x,y] [--walk] [--rounds 1]
//   [--ab shadow,decal,...] [--q 3] [--top 0] [--out prefix] [--eval "js"] [--size 1920x1000]
// --cap keeps the 60 Hz frame cap (a player's case); without it frames run as fast as they can, which fills the
// graphics queue: a frame then waits inside whatever GL call comes next, so blame the GPU time, not that call.
// --ab name,... (name+name: both at once): measures "all on" and each switch in turn, `rounds` times over (the PC's own noise averages out).
// "own": milliseconds of 3D engine time per frame of this browser's GPU process alone (Windows' counters). It is the
// number to compare on a PC where other programs draw too: the timer query's span holds their work as well.
// The key is read from the file and never printed. One browser, runs under a minute: be kind to who plays on this PC.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const has = (k) => args.includes('--' + k);
const url = opt('url', 'http://127.0.0.1:8896');
const key = opt('keyfile', '') ? (readFileSync(opt('keyfile'), 'utf8').match(/hm1_[\w-]+/) ?? [''])[0] : '';
const zooms = opt('zooms', '2.5,1.6,1.25').split(',').map(Number);
const secs = +opt('secs', '3');
const settle = +opt('settle', '4');
const rounds = +opt('rounds', '1');
const top = +opt('top', '0');
const [W, H] = opt('size', '1920x1000').split('x').map(Number);

/** Parts of the 3D view that can be left out, to see what each costs: [off, on], run in the page with `t` = World3D. */
const SWITCHES = {
  none: ['', ''],
  shadow: ['t.sun.castShadow=false', 't.sun.castShadow=true'],
  shadowstill: ['t.sun.shadow.__proto__&&(t.gl.shadowMap.autoUpdate=false)', 't.gl.shadowMap.autoUpdate=true'],
  decal: ['t.__e=t.end;t.end=function(){this.decalUsed=false;t.__e.call(this)}', 'delete t.end'],
  grass: ['t.scene.remove(t.grass.mesh)', 't.scene.add(t.grass.mesh)'],
  water: ['t.scene.remove(t.water)', 't.scene.add(t.water)'],
  clouds: ['t.scene.remove(t.clouds.mesh)', 't.scene.add(t.clouds.mesh)'],
  weather: ['t.scene.remove(t.rainSheet.mesh,t.snowSheet.mesh)', 't.scene.add(t.rainSheet.mesh,t.snowSheet.mesh)'],
  town: ['t.scene.remove(t.stations)', 't.scene.add(t.stations)'],
  lamps: ['for(const l of t.lampLights)l.color.__o=l.visible,l.visible=false', 'for(const l of t.lampLights)l.visible=true'],
  overlay: ["document.getElementById('game').style.visibility='hidden'", "document.getElementById('game').style.visibility=''"],
  ui: ["for(const e of document.body.children)if(!e.querySelector('canvas#game3d')&&e.id!=='game3d'&&e.id!=='game')e.dataset.pv='1',e.style.visibility='hidden'", "for(const e of document.querySelectorAll('[data-pv]'))e.style.visibility='',delete e.dataset.pv"],
  // the 2D overlay (names, bars, text) not painted at all
  paint2d: ["const c=window.__renderer.ctx;for(const k of ['drawImage','fillRect','fill','stroke','fillText','strokeText','clearRect','strokeRect'])c[k]=()=>{}", "const c=window.__renderer.ctx;for(const k of ['drawImage','fillRect','fill','stroke','fillText','strokeText','clearRect','strokeRect'])delete c[k]"],
  // the ground layer on a canvas kept in main memory (no copy between two graphics contexts)
  decalcpu: ["const c=document.createElement('canvas');t.__d=[t.decalCtx,t.decalTex.image];t.decalCtx=c.getContext('2d',{willReadFrequently:true});t.decalTex.image=c;t.decalTex.source.data=c;t.decalTex.dispose()", 't.decalCtx=t.__d[0];t.decalTex.source.data=t.__d[1];t.decalTex.dispose()'],
  // the ground layer painted as ever, but not sent to the graphics card
  upload: ["Object.defineProperty(t.decalTex,'needsUpdate',{set(){},configurable:true})", 'delete t.decalTex.needsUpdate'],
  no3d: ['t.__r=t.gl.render;t.gl.render=()=>{}', 't.gl.render=t.__r'],
};
const ab = opt('ab', '').split(',').filter(Boolean);
// z1.6: another zoom as a switch (interleaved too)
for (const s of ab.flatMap((x) => x.split('+'))) if (/^z[\d.]+$/.test(s)) SWITCHES[s] = [`t.__z=window.__renderer.zoom;window.__renderer.zoom=${s.slice(1)}`, 'window.__renderer.zoom=t.__z'];
// the ground layer neither painted nor sent
SWITCHES.ground = ['const R=window.__renderer;R.onGround=()=>{};R.shades.length=0;t.useDecal=()=>{};t.decalUsed=false', 'delete window.__renderer.onGround;delete t.useDecal'];
// the ground layer without mip levels
SWITCHES.mips = ['t.decalTex.generateMipmaps=false;t.decalTex.minFilter=1006;t.decalTex.dispose()', 't.decalTex.generateMipmaps=true;t.decalTex.minFilter=1008;t.decalTex.dispose()'];
SWITCHES.terrain = ['for(const c of t.terrain.values())c.mesh.layers.set(5)', 'for(const c of t.terrain.values())c.mesh.layers.set(0)'];
SWITCHES.models = ["t.__s=t.sprite;t.__h=t.held;t.sprite=t.held=()=>{}", 'delete t.sprite;delete t.held'];
for (const s of ab.flatMap((x) => x.split('+'))) if (!SWITCHES[s]) throw new Error(`unknown switch ${s}: ${Object.keys(SWITCHES).join(' ')}`);

/** Windows' GPU engine counters, read through one PowerShell kept open: total 3D-engine milliseconds of process `pid`. */
function gpuMeter(pid) {
  if (process.platform !== 'win32' || !pid) return null;
  const ps = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], { stdio: ['pipe', 'pipe', 'ignore'] });
  let wait = null;
  let buf = '';
  ps.stdout.on('data', (d) => {
    buf += d;
    const m = buf.match(/<(\d*) (\d*)>/);
    if (m && wait) ((buf = ''), wait({ gpu: +m[1] / 1e4, at: +m[2] / 1e4 }), (wait = null));
  });
  const ask = `$r=Get-CimInstance Win32_PerfRawData_GPUPerformanceCounters_GPUEngine -Filter "Name LIKE 'pid[_]${pid}[_]%engtype[_]3D'"; Write-Output ('<'+[string][int64](($r|Measure-Object RunningTime -Sum).Sum)+' '+[string][int64](($r|Select-Object -First 1).Timestamp_Sys100NS)+'>')\n`;
  return { read: () => new Promise((ok) => ((wait = ok), ps.stdin.write(ask))), stop: () => ps.kill() };
}

const meters = [];
const flags = ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=d3d11', '--force_high_performance_gpu'];
if (!has('cap')) flags.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: flags });
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +opt('dpr', '1') });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${url}/${opt('query', '')}${key ? '#k=' + key : ''}`);
  await page.waitForFunction(() => document.querySelector('#nm') || (window.__game && window.__renderer), null, { timeout: 60000 });
  if (await page.$('#nm')) {
    await page.fill('#nm', 'Profbot');
    await page.click('#go');
  }
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((m) => m.remove()));
  // the probe: each frame's length, and the graphics card's own time on World3D's draw (a timer query, read back later)
  const gpu = await page.evaluate(() => {
    const t = window.__renderer.three;
    if (!t) return '2D';
    const gl = t.gl.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const P = (window.__probe = { n: 0, on: false, dt: [], gpu: [], cpu: [], wait: [] });
    const count = () => (P.n++, requestAnimationFrame(count));
    requestAnimationFrame(count);
    const render = t.gl.render;
    t.gl.render = function (...a) {
      const timed = P.on && ext && a[0] === t.scene && P.wait.length < 8;
      const q = timed ? gl.createQuery() : null;
      if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      const c0 = performance.now();
      render.apply(this, a);
      if (P.on) P.cpu.push(performance.now() - c0);
      if (q) (gl.endQuery(ext.TIME_ELAPSED_EXT), P.wait.push(q));
      while (P.wait.length && gl.getQueryParameter(P.wait[0], gl.QUERY_RESULT_AVAILABLE)) {
        const d = P.wait.shift();
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) P.gpu.push(gl.getQueryParameter(d, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(d);
      }
    };
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    return `${gl.getParameter(e.UNMASKED_RENDERER_WEBGL)}, timer ${!!ext}`;
  });
  console.log(gpu, has('cap') ? '60 Hz cap' : 'no cap');
  await page.evaluate(([at, day, q, ev]) => {
    const g = window.__game;
    const R = window.__renderer;
    if (at) ([g.p.x, g.p.y] = at.split(',').map(Number)), (g.path = []);
    if (day) R.dayOverride = +day;
    if (q && R.three) (R.three.quality = +q), (R.three.adapt = () => {}), R.three.applyQuality(0);
    if (ev) new Function(ev)();
  }, [opt('at', ''), opt('day', ''), opt('q', ''), opt('eval', '')]);
  const sys = await browser.newBrowserCDPSession();
  const { processInfo } = await sys.send('SystemInfo.getProcessInfo');
  const meter = gpuMeter(processInfo.find((p) => p.type === 'GPU')?.id);
  if (meter) (meters.push(meter), await meter.read());
  const cdp = await ctx.newCDPSession(page);
  if (top) (await cdp.send('Profiler.enable'), await cdp.send('Profiler.setSamplingInterval', { interval: 250 }));

  const sample = async (s) => {
    // frames are counted by the page between the two readings (the readings take a while themselves)
    const f0 = meter && (await page.evaluate(() => window.__probe?.n ?? 0));
    const m0 = meter && (await meter.read());
    const n0 = meter && (await page.evaluate(() => window.__probe?.n ?? 0));
    const r = await frames(s);
    const n1 = meter && (await page.evaluate(() => window.__probe?.n ?? 0));
    const m1 = meter && (await meter.read());
    const f1 = meter && (await page.evaluate(() => window.__probe?.n ?? 0));
    r.own = meter ? [m1.gpu - m0.gpu, (f1 + n1 - f0 - n0) / 2] : [0, 0];
    return r;
  };
  const frames = (s) =>
    page.evaluate(
      (s) =>
        new Promise((ok) => {
          const P = window.__probe ?? { cpu: [], gpu: [] };
          const dt = [];
          P.cpu.length = P.gpu.length = 0;
          P.on = true;
          let last = performance.now();
          const end = last + s * 1000;
          const tick = () => {
            const n = performance.now();
            dt.push(n - last);
            last = n;
            if (n < end) return void requestAnimationFrame(tick);
            P.on = false;
            const t = window.__renderer.three;
            const p = window.__perf;
            ok({
              dt, gpu: [...P.gpu], cpu: [...P.cpu],
              st: { ground: ((c) => (c ? c.width + 'x' + c.height : '-'))(t?.ground?.canvas ?? t?.decalCtx?.canvas), ...t?.stats?.(), programs: t?.gl.info.programs.length, tex: t?.gl.info.memory.textures, chunks: t?.terrain.size, update: +p.update.toFixed(2), render: +p.render.toFixed(2), ui: +p.ui.toFixed(2) },
            });
          };
          requestAnimationFrame(tick);
        }),
      s,
    );
  const q = (a, k) => a[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0;
  const line = (name, r) => {
    const f = r.dt.slice(1).sort((a, b) => a - b);
    const g = r.gpu.slice().sort((a, b) => a - b);
    const sum = f.reduce((a, b) => a + b, 0);
    const over = (ms) => ((100 * f.filter((x) => x > ms).length) / f.length).toFixed(1) + '%';
    console.log(
      `${name.padEnd(22)} fps ${((1000 * f.length) / sum).toFixed(0).padStart(4)}  med ${q(f, 0.5).toFixed(1).padStart(5)}  p95 ${q(f, 0.95).toFixed(1).padStart(5)}  max ${f.at(-1).toFixed(1).padStart(6)}` +
        `  >17.5 ${over(17.5).padStart(6)} >25 ${over(25).padStart(6)}  | gpu min ${q(g, 0.05).toFixed(2).padStart(5)} med ${q(g, 0.5).toFixed(2).padStart(6)} p95 ${q(g, 0.95).toFixed(2).padStart(6)}  | ground ${r.st.ground} | own ${(r.own[0] / Math.max(1, r.own[1])).toFixed(2).padStart(5)}  | cpu draw ${(r.cpu.reduce((a, b) => a + b, 0) / Math.max(1, r.cpu.length)).toFixed(2)}`,
    );
  };
  const run = (js) => page.evaluate((js) => new Function('t', js)(window.__renderer.three), js);
  for (const z of zooms) {
    await page.evaluate((z) => (window.__renderer.zoom = z), z);
    if (has('zoomed')) line(`zoom ${z} (just now)`, await sample(1.5));
    await page.waitForTimeout(settle * 1000);
    if (has('walk')) await page.evaluate(() => (window.__game.keys.x = 1));
    if (top) await cdp.send('Profiler.start');
    if (!ab.length) {
      const r = await sample(secs);
      line(`zoom ${z}`, r);
      console.log('   ', JSON.stringify(r.st));
    } else {
      const got = new Map();
      for (let i = 0; i < rounds; i++)
        for (const s of ['none', ...ab].sort(() => Math.random() - 0.5)) {
          for (const x of s.split('+')) await run(SWITCHES[x][0]);
          await page.waitForTimeout(400);
          const r = await sample(secs);
          for (const x of s.split('+')) await run(SWITCHES[x][1]);
          const o = got.get(s);
          if (o) {
            for (const k of ['dt', 'gpu', 'cpu']) o[k].push(...r[k]);
            for (const j of [0, 1]) o.own[j] += r.own[j];
          }
          else got.set(s, r);
        }
      for (const [s, r] of got) line(`${z} ${s === 'none' ? 'all on' : 'without ' + s}`, r);
      console.log('   ', JSON.stringify(got.get('none').st));
    }
    if (top) {
      const { profile } = await cdp.send('Profiler.stop');
      const by = new Map(profile.nodes.map((n) => [n.id, n]));
      const self = new Map();
      profile.samples.forEach((s, i) => {
        const c = by.get(s).callFrame;
        const k = `${c.functionName || '(anon)'} ${(c.url || '').replace(/^.*\//, '').slice(0, 26)}:${c.lineNumber + 1}`;
        self.set(k, (self.get(k) || 0) + profile.timeDeltas[i]);
      });
      const T = [...self.values()].reduce((a, b) => a + b, 0);
      for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`   ${((100 * v) / T).toFixed(1).padStart(5)}%  ${k}`);
    }
    if (has('walk')) await page.evaluate(() => (window.__game.keys.x = 0));
    if (opt('out', '')) await page.screenshot({ path: `${opt('out')}-${z}.png` });
  }
  if (errors.length) console.log('page errors:\n' + [...new Set(errors)].slice(0, 3).join('\n'));
} finally {
  meters.forEach((m) => m.stop());
  await browser.close();
}
