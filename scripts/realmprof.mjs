// Frame profiler on the real GPU, for a page that is already served (a home server's realm, or any build of the game).
// `npm run prof` stages a solo scene and finds slow functions; this one finds slow FRAMES: how they spread, what the
// graphics card spends on them, and which part of the view costs it (interleaved A/B switches).
// Usage: node scripts/realmprof.mjs --url http://127.0.0.1:8896 [--keyfile <file with an invite key>] [--query '?realm=off']
//   [--zooms 2.5,1.6,1.25] [--secs 3] [--settle 4] [--cap] [--day 0.8] [--at x,y] [--zoomed] [--walk] [--dir 1,0] [--rounds 1]
//   [--ab shadow,marks,...] [--q 3] [--top 0] [--out prefix] [--eval "js"] [--size 1920x1000]
//   [--trace 12] [--chrome trace.json] [--profile dir]
// --zoomed also measures the 1.5 s right after each zoom step. --walk walks towards --dir while it measures.
// --cap keeps the browser's own frame cap (a player's case): the display's rate, which the first line printed gives (it
// was 60, 75 or 144 Hz on the same PC); without it frames run as fast as they can, which fills the
// graphics queue: a frame then waits inside whatever GL call comes next, so blame the GPU time, not that call.
// --ab name,... (name+name: both at once): measures "all on" and each switch in turn, `rounds` times over (the PC's own noise averages out).
// --trace ms: after each zoom, the frames longer than this with what ran in them (chunks, grass, uploads, compiles...);
// with --top, their CPU profile too. --chrome also saves the browser's own trace (what its GPU process did meanwhile).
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
  // (the shadow map kept as it is, not drawn again)
  shadowstill: ['t.gl.shadowMap.autoUpdate=false', 't.gl.shadowMap.autoUpdate=true'],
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
  // the ground marks (rings, telegraphs) and the contact shades under walkers left out
  marks: ['t.paintGround=()=>{};t.shade=()=>{}', 'delete t.paintGround;delete t.shade'],
  no3d: ['t.__r=t.gl.render;t.gl.render=()=>{}', 't.gl.render=t.__r'],
};
const ab = opt('ab', '').split(',').filter(Boolean);
// z1.6: another zoom as a switch (interleaved too)
for (const s of ab.flatMap((x) => x.split('+'))) if (/^z[\d.]+$/.test(s)) SWITCHES[s] = [`t.__z=window.__renderer.zoom;window.__renderer.zoom=${s.slice(1)}`, 'window.__renderer.zoom=t.__z'];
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

/** Runs in the page: times the parts of a frame that come and go, and keeps each frame's account in `__probe.log`. */
const TRACE = `(() => {
  const R = window.__renderer, t = R.three, g = window.__game, P = window.__probe;
  let cur = {}, depth = [];
  P.log = [];
  const wrap = (o, k, name) => {
    const f = o && o[k];
    if (typeof f !== 'function') return;
    o[k] = function (...a) {
      const t0 = performance.now(); depth.push(0);
      try { return f.apply(this, a); } finally {
        const all = performance.now() - t0, kids = depth.pop();
        if (depth.length) depth[depth.length - 1] += all;
        const e = (cur[name] ??= [0, 0]); e[0] += all - kids; e[1]++;
      }
    };
  };
  wrap(g, 'update', 'step'); wrap(R, 'render', 'overlay'); wrap(window.__ui, 'update', 'ui');
  wrap(R, 'buildChunk', 'chunkArt'); wrap(R, 'pumpRealm', 'pump'); wrap(R, 'binDecor', 'binDecor'); wrap(R, 'flushLabels', 'labels'); wrap(R, 'drawMinimap', 'minimap');
  wrap(t, 'begin', 'begin'); wrap(t, 'end', 'end'); wrap(t, 'buildChunk', 'chunkMesh'); wrap(t, 'standIns', 'standIns'); wrap(t, 'rebuildCasters', 'casters'); wrap(t, 'tuftGround', 'tuftGround'); wrap(t, 'buildStations', 'stations'); wrap(t, 'raise', 'raiseHouse'); wrap(t, 'placeStations', 'placeTown');
  wrap(t.grass, 'place', 'grass'); wrap(t.mixed, 'makeRoom', 'mixedRoom'); wrap(t.mixed, 'copyIn', 'mixedCopy'); wrap(t.gl, 'render', 'draw');
  const c = t.gl.getContext();
  for (const k of ['texImage2D', 'texSubImage2D', 'generateMipmap', 'texStorage2D']) wrap(c, k, 'texture');
  for (const k of ['bufferData', 'bufferSubData']) wrap(c, k, 'buffers');
  for (const k of ['linkProgram', 'getProgramParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'compileShader', 'getActiveUniform']) wrap(c, k, 'compile');
  // the kinds of 2D painting (a kind's first use makes the browser's painter compile for it) and the interface's changes
  const C = CanvasRenderingContext2D.prototype, seen = new Set(), made = new WeakMap();
  let fresh = [], dom = {};
  const known = new Set(t.gl.info.programs);
  // what sets a new program apart: its key against the nearest older one of the same material kind
  const why = (q, list) => {
    let best = null;
    for (const o of list) {
      if (o === q || o.name !== q.name || !known.has(o)) continue;
      const a = q.cacheKey.split(','), b = o.cacheKey.split(','), d = [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) d.push(i + ':' + String(b[i]).slice(0, 24) + '>' + String(a[i]).slice(0, 24));
      if (!best || d.length < best.length) best = d;
    }
    return best ? 'differs by ' + best.slice(0, 6).join(' ') : 'first of its kind';
  };
  for (const k of ['createLinearGradient', 'createRadialGradient', 'createPattern']) {
    const f = C[k];
    C[k] = function (...a) { const g = f.apply(this, a); if (g) made.set(g, k.slice(6)); return g; };
  }
  const style = (v) => (typeof v === 'string' ? (v[0] === '#' ? 'solid' : 'clear') : made.get(v) ?? 'other');
  for (const k of ['fillRect', 'strokeRect', 'clearRect', 'fill', 'stroke', 'fillText', 'strokeText', 'drawImage', 'clip']) {
    const f = C[k];
    C[k] = function (...a) {
      const m = this.getTransform(), str = k.startsWith('stroke');
      const sig = [k, k === 'drawImage' ? (a[0].tagName ?? a[0].constructor.name) + (this.imageSmoothingEnabled ? ' smooth' : '') : k === 'clearRect' || k === 'clip' ? '' : style(str ? this.strokeStyle : this.fillStyle), str ? this.lineCap + '/' + this.lineJoin + (this.getLineDash().length ? '/dash' : '') : '', this.globalCompositeOperation === 'source-over' ? '' : this.globalCompositeOperation, this.shadowBlur ? 'shadow' : '', this.filter !== 'none' ? this.filter : '', this.globalAlpha < 1 ? 'alpha' : '', m.b || m.c ? 'turned' : '', this.canvas.isConnected ? '' : 'offscreen'].filter(Boolean).join(' ');
      if (!seen.has(sig)) (seen.add(sig), fresh.push(sig));
      return f.apply(this, a);
    };
  }
  new MutationObserver((l) => { for (const m of l) { const e = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (e) { const n = (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + (e.getAttribute('class') ?? '')) + ' ' + m.type + (m.attributeName ? ' ' + m.attributeName : ''); dom[n] = (dom[n] ?? 0) + 1; } } }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  let last = performance.now();
  const tick = () => {
    const n = performance.now(), dt = n - last; last = n;
    const list = t.gl.info.programs;
    for (const q of list) if (!known.has(q)) {
      known.add(q);
      if (!P.on) continue;
      let mats = new Map();
      t.scene.traverse((o) => { for (const m of [o.material, o.customDepthMaterial].flat()) if (m && t.gl.properties.get(m).programs && [...t.gl.properties.get(m).programs.values()].includes(q)) mats.set((o.isInstancedMesh ? 'instanced ' : o.isBatchedMesh ? 'batched ' : o.isPoints ? 'points ' : '') + (m.name || m.type) + (o.name ? ' ' + o.name : '') + (m.transparent ? ' see-through' : '') + (o.castShadow ? ' casts' : ''), 1); });
      cur['shader ' + q.name + ' [' + [...mats.keys()].slice(0, 3).join('; ') + '] ' + why(q, list)] = [99, 1];
    }
    if (P.on) P.log.push({ dt, at: n, parts: cur, fresh, dom });
    fresh = [];
    dom = {};
    if (dt > 14) performance.mark('slow ' + dt.toFixed(1));
    cur = {};
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;
/** The slow frames of a run, longest first, and the parts' totals: how long each ran and its longest single frame. */
function traced(log, ms, stacks) {
  const f = (p) => Object.entries(p).filter(([k, v]) => v[0] > 0.4 && !k.startsWith('shader ')).sort((a, b) => b[1][0] - a[1][0]).map(([k, v]) => `${k} ${v[0].toFixed(1)}${v[1] > 1 ? 'x' + v[1] : ''}`).join(', ');
  log.forEach((x, i) => (x.before = log[i - 1]));
  const slow = log.filter((x) => x.dt > ms).sort((a, b) => b.dt - a.dt);
  console.log(`    ${slow.length} of ${log.length} frames over ${ms} ms`);
  for (const x of slow.slice(0, 8)) console.log(`      ${x.dt.toFixed(1).padStart(6)} ms at ${((x.at - log[0].at) / 1000).toFixed(1)} s: ${f(x.parts) || '(little of its own)'}${x.before ? ' | frame before: ' + (f(x.before.parts) || '-') : ''}`);
  log.forEach((x, i) => { if (x.fresh.length) console.log(`      new painting at ${((x.at - log[0].at) / 1000).toFixed(2)} s (then ${log.slice(i, i + 5).map((y) => y.dt.toFixed(0))} ms): ${x.fresh.join(' | ')}`); });
  for (const x of slow.slice(0, 6)) console.log(`      interface at ${((x.at - log[0].at) / 1000).toFixed(2)} s: ${[x.before, x].map((y) => Object.entries(y?.dom ?? {}).map(([k, v]) => k + ' x' + v).slice(0, 8).join(', ')).join(' || ')}`);
  if (stacks) for (const x of slow.slice(0, 8)) console.log(`      ${x.dt.toFixed(1).padStart(6)} ms: ${stacks(x.at - x.dt, x.at)}`);
  const tot = {};
  for (const x of log) for (const [k, v] of Object.entries(x.parts)) if (k.startsWith('shader ')) console.log(`      at ${((x.at - log[0].at) / 1000).toFixed(1)} s ${k}`);
    else ((tot[k] ??= [0, 0, 0]), (tot[k][0] += v[0]), (tot[k][1] += v[1]), (tot[k][2] = Math.max(tot[k][2], v[0])));
  console.log('      worst per part: ' + Object.entries(tot).sort((a, b) => b[1][2] - a[1][2]).slice(0, 14).map(([k, v]) => `${k} ${v[2].toFixed(1)} (${v[1]}x, ${v[0].toFixed(0)} ms)`).join(', '));
}

/** What a CPU profile holds between two moments of the page's clock: the top functions, with their callers. */
function within(profile, mark) {
  const by = new Map(profile.nodes.map((n) => [n.id, n]));
  for (const n of profile.nodes) for (const c of n.children ?? []) by.get(c).up = n;
  const nm = (n) => n.callFrame.functionName || '(anon)';
  let t = profile.startTime;
  const at = profile.timeDeltas.map((d) => (t += d));
  const s0 = at[profile.samples.findIndex((s) => nm(by.get(s)) === 'profSync')] ?? 0;
  return (a, b) => {
    const self = new Map();
    profile.samples.forEach((s, i) => {
      const ms = (at[i] - s0) / 1000 + mark;
      if (ms < a || ms > b) return;
      const n = by.get(s);
      const k = [n, n.up, n.up?.up].filter((x) => x && nm(x) !== '(root)').map(nm).join('<');
      self.set(k, (self.get(k) || 0) + (profile.timeDeltas[i + 1] ?? 0) / 1000);
    });
    return [...self].sort((x, y) => y[1] - x[1]).slice(0, 7).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ');
  };
}

const meters = [];
const flags = ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=d3d11', '--force_high_performance_gpu'];
if (!has('cap')) flags.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
// --profile <dir>: a browser profile kept between runs. A player's browser keeps its compiled shaders on disk; a new
// profile compiles them all again, which shows as frames of 15 to 90 ms with an idle page (its interface included).
const kept = opt('profile', '');
const view = { viewport: { width: W, height: H }, deviceScaleFactor: +opt('dpr', '1') };
const lasting = kept ? await chromium.launchPersistentContext(kept, { headless: true, channel: 'chrome', args: flags, ...view }) : null;
const browser = lasting ?? (await chromium.launch({ headless: true, channel: 'chrome', args: flags }));
try {
  const ctx = lasting ?? (await browser.newContext(view));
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
  const sys = await ctx.browser().newBrowserCDPSession();
  const { processInfo } = await sys.send('SystemInfo.getProcessInfo');
  const meter = gpuMeter(processInfo.find((p) => p.type === 'GPU')?.id);
  if (meter) (meters.push(meter), await meter.read());
  if (opt('trace', '')) await page.evaluate(TRACE);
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
          if (P.log) P.log.length = 0;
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
              log: P.log ? P.log.splice(0) : null, pos: [window.__game.p.x, window.__game.p.y],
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
    if (has('zoomed')) {
      const r = await sample(1.5);
      line(`zoom ${z} (just now)`, r);
      if (r.log) traced(r.log, +opt('trace'));
    }
    await page.waitForTimeout(settle * 1000);
    if (has('walk')) await page.evaluate(([x, y]) => ((window.__game.keys.x = x), (window.__game.keys.y = y)), opt('dir', '1,0').split(',').map(Number));
    if (top) await cdp.send('Profiler.start');
    if (!ab.length) {
      // a marked busy moment ties the profile's clock to the page's
      if (opt('chrome', '')) await ctx.browser().startTracing(page, { path: opt('chrome'), categories: ['toplevel', 'gpu', 'viz', 'cc', 'v8', 'blink.user_timing', 'disabled-by-default-v8.gc', 'devtools.timeline', 'ipc'] });
      const mark = top && has('trace') ? await page.evaluate('(function profSync() { const t0 = performance.now(); while (performance.now() - t0 < 5); return t0; })()') : 0;
      const r = await sample(secs);
      if (opt('chrome', '')) await ctx.browser().stopTracing();
      line(`zoom ${z}`, r);
      if (r.log && !mark) traced(r.log, +opt('trace'));
      if (mark) {
        const { profile } = await cdp.send('Profiler.stop');
        await cdp.send('Profiler.start');
        traced(r.log, +opt('trace'), within(profile, mark));
      }
      if (has('walk')) console.log(`    now at ${r.pos.map((v) => v.toFixed(0))}`);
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
    if (has('walk')) await page.evaluate(() => (window.__game.keys.x = window.__game.keys.y = 0));
    if (opt('out', '')) await page.screenshot({ path: `${opt('out')}-${z}.png` });
  }
  if (errors.length) console.log('page errors:\n' + [...new Set(errors)].slice(0, 3).join('\n'));
} finally {
  meters.forEach((m) => m.stop());
  await browser.close();
}
