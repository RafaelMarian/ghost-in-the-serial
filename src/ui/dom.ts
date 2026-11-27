// Small DOM helpers shared by the panels.

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export const hex2 = (v: number): string => (v & 0xff).toString(16).toUpperCase().padStart(2, '0');
export const hex4 = (v: number): string => (v & 0xffff).toString(16).toUpperCase().padStart(4, '0');
export const bin8 = (v: number): string => (v & 0xff).toString(2).padStart(8, '0');

/** Restart the ghost afterimage animation by alternating between two identical keyframes. */
export function flash(node: HTMLElement): void {
  const useA = !node.classList.contains('ghost-a');
  node.classList.remove('ghost-a', 'ghost-b');
  node.classList.add(useA ? 'ghost-a' : 'ghost-b');
}

/** Set a cell's text; mark it (bold + ghost) when it changed. */
export function setCell(node: HTMLElement, text: string, changed: boolean): void {
  if (node.textContent !== text) node.textContent = text;
  node.classList.toggle('changed', changed);
  if (changed) flash(node);
}

/** Create a panel section with a heading and return the body element. */
export function panelBody(root: HTMLElement, title: string, hint?: string): HTMLElement {
  root.classList.add('panel');
  root.append(el('h2', 'panel-title', title));
  if (hint) root.append(el('p', 'panel-hint', hint));
  const body = el('div', 'panel-body');
  root.append(body);
  return body;
}
