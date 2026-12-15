// One Dandiset's capsule, as a split view: a bar of what the run was and found, then its issues (or
// its assets) as a list to pick from, and the one picked in a pane beside it, with its messages and
// its assets. On a narrow screen the pane opens under the item picked instead. The counts the
// records keep (capsule_issues.jsonl) are drawn at once; the full results (validation.jsonl) replace
// them once read, and stay the only place messages and assets come from. How the list is grouped
// and filtered, how much of it is shown, which item is picked and what its assets are filtered to
// are the page's state, which its URL holds.
import type { Capsule } from "../lib/capsules";
import { filterFacets, unfilteredFacets } from "../lib/facets";
import { matchesControls, matchesTerms, searchTerms, showsValidator, type IssueFilter } from "../lib/filters";
import {
  formatCount,
  formatDay,
  formatDuration,
  formatMoment,
  formatPercent,
  formatSize,
  plural,
  readMoment,
  type Clock,
} from "../lib/format";
import {
  compareIssues,
  issueKey,
  validatorsOf,
  type DandisetIssue,
  type DandisetIssues,
  type IssueIdentity,
} from "../lib/issues";
import { DEFAULT_DANDISET_PAGE, type DandisetPageState } from "../lib/pageState";
import {
  RESULTS_PAGE,
  groupByFile,
  groupByIssue,
  type FileGroup,
  type Grouping,
  type IssueGroup,
  type Results,
  type ValidationResult,
} from "../lib/results";
import { ISSUE_SEVERITIES, severityKey, severityLabel, type IssueSeverity } from "../lib/severity";
import { archiveUrl, capsuleUrl, neurosiftDandisetUrl, neurosiftUrl, resultsPageUrl } from "../lib/sources";
import { STATUS_DESCRIPTIONS } from "../lib/status";
import { button } from "@brain-bbqs/ui";
import { append, clear, el, followInPlace, press, type Child } from "./dom";
import { createFilterControls } from "./filterControls";
import { meter, segmentedBar, swatch } from "./marks";
import { severityClass, severityParts, severityTag, statusTag } from "./palette";
import type { AppElements } from "./elements";
import { iconLink, siteLink } from "./linkIcons";
import { tagValue } from "./toolIcons";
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
  /** The one issue shown, when a link asked for it alone. */
  pinnedIssue: string | null;
}

export interface DandisetViewLinks {
  /** Shows only `issue`, or every issue for null. */
  pin(issue: string | null): void;
  retryResults(): void;
}

export interface DandisetView {
  /**
   * Draws a Dandiset, set up as `state` says (as its URL does), or else as it was if it is the one
   * shown, or as it starts if it is another.
   */
  show(context: DandisetContext, state?: DandisetPageState): void;
  /** Redraws only where the issues come from, for the progress of reading the results. */
  showProgress(context: DandisetContext): void;
  /** How the page is set up, as its URL holds it. */
  readonly state: DandisetPageState;
}

const MESSAGES = 5;
const FILES = 20;
const RESULTS = 50;
/** An issue in this many assets or more has a box to filter them by. */
const FILTERED_FROM = 10;
/** Where the pane no longer fits beside the list, as the same query in src/style.css stacks them. */
export const NARROW = "(max-width: 900px)";
/** How the URL names the results about the Dandiset as a whole, which have no path. */
const WHOLE_DANDISET = ".";
/** The records' issues of a Dandiset they hold none for, one array so that its counts are kept. */
const NO_ISSUES: readonly DandisetIssue[] = [];

/** One of the list: an issue of the full results or of the records' counts, or an asset. */
interface Item {
  /** What tells it from every other item listed. */
  key: string;
  /** How the URL names it once picked: an issue by its name, an asset by its path. */
  id: string;
  /** What the list calls it. */
  name: string;
  /** An issue's severity; an asset has results of several. */
  severity: IssueSeverity | null;
  /** What the list says under the name. */
  meta: Child[];
  /** What the pane holds once the item is picked. */
  detail: () => Child[];
}

/** How often something was reported, set in the gutter beside it. */
function times(count: number): HTMLSpanElement {
  return el("span", "message-count", `× ${formatCount(count)}`);
}

/** A message, folded to its first line when it is long (a traceback, say). */
function messageBlock(message: string, count: number | null): HTMLElement {
  const gutter = count === null ? null : times(count);
  const cls = count === null ? "message plain" : "message";
  const lines = message.split("\n");
  if (lines.length === 1 && message.length <= 280) return el("div", cls, gutter, el("span", "message-text", message));
  return el(
    "details",
    `${cls} long`,
    el("summary", null, gutter, el("span", "message-text", lines.find((line) => line.trim()) ?? message.slice(0, 120))),
    el("pre", "message-full", message),
  );
}

function moreButton(text: string, onClick: () => void): HTMLButtonElement {
  const more = button("more-btn small", text);
  more.addEventListener("click", onClick);
  return more;
}

/** A list cut to its first `count`, with a button after them that shows the rest. */
function fillList<T>(list: HTMLElement, all: readonly T[], count: number, row: (each: T) => Child, noun: string): void {
  clear(list);
  for (const each of all.slice(0, count)) list.append(el("li", null, row(each)));
  if (all.length > count) {
    const rest = moreButton(`Show all ${plural(all.length, noun)}`, () => fillList(list, all, Infinity, row, noun));
    list.append(el("li", null, rest));
  }
}

/** A figure of the bar's or the pane's: an amount, then what it counts. */
function figure(cls: string, value: string, label: string, mark?: string): HTMLSpanElement {
  return el(
    "span",
    cls,
    mark ? swatch(mark) : null,
    el("span", `${cls}-value`, value),
    el("span", `${cls}-label`, label),
  );
}

/** Where an issue comes from, as the tags of a common issue read. */
function sourceTags(issue: IssueIdentity): HTMLUListElement {
  const tags = el("ul", "detail-tags");
  for (const [key, value] of [
    ["validator", issue.validator],
    ["standard", issue.standard],
  ]) {
    if (value !== "") {
      tags.append(el("li", "detail-tag", el("span", "issue-tag-key", key), tagValue(key, value)));
    }
  }
  return tags;
}

/** The full IDs grouped into an issue, the most reported first. */
function idList(ids: readonly (readonly [string, number])[]): HTMLUListElement {
  const sorted = [...ids].sort((a, b) => b[1] - a[1]);
  return el("ul", "id-list", ...sorted.map(([id, count]) => el("li", null, times(count), el("code", null, id))));
}

/** Where else the capsule can be seen: the archive, Neurosift, GitHub and its results. */
function capsuleLinks(ctx: DandisetContext, version: string): HTMLAnchorElement[] {
  const links = [
    iconLink(archiveUrl(ctx.dandisetId, version), "On the DANDI Archive", "dandi"),
    iconLink(neurosiftDandisetUrl(ctx.dandisetId, version), "On Neurosift", "neurosift"),
    iconLink(capsuleUrl(ctx.dandisetId, ctx.tag), "Capsule on GitHub", "github"),
  ];
  if (ctx.capsule?.status === "successful" && ctx.results.kind !== "unpublished") {
    const gzipOnly = !ctx.capsule.resultsPlain;
    const name = gzipOnly ? "validation.jsonl.gz" : "validation.jsonl";
    links.push(iconLink(resultsPageUrl(ctx.dandisetId, ctx.tag, gzipOnly), name, "file"));
  }
  return links;
}

/** What the run was: the version it validated, when, for how long and in how much memory. */
function capsuleFacts(capsule: Capsule, clock: Clock): HTMLLIElement[] {
  const facts = [el("li", null, `Version ${capsule.dandisetVersion}`)];
  const formed = readMoment(capsule.createdAt);
  if (formed !== null) {
    // The records date the run, which validated the Dandiset only if it completed.
    const did = capsule.status === "successful" ? "Validated" : "Capsule formed";
    const day = el("li", null, `${did} ${formatDay(formed, clock)}`);
    day.title = formatMoment(formed, clock);
    facts.push(day);
  }
  if (capsule.wallClockSeconds !== null) facts.push(el("li", null, `Ran ${formatDuration(capsule.wallClockSeconds)}`));
  if (capsule.peakRssBytes !== null) facts.push(el("li", null, `Peak memory ${formatSize(capsule.peakRssBytes)}`));
  return facts;
}

/** What the run found: its results of each severity, and how many of the assets have any. */
function capsuleFigures(capsule: Capsule): HTMLLIElement[] {
  const figures: HTMLSpanElement[] = [];
  const counts = capsule.severities;
  if (counts !== null) {
    for (const severity of ISSUE_SEVERITIES) {
      const count = counts[severityKey(severity)];
      const label = `${severityLabel(severity).toLowerCase()}${count === 1 ? "" : "s"}`;
      figures.push(figure("dandiset-stat", formatCount(count), label, severityClass(severity)));
    }
  }
  if (capsule.filesStreamed) {
    const affected = capsule.filesWithIssues ?? 0;
    const value = `${formatCount(affected)} of ${formatCount(capsule.filesStreamed)}`;
    const share = figure("dandiset-stat", value, "assets with issues");
    share.title = `${formatPercent(affected, capsule.filesStreamed)} of the assets`;
    figures.push(share);
  } else if (capsule.assets !== null) {
    figures.push(figure("dandiset-stat", formatCount(capsule.assets), capsule.assets === 1 ? "asset" : "assets"));
  }
  return figures.map((each) => el("li", null, each));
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

/** Whether a result passes the search and the issue pinned, whatever the toggles. */
function resultPasses(result: ValidationResult, terms: readonly string[], pinned: string | null): boolean {
  if (pinned !== null && result.issue !== pinned) return false;
  return matchesTerms(terms, result.issue, result.id, result.validator, result.message, result.path, result.object);
}

function resultMatches(
  result: ValidationResult,
  filter: IssueFilter,
  terms: readonly string[],
  pinned: string | null,
): boolean {
  if (result.severity === "INFO" || !filter.severities.has(result.severity)) return false;
  return showsValidator(filter, result.validator) && resultPasses(result, terms, pinned);
}

/** Whether an issue the records count passes the search and the issue pinned, whatever the toggles. */
function countedPasses(issue: DandisetIssue, terms: readonly string[], pinned: string | null): boolean {
  if (pinned !== null && issue.issue !== pinned) return false;
  return matchesTerms(terms, issue.issue, issue.validator, issue.standard, ...Object.keys(issue.ids));
}

export function createDandisetView(
  els: AppElements,
  tooltip: Tooltip,
  links: DandisetViewLinks,
  onChange: (typing: boolean) => void,
  win: Window = window,
  clock: Clock = {},
): DandisetView {
  let context: DandisetContext | null = null;
  let grouping: Grouping = DEFAULT_DANDISET_PAGE.grouping;
  let limit = DEFAULT_DANDISET_PAGE.shown;
  /** The item picked, as the URL names it: an issue by its name, or an asset by its path. */
  let picked: string | null = null;
  /** Which item of that name was picked, where the list holds more than one. */
  let pickedKey: string | null = null;
  /** What the assets of the issue picked are filtered to. */
  let assetQuery = DEFAULT_DANDISET_PAGE.assets;
  /** The item the pane last drew (null for none), or undefined before it draws any as set up. */
  let drawn: string | null | undefined;
  /** The items listed, and the button of each by its key. */
  let listed: Item[] = [];
  const buttons = new Map<string, HTMLButtonElement>();
  const groupButtons: Record<Grouping, HTMLButtonElement> = { issue: els.groupIssuesBtn, file: els.groupFilesBtn };

  const controls = createFilterControls(
    {
      search: els.resultSearch,
      severities: els.resultSeverityFilter,
      validators: els.resultValidatorFilter,
    },
    (_filter, typing) => {
      limit = RESULTS_PAGE;
      renderList();
      onChange(typing);
    },
  );

  function setGrouping(next: Grouping): void {
    grouping = next;
    limit = RESULTS_PAGE;
    picked = null;
    pickedKey = null;
    press(groupButtons, grouping);
    renderList();
    onChange(false);
  }
  els.groupIssuesBtn.addEventListener("click", () => setGrouping("issue"));
  els.groupFilesBtn.addEventListener("click", () => setGrouping("file"));
  els.dandisetMoreBtn.addEventListener("click", () => {
    limit += RESULTS_PAGE;
    renderList();
    onChange(false);
  });
  followInPlace(els.unpinIssueLink, () => links.pin(null));

  const isNarrow = (): boolean => win.matchMedia(NARROW).matches;
  let narrow = isNarrow();
  win.addEventListener("resize", () => {
    if (narrow === isNarrow()) return;
    narrow = !narrow;
    renderList();
  });

  // The arrows walk the list as they would a menu, the pane following where it sits beside the list.
  els.dandisetIssues.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const at = listed.findIndex((item) => buttons.get(item.key) === event.target);
    const next = step === 0 || at === -1 ? undefined : listed[at + step];
    if (next === undefined) return;
    event.preventDefault();
    buttons.get(next.key)?.focus();
    if (!narrow) pick(next);
  });

  // ---------------------------------------------------------------------------------------------
  // The capsule: what the run was, what it found, its links and any note on what is missing.
  // ---------------------------------------------------------------------------------------------

  function renderHeader(ctx: DandisetContext): void {
    const capsule = ctx.capsule;
    els.dandisetTitle.textContent = `Dandiset ${ctx.dandisetId}`;
    clear(els.dandisetStatus);
    if (capsule) els.dandisetStatus.append(statusTag(capsule.status));
    els.dandisetMeta.replaceChildren(...(capsule ? capsuleFacts(capsule, clock) : []));
    els.dandisetStats.replaceChildren(...(capsule ? capsuleFigures(capsule) : []));
    const version = capsule?.dandisetVersion ?? "draft";
    els.dandisetLinks.replaceChildren(...capsuleLinks(ctx, version).map((link) => el("li", null, link)));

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
          ? ` ${formatSize(results.loaded)}${results.total ? ` of ${formatSize(results.total)}` : ""}.`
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
      const skipped = results.results.skipped;
      if (skipped > 0) {
        els.resultsStatus.append(el("p", "hint", `${plural(skipped, "line")} of validation.jsonl could not be read.`));
      }
    } else if (results.kind === "unpublished") {
      els.resultsStatus.append(
        el(
          "p",
          "hint warn-note",
          "The full results of this capsule are not public on GitHub, so only the counts the records keep are shown, without messages or assets.",
        ),
      );
    } else if (results.kind === "error") {
      const retry = button("small", "Try again");
      retry.addEventListener("click", () => links.retryResults());
      els.resultsStatus.append(el("p", "hint err", results.message), retry);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // The items: what each says in the list, and what it holds once picked.
  // ---------------------------------------------------------------------------------------------

  /** The head of an issue's pane, and the line under its name in the list. */
  function issueParts(
    issue: IssueIdentity,
    results: number,
    assets: number,
    whole: number,
    ids: number,
  ): { meta: Child[]; head: HTMLElement } {
    const share = `${formatCount(assets)} of ${plural(whole, "asset")}`;
    return {
      meta: [`${severityLabel(issue.severity)} · ${plural(results, "result")} · ${share}`],
      head: el(
        "header",
        "detail-head",
        el("div", "detail-title", severityTag(issue.severity), el("h3", "detail-name", el("code", null, issue.issue))),
        sourceTags(issue),
        el(
          "div",
          "detail-stats",
          figure("detail-stat", formatCount(results), results === 1 ? "result" : "results"),
          ids > 1 ? figure("detail-stat", formatCount(ids), "IDs") : null,
          meter(assets, whole, share, `${formatPercent(assets, whole)} of the assets have it`),
        ),
      ),
    };
  }

  /** Opens an NWB file in Neurosift, when the results say where its content was streamed from. */
  function neurosiftLink(ctx: DandisetContext, results: Results, path: string, text: string): HTMLAnchorElement | null {
    const blob = results.blobs.get(path);
    const version = ctx.capsule?.dandisetVersion ?? "draft";
    const neurosift = blob && path.endsWith(".nwb") ? neurosiftUrl(blob, ctx.dandisetId, version) : null;
    if (neurosift === null) return null;
    const link = siteLink(neurosift, text, "neurosift");
    link.setAttribute("aria-label", "Open asset on Neurosift");
    return link;
  }

  /** The assets an issue is in: each with the objects it names there, and a way to open it. */
  function assetsOf(group: IssueGroup, ctx: DandisetContext, results: Results): Child[] {
    const objects = new Map<string, string[]>();
    for (const result of group.results) {
      if (result.path === null || result.object === null) continue;
      const within = objects.get(result.path) ?? [];
      if (!within.includes(result.object)) within.push(result.object);
      objects.set(result.path, within);
    }
    const open = (path: string) => neurosiftLink(ctx, results, path, "Open");
    const opens = group.paths.some((path) => open(path) !== null);

    const body = el("tbody");
    const table = el(
      "table",
      "asset-table",
      el(
        "thead",
        null,
        el(
          "tr",
          null,
          el("th", null, "Asset"),
          objects.size > 0 ? el("th", "asset-objects-col", "Objects") : null,
          opens ? el("th", "asset-link-col", "Neurosift") : null,
        ),
      ),
      body,
    );
    const empty = el("p", "empty", "No asset matches.");
    const more = el("div", "asset-more");

    function row(path: string): HTMLTableRowElement {
      const within = objects.get(path) ?? [];
      const named = el("td", "asset-objects-col");
      if (within.length > 0) {
        const rest = within.length > 1 ? el("span", "asset-rest", `+${formatCount(within.length - 1)}`) : null;
        const cell = el("span", "asset-objects", el("span", "asset-object", within[0]), rest);
        cell.title = within.join("\n");
        named.append(cell);
      }
      return el(
        "tr",
        null,
        el("td", null, el("code", "file-path", path)),
        objects.size > 0 ? named : null,
        opens ? el("td", "asset-link-col", open(path)) : null,
      );
    }

    function fill(query: string, count: number): void {
      const terms = searchTerms(query);
      const paths = group.paths.filter((path) => matchesTerms(terms, path, ...(objects.get(path) ?? [])));
      body.replaceChildren(...paths.slice(0, count).map(row));
      table.hidden = paths.length === 0;
      empty.hidden = paths.length > 0;
      clear(more);
      if (paths.length > count) {
        more.append(moreButton(`Show all ${plural(paths.length, "asset")}`, () => fill(query, Infinity)));
      }
    }

    const filter = group.paths.length >= FILTERED_FROM ? el("input", "search-input asset-filter") : null;
    if (filter !== null) {
      const label = `Filter the ${plural(group.paths.length, "asset")}`;
      filter.type = "search";
      filter.placeholder = label;
      filter.setAttribute("aria-label", label);
      filter.autocomplete = "off";
      filter.value = assetQuery;
      filter.addEventListener("input", () => {
        assetQuery = filter.value;
        fill(assetQuery, FILES);
        onChange(true);
      });
    }
    fill(filter === null ? "" : assetQuery, FILES);
    return [el("h4", null, `Assets (${formatCount(group.paths.length)})`), filter, table, empty, more];
  }

  function issueItem(group: IssueGroup, ctx: DandisetContext, results: Results): Item {
    const ids = new Map<string, number>();
    for (const result of group.results) ids.set(result.id, (ids.get(result.id) ?? 0) + 1);
    const whole = results.files || ctx.capsule?.filesStreamed || group.files;
    const { meta, head } = issueParts(group, group.results.length, group.files, whole, ids.size);
    return {
      key: group.key,
      id: group.issue,
      name: group.issue,
      severity: group.severity,
      meta,
      detail: () => {
        const messages = el("ul", "message-list");
        fillList(messages, group.messages, MESSAGES, (entry) => messageBlock(entry.message, entry.count), "message");
        const title = group.messages.length === 1 ? "Message" : `Messages (${formatCount(group.messages.length)})`;
        return [
          head,
          ...(ids.size > 1 ? [el("h4", null, `IDs (${formatCount(ids.size)})`), idList([...ids])] : []),
          el("h4", null, title),
          messages,
          ...(group.paths.length > 0 ? assetsOf(group, ctx, results) : []),
        ];
      },
    };
  }

  /** An issue of the records' counts, for when the full results are not (yet) read. */
  function countedItem(issue: DandisetIssue, ctx: DandisetContext): Item {
    const ids = Object.entries(issue.ids);
    const whole = ctx.capsule?.filesStreamed || issue.files;
    const { meta, head } = issueParts(issue, issue.results, issue.files, whole, ids.length);
    return {
      key: issueKey(issue),
      id: issue.issue,
      name: issue.issue,
      severity: issue.severity,
      meta,
      detail: () => [
        head,
        el("h4", null, ids.length === 1 ? "ID" : `IDs (${formatCount(ids.length)})`),
        idList(ids),
        ctx.results.kind === "loading"
          ? el("p", "hint", "Its messages and assets are shown once the full results are read.")
          : null,
      ],
    };
  }

  function fileItem(group: FileGroup, ctx: DandisetContext, results: Results): Item {
    const name = group.path ?? "The Dandiset as a whole";
    const count = group.results.length;
    const issues = new Set(group.results.map((result) => result.issue)).size;
    return {
      key: group.path ?? WHOLE_DANDISET,
      id: group.path ?? WHOLE_DANDISET,
      name,
      severity: null,
      meta: [
        el("span", null, `${plural(count, "result")} of ${plural(issues, "issue")}`),
        segmentedBar(severityParts(group.counts), tooltip, name),
      ],
      detail: () => {
        const sorted = [...group.results].sort((a, b) =>
          compareIssues(
            { ...a, severity: a.severity as IssueSeverity, files: 0, results: 0 },
            { ...b, severity: b.severity as IssueSeverity, files: 0, results: 0 },
          ),
        );
        const list = el("ul", "result-list");
        const row = (result: ValidationResult): HTMLElement =>
          el(
            "div",
            "result",
            el("span", "issue-head", severityTag(result.severity), el("code", "issue-name", result.issue)),
            result.object ? el("span", "file-object", result.object) : null,
            messageBlock(result.message, null),
          );
        fillList(list, sorted, RESULTS, row, "result");
        const open = group.path ? neurosiftLink(ctx, results, group.path, "Open asset on Neurosift") : null;
        return [
          el(
            "header",
            "detail-head",
            el("div", "detail-title", el("h3", "detail-name", el("code", null, name))),
            el(
              "div",
              "detail-stats",
              figure("detail-stat", formatCount(count), count === 1 ? "result" : "results"),
              figure("detail-stat", formatCount(issues), issues === 1 ? "issue" : "issues"),
              segmentedBar(severityParts(group.counts), tooltip, name),
              open ? el("span", "file-links", open) : null,
            ),
          ),
          el("h4", null, `Results (${formatCount(count)})`),
          list,
        ];
      },
    };
  }

  // ---------------------------------------------------------------------------------------------
  // The pane, and which item it shows.
  // ---------------------------------------------------------------------------------------------

  /** Whether the list holds only the issue a link asked for. */
  const pinned = (): boolean => (context?.pinnedIssue ?? null) !== null;

  /**
   * The item the pane shows: the one picked, or else the first, where the pane sits beside the list or
   * the list is pinned to one issue, which is open whatever the page has picked.
   */
  function shown(): Item | undefined {
    return (
      listed.find((item) => item.key === pickedKey) ??
      listed.find((item) => item.id === picked) ??
      (narrow && !pinned() ? undefined : listed[0])
    );
  }

  /** Draws the item shown in the pane, which sits beside the list, or under its item where narrow. */
  function renderDetail(): void {
    const item = shown();
    const pane = els.dandisetDetail;
    for (const [key, each] of buttons) {
      if (key === item?.key) each.setAttribute("aria-current", "true");
      else each.removeAttribute("aria-current");
      if (narrow) each.setAttribute("aria-expanded", String(key === item?.key));
      else each.removeAttribute("aria-expanded");
    }
    // Another item's assets start unfiltered; the one the page was set up with keeps its filter.
    const key = item?.key ?? null;
    if (drawn !== undefined && drawn !== key) assetQuery = "";
    drawn = key;
    const under = narrow && item ? buttons.get(item.key)?.parentElement : null;
    (under ?? els.dandisetIssuesCard).append(pane);
    pane.hidden = item === undefined;
    clear(pane);
    if (item) append(pane, ...item.detail());
    pane.scrollTop = 0;
  }

  function pick(item: Item): void {
    // Where the pane opens under its item, picking that item again folds it away.
    const closing = narrow && shown()?.key === item.key;
    const next = closing ? null : item.id;
    pickedKey = closing ? null : item.key;
    // The issue a list is pinned to is open as it is, whatever the page has picked.
    const noted = !pinned() && next !== picked;
    if (noted) picked = next;
    renderDetail();
    if (noted) onChange(false);
  }

  // ---------------------------------------------------------------------------------------------
  // The list: the issues, or the assets, to pick from.
  // ---------------------------------------------------------------------------------------------

  function listButton(item: Item): HTMLButtonElement {
    const pickBtn = el(
      "button",
      "pick-btn",
      item.severity ? swatch(severityClass(item.severity)) : null,
      el("code", "pick-name", item.name),
      el("span", "pick-meta", ...item.meta),
    );
    pickBtn.type = "button";
    pickBtn.setAttribute("aria-controls", els.dandisetDetail.id);
    pickBtn.addEventListener("click", () => pick(item));
    return pickBtn;
  }

  /** The items the filters keep, how many there are without the filters, and the results the kept ones hold. */
  function matchingItems(ctx: DandisetContext): { items: Item[]; all: number; kept: number } {
    const filter = controls.filter;
    if (ctx.results.kind === "loaded") {
      const results = ctx.results.results;
      const terms = searchTerms(filter.query);
      const matching = results.issues.filter((result) => resultMatches(result, filter, terms, ctx.pinnedIssue));
      return grouping === "issue"
        ? {
            items: groupByIssue(matching).map((group) => issueItem(group, ctx, results)),
            all: groupByIssue(results.issues).length,
            kept: matching.length,
          }
        : {
            items: groupByFile(matching).map((group) => fileItem(group, ctx, results)),
            all: groupByFile(results.issues).length,
            kept: matching.length,
          };
    }
    const issues = ctx.line?.issues ?? [];
    const terms = searchTerms(filter.query);
    const matching = issues.filter(
      (issue) => matchesControls(issue, filter) && countedPasses(issue, terms, ctx.pinnedIssue),
    );
    return {
      items: matching.map((issue) => countedItem(issue, ctx)),
      all: issues.length,
      kept: matching.reduce((sum, issue) => sum + issue.results, 0),
    };
  }

  /** Counts each toggle's issues among those the search, the issue pinned and the other toggles keep. */
  function renderCounts(ctx: DandisetContext): void {
    const filter = controls.filter;
    const terms = searchTerms(filter.query);
    const results = ctx.results.kind === "loaded" ? ctx.results.results.issues : null;
    const issues = ctx.line?.issues ?? NO_ISSUES;
    controls.setCounts(
      results
        ? filterFacets(results, filter, (result) => resultPasses(result, terms, ctx.pinnedIssue))
        : filterFacets(issues, filter, (issue) => countedPasses(issue, terms, ctx.pinnedIssue)),
      unfilteredFacets(results ?? issues),
    );
  }

  function renderList(): void {
    const ctx = context;
    if (!ctx) return;
    renderCounts(ctx);
    const results = ctx.results.kind === "loaded" ? ctx.results.results : null;
    els.groupFilesBtn.disabled = results === null;
    const { items, all, kept } = matchingItems(ctx);

    listed = items.slice(0, limit);
    buttons.clear();
    for (const item of listed) buttons.set(item.key, listButton(item));
    els.dandisetIssues.replaceChildren(...listed.map((item) => el("li", null, buttons.get(item.key))));

    const noun = grouping === "file" && results !== null ? "asset" : "issue";
    const count = items.length === all ? plural(all, noun) : `${formatCount(items.length)} of ${plural(all, noun)}`;
    const waiting = ctx.results.kind === "loading" && ctx.line === null;
    els.dandisetCount.textContent = waiting ? "" : `${count} · ${plural(kept, "result")}`;
    els.dandisetCount.title = results ? `${plural(results.counts.info, "info result")} not shown` : "";
    els.dandisetEmpty.hidden = items.length > 0 || ctx.results.kind === "loading";
    els.dandisetEmpty.textContent = all === 0 ? "No issues were found." : `No ${noun} matches the filters.`;
    els.dandisetMoreBtn.hidden = items.length <= limit;
    els.dandisetMoreBtn.textContent = `Show ${formatCount(Math.min(RESULTS_PAGE, items.length - limit))} more of ${plural(items.length, noun)}`;
    renderDetail();
  }

  function show(next: DandisetContext, state?: DandisetPageState): void {
    const fresh = context === null || context.dandisetId !== next.dandisetId || context.tag !== next.tag;
    context = next;
    const setUp = state ?? (fresh ? DEFAULT_DANDISET_PAGE : null);
    if (setUp !== null) {
      grouping = setUp.grouping;
      limit = setUp.shown;
      // The pane holds one item, so of several a link has open (as rows once were) the first is picked.
      picked = [...setUp.open][0] ?? null;
      pickedKey = null;
      assetQuery = setUp.assets;
      drawn = undefined;
      press(groupButtons, grouping);
    }
    renderHeader(next);

    const hasIssues = next.results.kind !== "none" || next.line !== null;
    els.dandisetIssuesCard.hidden = !hasIssues;
    els.pinnedIssue.hidden = next.pinnedIssue === null;
    els.pinnedIssueName.textContent = next.pinnedIssue ?? "";
    renderStatus(next);

    const results = next.results.kind === "loaded" ? next.results.results : null;
    const identities = results ? groupByIssue(results.issues) : (next.line?.issues ?? []);
    controls.setValidators(validatorsOf(identities));
    // After the validators, to which a filter's are fitted.
    if (setUp !== null) controls.set(setUp.filter);
    renderList();
  }

  function showProgress(next: DandisetContext): void {
    if (context?.dandisetId !== next.dandisetId || context.tag !== next.tag) return show(next);
    context = next;
    renderStatus(next);
  }

  return {
    show,
    showProgress,
    get state() {
      return {
        grouping,
        filter: controls.filter,
        shown: limit,
        open: new Set(picked === null ? [] : [picked]),
        assets: assetQuery,
      };
    },
  };
}
