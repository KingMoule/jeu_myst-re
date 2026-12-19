// The realm core must run in Node (the home server, docs/SERVER.md) and in a Web Worker: `src/game` and every file it
// imports stay free of the DOM. The only browser storage access allowed is save.ts's storage adapter (`saveStorage`,
// Scale 3): everything else asks it, and the server or a worker plugs its own storage with `setSaveStorage`.
import { describe, expect, it } from 'vitest';

const SOURCES = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** Browser globals the core must not touch: member access (`window.x`, `document[k]`) or `typeof` on them. A local
 * named `window` (a time window) or a property `pv.window` is not one. */
const NAMES = 'document|window|navigator|localStorage|sessionStorage';
const BROWSER = new RegExp(`(?<![\\w$.])(${NAMES})(?=\\s*(?:\\?\\.|\\.|\\[))|(?<=\\btypeof\\s+)(${NAMES})\\b`, 'g');
const nameOf = (m: RegExpMatchArray) => m[1] ?? m[2];
/** Browser-only globals used bare (no `window.` in front): a call, a value or a member access. Not a property
 * (`p.location`, `a?.confirm`), an object key or optional field (`location: x`, `alert?:`), nor a name the file
 * declares itself (`const location = ...`, `function confirm()`). */
const BARE_NAMES = [
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'requestAnimationFrame', 'cancelAnimationFrame',
  'requestIdleCallback', 'location', 'alert', 'confirm', 'prompt', 'localStorage', 'sessionStorage', 'indexedDB',
  'innerWidth', 'innerHeight', 'devicePixelRatio', 'getComputedStyle', 'matchMedia', 'XMLHttpRequest', 'Image',
  'Audio', 'AudioContext', 'OffscreenCanvas',
].join('|');
const BARE = new RegExp(`(?<![\\w$.])(${BARE_NAMES})(?![\\w$])(?!\\s*\\??:)`, 'g');
/** Reached through another object: `globalThis.document`, `(globalThis as X).localStorage`, `self.indexedDB`. */
const VIA = new RegExp(`\\bglobalThis\\s*(?:\\?\\.|\\.)\\s*(${NAMES}|${BARE_NAMES})\\b|\\.\\s*(localStorage|sessionStorage|indexedDB)\\b(?!\\s*\\??:)`, 'g');
const DECLARED = new RegExp(`\\b(?:const|let|var|function|class)\\s+(${BARE_NAMES})\\b`, 'g');

/** Every browser global the code uses: `[offset, name]`, both forms (member access and bare), each place once. */
export function browserUses(code: string): [number, string][] {
  const own = new Set([...code.matchAll(DECLARED)].map((m) => m[1]));
  const hits = new Map<number, string>();
  for (const m of code.matchAll(BROWSER)) hits.set(m.index!, nameOf(m));
  for (const m of code.matchAll(BARE)) if (!own.has(m[1])) hits.set(m.index!, m[1]);
  for (const m of code.matchAll(VIA)) hits.set(m.index!, m[1] ?? m[2]);
  return [...hits].sort((a, b) => a[0] - b[0]);
}
/** The save.ts function allowed to reach localStorage (the storage adapter). */
const STORAGE_FNS = new Set(['saveStorage']);

/** The code of a TS file with comments removed and the inside of string, template and regex literals blanked
 * (template `${...}` code is kept). Offsets are preserved. */
export function codeOnly(src: string): string {
  const out = src.split('');
  const blank = (a: number, b: number) => {
    for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  const stack: number[] = []; // brace depth at each open template `${`
  let depth = 0;
  let i = 0;
  let prev = ''; // last significant code character, to tell a regex from a division
  const n = src.length;
  const scanTemplate = () => {
    // at the character after a backtick or after the `}` closing a `${...}`
    const start = i;
    while (i < n) {
      const c = src[i];
      if (c === '\\') i += 2;
      else if (c === '`') {
        blank(start, i);
        i++;
        prev = '`';
        return;
      } else if (c === '$' && src[i + 1] === '{') {
        blank(start, i);
        i += 2;
        stack.push(depth);
        depth++;
        prev = '{';
        return;
      } else i++;
    }
    blank(start, n);
  };
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      const e = src.indexOf('\n', i);
      const end = e < 0 ? n : e;
      blank(i, end);
      i = end;
    } else if (c === '/' && d === '*') {
      const e = src.indexOf('*/', i + 2);
      const end = e < 0 ? n : e + 2;
      blank(i, end);
      i = end;
    } else if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      blank(i + 1, j);
      i = j + 1;
      prev = c;
    } else if (c === '`') {
      i++;
      scanTemplate();
    } else if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev) || /\b(return|typeof|case|in|of)\s*$/.test(src.slice(Math.max(0, i - 8), i)))) {
      let j = i + 1;
      let cls = false;
      while (j < n && src[j] !== '\n' && (cls || src[j] !== '/')) {
        if (src[j] === '\\') j++;
        else if (src[j] === '[') cls = true;
        else if (src[j] === ']') cls = false;
        j++;
      }
      blank(i + 1, j);
      i = j + 1;
      prev = '/';
    } else {
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (stack.length && depth === stack[stack.length - 1]) {
          stack.pop();
          i++;
          scanTemplate();
          continue;
        }
      }
      if (!/\s/.test(c)) prev = c;
      i++;
    }
  }
  return out.join('');
}

/** Imports of a file (static, re-exports and dynamic): relative ones as keys of `sources`, packages as named. */
function importsOf(sources: Record<string, string>, key: string, code: string, raw: string): string[] {
  const dir = key.slice(0, key.lastIndexOf('/'));
  const found: string[] = [];
  // specifiers live inside the blanked strings: find the keyword in the code, read the specifier in the raw text
  const re = /\b(?:from|import)\s*\(?\s*(['"])/g;
  for (let m; (m = re.exec(code)); ) {
    const q = m.index + m[0].length - 1;
    const end = raw.indexOf(m[1], q + 1);
    const spec = raw.slice(q + 1, end);
    if (!spec.startsWith('.')) {
      found.push(spec); // a package: reported by the caller
      continue;
    }
    const parts = (dir + '/' + spec).split('/');
    const norm: string[] = [];
    for (const p of parts) {
      if (p === '..' && norm.length && norm[norm.length - 1] !== '..') norm.pop();
      else if (p !== '.') norm.push(p);
    }
    const base = norm.join('/');
    const hit = [base, base + '.ts', base + '/index.ts'].find((k) => k in sources);
    found.push(hit ?? base);
  }
  return found;
}

/** Every file reachable from src/game, with the reason it is not DOM-free (empty when clean). */
function scanCore(sources: Record<string, string>): { files: string[]; problems: string[] } {
  const problems: string[] = [];
  const seen = new Set<string>();
  const queue = Object.keys(sources).filter((k) => k.startsWith('../src/game/'));
  while (queue.length) {
    const key = queue.pop()!;
    if (seen.has(key)) continue;
    seen.add(key);
    const raw = sources[key];
    if (raw === undefined) {
      problems.push(`${key}: imported but not found`);
      continue;
    }
    const code = codeOnly(raw);
    for (const [at, name] of browserUses(code)) {
      const line = code.slice(0, at).split('\n').length;
      if (name === 'localStorage' && key === '../src/game/save.ts') {
        const before = code.slice(0, at);
        const fns = [...before.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+(\w+)/gm)];
        if (fns.length && STORAGE_FNS.has(fns[fns.length - 1][1])) continue;
      }
      problems.push(`${key}:${line} uses ${name}`);
    }
    for (const dep of importsOf(sources, key, code, raw)) {
      if (!dep.startsWith('../')) problems.push(`${key} imports the package "${dep}"`);
      else queue.push(dep);
    }
  }
  return { files: [...seen].sort(), problems };
}

describe('the realm core is DOM-free', () => {
  it('finds browser globals in code but not in comments, strings or regexes', () => {
    const sample = [
      "// window.close() in a comment",
      "const a = 'the croft window'; const b = \"navigator\"; const r = /document/g;",
      "const t = `a ${x + `window`} b`; /* localStorage */",
      'const ok = a / 2 / 3;',
      'const bad = document.title;',
      'const bad2 = `${window.innerWidth}`;',
      'const local = pv.window !== window ? { window } : null;',
      'if (typeof navigator !== \'undefined\') localStorage?.getItem(k);',
    ].join('\n');
    const hits = [...codeOnly(sample).matchAll(BROWSER)].map(nameOf);
    expect(hits).toEqual(['document', 'window', 'navigator', 'localStorage']);
  });

  it('finds bare browser globals (no window. in front) but not properties, keys or names the file declares', () => {
    const uses = (src: string) => browserUses(codeOnly(src)).map(([, name]) => name);
    const bad = [
      "addEventListener('keydown', onKey);",
      'const id = requestAnimationFrame(loop); cancelAnimationFrame(id);',
      'const here = location.href;',
      "alert('hi'); if (confirm('sure?')) prompt('name');",
      'const store = localStorage;',
      'const w = innerWidth * devicePixelRatio;',
      'const img = new Image(); const ctx = new AudioContext();',
      'const v = matchMedia(q).matches ? getComputedStyle(el) : null;',
    ].join('\n');
    expect(uses(bad)).toEqual([
      'addEventListener', 'requestAnimationFrame', 'cancelAnimationFrame', 'location', 'alert', 'confirm', 'prompt',
      'localStorage', 'innerWidth', 'devicePixelRatio', 'Image', 'AudioContext', 'matchMedia', 'getComputedStyle',
    ]);
    const fine = [
      "const spot = { location: 'town', alert: 1, prompt?: 2 };",
      'interface Q { confirm?: boolean; location: string }',
      'const a = p.location + q?.alert + r.addEventListener;',
      "const s = 'alert(1)'; // requestAnimationFrame(loop)",
      '/* location.href */ const t = `location ${x.location}`;',
      'const myImage = 1; const imageX = locationId + alertLevel;',
    ].join('\n');
    expect(uses(fine)).toEqual([]);
    // a file that declares the name itself uses its own, not the browser's
    expect(uses('function confirm(x: number) { return x; }\nconfirm(2);')).toEqual([]);
    expect(uses('const location = { x: 1 };\nlocation.x++;')).toEqual([]);
  });

  it('finds browser globals reached through globalThis or another object, but not a key of the same name', () => {
    const uses = (src: string) => browserUses(codeOnly(src)).map(([, name]) => name);
    expect(uses('const a = globalThis.document; const b = (globalThis as any).localStorage;')).toEqual(['document', 'localStorage']);
    expect(uses('const c = self.indexedDB; const d = globalThis?.requestAnimationFrame;')).toEqual(['indexedDB', 'requestAnimationFrame']);
    expect(uses('const e = { localStorage: 1 }; type T = { sessionStorage?: string }; const f = globalThis.structuredClone;')).toEqual([]);
  });

  it('save.ts reaches browser storage only through its adapter, and a plugged storage takes over', async () => {
    const code = codeOnly(SOURCES['../src/game/save.ts']);
    const uses = browserUses(code);
    expect(uses.map(([, n]) => n)).toEqual(['localStorage']);
    const before = code.slice(0, uses[0][0]);
    expect([...before.matchAll(/^(?:export\s+)?function\s+(\w+)/gm)].pop()?.[1]).toBe('saveStorage');
    const { setSaveStorage, saveGame, loadGame, wipeSave, newGame, SAVE_KEY } = await import('../src/game/save');
    const m = new Map<string, string>();
    setSaveStorage({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) });
    try {
      expect(saveGame(newGame('Adapter'))).toBe(true);
      expect(m.has(SAVE_KEY)).toBe(true);
      expect(loadGame()?.player.name).toBe('Adapter');
      wipeSave();
      expect(m.size).toBe(0);
    } finally {
      setSaveStorage(null);
    }
    // no storage at all (Node): nothing to load, a save is refused instead of throwing
    if (!(globalThis as { localStorage?: unknown }).localStorage) {
      expect(loadGame()).toBeNull();
      const err = console.error;
      console.error = () => {}; // the refused save logs why
      try {
        expect(saveGame(newGame('Nowhere'))).toBe(false);
      } finally {
        console.error = err;
      }
    }
  });

  it('src/game and what it imports use no document, window, navigator, packages, or storage outside save.ts', () => {
    const { files, problems } = scanCore(SOURCES);
    expect(files.length).toBeGreaterThan(50);
    expect(files).toContain('../src/game/sim.ts');
    expect(files).toContain('../src/core/rng.ts');
    expect(problems).toEqual([]);
  });

  it('would catch a planted DOM use or an import of the UI', () => {
    const planted = {
      ...SOURCES,
      '../src/game/zz_planted.ts': "import { x } from '../ui/zz_fake';\nexport const w = navigator.language;\nrequestAnimationFrame(() => alert(x));",
      '../src/ui/zz_fake.ts': 'export const x = document.body;',
      '../src/game/save.ts': SOURCES['../src/game/save.ts'] + '\nexport function sneaky() {\n  return localStorage.length;\n}\n',
    };
    const { problems } = scanCore(planted);
    expect(problems.some((p) => p.includes('zz_planted.ts:2 uses navigator'))).toBe(true);
    expect(problems.some((p) => p.includes('zz_planted.ts:3 uses requestAnimationFrame'))).toBe(true);
    expect(problems.some((p) => p.includes('zz_planted.ts:3 uses alert'))).toBe(true);
    expect(problems.some((p) => p.includes('zz_fake.ts:1 uses document'))).toBe(true);
    // save.ts's storage functions may use localStorage; a new function may not
    expect(problems.filter((p) => p.includes('save.ts')).length).toBe(1);
    expect(problems.find((p) => p.includes('save.ts'))).toMatch(/uses localStorage$/);
  });
});
