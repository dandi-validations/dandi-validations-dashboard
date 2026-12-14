// The common issues of a capsule tag: one row per issue, the most widespread first, each with the
// share of the Dandisets that have it; open one to see which, and follow one to its results. Under
// each, tags reading `key | value` (its severity, validator and standard) put their term in the
// search, or take it out, as the tags on CodyCBakerPhD/website's records and DANDI Compute's jobs do.
// The issues open are the tab's to keep, so that a link to it opens them again.
import { formatCount, formatPercent, plural } from "../lib/format";
import type { QueryNote } from "../lib/issueQuery";
import { occurrencesOf, type CommonIssue, type DandisetIssues } from "../lib/issues";
import { clear, disclose, el, followInPlace } from "./dom";
import { meter } from "./marks";
import { severityTag } from "./palette";
import { tagValue } from "./toolIcons";

export interface DandisetLinks {
  href(dandisetId: string, issue?: string): string;
  open(dandisetId: string, issue?: string): void;
}

/** The issue search, as an issue's tags read and change it. */
export interface IssueTags {
  /** Whether the search has the tag `key:value` in it. */
  has(key: string, value: string): boolean;
  /** Puts the tag in the search, or takes it out. */
  toggle(key: string, value: string): void;
}

/** The rows a page has open, by name, which a link to it opens again. */
export interface OpenRows {
  has(key: string): boolean;
  /** Notes a row a person opened or closed. */
  set(key: string, open: boolean): void;
}

export interface CommonIssuesElements {
  list: HTMLOListElement;
  empty: HTMLParagraphElement;
  more: HTMLButtonElement;
  count: HTMLSpanElement;
}

/** A link to one Dandiset's view, followed in place on a plain click. */
export function dandisetLink(
  links: DandisetLinks,
  dandisetId: string,
  issue?: string,
  text = dandisetId,
): HTMLAnchorElement {
  const link = el("a", "dandiset-link", text);
  link.href = links.href(dandisetId, issue);
  followInPlace(link, () => links.open(dandisetId, issue));
  return link;
}

/** How many Dandisets the share is of: those whose results were read. */
function dandisetsRead(issue: CommonIssue, state: readonly DandisetIssues[] | null): number {
  if (state !== null) return state.length;
  return issue.shareOfDandisets > 0 ? Math.round(issue.dandisets / issue.shareOfDandisets) : issue.dandisets;
}

/** Fills an issue's body the first time it is opened. */
function fillIssueBody(
  body: HTMLElement,
  issue: CommonIssue,
  state: readonly DandisetIssues[] | null,
  links: DandisetLinks,
): void {
  if (state === null) {
    body.append(
      el("p", "hint", "The Dandisets with the most results of it:"),
      el(
        "p",
        "dandiset-list",
        ...issue.exampleDandisets.flatMap((id, index) => [index ? ", " : "", dandisetLink(links, id, issue.issue)]),
      ),
    );
    return;
  }
  const rows = occurrencesOf(issue, state).map((found) =>
    el(
      "tr",
      null,
      el("td", null, dandisetLink(links, found.dandisetId, issue.issue)),
      el("td", "num", formatCount(found.results)),
      el("td", "num", formatCount(found.files)),
    ),
  );
  const head = el("tr", null, el("th", null, "Dandiset"), el("th", "num", "Results"), el("th", "num", "Assets"));
  body.append(el("table", "mini-table", el("thead", null, head), el("tbody", null, ...rows)));
  if (issue.ids > 1) {
    body.append(
      el(
        "p",
        "hint",
        `Grouped from ${plural(issue.ids, "ID")}; the one with the most results is `,
        el("code", null, issue.exampleId),
        ".",
      ),
    );
  }
}

/** A tag reading `key | value`, pressed while its term is in the search. */
function tagButton(tags: IssueTags, key: string, value: string): HTMLButtonElement {
  const pressed = tags.has(key, value);
  const button = el("button", "issue-tag", el("span", "issue-tag-key", key), tagValue(key, value));
  button.type = "button";
  button.setAttribute("aria-pressed", String(pressed));
  button.title = pressed ? `Take ${key}:${value} out of the search` : `Search for ${key}:${value}`;
  button.addEventListener("click", () => tags.toggle(key, value));
  return button;
}

// The tags sit between the header that opens an issue and its body, so they stay in view while it is
// closed, and the body is a sibling of the <details> rather than inside it; the header is the
// <summary>, which would hide buttons nested in it from assistive technology.
function issueRow(
  issue: CommonIssue,
  index: number,
  state: readonly DandisetIssues[] | null,
  links: DandisetLinks,
  tags: IssueTags,
  open: OpenRows,
): HTMLLIElement {
  const read = dandisetsRead(issue, state);
  const summary = el(
    "summary",
    "issue-summary issue-summary-tagged",
    el("span", "issue-head", severityTag(issue.severity), el("code", "issue-name", issue.issue)),
    meter(
      issue.dandisets,
      read,
      `${formatCount(issue.dandisets)} of ${formatCount(read)}`,
      `${formatPercent(issue.dandisets, read)} of the Dandisets read have it`,
    ),
  );
  const details = el("details", "issue-row", summary);
  const tagRow = el(
    "div",
    "issue-tags",
    tagButton(tags, "severity", issue.severity.toLowerCase()),
    issue.validator ? tagButton(tags, "validator", issue.validator) : null,
    issue.standard ? tagButton(tags, "standard", issue.standard) : null,
    el("span", "issue-tags-counts", `${plural(issue.results, "result")} in ${plural(issue.files, "asset")}`),
  );
  const body = el("div", "issue-body");
  body.id = `common-issue-${index}`;
  body.hidden = true;
  summary.setAttribute("aria-controls", body.id);
  const reveal = (): void => {
    if (details.open && body.childElementCount === 0) fillIssueBody(body, issue, state, links);
    body.hidden = !details.open;
  };
  details.addEventListener("toggle", reveal);
  disclose(details, open.has(issue.issue), (opened) => open.set(issue.issue, opened));
  reveal();
  return el("li", null, details, tagRow, body);
}

/** Draws the first `limit` of the issues that pass the filters, out of `total` issues in all. */
export function renderCommonIssues(
  els: CommonIssuesElements,
  issues: readonly CommonIssue[],
  total: number,
  state: readonly DandisetIssues[] | null,
  limit: number,
  links: DandisetLinks,
  tags: IssueTags,
  open: OpenRows,
): void {
  clear(els.list);
  els.count.textContent =
    issues.length === total ? plural(total, "issue") : `${formatCount(issues.length)} of ${plural(total, "issue")}`;
  els.empty.hidden = issues.length > 0;
  els.empty.textContent =
    total === 0 ? "No issues were found in the results of this capsule tag." : "No issue matches the filters.";
  els.list.append(...issues.slice(0, limit).map((issue, index) => issueRow(issue, index, state, links, tags, open)));
  els.more.hidden = issues.length <= limit;
  els.more.textContent = `Show all ${plural(issues.length, "issue")}`;
}

/** Says what became of each term of the search that could not be used as typed. */
export function renderQueryNotes(note: HTMLParagraphElement, notes: readonly QueryNote[]): void {
  note.replaceChildren(
    ...notes.flatMap((each, index) => [index ? " " : "", each.lead, el("code", null, each.token), each.rest]),
  );
  note.hidden = notes.length === 0;
}
