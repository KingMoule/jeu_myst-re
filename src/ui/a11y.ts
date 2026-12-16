// Accessible names for icon-only controls. Touch never shows a `title`, and screen readers read an emoji as its
// Unicode name ("heavy multiplication x"), so every button whose face is only an icon gets a plain English aria-label.

/** True when a control's visible text has no word in it (only icons, symbols, digits or a key letter). */
export function isIconOnly(text: string): boolean {
  return !/\p{L}{2,}/u.test(text);
}

/** The label a hover title gives: "Bags (B)" -> "Bags" (the key hint is noise when read aloud or on a phone). */
export function labelFromTitle(title: string): string {
  return title.replace(/\s*\([^)]{1,12}\)\s*$/, '').trim();
}

/** The aria-label for a control, or '' when it needs none (it has words, a label already, or nothing to go on). */
export function iconLabel(o: { text: string; title?: string | null; close?: boolean; aria?: string | null }): string {
  if (o.aria || !isIconOnly(o.text)) return '';
  if (o.title) return labelFromTitle(o.title);
  if (o.close) return 'Close';
  return '';
}

function visibleText(el: Element): string {
  let t = '';
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3) t += n.textContent ?? '';
    else if (n instanceof Element && !n.classList.contains('k') && !n.classList.contains('key')) t += visibleText(n);
  });
  return t;
}

const SEL = 'button, [role="button"]';

function labelOne(b: Element) {
  const label = iconLabel({ text: visibleText(b), title: b.getAttribute('title'), close: b.classList.contains('x') || b.hasAttribute('data-close'), aria: b.getAttribute('aria-label') });
  if (label) b.setAttribute('aria-label', label);
}

/** Label every icon-only button under `root` (and `root` itself) that has no accessible name yet. */
export function labelIcons(root: ParentNode) {
  if (root instanceof Element && root.matches(SEL)) labelOne(root);
  root.querySelectorAll(SEL).forEach(labelOne);
}

/** Keep labelling as panels re-render: only the nodes each mutation adds are visited. */
export function watchIconLabels(root: HTMLElement) {
  labelIcons(root);
  new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach((n) => n instanceof Element && labelIcons(n));
  }).observe(root, { childList: true, subtree: true });
}
