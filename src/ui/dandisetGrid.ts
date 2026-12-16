// The Dandisets of a capsule tag as a grid of square tiles, one each, as many to a row as fit: the hundreds a
// tag has at a glance, each tile colored as the gear says, named with its figures on hover and focus,
// labelled with its ID once tiles are large enough, and opening the Dandiset's own view.
import { LABELLED_TILE, categoryOf, countCategories, type Coloring } from "../lib/dandisetGrid";
import { formatCount, formatPercent, formatSize } from "../lib/format";
import { ISSUE_SEVERITIES, issueCount, severityKey, severityLabel } from "../lib/severity";
import { statusLabel } from "../lib/status";
import type { DandisetLinks } from "./commonIssues";
import type { DandisetRow } from "./dandisets";
import { clear, el, isPlainClick } from "./dom";
import { swatch } from "./marks";
import { severityClass, statusClass } from "./palette";
import { plainText, type Tooltip, type TooltipContent, type TooltipRow } from "./tooltip";

/**
 * What a Dandiset's tile says on hover: what the table's row gives, one figure a line. Its capsule's
 * status is named only where there are no results to show for it; results say it completed.
 */
export function describeDandiset(row: DandisetRow): TooltipContent {
  const { capsule } = row;
  const rows: TooltipRow[] = [];
  if (capsule.severities === null) {
    rows.push({ key: statusClass(capsule.status), value: statusLabel(capsule.status), label: "capsule, no results" });
  } else if (issueCount(capsule.severities) === 0) {
    rows.push({ value: "No issues", label: "" });
  } else {
    const counts = capsule.severities;
    for (const severity of ISSUE_SEVERITIES) {
      const count = counts[severityKey(severity)];
      if (count > 0)
        rows.push({ key: severityClass(severity), value: formatCount(count), label: severityLabel(severity) });
    }
  }
  if (capsule.filesStreamed) {
    const withIssues = capsule.filesWithIssues ?? 0;
    rows.push({
      value: formatPercent(withIssues, capsule.filesStreamed),
      label: `of ${formatCount(capsule.filesStreamed)} assets with issues`,
    });
  }
  if (row.distinct !== null) {
    rows.push({ value: formatCount(row.distinct), label: row.distinct === 1 ? "distinct issue" : "distinct issues" });
  }
  if (capsule.peakRssBytes !== null) rows.push({ value: formatSize(capsule.peakRssBytes), label: "peak memory" });
  return { title: `Dandiset ${capsule.dandisetId}`, rows };
}

/** The tooltip's figures in a line, for a tile's accessible name. */
function spoken(content: TooltipContent): string {
  return `${content.title}: ${content.rows.map((row) => `${row.value} ${plainText(row.label)}`.trim()).join(", ")}`;
}

/** What the colors of the tiles shown say, with how many tiles each is on. */
export function renderGridLegend(legend: HTMLElement, rows: readonly DandisetRow[], coloring: Coloring): void {
  clear(legend);
  for (const { category, count } of countCategories(
    rows.map((row) => row.capsule),
    coloring,
  )) {
    legend.append(
      el("span", "legend-item", swatch(category.cls), category.label, el("span", "legend-count", formatCount(count))),
    );
  }
}

export interface DandisetGrid {
  /** Draws a tile for each of these Dandisets, in their order, colored by `coloring`. */
  render(rows: readonly DandisetRow[], coloring: Coloring): void;
  /** Sizes the tiles, `size` pixels square, labelling them once they have room. */
  resize(size: number): void;
}

export function createDandisetGrid(
  list: HTMLUListElement,
  legend: HTMLElement,
  links: DandisetLinks,
  tooltip: Tooltip,
): DandisetGrid {
  let rowOf = new WeakMap<Element, DandisetRow>();
  // One tooltip and one click handler for every tile, rather than one each of the hundreds.
  tooltip.delegate(
    list,
    (target) => target.closest<HTMLElement>(".dandiset-tile"),
    (tile) => describeDandiset(rowOf.get(tile) as DandisetRow),
  );
  list.addEventListener("click", (event) => {
    const tile = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(".dandiset-tile") : null;
    const row = tile ? rowOf.get(tile) : undefined;
    if (row === undefined || !isPlainClick(event)) return;
    event.preventDefault();
    tooltip.hide();
    links.open(row.capsule.dandisetId);
  });

  function tileOf(row: DandisetRow, coloring: Coloring): HTMLLIElement {
    const id = row.capsule.dandisetId;
    const category = categoryOf(row.capsule, coloring);
    const tile = el("a", `dandiset-tile ${category.cls}`, el("span", "tile-label", id));
    tile.href = links.href(id);
    tile.setAttribute("aria-label", spoken(describeDandiset(row)));
    rowOf.set(tile, row);
    return el("li", null, tile);
  }

  return {
    render(rows, coloring) {
      rowOf = new WeakMap();
      list.replaceChildren(...rows.map((row) => tileOf(row, coloring)));
      renderGridLegend(legend, rows, coloring);
    },
    resize(size) {
      list.style.setProperty("--tile", `${size}px`);
      list.classList.toggle("labelled", size >= LABELLED_TILE);
    },
  };
}
