// The search of the common issues: words, as everywhere else, and GitHub-style qualifiers that
// narrow by one field of an issue, as in `validator:pynwb dandisets:>10 -severity:hint`.
import { issueKey, type CommonIssue, type DandisetIssues } from "./issues";
import { ISSUE_SEVERITIES, type IssueSeverity } from "./severity";

/** The counts of a common issue a qualifier can compare; `files` is what the page calls assets. */
type CountField = "dandisets" | "results" | "files" | "ids";

/** Inclusive bounds; `max` may be Infinity. */
export interface CountRange {
  min: number;
  max: number;
}

export type QueryCondition =
  | { kind: "text"; text: string; negated: boolean }
  | { kind: "severity"; severities: IssueSeverity[]; negated: boolean }
  | { kind: "validator" | "standard"; values: string[]; negated: boolean }
  | { kind: "dandiset"; dandisets: string[]; negated: boolean }
  | { kind: "count"; field: CountField; range: CountRange; negated: boolean };

/** A qualifier whose value could not be read, and what it should have been. */
export interface IgnoredQualifier {
  token: string;
  reason: string;
}

export interface IssueQuery {
  conditions: QueryCondition[];
  ignored: IgnoredQualifier[];
}

type Qualifier = "severity" | "validator" | "standard" | "dandiset" | CountField;

const QUALIFIERS: Record<string, Qualifier> = {
  severity: "severity",
  validator: "validator",
  standard: "standard",
  dandiset: "dandiset",
  dandisets: "dandisets",
  results: "results",
  assets: "files",
  files: "files",
  ids: "ids",
};

const SEVERITY_REASON = "a severity is critical, error, warning or hint";
const COUNT_REASON = "a count is a number, a comparison such as >10, or a range such as 5..20";
const DANDISET_REASON = "a Dandiset is its ID, such as 000020 (dandisets: counts them)";

interface Token {
  negated: boolean;
  qualifier: Qualifier | null;
  /** The token as typed, to name it if it is ignored. */
  raw: string;
  /** Its text, or its value for a qualifier, with any quotes taken away. */
  value: string;
}

const SPACE = /\s/;

/**
 * Splits a search into tokens at spaces outside quotes. A `-` before a token excludes it, and a
 * known name and a colon at its start make it a qualifier; any other colon is part of the text,
 * as in the issue `pynwb.VectorIndex/description: argument missing`.
 */
function tokenize(query: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < query.length) {
    if (SPACE.test(query[index])) {
      index++;
      continue;
    }
    const start = index;
    const negated = query[index] === "-" && index + 1 < query.length && !SPACE.test(query[index + 1]);
    if (negated) index++;
    const name = /^([a-z]+):/i.exec(query.slice(index));
    const qualifier = name ? (QUALIFIERS[name[1].toLowerCase()] ?? null) : null;
    if (name && qualifier) index += name[0].length;
    let value = "";
    while (index < query.length && !SPACE.test(query[index])) {
      if (query[index] === '"') {
        const close = query.indexOf('"', index + 1);
        const end = close === -1 ? query.length : close;
        value += query.slice(index + 1, end);
        index = end + 1;
      } else {
        value += query[index];
        index++;
      }
    }
    tokens.push({ negated, qualifier, raw: query.slice(start, Math.min(index, query.length)), value });
  }
  return tokens;
}

/** The comma-separated values of a qualifier, any of which may match. */
function alternatives(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

/** A severity by any start of its name, so that `severity:err` is ERROR. */
function readSeverities(values: readonly string[]): IssueSeverity[] | null {
  const severities: IssueSeverity[] = [];
  for (const value of values) {
    const severity = ISSUE_SEVERITIES.find((each) => each.startsWith(value.toUpperCase()));
    if (severity === undefined) return null;
    severities.push(severity);
  }
  return severities;
}

/** A Dandiset by its ID, with or without its leading zeros. */
function readDandisets(values: readonly string[]): string[] | null {
  if (!values.every((value) => /^\d{1,6}$/.test(value))) return null;
  return values.map((value) => value.padStart(6, "0"));
}

function readNumber(text: string): number | null {
  return /^(\d+|\d{1,3}(,\d{3})+)$/.test(text) ? Number(text.replaceAll(",", "")) : null;
}

/** `N`, `>N`, `>=N`, `<N`, `<=N`, `N..M`, `N..*` or `*..M`, with commas allowed between thousands. */
export function readCountRange(text: string): CountRange | null {
  const comparison = /^(>=|<=|>|<)(.*)$/.exec(text);
  if (comparison) {
    const bound = readNumber(comparison[2]);
    if (bound === null) return null;
    switch (comparison[1]) {
      case ">":
        return { min: bound + 1, max: Infinity };
      case ">=":
        return { min: bound, max: Infinity };
      case "<":
        return { min: 0, max: bound - 1 };
      default:
        return { min: 0, max: bound };
    }
  }
  const dots = text.indexOf("..");
  if (dots !== -1) {
    const low = text.slice(0, dots);
    const high = text.slice(dots + 2);
    const min = low === "*" ? 0 : readNumber(low);
    const max = high === "*" ? Infinity : readNumber(high);
    return min === null || max === null ? null : { min, max };
  }
  const exact = readNumber(text);
  return exact === null ? null : { min: exact, max: exact };
}

const COUNT_FIELDS: readonly Qualifier[] = ["dandisets", "results", "files", "ids"];

function isCountField(qualifier: Qualifier): qualifier is CountField {
  return COUNT_FIELDS.includes(qualifier);
}

function textCondition({ negated, value }: Token): QueryCondition | null {
  const text = value.toLowerCase();
  return text === "" || (text === "-" && !negated) ? null : { kind: "text", text, negated };
}

function condition(token: Token): QueryCondition | IgnoredQualifier | null {
  const { negated, qualifier, raw, value } = token;
  if (qualifier === null) return textCondition(token);
  if (isCountField(qualifier)) {
    if (value === "") return null;
    const range = readCountRange(value);
    return range === null ? { token: raw, reason: COUNT_REASON } : { kind: "count", field: qualifier, range, negated };
  }
  const values = alternatives(value);
  if (values.length === 0) return null;
  if (qualifier === "severity") {
    const severities = readSeverities(values);
    return severities === null ? { token: raw, reason: SEVERITY_REASON } : { kind: "severity", severities, negated };
  }
  if (qualifier === "dandiset") {
    const dandisets = readDandisets(values);
    return dandisets === null ? { token: raw, reason: DANDISET_REASON } : { kind: "dandiset", dandisets, negated };
  }
  return { kind: qualifier, values, negated };
}

/**
 * Reads a search into the conditions every issue it finds meets. A qualifier with no value yet (as
 * while it is typed) is left out; one whose value cannot be read is left out and named.
 */
export function parseIssueQuery(query: string): IssueQuery {
  const parsed: IssueQuery = { conditions: [], ignored: [] };
  for (const token of tokenize(query)) {
    const read = condition(token);
    if (read === null) continue;
    if ("kind" in read) parsed.conditions.push(read);
    else parsed.ignored.push(read);
  }
  return parsed;
}

/** The Dandisets that have each issue, by its key: every one in the state, or else its examples. */
export function dandisetsByIssue(
  issues: readonly CommonIssue[],
  state: readonly DandisetIssues[] | null,
): Map<string, ReadonlySet<string>> {
  const found = new Map<string, Set<string>>();
  if (state === null) {
    for (const issue of issues) found.set(issueKey(issue), new Set(issue.exampleDandisets));
    return found;
  }
  for (const line of state) {
    for (const issue of line.issues) {
      const key = issueKey(issue);
      let dandisets = found.get(key);
      if (!dandisets) found.set(key, (dandisets = new Set()));
      dandisets.add(line.dandisetId);
    }
  }
  return found;
}

function meets(issue: CommonIssue, test: QueryCondition, dandisetsOf: () => ReadonlySet<string>): boolean {
  switch (test.kind) {
    case "text":
      return [issue.issue, issue.validator, issue.standard, issue.exampleId]
        .join("\n")
        .toLowerCase()
        .includes(test.text);
    case "severity":
      return test.severities.includes(issue.severity);
    case "validator":
    case "standard": {
      const field = issue[test.kind].toLowerCase();
      return test.values.some((value) => field.includes(value));
    }
    case "dandiset": {
      const dandisets = dandisetsOf();
      return test.dandisets.some((dandiset) => dandisets.has(dandiset));
    }
    case "count": {
      const count = issue[test.field];
      return count >= test.range.min && count <= test.range.max;
    }
  }
}

/** Whether an issue meets every condition of a search; `dandisetsOf` is asked only for `dandiset:`. */
export function matchesIssueQuery(
  issue: CommonIssue,
  query: IssueQuery,
  dandisetsOf: (issue: CommonIssue) => ReadonlySet<string>,
): boolean {
  return query.conditions.every((test) => meets(issue, test, () => dandisetsOf(issue)) !== test.negated);
}
