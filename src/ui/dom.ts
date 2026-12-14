// Small DOM builders over @brain-bbqs/ui's `h`. Every dynamic string reaches the page as text.
import { h } from "@brain-bbqs/ui";

export type Child = Node | string | number | null | undefined | false;

/** An element with its class and children, strings becoming text nodes. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = h(tag, cls ?? null);
  append(node, ...children);
  return node;
}

export function append(parent: Node, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(typeof child === "object" ? child : document.createTextNode(String(child)));
  }
}

/** A link to elsewhere, opened in a new tab. */
export function externalLink(href: string, text: string, cls?: string): HTMLAnchorElement {
  const link = el("a", cls, text);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

/** Empties an element. */
export function clear(node: Element): void {
  node.replaceChildren();
}

/** A plain click on a link to another view of this page, rather than one meant for a new tab. */
export function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** Follows a link to another view of this page in place on a plain click; any other click (a new
 * tab, a new window) is the browser's, to the link's own href. */
export function followInPlace(link: HTMLAnchorElement, open: () => void): HTMLAnchorElement {
  link.addEventListener("click", (event) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    open();
  });
  return link;
}

/** Names each cell by its column's header (its `data-label`, or else its text less a sort's arrow), which a
 * narrow screen shows beside the value once the table's rows are stacked (see .data-table in src/style.css). */
export function labelColumns(table: HTMLTableElement): void {
  const headers = [...table.querySelectorAll<HTMLElement>("thead th")].map(
    (th) => th.dataset.label ?? th.textContent.replace(/[↑↓]/g, "").trim(),
  );
  for (const row of table.querySelectorAll("tbody tr")) {
    [...row.children].forEach((cell, index) => {
      if (headers[index]) (cell as HTMLElement).dataset.label = headers[index];
    });
  }
}
