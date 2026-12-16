import { MAT, MATERIALS } from '../data/items';
import type { Game } from './game';
import type { GameState } from './state';
import { guildBankTotal } from './guilds';
import { lastPrice } from './market';
import { tickChronicle, noteTrade, chronicleAfterCatchUp } from './chronicle';

/** World seconds between two economy snapshots. */
export const SNAP_EVERY = 600;
/** Ring buffer size for economy snapshots. */
export const SNAP_CAP = 200;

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

export function moneySupply(s: GameState): number {
  let escrow = 0;
  for (const o of s.market.orders) if (o.side === 'buy') escrow += o.price * o.qty;
  const agents = s.agents.reduce((t, a) => t + fin(a.gold), 0);
  // the outpost factors' purses hold gold too (their float is a ledger `in`, their surplus a ledger `out`)
  let purses = 0;
  const ports = s.outpost?.ports;
  if (ports) for (const k in ports) purses += fin(ports[k].purse);
  return fin(s.player.gold) + agents + fin(escrow) + fin(s.market.mailbox?.gold ?? 0) + guildBankTotal(s) + purses;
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

export function takeSnapshot(s: GameState): EconSnap {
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
    supply: Math.round(moneySupply(s)),
    faucet: Math.max(0, Math.round(L.gin - h.lastIn)),
    sink: Math.max(0, Math.round(L.gout - h.lastOut)),
    index: Math.round(fin(index) * 1000) / 1000,
    prices,
  };
  h.lastIn = L.gin;
  h.lastOut = L.gout;
  h.snaps.push(snap);
  if (h.snaps.length > SNAP_CAP) h.snaps.splice(0, h.snaps.length - SNAP_CAP);
  return snap;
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
      takeSnapshot(s);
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
