import { afterEach } from 'vitest';

// Heavy sim tests run synchronously; between tests vitest only awaits microtasks, so a long test file can keep the
// worker from reading its RPC replies for over a minute ("Timeout calling onTaskUpdate"). Yield one macrotask after
// every test so pending worker messages are handled.
afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
