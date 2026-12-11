// The capsule tags of the records' summary, the picker for the one everything below is about, and
// that tag at a glance.
import { parseCapsuleTag } from "../lib/capsuleTag";
import {
  formatCompact,
  formatCount,
  formatDuration,
  formatPercent,
  formatSize,
  formatTime,
  plural,
} from "../lib/format";
import { errorCount } from "../lib/severity";
import { recordsBranchUrl } from "../lib/sources";
import { describeStatusCounts } from "../lib/status";
import type { TagSummary } from "../lib/summary";
import type { TagRecords } from "../lib/records";
import { clear, el, followInPlace, labelColumns } from "./dom";
import { meter, renderLegend, segmentedBar } from "./marks";
import { STATUS_LEGEND, statusParts } from "./palette";
import type { Tooltip } from "./tooltip";

export interface TagLinks {
  href(tag: string): string;
  select(tag: string): void;
}

function th(text: string, cls?: string): HTMLTableCellElement {
  const cell = el("th", cls, text);
  cell.scope = "col";
  return cell;
}

function count(value: number): HTMLTableCellElement {
  return el("td", value === 0 ? "num none" : "num", formatCompact(value));
}

function shareCell(value: number, whole: number, of: string): HTMLTableCellElement {
  return el(
    "td",
    "share-cell",
    meter(value, whole, formatPercent(value, whole), `${formatCount(value)} of ${formatCount(whole)} ${of}`),
    el("span", "cell-sub", `${formatCount(value)} of ${formatCount(whole)}`),
  );
}

/** A tag's text, free to wrap before each tool it names rather than inside a version. */
export function breakableTag(tag: string): (string | HTMLElement)[] {
  const pieces = tag.split(/(?=[a-z]\d)/);
  return pieces.flatMap((piece, index) => (index === 0 ? [piece] : [el("wbr"), piece]));
}

/** When the newest capsule was formed: the day, and the time under it. */
function timeCell(iso: string | null): HTMLTableCellElement {
  const [day, time] = formatTime(iso).split(" ");
  return el("td", "time-cell", day, time ? el("span", "cell-sub", `${time} UTC`) : null);
}

export function renderStatusLegend(container: HTMLElement): void {
  renderLegend(container, STATUS_LEGEND);
}

/** The summary: one row per capsule tag, the one shown marked, each a link to itself. */
export function renderTagsTable(
  table: HTMLTableElement,
  summary: readonly TagSummary[],
  selected: string,
  links: TagLinks,
  tooltip: Tooltip,
): void {
  const head = el(
    "tr",
    null,
    th("Capsule tag"),
    th("Dandisets", "num"),
    th("Status"),
    th("Without errors"),
    th("Critical", "num"),
    th("Error", "num"),
    th("Warning", "num"),
    th("Hint", "num"),
    th("Info", "num"),
    th("Files with issues"),
    th("Newest"),
  );
  const body = el("tbody");
  for (const row of summary) {
    const link = el("a", "tag-link", ...breakableTag(row.tag));
    link.href = links.href(row.tag);
    followInPlace(link, () => links.select(row.tag));
    const tr = el(
      "tr",
      row.tag === selected ? "selected" : null,
      el("td", "tag-cell", link),
      el("td", "num", formatCount(row.dandisets)),
      el(
        "td",
        "status-cell",
        segmentedBar(statusParts(row.status), tooltip, `Capsules of ${row.tag}`),
        el("span", "cell-sub", describeStatusCounts(row.status)),
      ),
      shareCell(row.withoutErrors, row.status.successful, "successful capsules without errors"),
      count(row.severities.critical),
      count(row.severities.error),
      count(row.severities.warning),
      count(row.severities.hint),
      count(row.severities.info),
      shareCell(row.filesWithIssues, row.filesStreamed, "streamed files with issues"),
      timeCell(row.lastCapsule),
    );
    if (row.tag === selected) tr.setAttribute("aria-current", "true");
    body.append(tr);
  }
  table.replaceChildren(el("thead", null, head), body);
  labelColumns(table);
}

/** The tag picker, the versions the tag names, and its branch of the records. */
export function renderTagBar(
  select: HTMLSelectElement,
  versions: HTMLUListElement,
  recordsLink: HTMLAnchorElement,
  summary: readonly TagSummary[],
  tag: string,
): void {
  const options = summary.map((row, index) => {
    const option = el("option", null, index === 0 ? `${row.tag} (newest)` : row.tag);
    option.value = row.tag;
    return option;
  });
  if (!summary.some((row) => row.tag === tag)) {
    const option = el("option", null, tag);
    option.value = tag;
    options.push(option);
  }
  select.replaceChildren(...options);
  select.value = tag;
  clear(versions);
  for (const component of parseCapsuleTag(tag) ?? []) {
    versions.append(el("li", "version-chip", el("span", "version-name", component.name), component.version));
  }
  recordsLink.href = recordsBranchUrl(tag);
}

function tile(label: string, value: string, sub: string): HTMLElement {
  return el(
    "div",
    "stat-tile",
    el("div", "stat-label", label),
    el("div", "stat-value", value),
    el("div", "stat-sub", sub),
  );
}

/** The tag at a glance, from its row of the summary and its own records. */
export function renderKpis(container: HTMLElement, row: TagSummary | null, records: TagRecords): void {
  clear(container);
  const capsules = records.capsules;
  const successful = row?.status.successful ?? capsules.filter((capsule) => capsule.status === "successful").length;
  const tiles: HTMLElement[] = [];
  if (row) {
    tiles.push(
      tile("Dandisets", formatCount(row.dandisets), describeStatusCounts(row.status)),
      tile(
        "Without errors",
        formatPercent(row.withoutErrors, successful),
        `${formatCount(row.withoutErrors)} of ${plural(successful, "successful capsule")}`,
      ),
      tile(
        "Files with issues",
        formatPercent(row.filesWithIssues, row.filesStreamed),
        `${formatCount(row.filesWithIssues)} of ${plural(row.filesStreamed, "streamed file")}`,
      ),
      tile("Errors", formatCompact(errorCount(row.severities)), "Critical and error results"),
      tile("Warnings", formatCompact(row.severities.warning), "Warning results"),
    );
  } else {
    tiles.push(tile("Dandisets", formatCount(capsules.length), "This tag is not in the summary"));
  }
  if (records.commonIssues !== null && records.state !== null) {
    tiles.push(
      tile(
        "Distinct issues",
        formatCount(records.commonIssues.length),
        `Over ${plural(records.state.length, "Dandiset")} read`,
      ),
    );
  }
  if (row && row.wallClockSeconds > 0) {
    tiles.push(tile("Run time", formatDuration(row.wallClockSeconds), `Peak memory ${formatSize(row.peakRssBytes)}`));
  }
  container.append(...tiles);
}
