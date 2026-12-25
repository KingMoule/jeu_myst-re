// Every panel, station window and modal, one line each (npm run shot's `ui` view, npm run look's panels): stage a few items, then open every panel, station and modal in turn.
import { cardStage } from './cardstage.mjs';

export const UI_SCENES = [
  ['bags', `__ui.toggle('inv', true)`],
  ['character', `__ui.toggle('char', true)`],
  ['skills', `__ui.toggle('skills', true)`],
  ['realm', `__ui.toggle('realm', true)`],
  ...['top', 'guilds', 'economy', 'chronicle'].map((t) => [`realm-${t}`, `__ui.realmTab = '${t}'; __ui.toggle('realm', true); __ui.renderRealm()`]),
  ['profile', `__ui.profile.open(__game.s.agents.find((a) => a.online)?.id ?? __game.s.agents[0].id)`],
  ['map', `__ui.toggleMap()`],
  ['help', `__ui.help()`],
  ['settings', `__ui.settings()`],
  ['destroy', `__ui.confirmDestroy(__stage.item())`],
  ['delve', `__ui.delveChoice([1, 5])`],
  ...['market', 'vendor', 'vault', 'contracts', 'forge', 'runestone', 'field'].map((id) => [`station-${id}`, `__stage.station('${id}')`]),
  // (a third word: only when asked for by name, `--only`)
  ...['hearth', 'workbench', 'alembic', 'lodge', 'tannery', 'yard'].map((id) => [`station-${id}`, `__stage.station('${id}')`, true]),
  ['station-craft', `__stage.station('forge'); __game.giveMat('player', 'ore_copper', 20); document.querySelector('[data-c][data-n="5"]').click()`, true],
  ['station-market-gear', `__stage.station('market'); document.querySelector('[data-mt="gear"]').click()`],
  ['station-market-mine', `__stage.station('market'); document.querySelector('[data-mt="mine"]').click()`],
  ['tip-gear', `__ui.toggle('inv', true); __stage.tip('.cell.r3')`],
  ['tip-good', `__ui.toggle('inv', true); __stage.tip('.cell[aria-label^="Copper Ore"]')`],
  ['list', `__stage.station('market'); __ui.listDialog(__stage.item())`],
  ['bags-pouch', `__stage.pouch(); __ui.toggle('inv', true); __ui.renderInv(); document.querySelector('#inv .bg-pouch').scrollIntoView()`],
  ['station-factor', `__stage.station('scorch_factor')`, true],
  ['camp-barter', `__stage.camp()`, true],
  ['hud-fight', `__stage.fight()`, true],
  ['marchbook', `__ui.readAbout()`],
  // (a page of each kind, by its id; a beast has one once it is felled)
  ['marchbook-page', `__ui.readAbout('item.ore_copper')`],
  ['marchbook-beast', `__stage.met().then(() => __ui.readAbout('beast.wolf'))`],
  ['marchbook-trade', `__ui.readAbout('skill.smithing')`],
  ['marchbook-table', `__ui.readAbout('list.making.forge')`],
  ['resident-card', `__stage.card('resident')`],
  ['town-card', `__stage.card('town')`],
  ['wayside-card', `__stage.card('wayside')`],
  ['goal-tip', `__stage.goalTip('key:bags')`],
  ['questbook', `__stage.quests(); __ui.book.toggle(true)`],
  ['questbook-goods', `__stage.quests(true); __ui.book.toggle(true)`, true],
];

export async function stageUi(page, rich = false) {
  await page.evaluate(`window.__cardStage = ${cardStage}`);
  await page.evaluate(async (rich) => {
    const g = window.__game;
    const { makeItem } = await import('/src/game/loot.ts');
    const { RNG } = await import('/src/core/rng.ts');
    const r = new RNG(7);
    [['sword', 1, 8, 2], ['cuirass', 1, 10, 3], ['helm', 1, 6, 1], ['ring', 0, 12, 4], ['boots', 1, 5, 0], ['bow', 1, 9, 1]].forEach(([b, t, l, q]) => g.giveItem('player', makeItem(r, b, t, l, q)));
    for (const [m, q] of [['log_pine', 24], ['ore_copper', 12], ['food_trout', 6], ['hide', 4]]) g.giveMat('player', m, q);
    g.p.gold += 1234;
    if (rich) {
      const { MAT, BASE } = await import('/src/data/items.ts');
      const { SKILLS, xpForLevel } = await import('/src/data/skills.ts');
      const xp = xpForLevel(48);
      for (const s of SKILLS) g.p.xp[s.id] = xp;
      const mats = Object.keys(MAT);
      for (let i = 0; i < mats.length && g.freeSlots() > 8; i += 7) g.giveMat('player', mats[i], 3 + ((i * 13) % 90));
      const bases = Object.keys(BASE);
      for (let i = 0; g.freeSlots() > 1; i++) g.giveItem('player', makeItem(r, bases[(i * 5) % bases.length], 1 + (i % 4), 12 + i * 4, (i * 3) % 6));
      for (const m of ['ore_copper', 'ore_iron', 'bar_copper', 'bar_iron', 'plank_oak', 'hide', 'essence']) g.p.stash[g.p.stash.indexOf(null)] = { kind: 'mat', id: m, qty: 40 };
      g.recalc?.();
      g.emit('inv');
    }
    const home = { x: g.p.x, y: g.p.y };
    const { pouched } = await import('/src/data/itembook.ts');
    const { MATERIALS } = await import('/src/data/items.ts');
    const { QUESTS } = await import('/src/data/quests.ts');
    const POUCH = MATERIALS.map((m) => m.id).filter(pouched).filter((_, i) => i % 2 === 0);
    const GOODS_STEPS = [['q_next_boots', 3], ['q_tibs_list', 5], ['q_smoke_first', 5]];
    window.__stage = {
      // a tooltip, where the pointer would bring it up
      tip(sel) {
        window.__ui.renderInv();
        const c = document.querySelector('#inv ' + sel), b = c.getBoundingClientRect();
        window.__ui.showTip(c.dataset.tip, b.left, b.top);
      },
      item: () => g.p.inv.findIndex((e) => e && e.kind === 'item'),
      // the beasts a hunter of level 45 has felled
      met: async () => {
        const { veteran } = await import('/tests/fixtures/wikifield.ts');
        const { beasts, felled } = veteran(30).p;
        g.p.beasts = { ...structuredClone(beasts), ...g.p.beasts };
        g.p.felled = { ...structuredClone(felled), ...g.p.felled };
      },
      card: window.__cardStage,
      // a pouch with parts, finds and spoils of every kind in it
      pouch: () => POUCH.forEach((id, i) => g.giveMat('player', id, 1 + ((i * 7) % 23))),
      // the questbook under way: a road's step, a riddle, an errand (`goods`: steps that ask for several goods instead)
      quests(goods = false) {
        const a = {};
        for (const [id, s] of goods ? GOODS_STEPS : [['q_palisade', 1], ['q_drowned_asks', 0], ['q_fair_day', 2]]) a[id] = { s, c: 0, t: g.now, p: goods ? 1e6 : 0 };
        g.p.quests = { v: 1, a, d: [], j: [], titles: [], seen: QUESTS.map((q) => q.id), rc: {}, pity: 0, w: 1 };
        for (const id of ['gear', 'forge']) if (!g.p.goalsDone.includes(id)) g.p.goalsDone.push(id);
        g.emit('quests');
      },
      // a tip where the goal's card stands, kept up for the picture
      goalTip(id) {
        window.__ui.introTick = () => {};
        window.__ui.introShown = id;
        window.__ui.renderGoals();
      },
      // stand next to a station (nearest walkable tile) and open its window
      station(id) {
        const st = g.world.station(id);
        let best = null;
        for (let dy = -4; dy <= 4; dy++)
          for (let dx = -4; dx <= 4; dx++) {
            const x = st.x + dx, y = st.y + dy, d = Math.hypot(dx, dy);
            if (d <= 3 && g.world.walkable(x, y) && (!best || d < best.d)) best = { x, y, d };
          }
        if (best) ((g.p.x = best.x + 0.5), (g.p.y = best.y + 0.5), (g.path = []));
        g.emit('station', st);
      },
      // a fight that is going badly: an elite and two wolves on the hero, a quarter of their health left, two techniques cooling
      async fight() {
        const { applyElite } = await import('/src/game/elites.ts');
        const wolves = g.monsters.filter((m) => !m.dead && m.def.id === 'wolf').slice(0, 3);
        const [first] = wolves;
        [g.p.x, g.p.y, g.path] = [first.x + 1, first.y, []];
        if (!first.elite) applyElite(first, ['frenzied', 'warded'], 'Frenzied Grey Wolf');
        wolves.forEach((m, i) => (([m.x, m.y] = [g.p.x + [1.2, -1.1, 0.2][i], g.p.y + [0.3, 0.7, -1.2][i]]), (m.hp = m.maxHp * 0.6)));
        g.playerDie = () => {};
        const hold = () => {
          g.p.hp = g.stats.maxHp * 0.27;
          [g.cooldowns.rend, g.cooldowns.sweep] = [g.now + 2.4, g.now + 6.2];
          g.action ??= { type: 'attack', monster: first };
          for (const m of wolves) ((m.target = 'player'), (m.hp = Math.max(m.hp, m.maxHp * 0.3)));
        };
        hold();
        clearInterval(window.__fight);
        window.__fight = setInterval(hold, 100);
      },
      // a night fire by a road with three campers at it who have goods and coin, the player beside it, and their barter open
      async camp() {
        const R = await import('/src/game/roadcamps.ts');
        const phase = (R.PITCH_FROM + R.PITCH_UNTIL) / 2, { DAY_CYCLE_MS } = await import('/src/render/daylight.ts');
        g.wallClock = () => (Math.floor(Date.now() / DAY_CYCLE_MS) + phase) * DAY_CYCLE_MS;
        const folk = g.s.agents.filter((a) => a.online).slice(0, 3);
        const site = R.campSites(g.world).findIndex((_, i) => !R.roadCamps(g).some((c) => c.site === i));
        if (site < 0) throw new Error('no road camps in this world (the solo one has them)');
        const c = R.pitchCamp(g, site, folk, true);
        c.lit = g.now || 1;
        folk.forEach((a, i) => {
          [a.x, a.y] = [c.x + 1.2 * Math.cos(i * 2), c.y + 1.2 * Math.sin(i * 2)];
          a.gold = Math.max(a.gold, 900);
          for (const [m, q] of [['ore_copper', 14], ['log_pine', 22], ['food_trout', 9], ['hide', 12]].slice(i)) ((a.bag[m] = (a.bag[m] ?? 0) + q), (a.beliefs[m] ??= 6 + i));
        });
        [g.p.x, g.p.y, g.path] = [c.x + 1.8, c.y, []];
        g.emit('campBarter', site);
      },
      reset() {
        if (window.__fight) (clearInterval(window.__fight), delete window.__fight, delete g.playerDie, (g.p.hp = g.stats.maxHp));
        g.stopAction?.();
        window.__ui.closeAll();
        document.querySelector('.trial')?.remove();
        window.__ui.marchbook.close();
        window.__ui.book.toggle(false);
        if (window.__ui.introShown) ((window.__ui.introShown = null), delete window.__ui.introTick, window.__ui.renderGoals());
        document.querySelectorAll('.modal-back').forEach((m) => m.remove());
        ((g.p.x = home.x), (g.p.y = home.y), (g.path = []));
      },
    };
  }, rich);
}
