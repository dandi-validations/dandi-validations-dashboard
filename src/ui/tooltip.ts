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
  /** What a click does, said only until it pins the tooltip open. */
  hint?: string;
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
  /** Draws the tooltip shown again from its mark, when what it says has changed. */
  refresh(): void;
  hide(): void;
}

const OFFSET = 14;

export function createTooltip(tooltip: HTMLDivElement): Tooltip {
  /** What draws the tooltip shown again, where that can be done. */
  let redraw: (() => void) | null = null;

  function fill(content: TooltipContent, again: (() => void) | null = null): void {
    redraw = again;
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
    if (content.hint) tooltip.append(el("div", "tooltip-note tooltip-hint", content.hint));
    tooltip.hidden = false;
  }

  /** Where the tooltip was last placed. */
  let placed = { x: 0, y: 0 };

  function place(x: number, y: number): void {
    placed = { x, y };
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
    // Focus that went into the tooltip goes back to its mark, while the pin still keeps it from showing again.
    if (tooltip.contains(document.activeElement)) pinned?.focus();
    pinned = null;
    tooltip.classList.remove("pinned");
    tooltip.hidden = true;
  }

  function pin(target: HTMLElement, draw: () => void, x: number, y: number): void {
    draw();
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
      else pin(target, () => fill(content()), event.clientX, event.clientY);
    });
    target.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      const rect = target.getBoundingClientRect();
      if (pinned === target) unpin();
      else pin(target, () => fill(content()), rect.left + rect.width / 2, rect.bottom);
    });
  }

  function delegate(
    container: HTMLElement,
    find: (target: Element) => HTMLElement | null,
    content: (mark: HTMLElement) => TooltipContent,
    options: { pinnable?: boolean } = {},
  ): void {
    const markOf = (event: Event): HTMLElement | null => (event.target instanceof Element ? find(event.target) : null);
    const show = (mark: HTMLElement): void => {
      fill(content(mark), () => {
        // A mark drawn anew since, under a tooltip still pinned open, has nothing more to say.
        if (mark.isConnected) show(mark);
      });
    };
    // Marks can be drawn anew while the tooltip of one is pinned: a link's is then known by where it leads.
    const isPinned = (mark: HTMLElement): boolean =>
      pinned === mark ||
      (pinned !== null && !pinned.isConnected && pinned.getAttribute("href") === mark.getAttribute("href"));
    container.addEventListener("pointerover", (event) => {
      const mark = markOf(event);
      if (!mark || pinned !== null) return;
      show(mark);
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
      show(mark);
      const rect = mark.getBoundingClientRect();
      place(rect.left + rect.width / 2, rect.bottom);
    });
    container.addEventListener("focusout", hide);
    if (!options.pinnable) return;
    container.addEventListener("click", (event) => {
      const mark = markOf(event);
      if (!mark || !isPlainClick(event)) return;
      event.preventDefault();
      if (isPinned(mark)) {
        unpin();
        return;
      }
      // Enter on a link is a click too, at no place of its own.
      const rect = mark.getBoundingClientRect();
      const keyed = event.detail === 0;
      const [x, y] = keyed ? [rect.left + rect.width / 2, rect.bottom] : [event.clientX, event.clientY];
      pin(mark, () => show(mark), x, y);
      // The tooltip is far from its mark in the page, so the keyboard is taken to its links.
      if (keyed) tooltip.querySelector("a")?.focus();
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
    refresh() {
      if (tooltip.hidden || redraw === null) return;
      const focused = [...tooltip.querySelectorAll("a")].findIndex((link) => link === document.activeElement);
      redraw();
      place(placed.x, placed.y);
      if (focused >= 0) [...tooltip.querySelectorAll("a")].at(focused)?.focus();
    },
    hide() {
      unpin();
    },
  };
}
