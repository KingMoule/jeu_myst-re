// The lane of the quests' news (style.css #notes): beside the play, over whatever stands there. What is really on screen
// decides, not a list of windows: while anything visible meets the news in it, they go to the ordinary toasts.

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
const meets = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Whether the lane, with the news in it, is hidden or meets something visible that is not the world, nor `apart`. */
export function laneTaken(lane: HTMLElement, apart: HTMLElement): boolean {
  const own = lane.getBoundingClientRect();
  if (!(own.right > own.left && own.bottom > own.top)) return true;
  for (const el of [...lane.parentElement!.children, ...document.body.children]) {
    if (el === lane || el === apart || el.tagName === 'CANVAS' || el.contains(lane)) continue;
    const r = el.getBoundingClientRect();
    if (!(r.right > r.left && r.bottom > r.top) || !meets(own, r)) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'visible' && s.opacity !== '0') return true;
  }
  return false;
}

/** Four at most, and over an open window no more than its strip of the screen holds: the oldest makes room. */
export function fitToasts(box: HTMLElement) {
  const over = () => {
    const last = box.children[box.children.length - 1] as HTMLElement;
    return box.children.length > 1 && last.offsetTop + last.offsetHeight > box.clientHeight + 1;
  };
  while (box.children.length > 4 || over()) box.children[0].remove();
}

/** Sends the lane's news to the toasts if its place is taken; each goes on where it was in its time on screen. */
export function clearLane(lane: HTMLElement, toasts: HTMLElement) {
  if (!lane.children.length || !laneTaken(lane, toasts)) return;
  for (const d of [...lane.children] as HTMLElement[]) {
    const at = Number(d.getAnimations?.()[0]?.currentTime ?? 0);
    if (at > 0) d.style.animationDelay = `${-at}ms`;
    toasts.appendChild(d);
  }
  fitToasts(toasts);
}
