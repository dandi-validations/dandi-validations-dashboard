// The counts on the severity and validator toggles. Each row counts the issues that every other part
// of the filter keeps, its own toggles aside: picking a validator recounts the severities among that
// validator's issues, while the other validators keep the counts that picking them as well would add.
import { defaultFilter, showsValidator, type IssueFilter } from "./filters";
import { issueKey, type CommonIssue, type IssueIdentity } from "./issues";
import { matchesIssueQuery, type IssueQuery } from "./issueQuery";
import { ISSUE_SEVERITIES, isIssueSeverity, type IssueSeverity, type Severity } from "./severity";

export interface FacetCounts {
  severities: Record<IssueSeverity, number>;
  /** How many each validator reported; one missing has none. */
  validators: ReadonlyMap<string, number>;
}

/** An issue, or one result of one, as a Dandiset's results hold them, INFO among them. */
type Counted = Omit<IssueIdentity, "severity"> & { severity: Severity };

function noSeverities(): Record<IssueSeverity, number> {
  return Object.fromEntries(ISSUE_SEVERITIES.map((severity) => [severity, 0])) as Record<IssueSeverity, number>;
}

function add(counts: Map<string, number>, validator: string): void {
  if (validator) counts.set(validator, (counts.get(validator) ?? 0) + 1);
}

/** How many of the issues there are of each severity. */
export function severityCounts(issues: readonly IssueIdentity[]): Record<IssueSeverity, number> {
  const counts = noSeverities();
  for (const issue of issues) counts[issue.severity]++;
  return counts;
}

/** How many of the issues each validator reported. */
export function validatorCounts(issues: readonly IssueIdentity[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const issue of issues) add(counts, issue.validator);
  return counts;
}

/**
 * The counts for toggles that are the search's tags: the severities of the issues the search keeps
 * without its `severity:` term, and the validators of those it keeps without its `validator:` term.
 * Excluded terms stay, as the toggles never write them.
 */
export function queryFacets(
  issues: readonly CommonIssue[],
  query: IssueQuery,
  dandisetsOf: (issue: CommonIssue) => ReadonlySet<string>,
): FacetCounts {
  const keptWithout = (kind: "severity" | "validator"): CommonIssue[] => {
    const rest = { ...query, conditions: query.conditions.filter((test) => test.kind !== kind || test.negated) };
    return issues.filter((issue) => matchesIssueQuery(issue, rest, dandisetsOf));
  };
  return { severities: severityCounts(keptWithout("severity")), validators: validatorCounts(keptWithout("validator")) };
}

/**
 * The counts for toggles that show or hide a severity or a validator, of the issues `items` hold: an
 * issue counts once however many of its items there are, if any of them passes the rest of the filter
 * (`passes`, as its search) and the other row of toggles. INFO is not an issue, so is never counted.
 */
export function filterFacets<T extends Counted>(
  items: readonly T[],
  filter: IssueFilter,
  passes: (item: T) => boolean,
): FacetCounts {
  const severities = noSeverities();
  const validators = new Map<string, number>();
  const bySeverity = new Set<string>();
  const byValidator = new Set<string>();
  for (const item of items) {
    const severity = item.severity;
    if (!isIssueSeverity(severity) || !passes(item)) continue;
    const key = issueKey({ ...item, severity });
    if (showsValidator(filter, item.validator) && !bySeverity.has(key)) {
      bySeverity.add(key);
      severities[severity]++;
    }
    if (filter.severities.has(severity) && !byValidator.has(key)) {
      byValidator.add(key);
      add(validators, item.validator);
    }
  }
  return { severities, validators };
}

const unfiltered = new WeakMap<readonly Counted[], FacetCounts>();

/**
 * The counts with no filter at all, the most each toggle's count can be whatever the filter: every one
 * of `items` passes. Kept for each array of items, which a render reads again at every keystroke.
 */
export function unfilteredFacets(items: readonly Counted[]): FacetCounts {
  let facets = unfiltered.get(items);
  if (facets === undefined) {
    facets = filterFacets(items, defaultFilter(), () => true);
    unfiltered.set(items, facets);
  }
  return facets;
}
