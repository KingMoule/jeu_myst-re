// S2.2: the client on the server's realm, end to end in a headless browser. Needs a running server with its realm on
// (`HM_REALM=1`, never the owner's server: use a spare port and a scratch data folder) and a player's invite key.
// Opens `?realm=server` with the key, waits for the first snapshot, then walks, fights the nearest monster and gathers
// the nearest node it can work, by clicks (the same `clickWorld` the canvas calls), and takes a shot after each; then
// the classic 2D view and the phone layout, one at a time (a newer tab takes the realm over). Prints page errors and
// the bytes a second the client received.
// S2.3: a new key first answers the name prompt; after the gathering, the character crafts what it gathered at its
// station and puts some on the Trading Post (a sell order through the panel, then cancelled from "My orders"), with
// the panels' own buttons (their ops travel to the server) and shots of both; the view's guard put-backs are printed.
//   node scripts/realmshot.mjs --url http://127.0.0.1:8899 --key hm1_... [--out shots/realm]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const url = opt('url', 'http://127.0.0.1:8899').replace(/\/+$/, '');
const key = opt('key', '');
const out = resolve(opt('out', 'shots/realm'));
if (!key) throw new Error('--key <invite key> is required');
mkdirSync(out, { recursive: true });

async function launch() {
  const flags = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-webgl'];
  for (const t of [process.env.SHOT_CHANNEL && { channel: process.env.SHOT_CHANNEL }, {}, { channel: 'chrome' }, { channel: 'msedge' }].filter(Boolean)) {
    try {
      return await chromium.launch({ headless: true, args: flags, ...t });
    } catch {}
  }
  throw new Error('No Chromium found');
}

const browser = await launch();
const shot = async (page, name) => {
  await page.screenshot({ path: resolve(out, `${name}.png`) });
  console.log(`shot ${name}.png`);
};
const errors = [];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function open(query, viewport = { width: 1280, height: 720 }, mobile = false) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${query}] ${e.stack || e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${query}] ${m.text()}`));
  await page.goto(`${url}/${query}#k=${key}`);
  // S2.3: a new character is asked for a name first
  await page.waitForFunction(() => document.querySelector('#nm') || (window.__realmClient?.view?.snaps >= 1 && window.__game), null, { timeout: 90_000 });
  if (await page.$('#nm')) {
    await shot(page, 'name');
    await page.fill('#nm', 'Shotwalker');
    await page.click('#go');
  }
  await page.waitForFunction(() => window.__realmClient?.view?.snaps >= 1 && window.__game && window.__renderer, null, { timeout: 90_000 });
  // the modals of a first visit (help, news) out of the way
  await sleep(1500);
  await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((m) => m.remove()));
  return { ctx, page };
}


// ---- 3D: join, walk, fight, gather
{
  const { ctx, page } = await open('?realm=server');
  await shot(page, 'joined');
  const t0 = Date.now();
  const b0 = await page.evaluate(() => window.__realmClient.bytesIn);
  const walk = await page.evaluate(() => {
    const g = window.__game;
    const p = g.p;
    for (let k = 0; k < 48; k++) {
      const x = Math.floor(p.x + Math.cos(k * 0.6) * (8 + (k % 4) * 3));
      const y = Math.floor(p.y + Math.sin(k * 0.6) * (8 + (k % 4) * 3));
      if (g.world.walkable(x, y) && !g.world.nodeOn(x, y) && g.world.findPath(p.x, p.y, x, y)) {
        g.clickWorld(x + 0.5, y + 0.5);
        return { from: [p.x, p.y], to: [x, y] };
      }
    }
    return null;
  });
  await sleep(4000);
  const walked = await page.evaluate(() => [window.__game.p.x, window.__game.p.y]);
  console.log(`walk ${JSON.stringify(walk)} -> now at ${walked.map((v) => v.toFixed(1))}`);
  await shot(page, 'walk');

  // out of the hub's safe yard until a monster is in sight (a long walk: the server plans it over the realm)
  for (let k = 0; k < 8 && !(await page.evaluate(() => window.__game.monsters.some((m) => !m.boss))); k++) {
    await page.evaluate((k) => {
      const g = window.__game;
      const p = g.p;
      for (let r = 40; r > 10; r -= 6) {
        const a = k * 0.8;
        const x = Math.floor(p.x + Math.cos(a) * r);
        const y = Math.floor(p.y + Math.sin(a) * r);
        if (g.world.walkable(x, y) && !g.world.nodeOn(x, y)) return g.clickWorld(x + 0.5, y + 0.5);
      }
    }, k);
    await sleep(5000);
  }
  // the nearest monster: attack it until it is gone (or 25 s)
  const target = await page.evaluate(() => {
    const g = window.__game;
    const p = g.p;
    // a plain one of the lowest level about (a fresh character: no elites)
    const d = (m) => Math.hypot(m.x - p.x, m.y - p.y);
    const m = g.monsters.filter((m) => !m.boss && !m.elite).sort((a, b) => a.level - b.level || d(a) - d(b))[0];
    if (!m) return null;
    g.clickWorld(m.x, m.y - 0.3 * m.size);
    return { id: m.id, kind: m.def.id, level: m.level, d: Math.hypot(m.x - p.x, m.y - p.y) };
  });
  console.log(`fight ${JSON.stringify(target)}`);
  let fought = false;
  let shotFight = false;
  for (let k = 0; k < 50 && target; k++) {
    await sleep(500);
    const close = await page.evaluate((id) => {
      const g = window.__game;
      const m = g.monsters.find((m) => m.id === id);
      return !!m && Math.hypot(m.x - g.p.x, m.y - g.p.y) < 2.5;
    }, target.id);
    if (close && !shotFight) {
      await sleep(600);
      await shot(page, 'fight');
      shotFight = true;
    }
    fought = await page.evaluate((id) => !window.__game.monsters.some((m) => m.id === id), target.id);
    if (fought) break;
  }
  const after = await page.evaluate(() => ({ kills: window.__game.p.stats.kills, hp: Math.round(window.__game.p.hp), deaths: window.__game.p.stats.deaths }));
  console.log(`fight over: ${fought}, ${JSON.stringify(after)}`);
  await shot(page, 'after-fight');

  // the nearest node it can work
  const node = await page.evaluate(() => {
    const g = window.__game;
    const p = g.p;
    const ns = g.world.nodesIn(Math.floor(p.x - 30), Math.floor(p.y - 30), Math.ceil(p.x + 30), Math.ceil(p.y + 30)).filter((n) => n.charges > 0 && g.level(n.def.skill) >= n.def.level);
    ns.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    const n = ns[0];
    if (!n) return null;
    const have = g.p.inv.reduce((s, e) => s + (e && e.kind === 'mat' && e.id === n.def.yields ? e.qty : 0), 0);
    g.clickWorld(n.x + 0.5, n.y + 0.5);
    return { x: n.x, y: n.y, kind: n.def.id, yields: n.def.yields, have };
  });
  let gathered = 0;
  for (let k = 0; k < 40 && node; k++) {
    await sleep(500);
    if (k === 8) await shot(page, 'gather');
    gathered = await page.evaluate((n) => window.__game.p.inv.reduce((s, e) => s + (e && e.kind === 'mat' && e.id === n.yields ? e.qty : 0), 0) - n.have, node);
    if (gathered > 0) break;
  }
  console.log(`gather ${JSON.stringify(node)}: +${gathered}`);
  await shot(page, 'after-gather');

  // ---- S2.3: craft what was gathered at its station, then sell some on the Trading Post (the panels' buttons)
  const count = (mat) => page.evaluate((mat) => window.__game.p.inv.reduce((s, e) => s + (e && e.kind === 'mat' && e.id === mat ? e.qty : 0), 0), mat);
  // more of it first (a craft takes two)
  for (let k = 0; k < 80 && node && (await count(node.yields)) < 4; k++) {
    if (k % 10 === 0)
      await page.evaluate((n) => {
        const g = window.__game;
        const p = g.p;
        if (g.action) return;
        const ns = g.world.nodesIn(Math.floor(p.x - 30), Math.floor(p.y - 30), Math.ceil(p.x + 30), Math.ceil(p.y + 30)).filter((x) => x.charges > 0 && x.def.yields === n.yields);
        ns.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
        if (ns[0]) g.clickWorld(ns[0].x + 0.5, ns[0].y + 0.5);
      }, node);
    await sleep(500);
  }
  /** Walks to the nearest station of a kind (a long walk: the server plans it), then clicks it (a `use` intent: the
   * server opens it once there). */
  const toStation = async (id) => {
    const st = await page.evaluate((id) => {
      const g = window.__game;
      const p = g.p;
      const s = g.world.stations.filter((s) => s.id === id).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      return s ? { x: s.x, y: s.y, d: Math.round(Math.hypot(s.x - p.x, s.y - p.y)) } : null;
    }, id);
    if (!st) return null;
    for (let k = 0; k < 80; k++) {
      const d = await page.evaluate((st) => Math.hypot(st.x + 0.5 - window.__game.p.x, st.y + 0.5 - window.__game.p.y), st);
      if (d < 8) break;
      if (k % 12 === 0)
        await page.evaluate((st) => {
          const g = window.__game;
          const inHouse = (x, y) => g.world.stations.some((s) => x >= s.bx && x < s.bx + s.w && y >= s.by && y <= s.by + s.h);
          for (let r = 1; r < 6; r++)
            for (let a = 0; a < 8; a++) {
              const x = st.x + Math.round(Math.cos(a * 0.785) * r);
              const y = st.y + Math.round(Math.sin(a * 0.785) * r);
              if (g.world.walkable(x, y) && !inHouse(x, y) && !g.world.nodeOn(x, y)) return window.__realmClient.send({ t: 'walk', x, y });
            }
        }, st);
      await sleep(500);
    }
    await page.evaluate((st) => window.__game.clickWorld(st.x + 0.5, st.y + 0.5), st);
    for (let k = 0; k < 40 && !(await page.evaluate((id) => window.__game.openStation?.id === id, id)); k++) await sleep(500);
    return st;
  };
  let crafted = null;
  if (node) {
    const station = node.yields.startsWith('log_') ? 'workbench' : node.yields.startsWith('ore_') ? 'forge' : 'alembic';
    const at = await toStation(station);
    const open = await page.evaluate(() => window.__game.openStation?.id ?? null);
    const c0 = await page.evaluate(() => window.__game.p.stats.crafted);
    // the first recipe it can make once (the panel's "1" button)
    const recipe = await page.evaluate(() => {
      const b = [...document.querySelectorAll('[data-c][data-n="1"]')].find((x) => !x.disabled);
      if (!b) return null;
      b.click();
      return b.dataset.c;
    });
    for (let k = 0; k < 30 && recipe; k++) {
      await sleep(500);
      if ((await page.evaluate(() => window.__game.p.stats.crafted)) > c0) break;
    }
    await sleep(400);
    crafted = { station, at, open, recipe, crafted: (await page.evaluate(() => window.__game.p.stats.crafted)) - c0 };
    await shot(page, 'craft');
    await page.keyboard.press('Escape');
  }
  console.log(`craft ${JSON.stringify(crafted)}`);
  let trade = null;
  if (node) {
    const at = await toStation('market');
    const open = await page.evaluate(() => window.__game.openStation?.id ?? null);
    // a material it carries (its row), a quantity and a price, then Sell (the panel's own button)
    const mats = await page.evaluate(() => [...new Set(window.__game.p.inv.filter((e) => e && e.kind === 'mat').map((e) => e.id))]);
    await page.evaluate(() => document.querySelector('[data-mt="commodities"]')?.click());
    await sleep(300);
    const mat = await page.evaluate((mats) => {
      const b = mats.map((m) => document.querySelector(`[data-mat="${m}"]`)).find(Boolean);
      b?.click();
      return b?.dataset.mat ?? null;
    }, mats);
    const had = mat ? await count(mat) : 0;
    await sleep(300);
    const clicked = await page.evaluate(() => {
      const sq = document.querySelector('#sq');
      const sp = document.querySelector('#sp');
      const go = document.querySelector('#dosell');
      if (!sq || !sp || !go) return false;
      sq.value = '1';
      sp.value = '999';
      sq.dispatchEvent(new Event('input'));
      sp.dispatchEvent(new Event('input'));
      go.click();
      return true;
    });
    let order = null;
    for (let k = 0; k < 20 && clicked && mat && !order; k++) {
      await sleep(500);
      order = await page.evaluate((mat) => window.__game.s.market.orders.find((o) => o.owner === 'player' && o.mat === mat) ?? null, mat);
    }
    await page.evaluate(() => document.querySelector('[data-mt="mine"]')?.click());
    await sleep(600);
    await shot(page, 'trade');
    // and cancelled from "My orders"
    const cancel = order ? await page.evaluate((id) => !!document.querySelector(`[data-cancel="${id}"]`)?.click() || true, order.id) : false;
    let back = false;
    for (let k = 0; k < 20 && cancel && !back; k++) {
      await sleep(500);
      back = await page.evaluate((id) => !window.__game.s.market.orders.some((o) => o.id === id), order.id);
    }
    trade = { at, open, mat, had, clicked, placed: order ? { qty: order.qty, price: order.price } : null, cancelled: back, after: await count(mat) };
    await page.keyboard.press('Escape');
  }
  console.log(`trade ${JSON.stringify(trade)}`);
  console.log(`view: ${JSON.stringify(await page.evaluate(() => window.__realmBind?.stats?.() ?? null))}`);

  const net = await page.evaluate(() => ({ bytes: window.__realmClient.bytesIn, msgs: window.__realmClient.msgsIn, gaps: window.__realmClient.view.gaps, refused: window.__realmClient.view.refused }));
  const secs = (Date.now() - t0) / 1000;
  console.log(`net: ${Math.round((net.bytes - b0) / secs)} B/s over ${secs.toFixed(0)} s, ${net.msgs} messages, gaps ${net.gaps}, refused ${JSON.stringify(net.refused)}`);
  await ctx.close();
}

// ---- classic 2D and the phone, one at a time
for (const [name, q, vp, mobile] of [
  ['classic', '?realm=server&2d', { width: 1280, height: 720 }, false],
  ['phone', '?realm=server', { width: 390, height: 844 }, true],
]) {
  await sleep(1500); // the last tab's socket closes and the realm lets the player go
  const { ctx, page } = await open(q, vp, mobile);
  await sleep(2500);
  await shot(page, name);
  await ctx.close();
}

await browser.close();
console.log(errors.length ? `PAGE ERRORS:\n${errors.join('\n')}` : 'no page errors');
