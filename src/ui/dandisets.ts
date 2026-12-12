// Every Dandiset validated with the capsule tag: its capsule's status, its results by severity,
// the share of its files with issues and what the run took. Sortable, searchable, and each row a
// link to the Dandiset's own view.
import type { Capsule } from "../lib/capsules";
import { formatCount, formatDuration, formatPercent, formatSize, plural } from "../lib/format";
import type { DandisetIssues } from "../lib/issues";
import { errorCount, issueCount } from "../lib/severity";
import { STATUSES } from "../lib/status";
import { clear, el, externalLink, labelColumns } from "./dom";
import { dandisetLink, type DandisetLinks } from "./commonIssues";
import { meter, segmentedBar } from "./marks";
import { severityParts, statusTag } from "./palette";
import type { Tooltip } from "./tooltip";

export type SortKey = "dandiset" | "status" | "assets" | "issues" | "files" | "distinct" | "time" | "memory";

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
    case "time":
      return capsule.wallClockSeconds;
    case "memory":
      return capsule.peakRssBytes;
  }
}

export function sortRows(rows: readonly DandisetRow[], sort: Sort): DandisetRow[] {
  const direction = sort.descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const left = sortValue(a, sort.key);
    const right = sortValue(b, sort.key);
    if (left === null || right === null) {
      if (left === right) return a.capsule.dandisetId.localeCompare(b.capsule.dandisetId);
      return left === null ? 1 : -1;
    }
    const order = typeof left === "string" ? left.localeCompare(String(right)) : left - (right as number);
    return order * direction || a.capsule.dandisetId.localeCompare(b.capsule.dandisetId);
  });
}

export function matchesDandiset(row: DandisetRow, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = `${row.capsule.dandisetId} ${row.capsule.status}`;
  return terms.every((term) => text.includes(term));
}

const COLUMNS: { key: SortKey; label: string; cls?: string; first: boolean }[] = [
  { key: "dandiset", label: "Dandiset", first: false },
  { key: "status", label: "Status", first: false },
  { key: "assets", label: "Assets", cls: "num", first: true },
  { key: "issues", label: "Results by severity", first: true },
  { key: "files", label: "Files with issues", first: true },
  { key: "distinct", label: "Distinct issues", cls: "num", first: true },
  { key: "time", label: "Run time", cls: "num", first: true },
  { key: "memory", label: "Peak memory", cls: "num", first: true },
];

function headerCell(column: (typeof COLUMNS)[number], sort: Sort, onSort: (sort: Sort) => void): HTMLTableCellElement {
  const active = sort.key === column.key;
  const sortButton = el(
    "button",
    "sort-btn",
    column.label,
    el("span", "sort-arrow", active ? (sort.descending ? "↓" : "↑") : ""),
  );
  sortButton.type = "button";
  sortButton.addEventListener("click", () =>
    onSort({ key: column.key, descending: active ? !sort.descending : column.first }),
  );
  const cell = el("th", column.cls, sortButton);
  cell.scope = "col";
  cell.setAttribute("aria-sort", active ? (sort.descending ? "descending" : "ascending") : "none");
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
      `${formatCount(withIssues)} of ${formatCount(capsule.filesStreamed)} streamed files have issues`,
    ),
    el("span", "cell-sub", `${formatCount(withIssues)} of ${formatCount(capsule.filesStreamed)}`),
  );
}

function rowOf(row: DandisetRow, links: DandisetLinks, tooltip: Tooltip): HTMLTableRowElement {
  const capsule = row.capsule;
  const run = capsule.runUrl ? externalLink(capsule.runUrl, "Run", "run-link") : null;
  return el(
    "tr",
    null,
    el("td", "dandiset-cell", dandisetLink(links, capsule.dandisetId)),
    el("td", null, statusTag(capsule.status)),
    el("td", "num", capsule.assets === null ? "–" : formatCount(capsule.assets)),
    resultsCell(capsule, tooltip),
    filesCell(capsule),
    el("td", "num", row.distinct === null ? "–" : formatCount(row.distinct)),
    el(
      "td",
      "num",
      capsule.wallClockSeconds === null ? "–" : formatDuration(capsule.wallClockSeconds),
      run ? el("span", "cell-sub", run) : null,
    ),
    el("td", "num", capsule.peakRssBytes === null ? "–" : formatSize(capsule.peakRssBytes)),
  );
}

export function renderDandisetsTable(
  table: HTMLTableElement,
  empty: HTMLParagraphElement,
  rows: readonly DandisetRow[],
  query: string,
  sort: Sort,
  onSort: (sort: Sort) => void,
  links: DandisetLinks,
  tooltip: Tooltip,
): void {
  clear(table);
  const shown = sortRows(
    rows.filter((row) => matchesDandiset(row, query)),
    sort,
  );
  empty.hidden = shown.length > 0;
  empty.textContent =
    rows.length === 0 ? "No Dandiset has been validated with this capsule tag yet." : "No Dandiset matches.";
  if (shown.length === 0) return;
  const head = el("tr", null, ...COLUMNS.map((column) => headerCell(column, sort, onSort)));
  table.append(el("thead", null, head), el("tbody", null, ...shown.map((row) => rowOf(row, links, tooltip))));
  labelColumns(table);
}
