// What the issue search's dropdown and an issue's tags write into it, after the record search of
// CodyCBakerPhD/website and the DANDI Compute dashboard's: the dropdown suggests, for the term being
// typed, the qualifiers, then the values the issues in view actually have, each with how many issues
// the search would then show; a tag puts its term in the search, or takes it out. A field an issue has
// one value of is given once, so neither offers a second term of it: a tag joins the one there.
import { plural } from "./format";
import {
  GIVEN_ONCE,
  QUALIFIERS,
  closestQualifier,
  formatTerm,
  givesField,
  matchesIssueQuery,
  parseIssueQuery,
  parseTerms,
  qualifierOf,
  readCountRange,
  termAt,
  valuesOf,
  type CountField,
  type Qualifier,
  type QualifierInfo,
  type QueryTerm,
} from "./issueQuery";
import type { CommonIssue } from "./issues";
import { ISSUE_SEVERITIES, severityKey, type IssueSeverity } from "./severity";

export interface Suggestion {
  /** The term that replaces the one being typed. */
  text: string;
  key: string;
  /** Its value, or "" for a qualifier still waiting for one. */
  value: string;
  /** What a qualifier finds, or how many issues the search would then show. */
  hint: string;
  /** Whether the term is whole, rather than a qualifier's key still waiting for its value. */
  complete: boolean;
}

export interface SuggestionGroup {
  label: string;
  suggestions: Suggestion[];
}

const MAX_VALUES = 8;

/** The bounds offered for each count, most of them `>N`; the one typed is offered too. */
const COUNT_BOUNDS: Record<CountField, readonly string[]> = {
  dandisets: ["1", ">1", ">5", ">10", ">50", ">100"],
  results: [">10", ">100", ">1000", ">10000"],
  files: [">1", ">10", ">100", ">1000"],
  ids: [">1", ">5", ">10"],
};

type DandisetsOf = (issue: CommonIssue) => ReadonlySet<string>;

/** Counts the issues a term would leave, and turns each candidate into a suggestion. */
class Counter {
  constructor(
    private readonly term: QueryTerm,
    private readonly issues: readonly CommonIssue[],
    private readonly dandisetsOf: DandisetsOf,
  ) {}

  /** How many of the issues have the value: those the term keeps, or, excluded, those it drops. */
  having(key: string, value: string): number {
    const query = parseIssueQuery(formatTerm(key, value));
    return this.issues.filter((issue) => matchesIssueQuery(issue, query, this.dandisetsOf)).length;
  }

  suggestion(key: string, value: string, having: number): Suggestion {
    const shown = this.term.negated ? this.issues.length - having : having;
    return {
      text: formatTerm(key, value, this.term.negated),
      key,
      value,
      hint: plural(shown, "issue"),
      complete: true,
    };
  }

  /** Each value with how many issues have it, those that some have, the most common first. */
  ranked(key: string, values: Iterable<string>): Suggestion[] {
    return [...values]
      .map((value) => ({ value, having: this.having(key, value) }))
      .filter(({ having }) => having > 0)
      .sort((a, b) => b.having - a.having || a.value.localeCompare(b.value))
      .slice(0, MAX_VALUES)
      .map(({ value, having }) => this.suggestion(key, value, having));
  }
}

function qualifierSuggestion(info: QualifierInfo, negated: boolean): Suggestion {
  return {
    text: `${negated ? "-" : ""}${info.key}:`,
    key: info.key,
    value: "",
    hint: info.description,
    complete: false,
  };
}

function distinct(issues: readonly CommonIssue[], field: "validator" | "standard"): Set<string> {
  return new Set(issues.map((issue) => issue[field]).filter(Boolean));
}

/** The Dandisets with the most of the issues, as many as are offered. */
function dandisetSuggestions(
  counter: Counter,
  typed: string,
  issues: readonly CommonIssue[],
  dandisetsOf: DandisetsOf,
) {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    for (const dandiset of dandisetsOf(issue)) counts.set(dandiset, (counts.get(dandiset) ?? 0) + 1);
  }
  return [...counts]
    .filter(([dandiset]) => dandiset.includes(typed))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_VALUES)
    .map(([dandiset, having]) => counter.suggestion("dandiset", dandiset, having));
}

function countSuggestions(counter: Counter, info: QualifierInfo, field: CountField, typed: string): Suggestion[] {
  const bounds = COUNT_BOUNDS[field].filter((bound) => bound.startsWith(typed));
  if (typed !== "" && !bounds.includes(typed) && readCountRange(typed) !== null) bounds.unshift(typed);
  return bounds
    .map((bound) => ({ bound, having: counter.having(info.key, bound) }))
    .filter(({ having }) => having > 0)
    .map(({ bound, having }) => counter.suggestion(info.key, bound, having));
}

function valueGroup(
  counter: Counter,
  info: QualifierInfo,
  typed: string,
  issues: readonly CommonIssue[],
  dandisetsOf: DandisetsOf,
): SuggestionGroup {
  const { key, qualifier } = info;
  switch (qualifier) {
    case "severity": {
      const names = ISSUE_SEVERITIES.map((severity) => severity.toLowerCase()).filter((name) => name.startsWith(typed));
      return { label: "Severities", suggestions: counter.ranked(key, names) };
    }
    case "validator":
    case "standard": {
      const values = [...distinct(issues, qualifier)].filter((value) => value.toLowerCase().includes(typed));
      return {
        label: qualifier === "validator" ? "Validators" : "Standards",
        suggestions: counter.ranked(key, values),
      };
    }
    case "dandiset":
      return { label: "Dandisets", suggestions: dandisetSuggestions(counter, typed, issues, dandisetsOf) };
    default:
      return { label: info.description, suggestions: countSuggestions(counter, info, qualifier, typed) };
  }
}

/**
 * The suggestions for the term at the caret: the values of its qualifier; the qualifier a name close
 * to one's likely meant; or, for words, the qualifiers starting with them and, once two letters are
 * typed, the values that have them. Counts are of the issues the rest of the search leaves.
 */
export function suggestIssueTerms(
  query: string,
  caret: number,
  issues: readonly CommonIssue[],
  dandisetsOf: DandisetsOf,
): SuggestionGroup[] {
  const at = termAt(query, caret);
  // A lone dash starts an excluded term, which has yet to be written.
  const term = at.key === null && !at.negated && at.value === "-" ? { ...at, negated: true, value: "" } : at;
  const restText = query.slice(0, term.start) + query.slice(term.end);
  const rest = parseIssueQuery(restText);
  // A field the rest of the search gives already is not offered again, but to exclude values.
  const given = new Set(parseTerms(restText).flatMap((each) => (givesField(each) ? [each.qualifier] : [])));
  const offered = (info: QualifierInfo): boolean => term.negated || !given.has(info.qualifier);
  const inView = issues.filter((issue) => matchesIssueQuery(issue, rest, dandisetsOf));
  const counter = new Counter(term, inView, dandisetsOf);
  const typed = term.value.trim().toLowerCase();
  let groups: SuggestionGroup[];

  if (term.qualifier !== null) {
    const info = QUALIFIERS.find((each) => each.qualifier === term.qualifier)!;
    groups = offered(info)
      ? [valueGroup(counter, { ...info, key: term.key ?? info.key }, typed, inView, dandisetsOf)]
      : [];
  } else if (term.key !== null) {
    const meant = closestQualifier(term.key);
    groups = meant ? [{ label: "Did you mean", suggestions: [qualifierSuggestion(meant, term.negated)] }] : [];
  } else {
    const named = QUALIFIERS.filter((info) => info.key.startsWith(typed) && offered(info));
    groups = [{ label: "Qualifiers", suggestions: named.map((info) => qualifierSuggestion(info, term.negated)) }];
    if (typed.length >= 2) {
      const values = QUALIFIERS.filter((info) => GIVEN_ONCE.has(info.qualifier) && offered(info))
        .flatMap((info) => valueGroup(counter, info, typed, inView, dandisetsOf).suggestions)
        .slice(0, MAX_VALUES);
      groups.unshift({ label: "Matching values", suggestions: values });
    }
  }
  return groups.filter((group) => group.suggestions.length > 0);
}

/** A hint's words, some of them code to type. */
export type TipPart = string | { code: string };

const EVERY_TERM: TipPart[] = [
  "Every term must match. Put ",
  { code: "-" },
  " in front to leave a term out, as in ",
  { code: "-severity:hint" },
  ", and quotes around words to find them together, as in ",
  { code: '"argument missing"' },
  ".",
];

/** A value each qualifier with names for its values takes several of, as an example. */
const SEVERAL: Partial<Record<Qualifier, string>> = {
  severity: "severity:error,warning",
  validator: "validator:pynwb,nwbinspector",
  standard: "standard:NWB,BIDS",
  dandiset: "dandiset:000020,000021",
};

const OWN_COUNT: TipPart[] = [
  "Or type your own: ",
  { code: "12" },
  ", ",
  { code: "<=5" },
  ", or a range such as ",
  { code: "5..20" },
  " or ",
  { code: "10..*" },
  ".",
];

/**
 * The hint under the suggestions for the term at the caret, on what the dropdown does not show:
 * for a new term, leaving one out and quoting a phrase; for a qualifier's value, taking several, or
 * a count of one's own. None while words are typed.
 */
export function suggestionTip(query: string, caret: number): TipPart[] | null {
  const term = termAt(query, caret);
  if (term.key === null) return term.value === "" || term.value === "-" ? EVERY_TERM : null;
  if (term.qualifier === null) return null;
  const several = SEVERAL[term.qualifier];
  return several === undefined ? OWN_COUNT : ["Commas take any of several, as in ", { code: several }, "."];
}

/** The search with a suggestion in place of the term at the caret, and where the caret goes. */
export function applySuggestion(
  query: string,
  caret: number,
  suggestion: Suggestion,
): { query: string; caret: number } {
  const term = termAt(query, caret);
  const before = query.slice(0, term.start);
  const after = query.slice(term.end);
  const inserted = suggestion.complete ? `${suggestion.text} ` : suggestion.text;
  const next = before + inserted + (suggestion.complete ? after.trimStart() : after);
  return { query: next, caret: before.length + inserted.length };
}

/** Whether a term is the tag `key:value`, written as it is or in another case, and not excluded. */
function isTag(term: QueryTerm, key: string, value: string): boolean {
  return (
    !term.negated && term.qualifier === qualifierOf(key) && term.value.trim().toLowerCase() === value.toLowerCase()
  );
}

/** Whether a tag's key is of a field an issue has one value of. */
function isGivenOnce(key: string): boolean {
  const qualifier = qualifierOf(key);
  return qualifier !== null && GIVEN_ONCE.has(qualifier);
}

/** The term that gives a field an issue has one value of, the first of them, if the search has one. */
function fieldTerm(terms: readonly QueryTerm[], key: string): QueryTerm | undefined {
  return isGivenOnce(key) ? terms.find((term) => givesField(term) && term.qualifier === qualifierOf(key)) : undefined;
}

const sameValue = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Whether the search has the tag `key:value` in it: for a field an issue has one of, among its values. */
export function hasTag(query: string, key: string, value: string): boolean {
  const terms = parseTerms(query);
  if (isGivenOnce(key)) {
    return valuesOf(fieldTerm(terms, key)?.value ?? "").some((each) => sameValue(each, value));
  }
  return terms.some((term) => isTag(term, key, value));
}

/** The search with the tag `key:value` added at its end. */
function addTag(query: string, key: string, value: string): string {
  const before = query.trimEnd();
  return `${before}${before ? " " : ""}${formatTerm(key, value)}`;
}

/** The search with a term in place of another, or with that one taken out where it is "". */
function replaceTerm(query: string, term: QueryTerm, text: string): string {
  const before = query.slice(0, term.start);
  const after = query.slice(term.end);
  if (text !== "") return `${before}${text}${after}`;
  const [head, tail] = [before.trimEnd(), after.trimStart()];
  return `${head}${head && tail ? " " : ""}${tail}`;
}

/**
 * The search with the tag `key:value` taken out if it has it, or else put in: for a field an issue has
 * one value of, among the values of the term that gives it, else a term of its own at the end.
 */
export function toggleTag(query: string, key: string, value: string): string {
  const terms = parseTerms(query);
  const field = fieldTerm(terms, key);
  if (field) {
    const values = valuesOf(field.value);
    const kept = values.filter((each) => !sameValue(each, value));
    const next = kept.length < values.length ? kept : [...values, value];
    return replaceTerm(query, field, next.length ? formatTerm(key, next.join(",")) : "");
  }
  const kept = terms.filter((term) => !isTag(term, key, value));
  if (kept.length < terms.length) return kept.map((term) => query.slice(term.start, term.end)).join(" ");
  return addTag(query, key, value);
}

/** The search with each value put in its `key:` term, where it is not in it already. */
function withTags(query: string, key: string, values: readonly string[]): string {
  return values.reduce((folded, value) => (hasTag(folded, key, value) ? folded : toggleTag(folded, key, value)), query);
}

/**
 * The search with the severities a link keeps apart from it (as links did before the severity toggles
 * became the search's tags) put in it as a `severity:` tag. Every severity needs none, and none at all,
 * which would find nothing, is dropped.
 */
export function withSeverityTag(query: string, severities: ReadonlySet<IssueSeverity>): string {
  const kept = ISSUE_SEVERITIES.filter((severity) => severities.has(severity));
  if (kept.length === 0 || kept.length === ISSUE_SEVERITIES.length) return query;
  return withTags(query, "severity", kept.map(severityKey));
}

/**
 * The search with the validators a link keeps apart from it (as links did before the validator toggles
 * became the search's tags) put in it as a `validator:` tag. Every validator (null) needs none, and none
 * at all, which would find nothing, is dropped.
 */
export function withValidatorTag(query: string, validators: ReadonlySet<string> | null): string {
  return validators === null ? query : withTags(query, "validator", [...validators]);
}
