// Touch / phone support. Desktop (mouse + keyboard) behaviour is untouched: every listener here reacts
// to touch events only, and the extra buttons are hidden by CSS unless the pointer is coarse.

import { signIcon } from './kit/signs';

export const TAP_SLOP = 12; // px a finger may wander and still count as a tap
export const LONG_PRESS_MS = 480;

export type Gesture = 'tap' | 'long' | 'drag';

/** Classify a single-finger gesture from its total displacement and duration. */
export function classifyGesture(dx: number, dy: number, ms: number, slop = TAP_SLOP, longMs = LONG_PRESS_MS): Gesture {
  if (Math.hypot(dx, dy) > slop) return 'drag';
  return ms >= longMs ? 'long' : 'tap';
}

/** New zoom after a pinch from finger distance d0 to d1, clamped. */
export function pinchZoom(zoom: number, d0: number, d1: number, min = 1.25, max = 4): number {
  if (!(d0 > 0 && d1 > 0) || !Number.isFinite(d0) || !Number.isFinite(d1)) return zoom;
  return Math.max(min, Math.min(max, zoom * (d1 / d0)));
}

/** Virtual-stick direction from a drag vector: unit vector, or 0,0 inside the dead zone. */
export function stickDir(dx: number, dy: number, dead = TAP_SLOP): { x: number; y: number } {
  const l = Math.hypot(dx, dy);
  if (l <= dead) return { x: 0, y: 0 };
  return { x: dx / l, y: dy / l };
}

export interface TouchHooks {
  canvas: HTMLCanvasElement;
  root: HTMLElement;
  /** what a left click on the world does */
  tapWorld(x: number, y: number): void;
  /** A long press on the world: true when it was handled (else it is a tap). */
  longWorld?(x: number, y: number): boolean;
  setMove(x: number, y: number): void;
  getZoom(): number;
  setZoom(z: number): void;
  showTip(id: string, x: number, y: number): void;
  hideTip(): void;
  /** After a long press that opened a menu: the tooltip beside it, so that what is asked about can be read too. */
  tipWithMenu?(id: string): void;
  toggleMap(): void;
  /** A realm's page only: the fingerpost's list of the town one stands in. */
  places?(): void;
}

/**
 * Action hints written for mouse + keyboard, reworded for touch screens: keyboard shortcuts are dropped in favour
 * of their on-screen button, Shift-click / right-click and hover become a long press, click becomes tap.
 * Pure (pass `touch` explicitly in tests); returns the text unchanged on desktop.
 */
export function touchWords(text: string, touch = isTouchDevice()): string {
  if (!touch) return text;
  return text
    .replace(/\bpress [A-Z0-9] \(or (?:click|tap) ([^)]*)\)/g, 'tap $1')
    .replace(/\bShift-click or right-click\b/g, 'Long-press')
    .replace(/\bshift-click or right-click\b/g, 'long-press')
    .replace(/\bRight-click\b/g, 'Long-press')
    .replace(/\bright-click\b/g, 'long-press')
    .replace(/\bClick or drag\b/g, 'Tap')
    .replace(/\bClick(?=[:\s])/g, 'Tap')
    .replace(/\bclick(?=[:\s])/g, 'tap')
    .replace(/\bon hover\b/g, 'on a long press');
}

export function isTouchDevice() {
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
}

/** How long after a finger the page still sends its made-up mouse events. */
const ECHO_MS = 1000;
let touchedAt = -Infinity;
/** Is this mouse event only the echo of a finger? A tap that left its tooltip behind covered what was tapped, and stayed. */
export const echoOfTouch = (now = performance.now()): boolean => now - touchedAt < ECHO_MS;
/** A finger went down or up. */
export const noteTouch = (now = performance.now()): void => void (touchedAt = now);

export function mountTouch(h: TouchHooks) {
  const { canvas, root } = h;
  let lastTouch = 0;
  const pt = (t: Touch) => ({ x: t.clientX, y: t.clientY });

  // Any touch anywhere hides the tooltip of the last long press.
  document.addEventListener('touchstart', () => (noteTouch((lastTouch = performance.now())), h.hideTip()), { capture: true, passive: true });
  document.addEventListener('touchend', () => noteTouch(), { capture: true, passive: true });
  // Android fires a native contextmenu on long-press; we synthesize our own, so swallow the native one.
  document.addEventListener(
    'contextmenu',
    (e) => {
      if (e.isTrusted && performance.now() - lastTouch < 1500) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { capture: true },
  );

  // ---------------------------------------------------------------- canvas: tap / drag-to-walk / pinch
  const stick = document.createElement('div');
  stick.id = 'stick';
  stick.innerHTML = '<i></i>';
  document.body.appendChild(stick);
  let start: { x: number; y: number; t: number } | null = null;
  let dragging = false;
  let pinch: { d: number; z: number } | null = null;
  const dist = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const stopStick = () => {
    dragging = false;
    stick.style.display = 'none';
    h.setMove(0, 0);
  };
  canvas.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault(); // no synthetic mouse events, no page scroll/zoom
      if (e.touches.length >= 2) {
        start = null;
        stopStick();
        pinch = { d: dist(e.touches[0], e.touches[1]), z: h.getZoom() };
        return;
      }
      const p = pt(e.touches[0]);
      start = { ...p, t: performance.now() };
    },
    { passive: false },
  );
  canvas.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
      if (pinch && e.touches.length >= 2) {
        h.setZoom(pinchZoom(pinch.z, pinch.d, dist(e.touches[0], e.touches[1])));
        return;
      }
      if (!start) return;
      const p = pt(e.touches[0]);
      const dx = p.x - start.x;
      const dy = p.y - start.y;
      if (!dragging && classifyGesture(dx, dy, 0) === 'drag') {
        dragging = true;
        stick.style.display = 'block';
        stick.style.left = start.x + 'px';
        stick.style.top = start.y + 'px';
      }
      if (dragging) {
        const d = stickDir(dx, dy);
        h.setMove(d.x, d.y);
        const l = Math.min(40, Math.hypot(dx, dy));
        (stick.firstChild as HTMLElement).style.transform = `translate(${d.x * l}px, ${d.y * l}px)`;
      }
    },
    { passive: false },
  );
  const end = (e: TouchEvent) => {
    e.preventDefault();
    if (pinch) {
      if (e.touches.length < 2) pinch = null;
      return;
    }
    if (!start) return;
    const p = pt(e.changedTouches[0]);
    const g = classifyGesture(p.x - start.x, p.y - start.y, performance.now() - start.t);
    start = null;
    if (dragging) return stopStick();
    if (e.type === 'touchend' && g !== 'drag' && !(g === 'long' && h.longWorld?.(p.x, p.y))) h.tapWorld(p.x, p.y);
  };
  canvas.addEventListener('touchend', end, { passive: false });
  canvas.addEventListener('touchcancel', end, { passive: false });

  // Hotbar buttons persist across updates. Let a tap produce one native click,
  // a swipe scroll the row, and a long press show the tip without firing the action.

  // ---------------------------------------------------------------- DOM: long-press = tooltip + right click
  let press: { el: HTMLElement; x: number; y: number; t: number; timer: number; fired: boolean } | null = null;
  const cancelPress = () => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  root.addEventListener(
    'touchstart',
    (e) => {
      cancelPress();
      if (e.touches.length !== 1) return;
      const el = e.target as HTMLElement;
      const p = pt(e.touches[0]);
      const pr = { el, ...p, t: performance.now(), fired: false, timer: 0 };
      pr.timer = window.setTimeout(() => {
        pr.fired = true;
        const tipEl = el.closest('[data-tip]') as HTMLElement | null;
        if (tipEl) h.showTip(tipEl.dataset.tip!, pr.x, pr.y);
        let ctxEl: HTMLElement | null = el;
        while (ctxEl && ctxEl !== root && !ctxEl.oncontextmenu) ctxEl = ctxEl.parentElement;
        if (ctxEl && ctxEl !== root)
          ctxEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: pr.x, clientY: pr.y }));
        if (tipEl) h.tipWithMenu?.(tipEl.dataset.tip!);
      }, LONG_PRESS_MS);
      press = pr;
    },
    { passive: true },
  );
  root.addEventListener(
    'touchmove',
    (e) => {
      if (!press) return;
      const p = pt(e.touches[0]);
      if (classifyGesture(p.x - press.x, p.y - press.y, 0) === 'drag') cancelPress();
    },
    { passive: true },
  );
  root.addEventListener(
    'touchend',
    (e) => {
      const pr = press;
      cancelPress();
      if (!pr) return;
      if (pr.fired) {
        e.preventDefault(); // long-press done: don't also "click"
      }
    },
    { passive: false },
  );
  root.addEventListener('touchcancel', cancelPress, { passive: true });

  // ---------------------------------------------------------------- extra buttons (CSS shows them on coarse pointers only)
  // (into the phone menu sheet with the other entries: menusheet.ts)
  const menubar = root.querySelector('#menusheet') ?? root.querySelector('#menubar');
  if (menubar) {
    const b = document.createElement('button');
    b.className = 'touch-only';
    b.title = 'Map';
    b.setAttribute('aria-label', 'Map');
    b.innerHTML = `${signIcon('🗺')}<span class="lb">Map</span>`;
    b.onclick = () => h.toggleMap();
    menubar.appendChild(b);
  }
  // (the list of a town's places: beside the Menu button on a phone, one tap away)
  const bar = root.querySelector('#menubar');
  if (bar && h.places) {
    const b = document.createElement('button');
    b.id = 'btn-places';
    b.className = 'touch-only';
    b.style.display = 'none'; // (only inside a town: fingerpost.ts shows it there)
    b.title = 'Places';
    b.setAttribute('aria-label', 'Places');
    b.innerHTML = `${signIcon('📍')}<span class="lb">Places</span>`;
    b.onclick = () => h.places!();
    bar.appendChild(b);
  }
  const chat = root.querySelector('#chat') as HTMLElement | null;
  const tabs = chat?.querySelector('.tabs');
  if (chat && tabs) {
    const b = document.createElement('button');
    b.className = 'chat-fold';
    const sync = () => {
      const folded = chat.classList.contains('folded');
      b.textContent = folded ? '▲ Chat' : '▼';
      b.setAttribute('aria-label', folded ? 'Open the chat' : 'Fold the chat');
    };
    b.onclick = () => {
      chat.classList.toggle('folded');
      sync();
    };
    // phones start with the chat folded so the world stays visible
    if (matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px)').matches) chat.classList.add('folded');
    sync();
    tabs.appendChild(b);
  }
  if (isTouchDevice()) {
    document.body.classList.add('touch');
    const input = root.querySelector('#chatin') as HTMLInputElement | null;
    if (input) input.placeholder = 'Tap to chat';
  }
}
