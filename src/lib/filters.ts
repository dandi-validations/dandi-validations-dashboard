// The issue filters: a search, the severities shown, and the validators shown (or all of them).
import { ISSUE_SEVERITIES, type IssueSeverity } from "./severity";
import type { IssueIdentity } from "./issues";

export interface IssueFilter {
  query: string;
  severities: ReadonlySet<IssueSeverity>;
  /** The validators shown, or null for every one, those not yet known included. */
  validators: ReadonlySet<string> | null;
}

export function defaultFilter(): IssueFilter {
  return { query: "", severities: new Set(ISSUE_SEVERITIES), validators: null };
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

/** Whether a validator is among those a filter shows. */
export function showsValidator(filter: IssueFilter, validator: string): boolean {
  return filter.validators === null || filter.validators.has(validator);
}

/** Whether an issue is of a severity and from a validator toggled on, whatever the search. */
export function matchesControls(issue: IssueIdentity, filter: IssueFilter): boolean {
  return filter.severities.has(issue.severity) && showsValidator(filter, issue.validator);
}

/** Whether an issue passes the filter, searching its name and any other text given. */
export function matchesIssue(issue: IssueIdentity, filter: IssueFilter, ...extra: (string | null)[]): boolean {
  return (
    matchesControls(issue, filter) &&
    matchesTerms(searchTerms(filter.query), issue.issue, issue.validator, issue.standard, ...extra)
  );
}

export function isDefaultFilter(filter: IssueFilter): boolean {
  return filter.query.trim() === "" && filter.validators === null && filter.severities.size === ISSUE_SEVERITIES.length;
}

/**
 * The validators shown, fitted to those offered: null (every one) where they are all shown, or where
 * none of those named is offered, as a link to another Dandiset's may name; otherwise those of them
 * offered, in their order. None at all stays none.
 */
export function fitValidators(
  shown: ReadonlySet<string> | null,
  offered: readonly string[],
): ReadonlySet<string> | null {
  if (shown === null || shown.size === 0) return shown;
  const kept = offered.filter((validator) => shown.has(validator));
  return kept.length === 0 || kept.length === offered.length ? null : new Set(kept);
}

/** The validators shown once one of those offered is toggled on or off. */
export function toggleValidator(
  shown: ReadonlySet<string> | null,
  validator: string,
  offered: readonly string[],
): ReadonlySet<string> | null {
  const on = shown === null || shown.has(validator);
  const kept = offered.filter((each) => (each === validator ? !on : shown === null || shown.has(each)));
  return kept.length === offered.length ? null : new Set(kept);
}
