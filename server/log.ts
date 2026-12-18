// The server's log (docs/design/server-s1.md "Status and logs"): one line per start, stop, backup, warning or error,
// to stdout and to `<dataDir>/logs/server.log`, rotated by size (`logMaxMB`) into `server.1.log` .. `server.<keep-1>.log`.
//
// Log lines carry numbers, paths and generic words only, never game data (the owner may read them). As a second line
// of defence, anything shaped like a key is masked, line breaks are flattened and long lines are cut.
import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface LogOptions {
  /** The folder of the log files (`<dataDir>/logs`). */
  dir: string;
  /** Size of one file before it rotates. */
  maxBytes: number;
  /** Files kept, the current one included (at least 1). */
  keep: number;
  /** The file's base name: `server` (`server.log`, `server.1.log`...); the supervisor writes `supervisor`. */
  name?: string;
  /** Where lines also go (stdout by default; tests pass a collector). */
  echo?: (line: string) => void;
  now?: () => number;
}

export interface Logger {
  /** The current file. */
  readonly file: string;
  line(text: string): void;
}

/** Longest line written (anything longer is cut): a log line is a sentence, never a payload. */
export const MAX_LINE = 400;

/** Masks key-shaped tokens (admin `hma_`, player `hm1_` and any later `hm?_` prefix) and long opaque tokens. */
export function scrub(text: string): string {
  let t = String(text).replace(/[\r\n\t]+/g, ' ');
  t = t.replace(/\bhm[a-z0-9]_[A-Za-z0-9_-]{8,}/g, 'hm*_[key]');
  t = t.replace(/[A-Za-z0-9_-]{40,}/g, '[token]');
  return t.length > MAX_LINE ? t.slice(0, MAX_LINE) + '...' : t;
}

export const logFile = (dir: string, i = 0, name = 'server') => join(dir, i === 0 ? `${name}.log` : `${name}.${i}.log`);

export function openLog(o: LogOptions): Logger {
  const now = o.now ?? Date.now;
  const echo = o.echo ?? ((l: string) => console.log(`[hm-server] ${l}`));
  const keep = Math.max(1, Math.floor(o.keep));
  const name = o.name ?? 'server';
  const file = logFile(o.dir, 0, name);
  let size = 0;
  let fileOk = true;
  try {
    mkdirSync(o.dir, { recursive: true });
    size = statSync(file, { throwIfNoEntry: false })?.size ?? 0;
  } catch {
    fileOk = false; // the log file is a convenience: stdout still has every line
  }

  /** server.log -> server.1.log -> ... ; the oldest beyond `keep` is dropped. */
  function rotate() {
    try {
      rmSync(logFile(o.dir, keep - 1, name), { force: true });
      for (let i = keep - 2; i >= 0; i--) {
        const from = logFile(o.dir, i, name);
        if (statSync(from, { throwIfNoEntry: false })) renameSync(from, logFile(o.dir, i + 1, name));
      }
      if (keep === 1) rmSync(file, { force: true });
    } catch {
      // a viewer may hold a file on Windows: keep appending, try again after another maxBytes
    }
    size = statSync(file, { throwIfNoEntry: false })?.size ?? 0;
    if (size >= o.maxBytes) size = 0;
  }

  return {
    file,
    line(text: string) {
      const stamped = `${new Date(now()).toISOString()} ${scrub(text)}`;
      echo(stamped);
      if (!fileOk) return;
      const bytes = Buffer.byteLength(stamped) + 1;
      if (size > 0 && size + bytes > o.maxBytes) rotate();
      try {
        // synchronous on purpose: lines are rare, stay in order, and survive an exit right after an error
        appendFileSync(file, stamped + '\n');
        size += bytes;
      } catch {
        // disk full or folder gone: stdout keeps the line
      }
    },
  };
}
