/**
 * A pause for a long test: vitest's worker answers its host only between turns of the event loop, and one that keeps
 * the thread for 60 s (a slow machine on GitHub) fails the whole run with every test green ("Timeout calling onTaskUpdate").
 */
export const rest = (): Promise<void> => new Promise((done) => setImmediate(done));
