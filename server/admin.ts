// The admin CLI: `npm run server:admin -- <command>` on the machine running the server. It reads the admin key from
// the data folder and talks to the server's local admin endpoint (a named pipe or Unix socket the tunnel cannot reach).
//
//   invite "<label>"   a new player: prints the invite link (send it privately; it is the player's key)
//   players            every player: id, label, created, last seen, revoked
//   revoke <id>        the player's key stops working
//   rekey <id>         a new link for a lost or leaked one (the old one stops working)
//   delete <id> "<character>"   the player's character in the realm is deleted for good (without the name: says which it is)
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminKeyFile, adminSocketPath, type PlayerSummary } from './auth';
import { loadConfig, type LoadOptions } from './config';

export interface AdminReply {
  status: number;
  body: { ok: boolean; error?: string; [k: string]: unknown };
}

/** One call to the admin API of the server running on `dataDir`. */
export async function adminCall(dataDir: string, method: string, path: string, body?: unknown): Promise<AdminReply> {
  const key = (await readFile(adminKeyFile(dataDir), 'utf8')).trim();
  const data = body === undefined ? undefined : JSON.stringify(body);
  const headers: Record<string, string> = { 'X-HM-Admin': key };
  if (data !== undefined) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = String(Buffer.byteLength(data));
  }
  return new Promise((ok, fail) => {
    const req = request({ socketPath: adminSocketPath(dataDir), method, path, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (text += c));
      res.on('end', () => {
        try {
          ok({ status: res.statusCode ?? 0, body: JSON.parse(text) });
        } catch {
          fail(new Error(`unexpected answer (${res.statusCode})`));
        }
      });
    });
    req.on('error', fail);
    req.end(data);
  });
}

const USAGE = [
  'usage: npm run server:admin -- <command> [--config <file>]',
  '  invite "<label>"   create a player and print the invite link',
  '  players            list the players',
  '  revoke <id>        stop a player key',
  '  rekey <id>         a new invite link for a player (the old one stops)',
  '  delete <id> ["<character name>"]   delete the player\'s character in the realm for good (their key goes on working)',
];

const ago = (s: number | null) => (s === null ? 'never' : s < 120 ? `${s} s ago` : s < 7200 ? `${Math.floor(s / 60)} min ago` : `${Math.floor(s / 3600)} h ago`);

/** Runs one command; returns the exit code. */
export async function runAdmin(args: string[], out: (line: string) => void = console.log, o: LoadOptions = {}): Promise<number> {
  const rest = [...args];
  const flag = rest.indexOf('--config');
  if (flag >= 0) rest.splice(flag, 2);
  const [cmd, arg, name] = rest;
  let dataDir: string;
  try {
    dataDir = loadConfig({ ...o, argv: args }).config.dataDir;
  } catch (e) {
    out(`config error: ${(e as Error).message}`);
    return 2;
  }
  const call = async (method: string, path: string, body?: unknown) => {
    try {
      return await adminCall(dataDir, method, path, body);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'ECONNREFUSED') {
        out(`no server is running on ${dataDir} (start it with npm run server), or it has no admin key yet`);
        return null;
      }
      throw e;
    }
  };
  const failed = (r: AdminReply) => {
    out(`error: ${r.body.error ?? r.status}${r.body.field ? ` (${String(r.body.field)})` : ''}`);
    return 1;
  };

  if (cmd === 'invite' && arg !== undefined && rest.length === 2) {
    const r = await call('POST', '/api/admin/invites', { label: arg });
    if (!r) return 1;
    if (!r.body.ok) return failed(r);
    const p = r.body.player as { id: string; label: string };
    out(`invited ${p.label} (${p.id}). Send this link privately: it is their key.`);
    out(String(r.body.link));
    return 0;
  }
  if ((cmd === 'players' || cmd === 'list') && rest.length === 1) {
    const r = await call('GET', '/api/admin/players');
    if (!r) return 1;
    if (!r.body.ok) return failed(r);
    const players = r.body.players as PlayerSummary[];
    if (!players.length) out('no players yet: npm run server:admin -- invite "<label>"');
    for (const p of players) {
      const created = new Date(p.createdAt).toISOString().slice(0, 10);
      out(`${p.id}  ${p.label.padEnd(24)}  created ${created}  seen ${ago(p.lastSeenAgoS)}${p.revoked ? '  REVOKED' : ''}`);
    }
    return 0;
  }
  if ((cmd === 'revoke' || cmd === 'rekey') && arg !== undefined && rest.length === 2) {
    const r = await call('POST', `/api/admin/players/${encodeURIComponent(arg)}/${cmd}`);
    if (!r) return 1;
    if (!r.body.ok) return failed(r);
    if (cmd === 'revoke') out(`revoked ${arg}: their key no longer works`);
    else {
      out(`new link for ${arg} (the old one no longer works). Send it privately:`);
      out(String(r.body.link));
    }
    return 0;
  }
  if (cmd === 'delete' && arg !== undefined && (rest.length === 2 || rest.length === 3)) {
    const r = await call('POST', `/api/admin/players/${encodeURIComponent(arg)}/delete`, name === undefined ? {} : { name });
    if (!r) return 1;
    if (r.body.error === 'name') {
      out(`the character of ${arg} is "${String(r.body.character)}". Deleting is for good: bags, gear, coin, orders and mail. It cannot be undone here. To do it:`);
      out(`  npm run server:admin -- delete ${arg} "${String(r.body.character)}"`);
      return 1;
    }
    if (r.body.error === 'in_realm') return out(`${arg} is in the realm: ask them to leave first (or revoke their key)`), 1;
    if (!r.body.ok) return failed(r);
    out(`deleted "${(r.body.character as { name: string }).name}" of ${arg}. Nobody can take that name again.`);
    out('Still holding the character: backups made before (until they age out) and the copies under v1/ (those are never removed by themselves).');
    return 0;
  }
  for (const line of USAGE) out(line);
  return 2;
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
const self = fileURLToPath(import.meta.url);
if (entry && (process.platform === 'win32' ? entry.toLowerCase() === self.toLowerCase() : entry === self)) {
  runAdmin(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.log(`admin: ${(e as Error)?.message ?? e}`);
      process.exit(1);
    },
  );
}
