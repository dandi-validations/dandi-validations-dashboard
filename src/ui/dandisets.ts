// Every Dandiset validated with the capsule tag, as a table: its capsule's status, its results by
// severity, the share of its files with issues and the peak memory of its run. Sortable by one column from
// its header, or by several from the gear's sort menu (src/ui/sortMenu.ts), searchable, and each row a link
// to the Dandiset's own view. The grid of the same Dandisets (src/ui/dandisetGrid.ts) shares its search and
// its order.
import type { Capsule } from "../lib/capsules";
import { formatCount, formatPercent, formatSize, plural } from "../lib/format";
import type { DandisetIssues } from "../lib/issues";
import { errorCount, issueCount } from "../lib/severity";
import { STATUSES } from "../lib/status";
import { clear, el, labelColumns } from "./dom";
import { dandisetLink, type DandisetLinks } from "./commonIssues";
import { meter, segmentedBar } from "./marks";
import { severityParts, statusTag } from "./palette";
import type { Tooltip } from "./tooltip";

export type SortKey = "dandiset" | "status" | "assets" | "issues" | "files" | "distinct" | "memory";

/** One column of an order: the first decides it, and each next one breaks the ties of those before. */
export interface Sort {
  key: SortKey;
  descending: boolean;
}

export interface DandisetRow {
  capsule: Capsule;
  /** Distinct issues in its results, or null when they were not read. */
  distinct: number | null;
}

export function dandisetRows(capsules: readonly Capsule[], state: readonly DandisetIssues[] | null): DandisetRow[] {
  const distinct = new Map(state?.map((line) => [line.dandisetId, line.issues.length]) ?? []);
  return capsules.map((capsule) => ({ capsule, distinct: distinct.get(capsule.dandisetId) ?? null }));
}

function filesShare(capsule: Capsule): number | null {
  return capsule.filesStreamed ? (capsule.filesWithIssues ?? 0) / capsule.filesStreamed : null;
}

/** The value each column sorts by; nothing sorts below everything, whichever the direction. */
function sortValue(row: DandisetRow, key: SortKey): number | string | null {
  const capsule = row.capsule;
  switch (key) {
    case "dandiset":
      return capsule.dandisetId;
    case "status":
      return STATUSES.indexOf(capsule.status);
    case "assets":
      return capsule.assets;
    case "issues":
      return capsule.severities ? errorCount(capsule.severities) * 1e9 + issueCount(capsule.severities) : null;
    case "files":
      return filesShare(capsule);
    case "distinct":
      return row.distinct;
    case "memory":
      return capsule.peakRssBytes;
  }
}

/** How `a` and `b` stand by one column. */
function compareBy(a: DandisetRow, b: DandisetRow, sort: Sort): number {
  const left = sortValue(a, sort.key);
  const right = sortValue(b, sort.key);
  if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
  const order = typeof left === "string" ? left.localeCompare(String(right)) : left - (right as number);
  return sort.descending ? -order : order;
}

/** The rows by each column of `sorts` in turn, and by ID where they all tie. */
export function sortRows(rows: readonly DandisetRow[], sorts: readonly Sort[]): DandisetRow[] {
  return [...rows].sort((a, b) => {
    for (const sort of sorts) {
      const order = compareBy(a, b, sort);
      if (order !== 0) return order;
    }
    return a.capsule.dandisetId.localeCompare(b.capsule.dandisetId);
  });
}

export function matchesDandiset(row: DandisetRow, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = `${row.capsule.dandisetId} ${row.capsule.status}`;
  return terms.every((term) => text.includes(term));
}

export interface SortColumn {
  key: SortKey;
  label: string;
  cls?: string;
  /** Whether it sorts descending when first picked. */
  first: boolean;
}

export const SORT_COLUMNS: readonly SortColumn[] = [
  { key: "dandiset", label: "Dandiset", first: false },
  { key: "status", label: "Status", first: false },
  { key: "assets", label: "Assets", cls: "num", first: true },
  { key: "issues", label: "Results by severity", first: true },
  { key: "files", label: "Assets with issues", first: true },
  { key: "distinct", label: "Distinct issues", cls: "num", first: true },
  { key: "memory", label: "Peak memory", cls: "num", first: true },
];

/** A header's click: turns its column around where the order has it, or else orders by that column alone. */
export function headerSorts(sorts: readonly Sort[], column: SortColumn): Sort[] {
  return sorts.some((sort) => sort.key === column.key)
    ? reverseSort(sorts, column.key)
    : [{ key: column.key, descending: column.first }];
}

/** A click on a column in the sort menu, as GitHub Projects' does: sorts by it after the others, or drops it. */
export function toggleSort(sorts: readonly Sort[], column: SortColumn): Sort[] {
  return sorts.some((sort) => sort.key === column.key)
    ? sorts.filter((sort) => sort.key !== column.key)
    : [...sorts, { key: column.key, descending: column.first }];
}

/** The order with one of its columns turned around, in its place. */
export function reverseSort(sorts: readonly Sort[], key: SortKey): Sort[] {
  return sorts.map((sort) => (sort.key === key ? { ...sort, descending: !sort.descending } : sort));
}

/** The Dandisets the search finds, in order. */
export function shownRows(rows: readonly DandisetRow[], query: string, sorts: readonly Sort[]): DandisetRow[] {
  return sortRows(
    rows.filter((row) => matchesDandiset(row, query)),
    sorts,
  );
}

/** What stands in for the Dandisets when none is shown, of `total` the tag has. */
export function emptyMessage(total: number): string {
  return total === 0 ? "No Dandiset has been validated with this capsule tag yet." : "No Dandiset matches.";
}

function headerCell(column: SortColumn, sorts: readonly Sort[], onSort: (sorts: Sort[]) => void): HTMLTableCellElement {
  const index = sorts.findIndex((sort) => sort.key === column.key);
  const sort = index < 0 ? null : sorts[index];
  const sortButton = el(
    "button",
    "sort-btn",
    column.label,
    el("span", "sort-arrow", sort ? (sort.descending ? "↓" : "↑") : ""),
    // Which column of the order it is, once there is more than one.
    sort && sorts.length > 1 ? el("span", "sort-rank", String(index + 1)) : null,
  );
  sortButton.type = "button";
  sortButton.addEventListener("click", () => onSort(headerSorts(sorts, column)));
  const cell = el("th", column.cls, sortButton);
  cell.scope = "col";
  cell.dataset.label = column.label;
  cell.classList.toggle("sorted", sort !== null);
  // aria-sort belongs on one header at a time: the column that leads the order.
  cell.setAttribute("aria-sort", sort && index === 0 ? (sort.descending ? "descending" : "ascending") : "none");
  return cell;
}

function resultsCell(capsule: Capsule, tooltip: Tooltip): HTMLTableCellElement {
  if (capsule.severities === null) return el("td", "none", "No results");
  const issues = issueCount(capsule.severities);
  return el(
    "td",
    "results-cell",
    segmentedBar(severityParts(capsule.severities), tooltip, `Issues of ${capsule.dandisetId}`),
    el("span", "cell-sub", issues === 0 ? "No issues" : plural(issues, "issue result")),
  );
}

function filesCell(capsule: Capsule): HTMLTableCellElement {
  if (!capsule.filesStreamed) return el("td", "none", "–");
  const withIssues = capsule.filesWithIssues ?? 0;
  return el(
    "td",
    "share-cell",
    meter(
      withIssues,
      capsule.filesStreamed,
      formatPercent(withIssues, capsule.filesStreamed),
      `${formatCount(withIssues)} of ${formatCount(capsule.filesStreamed)} streamed assets have issues`,
    ),
  );
}

function rowOf(row: DandisetRow, links: DandisetLinks, tooltip: Tooltip): HTMLTableRowElement {
  const capsule = row.capsule;
  return el(
    "tr",
    null,
    el("td", "dandiset-cell", dandisetLink(links, capsule.dandisetId)),
    el("td", null, statusTag(capsule.status)),
    el("td", "num", capsule.assets === null ? "–" : formatCount(capsule.assets)),
    resultsCell(capsule, tooltip),
    filesCell(capsule),
    el("td", "num", row.distinct === null ? "–" : formatCount(row.distinct)),
    el("td", "num", capsule.peakRssBytes === null ? "–" : formatSize(capsule.peakRssBytes)),
  );
}

/** The table of the Dandisets shown, already searched and ordered by `shownRows`; nothing when there are none. */
export function renderDandisetsTable(
  table: HTMLTableElement,
  shown: readonly DandisetRow[],
  sorts: readonly Sort[],
  onSort: (sorts: Sort[]) => void,
  links: DandisetLinks,
  tooltip: Tooltip,
): void {
  clear(table);
  if (shown.length === 0) return;
  const head = el("tr", null, ...SORT_COLUMNS.map((column) => headerCell(column, sorts, onSort)));
  table.append(el("thead", null, head), el("tbody", null, ...shown.map((row) => rowOf(row, links, tooltip))));
  labelColumns(table);
}
