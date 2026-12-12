// The marks the dashboard draws, plain HTML styled by src/style.css: thin segmented bars for a
// whole split into parts, meters for a share of a whole, the tall bar of one Dandiset's results,
// and the legends and swatches that name their colors.
import { formatCount, formatPercent } from "../lib/format";
import { clear, el } from "./dom";
import type { Tooltip, TooltipRow } from "./tooltip";

export interface Part {
  /** The class that colors it, e.g. `sev-error` or `status-failed`. */
  cls: string;
  label: string;
  value: number;
}

/** A small square in a part's color, beside the text that names it. */
export function swatch(cls: string): HTMLSpanElement {
  const node = el("span", `swatch ${cls}`);
  node.setAttribute("aria-hidden", "true");
  return node;
}

/** The names of a figure's colors, in the order its parts are drawn. */
export function renderLegend(container: HTMLElement, items: readonly Pick<Part, "cls" | "label">[]): void {
  clear(container);
  for (const item of items) container.append(el("span", "legend-item", swatch(item.cls), item.label));
}

function describe(parts: readonly Part[], total: number): string {
  return parts
    .map((part) => `${formatCount(part.value)} ${part.label.toLowerCase()} (${formatPercent(part.value, total)})`)
    .join(", ");
}

/**
 * A thin bar split into its parts, with no text of its own: the row it sits in gives the figures.
 * A part at zero draws nothing. Each part's name, amount and share is in its tooltip and the bar's
 * accessible name.
 */
export function segmentedBar(parts: readonly Part[], tooltip: Tooltip | null, title: string): HTMLElement {
  const shown = parts.filter((part) => part.value > 0);
  const total = shown.reduce((sum, part) => sum + part.value, 0);
  const bar = el("div", "segbar");
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", total > 0 ? `${title}: ${describe(shown, total)}` : `${title}: none`);
  if (total === 0) bar.classList.add("empty");
  for (const part of shown) {
    const segment = el("span", `segment ${part.cls}`);
    segment.style.flexGrow = String(part.value);
    tooltip?.bind(segment, () => ({
      title,
      rows: shown.map((each): TooltipRow => ({
        key: each.cls,
        value: formatCount(each.value),
        label: `${each.label} · ${formatPercent(each.value, total)}`,
      })),
    }));
    bar.append(segment);
  }
  return bar;
}

/** A share of a whole as a bar on a track, with its figure beside it. */
export function meter(value: number, whole: number, figure: string, label: string): HTMLElement {
  const share = whole > 0 ? Math.max(0, Math.min(1, value / whole)) : 0;
  const track = el("span", "meter-track");
  const fill = el("span", "meter-fill");
  fill.style.width = `${(share * 100).toFixed(2)}%`;
  if (value > 0 && share < 0.02) fill.classList.add("sliver");
  track.append(fill);
  track.setAttribute("aria-hidden", "true");
  const node = el("span", "meter", track, el("span", "meter-figure", figure));
  node.setAttribute("title", label);
  return node;
}

/**
 * One whole split into its parts at a glance: each part a block, its amount printed inside when it
 * fits. Its legend names the parts; the tooltip and accessible name carry every figure.
 */
export function tallBar(parts: readonly Part[], tooltip: Tooltip | null, title: string): HTMLElement {
  const shown = parts.filter((part) => part.value > 0);
  const total = shown.reduce((sum, part) => sum + part.value, 0);
  const bar = el("div", "tallbar");
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", total > 0 ? `${title}: ${describe(shown, total)}` : `${title}: none`);
  for (const part of shown) {
    const label = el("span", "tallbar-label", formatCount(part.value));
    const block = el("span", `tallbar-block ${part.cls}`, label);
    block.style.flexGrow = String(part.value);
    tooltip?.bind(block, () => ({
      title,
      rows: [
        { key: part.cls, value: formatCount(part.value), label: `${part.label} · ${formatPercent(part.value, total)}` },
      ],
    }));
    bar.append(block);
  }
  return bar;
}

/** Hides each tall-bar label that does not fit its block, rather than letting the block clip it. */
export function fitTallBarLabels(bar: HTMLElement): void {
  for (const label of bar.querySelectorAll<HTMLElement>(".tallbar-label")) {
    const block = label.parentElement as HTMLElement;
    label.hidden = label.scrollWidth + 12 > block.clientWidth;
  }
}

/** One figure of a row of totals: its label over its value, and a line under it only where one
 * adds something the value does not say. */
export function statTile(label: string, value: string, sub?: string): HTMLElement {
  return el(
    "div",
    "stat-tile",
    el("div", "stat-label", label),
    el("div", "stat-value", value),
    sub ? el("div", "stat-sub", sub) : null,
  );
}
