import './ui/kit/kit.css';
import './ui/style.css';
import { Game } from './game/game';
import { exportSave, importSave, loadGame, newGame, saveGame, wipeSave } from './game/save';
import type { GameState } from './game/state';
import { Renderer } from './render/renderer';
import { RealmDawn } from './render/realmdawn';
import { breathe, inSlices } from './render/breathe';
import type { RealmTiles } from './render/realmlooks';
import { UI } from './ui/ui';
import { thingAtWorld } from './ui/wikiways';
import { matIcon } from './ui/maticon';
import { mountPartyUI } from './ui/partyui';
import { mountGuildUI } from './ui/guildui';
import { isTouchDevice, mountTouch } from './ui/touch';
import { dist, escapeHtml, fmtDuration, fmtGold } from './core/util';
import { MATERIALS } from './data/items';
import { avgPrice } from './game/market';
import { justArrived } from './game/goalmarker';
import { MENU_REACH, actTown, clickAt, pickTown, touchPad, townMenuLabel, type ClickUi } from './game/townpick';
import { newHoverHit, pickHover, townOpts, type HoverHit } from './render/hover';
import { LAND } from './data/lands';
import type { WaysideId } from './data/waysiders';
import { PLACE_REACH, placeAt } from './game/places';
import type { PlaceSite } from './game/world';
import { APP_VERSION, honourOf, sfx, versionNotice, type SfxKind } from './audio/sfx';
import { dinOf, familyOf, newFieldEar, scanField } from './audio/field';
import { fieldSound } from './audio/fieldsound';
import { hookQuestCues } from './audio/questcues';
import { hookRiddleNews, riddleNewsHeard } from './ui/riddlenews';
import { Crossing, LAND_STINGS, ZONE_STINGS, ambience, ambienceFor, stepKind } from './audio/ambience';
import { newHearing, scanRealm } from './audio/hearing';
import { RealmSound, realm } from './audio/realm';
import { forgetRoad, newRoadEar, scanRoad } from './audio/roadear';
import { roadSound } from './audio/roadsound';
import { listening } from './audio/scene';
import { LITE_QUERY, throng } from './audio/synth';
import { groundStep, newTownEar, scanTown, townBed } from './audio/townear';
import { townSound } from './audio/townsound';
import { warnings } from './audio/warnings';
import { newWildEar, scanWild, wildBed } from './audio/wildear';
import { wildSound } from './audio/wildsound';
import { telegraphs } from './game/worldboss';
import { seasonAt } from './game/seasons';
import { T } from './game/world';
import { dayPhase, daylight } from './render/daylight';
import { windAt } from './render/three/world3d';
import { SEASONS } from './data/seasons';
import { mountPerf, newPerf, recordFrame } from './ui/perf';
import { activeCaravan, startCaravan, toStockade } from './game/caravans';
import { campSites, pitchCamp, roadCamps, seatPos } from './game/roadcamps';
import { tele, teleError } from './game/telemetry';
import { browserEnv, connectServer, wantsRealm, type ServerLink } from './net/server';
import { AWAY_TEXT, BYE_OTHER, BYE_TEXT, NEW_BUILD } from './net/bye';
import { browserNewBuild, otherBuild } from './net/newbuild';
import { echoAnswers } from './net/opecho';
import { LINK_LOST, mountLinkNotice } from './ui/linknotice';
import { reportModal, sendReportsTo } from './ui/report';
import { tabStore, takeTyped } from './net/typed';
import { awayLines, awayMark } from './ui/awayreport';
import { arrivalNews, newsStore, pendingNews } from './ui/news';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const FIXED_DT = 1 / 30;

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

/** The name modal. `serverNote` (S2.3, the server's realm): why the last name was refused, and the realm's own words. */
function nameModal(serverNote?: string): Promise<string> {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal frame">
      <h1 class="title">Hollowmarch</h1>
      <p style="text-align:center" class="dim">A living realm. Its people gather, craft, fight and trade — with or without you.</p>
      <p style="text-align:center">What do they call you, adventurer?</p>
      <div class="row" style="justify-content:center"><input id="nm" maxlength="16" placeholder="Your name" style="width:200px;font-size:var(--fs-lg)"><button class="primary" id="go">Enter the realm</button></div>
      ${serverNote !== undefined ? `${serverNote ? `<p class="bad" style="text-align:center;margin-top:10px">${escapeHtml(serverNote)}</p>` : ''}<p class="dim fs-xs" style="text-align:center;margin-top:14px">Your name is yours alone in this realm, and it stays.</p>` : '<p class="dim fs-xs" style="text-align:center;margin-top:14px">Your progress is saved in this browser.</p>'}</div>`;
    document.body.appendChild(back);
    const input = back.querySelector('#nm') as HTMLInputElement;
    input.focus();
    const go = () => {
      const n = input.value.trim().replace(/[^\w\- ]/g, '').slice(0, 16);
      if (n.length < 2) {
        input.style.borderColor = '#e04848';
        return;
      }
      back.remove();
      resolve(n);
    };
    (back.querySelector('#go') as HTMLElement).onclick = go;
    // Block body on purpose: an on* handler that returns false cancels the key, so nothing could be typed.
    input.onkeydown = (e) => {
      if (e.key === 'Enter') go();
    };
  });
}

function loadingModal(text: string) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal frame" style="text-align:center;min-width:260px"><h2 class="title">${text}</h2><p class="dim">The realm is catching up…</p>
    <div class="bar" style="margin-top:10px"><i style="width:0%;background:linear-gradient(#e8c060,#b08030);transition:width .15s"></i></div></div>`;
  document.body.appendChild(back);
  const fill = back.querySelector('.bar > i') as HTMLElement;
  const note = back.querySelector('p') as HTMLElement;
  return { done: () => back.remove(), say: (t: string) => void (note.textContent = t), progress: (k: number) => (fill.style.width = `${Math.round(k * 100)}%`) };
}

/**
 * `?realm=big` (Realm 2.0 R1.5, hidden, dev only): the game on the server realm's organic map, at its capital. Its
 * code loads lazily (the solo bundle never carries it); its save lives in memory only, so the solo save is untouched.
 */
const BIG_REALM = /[?&]realm=big\b/.test(location.search);
/**
 * The server's realm (S2.2), asked for in two ways: the home server's page carries the realm tag when its realm is on
 * (an invite link is enough), or `?realm=server` in the address. `?realm=off` gives the page's own game with its saves.
 * Only on the home server's page with an invite key: the client becomes a view of the server's realm
 * (src/net/realmview.ts): the static world built here from the seed, monsters, loot and the character from the server,
 * clicks and keys sent as intents. Nothing is saved here.
 */
const SERVER_REALM = wantsRealm(location.search, !!document.querySelector('meta[name="hm-realm"]'));

/** `?realm=big&folk=<n>` (R2-live, dev only): that many adventurers on the dev realm, to see them without a server. */
const FOLK = Number(/[?&]folk=(\d+)/.exec(location.search)?.[1] ?? 0);

type Harness = typeof import('./game/realm/harness');
/**
 * The realm's world as its worker made it (render/realmdawn.ts), with the chunks round the character at `at`, a piece at a
 * time: no more of it here than the browser breathes between. Whatever the worker did not give is made here at once.
 */
async function raiseWorld(h: Harness, dawn: RealmDawn, bar: (k: number) => void, at?: { x: number; y: number }, plan?: Parameters<Harness['buildHarnessWorld']>[2]) {
  const cfg = h.harnessRealm();
  dawn.onTold = (k) => bar(0.7 * k);
  const core = await dawn.plan();
  if (core) h.adoptCore(core);
  bar(0.7);
  await breathe();
  dawn.ask(h.bootChunks(cfg, at));
  // (what this thread needs to make a chunk of its own, later: the worker makes the first ones meanwhile)
  let t0 = performance.now();
  const warm = h.warmChunks(h.realm2Plan(cfg.seed));
  while (!warm.next().done) if (performance.now() - t0 > 12) (await breathe(), (t0 = performance.now()));
  dawn.ask(h.stairChunk(cfg));
  const made = await dawn.chunks();
  bar(0.85);
  await breathe();
  return h.buildHarnessWorld(cfg, h.HARNESS_START, plan, made);
}

/** Load the dev realm's code behind a bar (left up while the Game wakes the chunks round the capital: `done`). */
async function bootBigRealm(name: string): Promise<{ g: Game; done: () => void; stream: (g: Game) => RealmTiles; map: (g: Game, tiles: RealmTiles) => UI['realmMap']; people: (g: Game) => void }> {
  const modal = loadingModal('Raising the realm');
  const dawn = new RealmDawn();
  await new Promise((r) => setTimeout(r, 30));
  Renderer.ahead();
  const [h, rs, rm] = await Promise.all([import('./game/realm/harness'), import('./render/realmstream'), import('./ui/realmmap')]);
  const folk = FOLK ? await import('./game/realm/folk') : null;
  const people = (g: Game) => void folk?.startFolk(g, FOLK);
  const world = await raiseWorld(h, dawn, modal.progress);
  const g = new Game(h.harnessState(name), undefined, h.harnessRealm(), world);
  await breathe();
  // R1.6: the chunks round the player stream from a worker (generation off the frame), with colour tiles
  const stream = (g: Game) => new rs.RealmStream(g.world as InstanceType<typeof h.RealmGameWorld>, dawn);
  // R1.8: the big world's own world map (the solo map stays the solo game's)
  const map = (g: Game, tiles: RealmTiles) => new rm.RealmMap(g, tiles);
  return { g, done: modal.done, stream, map, people };
}

/** The server stopped before all of the page's code had come: only the page opened again can get it. */
const UNLOADED = 'unloaded';

/** Joins the server's realm (S2.2): its code loads lazily; the world is built from the server's seed and plan state. */
async function bootServerRealm(
  net: ServerLink,
): Promise<{ g: Game; first: boolean; done: () => void; stream: (g: Game) => RealmTiles; map: (g: Game, tiles: RealmTiles) => UI['realmMap']; client: { live: boolean; release: () => void; onError: (e: unknown) => void; onLink: ((up: boolean) => void) | null; onAway: ((why: 'restart' | 'long') => void) | null; onStop: ((r: string) => void) | null } }> {
  let modal = loadingModal('Joining the realm');
  // (the world is on its way while the page joins: its plan is the same for everyone)
  const dawn = new RealmDawn();
  let joined: { release: () => void } | null = null;
  try {
    await new Promise((r) => setTimeout(r, 30));
    Renderer.ahead();
    const [h, rs, rv, rc, rm] = await Promise.all([import('./game/realm/harness'), import('./render/realmstream'), import('./net/realmview'), import('./net/realmclient'), import('./ui/realmmap')]).catch((e) => {
      console.warn('realm', e);
      throw new Error(UNLOADED);
    });
    const client = new rc.RealmClient(
      {
        api: (path, init) => net.api(path, init),
        wsUrl: (t) => `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws?t=${encodeURIComponent(t)}`,
        WebSocket,
        setTimeout: (fn, ms) => setTimeout(fn, ms),
      },
      APP_VERSION,
    );
    // S2.3: a new character chooses a name (the server checks it is valid and not taken) and joins again
    for (let tries = 0; ; tries++) {
      try {
        // (a server that has just been started takes some seconds: the page waits for it)
        await client.join((why) => modal.say(why === 'long' ? AWAY_TEXT.long : 'The realm is waking up. This page opens it as soon as it is ready.'));
        break;
      } catch (e) {
        const why = String((e as Error)?.message ?? e);
        if (!why.startsWith('name:') || tries > 20) throw e;
        modal.done();
        const w = why.slice(5);
        client.name = await nameModal(w === 'taken' ? 'Someone in this realm already goes by that name.' : w === 'kept' ? 'The realm keeps that name for itself. Choose another.' : w === 'chars' ? 'Use letters, digits, spaces or dashes.' : w === 'short' ? 'A name needs 2 to 16 characters.' : '');
        modal = loadingModal('Joining the realm');
      }
    }
    // (what the server says from here on is heard, in order, once the page listens to its game: `boot`)
    (joined = client).hold();
    const v = client.view;
    const first = justArrived(v.player!); // (now: the realm's time runs while this page loads)
    const cfg = h.harnessRealm();
    const w = v.welcome!;
    if (w.realm.seed !== cfg.seed || w.realm.genVersion !== cfg.genVersion) throw new Error('realm mismatch');
    const world = await raiseWorld(h, dawn, modal.progress, v.player!, v.sites.plan as never);
    await breathe();
    const state = h.harnessState(v.player!.name);
    state.player = v.player!;
    state.time = v.time;
    const g = new Game(state, undefined, cfg, world);
    await breathe();
    // (the dev realm's own first destination: here the arrow leads only where the player asked)
    world.guide.setTarget(null);
    const bound = rv.bindGame(g, v, client);
    echoAnswers(g, v);
    (window as any).__realmClient = client;
    (window as any).__realmBind = bound;
    // S2.3: a small mark while the panels' ops are on their way (shown after a beat, so a quick answer never blinks)
    const mark = document.createElement('div');
    mark.id = 'opsending';
    mark.textContent = 'Sending…';
    mark.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);padding:2px 10px;border-radius:9px;background:rgba(20,16,10,.78);color:#e8dcc4;font-size:12px;pointer-events:none;z-index:60;opacity:0;transition:opacity .2s';
    document.body.appendChild(mark);
    let markT: ReturnType<typeof setTimeout> | null = null;
    v.onPending = (n) => {
      if (markT) clearTimeout(markT);
      markT = null;
      if (!n) mark.style.opacity = '0';
      else markT = setTimeout(() => (mark.style.opacity = '1'), 250);
    };
    const stream = (g: Game) => new rs.RealmStream(g.world as InstanceType<typeof h.RealmGameWorld>, dawn);
    const map = (g: Game, tiles: RealmTiles) => new rm.RealmMap(g, tiles);
    // (the bar stays up until the first frame is made: `done`)
    return { g, stream, map, client, first, done: modal.done };
  } catch (e) {
    modal.done();
    joined?.release();
    dawn.leave()?.worker.terminate();
    throw e;
  }
}

/** Background gaps longer than this (seconds) catch up in slices behind a bar instead of in one frame. */
const LONG_GAP = 600;

/** Run the offline catch-up in slices of ~40 ms, letting the page breathe and the bar move between them. */
async function catchUpWithBar(g: Game, seconds: number, title: string) {
  const modal = loadingModal(title);
  await new Promise((r) => setTimeout(r, 30));
  const it = g.sim.catchUpSteps(seconds);
  let t0 = performance.now();
  for (let r = it.next(); !r.done; r = it.next()) {
    if (performance.now() - t0 < 40) continue;
    modal.progress(r.value);
    await new Promise((res) => setTimeout(res, 0));
    t0 = performance.now();
  }
  modal.progress(1);
  modal.done();
}

/** Makes the first frame's town, ground and shaders in slices of ~12 ms, so the page behind the bar never stops. */
async function prepareFrame(renderer: Renderer) {
  try {
    await inSlices(renderer.prepare());
    await breathe();
    renderer.render(0);
    await inSlices(renderer.settle());
    // (the bar goes when the picture is on the screen: the browser takes a while over a page's first)
    if (!document.hidden) for (let k = 0; k < 2; k++) await Promise.race([new Promise((r) => requestAnimationFrame(r)), new Promise((r) => setTimeout(r, 1000))]);
  } catch (e) {
    console.error(e); // the first frame makes what is missing
  }
}

async function boot() {
  // the home server's page carries a tag (server mode: saves also go to the server); the Pages build never does
  const net = BIG_REALM ? null : connectServer(browserEnv());
  // S2.2: the server's realm, only on its page with a key (anything else is the game as always)
  let remote: Awaited<ReturnType<typeof bootServerRealm>> | null = null;
  const newBuild = SERVER_REALM && net?.key ? browserNewBuild(APP_VERSION) : null;
  if (SERVER_REALM && net?.key) {
    try {
      remote = await bootServerRealm(net);
      newBuild?.joined();
    } catch (e) {
      const why = String((e as Error)?.message ?? e);
      // (the server was updated between this page and its realm)
      const opens = otherBuild(why) && newBuild?.go();
      if (why === UNLOADED) newBuild?.again();
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = `<div class="modal frame" style="text-align:center;min-width:260px"><h2 class="title">The realm is out of reach</h2><p class="dim">${escapeHtml(
        opens ? NEW_BUILD : why === UNLOADED ? AWAY_TEXT.long : (BYE_TEXT[why] ?? 'The server could not open its realm. Try again later.'),
      )}</p></div>`;
      document.body.appendChild(back);
      return;
    }
  }
  const big = BIG_REALM ? await bootBigRealm(await nameModal()) : null;
  let state: GameState | null = remote ? remote.g.s : big ? big.g.s : net ? await net.load(loadGame()) : loadGame();
  let fresh = false;
  if (!state) {
    const name = await nameModal();
    state = newGame(name);
    fresh = true;
  }
  const away = fresh || big || remote ? 0 : Math.max(0, (Date.now() - state.savedAt) / 1000);
  const g = remote?.g ?? big?.g ?? new Game(state);
  big?.people(g);

  // ---- world catch-up
  let report = '';
  const tl = tele(g.s);
  tl.sessions++;
  tl.since ||= Date.now();
  if (fresh) {
    await catchUpWithBar(g, 6 * 3600, 'Forging the realm'); // the realm existed before you arrived
    tele(g.s).away = 0;
  } else if (away > 90) {
    const goldBefore = g.p.gold;
    const pricesBefore = Object.fromEntries(MATERIALS.map((m) => [m.id, avgPrice(g.s.market, m.id, g.now, 3600)]));
    const agentsBefore = new Set(g.s.agents.map((a) => a.id));
    const ordersBefore = g.s.market.orders.filter((o) => o.owner === 'player').reduce((s, o) => s + o.qty, 0);
    const listingsBefore = g.s.market.listings.filter((l) => l.seller === 'player').length;
    const mark = awayMark(g);
    await catchUpWithBar(g, away, 'Welcome back');
    const joined = g.s.agents.filter((a) => !agentsBefore.has(a.id)).length;
    const left = [...agentsBefore].filter((id) => !g.sim.byId(id)).length;
    const movers = MATERIALS.map((m) => ({ m, before: pricesBefore[m.id], after: avgPrice(g.s.market, m.id, g.now, 3600) }))
      .filter((x) => x.before > 0)
      .map((x) => ({ ...x, ch: (x.after - x.before) / x.before }))
      .sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch))
      .slice(0, 5);
    const ordersAfter = g.s.market.orders.filter((o) => o.owner === 'player').reduce((s, o) => s + o.qty, 0);
    const listingsAfter = g.s.market.listings.filter((l) => l.seller === 'player').length;
    const gained = g.p.gold - goldBefore;
    report = `<h1 class="title">Welcome back, ${escapeHtml(g.p.name)}</h1>
      <p style="text-align:center" class="dim">You were away for ${fmtDuration(away)}. The realm did not wait.</p>
      <ul>
        ${joined ? `<li>${joined} new adventurer${joined > 1 ? 's' : ''} arrived in Hollowmarch.</li>` : ''}
        ${left ? `<li>${left} adventurer${left > 1 ? 's' : ''} left the realm for good.</li>` : ''}
        ${ordersBefore > ordersAfter ? `<li class="good">Your market orders moved: ${ordersBefore - ordersAfter} units traded.</li>` : ''}
        ${listingsBefore > listingsAfter ? `<li class="good">${listingsBefore - listingsAfter} of your listed items sold.</li>` : ''}
        ${gained > 0 ? `<li class="gold">You earned ${fmtGold(Math.round(gained))} from trading.</li>` : ''}
        ${awayLines(g, mark).map((l) => `<li${l.good ? ' class="good"' : ''}>${escapeHtml(l.text)}</li>`).join('')}
      </ul>
      <div class="title sect" style="margin-top:var(--sp-4)">Market movers</div>
      <table>${movers.map((x) => `<tr><td>${matIcon(x.m.id)} ${x.m.name}</td><td>${x.before.toFixed(1)}g → ${x.after.toFixed(1)}g</td><td class="${x.ch > 0 ? 'good' : 'bad'}">${x.ch > 0 ? '+' : ''}${(x.ch * 100).toFixed(0)}%</td></tr>`).join('')}</table>
      <div class="row" style="margin-top:12px"><span class="spacer"></span><button class="primary" data-ok>Continue</button></div>`;
  }

  if (big || remote) await breathe();
  const renderer = new Renderer(canvas, g);
  if (big || remote) await breathe();
  if (big) renderer.realmTiles = big.stream(g);
  if (remote) renderer.realmTiles = remote.stream(g);
  // the residents of a drawn town and its marks (nobody where no town has them)
  renderer.residents.on = true;
  const ui = new UI(g, renderer);
  // what can be read in the town: its words and its card come by themselves, and never in the solo game
  if (g.chunked) void import('./ui/towncard').then((m) => (ui.reads = new m.TownCard(ui, g, (w) => (renderer.word = w)))).catch((e) => console.warn('town cards', e));
  // the waysiders' and the first lands' cards, the same way
  if (g.chunked) void import('./ui/waysidecard').then((m) => (ui.wayside = new m.WaysideCard(ui, g))).catch((e) => console.warn('wayside cards', e));
  if (big && renderer.realmTiles) ui.realmMap = big.map(g, renderer.realmTiles);
  if (remote && renderer.realmTiles) ui.realmMap = remote.map(g, renderer.realmTiles);
  if (big || remote) await breathe();
  // S2.3: the server wove a land in (or lit a beacon): the ground is drawn again
  if (remote) g.on('world', () => renderer.dropTerrain());
  mountPartyUI(g, ui);
  mountGuildUI(g);
  // who is out with you, on a page of the realm (nothing while the server says nothing of it)
  if (remote) void import('./ui/bandui').then((m) => m.mountBandUI(g, ui)).catch((e) => console.warn('company', e));
  net?.onNotice((t) => ui.toast(t, '#9fe0ff', 8000));
  if (remote) {
    // L2: while the page is not connected it says so; a last word stays (the world behind it no longer moves)
    const { client } = remote;
    const say = mountLinkNotice();
    client.onError = (e) => (console.error(e), teleError(g.s, __APP_VERSION__, e));
    client.onLink = (up) => {
      say(up ? null : LINK_LOST);
      g.emit('link', up);
    };
    client.onAway = (why) => say(AWAY_TEXT[why]);
    client.onStop = (r) => {
      say(otherBuild(r) && newBuild?.go() ? NEW_BUILD : (BYE_TEXT[r] ?? BYE_OTHER));
      g.emit('link', false);
    };
    if (!client.live) say(LINK_LOST);
  }
  if (net?.key) sendReportsTo((data) => net.report(data));
  if (newBuild) {
    // what was typed on the page this one replaced by itself (net/typed.ts)
    const { chat, report } = takeTyped(tabStore());
    const line = document.querySelector<HTMLInputElement>('#chatin');
    if (chat && line && !line.value) line.value = chat;
    if (report) reportModal((h, b) => ui.modal(h, b), g, APP_VERSION, report.kind, report.text);
  }

  ui.onAction('export', async () => {
    if (big || remote) return ui.toast('The dev realm keeps no save', '#ff8080');
    saveGame(g.s);
    const code = exportSave(g.s);
    try {
      await navigator.clipboard.writeText(code);
      ui.toast('Backup code copied to clipboard');
    } catch {
      ui.modal(`<h2 class="title">Backup code</h2><textarea style="height:160px">${code}</textarea><div class="row"><span class="spacer"></span><button data-ok>Close</button></div>`, (m, c) => ((m.querySelector('[data-ok]') as HTMLElement).onclick = c));
    }
  });
  ui.onAction('import', () => {
    if (big || remote) return ui.toast('The dev realm keeps no save', '#ff8080');
    ui.modal(`<h2 class="title">Restore from backup code</h2><p class="dim">This replaces your current character.</p><textarea id="code" style="height:140px"></textarea><div class="row"><span class="spacer"></span><button data-no>Cancel</button><button class="primary" data-ok>Restore</button></div>`, (m, close) => {
      (m.querySelector('[data-no]') as HTMLElement).onclick = close;
      const error = document.createElement('div');
      error.className = 'bad';
      error.setAttribute('role', 'alert');
      m.querySelector('#code')!.after(error);
      (m.querySelector('[data-ok]') as HTMLElement).onclick = () => {
        try {
          const s = importSave((m.querySelector('#code') as HTMLTextAreaElement).value);
          if (!saveGame(s)) {
            error.textContent = 'Restore failed. Check browser storage and try again.';
            return;
          }
          stopSaving = true;
          location.reload();
        } catch {
          error.textContent = 'That code is not valid';
        }
      };
    });
  });
  ui.onAction('wipe', () => {
    if (big || remote) return ui.toast('The dev realm keeps no save', '#ff8080');
    ui.modal(`<h2 class="title">Delete character?</h2><p>This permanently deletes <b>${escapeHtml(g.p.name)}</b> and the realm around them. There is no undo (unless you saved a backup code).</p><div class="row"><span class="spacer"></span><button data-no>Cancel</button><button class="danger" data-ok>Delete forever</button></div>`, (m, close) => {
      (m.querySelector('[data-no]') as HTMLElement).onclick = close;
      (m.querySelector('[data-ok]') as HTMLElement).onclick = () => {
        stopSaving = true;
        net?.forget();
        wipeSave();
        location.reload();
      };
    });
  });

  if (report) ui.modal(report, (m, close) => ((m.querySelector('[data-ok]') as HTMLElement).onclick = close));
  if (fresh || remote?.first) {
    g.system(`Welcome to Hollowmarch, ${g.p.name}. Follow the goal at the top right, or wander off on your own. Every key and gesture is listed under Help.`, '#ffd47a');
    // (and in a card: the chat scrolls, and is folded on a phone)
    ui.side.show({ id: 'welcome', icon: '🧭', title: `Welcome to Hollowmarch, ${g.p.name}`, lines: ['Follow the goal at the top right, or wander off on your own.'], foot: isTouchDevice() ? 'Every gesture is listed under Menu, Help.' : 'Every key is listed under Help (H).' });
  } else g.system(`Welcome back, ${g.p.name}.`, '#ffd47a');
  if (!remote) g.tellAside(); // (the realm says it itself)
  g.checkGoals();

  // ---- sound (lazy AudioContext on first gesture; respects settings)
  const syncSound = () => {
    sfx.enabled = g.s.settings.sound !== false;
    sfx.setVolume(g.s.settings.volume ?? 0.6);
  };
  syncSound();
  const unlock = () => {
    syncSound();
    sfx.unlock();
  };
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  // (the slider and the Sound box are heard at once: this runs after their own handlers)
  for (const type of ['input', 'change'])
    document.addEventListener(type, (e) => {
      if (['vol', 'sound'].includes((e.target as HTMLElement)?.id)) syncSound();
    });
  const play = (kind: SfxKind, arg?: string | number | boolean) => {
    syncSound();
    sfx.play(kind, arg);
  };
  // a button clicks; the Questbook's tabs turn a page
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement)?.closest?.('button');
    if (b) play(b.hasAttribute('data-qt') ? 'page' : 'click');
  });
  // (a blow sounds by the weapon in the player's hand, while they fight: a realm tells of the last one when the foe is gone)
  let fought = -9;
  const inHand = () => (g.action?.type === 'attack' || performance.now() / 1000 - fought < 1.5 ? familyOf(g.p.equip.weapon?.base) : undefined);
  g.on('sfx', (kind: SfxKind, arg?: string | number | boolean) => play(kind, arg ?? (kind === 'hit' || kind === 'crit' ? inHand() : undefined)));
  hookQuestCues(g, play, () => riddleNewsHeard(g));
  hookRiddleNews(g, (text, color, ms) => ui.toast(text, color, ms));
  // ---- ambience: what reaches the ears is read from the game four times a second: the realm around (audio/realm.ts:
  // far rumbles, the crowd, the hearth's lute), a hand-drawn town's own sounds each from its place (townear.ts,
  // townsound.ts), the open lands (wildear.ts, wildsound.ts), what people and beasts do close by (field.ts,
  // fieldsound.ts), what goes by on the roads (roadear.ts, roadsound.ts), and the bed under them
  const hearing = newHearing();
  const townEar = newTownEar();
  const wildEar = newWildEar();
  const fieldEar = newFieldEar();
  const roadEar = newRoadEar();
  // (a phone holds back the least of the small sounds when many are due at once: never a warning)
  throng.lite = matchMedia(LITE_QUERY).matches;
  const crossing = new Crossing();
  let realmT = 0;
  // the renderer's clock (it advances by the same frame time from the same first frame): the gusts heard are the ones
  // the trees and banners show (world3d.ts windAt)
  let windT = 0;
  let ambSpec = ambienceFor(0, 0, false);
  let stepX = g.p.x;
  let stepY = g.p.y;
  let stepDist = 0;
  const HEAR_EVERY = 0.25;
  const hearAround = (out: typeof sfx.output) => {
    const phase = renderer.dayOverride ?? dayPhase(g.wallClock());
    const { night } = daylight(phase);
    scanRealm(g, hearing, night, windAt(windT));
    scanTown(g, hearing, townEar, { phase, night, residents: renderer.residents });
    scanWild(g, hearing, townEar, wildEar, { phase, night });
    scanField(g, fieldEar);
    scanRoad(g, roadEar);
    if (g.action?.type === 'attack') fought = performance.now() / 1000;
    sfx.din = dinOf(fieldEar.crowd, hearing.rain);
    // (the season's place in the year: seasonAt's idx counts every season since the realm began)
    const spec = ambienceFor(hearing.zone, night, hearing.delve, seasonAt(g.now).idx % SEASONS.length);
    ambSpec = wildBed(townBed(spec, townEar), wildEar);
    if (hearing.delve) return;
    const land = g.world.regionAt(g.p.x, g.p.y);
    if (crossing.into(land, HEAR_EVERY)) ambience.sting((g.world.lookAt ? LAND_STINGS : ZONE_STINGS)[land], out);
  };
  const ambUpdate = (dt: number) => {
    windT += dt;
    const out = sfx.output;
    ambience.enabled = realm.enabled = townSound.enabled = wildSound.enabled = fieldSound.enabled = roadSound.enabled = g.s.settings.ambience !== false;
    ambience.music = realm.music = g.s.settings.music !== false;
    // nothing to hear (sound off, both settings off, a hidden tab): skip the looks at the world, catch up at once after
    const hear = listening(!!out, ambience.enabled, realm.music, document.hidden);
    if (!hear) {
      sfx.din = 0;
      realmT = 0;
      crossing.forget();
      hearing.taxSeen = -1;
      forgetRoad(roadEar);
    }
    // footsteps: one every 1.3 tiles walked, ~3 a second at a walk (a jump, like a teleport or a respawn, is no step)
    const moved = Math.hypot(g.p.x - stepX, g.p.y - stepY);
    stepX = g.p.x;
    stepY = g.p.y;
    if (moved < 1) stepDist += moved;
    if (stepDist >= 1.3) {
      stepDist = 0;
      ambience.step(g.delve ? stepKind(T.FLOOR) : groundStep(g, g.p.x, g.p.y), sfx.output);
    }
    realmT -= dt;
    if (realmT <= 0 && hear) {
      realmT = HEAR_EVERY;
      hearAround(out);
    }
    warnings.update(dt, g, out);
    ambience.update(dt, ambSpec, out, hearing.wind);
    realm.hearSlams(telegraphs(g), hearing, out);
    realm.update(dt, hearing, out);
    townSound.update(dt, townEar, hearing.wind, out);
    wildSound.update(dt, wildEar, hearing.wind, out, warnings.telling);
    fieldSound.update(dt, g, fieldEar, windT, hearing.night, out, sfx.own, warnings.telling, sfx.reaped);
    roadSound.update(dt, roadEar, out, warnings.telling);
  };
  document.addEventListener('visibilitychange', () => {
    ambience.setHidden(document.hidden, sfx.output);
    realm.setHidden(document.hidden, sfx.output);
    for (const s of [townSound, wildSound, fieldSound, roadSound, warnings]) s.setHidden(document.hidden, sfx.output);
    sfx.setHidden(document.hidden);
  });
  // an adventurer close by who speaks is heard (a few muffled syllables from where they stand)
  g.on('chat', (m: { from: string; text: string; kind: string }) => {
    if (m.from && (m.kind === 'world' || m.kind === 'trade' || m.kind === 'party' || m.kind === 'guild')) realm.chat(m.from, m.text, hearing, sfx.output);
  });
  g.on('hurt', () => play('hurt'));
  g.on('death', () => play('death'));
  g.on('levelup', (_skill: string, level: number) => play('levelup', honourOf(level)));
  g.on('gold', () => play('coin'));

  // ---- after an update: the teaser notes since the version this browser last saw, once the welcome back is read
  // (never for a new character); a build with nothing to tell keeps the short "new age" banner
  const store = newsStore();
  const news = pendingNews(store, APP_VERSION, g.s.lastVersion, fresh || !!remote?.first);
  // (it speaks of an absence: never after seconds, nor on the server's realm, which keeps no such note of a visit)
  const notice = news || remote || away <= 90 ? null : versionNotice(g.s.lastVersion, APP_VERSION, fresh);
  g.s.lastVersion = APP_VERSION;
  if (news) {
    const show = (): void => {
      if (document.querySelector('.modal-back')) setTimeout(show, 700);
      else arrivalNews((h, b, c) => ui.modal(h, b, c), news, store, APP_VERSION);
    };
    setTimeout(show, 900);
  }
  if (notice) {
    const show = (): void => {
      if (document.querySelector('.modal-back')) return void setTimeout(show, 700); // (never over a window)
      const el = document.createElement('div');
      el.className = 'age-banner';
      el.textContent = notice;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 7000);
    };
    show();
  }

  // ---- input
  const keys = new Set<string>();
  const updateKeys = () => {
    g.keys.x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    g.keys.y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
  };
  window.addEventListener('keydown', (e) => {
    if (document.querySelector('.modal-back')) {
      if (e.key === 'Escape' && !e.repeat && !e.isComposing) ui.dismissModal();
      return;
    }
    if (ui.chatFocused) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      keys.add(k);
      updateKeys();
      e.preventDefault();
      return;
    }
    switch (k) {
      case '1':
      case '2':
      case '3':
      case '4':
        ui.learnt('strike');
        g.useAbility(+k - 1);
        break;
      case 'q':
        ui.learnt('eat');
        g.quickEat();
        break;
      case 'e':
        ui.learnt('drink');
        g.quickDrink();
        break;
      case 'b':
      case 'i':
        ui.toggle('inv');
        break;
      case 'c':
        ui.toggle('char');
        break;
      case 'k':
        ui.toggle('skills');
        break;
      case 'r':
        ui.toggle('realm');
        if (document.getElementById('realm')!.classList.contains('open')) ui.renderRealm();
        break;
      case 'j':
        ui.toggle('quests');
        break;
      case 'm':
        ui.toggleMap();
        break;
      case 'h':
        ui.help();
        break;
      case 'l': {
        // (a letter typed in a box stays there, and Ctrl+L is the browser's)
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select'))) return;
        e.preventDefault();
        const at = renderer.hover;
        ui.readKey(() => (at ? thingAtWorld(g, at.wx, at.wy, !!renderer.three) : null));
        break;
      }
      case 'f':
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) (e.preventDefault(), ui.fingerpost.key());
        break;
      case 'enter':
        if (e.target instanceof HTMLElement && e.target.closest('button, [role="button"], a[href], input, select, textarea')) return;
        document.getElementById('chat')?.classList.remove('idle'); // the idle strip hides the input: wake it first
        (document.getElementById('chatin') as HTMLInputElement).focus();
        e.preventDefault();
        break;
      case 'escape':
        goingTo = null;
        if (!e.repeat && !ui.closeAll()) g.stopAction();
        break;
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
    updateKeys();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    updateKeys();
  });
  // (a town's fingerpost is a sign: read at once from anywhere, no walk and no intent)
  const clickUi: ClickUi = { post: (x, y) => ui.fingerpost.tap(x, y), profile: (id) => ui.profile.open(id), say: (text) => ui.toast(text), read: (id) => (ui.wayside?.close(), ui.reads?.open(id)) };
  // the first lands and the waysiders (docs/design/first-lands.md §2c, §3): a card opens once the player stands by
  /** Tapped and not stood by yet: a waysider, or a place that opens a card. */
  let goingTo: { who: WaysideId } | { land: PlaceSite } | null = null;
  let wentAt = 0;
  let walks = 0;
  const under: HoverHit = newHoverHit();
  /** Near enough to a waysider that nobody walks (tiles). */
  const BESIDE = 2;
  /** To a tile beside them, on the player's side: never onto a tree or a place that the click would take instead. */
  const walkBeside = (at: { x: number; y: number }) => {
    const d = dist(g.p.x, g.p.y, at.x, at.y) || 1;
    let x = at.x + ((g.p.x - at.x) / d) * 1.2, y = at.y + ((g.p.y - at.y) / d) * 1.2;
    if (g.world.nodeOn(Math.floor(x), Math.floor(y)) || placeAt(g, Math.floor(x), Math.floor(y))) (x = at.x), (y = at.y);
    g.clickWorld(x, y);
    wentAt = performance.now();
    walks++;
  };
  /** Every frame: open what was walked to. A step of the player's own, or a delve, gives it up. */
  const arrive = () => {
    const card = ui.wayside;
    if (!goingTo || !card) return;
    if (g.keys.x || g.keys.y || g.p.hp <= 0 || g.delve) return void (goingTo = null);
    if ('land' in goingTo) {
      const { id, x, y } = goingTo.land;
      if (g.path.length || dist(g.p.x, g.p.y, x + 0.5, y + 0.5) > PLACE_REACH) return;
      card.openPlace(id);
    } else {
      const at = g.residentAt(goingTo.who);
      if (!at) return void (goingTo = null);
      if (dist(g.p.x, g.p.y, at.x, at.y) > BESIDE) {
        // (the walk ended short, or they moved on: after them again, then let be)
        if (g.path.length || performance.now() - wentAt < 1000) return;
        if (walks < 3) return walkBeside(at);
        if (!g.nearPerson(goingTo.who)) return void (goingTo = null);
      }
      card.openPerson(goingTo.who);
    }
    goingTo = null;
  };
  /** True when it opened a list, which has taken the focus. */
  const tapWorld = (x: number, y: number, touch = false): boolean => {
    ui.hideCtx();
    const [wx, wy] = renderer.aim(x, y);
    goingTo = null;
    // (a drop's painted name lies over whatever stands there: the click is the drop's)
    const named = renderer.namedUnder;
    if (named && g.loot.includes(named)) return g.clickWorld(wx, wy, named), false;
    // (a door, then a person, then a place)
    const who = renderer.waysiderAt(wx, wy);
    if (who) {
      goingTo = { who };
      walks = 0;
      const at = g.residentAt(who);
      if (at && dist(g.p.x, g.p.y, at.x, at.y) > BESIDE) walkBeside(at);
      return false;
    }
    // (a place with a card: the click walks there, as to any place; `arrive` opens it)
    const site = placeAt(g, Math.floor(wx), Math.floor(wy));
    if (site && LAND[site.id]?.opens === 'card' && pickHover(g, wx, wy, under, !!renderer.three).obj === site) goingTo = { land: site };
    return clickAt(g, wx, wy, townOpts(g, !!renderer.three, touch ? touchPad(renderer.zoom) : 0), clickUi);
  };
  /** A right-click or a long press: a menu of what a drawn town has there when it is more than one thing, and "Look it up" for what has a page. True when it opened. */
  const menuWorld = (x: number, y: number, touch = false): boolean => {
    ui.hideCtx();
    const [wx, wy] = renderer.screenToWorld(x, y);
    const hits = pickTown(g, wx, wy, townOpts(g, !!renderer.three, touch ? touchPad(renderer.zoom) : 0, MENU_REACH));
    const lines = hits.length < 2 ? [] : hits.map((hit): [string, () => void] => {
      const h = { ...hit }; // (the list is reused by the next pointer move)
      return [townMenuLabel(g, h), () => actTown(g, h, clickUi)];
    });
    const [ax, ay] = renderer.aim(x, y);
    lines.push(...ui.lookLine(thingAtWorld(g, ax, ay, !!renderer.three)));
    if (lines.length) ui.ctxMenu(x, y, lines);
    return lines.length > 0;
  };
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    // (the press would otherwise take the focus back from the list it opened)
    if (tapWorld(e.clientX, e.clientY)) e.preventDefault();
  });
  mountTouch({
    canvas,
    root: ui.root,
    tapWorld: (x, y) => tapWorld(x, y, true),
    longWorld: (x, y) => menuWorld(x, y, true),
    setMove: (x, y) => ((g.keys.x = x), (g.keys.y = y)),
    getZoom: () => renderer.zoom,
    setZoom: (z) => (renderer.zoom = z),
    showTip: (id, x, y) => ui.showTip(id, x, y),
    hideTip: () => ui.hideTip(),
    tipWithMenu: (id) => ui.tipWithMenu(id),
    toggleMap: () => ui.toggleMap(),
    places: g.chunked ? () => ui.fingerpost.places() : undefined,
  });
  canvas.addEventListener('mousemove', (e) => {
    const [wx, wy] = renderer.aim(e.clientX, e.clientY);
    renderer.hover = { wx, wy, named: renderer.namedUnder };
  });
  canvas.addEventListener('mouseleave', () => (renderer.hover = null));
  canvas.addEventListener('contextmenu', (e) => (e.preventDefault(), menuWorld(e.clientX, e.clientY)));
  canvas.addEventListener(
    'wheel',
    (e) => {
      renderer.zoom = Math.max(1.25, Math.min(4, renderer.zoom * (e.deltaY > 0 ? 0.9 : 1.1)));
      e.preventDefault();
    },
    { passive: false },
  );

  // ---- saving
  let stopSaving = !!big || !!remote;
  let saveWarnedAt = -Infinity;
  const save = () => {
    if (stopSaving || saveGame(g.s, net ? (json) => net.push(json, g.s.savedAt, g.s.time) : undefined)) return;
    // never fail silently: the player must know their progress is not being kept
    if (performance.now() - saveWarnedAt < 5 * 60_000) return;
    saveWarnedAt = performance.now();
    teleError(g.s, __APP_VERSION__, new Error('save failed: browser storage refused the save'));
    ui.toast('⚠ Your progress could not be saved: this browser refused to store it. Settings → Copy backup code keeps a copy.', '#ff8080');
  };
  setInterval(save, 20000);
  window.addEventListener('beforeunload', save);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
  save();

  // ---- main loop: fixed timestep simulation, render every frame
  const perf = newPerf();
  (window as any).__perf = perf;
  mountPerf(g, renderer, perf);
  remote?.client.release();
  if (big || remote) await prepareFrame(renderer);
  big?.done();
  remote?.done();
  let last = performance.now();
  let acc = 0;
  let frameError = '';
  /** A long background gap is being caught up in slices: the world waits for it. */
  let catching = false;
  const frame = (now: number) => {
    // schedule first: a frame that throws must never freeze the game
    requestAnimationFrame(frame);
    // the first rAF timestamp can precede the `last` taken at boot: never let time run backwards
    let dt = Math.max(0, (now - last) / 1000);
    last = now;
    if (dt > 0.25) {
      // tab was in background: simulate the gap coarsely (a long one in slices behind a bar, the world paused)
      const gap = dt;
      dt = 0.25;
      if (remote) {
        // the server's realm went on meanwhile: its next message brings it (nothing to catch up here)
      } else if (gap > LONG_GAP && !catching) {
        catching = true;
        void catchUpWithBar(g, gap, 'Welcome back').finally(() => {
          catching = false;
          last = performance.now();
        });
      } else if (gap > 30 && !catching) g.sim.catchUp(gap);
    }
    acc = catching ? 0 : acc + dt;
    const tu = performance.now();
    let steps = 0;
    if (remote) {
      // the shared realm's page only shows the server's: it moves once with every frame drawn, by the time that passed
      if (dt > 0) g.update(dt);
      steps = 1;
      acc = 0;
    }
    while (acc >= FIXED_DT) {
      g.update(FIXED_DT);
      acc -= FIXED_DT;
      steps++;
    }
    const t0 = performance.now();
    const t1 = guarded(() => renderer.render(dt));
    const t2 = guarded(() => ui.update(dt));
    guarded(() => ambUpdate(dt));
    guarded(arrive);
    recordFrame(perf, dt * 1000, t0 - tu, steps, t1 - t0, t2 - t1);
  };
  /** Run one part of a frame; report an error once (not every frame) and carry on. Returns the end time. */
  const guarded = (f: () => void) => {
    try {
      f();
    } catch (e) {
      const msg = String((e as Error)?.stack ?? e);
      if (msg !== frameError) (console.error(e), teleError(g.s, __APP_VERSION__, e));
      frameError = msg;
    }
    return performance.now();
  };
  requestAnimationFrame(frame);
  // script errors go into the play data, so a bug report carries them (even after a reload)
  window.addEventListener('error', (e) => teleError(g.s, __APP_VERSION__, e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => teleError(g.s, __APP_VERSION__, e.reason));
  (window as any).__game = g; // handy for debugging
  (window as any).__renderer = renderer;
  (window as any).__ambience = ambience;
  (window as any).__realm = { realm, hearing, RealmSound, newHearing, town: townSound, townEar, wild: wildSound, wildEar, field: fieldSound, fieldEar, road: roadSound, roadEar, warnings, throng };
  (window as any).__ui = ui;
  // staging hook for headless screenshots (npm run shot --eval)
  (window as any).__caravan = {
    start: (slot = Math.floor(g.now / 1800)) => !!startCaravan(g, slot),
    get: () => activeCaravan(g),
    // a trip down the stockade's road (the next slot in the rotation that runs it)
    stockade: () => {
      let s = Math.floor(g.now / 1800);
      for (let k = 0; k < 9 && !toStockade(g.world, s); k++) s++;
      return !!startCaravan(g, s);
    },
  };
  // road camps (pin the night first: g.wallClock and __renderer.dayOverride)
  (window as any).__roadcamp = {
    sites: () => campSites(g.world),
    camps: () => roadCamps(g),
    /** A lit camp at site `i` with the `n` online adventurers nearest to it, settled on their bedrolls. */
    stage: (i: number, n = 3) => {
      const s = campSites(g.world)[i];
      if (!s) return 0;
      const d = (a: { x: number; y: number }) => Math.hypot(a.x - s.x, a.y - s.y);
      const near = g.s.agents.filter((a) => a.online).sort((a, b) => d(a) - d(b)).slice(0, n);
      const c = pitchCamp(g, i, near, true);
      if (!c) return 0;
      for (const a of near) {
        const k = c.seats.get(a.id);
        if (k !== undefined) [a.x, a.y] = seatPos(c, k);
      }
      c.lit = g.now - 60;
      return c.members.length;
    },
  };
}

boot();
