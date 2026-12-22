// Identity (docs/design/server-s1.md "Identity"): the admin key, the players index, invites, revoke and rekey.
// Player keys exist only in invite links (`#k=` fragments) and in the players' browsers: the server keeps
// `sha256(key)`, so a leaked data folder or backup holds no usable key.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Storage } from './storage';

export const PLAYER_KEY = /^hm1_[A-Za-z0-9_-]{43}$/;
export const ADMIN_KEY = /^hma_[A-Za-z0-9_-]{43}$/;
export const PLAYER_ID = /^p_[a-z2-7]{10}$/;
/** 1-24 characters, no control or invisible formatting characters, no outer spaces. */
const LABEL = /^[^\p{C}]{1,24}$/u;
export const validLabel = (v: unknown): v is string => typeof v === 'string' && LABEL.test(v) && v.trim() === v;

export const INDEX_DOC = 'players/index';

export interface Player {
  id: string;
  /** For the admin only: never in /status or logs. */
  label: string;
  /** sha256 of the key, hex. */
  keyHash: string;
  realm: string;
  createdAt: number;
  revokedAt?: number;
  lastSeenAt: number;
}

export interface PlayerSummary {
  id: string;
  label: string;
  createdAt: number;
  revoked: boolean;
  lastSeenAgoS: number | null;
}

export const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest();

/** Constant-time comparison of two digests (a length mismatch is a plain false, never an exception). */
export function sameDigest(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

export const adminKeyFile = (dataDir: string) => join(dataDir, 'secrets', 'admin.key');

/**
 * Where the admin API listens: a local IPC endpoint the tunnel cannot reach (it forwards TCP to the public port only).
 * Windows: a named pipe named after the data folder; elsewhere a Unix socket in the data folder (or the temp folder
 * when that path is too long for a socket).
 */
export function adminSocketPath(dataDir: string): string {
  const abs = process.platform === 'win32' ? resolve(dataDir).toLowerCase() : resolve(dataDir);
  const tag = createHash('sha256').update(abs).digest('hex').slice(0, 16);
  if (process.platform === 'win32') return `\\\\.\\pipe\\hollowmarch-admin-${tag}`;
  const inData = join(dataDir, 'admin.sock');
  return Buffer.byteLength(inData) <= 100 ? inData : join(tmpdir(), `hollowmarch-admin-${tag}.sock`);
}

const newKey = (prefix: string) => prefix + randomBytes(32).toString('base64url');
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';

export interface Auth {
  /** The player for an `X-HM-Key` value, or null (missing, malformed, unknown or revoked). */
  authPlayer(key: unknown): Player | null;
  /** S3.6b: is this still the key (its hash) of a player who may play? An open socket is asked again every second. */
  holds(id: string, keyHash: string): boolean;
  /** True for the admin key (`X-HM-Admin`). */
  isAdminKey(key: unknown): boolean;
  createInvite(label: string, linkBase: string): Promise<{ player: Player; link: string }>;
  list(): PlayerSummary[];
  /** False for an unknown id. */
  revoke(id: string): Promise<boolean>;
  /** A new key and link (the old key stops working; a revoked player is let back in). Null for an unknown id. */
  rekey(id: string, linkBase: string): Promise<string | null>;
  /** For /status: numbers only. */
  stats(): { total: number; online: number };
  /** Writes pending `lastSeenAt` changes. */
  flush(): Promise<void>;
}

/** Reads or creates the admin key file. Created with mode 0600 in a 0700 folder (POSIX); on Windows the data folder
 * sits in the account's home, whose ACL already limits it. */
export async function loadAdminKey(dataDir: string, log: (line: string) => void = () => {}): Promise<string> {
  const file = adminKeyFile(dataDir);
  try {
    const key = (await fsp.readFile(file, 'utf8')).trim();
    if (!ADMIN_KEY.test(key)) throw new Error(`${file} does not hold a valid admin key`);
    return key;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  await fsp.mkdir(join(dataDir, 'secrets'), { recursive: true, mode: 0o700 });
  const key = newKey('hma_');
  await fsp.writeFile(file, key + '\n', { flag: 'wx', mode: 0o600 });
  log(`admin key created in ${file}`); // the path only: the admin CLI reads the file, the key is never printed
  return key;
}

export async function openAuth(
  storage: Storage,
  o: { dataDir: string; now?: () => number; log?: (line: string) => void },
): Promise<Auth> {
  const now = o.now ?? Date.now;
  const adminHash = sha256(await loadAdminKey(o.dataDir, o.log));
  const byId = new Map<string, Player>();
  const byHash = new Map<string, Player>();
  const saved = await storage.readDoc<{ format: number; players: Player[] }>(INDEX_DOC);
  for (const p of saved?.doc?.players ?? []) {
    if (!p || !PLAYER_ID.test(p.id) || !/^[0-9a-f]{64}$/.test(p.keyHash)) continue;
    byId.set(p.id, p);
    if (!p.revokedAt) byHash.set(p.keyHash, p);
  }
  let seenDirty = false;

  const save = () => {
    seenDirty = false;
    return storage.writeDoc(INDEX_DOC, { format: 1, players: [...byId.values()] });
  };
  const linkOf = (base: string, key: string) => `${base.replace(/\/+$/, '')}/#k=${key}`;
  const newId = () => {
    for (;;) {
      const id = 'p_' + [...randomBytes(10)].map((b) => B32[b & 31]).join('');
      if (!byId.has(id)) return id;
    }
  };

  return {
    authPlayer(key) {
      if (typeof key !== 'string' || !PLAYER_KEY.test(key)) return null;
      const h = sha256(key);
      // the map is keyed by the digest, so a lookup's timing tells nothing about the key itself; the final check
      // compares the digests in constant time anyway
      const p = byHash.get(h.toString('hex'));
      if (!p || p.revokedAt || !sameDigest(Buffer.from(p.keyHash, 'hex'), h)) return null;
      const t = now();
      if (t - p.lastSeenAt >= 60_000) {
        p.lastSeenAt = t;
        seenDirty = true;
      }
      return p;
    },
    holds(id, keyHash) {
      const p = byId.get(id);
      return !!p && !p.revokedAt && p.keyHash === keyHash;
    },
    isAdminKey(key) {
      return typeof key === 'string' && ADMIN_KEY.test(key) && sameDigest(sha256(key), adminHash);
    },
    async createInvite(label, linkBase) {
      if (!validLabel(label)) throw new Error('bad label');
      const key = newKey('hm1_');
      const player: Player = { id: newId(), label, keyHash: sha256(key).toString('hex'), realm: 'main', createdAt: now(), lastSeenAt: 0 };
      byId.set(player.id, player);
      byHash.set(player.keyHash, player);
      await save();
      return { player, link: linkOf(linkBase, key) };
    },
    list() {
      const t = now();
      return [...byId.values()].map((p) => ({
        id: p.id,
        label: p.label,
        createdAt: p.createdAt,
        revoked: !!p.revokedAt,
        lastSeenAgoS: p.lastSeenAt ? Math.max(0, Math.floor((t - p.lastSeenAt) / 1000)) : null,
      }));
    },
    async revoke(id) {
      const p = PLAYER_ID.test(id) ? byId.get(id) : undefined;
      if (!p) return false;
      if (!p.revokedAt) {
        p.revokedAt = now();
        byHash.delete(p.keyHash);
        await save();
      }
      return true;
    },
    async rekey(id, linkBase) {
      const p = PLAYER_ID.test(id) ? byId.get(id) : undefined;
      if (!p) return null;
      byHash.delete(p.keyHash);
      const key = newKey('hm1_');
      p.keyHash = sha256(key).toString('hex');
      delete p.revokedAt;
      byHash.set(p.keyHash, p);
      await save();
      return linkOf(linkBase, key);
    },
    stats() {
      const t = now();
      let online = 0;
      for (const p of byHash.values()) if (t - p.lastSeenAt < 300_000) online++;
      return { total: byHash.size, online };
    },
    async flush() {
      if (seenDirty) await save();
    },
  };
}
