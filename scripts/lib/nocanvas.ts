/** Just enough of a page for sprites.ts to paint in Node: a canvas that keeps nothing but its pixels (`spritePixels`). */
const ctx = () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData() {}, fillRect() {}, fillStyle: '' });
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 0, height: 0, getContext: ctx }) };
