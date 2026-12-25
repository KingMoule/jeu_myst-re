/** Set (or clear, with null) a menu entry's badge, `data-badge`: a count ("3") or a notice ("!"). Touches the DOM only when it changes. */
export function setBadge(el: Element | null, v: string | null) {
  if (!el || el.getAttribute('data-badge') === v) return;
  if (v == null) el.removeAttribute('data-badge');
  else el.setAttribute('data-badge', v);
}
