// The fingerpost of a drawn town (docs/design/town/ui.md §1): a list of its services, each with "Show me", which sets the
// goal marker on that door until one gets there. The list is a pure model (tested) with its html; `Fingerpost` opens it
// and keeps the way (pageGoals.way: the page's alone, nothing is saved or sent).
import { CROFT_NAME } from '../data/homestead';
import { whenKiln } from '../data/kilnopen';
import { REALM2_HUBS } from '../data/realm2';
import type { TownPlan } from '../data/towns/types';
import { escapeHtml } from '../core/util';
import type { Game } from '../game/game';
import { pageGoals, type GoalTargetSpec, type Way } from '../game/goalmarker';
import { ownMarker } from '../game/quests';
import { insideTown, townOf } from '../game/realm/town';
import type { Station } from '../game/world';
import type { PlannedTown } from '../game/worldlike';
// (guide.ts's arrow, taken from here: that module would bring the realm's generation into the solo bundle)
import { arrowFor } from '../render/signposts';
import type { UI } from './ui';
import './fingerpost.css';
import { signs } from './kit/signs';

/** This near a door (tiles) one is there. */
export const NEAR = 2.6;
/** A way is forgotten this far outside the town's outline. */
export const LEAVE = 20;
/** The post's own reading card (data/towncards.ts). */
const POST_CARD = 'fingerpost';

/** The hub a list is of: where its middle stands, and what it offers. */
export interface FpHub {
  x: number;
  y: number;
  services: readonly string[];
}

export interface FpRow {
  /** The hub service (HubDef.services). */
  service: string;
  group: string;
  icon: string;
  name: string;
  /** Toward the door from where the list was opened ('' when no door is known). */
  arrow: string;
  street: string;
  /** What for ('Not open.' when closed). */
  what: string;
  /** Its station's id and tile; null: closed, the world has none there. */
  at: Way | null;
  goal: boolean;
  shown: boolean;
  here: boolean;
}

/** service, icon, name while closed, what for, street (of what has no plot to give one). */
type Known = readonly [service: string, icon: string, name: string, what: string, street?: string];

// (the order is fixed, for the hand to learn: never by distance)
const GROUPS: readonly (readonly [string, readonly Known[]])[] = [
  ['Every day', [
    ['market', '⚖', 'Trading Post', 'sell and buy with the realm'],
    ['bank', '🔒', 'Vault', "store what bags can't hold"],
    ['vendor', '🧺', 'General Goods', 'sell, repair, basics'],
    ['board', '📜', 'Contract Board', 'work for coin and favour', 'Well Square'],
  ]],
  ['To make things', [
    ['forge', '🔨', 'Forge', 'smelt ore, forge arms'],
    ['workbench', '🏹', 'Workbench', 'planks, bows, shields'],
    ['hearth', '🍳', 'Hearth', 'cook your catch'],
    ['alembic', '⚗', 'Alembic', 'brew draughts'],
    ['runestone', '✨', 'Runestone Circle', 'break and better gear', 'North Street'],
    ['tannery', '🧵', 'Tannery', 'leather and packs'],
    ['lodge', '🧿', 'Trophy Lodge', 'carve talismans'],
    ['mason_yard', '🧱', "Mason's Yard", 'dress stone, raise works'],
    ...whenKiln<Known>([['kiln', '🏺', 'Kiln', 'fire clay into ware']]),
  ]],
  ['And the rest', [
    ['field', '🌱', 'Tilled Field', 'sow and reap', 'Slack Lane'],
    ['guild_hall', '🛡', 'Guild Hall', "the realm's guilds"],
    ['ledger', '🏆', 'Realm Ledger', 'who leads in what', 'Well Square'],
    ['croft', '🏡', CROFT_NAME, 'a plot of your own', 'Past Croft Gate'],
  ]],
];

/** A street's name as it is written on a sign: every word with its capital. */
export const streetName = (s: string) => s.replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase());
const away = (at: { x: number; y: number }, p: { x: number; y: number }) => Math.hypot(at.x + 0.5 - p.x, at.y + 0.5 - p.y);

/** The list: every service of the town's plan (and the hub's croft), in the fixed order. No plan: nothing. */
export function fingerpostRows(
  plan: TownPlan | null | undefined,
  hub: FpHub,
  stations: readonly Station[],
  player: { x: number; y: number },
  marker: GoalTargetSpec | null | undefined,
  way: Way | null,
): FpRow[] {
  if (!plan) return [];
  const planned = new Map<string, { street?: string; door: readonly [number, number] | null }>();
  for (const p of plan.plots) if (p.service) planned.set(p.service, { street: p.street, door: p.door });
  for (const p of plan.props) if (p.service) planned.set(p.service, { door: p.stand ?? null });
  const rows: FpRow[] = [];
  const add = (group: string, [service, icon, fallback, what, ownStreet]: Known) => {
    const spot = planned.get(service);
    const croft = service === 'croft';
    if (!spot && !(croft && hub.services.includes(service))) return;
    const door = spot?.door ? { x: hub.x + spot.door[0], y: hub.y + spot.door[1] } : null;
    // (the croft is no plot of the plan's: its station goes by its id)
    const st = stations.find((s) => (croft ? s.id === 'homestead' : !!door && s.x === door.x && s.y === door.y));
    const to = st ?? door;
    const at = st ? { station: st.id, x: st.x, y: st.y } : null;
    const here = !!at && away(at, player) <= NEAR;
    rows.push({
      service,
      group,
      icon,
      name: st?.name ?? fallback,
      arrow: to && !here ? arrowFor(to.x + 0.5 - player.x, to.y + 0.5 - player.y) : '',
      street: streetName(spot?.street ?? ownStreet ?? ''),
      what: at ? what : 'Not open.',
      at,
      goal: !!at && !!marker && 'station' in marker && marker.station === at.station,
      shown: !!at && !!way && way.x === at.x && way.y === at.y,
      here,
    });
  };
  const known = new Set<string>();
  for (const [group, list] of GROUPS)
    for (const k of list) {
      known.add(k[0]);
      add(group, k);
    }
  // a service the table does not know goes last, with no word on what it is for
  for (const service of planned.keys()) if (!known.has(service)) add(GROUPS[GROUPS.length - 1][0], [service, '📍', streetName(service.replace(/_/g, ' ')), '']);
  return rows;
}

/** Does a row have a button to press? */
const pressable = (r: FpRow) => !!r.at && !r.here;

/** The row whose button the keyboard starts on: the goal's, else the one being shown, else the first open one (-1: none). */
export function fpFirst(rows: readonly FpRow[]): number {
  for (const want of [(r: FpRow) => r.goal, (r: FpRow) => r.shown, () => true]) {
    const i = rows.findIndex((r) => pressable(r) && want(r));
    if (i >= 0) return i;
  }
  return -1;
}

/** Where a key takes the focus among `n` buttons from the `i`th (-1: none): no wrapping. Null: not a key of the list. */
export function fpStep(key: string, i: number, n: number): number | null {
  if (!n) return null;
  if (key === 'ArrowDown') return Math.min(n - 1, i + 1);
  if (key === 'ArrowUp') return Math.max(0, i - 1);
  if (key === 'Home') return 0;
  return key === 'End' ? n - 1 : null;
}

function rowHtml(r: FpRow, i: number): string {
  const line = [[r.arrow, r.street].filter(Boolean).join(' '), r.what].filter(Boolean).join(' · ');
  const name = escapeHtml(r.name);
  const end = !r.at
    ? ''
    : r.here
      ? '<span class="fp-here fs-xs gold">You are here</span>'
      : `<button${r.shown ? ' class="primary"' : ''} data-show aria-label="${r.shown ? 'Stop' : 'Show me'}: ${name}">${r.shown ? 'Stop' : 'Show me'}</button>`;
  return `<div class="recipe${r.at ? '' : ' locked'}${r.goal ? ' nd-reserved' : ''}" data-row="${i}"><span class="ic">${r.icon}</span><div class="fp-main"><div>${name}${r.goal ? '<span class="fp-goal">Your goal leads here</span>' : ''}</div><div class="fs-xs ${r.shown ? 'gold' : 'dim'}">${escapeHtml(line)}</div></div>${end}</div>`;
}

/** `read`: the button to what is carved on the post itself (towncard.ts), when there is something. */
export function fingerpostHtml(town: string, rows: readonly FpRow[], read = ''): string {
  const list = rows.map((r, i) => (r.group === rows[i - 1]?.group ? '' : `<div class="title sect">${r.group}</div>`) + rowHtml(r, i)).join('');
  return `<h2 class="title">${escapeHtml(town)}<span class="sub">Where everything is</span><button class="x" data-close aria-label="Close">✕</button></h2>
    <div class="fp-list">${list || '<p class="dim">The arms are bare. Nobody trades here.</p>'}</div>${read && `<div class="fp-foot"><button data-read>${escapeHtml(read)}</button></div>`}`;
}

/** Is a way done with? One is at the door, or far outside the town (`inTown20`: within LEAVE tiles of its outline). */
export function wayOver(way: Way, player: { x: number; y: number }, inTown20: boolean): boolean {
  return !inTown20 || away(way, player) <= NEAR;
}

/** The drawn town round a point, within `margin` tiles of its outline. */
export function townAt(towns: readonly PlannedTown[] | undefined, x: number, y: number, margin = 0): PlannedTown | null {
  return towns?.find((t) => insideTown(townOf(t.plan.hub)!, x - t.x - 0.5, y - t.y - 0.5, margin)) ?? null;
}

/** The town whose post a point of the world is on: from half a tile round its tile, and higher up for the arms. */
export function postAt(towns: readonly PlannedTown[] | undefined, wx: number, wy: number): PlannedTown | null {
  return (
    towns?.find((t) =>
      t.plan.props.some((p) => {
        if (p.kind !== 'fingerpost') return false;
        const x = t.x + p.rect[0];
        const y = t.y + p.rect[1];
        return wx >= x - 0.5 && wx <= x + 1.5 && wy >= y - 1.5 && wy <= y + 1;
      }),
    ) ?? null
  );
}

export class Fingerpost {
  constructor(
    private ui: UI,
    private g: Game,
  ) {
    // the way ends when its station's window opens, and with a fall
    g.on('station', (st: Station | null) => {
      const way = pageGoals.way;
      if (st && way && st.x === way.x && st.y === way.y) this.stop();
    });
    g.on('death', () => this.stop());
  }

  /** A click or tap on the world: true when it was on a post (its list opens, wherever one stands). */
  tap(wx: number, wy: number): boolean {
    const t = this.g.delve ? null : postAt(this.g.world.towns, wx, wy);
    if (t) this.open(t);
    return !!t;
  }

  /** The town the player is in. */
  private here(): PlannedTown | null {
    return this.g.delve ? null : townAt(this.g.world.towns, this.g.p.x, this.g.p.y);
  }

  /** The F key. The solo game has no fingerpost: nothing there. */
  key() {
    if (!this.g.chunked) return;
    const t = this.here();
    if (t) this.open(t);
    else this.ui.toast('The fingerpost only knows the town.');
  }

  /** The touch button. */
  places() {
    const t = this.here();
    if (t) this.open(t);
  }

  show(row: FpRow) {
    if (!row.at) return;
    pageGoals.look = null; // (one arrow)
    pageGoals.way = { ...row.at };
    this.ui.toast(`${row.name}: follow the gold arrow.`);
  }

  stop() {
    pageGoals.way = null;
  }

  /** Four times a second (ui.update): the way's end, and the touch button only in town. */
  update() {
    const g = this.g;
    const way = pageGoals.way;
    if (way && (g.delve || wayOver(way, g.p, !!townAt(g.world.towns, g.p.x, g.p.y, LEAVE)))) this.stop();
    const b = this.ui.root.querySelector<HTMLElement>('#btn-places');
    if (b) b.style.display = this.here() ? '' : 'none';
  }

  private open(t: PlannedTown) {
    if (document.querySelector('.modal-back')) return;
    this.ui.learnt('places');
    const g = this.g;
    const hub = REALM2_HUBS.find((h) => h.id === t.plan.hub)!;
    const rows = fingerpostRows(t.plan, { x: t.x, y: t.y, services: hub.services }, g.world.stations, g.p, ownMarker(g)?.spec, pageGoals.way);
    this.ui.openStation(null);
    const { reads } = this.ui;
    reads?.close();
    this.ui.hideTip();
    this.ui.modal(fingerpostHtml(hub.name, rows, reads?.has(POST_CARD) ? reads.act(POST_CARD) : ''), (m, close) => this.bind(m, hub.name, rows, close));
  }

  private bind(m: HTMLElement, town: string, rows: FpRow[], close: () => void) {
    m.classList.add('fingerpost');
    m.setAttribute('aria-label', `${town}: where everything is`);
    m.querySelector<HTMLButtonElement>('[data-close]')!.onclick = close;
    const read = m.querySelector<HTMLButtonElement>('[data-read]');
    if (read) read.onclick = () => (close(), this.ui.reads?.open(POST_CARD));
    const list = m.querySelector<HTMLElement>('.fp-list')!;
    const rowEl = (i: number) => list.querySelector<HTMLElement>(`[data-row="${i}"]`);
    // the whole row is the target (a button's press comes up to it too)
    list.onclick = (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
      if (!el) return;
      const i = +el.dataset.row!;
      const row = rows[i];
      if (!pressable(row)) return;
      if (!row.shown) {
        close();
        return this.show(row);
      }
      this.stop();
      row.shown = false;
      el.outerHTML = signs(rowHtml(row, i));
      rowEl(i)!.querySelector('button')!.focus();
    };
    // (the game's own keys sleep under a dialog: the list reads its own)
    m.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        if (!e.repeat) close();
        return;
      }
      const buttons = [...list.querySelectorAll<HTMLButtonElement>('button[data-show]')];
      const next = fpStep(e.key, buttons.indexOf(document.activeElement as HTMLButtonElement), buttons.length);
      if (next === null) return;
      e.preventDefault();
      buttons[next].focus();
    });
    rowEl(fpFirst(rows))?.querySelector('button')!.focus({ preventScroll: true });
    const goal = rows.findIndex((r) => r.goal);
    rowEl(goal >= 0 ? goal : fpFirst(rows))?.scrollIntoView({ block: 'nearest' });
  }
}
