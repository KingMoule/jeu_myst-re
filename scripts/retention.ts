// Run in a fresh process with node --expose-gc node_modules/vite-node/vite-node.mjs scripts/retention.ts
// Manual diagnostic. The timing of collection is not a correctness guarantee.
import { bestBid, newMarket, priceView } from '../src/game/market';

function openAndDrop() {
  const market = newMarket();
  const mat = 'ore_copper';
  for (let i = 0; i < 50_000; i++) {
    market.orders.push({ owner: 'a' + i, side: 'buy', price: 12, id: i, mat, qty: 2, created: 0 });
  }
  bestBid(market, mat);
  priceView(market, 1, 3600, [mat], [true]);
  return [new WeakRef(market), new WeakRef(market.orders), new WeakRef(market.orders[200])];
}

if (!global.gc) throw Error('Use node --expose-gc in a separate process.');
const refs = openAndDrop();
// WeakRef keeps its target alive through the current job. Yield first and
// avoid dereferencing until all collections have completed.
for (let i = 0; i < 6; i++) {
  await new Promise(resolve => setTimeout(resolve, 20));
  global.gc();
}
console.log('Still reachable (market, array, one order)', refs.map(ref => ref.deref() !== undefined));
