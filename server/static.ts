// Serves the client build (`dist/`) on the same origin as the API: correct MIME types, SPA-safe fallbacks, and no way
// out of the build folder (encoded dots and slashes, backslashes, drive letters, Windows device names, symlinks).
import { createReadStream, promises as fsp, type Stats } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, relative, resolve } from 'node:path';
import { isInside } from './config';

export const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

/** Windows device names: never files, in any folder. */
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

export type Resolved = { file: string } | { status: 400 | 403 | 404 };

/** Maps a URL path (still percent-encoded, no query) to a file inside `root`, or the status to answer. */
export function resolveStatic(root: string, pathname: string): Resolved {
  let p: string;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    return { status: 400 };
  }
  if (p.includes('\0')) return { status: 400 };
  const segs = p.split(/[\\/]+/).filter(Boolean);
  if (segs.some((s) => s === '..' || s.includes(':'))) return { status: 403 };
  if (segs.some((s) => s.startsWith('.') || DEVICE.test(s))) return { status: 404 };
  const file = segs.length ? resolve(root, ...segs) : resolve(root, 'index.html');
  if (!isInside(root, file)) return { status: 403 };
  return { file };
}

async function fileStat(file: string): Promise<Stats | null> {
  try {
    const st = await fsp.stat(file);
    return st.isFile() ? st : null;
  } catch {
    return null;
  }
}

/** Server mode for the client (S1.3): the client is in server mode only when the page carries this tag. The GitHub
 * Pages build serves the same `index.html` without it, so it stays solo with no build flag and no extra request. */
export const SERVER_META = '<meta name="hm-server" content="1">';

/** Added when the server runs its realm: the client then joins it with no `?realm=server` in the address. */
export const REALM_META = '<meta name="hm-realm" content="1">';

/** `index.html` with the server-mode tag (and the realm's) before `</head>` (at the start when there is no head). */
export function injectServerMeta(html: string, realm = false): string {
  if (html.includes('name="hm-server"')) return html;
  const tags = SERVER_META + (realm ? REALM_META : '');
  const at = html.search(/<\/head\s*>/i);
  return at < 0 ? tags + html : html.slice(0, at) + tags + html.slice(at);
}

/** The injected page, cached by the file's path, mtime and size (an update replaces the file) and the realm flag. */
let pageCache: { file: string; mtimeMs: number; size: number; realm: boolean; body: Buffer } | null = null;
async function injectedPage(file: string, st: Stats, realm: boolean): Promise<Buffer> {
  const c = pageCache;
  if (c && c.file === file && c.mtimeMs === st.mtimeMs && c.size === st.size && c.realm === realm) return c.body;
  const body = Buffer.from(injectServerMeta(await fsp.readFile(file, 'utf8'), realm), 'utf8');
  pageCache = { file, mtimeMs: st.mtimeMs, size: st.size, realm, body };
  return body;
}

export function sendText(res: ServerResponse, status: number, text: string, extra: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(text);
}

/** GET/HEAD of a static file. Paths without an extension are app routes: they get index.html (the SPA fallback);
 * a missing asset (with an extension) is a real 404, never HTML in place of a script. */
export async function serveStatic(req: IncomingMessage, res: ServerResponse, root: string, pathname: string, realm = false) {
  const r = resolveStatic(root, pathname);
  if ('status' in r) {
    return sendText(res, r.status, r.status === 404 ? 'Not found' : r.status === 403 ? 'Forbidden' : 'Bad request');
  }
  let file = r.file;
  let st = await fileStat(file);
  if (!st && extname(file) === '') {
    file = resolve(root, 'index.html');
    st = await fileStat(file);
    if (!st) return sendText(res, 503, 'The client build is missing: run npm run build');
  }
  if (!st) return sendText(res, 404, 'Not found');
  // a symlink inside the build must not lead out of it
  try {
    const [realRoot, real] = await Promise.all([fsp.realpath(root), fsp.realpath(file)]);
    if (!isInside(realRoot, real)) return sendText(res, 403, 'Forbidden');
  } catch {
    return sendText(res, 404, 'Not found');
  }
  const ext = extname(file).toLowerCase();
  const rel = relative(root, file);
  if (rel === 'index.html') {
    const body = await injectedPage(file, st, realm);
    res.writeHead(200, {
      'Content-Type': MIME['.html'],
      'Content-Length': String(body.length),
      'Last-Modified': st.mtime.toUTCString(),
      'Cache-Control': 'no-cache',
    });
    return void res.end(req.method === 'HEAD' ? undefined : body);
  }
  const immutable = rel.split(/[\\/]/)[0] === 'assets';
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Content-Length': String(st.size),
    'Last-Modified': st.mtime.toUTCString(),
    // Vite's hashed assets never change; the page itself is revalidated so an update reaches players at once
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') return void res.end();
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}
