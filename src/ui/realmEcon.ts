// Realm › Economy charts and Realm › Chronicle feed, in the interface kit (docs/design/look2-ui.md B4). Kept out of
// ui.ts so it stays small. panels/guild.css is layout only.
import './panels/guild.css';
import { escapeHtml, fmtDuration } from '../core/util';
import { bindCells, emptyHtml, rowHtml, sectHtml } from './kit/kit';
import { MAT, MATERIALS } from '../data/items';
import { matIcon } from './maticon';
import { CLOSED_ECON, CLOSED_TALK } from '../data/realmclosed';
import type { Game } from '../game/game';
import { SNAP_EVERY, ensureHistory, moneySupply, priceSeries } from '../game/history';
import { ensureChronicle } from '../game/chronicle';
import { lineChart, sizeCharts, sparkline } from './charts';
import { coinHtml } from './text';

let selMat = '';
let ledgerOpen = false;
const short = (v: number) => (Math.abs(v) >= 1e6 ? `${Math.round(v / 1e5) / 10}m` : Math.abs(v) >= 1e4 ? `${Math.round(v / 1e3)}k` : Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10));

export function econHtml(g: Game, ledgerTable: string): string {
  // R2-live §8: a realm's page is told neither the snapshots nor the ledger
  if (g.sim.mirrored) return `<p class="dim">${CLOSED_ECON}</p>`;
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
      return rowHtml({
        pic: matIcon(m.id),
        name: escapeHtml(m.name),
        right: `<canvas class="ec-spark" data-spark="${m.id}"></canvas><span class="ec-nums"><span class="gold">${now}g</span><span class="${cls}">${ch >= 0 ? '+' : '−'}${Math.round(Math.abs(ch) * 100)}%</span><span class="ec-base dim fs-xs">base ${m.baseValue}g</span></span>`,
        press: true,
        data: { emat: m.id },
        state: m.id === selMat ? 'ec-on' : '',
      });
    })
    .join('');
  const span = h.snaps.length > 1 ? fmtDuration(h.snaps[h.snaps.length - 1].t - h.snaps[0].t) : '';
  const plate = (label: string, value: string) => `<div class="card ec-plate"><b>${value}</b><span class="k-n">${label}</span></div>`;
  const chart = (id: string, size: string) => `<canvas id="${id}" class="ec-chart ${size}"></canvas>`;
  return `<div class="ec-plates">${plate('Coin in circulation', `<span class="gold">${coinHtml(Math.round(moneySupply(g.s)))}</span>`)}${plate('Price index', `${last ? last.index.toFixed(2) : '—'}× base`)}${plate('Adventurers', String(g.s.agents.length + 1))}${plate('Open orders', String(g.s.market.orders.length))}${plate('Gear listings', String(g.s.market.listings.length))}</div>
    <div class="dim fs-xs">${h.snaps.length} counts${span ? ` over ${span}` : ''}: one every 10 minutes lately, sparser further back.</div>
    ${chart('ch-supply', 'ec-tall')}
    ${chart('ch-flow', 'ec-mid')}
    ${chart('ch-index', 'ec-low')}
    ${sectHtml('Material prices', traded.length)}<div class="dim fs-xs">click one for its chart</div>
    ${selMat ? chart('ch-mat', 'ec-tall') : ''}
    <div class="ec-prices">${rows || emptyHtml('📈', 'No trades recorded yet.')}</div>
    <details id="econ-ledger"${ledgerOpen ? ' open' : ''}><summary class="title">Gold created & destroyed (all time)</summary>${ledgerTable}</details>`;
}

export function bindEcon(el: HTMLElement, g: Game, rerender: () => void) {
  if (g.sim.mirrored) return;
  const h = ensureHistory(g.s);
  const snaps = h.snaps;
  const times = snaps.map((s) => s.t);
  const now = g.now;
  // older snapshots stand for an hour or 6 (history.ts thinSnaps): their flows shown per 10 minutes, like the recent ones
  const per10 = (v: number, i: number) => {
    const dt = i > 0 ? snaps[i].t - snaps[i - 1].t : snaps.length > 1 ? snaps[1].t - snaps[0].t : SNAP_EVERY;
    return (v * SNAP_EVERY) / Math.max(SNAP_EVERY, dt);
  };
  const cv = (id: string) => el.querySelector<HTMLCanvasElement>('#' + id);
  const sparks = el.querySelectorAll<HTMLCanvasElement>('[data-spark]');
  sizeCharts(el.querySelectorAll<HTMLCanvasElement>('.ec-chart'));
  sizeCharts(sparks, true);
  const s1 = cv('ch-supply');
  if (s1) lineChart(s1, [{ label: 'Gold', color: '#ecae2a', values: snaps.map((s) => s.supply) }], { times, now, yFmt: short, title: 'Money supply (gold)', even: true });
  const s2 = cv('ch-flow');
  if (s2)
    lineChart(
      s2,
      [
        { label: 'Created', color: '#9ccb6a', values: snaps.map((s, i) => per10(s.faucet, i)), bars: true },
        { label: 'Destroyed', color: '#ee5532', values: snaps.map((s, i) => per10(s.sink, i)), bars: true },
      ],
      { times, now, yFmt: short, title: 'Coin made and coin spent (per 10 min)', zero: true, even: true },
    );
  const s3 = cv('ch-index');
  if (s3) lineChart(s3, [{ label: 'Index', color: '#2fa394', values: snaps.map((s) => s.index) }], { times, now, yFmt: (v) => v.toFixed(2), title: 'Price index (median price ÷ base value)', ref: { v: 1, label: 'base' }, even: true });
  const s4 = cv('ch-mat');
  if (s4 && selMat) {
    const ser = priceSeries(h, selMat);
    const m = MAT[selMat];
    lineChart(s4, [{ label: m.name, color: m.color || '#ecae2a', values: ser.map((p) => p.v) }], { times: ser.map((p) => p.t), now, yFmt: short, title: `${m.name} — last trade price (gold)`, ref: { v: m.baseValue, label: `base ${m.baseValue}g` }, even: true });
  }
  const det = el.querySelector<HTMLDetailsElement>('#econ-ledger');
  if (det) det.ontoggle = () => (ledgerOpen = det.open);
  sparks.forEach((c) => sparkline(c, priceSeries(h, c.dataset.spark!).map((p) => p.v)));
  const list = el.querySelector<HTMLElement>('.ec-prices');
  if (list) bindCells(list);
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
  // R2-live: a realm's page promises no issue, and prints nothing of what is closed there
  const sighted = g.sim.mirrored;
  const told = (t: string) => !sighted || !CLOSED_TALK.test(t);
  if (!c.issues.length)
    return emptyHtml('📰', `The scribes of the Realm Chronicle are still gathering news.${sighted ? '' : ` The first issue goes to press ${c.nextAt > g.now ? `in about ${fmtDuration(c.nextAt - g.now)}` : 'soon'}.`}`);
  const next = c.nextAt > g.now ? `<div class="dim fs-xs gd-next">Next issue in about ${fmtDuration(c.nextAt - g.now)}.</div>` : '';
  return (
    next +
    c.issues
      .map(
        (iss, i) => `<div class="card chron${i === 0 ? ' latest' : ''}">
        <div class="gd-head dim fs-xs"><span>THE REALM CHRONICLE · No. ${iss.no}${iss.away ? ' · Special edition' : ''}</span><span class="spacer"></span><span>${fmtDuration(Math.max(0, g.now - iss.t))} ago · covers ${fmtDuration(Math.max(60, iss.t - iss.from))}</span></div>
        ${told(iss.headline) ? `<div class="title">${escapeHtml(iss.headline)}</div>` : ''}
        ${iss.stories.filter(told).map((s) => `<p class="fs-sm">${escapeHtml(s)}</p>`).join('')}
      </div>`,
      )
      .join('')
  );
}
