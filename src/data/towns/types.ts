// The plan of a town, drawn by hand (docs/design/town/layout.md §3). Pure data shapes: no DOM, no logic. The generator
// reads the grid (`rows`) for what is walked on and what blocks; the renderer reads the same grid for the exact surface
// and `streets` for the curves; residents, arrows and signs read the named spots.
// Every offset is in tiles from the hub's middle, x to the east, y to the south. Ids here are content ids once a town is
// released: add, never rename.

/** What a tile of the town is laid with. `own`: the land's own ground, untouched. Append only. */
export type Ground =
  | 'own' | 'grass' | 'yard' | 'earth' | 'gravel' | 'cobble' | 'sett' | 'steps' | 'bed' | 'gutter' | 'plank' | 'water';
/** What closes a town. It blocks the way. */
export type Edge = 'wall' | 'hedge' | 'stakes' | 'bank' | 'drystone';
/** The kit's building types (docs/design/town/kit.md §1). */
export type BuildType =
  | 'cottage' | 'row' | 'house' | 'hall' | 'inn' | 'market' | 'forge' | 'shed' | 'barn' | 'loft' | 'tower' | 'gatehouse';

export type XY = readonly [x: number, y: number];
export type Rect = readonly [x: number, y: number, w: number, h: number];

export interface TownPlan {
  /** HubDef.id. HubDef.size is not the plan's: it says where the hub is placed, and stays. */
  hub: string;
  /** The offset of the grid's first character. */
  origin: XY;
  /** The grid, one character a tile, rows of one length, 128 x 128 at most. */
  rows: readonly string[];
  /** What a character is. A plot's character is its `key`; `*` is a solid prop. */
  legend: Readonly<Record<string, Ground | { readonly edge: Edge }>>;
  /** The closed line of the town's edge: safe ground, wild content and the roads are measured from it. */
  outline: readonly XY[];
  /** Safe ground: this many tiles outside the outline, and the hub's whole square too when `square` is set. */
  safe: { readonly outline: number; readonly square?: true };
  /** Where a newcomer stands first, and where the town gathers when it is attacked. */
  arrive: XY;
  muster: XY;
  plots: readonly Plot[];
  props: readonly Prop[];
  gates: readonly Gate[];
  streets: readonly Street[];
  /** One entry a resident's seat (docs/design/town/people.md). */
  seats: Readonly<Record<string, Seat>>;
  /** Named spots in the open where people meet, wait or are sent. */
  meet: Readonly<Record<string, XY>>;
  /** Lamps that burn at night. */
  lamps: readonly XY[];
  /** Gathering nodes that always stand outside a gate, whatever the seed's woods hold. A fishing spot is laid on water
   *  with a bank beside it, the others on open land; one whose ground does not suit it on a seed is left out. */
  starters: readonly Starter[];
  /** A terrace per tile, for the view only (raised ground). No town has one yet. */
  levels?: { readonly rows: readonly string[]; readonly h: Readonly<Record<string, number>> };
}

/** A building and the ground it stands on. Yard tiles belong to the nearest plot (the first in the list on a tie). */
export interface Plot {
  id: string;
  /** Its character in the grid. */
  key: string;
  rect: Rect;
  storeys: 1 | 1.5 | 2 | 3;
  type: BuildType;
  /** The tile one steps on to use it: under the middle of its south wall. Null: nobody goes in. */
  door: XY | null;
  quarter: string;
  street?: string;
  /** The hub service (HubDef.services) it houses. */
  service?: string;
  /** A look of the kit's (src/data/towns/looks.ts, to come). Without one the building draws its own from its seed. */
  look?: string;
  on?: 'ground' | 'stilts';
}

export interface Prop {
  id: string;
  kind: string;
  rect: Rect;
  /** Blocks the way. A tilled field does not. */
  solid: boolean;
  service?: string;
  /** Where one stands to use it. */
  stand?: XY;
}

export interface Gate {
  id: string;
  name: string;
  /** The middle of the opening, and its width in tiles. */
  at: XY;
  width: number;
  /** The point outside where a road joins. */
  out: XY;
  /** Walled up: a gate by name only. */
  shut?: true;
}

/** A street's middle line and its width in tiles (a tile is in it when it lies within half the width of the line). */
export interface Street {
  name: string;
  line: readonly XY[];
  width: number;
}

/** Where a resident is. Several spots are a round, in order. */
export interface Seat {
  /** Key of the plot they live in. */
  home: string;
  work: readonly XY[];
  rain: XY;
  dusk: readonly XY[];
  /** Absent: indoors at home. */
  night?: XY;
}

export interface Starter {
  /** A node id (src/data/items.ts NODE_DEF). */
  node: string;
  at: XY;
  gate: string;
}
