// Rate limits (docs/design/server-s1.md "Errors, limits and rate limiting"): token buckets in memory, on the server's
// (injectable) clock. A bucket holds up to `burst` tokens and refills `perS` tokens a second; a request takes one.

export interface Rule {
  perS: number;
  burst: number;
}

export const RULES = {
  /** Every API call of one player (after auth), or of one address (routes without auth). */
  api: { perS: 5, burst: 20 },
  /** Failed key checks per address: 10 a minute. A valid key never spends these. */
  authFail: { perS: 10 / 60, burst: 10 },
  /** The admin API (local only). */
  admin: { perS: 2, burst: 5 },
  /** The whole public server, every request (then 503). */
  global: { perS: 200, burst: 400 },
  /** `PUT /api/save` per player: one write every 10 s (burst 2: a tab hidden right after a timed save). */
  save: { perS: 1 / 10, burst: 2 },
  /** `POST /api/report` per player: 6 an hour. */
  report: { perS: 6 / 3600, burst: 6 },
  /** `POST /api/report` from everyone together: 50 a day. */
  reportsAll: { perS: 50 / 86400, burst: 50 },
  /** S2.2: a realm socket's intents (`/ws`): 20 a second, burst 40; beyond, they are dropped and counted. */
  intents: { perS: 20, burst: 40 },
  /** S2.2: a realm socket's `resync` (a whole snapshot each): one a second, burst 3. */
  resync: { perS: 1, burst: 3 },
  /** S2.2: a realm socket's `ping`: 2 a second, burst 5. */
  wsPing: { perS: 2, burst: 5 },
  /** L2: a player's chat lines: one every 2 s, four at once; beyond, the page says "Slow down". */
  chat: { perS: 1 / 2, burst: 4 },
} satisfies Record<string, Rule>;

/** Body caps (bytes): checked on Content-Length and again while reading. */
export const BODY_LIMIT = 64 * 1024;
/** `PUT /api/save`: a packed save is well under 2 MB today. */
export const SAVE_BODY_LIMIT = 4 * 1024 * 1024;
/** `POST /api/report`: the encoded play data. */
export const REPORT_BODY_LIMIT = 512 * 1024;

export interface Take {
  ok: boolean;
  /** Whole seconds until one token is back (0 when ok). */
  retryInS: number;
}

/** Idle buckets are refilled anyway: they are dropped past this many entries. */
const SWEEP_AT = 10_000;

export class Buckets {
  private b = new Map<string, { tokens: number; at: number }>();
  constructor(private now: () => number) {}

  take(key: string, rule: Rule, cost = 1): Take {
    const t = this.now();
    let e = this.b.get(key);
    if (!e) {
      if (this.b.size >= SWEEP_AT) this.sweep(t);
      e = { tokens: rule.burst, at: t };
      this.b.set(key, e);
    } else {
      e.tokens = Math.min(rule.burst, e.tokens + (Math.max(0, t - e.at) / 1000) * rule.perS);
      e.at = t;
    }
    if (e.tokens >= cost) {
      e.tokens -= cost;
      return { ok: true, retryInS: 0 };
    }
    return { ok: false, retryInS: Math.max(1, Math.ceil((cost - e.tokens) / rule.perS)) };
  }

  get size() {
    return this.b.size;
  }

  /** Drops buckets untouched for 10 minutes (every rule refills fully within that). */
  private sweep(t: number) {
    for (const [k, e] of this.b) if (t - e.at > 600_000) this.b.delete(k);
  }
}
