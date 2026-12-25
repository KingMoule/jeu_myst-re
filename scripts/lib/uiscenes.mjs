// Every panel, station window and modal, one line each (npm run shot's `ui` view, npm run look's panels): stage a few items, then open every panel, station and modal in turn.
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
  ['marchbook', `__ui.readAbout()`],
  ['marchbook-page', `__ui.readAbout(__stage.article({ mat: 'ore_copper' }))`],
  ['goal-tip', `__stage.goalTip('key:bags')`],
  ['questbook', `__stage.quests(); __ui.book.toggle(true)`],
  ['questbook-goods', `__stage.quests(true); __ui.book.toggle(true)`, true],
];

export async function stageUi(page, rich = false) {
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
    const { articleOf } = await import('/src/game/wiki.ts');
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
      article: (what) => articleOf(g, what) ?? '',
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
      reset() {
        g.stopAction?.();
        window.__ui.closeAll();
        window.__ui.marchbook.close();
        window.__ui.book.toggle(false);
        if (window.__ui.introShown) ((window.__ui.introShown = null), delete window.__ui.introTick, window.__ui.renderGoals());
        document.querySelectorAll('.modal-back').forEach((m) => m.remove());
        ((g.p.x = home.x), (g.p.y = home.y), (g.path = []));
      },
    };
  }, rich);
}
