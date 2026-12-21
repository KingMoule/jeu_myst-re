// Q11 A3.2: chapter 3, slice A played headless (docs/design/quests3a-build.md §5). The kit is tests/questkit.ts, the
// worked examples tests/questchap2.test.ts ("Q9 R3") and tests/campertrade.test.ts (a camper at a lit road camp).
import { describe, it } from 'vitest';

describe('Q1 "Smoke First"', () => {
  it.todo('is offered at Combat 7 with goals snare and tan, not without either, and is found at the Bee Tree');
  it.todo('step 1 by the Hearth (one real craft of 2) and by the Trading Post (`buy` `book`); the vendor does not count');
  it.todo('step 2 by each of its four deeds: 8 quills, a silver quill snared, one bought on the book, a real raid driven off');
  it.todo('steps 3 and 4 by real crafts at the Tannery: 4 Barktan Leather, then the hood, and the gloves in a second run');
  it.todo('step 5 by a real barter at a lit road camp, buying and selling; a trade on the book does not count');
  it.todo('step 6 by the click on the Bee Tree: without the leather miss.items, with it the leather is taken, smoked, stung or already cross');
  it.todo('the claim pays 180g, 300 Trapping and 300 Leatherwork xp, one chest, the title Smokehand');
});

describe('Q2 "The Half-Cut Notch"', () => {
  it.todo('every guess at the skiff is answered by its own line: empty-handed, one leaf short, the wrong hour with the goods');
  it.todo('the shrine, the lantern and the cairn answer miss.place with the goods, and say nothing of it without them');
  it.todo('at Dawn the click on the spent skiff takes 2 Mirewort and the jerky, solves it, and the bell line follows once');
  it.todo('the claim pays 280g, a chest for the feet, the title Ferryman\'s Friend');
});

describe('both', () => {
  it.todo('save and load at every step: the same book bytes, the same card, and the run goes on');
  it.todo('set aside and taken again at every step: the progress is kept');
  it.todo('an old save (tests/fixtures/save-v1-quests.json) loads with neither run, and is offered them once its goals allow');
  it.todo('taken and claimed with an adventurer in sight: one line each from their bank, never an answer of Q2');
});
