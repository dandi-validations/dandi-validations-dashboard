// The issues by Dandiset grid: a row per common issue, a column per Dandiset, each cell shaded by
// the share of the Dandiset's files that have the issue, and a link to them.
import { formatCount, formatPercent, nounFor, plural } from "../lib/format";
import { SHARE_BIN_LABELS, shareBin, shareClass, type Matrix, type MatrixCell } from "../lib/matrix";
import { severityLabel } from "../lib/severity";
import type { CommonIssue } from "../lib/issues";
import { clear, el, followInPlace } from "./dom";
import { renderLegend, swatch } from "./marks";
import { severityClass } from "./palette";
import type { DandisetLinks } from "./dandisetLinks";
import type { Tooltip } from "./tooltip";

export function renderMatrixLegend(container: HTMLElement): void {
  renderLegend(container, [
    ...SHARE_BIN_LABELS.map((label, bin) => ({ cls: shareClass(bin), label })),
    { cls: "heat-none", label: "None" },
  ]);
}

function describeCell(issue: CommonIssue, cell: MatrixCell): string {
  const share = cell.share === null ? "" : `, ${formatPercent(cell.share, 1)} of its assets`;
  return `${cell.dandisetId}: ${plural(cell.results, "result")} of ${issue.issue} in ${plural(cell.files, "asset")}${share}`;
}

function cellLink(issue: CommonIssue, cell: MatrixCell, links: DandisetLinks, tooltip: Tooltip): HTMLAnchorElement {
  const link = el("a", `cell ${shareClass(shareBin(cell.share))}`);
  link.href = links.href(cell.dandisetId, issue.issue);
  link.setAttribute("aria-label", describeCell(issue, cell));
  followInPlace(link, () => links.open(cell.dandisetId, issue.issue));
  tooltip.bind(link, () => ({
    title: `${cell.dandisetId} · ${issue.issue}`,
    rows: [
      ...(cell.share === null ? [] : [{ value: formatPercent(cell.share, 1), label: "of its assets" }]),
      { value: formatCount(cell.files), label: nounFor(cell.files, "asset") },
      { value: formatCount(cell.results), label: nounFor(cell.results, "result") },
    ],
    note: `${severityLabel(issue.severity)} · ${issue.validator}`,
  }));
  return link;
}

export function renderMatrix(
  table: HTMLTableElement,
  empty: HTMLParagraphElement,
  count: HTMLSpanElement,
  matrix: Matrix,
  shownOf: number,
  links: DandisetLinks,
  tooltip: Tooltip,
): void {
  clear(table);
  const visible = matrix.rows.length > 0 && matrix.dandisets.length > 0;
  empty.hidden = visible;
  empty.textContent =
    matrix.dandisets.length === 0
      ? "No Dandiset's results have been read for this capsule tag."
      : "No issue matches the filters.";
  count.textContent = visible
    ? `Top ${formatCount(matrix.rows.length)} of ${formatCount(shownOf)} by ${plural(matrix.dandisets.length, "Dandiset")}`
    : "";
  if (!visible) return;
  const corner = el("th", "corner", "Issue");
  corner.scope = "col";
  const columns = matrix.dandisets.map((id) => {
    const head = el("th", "col-head");
    head.scope = "col";
    const link = el("a", null, id);
    link.href = links.href(id);
    followInPlace(link, () => links.open(id));
    head.append(link);
    return head;
  });
  const rows = matrix.rows.map((row) => {
    const name = el("span", "row-name", row.issue.issue);
    name.title = row.issue.issue;
    const head = el("th", "row-head", swatch(severityClass(row.issue.severity)), name);
    head.scope = "row";
    const cells = row.cells.map((cell) =>
      el("td", null, cell === null ? el("span", "cell heat-none") : cellLink(row.issue, cell, links, tooltip)),
    );
    return el("tr", null, head, ...cells);
  });
  table.append(el("thead", null, el("tr", null, corner, ...columns)), el("tbody", null, ...rows));
}
