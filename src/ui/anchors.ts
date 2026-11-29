/** Spread onto an element so animations can find it: <div {...anchor("deck")} /> */
export function anchor(id: string) {
  return { "data-anchor": id };
}

/** First anchor in the list that is currently rendered (and visible). */
export function findAnchor(ids: string[]): HTMLElement | null {
  for (const id of ids) {
    const el = document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(id)}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 || r.height > 0) return el;
    }
  }
  return null;
}
