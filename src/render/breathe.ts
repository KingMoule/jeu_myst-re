// A turn for the browser between two pieces of a long work (the loading bar moves, clicks are heard). A hidden page's
// timers wait a second each: there the turn goes through a MessageChannel, which is not slowed.

export function breathe(): Promise<void> {
  if (!document.hidden) return new Promise((ok) => setTimeout(ok, 0));
  return new Promise((ok) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => (port1.close(), ok());
    port2.postMessage(0);
  });
}

/**
 * Runs `steps` in slices of ~12 ms. A step that yields true waits for something (the driver, the graphics card), which
 * moves only between two turns: it gets its turn every time. A hidden page, which shows nothing, takes no other.
 */
export async function inSlices(steps: Iterable<true | void>) {
  let t0 = performance.now();
  for (const wait of steps) {
    if (!wait && (document.hidden || performance.now() - t0 < 12)) continue;
    await breathe();
    t0 = performance.now();
  }
}
