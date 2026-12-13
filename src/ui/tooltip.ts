// The one tooltip every mark shares: shown on hover and on keyboard focus, never the only place a
// value can be read (each also sits in a table, a list or a label).
import { clear, el } from "./dom";

export interface TooltipRow {
  value: string;
  label: string;
  /** A class drawing the row's key in the series' color. */
  key?: string;
}

export interface TooltipContent {
  title: string;
  rows: TooltipRow[];
  note?: string;
}

export interface Tooltip {
  bind(target: HTMLElement, content: () => TooltipContent): void;
  /**
   * Binds every element of a container that `find` picks out of what the pointer or focus is on, with one
   * set of listeners on the container rather than one on each: for a container of thousands of marks.
   */
  delegate(
    container: HTMLElement,
    find: (target: Element) => HTMLElement | null,
    content: (mark: HTMLElement) => TooltipContent,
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
          el("span", "tooltip-label", row.label),
        ),
      );
    }
    if (content.note) tooltip.append(el("div", "tooltip-note", content.note));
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

  function hide(): void {
    tooltip.hidden = true;
  }

  function bind(target: HTMLElement, content: () => TooltipContent): void {
    target.addEventListener("pointerenter", (event) => {
      fill(content());
      place(event.clientX, event.clientY);
    });
    target.addEventListener("pointermove", (event) => place(event.clientX, event.clientY));
    target.addEventListener("pointerleave", hide);
    target.addEventListener("focus", () => {
      fill(content());
      const rect = target.getBoundingClientRect();
      place(rect.left + rect.width / 2, rect.bottom);
    });
    target.addEventListener("blur", hide);
  }

  function delegate(
    container: HTMLElement,
    find: (target: Element) => HTMLElement | null,
    content: (mark: HTMLElement) => TooltipContent,
  ): void {
    const markOf = (event: Event): HTMLElement | null => (event.target instanceof Element ? find(event.target) : null);
    container.addEventListener("pointerover", (event) => {
      const mark = markOf(event);
      if (!mark) return;
      fill(content(mark));
      place(event.clientX, event.clientY);
    });
    container.addEventListener("pointermove", (event) => {
      if (markOf(event)) place(event.clientX, event.clientY);
    });
    container.addEventListener("pointerout", (event) => {
      const next = event.relatedTarget instanceof Element ? find(event.relatedTarget) : null;
      if (next === null) hide();
    });
    container.addEventListener("focusin", (event) => {
      const mark = markOf(event);
      if (!mark) return;
      fill(content(mark));
      const rect = mark.getBoundingClientRect();
      place(rect.left + rect.width / 2, rect.bottom);
    });
    container.addEventListener("focusout", hide);
  }

  window.addEventListener("scroll", hide, { passive: true });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });
  return { bind, delegate, hide };
}
