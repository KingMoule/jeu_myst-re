// The Marchbook in the real game (npm run shot's `book` view): a newcomer's main page, then a hunter's of level 45 and 30 kills a kind.
export const BOOK_PAGES = [
  ['home', ''],
  ['list', 'list.making.forge'],
  ['beast', 'beast.wolf'],
  ['good', 'item.bar_copper'],
  ['trade', 'skill.smithing'],
];

/** The record of tests/fixtures/wikifield.ts's veteran on the page's own character, who stays where they stand with what they carry. */
export async function stageBook(page) {
  await page.evaluate(async () => {
    const { veteran } = await import('/tests/fixtures/wikifield.ts');
    const { BOSSES } = await import('/src/data/wikidefs.ts');
    const { PLACE_LORE, PLACES } = await import('/src/data/places.ts');
    const { ensurePlaces } = await import('/src/game/places.ts');
    const { mine } = await import('/src/game/actor.ts');
    const p = window.__game.p;
    const { x, y, name, inv, stash, equip, gold } = p;
    Object.assign(p, structuredClone(veteran(30).p), { x, y, name, inv, stash, equip, gold });
    const { xpEach } = await import('/src/game/spoils.ts');
    for (const [id, row] of Object.entries(p.felled)) if (xpEach(p, id) === null) row.push(row[0] * 38, row[0]);
    p.felled = { ...p.felled, ...Object.fromEntries(BOSSES.map((b, i) => [b.record, [i + 1, 40 * (i + 1)]])) };
    const { found } = ensurePlaces(mine(window.__game));
    found.push(...PLACES.map((l) => l.id).filter((id) => PLACE_LORE[id] && !found.includes(id)));
    // quests done and one running, a unique that fell, a piece of a set that was held, the counter in town
    const { QUESTS } = await import('/src/data/quests.ts');
    const { newQuestSave } = await import('/src/game/quests.ts');
    const { SETS, UNIQUES } = await import('/src/data/uniques.ts');
    const long = QUESTS.filter((q) => q.steps.length > 2).map((q) => q.id);
    p.quests = { ...newQuestSave(), d: long.slice(0, 4), a: { [long[4]]: { s: 1, c: 0, t: window.__game.now } } };
    p.spoils = { ...p.spoils, wolf: { ...p.spoils?.wolf, [UNIQUES[0].id]: [1, 1, 12] } };
    for (const id of ['shop.counter', `set.${SETS[0].id}.${SETS[0].pieces[0].base}`]) window.__ui.marchbook.met(id);
    window.__game.recalc?.();
    window.__game.emit('inv');
  });
}

export async function openPage(page, id) {
  // (the book's own chunk comes on the first)
  await page.evaluate((id) => window.__ui.readAbout(id), id);
  await page.waitForSelector('#marchbook.open .mb-page > *');
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
}

/** What a still does not tell: sideways scroll, small targets and small print on a phone, words that must never stand on a page. */
export const faults = (page, phone) =>
  page.evaluate((phone) => {
    const root = document.querySelector('#marchbook');
    const all = [...root.querySelectorAll('*')].filter((e) => e.getClientRects().length);
    const say = (e) => `${e.tagName.toLowerCase()}.${e.className?.baseVal ?? e.className} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24)}"`;
    const out = [];
    const edge = root.querySelector('.mb-page').getBoundingClientRect().right;
    for (const e of all) {
      if (e.matches('.mb-page table, .mb-page section, .mb-page aside') && e.getBoundingClientRect().right > edge + 1) out.push(`past the right edge: ${say(e)}`);
      // (the kit's line of chips slides under a finger)
      if (!(phone && e.matches('.k-filter')) && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) out.push(`scrolls sideways: ${say(e)}`);
      if (phone && e.matches('button, input, select, summary') && e.getBoundingClientRect().height < 43.5 && getComputedStyle(e).display !== 'inline') out.push(`target of ${Math.round(e.getBoundingClientRect().height)} px: ${say(e)}`);
      if (phone && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12) out.push(`small print: ${say(e)}`);
    }
    const text = root.querySelector('.mb-page').textContent;
    for (const bad of ['undefined', 'NaN', '[object', '[[', '**', '${']) if (text.includes(bad)) out.push(`says ${bad}`);
    return [...new Set(out)].slice(0, 12);
  }, phone);
