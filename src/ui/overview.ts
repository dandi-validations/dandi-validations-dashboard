// The capsule tags of the records' summary, which pick the one every tab is about, and that tag at
// a glance, over its Dandisets.
import { parseCapsuleTag } from "../lib/capsuleTag";
import {
  type Clock,
  formatClock,
  formatCompact,
  formatCount,
  formatDay,
  formatDuration,
  formatPercent,
  formatSize,
  readMoment,
} from "../lib/format";
import { errorCount } from "../lib/severity";
import { recordsBranchUrl, toolRepositoryUrl } from "../lib/sources";
import { describeStatusCounts } from "../lib/status";
import type { TagSummary } from "../lib/summary";
import type { TagRecords } from "../lib/records";
import { clear, el, followInPlace, labelColumns } from "./dom";
import { siteIcon } from "./linkIcons";
import { meter, renderLegend, segmentedBar, statTile } from "./marks";
import { statusLegend, statusParts } from "./palette";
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

function meterCell(value: number, whole: number, of: string): HTMLTableCellElement {
  return el(
    "td",
    "share-cell",
    meter(value, whole, formatPercent(value, whole), `${formatCount(value)} of ${formatCount(whole)} ${of}`),
  );
}

/** A meter over the counts it shares. */
function shareCell(value: number, whole: number, of: string): HTMLTableCellElement {
  const cell = meterCell(value, whole, of);
  cell.append(el("span", "cell-sub", `${formatCount(value)} of ${formatCount(whole)}`));
  return cell;
}

/** A tag's text, free to wrap before each tool it names rather than inside a version. */
export function breakableTag(tag: string): (string | HTMLElement)[] {
  const pieces = tag.split(/(?=[a-z]\d)/);
  return pieces.flatMap((piece, index) => (index === 0 ? [piece] : [el("wbr"), piece]));
}

/** When the newest capsule was formed: the day, and the time under it. */
function timeCell(iso: string | null, clock: Clock): HTMLTableCellElement {
  const date = readMoment(iso);
  if (date === null) return el("td", "time-cell none", iso ?? "–");
  return el("td", "time-cell", formatDay(date, clock), el("span", "cell-sub", formatClock(date, clock)));
}

/** The statuses the summary's capsules are in, and only those. */
export function renderStatusLegend(container: HTMLElement, summary: readonly TagSummary[]): void {
  renderLegend(container, statusLegend(summary.map((row) => row.status)));
}

/** The summary: one row per capsule tag, the one shown marked, each a link to itself. */
export function renderTagsTable(
  table: HTMLTableElement,
  summary: readonly TagSummary[],
  selected: string,
  links: TagLinks,
  tooltip: Tooltip,
  clock: Clock = {},
): void {
  // No Critical column: dandi validate defines that severity but never reports it, so it would only
  // ever read zero (the NWB Inspector's own CRITICAL arrives as ERROR).
  const head = el(
    "tr",
    null,
    th("Capsule tag"),
    th("Dandisets", "num"),
    th("Status"),
    th("Without errors"),
    th("Error", "num"),
    th("Warning", "num"),
    th("Hint", "num"),
    th("Info", "num"),
    th("Assets with issues"),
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
      count(row.severities.error),
      count(row.severities.warning),
      count(row.severities.hint),
      count(row.severities.info),
      meterCell(row.filesWithIssues, row.filesStreamed, "streamed assets with issues"),
      timeCell(row.lastCapsule, clock),
    );
    if (row.tag === selected) tr.setAttribute("aria-current", "true");
    // The whole row picks its tag; a link inside it (the tag's own) handles its own clicks.
    tr.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("a")) return;
      if (row.tag !== selected) links.select(row.tag);
    });
    body.append(tr);
  }
  table.replaceChildren(el("thead", null, head), body);
  labelColumns(table);
}

/** One version of the tag, as a link to its tool's repository when the dashboard knows it. */
function versionChip(name: string, version: string): HTMLLIElement {
  const text = [el("span", "version-name", name), el("span", "version-value", version)];
  const url = toolRepositoryUrl(name);
  if (url === null) return el("li", "version-chip", ...text);
  const link = el("a", "version-link", ...text);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.title = `${name} on GitHub`;
  return el("li", "version-chip", link);
}

/** The versions the picked tag names, over the tag itself as a link to its branch of the records. */
export function renderTagDetails(versions: HTMLUListElement, recordsLink: HTMLAnchorElement, tag: string): void {
  const components = parseCapsuleTag(tag) ?? [];
  versions.hidden = components.length === 0;
  versions.replaceChildren(...components.map((component) => versionChip(component.name, component.version)));
  recordsLink.href = recordsBranchUrl(tag);
  recordsLink.replaceChildren(siteIcon("github"), ...breakableTag(tag));
}

/** The tag at a glance, from its row of the summary and its own records. */
export function renderKpis(container: HTMLElement, row: TagSummary | null, records: TagRecords): void {
  clear(container);
  const tiles: HTMLElement[] = [];
  if (row) {
    tiles.push(
      statTile("Dandisets", formatCount(row.dandisets)),
      statTile("Without errors", formatPercent(row.withoutErrors, row.status.successful)),
      statTile("Assets with issues", formatPercent(row.filesWithIssues, row.filesStreamed)),
      statTile("Errors", formatCompact(errorCount(row.severities))),
      statTile("Warnings", formatCompact(row.severities.warning)),
    );
  } else {
    tiles.push(statTile("Dandisets", formatCount(records.capsules.length)));
  }
  if (records.commonIssues !== null && records.state !== null) {
    tiles.push(statTile("Distinct issues", formatCount(records.commonIssues.length)));
  }
  if (row && row.wallClockSeconds > 0) {
    // The sum of every capsule's run time, which the summary gives with the largest peak of any one run.
    tiles.push(
      statTile("Run time", formatDuration(row.wallClockSeconds), `Peak memory ${formatSize(row.peakRssBytes)}`),
    );
  }
  container.append(...tiles);
}
