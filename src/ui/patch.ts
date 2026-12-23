/**
 * Redraws html in place: what is already on the page stays the same element, and only its text and attributes change. For
 * a window drawn again while the player uses it (the Kiln's, each second): a press that spans a redraw still counts, and
 * focus, scroll and transitions are kept. Loaded by the page only.
 */

/** What makes two nodes the same one: the tag, the first class, and the data-* (each button of a list has its own). */
function keyOf(n: Node): string {
  const attrs = (n as Element).attributes;
  if (!attrs) return n.nodeName;
  let key = n.nodeName;
  for (const { name, value } of attrs) if (name === 'class' ? value : name.startsWith('data-')) key += ` ${name}=${name === 'class' ? value.split(' ')[0] : value}`;
  return key;
}

/** Makes the children of `from` those of `to` (which is used up). What both hold must stand in the same order in both. */
export function patchChildren(from: Node, to: Node): void {
  let at = from.firstChild;
  for (const want of [...to.childNodes]) {
    const key = keyOf(want);
    let hit = at;
    // (a text is only ever the very next one: looking further would throw away the elements before it)
    while (hit && keyOf(hit) !== key) hit = want.nodeName === '#text' ? null : hit.nextSibling;
    if (!hit) {
      from.insertBefore(want, at);
      continue;
    }
    while (at && at !== hit) {
      const next: ChildNode | null = at.nextSibling;
      from.removeChild(at);
      at = next;
    }
    at = hit.nextSibling;
    if (hit.nodeValue !== want.nodeValue) hit.nodeValue = want.nodeValue;
    if ((want as Element).attributes) (patchAttributes(hit as unknown as Element, want as Element), patchChildren(hit, want));
  }
  while (at) {
    const next: ChildNode | null = at.nextSibling;
    from.removeChild(at);
    at = next;
  }
}

function patchAttributes(from: Element, to: Element): void {
  for (const { name } of [...from.attributes]) if (!to.hasAttribute(name)) from.removeAttribute(name);
  for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
}

/** `el.innerHTML = html`, in place. */
export function patchHtml(el: Element, html: string): void {
  const t = document.createElement('template');
  t.innerHTML = html;
  patchChildren(el, t.content);
}
