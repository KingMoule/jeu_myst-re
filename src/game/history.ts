import { MAT, MATERIALS } from '../data/items';
import { charOf } from './actor';
import type { Game } from './game';
import type { GameState } from './state';
import { guildBankTotal } from './guilds';
import { lastPrice } from './market';
import { tickChronicle, noteTrade, chronicleAfterCatchUp } from './chronicle';

/** World seconds between two economy snapshots. */
export const SNAP_EVERY = 600;
/**
 * The save's diet: snapshots of the last SNAP_FULL seconds all stay (every 10 minutes). Older ones thin out, one an
 * hour, then past SNAP_HOURLY one every 6 hours, SNAP_CAP in all (about a week of charts). Gameplay readers only look
 * at full-detail ones: the chronicle reads back to its last issue (at most ISSUE_EVERY, 2 hours, ago) and the camp
 * tales the last four. A snapshot that gives way hands its faucet and sink to the next one of its tier, so the flows of
 * the ones kept still add up to the ledger.
 */
export const SNAP_FULL = 6 * 3600;
export const SNAP_HOURLY = 48 * 3600;
export const SNAP_CAP = 100;

export interface EconSnap {
  t: number;
  /** Gold held by the player + adventurers + buy-order escrow + undelivered mailbox gold. */
  supply: number;
  /** Gold created / destroyed since the previous snapshot. */
  faucet: number;
  sink: number;
  /** Median of (last trade price / base value) over materials that have traded. 1 = at base value. */
  index: number;
  /** Last trade price per material (only materials that have traded). */
  prices: Record<string, number>;
}

export interface EconHistory {
  snaps: EconSnap[];
  nextAt: number;
  /** Ledger totals at the previous snapshot (to compute per-interval flows). */
  lastIn: number;
  lastOut: number;
}

export function newHistory(): EconHistory {
  return { snaps: [], nextAt: 0, lastIn: 0, lastOut: 0 };
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const fin = (v: number) => (Number.isFinite(v) ? v : 0);

/** Every coin in the realm. With `g`, the purses and mailboxes of all the players in the game (not only `s.player`'s). */
export function moneySupply(s: GameState, g?: Game): number {
  let escrow = 0;
  for (const o of s.market.orders) if (o.side === 'buy') escrow += o.price * o.qty;
  const agents = s.agents.reduce((t, a) => t + fin(a.gold), 0);
  // the outpost factors' purses hold gold too (their float is a ledger `in`, their surplus a ledger `out`)
  let purses = 0;
  const ports = s.outpost?.ports;
  if (ports) for (const k in ports) purses += fin(ports[k].purse);
  let gold = g ? 0 : fin(s.player.gold);
  let mail = fin(s.market.mailbox?.gold ?? 0);
  if (g)
    for (const a of g.roster) {
      gold += fin(charOf(g, a).gold);
      if (a.mine !== s) mail += fin(a.mine.mailbox?.gold ?? 0);
    }
  // S3.4a: what the realm holds for absent players
  const away = s.market.away;
  if (away) for (const ref in away) mail += fin(away[ref]?.gold ?? 0);
  // the fees of the parcels on their way (parcels.ts): out of the sender's purse, in nobody's yet
  let fees = 0;
  for (const p of s.town?.parcels ?? []) fees += fin(p.gold);
  return gold + agents + fin(escrow) + mail + guildBankTotal(s) + purses + fees;
}

export function ledgerTotals(s: GameState): { gin: number; gout: number } {
  const sum = (o: Record<string, number>) => Object.values(o).reduce((t, v) => t + fin(v), 0);
  return { gin: sum(s.ledger.goldIn), gout: sum(s.ledger.goldOut) + fin(s.market.taxCollected) };
}

/** Make sure the saved history is well-formed (old saves, hand-edited saves). */
export function ensureHistory(s: GameState): EconHistory {
  const h = (s.history ??= newHistory());
  if (!Array.isArray(h.snaps)) h.snaps = [];
  if (!Number.isFinite(h.nextAt)) h.nextAt = 0;
  if (!Number.isFinite(h.lastIn) || !Number.isFinite(h.lastOut) || (h.lastIn === 0 && h.lastOut === 0 && !h.snaps.length)) {
    const L = ledgerTotals(s);
    h.lastIn = L.gin;
    h.lastOut = L.gout;
  }
  return h;
}

export function takeSnapshot(s: GameState, g?: Game): EconSnap {
  const h = ensureHistory(s);
  const L = ledgerTotals(s);
  const prices: Record<string, number> = {};
  const ratios: number[] = [];
  for (const m of MATERIALS) {
    if (!s.market.history[m.id]?.length) continue;
    const p = lastPrice(s.market, m.id);
    if (!(p > 0) || !Number.isFinite(p)) continue;
    prices[m.id] = r1(p);
    ratios.push(p / m.baseValue);
  }
  ratios.sort((a, b) => a - b);
  const index = ratios.length ? (ratios.length % 2 ? ratios[(ratios.length - 1) / 2] : (ratios[ratios.length / 2 - 1] + ratios[ratios.length / 2]) / 2) : 1;
  const snap: EconSnap = {
    t: Math.round(s.time),
    supply: Math.round(moneySupply(s, g)),
    faucet: Math.max(0, Math.round(L.gin - h.lastIn)),
    sink: Math.max(0, Math.round(L.gout - h.lastOut)),
    index: Math.round(fin(index) * 1000) / 1000,
    prices,
  };
  h.lastIn = L.gin;
  h.lastOut = L.gout;
  h.snaps.push(snap);
  thinSnaps(h);
  return snap;
}

/** The span a snapshot of time `t` shares with its neighbours once the newest is `newest` (0: kept as it is). */
const snapSpan = (t: number, newest: number) => (newest - t <= SNAP_FULL ? 0 : newest - t <= SNAP_HOURLY ? 3600 : 6 * 3600);

/**
 * Thin the snapshots (see SNAP_FULL): of consecutive ones in the same tier and the same hour (6 hours), only the last
 * stays, with the faucets and sinks of those before it. Then at most SNAP_CAP, the oldest out. Idempotent; also cleans
 * an older save's 200 ten-minute snapshots on load. Snapshots stay in time order.
 */
export function thinSnaps(h: EconHistory) {
  const snaps = h.snaps;
  if (!snaps.length) return;
  const newest = snaps[snaps.length - 1].t;
  // nothing to merge while the oldest is still full detail (the common case: one look)
  if (snapSpan(snaps[0].t, newest) || snaps.length > SNAP_CAP) {
    const out: EconSnap[] = [];
    for (let i = 0; i < snaps.length; i++) {
      const sn = snaps[i];
      const nx = snaps[i + 1];
      const w = snapSpan(sn.t, newest);
      if (nx && w && snapSpan(nx.t, newest) === w && Math.floor(sn.t / w) === Math.floor(nx.t / w)) {
        nx.faucet += sn.faucet;
        nx.sink += sn.sink;
        continue;
      }
      out.push(sn);
    }
    if (out.length > SNAP_CAP) out.splice(0, out.length - SNAP_CAP);
    if (out.length !== snaps.length) {
      // in place: a reader may hold the array
      snaps.length = 0;
      for (const sn of out) snaps.push(sn);
    }
  }
}

/** Price of a material in the snapshot closest to (at or after) time t, if it traded. */
export function priceAt(h: EconHistory, mat: string, t: number): number | undefined {
  for (const sn of h.snaps) if (sn.t >= t && sn.prices[mat] !== undefined) return sn.prices[mat];
  return undefined;
}

/** Per-material price series from the snapshots (gaps carried forward). */
export function priceSeries(h: EconHistory, mat: string): { t: number; v: number }[] {
  const out: { t: number; v: number }[] = [];
  for (const sn of h.snaps) {
    const p = sn.prices[mat];
    if (p !== undefined) out.push({ t: sn.t, v: p });
    else if (out.length) out.push({ t: sn.t, v: out[out.length - 1].v });
  }
  return out;
}

export const matName = (id: string) => MAT[id]?.name ?? id;

/**
 * Economy history + chronicle driver. Created by Game; ticked from Game.update and Sim.catchUp.
 * Owns no gameplay: it only observes the state (and the trade callback for the chronicle).
 */
export class History {
  private catchingUp = 0;
  constructor(private g: Game) {
    ensureHistory(g.s);
    const st = g.settlement;
    const prev = st.onTrade;
    st.onTrade = (mat, p, q, buyer, seller) => {
      prev?.(mat, p, q, buyer, seller);
      noteTrade(this.g, mat, p, q, buyer, seller);
    };
  }

  /** Cheap per-tick check: snapshot and print chronicle issues when due. */
  tick(quiet = false) {
    const s = this.g.s;
    const h = s.history ?? ensureHistory(s);
    if (s.time >= h.nextAt) {
      takeSnapshot(s, this.g);
      h.nextAt = s.time + SNAP_EVERY;
    }
    tickChronicle(this.g, quiet || this.catchingUp > 0);
  }

  beginCatchUp() {
    this.catchingUp++;
  }
  endCatchUp(seconds: number) {
    this.catchingUp = Math.max(0, this.catchingUp - 1);
    chronicleAfterCatchUp(this.g, seconds);
  }
}
