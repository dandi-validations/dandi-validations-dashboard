// The common issues of a capsule tag: one row per issue, the most widespread first, each with the
// share of the Dandisets that have it; open one to see which, and follow one to its results.
import { formatCount, formatPercent, plural } from "../lib/format";
import type { IgnoredQualifier } from "../lib/issueQuery";
import { occurrencesOf, type CommonIssue, type DandisetIssues } from "../lib/issues";
import { clear, el, followInPlace } from "./dom";
import { meter } from "./marks";
import { severityTag } from "./palette";

export interface DandisetLinks {
  href(dandisetId: string, issue?: string): string;
  open(dandisetId: string, issue?: string): void;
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

function issueBody(issue: CommonIssue, state: readonly DandisetIssues[] | null, links: DandisetLinks): HTMLElement {
  const body = el("div", "issue-body");
  if (state === null) {
    body.append(
      el("p", "hint", "The Dandisets with the most results of it:"),
      el(
        "p",
        "dandiset-list",
        ...issue.exampleDandisets.flatMap((id, index) => [index ? ", " : "", dandisetLink(links, id, issue.issue)]),
      ),
    );
    return body;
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
  return body;
}

function issueRow(issue: CommonIssue, state: readonly DandisetIssues[] | null, links: DandisetLinks): HTMLLIElement {
  const read = dandisetsRead(issue, state);
  const meta = [
    issue.validator,
    issue.standard,
    `${plural(issue.results, "result")} in ${plural(issue.files, "asset")}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const summary = el(
    "summary",
    "issue-summary",
    el("span", "issue-head", severityTag(issue.severity), el("code", "issue-name", issue.issue)),
    el("span", "issue-meta", meta),
    meter(
      issue.dandisets,
      read,
      `${formatCount(issue.dandisets)} of ${formatCount(read)}`,
      `${formatPercent(issue.dandisets, read)} of the Dandisets read have it`,
    ),
  );
  const details = el("details", "issue-row", summary);
  details.addEventListener("toggle", () => {
    if (details.open && details.childElementCount === 1) details.append(issueBody(issue, state, links));
  });
  return el("li", null, details);
}

/** Draws the first `limit` of the issues that pass the filters, out of `total` issues in all. */
export function renderCommonIssues(
  els: CommonIssuesElements,
  issues: readonly CommonIssue[],
  total: number,
  state: readonly DandisetIssues[] | null,
  limit: number,
  links: DandisetLinks,
): void {
  clear(els.list);
  els.count.textContent =
    issues.length === total ? plural(total, "issue") : `${formatCount(issues.length)} of ${plural(total, "issue")}`;
  els.empty.hidden = issues.length > 0;
  els.empty.textContent =
    total === 0 ? "No issues were found in the results of this capsule tag." : "No issue matches the filters.";
  els.list.append(...issues.slice(0, limit).map((issue) => issueRow(issue, state, links)));
  els.more.hidden = issues.length <= limit;
  els.more.textContent = `Show all ${plural(issues.length, "issue")}`;
}

/** Names each qualifier of the search that was left out, and what its value should have been. */
export function renderIgnoredQualifiers(note: HTMLParagraphElement, ignored: readonly IgnoredQualifier[]): void {
  note.replaceChildren(
    ...ignored.flatMap((each, index) => [
      index ? " " : "",
      "Ignored ",
      el("code", null, each.token),
      `, as ${each.reason}.`,
    ]),
  );
  note.hidden = ignored.length === 0;
}
