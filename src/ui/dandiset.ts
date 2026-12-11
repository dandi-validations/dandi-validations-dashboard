// One Dandiset's capsule: what the run was, its results by severity, and every issue in them,
// grouped by issue or by file, with the messages and the files of each. The counts the records keep
// (capsule_issues.jsonl) are drawn at once; the full results (validation.jsonl) replace them once
// read, and stay the only place messages and files come from.
import type { Capsule } from "../lib/capsules";
import { matchesIssue, matchesTerms, searchTerms, type IssueFilter } from "../lib/filters";
import { formatCount, formatDuration, formatPercent, formatSize, plural } from "../lib/format";
import { compareIssues, validatorsOf, type DandisetIssue, type DandisetIssues } from "../lib/issues";
import {
  groupByFile,
  groupByIssue,
  type FileGroup,
  type IssueGroup,
  type Results,
  type ValidationResult,
} from "../lib/results";
import { ISSUE_SEVERITIES, issueCount, type IssueSeverity } from "../lib/severity";
import { archiveFolderUrl, archiveUrl, capsuleUrl, neurosiftUrl, resultsUrl } from "../lib/sources";
import { STATUS_DESCRIPTIONS } from "../lib/status";
import { button } from "@brain-bbqs/ui";
import { clear, el, externalLink, followInPlace } from "./dom";
import { createFilterControls } from "./filterControls";
import { fitTallBarLabels, meter, renderLegend, segmentedBar, tallBar } from "./marks";
import { severityParts, severityTag, statusTag } from "./palette";
import type { AppElements } from "./elements";
import type { Tooltip } from "./tooltip";

export type ResultsState =
  | { kind: "loading"; loaded: number; total: number | null }
  | { kind: "loaded"; results: Results }
  | { kind: "unpublished" }
  | { kind: "error"; message: string }
  /** The capsule has no results to read: it is not successful. */
  | { kind: "none" };

export interface DandisetContext {
  tag: string;
  dandisetId: string;
  capsule: Capsule | null;
  line: DandisetIssues | null;
  results: ResultsState;
  pinnedIssue: string | null;
}

export interface DandisetViewLinks {
  /** The view of this Dandiset with only `issue`, or every issue for null. */
  issueHref(issue: string | null): string;
  pin(issue: string | null): void;
  retryResults(): void;
}

export interface DandisetView {
  show(context: DandisetContext): void;
  /** Redraws only where the issues come from, for the progress of reading the results. */
  showProgress(context: DandisetContext): void;
}

const PAGE = 50;
const MESSAGES = 5;
const FILES = 20;
const RESULTS = 50;

type Grouping = "issue" | "file";

function fileLinks(dandisetId: string, version: string, path: string, blobs: Map<string, string> | null): HTMLElement {
  const links = el("span", "file-links");
  links.append(externalLink(archiveFolderUrl(dandisetId, version, path), "Folder on DANDI"));
  const blob = blobs?.get(path);
  const neurosift = blob && path.endsWith(".nwb") ? neurosiftUrl(blob, dandisetId, version) : null;
  if (neurosift) links.append(externalLink(neurosift, "Neurosift"));
  return links;
}

/** A message, folded to its first line when it is long (a traceback, say). */
function messageBlock(message: string, count: number | null): HTMLElement {
  const times = count !== null && count > 1 ? el("span", "message-count", `× ${formatCount(count)}`) : null;
  const lines = message.split("\n");
  if (lines.length === 1 && message.length <= 280)
    return el("div", "message", el("span", "message-text", message), times);
  const folded = el(
    "details",
    "message long",
    el("summary", null, el("span", "message-text", lines.find((line) => line.trim()) ?? message.slice(0, 120)), times),
    el("pre", "message-full", message),
  );
  return folded;
}

function moreButton(text: string, onClick: () => void): HTMLButtonElement {
  const more = button("more-btn small", text);
  more.addEventListener("click", onClick);
  return more;
}

/** Where else the capsule can be seen: the archive, GitHub, its results and its run. */
function capsuleLinks(ctx: DandisetContext, version: string): HTMLAnchorElement[] {
  const capsule = ctx.capsule;
  const links = [
    externalLink(archiveUrl(ctx.dandisetId, version), "On the DANDI Archive"),
    externalLink(capsuleUrl(ctx.dandisetId, ctx.tag), "Capsule on GitHub"),
  ];
  if (capsule?.status === "successful" && ctx.results.kind !== "unpublished") {
    links.push(externalLink(resultsUrl(ctx.dandisetId, ctx.tag), "validation.jsonl"));
  }
  if (capsule?.runUrl) links.push(externalLink(capsule.runUrl, "The run"));
  return links;
}

/** The capsule at a glance, as label, value and the line under it. */
function capsuleTiles(ctx: DandisetContext): [string, string, string][] {
  const capsule = ctx.capsule;
  const tiles: [string, string, string][] = [];
  if (capsule) {
    tiles.push([
      "Assets",
      capsule.assets === null ? "–" : formatCount(capsule.assets),
      `Version ${capsule.dandisetVersion}`,
    ]);
  }
  if (capsule?.severities) {
    const info = formatCount(capsule.severities.info);
    tiles.push(["Issue results", formatCount(issueCount(capsule.severities)), `And ${info} info`]);
  }
  if (capsule?.filesStreamed) {
    const withIssues = capsule.filesWithIssues ?? 0;
    tiles.push([
      "Files with issues",
      formatPercent(withIssues, capsule.filesStreamed),
      `${formatCount(withIssues)} of ${plural(capsule.filesStreamed, "streamed file")}`,
    ]);
  }
  if (ctx.line) tiles.push(["Distinct issues", formatCount(ctx.line.issues.length), "As the records count them"]);
  if (capsule && capsule.wallClockSeconds !== null) {
    const memory = capsule.peakRssBytes === null ? "" : `Peak memory ${formatSize(capsule.peakRssBytes)}`;
    tiles.push(["Run time", formatDuration(capsule.wallClockSeconds), memory]);
  }
  return tiles;
}

/** Why the capsule has no results, when it has none. */
function capsuleNote(ctx: DandisetContext): string | null {
  const capsule = ctx.capsule;
  if (!capsule) return `Dandiset ${ctx.dandisetId} has no capsule with this tag.`;
  if (capsule.status === "successful") return null;
  const exit = capsule.exitCode === null ? "" : ` (exit code ${capsule.exitCode})`;
  const time = capsule.wallClockSeconds === null ? "" : ` after ${formatDuration(capsule.wallClockSeconds)}`;
  return `${STATUS_DESCRIPTIONS[capsule.status]} This capsule is ${capsule.status}${exit}${time}, so it has no results.`;
}

export function createDandisetView(els: AppElements, tooltip: Tooltip, links: DandisetViewLinks): DandisetView {
  let context: DandisetContext | null = null;
  let grouping: Grouping = "issue";
  let limit = PAGE;

  const controls = createFilterControls(
    { search: els.resultSearch, severities: els.resultSeverityFilter, validator: els.resultValidatorFilter },
    () => {
      limit = PAGE;
      renderList();
    },
  );

  function setGrouping(next: Grouping): void {
    grouping = next;
    limit = PAGE;
    els.groupIssuesBtn.setAttribute("aria-pressed", String(next === "issue"));
    els.groupFilesBtn.setAttribute("aria-pressed", String(next === "file"));
    renderList();
  }
  els.groupIssuesBtn.addEventListener("click", () => setGrouping("issue"));
  els.groupFilesBtn.addEventListener("click", () => setGrouping("file"));
  els.dandisetMoreBtn.addEventListener("click", () => {
    limit += PAGE;
    renderList();
  });
  followInPlace(els.unpinIssueLink, () => links.pin(null));

  function version(): string {
    return context?.capsule?.dandisetVersion ?? "draft";
  }

  function loadedResults(): Results | null {
    return context?.results.kind === "loaded" ? context.results.results : null;
  }

  // ---------------------------------------------------------------------------------------------
  // The capsule: its links, figures, results by severity and any note on what is missing.
  // ---------------------------------------------------------------------------------------------

  function renderHeader(ctx: DandisetContext): void {
    const capsule = ctx.capsule;
    els.dandisetTitle.textContent = `Dandiset ${ctx.dandisetId}`;
    clear(els.dandisetStatus);
    if (capsule) els.dandisetStatus.append(statusTag(capsule.status));

    clear(els.dandisetLinks);
    for (const item of capsuleLinks(ctx, version())) els.dandisetLinks.append(el("li", null, item));

    clear(els.dandisetKpis);
    for (const [label, value, sub] of capsuleTiles(ctx)) {
      els.dandisetKpis.append(
        el(
          "div",
          "stat-tile",
          el("div", "stat-label", label),
          el("div", "stat-value", value),
          el("div", "stat-sub", sub),
        ),
      );
    }

    clear(els.dandisetSeverity);
    if (capsule?.severities && issueCount(capsule.severities) > 0) {
      const parts = severityParts(capsule.severities);
      const bar = tallBar(parts, tooltip, `Issue results of ${ctx.dandisetId}`);
      const legend = el("div", "legend");
      renderLegend(
        legend,
        parts.filter((part) => part.value > 0),
      );
      els.dandisetSeverity.append(el("div", "figure-label", "Issue results by severity"), bar, legend);
      requestAnimationFrame(() => fitTallBarLabels(bar));
    }

    const note = capsuleNote(ctx);
    els.dandisetNote.hidden = note === null;
    els.dandisetNote.textContent = note ?? "";
  }

  // ---------------------------------------------------------------------------------------------
  // Where the issues below come from.
  // ---------------------------------------------------------------------------------------------

  function renderStatus(ctx: DandisetContext): void {
    clear(els.resultsStatus);
    const results = ctx.results;
    els.resultsStatus.className = `results-status ${results.kind}`;
    if (results.kind === "loading") {
      const size =
        results.loaded > 0
          ? ` ${formatSize(results.loaded)}${results.total ? ` of ${formatSize(results.total)}` : ""}`
          : "";
      const progress = el("div", "progress");
      const fill = el("div", results.total ? "progress-fill" : "progress-fill indeterminate");
      if (results.total) fill.style.width = `${Math.min(100, (100 * results.loaded) / results.total).toFixed(1)}%`;
      progress.append(fill);
      els.resultsStatus.append(
        el(
          "p",
          "hint",
          `Reading the full results from GitHub…${size}`,
          ctx.line ? " Until then, the counts the records keep are shown." : "",
        ),
        progress,
      );
    } else if (results.kind === "loaded") {
      const info = results.results.counts.info;
      const skipped = results.results.skipped;
      els.resultsStatus.append(
        el(
          "p",
          "hint",
          `${plural(results.results.issues.length, "issue result")} and ${formatCount(info)} info, from `,
          externalLink(resultsUrl(ctx.dandisetId, ctx.tag), "validation.jsonl"),
          skipped > 0 ? ` (${plural(skipped, "line")} could not be read)` : "",
          ".",
        ),
      );
    } else if (results.kind === "unpublished") {
      els.resultsStatus.append(
        el(
          "p",
          "hint warn-note",
          "The full results of this capsule are not public on GitHub, so only the counts the records keep are shown, without messages or files.",
        ),
      );
    } else if (results.kind === "error") {
      const retry = button("small", "Try again");
      retry.addEventListener("click", () => links.retryResults());
      els.resultsStatus.append(el("p", "hint err", results.message), retry);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // The issues.
  // ---------------------------------------------------------------------------------------------

  function resultMatches(result: ValidationResult, filter: IssueFilter, terms: readonly string[]): boolean {
    if (result.severity === "INFO" || !filter.severities.has(result.severity)) return false;
    if (filter.validator !== "" && result.validator !== filter.validator) return false;
    if (context?.pinnedIssue && result.issue !== context.pinnedIssue) return false;
    return matchesTerms(terms, result.issue, result.id, result.validator, result.message, result.path, result.object);
  }

  function issueGroupRow(group: IssueGroup, ctx: DandisetContext, results: Results): HTMLLIElement {
    const files = results.files || ctx.capsule?.filesStreamed || group.files;
    const ids = new Set(group.results.map((result) => result.id));
    const meta = [group.validator, group.standard, `${plural(group.results.length, "result")}`]
      .filter(Boolean)
      .join(" · ");
    const summary = el(
      "summary",
      "issue-summary",
      el("span", "issue-head", severityTag(group.severity), el("code", "issue-name", group.issue)),
      el("span", "issue-meta", meta, ids.size > 1 ? ` · ${plural(ids.size, "ID")}` : ""),
      meter(
        group.files,
        files,
        `${formatCount(group.files)} of ${formatCount(files)}`,
        `${formatPercent(group.files, files)} of the files have it`,
      ),
    );
    const details = el("details", "issue-row", summary);
    details.addEventListener("toggle", () => {
      if (details.open && details.childElementCount === 1) details.append(issueGroupBody(group, ctx, results));
    });
    if (ctx.pinnedIssue === group.issue) details.open = true;
    return el("li", null, details);
  }

  function issueGroupBody(group: IssueGroup, ctx: DandisetContext, results: Results): HTMLElement {
    const body = el("div", "issue-body");
    const ids = new Map<string, number>();
    for (const result of group.results) ids.set(result.id, (ids.get(result.id) ?? 0) + 1);
    if (ids.size > 1) {
      body.append(
        el("h4", null, `IDs (${formatCount(ids.size)})`),
        el(
          "ul",
          "id-list",
          ...[...ids]
            .sort((a, b) => b[1] - a[1])
            .map(([id, count]) =>
              el("li", null, el("code", null, id), el("span", "message-count", `× ${formatCount(count)}`)),
            ),
        ),
      );
    }
    const messages = el("ul", "message-list");
    const showMessages = (count: number) => {
      clear(messages);
      for (const entry of group.messages.slice(0, count))
        messages.append(el("li", null, messageBlock(entry.message, entry.count)));
      if (group.messages.length > count) {
        messages.append(
          el(
            "li",
            null,
            moreButton(`Show all ${plural(group.messages.length, "message")}`, () => showMessages(Infinity)),
          ),
        );
      }
    };
    showMessages(MESSAGES);
    body.append(
      el("h4", null, group.messages.length === 1 ? "Message" : `Messages (${formatCount(group.messages.length)})`),
      messages,
    );

    if (group.paths.length > 0) {
      const objects = new Map<string, Set<string>>();
      for (const result of group.results) {
        if (result.path && result.object) {
          const set = objects.get(result.path) ?? new Set<string>();
          set.add(result.object);
          objects.set(result.path, set);
        }
      }
      const list = el("ul", "file-list");
      const showFiles = (count: number) => {
        clear(list);
        for (const path of group.paths.slice(0, count)) {
          const object = objects.get(path);
          list.append(
            el(
              "li",
              null,
              el("code", "file-path", path),
              object ? el("span", "file-object", [...object].join(", ")) : null,
              fileLinks(ctx.dandisetId, version(), path, results.blobs),
            ),
          );
        }
        if (group.paths.length > count) {
          list.append(
            el(
              "li",
              null,
              moreButton(`Show all ${plural(group.paths.length, "file")}`, () => showFiles(Infinity)),
            ),
          );
        }
      };
      showFiles(FILES);
      body.append(el("h4", null, `Files (${formatCount(group.paths.length)})`), list);
    }
    return body;
  }

  function fileGroupRow(group: FileGroup, ctx: DandisetContext, results: Results): HTMLLIElement {
    const name = group.path ?? "The Dandiset as a whole";
    const issues = new Set(group.results.map((result) => result.issue)).size;
    const summary = el(
      "summary",
      "issue-summary file-summary",
      el("span", "issue-head", el("code", "issue-name", name)),
      el("span", "issue-meta", `${plural(group.results.length, "result")} of ${plural(issues, "issue")}`),
      segmentedBar(severityParts(group.counts), tooltip, name),
    );
    const details = el("details", "issue-row", summary);
    details.addEventListener("toggle", () => {
      if (details.open && details.childElementCount === 1) details.append(fileGroupBody(group, ctx, results));
    });
    return el("li", null, details);
  }

  function fileGroupBody(group: FileGroup, ctx: DandisetContext, results: Results): HTMLElement {
    const body = el("div", "issue-body");
    if (group.path) body.append(fileLinks(ctx.dandisetId, version(), group.path, results.blobs));
    const sorted = [...group.results].sort((a, b) =>
      compareIssues(
        { ...a, severity: a.severity as IssueSeverity, files: 0, results: 0 },
        { ...b, severity: b.severity as IssueSeverity, files: 0, results: 0 },
      ),
    );
    const list = el("ul", "result-list");
    const showResults = (count: number) => {
      clear(list);
      for (const result of sorted.slice(0, count)) {
        list.append(
          el(
            "li",
            null,
            el("span", "issue-head", severityTag(result.severity), el("code", "issue-name", result.issue)),
            result.object ? el("span", "file-object", result.object) : null,
            messageBlock(result.message, null),
          ),
        );
      }
      if (sorted.length > count) {
        list.append(
          el(
            "li",
            null,
            moreButton(`Show all ${plural(sorted.length, "result")}`, () => showResults(Infinity)),
          ),
        );
      }
    };
    showResults(RESULTS);
    body.append(list);
    return body;
  }

  /** A row of the records' counts, for when the full results are not (yet) read. */
  function countedRow(issue: DandisetIssue, ctx: DandisetContext): HTMLLIElement {
    const files = ctx.capsule?.filesStreamed || issue.files;
    const ids = Object.keys(issue.ids);
    const meta = [issue.validator, issue.standard, plural(issue.results, "result")].filter(Boolean).join(" · ");
    const summary = el(
      "summary",
      "issue-summary",
      el("span", "issue-head", severityTag(issue.severity), el("code", "issue-name", issue.issue)),
      el("span", "issue-meta", meta, ids.length > 1 ? ` · ${plural(ids.length, "ID")}` : ""),
      meter(
        issue.files,
        files,
        `${formatCount(issue.files)} of ${formatCount(files)}`,
        `${formatPercent(issue.files, files)} of the files have it`,
      ),
    );
    const body = el(
      "div",
      "issue-body",
      el("h4", null, ids.length === 1 ? "ID" : `IDs (${formatCount(ids.length)})`),
      el(
        "ul",
        "id-list",
        ...Object.entries(issue.ids)
          .sort((a, b) => b[1] - a[1])
          .map(([id, count]) =>
            el("li", null, el("code", null, id), el("span", "message-count", `× ${formatCount(count)}`)),
          ),
      ),
    );
    const details = el("details", "issue-row", summary, body);
    if (ctx.pinnedIssue === issue.issue) details.open = true;
    return el("li", null, details);
  }

  function severityCounts(identities: readonly { severity: IssueSeverity }[]): Record<IssueSeverity, number> {
    const counts = Object.fromEntries(ISSUE_SEVERITIES.map((severity) => [severity, 0])) as Record<
      IssueSeverity,
      number
    >;
    for (const identity of identities) counts[identity.severity]++;
    return counts;
  }

  function renderList(): void {
    const ctx = context;
    if (!ctx) return;
    clear(els.dandisetIssues);
    const filter = controls.filter;
    const results = loadedResults();
    els.groupFilesBtn.disabled = results === null;

    let rows: HTMLLIElement[] = [];
    let total = 0;
    if (results !== null) {
      const terms = searchTerms(filter.query);
      const kept = results.issues.filter((result) => resultMatches(result, filter, terms));
      if (grouping === "issue") {
        const groups = groupByIssue(kept);
        total = groups.length;
        rows = groups.slice(0, limit).map((group) => issueGroupRow(group, ctx, results));
      } else {
        const groups = groupByFile(kept);
        total = groups.length;
        rows = groups.slice(0, limit).map((group) => fileGroupRow(group, ctx, results));
      }
    } else if (ctx.line) {
      const issues = ctx.line.issues.filter(
        (issue) =>
          matchesIssue(issue, filter, ...Object.keys(issue.ids)) &&
          (!ctx.pinnedIssue || issue.issue === ctx.pinnedIssue),
      );
      total = issues.length;
      rows = issues.slice(0, limit).map((issue) => countedRow(issue, ctx));
    }
    els.dandisetIssues.append(...rows);
    const noun = grouping === "file" && results !== null ? "file" : "issue";
    els.dandisetEmpty.hidden = rows.length > 0 || ctx.results.kind === "loading";
    els.dandisetEmpty.textContent =
      (results?.issues.length ?? ctx.line?.issues.length ?? 0) === 0
        ? "No issues were found."
        : `No ${noun} matches the filters.`;
    els.dandisetMoreBtn.hidden = total <= limit;
    els.dandisetMoreBtn.textContent = `Show ${formatCount(Math.min(PAGE, total - limit))} more of ${plural(total, noun)}`;
  }

  function show(next: DandisetContext): void {
    const fresh = context === null || context.dandisetId !== next.dandisetId || context.tag !== next.tag;
    const pinChanged = context?.pinnedIssue !== next.pinnedIssue;
    context = next;
    if (fresh) {
      controls.reset();
      grouping = "issue";
      els.groupIssuesBtn.setAttribute("aria-pressed", "true");
      els.groupFilesBtn.setAttribute("aria-pressed", "false");
    }
    if (fresh || pinChanged) limit = PAGE;
    renderHeader(next);

    const hasIssues = next.results.kind !== "none" || next.line !== null;
    els.dandisetIssuesCard.hidden = !hasIssues;
    els.pinnedIssue.hidden = next.pinnedIssue === null;
    els.pinnedIssueName.textContent = next.pinnedIssue ?? "";
    els.unpinIssueLink.href = links.issueHref(null);
    renderStatus(next);

    const results = loadedResults();
    const identities = results ? groupByIssue(results.issues) : (next.line?.issues ?? []);
    controls.setCounts(severityCounts(identities));
    controls.setValidators(validatorsOf(identities));
    renderList();
  }

  function showProgress(next: DandisetContext): void {
    if (context?.dandisetId !== next.dandisetId || context.tag !== next.tag) return show(next);
    context = next;
    renderStatus(next);
  }

  return { show, showProgress };
}
