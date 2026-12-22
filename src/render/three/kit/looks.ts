/**
 * How the capital dresses, by trade and by street. One KitLook each; another land adds its own beside them.
 * Rulings A3 and A6 (docs/design/town/decisions.md): blue belongs to the Vault; the limewashed roof to one house alone;
 * a street of homes shares one roof hue, and its houses differ by shape, wall and trim.
 */
import type { KitLook } from './kit';

const base: KitLook = { low: 'rubble', lowC: '#b5a996', up: 'plaster', upC: '#dccba4', roof: 'shingle', roofC: '#8a4a36', beam: '#573424', stone: '#a1968b', pitch: 0.95 };
const look = (o: Partial<KitLook>): KitLook => ({ ...base, ...o });

export const LOOKS = {
  // trades: each its own roof, as players know them
  market: look({ low: 'brindle', upC: '#e4d2a6', roof: 'pantile', roofC: '#a83e34' }),
  goods: look({ low: 'brindle', upC: '#d9cba0', roofC: '#3f7350' }),
  vault: look({ low: 'ashlar', lowC: '#d6cfca', stone: '#b9b3b8', up: 'ashlar', upC: '#d6cfca', roof: 'slate', roofC: '#4f72a8', pitch: 1.05 }),
  forge: look({ lowC: '#a59a90', roof: 'slate', roofC: '#4b4745', stone: '#8d8583' }),
  mason: look({ roof: 'slate', roofC: '#77706a' }),
  bench: look({ low: 'plank', lowC: '#a5815a', roofC: '#6d7255' }),
  tannery: look({ low: 'plank', lowC: '#5a4636', up: 'plank', upC: '#6b5542', roofC: '#47392f' }),
  hearth: look({ upC: '#e0cfa8', roof: 'pantile', roofC: '#a5602f' }),
  alembic: look({ upC: '#d6cfb0', roofC: '#3c6a5c' }),
  guild: look({ low: 'ashlar', lowC: '#cfc6b8', upC: '#e4d8bc', roof: 'slate', roofC: '#5d4a80' }),
  records: look({ low: 'ashlar', lowC: '#cfc6b8', roof: 'slate', roofC: '#6b5d7c' }),
  lodge: look({ low: 'log', lowC: '#8a5f3a', up: 'log', upC: '#9a6c42', roofC: '#4d3828' }),
  stores: look({ low: 'plank', lowC: '#a5764c', up: 'plank', upC: '#b08658', roofC: '#836a45' }),
  barn: look({ low: 'plank', lowC: '#96704c', up: 'plank', upC: '#96704c', roofC: '#66503c' }),
  lamp: look({ upC: '#e0cfa8', roofC: '#b28a3e' }),
  // the oldest stones of the town, and its gates
  gate: look({ low: 'brindle', lowC: '#b3a698', up: 'plank', upC: '#9a8166', roof: 'slate', roofC: '#6e6154' }),
  wall: look({ low: 'brindle', lowC: '#a59a8e', stone: '#8f8577' }),
  // homes, street by street
  wellside: look({ roof: 'pantile', roofC: '#8d4a38' }),
  downwind: look({ low: 'plank', lowC: '#a5815a', upC: '#cfc4a0', roofC: '#655444' }),
  backs: look({ upC: '#d8c9a0', roofC: '#a07c42' }),
  nosebag: look({ upC: '#c9bfa8', roof: 'slate', roofC: '#7d7266' }),
  thatch: look({ low: 'plaster', lowC: '#d8c8a4', roof: 'thatch', roofC: '#b2945a' }),
  /** One house of the Backs, limed to a warm cream (ruling A3): this roof is used nowhere else. No grey in it, or the night turns it blue. */
  limewash: look({ upC: '#dccba0', roof: 'limewash', roofC: '#f6d690', beam: '#6b5a4c' }),
} satisfies Record<string, KitLook>;
export type LookName = keyof typeof LOOKS;

/** The wall tints of a street's homes: neighbours take the next one. */
const WALLS = ['#d8c49a', '#cfae94', '#dccfae', '#c9b48c', '#d9bd86', '#c8bda6'];
/** Look `name` for the house numbered `n` along its street: its own walls, the street's roof a shade lighter or darker. */
export function homeLook(name: LookName, n: number): KitLook {
  const l = LOOKS[name], v = 1 + ((n * 3) % 5 - 2) * 0.02, c = parseInt(l.roofC.slice(1), 16);
  const roofC = `#${[c >> 16, (c >> 8) & 255, c & 255].map((q) => Math.min(255, Math.round(q * v)).toString(16).padStart(2, '0')).join('')}`;
  return { ...l, roofC, upC: WALLS[n % WALLS.length], low: n % 3 === 1 && l.low === 'rubble' ? 'brick' : l.low, lowC: n % 3 === 1 && l.low === 'rubble' ? '#b98d78' : l.lowC };
}
