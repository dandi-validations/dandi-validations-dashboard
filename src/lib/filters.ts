// The issue filters: a search, the severities shown, and one validator (or all of them).
import { ISSUE_SEVERITIES, type IssueSeverity } from "./severity";
import type { IssueIdentity } from "./issues";

export interface IssueFilter {
  query: string;
  severities: ReadonlySet<IssueSeverity>;
  /** "" for every validator. */
  validator: string;
}

export function defaultFilter(): IssueFilter {
  return { query: "", severities: new Set(ISSUE_SEVERITIES), validator: "" };
}

/** Lower-cased words of a search, each of which must appear somewhere. */
export function searchTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

export function matchesTerms(terms: readonly string[], ...haystacks: (string | null | undefined)[]): boolean {
  if (terms.length === 0) return true;
  const text = haystacks.filter(Boolean).join("\n").toLowerCase();
  return terms.every((term) => text.includes(term));
}

/** Whether an issue is of a severity toggled on and from the validator picked, whatever the search. */
export function matchesControls(issue: IssueIdentity, filter: IssueFilter): boolean {
  return filter.severities.has(issue.severity) && (filter.validator === "" || issue.validator === filter.validator);
}

/** Whether an issue passes the filter, searching its name and any other text given. */
export function matchesIssue(issue: IssueIdentity, filter: IssueFilter, ...extra: (string | null)[]): boolean {
  return (
    matchesControls(issue, filter) &&
    matchesTerms(searchTerms(filter.query), issue.issue, issue.validator, issue.standard, ...extra)
  );
}

export function isDefaultFilter(filter: IssueFilter): boolean {
  return filter.query.trim() === "" && filter.validator === "" && filter.severities.size === ISSUE_SEVERITIES.length;
}
