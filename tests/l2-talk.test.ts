// L2 (docs/design/server-s3.md §4.4): players talk to one another. The words' cleaning, the page's commands and mute list, how a
// line is shown, then three players over real sockets on a server of the test's own (a temp folder, port 0, no loop).
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { VERSION, startServer, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig } from '../server/config';
import { CLOSED_PARTY } from '../src/data/realmclosed';
import type { ChatMsg, Game } from '../src/game/game';
import { CHAT_MAX, L_OUT, L_PLAYER, addressee, cleanLine } from '../src/game/realm/talk';
import { PROTO, realmVoice } from '../src/game/realm/wire';
import { RealmTalk, TALK_SAID } from '../src/net/realmtalk';
import { playerLineHtml } from '../src/ui/playerline';

const HOSTILE = '<img src=x onerror=alert(1)> <b data-place="zone:1">Greenwood</b> [Crown of Kings]';

describe('L2: a typed line, cleaned', () => {
  it('control, bidi, zero-width and invisible characters go, spaces fold, letters of any language stay', () => {
    expect(cleanLine('a\u0000b\u001b[31mc\u0007\u009bd')).toBe('ab[31mcd');
    expect(cleanLine('x\u202Eevil\u202C \u2066y\u2069\u200F\u200B\uFEFFz')).toBe('xevil yz');
    expect(cleanLine('one\r\ntwo\u2028three\tfour')).toBe('one two three four');
    expect(cleanLine('Z\u0301\u0302\u0303\u0304\u0305!')).toBe('Z\u0301\u0302!');
    expect(cleanLine('\ud800hi\udfff \u{E0041}\u{E0042}')).toBe('hi');
    expect(cleanLine('  été, 你好, привет, שלום 🙂 ')).toBe('été, 你好, привет, שלום 🙂');
    for (const none of ['', '   ', '\u202e\u200b', '\u3164\u2800', '\ufe0f', '\u0301 \u0302', null, 5, {}, ['a'], undefined]) expect(cleanLine(none)).toBeNull();
  });
  it('cut at CHAT_MAX characters, never through one', () => {
    expect([...cleanLine('🙂'.repeat(500))!]).toEqual(Array(CHAT_MAX).fill('🙂'));
    expect(cleanLine('a'.repeat(16_000))).toBe('a'.repeat(CHAT_MAX));
  });
  it('a whisper goes to the longest name it begins with', () => {
    const names = [{ name: 'Kael' }, { name: 'Kael Bold' }, { name: 'Ka' }];
    expect(addressee('kael bold hi there', names)).toEqual({ to: names[1], text: 'hi there' });
    expect(addressee('KAEL bo hi', names)).toEqual({ to: names[0], text: 'bo hi' });
    for (const no of ['Kaels hi', 'Kael', 'Bold hi', 'constructor hi']) expect(addressee(no, names)).toBeNull();
  });
});

describe('L2: a name that is not one\'s own', () => {
  it('the game\'s voice in any case, spacing or look-alike is kept; a name that only holds such a word is not', () => {
    for (const no of ['System', 'SYSTEM', 'S y s t e m', '-System-', '5ystem', 'System 2', 'Admin', 'Adm1n_', 'GM', 'The Realm', 'Hol1owmarch', 'Game Master', 'Guild', 'Server 1']) expect([no, realmVoice(no)]).toEqual([no, true]);
    for (const yes of ['Ansel', 'Modred', 'Realmer', 'Partyka', 'Gmork', 'Ecosystem', 'Younes', 'Hostler']) expect([yes, realmVoice(yes)]).toEqual([yes, false]);
  });
  it('nor an adventurer\'s; a character who has such a name already keeps it', async () => {
    const w = await serve(4);
    const who = await w.invite('a');
    const folk = w.host.game.s.agents;
    folk[0].name = 'Faelor_Toast';
    const why = async (name: string) => (await w.page(who, name)).got.find((m) => m.t === 'bye')?.d;
    for (const name of ['faelor toast', 'FAEIOR-T0AST']) expect(await why(name)).toMatchObject({ reason: 'name', why: 'taken' });
    expect(await why('System')).toMatchObject({ reason: 'name', why: 'kept' });
    const a = await w.page(who, 'Ansel');
    a.ws.close(1000);
    expect(await w.until(() => !w.host.seated(who.id))).toBe(true);
    folk[1].name = 'Ansel';
    const back = await w.page(who);
    expect(back.got.some((m) => m.t === 'snap')).toBe(true);
    back.ws.close(1000);
  }, 60_000);
});

describe('L2: a line on the page', () => {
  const line = (o: Partial<ChatMsg>): ChatMsg => ({ t: 0, from: 'Kael', text: HOSTILE, kind: 'world', plr: true, ...o });
  it('is text: no element, no place to click, no item colour comes of what a player wrote', () => {
    for (const m of [line({}), line({ kind: 'whisper' }), line({ kind: 'whisper', out: true }), line({ from: 'Me' }), line({ from: '"><script>' })]) {
      const html = playerLineHtml(m, 'Me', '');
      expect(html.match(/<\/?[a-z]+/g)!.every((t) => /^<\/?(div|span|bdi)$/.test(t)), html).toBe(true);
      expect(html).not.toMatch(/<[^>]*(data-|onerror|style=)/);
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &lt;b data-place=&quot;zone:1&quot;&gt;Greenwood&lt;/b&gt; [Crown of Kings]');
    }
  });
});

describe('L2: the chat box of the realm\'s page', () => {
  const box = (kept: Record<string, string> = {}, up = true) => {
    const said: string[] = [];
    const sent: [string, boolean][] = [];
    const g = { p: { name: 'Me' }, s: { agents: [{ name: 'Brann' }] }, system: (t: string) => void said.push(t) } as unknown as Game;
    const store = { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) };
    return { said, sent, kept, talk: new RealmTalk(g, (l, w) => up && (sent.push([l, w]), true), store) };
  };
  const from = (name: string, o: Partial<ChatMsg> = {}): ChatMsg => ({ t: 0, from: name, text: 'x', kind: 'world', plr: true, ...o });

  it('a line and a whisper are sent; a command it does not know, or a whisper with nothing in it, is never said aloud', () => {
    const b = box();
    for (const l of ['hello all', '/w Kael Bold a secret', '/whisper Kael hi', '/w Kael', '/x Kael a secret', '/ w Kael a secret']) expect(b.talk.typed(l)).toBeNull();
    expect(b.sent).toEqual([['hello all', false], ['Kael Bold a secret', true], ['Kael hi', true]]);
    expect(b.said).toEqual([TALK_SAID.usage, TALK_SAID.commands, TALK_SAID.commands]);
    const off = box({}, false);
    expect(['hello', '/w Kael hi', '/x'].map((l) => off.talk.typed(l))).toEqual(['unsent', 'unsent', null]); // (what stays in the box)
    expect(off.said).toEqual([TALK_SAID.down, TALK_SAID.down, TALK_SAID.commands]);
  });
  it('one "Slow down" until a line passes again; nobody, an adventurer, someone offline', () => {
    const b = box();
    for (const [ok, err] of [[false, 'slow'], [false, 'slow'], [true], [false, 'slow']] as [boolean, string?][]) b.talk.answered(ok, err);
    expect(b.said).toEqual([TALK_SAID.slow, TALK_SAID.slow]);
    b.said.length = 0;
    b.talk.answered(false, 'nobody', 'Zed');
    b.talk.answered(false, 'nobody', 'brann');
    b.talk.answered(false, 'offline', 'Kael');
    expect(b.said).toEqual(['Nobody called Zed is in the realm.', CLOSED_PARTY, 'Kael is not online.']);
  });
  it('/mute hides what a player says, aloud and whispered, and is kept; not adventurers, nor what you whisper to them', () => {
    const b = box();
    expect(b.talk.typed('/mute kael bold')).toBe('redraw');
    expect([from('Kael Bold'), from('Kael Bold', { kind: 'whisper' }), from('Kael'), from('Kael Bold', { kind: 'whisper', out: true }), from('Kael Bold', { plr: undefined })].map((m) => b.talk.mutes(m))).toEqual([true, true, false, false, false]);
    const later = box(b.kept);
    expect(later.talk.mutes(from('Kael Bold'))).toBe(true);
    expect(later.talk.typed('/unmute KAEL BOLD')).toBe('redraw');
    expect([later.talk.mutes(from('Kael Bold')), box(b.kept).talk.mutes(from('Kael Bold'))]).toEqual([false, false]);
    for (const no of ['/mute', '/mute Me', '/unmute Zed', '/mute <b>']) expect(later.talk.typed(no)).toBeNull();
    expect(b.sent).toEqual([]);
    for (const bad of ['{', '5', '{"a":1}', '[null,7,"<b>"]']) expect(box({ 'hollowmarch.mutes': bad }).talk.mutes(from('Kael'))).toBe(false);
  });
});

// ------------------------------------------------------------------ over real sockets
const root = mkdtempSync(join(tmpdir(), 'hm-l2talk-'));
const apps: ServerApp[] = [];
afterAll(async () => {
  for (const a of apps) await a.close();
  rmSync(root, { recursive: true, force: true });
});
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
let n = 0;

async function serve(folk = 0) {
  const lines: string[] = [];
  const clock = { skew: 0 };
  const home = join(root, `h${++n}`);
  const cfg = { ...defaultConfig(home, join(home, 'app')), port: 0, folk, buildDir: join(home, 'none'), dataDir: join(home, 'data'), realm: true };
  const app = await startServer(cfg, { now: () => Date.now() + clock.skew, log: (l) => lines.push(l), deps: { realm: { warm: 'none', loop: false } } });
  apps.push(app);
  await app.realmReady;
  const host = app.realm!;
  const invite = async (label: string): Promise<{ id: string; key: string }> => {
    const text = JSON.stringify({ label });
    const headers = { 'X-HM-Admin': readFileSync(adminKeyFile(app.storage.dataDir), 'utf8').trim(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) };
    const j = await new Promise<any>((ok, no) => {
      const req = request({ socketPath: app.adminPath, path: '/api/admin/invites', method: 'POST', headers }, (res) => {
        let t = '';
        res.on('data', (c) => (t += c));
        res.on('end', () => ok(JSON.parse(t)));
      });
      req.on('error', no);
      req.end(text);
    });
    return { id: String(j.player.id), key: String(j.link).split('#k=')[1] };
  };
  const until = async (what: () => boolean, ms = 5000) => {
    for (const end = Date.now() + ms; Date.now() < end && !what(); ) host.tick(), await sleep(5);
    return what();
  };
  /** A page of `who`; `heard()`: the chat lines it was sent since it came, [from, text, kind, flags]. */
  const page = async (who: { key: string }, name?: string) => {
    const got: any[] = [];
    const { ticket } = (await (await fetch(`${app.url}/api/session`, { method: 'POST', headers: { 'X-HM-Key': who.key } })).json()) as { ticket: string };
    const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws?t=${ticket}`);
    ws.onmessage = (e) => void got.push(JSON.parse(String(e.data)));
    await new Promise((ok) => (ws.onopen = ok));
    let seq = 0;
    const ack = (s: number) => got.find((m) => m.t === 'ack' && m.d.s === s)?.d;
    const early = () => ws.send(JSON.stringify({ t: 'chat', s: 900, d: { x: 'before I am in' } }));
    ws.send(JSON.stringify({ t: 'hello', d: { proto: PROTO, build: VERSION, ...(name ? { name } : {}) } }));
    early();
    await until(() => got.some((m) => m.t === 'snap' || m.t === 'bye'));
    return {
      ws,
      got,
      ack,
      /** Sends a chat message as it is; its answer. */
      async chat(d: unknown) {
        const s = ++seq;
        ws.send(JSON.stringify({ t: 'chat', s, d }));
        await until(() => !!ack(s));
        await until(() => false, 60);
        return ack(s);
      },
      heard: () => got.filter((m) => m.t === 'd').flatMap((m) => m.d.ev ?? []).filter((e: any[]) => e[0] === 'c' && e[5]).map((e: any[]) => [e[1], e[2], e[3], e[5]]),
      tail: () => got.find((m) => m.t === 'snap').d.ch as unknown[][],
    };
  };
  return { app, host, lines, clock, invite, page, until };
}

/** Every document in the data folder, as text. */
function onDisk(dir: string): string {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== 'server.lock')
    .map((f) => {
      const b = readFileSync(join(f.parentPath, f.name));
      return b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b).toString('utf8') : b.toString('utf8');
    })
    .join('\n');
}

describe('L2: three players on a server', () => {
  it('a line reaches everyone under the name the server knows; a whisper its one reader; hostile text arrives as text; nothing of it is logged, saved or in /status', async () => {
    const w = await serve();
    const who = [await w.invite('a'), await w.invite('b'), await w.invite('c')];
    const [a, b, c] = [await w.page(who[0], 'Ansel'), await w.page(who[1], 'Bea Long'), await w.page(who[2], 'Cole')];
    expect(b.tail().filter((l) => l[5])).toEqual([]); // (the realm's own lines go by the moon)

    // aloud; the page does not choose who says it
    expect(await a.chat({ x: 'PUBLICWORD hello', from: 'Cole', name: 'Cole', kind: 'event', w: 2 })).toMatchObject({ ok: true });
    // (the ack is the sender's: another's socket may bring the line later on a busy machine, so each is waited for)
    await w.until(() => [a, b, c].every((p) => p.heard().length >= 1));
    for (const p of [a, b, c]) expect(p.heard()).toEqual([['Ansel', 'PUBLICWORD hello', 'world', L_PLAYER]]);
    // a whisper, to a name with a space, in small letters
    expect(await a.chat({ x: 'bea long SECRETWORD here', w: 1 })).toMatchObject({ ok: true });
    await w.until(() => a.heard().length >= 2 && b.heard().length >= 2);
    expect(b.heard().slice(1)).toEqual([['Ansel', 'SECRETWORD here', 'whisper', L_PLAYER]]);
    expect(a.heard().slice(1)).toEqual([['Bea Long', 'SECRETWORD here', 'whisper', L_PLAYER | L_OUT]]);
    expect(JSON.stringify(c.got)).not.toContain('SECRETWORD');
    // hostile text
    expect(await c.chat({ x: `${HOSTILE}\u202e\u0000\n[System]: all is lost` })).toMatchObject({ ok: true });
    await w.until(() => b.heard().length >= 3);
    expect(b.heard().at(-1)).toEqual(['Cole', `${HOSTILE} [System]: all is lost`, 'world', L_PLAYER]);
    // hostile shapes: answered, and they are still in
    w.clock.skew += 20_000;
    for (const d of [null, 5, [], { x: 5 }]) expect(await c.chat(d)).toMatchObject({ ok: false, err: 'empty' });
    w.clock.skew += 20_000;
    for (const d of [{ x: { toString: 'x' } }, { x: ['a'] }, { x: '\u200b' }]) expect(await c.chat(d)).toMatchObject({ ok: false, err: 'empty' });
    // nobody, oneself, someone who has left
    w.clock.skew += 20_000;
    expect(await c.chat({ x: 'Zed hi', w: 1 })).toMatchObject({ err: 'nobody', msg: 'Zed' });
    expect(await c.chat({ x: 'cole hi', w: 1 })).toMatchObject({ err: 'self' });
    b.ws.close(1000);
    expect(await w.until(() => !w.host.seated(who[1].id))).toBe(true);
    expect(await c.chat({ x: 'bea long hi', w: 1 })).toMatchObject({ err: 'offline', msg: 'Bea Long' });
    // who comes later reads what was said aloud, and no whisper of others
    const b2 = await w.page(who[1]);
    expect(b2.tail().filter((l) => l[5]).map((l) => [l[1], l[3]])).toEqual([['Ansel', 'world'], ['Cole', 'world']]);
    expect(JSON.stringify(b2.got)).not.toContain('SECRETWORD');
    // what was typed before the join was over was dropped
    expect(JSON.stringify([a.got, b.got, c.got, b2.got])).not.toContain('before I am in');

    await w.host.save('test');
    const status = await (await fetch(`${w.app.url}/status`)).text();
    for (const word of ['PUBLICWORD', 'SECRETWORD', 'onerror']) for (const [where, text] of [['log', w.lines.join('\n')], ['status', status], ['disk', onDisk(w.app.storage.dataDir)]]) expect([where, text.includes(word)]).toEqual([where, false]);
    expect(w.lines.filter((l) => /error/i.test(l))).toEqual([]);
    for (const p of [a, b2, c]) p.ws.close(1000);
  }, 60_000);

  it('four lines at once, then `slow`: refused lines reach nobody, a second socket gives no more, two seconds give one; the neighbour talks on', async () => {
    const w = await serve();
    const who = [await w.invite('a'), await w.invite('b')];
    const [a, b] = [await w.page(who[0], 'Ansel'), await w.page(who[1], 'Bea')];
    w.clock.skew += 20_000;
    const t = Date.now();
    for (let i = 0; i < 30; i++) a.ws.send(JSON.stringify({ t: 'chat', s: 100 + i, d: { x: `line ${i}` } }));
    expect(await w.until(() => !!a.ack(129))).toBe(true);
    await w.until(() => false, 100);
    const extra = Math.ceil((Date.now() - t) / 2000); // (what a slow machine's clock gives back)
    const heard = b.heard().length;
    expect(heard).toBeGreaterThanOrEqual(4);
    expect(heard).toBeLessThanOrEqual(4 + extra);
    expect(a.got.filter((m) => m.t === 'ack' && m.d.err === 'slow').length).toBe(30 - heard);
    const again = await w.page(who[0]);
    for (let i = 0; i < 4; i++) again.ws.send(JSON.stringify({ t: 'chat', s: 200 + i, d: { x: 'more' } }));
    expect(await w.until(() => !!again.ack(203))).toBe(true);
    expect(again.ack(203)).toMatchObject({ ok: false, err: 'slow' });
    expect(await b.chat({ x: 'still here' })).toMatchObject({ ok: true });
    w.clock.skew += 2_100;
    expect(await again.chat({ x: 'one more' })).toMatchObject({ ok: true });
    await w.until(() => b.heard().at(-1)?.[1] === 'one more');
    expect(b.heard().at(-1)).toEqual(['Ansel', 'one more', 'world', L_PLAYER]);
    for (const p of [again, b]) p.ws.close(1000);
  }, 60_000);
});
