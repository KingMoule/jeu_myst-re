import { escapeHtml, fmtDuration, fmtGold } from '../core/util';
import { MAT, MATERIALS } from '../data/items';
import type { Game } from '../game/game';
import { ensureHistory, moneySupply, priceSeries } from '../game/history';
import { ensureChronicle } from '../game/chronicle';
import { lineChart, sparkline } from './charts';

/** Realm › Economy charts and Realm › Chronicle feed. Kept out of ui.ts so it stays small. */

let selMat = '';
let ledgerOpen = false;
const short = (v: number) => (Math.abs(v) >= 1e6 ? `${Math.round(v / 1e5) / 10}m` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1e3)}k` : Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10));

export function econHtml(g: Game, ledgerTable: string): string {
  const h = ensureHistory(g.s);
  const traded = MATERIALS.filter((m) => h.snaps.some((s) => s.prices[m.id] !== undefined));
  if (!traded.some((m) => m.id === selMat)) selMat = traded[0]?.id ?? '';
  const last = h.snaps[h.snaps.length - 1];
  const rows = traded
    .map((m) => {
      const ser = priceSeries(h, m.id);
      const first = ser[0]?.v ?? 0;
      const now = ser[ser.length - 1]?.v ?? 0;
      const ch = first > 0 ? (now - first) / first : 0;
      const cls = ch > 0.02 ? 'good' : ch < -0.02 ? 'bad' : 'dim';
      return `<tr class="econ-row${m.id === selMat ? ' me' : ''}" data-emat="${m.id}" style="cursor:pointer"><td>${m.icon} ${escapeHtml(m.name)}</td><td><canvas data-spark="${m.id}" style="width:90px;height:20px;display:block"></canvas></td><td class="gold" style="text-align:right">${now}g</td><td class="${cls}" style="text-align:right">${ch >= 0 ? '+' : '−'}${Math.round(Math.abs(ch) * 100)}%</td><td class="dim" style="text-align:right">base ${m.baseValue}g</td></tr>`;
    })
    .join('');
  const span = h.snaps.length > 1 ? fmtDuration(h.snaps[h.snaps.length - 1].t - h.snaps[0].t) : '';
  return `<p>Coin in circulation: <b class="gold">${fmtGold(Math.round(moneySupply(g.s)))}</b> · Price index: <b>${last ? last.index.toFixed(2) : '—'}</b>× base · Adventurers: <b>${g.s.agents.length + 1}</b> · Open orders: <b>${g.s.market.orders.length}</b> · Gear listings: <b>${g.s.market.listings.length}</b></p>
    <div class="dim" style="font-size:11px;margin-bottom:4px">${h.snaps.length} snapshots${span ? ` over ${span}` : ''}, one every 10 minutes.</div>
    <canvas id="ch-supply" style="width:100%;height:130px;display:block;margin-bottom:8px"></canvas>
    <canvas id="ch-flow" style="width:100%;height:120px;display:block;margin-bottom:8px"></canvas>
    <canvas id="ch-index" style="width:100%;height:100px;display:block;margin-bottom:8px"></canvas>
    <div class="title" style="margin:6px 0 4px">Material prices <span class="dim" style="font-size:11px">— click one for its chart</span></div>
    ${selMat ? `<canvas id="ch-mat" style="width:100%;height:130px;display:block;margin-bottom:6px"></canvas>` : ''}
    <table>${rows || '<tr><td class="dim">No trades recorded yet.</td></tr>'}</table>
    <details id="econ-ledger" style="margin-top:8px"${ledgerOpen ? ' open' : ''}><summary class="title" style="cursor:pointer">Gold created & destroyed (all time)</summary>${ledgerTable}</details>`;
}

export function bindEcon(el: HTMLElement, g: Game, rerender: () => void) {
  const h = ensureHistory(g.s);
  const snaps = h.snaps;
  const times = snaps.map((s) => s.t);
  const now = g.now;
  const cv = (id: string) => el.querySelector<HTMLCanvasElement>('#' + id);
  const s1 = cv('ch-supply');
  if (s1) lineChart(s1, [{ label: 'Gold', color: '#ffd75a', values: snaps.map((s) => s.supply) }], { times, now, yFmt: short, title: 'Money supply (gold)' });
  const s2 = cv('ch-flow');
  if (s2)
    lineChart(
      s2,
      [
        { label: 'Created', color: '#5dd36a', values: snaps.map((s) => s.faucet), bars: true },
        { label: 'Destroyed', color: '#e06a5a', values: snaps.map((s) => s.sink), bars: true },
      ],
      { times, now, yFmt: short, title: 'Faucets vs sinks (per 10 min)', zero: true },
    );
  const s3 = cv('ch-index');
  if (s3) lineChart(s3, [{ label: 'Index', color: '#5aa8ff', values: snaps.map((s) => s.index) }], { times, now, yFmt: (v) => v.toFixed(2), title: 'Price index (median price ÷ base value)', ref: { v: 1, label: 'base' } });
  const s4 = cv('ch-mat');
  if (s4 && selMat) {
    const ser = priceSeries(h, selMat);
    const m = MAT[selMat];
    lineChart(s4, [{ label: m.name, color: m.color || '#ffd75a', values: ser.map((p) => p.v) }], { times: ser.map((p) => p.t), now, yFmt: short, title: `${m.name} — last trade price (gold)`, ref: { v: m.baseValue, label: `base ${m.baseValue}g` } });
  }
  const det = el.querySelector<HTMLDetailsElement>('#econ-ledger');
  if (det) det.ontoggle = () => (ledgerOpen = det.open);
  el.querySelectorAll<HTMLCanvasElement>('[data-spark]').forEach((c) => sparkline(c, priceSeries(h, c.dataset.spark!).map((p) => p.v)));
  el.querySelectorAll<HTMLElement>('[data-emat]').forEach(
    (r) =>
      (r.onclick = () => {
        selMat = r.dataset.emat!;
        rerender();
      }),
  );
}

export function chronicleHtml(g: Game): string {
  const c = ensureChronicle(g.s);
  if (!c.issues.length)
    return `<p class="dim">The scribes of the Realm Chronicle are still gathering news. The first issue goes to press ${c.nextAt > g.now ? `in about ${fmtDuration(c.nextAt - g.now)}` : 'soon'}.</p>`;
  const next = c.nextAt > g.now ? `<div class="dim" style="font-size:11px;margin-bottom:6px">Next issue in about ${fmtDuration(c.nextAt - g.now)}.</div>` : '';
  return (
    next +
    c.issues
      .map(
        (iss, i) => `<div class="chron${i === 0 ? ' latest' : ''}" style="border:1px solid #6b5332;border-radius:4px;padding:8px 10px;margin-bottom:8px;background:rgba(0,0,0,${i === 0 ? 0.25 : 0.12})">
        <div class="dim" style="font-size:11px;display:flex;justify-content:space-between"><span>THE REALM CHRONICLE · No. ${iss.no}${iss.away ? ' · Special edition' : ''}</span><span>${fmtDuration(Math.max(0, g.now - iss.t))} ago · covers ${fmtDuration(Math.max(60, iss.t - iss.from))}</span></div>
        <div class="title" style="font-size:${i === 0 ? 18 : 15}px;margin:3px 0 5px">${escapeHtml(iss.headline)}</div>
        ${iss.stories.map((s) => `<div style="margin:2px 0;font-size:12px">${escapeHtml(s)}</div>`).join('')}
      </div>`,
      )
      .join('')
  );
}
