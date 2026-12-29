// The one tooltip every mark shares: shown on hover and on keyboard focus, never the only place a
// value can be read (each also sits in a table, a list or a label). A mark bound to be pinnable keeps
// its tooltip open on a click (or Enter), so that its text can be selected and copied, until a click
// anywhere else, the mark clicked again, or Escape.
import { clear, el, isPlainClick } from "./dom";

/** Text, or text and links (followed once the tooltip is pinned open), in the order they read. */
export type TooltipText = string | readonly (string | Node)[];

export interface TooltipRow {
  value: string;
  label: TooltipText;
  /** A class drawing the row's key in the series' color. */
  key?: string;
}

export interface TooltipContent {
  title: string;
  rows: TooltipRow[];
  note?: TooltipText;
}

function parts(text: TooltipText): readonly (string | Node)[] {
  return typeof text === "string" ? [text] : text;
}

/** A tooltip's text as plain text, its links read as their words, for an accessible name. */
export function plainText(text: TooltipText): string {
  return parts(text)
    .map((part) => (typeof part === "string" ? part : (part.textContent ?? "")))
    .join("");
}

export interface Tooltip {
  bind(target: HTMLElement, content: () => TooltipContent, options?: { pinnable?: boolean }): void;
  /**
   * Binds every element of a container that `find` picks out of what the pointer or focus is on, with one
   * set of listeners on the container rather than one on each: for a container of thousands of marks.
   * A pinnable mark that is a link is followed only by a click meant for a new tab.
   */
  delegate(
    container: HTMLElement,
    find: (target: Element) => HTMLElement | null,
    content: (mark: HTMLElement) => TooltipContent,
    options?: { pinnable?: boolean },
  ): void;
  hide(): void;
}

const OFFSET = 14;

export function createTooltip(tooltip: HTMLDivElement): Tooltip {
  function fill(content: TooltipContent): void {
    clear(tooltip);
    tooltip.append(el("div", "tooltip-title", content.title));
    for (const row of content.rows) {
      tooltip.append(
        el(
          "div",
          "tooltip-row",
          row.key ? el("span", `tooltip-key ${row.key}`) : null,
          el("strong", "tooltip-value", row.value),
          el("span", "tooltip-label", ...parts(row.label)),
        ),
      );
    }
    if (content.note) tooltip.append(el("div", "tooltip-note", ...parts(content.note)));
    tooltip.hidden = false;
  }

  function place(x: number, y: number): void {
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.max(8, Math.min(x + OFFSET, window.innerWidth - width - 8));
    const top = y + OFFSET + height > window.innerHeight ? y - height - OFFSET : y + OFFSET;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(8, top)}px`;
  }

  /** The mark whose tooltip is pinned open, which hovering or focusing another leaves be. */
  let pinned: HTMLElement | null = null;

  /** Hides the tooltip, unless it is pinned. */
  function hide(): void {
    if (pinned === null) tooltip.hidden = true;
  }

  function unpin(): void {
    pinned = null;
    tooltip.classList.remove("pinned");
    tooltip.hidden = true;
  }

  function pin(target: HTMLElement, content: TooltipContent, x: number, y: number): void {
    fill(content);
    place(x, y);
    pinned = target;
    tooltip.classList.add("pinned");
  }

  function bind(target: HTMLElement, content: () => TooltipContent, options: { pinnable?: boolean } = {}): void {
    target.addEventListener("pointerenter", (event) => {
      if (pinned !== null) return;
      fill(content());
      place(event.clientX, event.clientY);
    });
    target.addEventListener("pointermove", (event) => {
      if (pinned === null) place(event.clientX, event.clientY);
    });
    target.addEventListener("pointerleave", hide);
    target.addEventListener("focus", () => {
      if (pinned !== null) return;
      fill(content());
      const rect = target.getBoundingClientRect();
      place(rect.left + rect.width / 2, rect.bottom);
    });
    target.addEventListener("blur", hide);
    if (!options.pinnable) return;
    target.addEventListener("click", (event) => {
      if (pinned === target) unpin();
      else pin(target, content(), event.clientX, event.clientY);
    });
    target.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      const rect = target.getBoundingClientRect();
      if (pinned === target) unpin();
      else pin(target, content(), rect.left + rect.width / 2, rect.bottom);
    });
  }

  function delegate(
    container: HTMLElement,
    find: (target: Element) => HTMLElement | null,
    content: (mark: HTMLElement) => TooltipContent,
    options: { pinnable?: boolean } = {},
  ): void {
    const markOf = (event: Event): HTMLElement | null => (event.target instanceof Element ? find(event.target) : null);
    container.addEventListener("pointerover", (event) => {
      const mark = markOf(event);
      if (!mark || pinned !== null) return;
      fill(content(mark));
      place(event.clientX, event.clientY);
    });
    container.addEventListener("pointermove", (event) => {
      if (markOf(event) && pinned === null) place(event.clientX, event.clientY);
    });
    container.addEventListener("pointerout", (event) => {
      const next = event.relatedTarget instanceof Element ? find(event.relatedTarget) : null;
      if (next === null) hide();
    });
    container.addEventListener("focusin", (event) => {
      const mark = markOf(event);
      if (!mark || pinned !== null) return;
      fill(content(mark));
      const rect = mark.getBoundingClientRect();
      place(rect.left + rect.width / 2, rect.bottom);
    });
    container.addEventListener("focusout", hide);
    if (!options.pinnable) return;
    container.addEventListener("click", (event) => {
      const mark = markOf(event);
      if (!mark || !isPlainClick(event)) return;
      event.preventDefault();
      if (pinned === mark) {
        unpin();
        return;
      }
      // Enter on a link is a click too, at no place of its own.
      const rect = mark.getBoundingClientRect();
      const keyed = event.detail === 0;
      pin(mark, content(mark), keyed ? rect.left + rect.width / 2 : event.clientX, keyed ? rect.bottom : event.clientY);
    });
  }

  window.addEventListener("scroll", hide, { passive: true });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") unpin();
  });
  // A click anywhere but on the pinned tooltip or its mark lets it go.
  document.addEventListener("click", (event) => {
    if (pinned === null || !(event.target instanceof Node)) return;
    if (!tooltip.contains(event.target) && !pinned.contains(event.target)) unpin();
  });
  return {
    bind,
    delegate,
    hide() {
      unpin();
    },
  };
}
