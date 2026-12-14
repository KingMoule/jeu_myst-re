import { describe, expect, it } from 'vitest';

// Every source file as raw text (Vite resolves the glob at build time).
const SOURCES = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });

describe('text inputs', () => {
  // An `el.onkeydown = (e) => expr` handler returns expr's value; `false` cancels the key, so a text field silently
  // ignores typing (the name field on the welcome screen did exactly that). Key handlers must use a block body.
  it('no on-key handler uses an expression body', () => {
    const files = Object.keys(SOURCES);
    expect(files.length).toBeGreaterThan(10);
    const bad: string[] = [];
    for (const f of files) {
      SOURCES[f].split('\n').forEach((line, i) => {
        if (/\.onkey(down|press|up)\s*=\s*\(?\w*\)?\s*=>\s*[^{\s]/.test(line)) bad.push(`${f}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
