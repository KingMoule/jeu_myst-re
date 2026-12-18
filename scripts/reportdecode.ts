// Decoding the `HMR1:` blocks of player reports (scripts/report.ts), apart from the script so tests can use it.
// Two kinds: a game's play data (src/game/telemetry.ts buildReport; filed by the player on GitHub or by the home
// server, the player's words then inside as `note`) and a home server error (server/reports.ts, `app:
// 'hollowmarch-server'`). A long block filed by the server continues in the issue's comments: decode the body and
// the comments joined with newlines.
import { gunzipSync } from 'zlib';

export function decodeBlock(text: string): unknown | null {
  const m = /HMR([01]):\s*([A-Za-z0-9+/=\s]+)/.exec(text);
  if (!m) return null;
  const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  return JSON.parse((m[1] === '1' ? gunzipSync(buf) : buf).toString('utf8'));
}

export interface ServerReport {
  app: 'hollowmarch-server';
  kind: 'server-report';
  v: string;
  stack: string;
  count: number;
  firstAt: number;
  lastAt: number;
}

export const isServerReport = (r: unknown): r is ServerReport => !!r && typeof r === 'object' && (r as { app?: unknown }).app === 'hollowmarch-server';

/** A server error, for reading. */
export function describeServerReport(r: ServerReport): string {
  const at = (t: number) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
  return `Server error v${r.v}, ${r.count}x between ${at(r.firstAt)} and ${at(r.lastAt)} UTC\n${r.stack}`;
}
