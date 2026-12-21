// The search of the common issues, after the record search of CodyCBakerPhD/website and the DANDI
// Compute dashboard's: words, as everywhere else, and qualifiers that narrow by one field of an
// issue, as in `validator:pynwb dandisets:>10 -severity:hint`, every one of which must match. A field
// an issue has one value of is given once, any of several values joined by commas.
import { issueKey, type CommonIssue, type DandisetIssues } from "./issues";
import { ISSUE_SEVERITIES, type IssueSeverity } from "./severity";

/** The counts of a common issue a qualifier can compare; `files` is what the page calls assets. */
/** The qualifiers that count something, and take a number or a range. */
export const COUNT_FIELDS = ["dandisets", "results", "files", "ids"] as const;
export type CountField = (typeof COUNT_FIELDS)[number];

export type Qualifier = "severity" | "validator" | "standard" | "dandiset" | CountField;

export interface QualifierInfo {
  key: string;
  qualifier: Qualifier;
  /** What a term of it finds. */
  description: string;
}

/** What each qualifier is typed as and finds, in the order suggestions list them. */
const QUALIFIER_INFO: Readonly<Record<Qualifier, Omit<QualifierInfo, "qualifier">>> = {
  severity: { key: "severity", description: "Of a severity" },
  validator: { key: "validator", description: "From a validator" },
  standard: { key: "standard", description: "Reported against a standard" },
  dandiset: { key: "dandiset", description: "Found in a Dandiset" },
  dandisets: { key: "dandisets", description: "In this many Dandisets" },
  results: { key: "results", description: "With this many results" },
  files: { key: "assets", description: "In this many assets" },
  ids: { key: "ids", description: "Grouped from this many IDs" },
};

export function qualifierInfo(qualifier: Qualifier): QualifierInfo {
  return { qualifier, ...QUALIFIER_INFO[qualifier] };
}

/** The qualifiers, in the order suggestions list them. */
export const QUALIFIERS: readonly QualifierInfo[] = (Object.keys(QUALIFIER_INFO) as Qualifier[]).map(qualifierInfo);

/** Every name a qualifier answers to: its own, and `files` for assets, as the records call them. */
const NAMES = new Map<string, Qualifier>([...QUALIFIERS.map((info) => [info.key, info.qualifier] as const)]);
NAMES.set("files", "files");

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

/** Something to say about a term of the search, read as `lead`, the term as code, then `rest`. */
export interface QueryNote {
  lead: string;
  token: string;
  rest: string;
}

export interface IssueQuery {
  conditions: QueryCondition[];
  notes: QueryNote[];
}

/** One term of a search, and where it sits in the search's text. */
export interface QueryTerm {
  start: number;
  end: number;
  negated: boolean;
  /** The name before a colon at its start, lowercased, whether or not a qualifier has it; or null. */
  key: string | null;
  qualifier: Qualifier | null;
  /** Its text after any key, with any quotes taken away. */
  value: string;
}

/**
 * The qualifiers of a field an issue has one value of. A search gives each once: a second term could
 * only find nothing, so several values are joined by commas in one, any of which may match.
 */
export const GIVEN_ONCE: ReadonlySet<Qualifier> = new Set<Qualifier>(["severity", "validator", "standard"]);

const SEVERITY_REASON = "a severity is error, warning or hint";
const COUNT_REASON = "a count is a number, a comparison such as >10, or a range such as 5..20";
const DANDISET_REASON = "a Dandiset is its ID, such as 000020 (dandisets: counts them)";

const SPACE = /\s/;

/**
 * Splits a search into terms at spaces outside quotes. A `-` before a term excludes it, and a name
 * and a colon at its start give it a key; any other colon is part of the text, as in the issue
 * `pynwb.VectorIndex/description: argument missing`.
 */
export function parseTerms(query: string): QueryTerm[] {
  const terms: QueryTerm[] = [];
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
    const key = name ? name[1].toLowerCase() : null;
    if (name) index += name[0].length;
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
    const end = Math.min(index, query.length);
    terms.push({ start, end, negated, key, qualifier: key === null ? null : (NAMES.get(key) ?? null), value });
  }
  return terms;
}

/** A term as the search writes it, quoting a value with a space or a quote in it. */
export function formatTerm(key: string, value: string, negated = false): string {
  const written = /[\s"]/.test(value) ? `"${value.replace(/"/g, "")}"` : value;
  return `${negated ? "-" : ""}${key}:${written}`;
}

/** The comma-separated values of a qualifier, as written. */
export function valuesOf(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Whether a term gives a field an issue has one value of: not excluded, and with a value. */
export function givesField(term: QueryTerm): term is QueryTerm & { qualifier: Qualifier } {
  return term.qualifier !== null && GIVEN_ONCE.has(term.qualifier) && !term.negated && valuesOf(term.value).length > 0;
}

/** The qualifier a name stands for, if any. */
export function qualifierOf(name: string): Qualifier | null {
  return NAMES.get(name.toLowerCase()) ?? null;
}

/** The term the caret is in or just after, or an empty one where a new term would start. */
export function termAt(query: string, caret: number): QueryTerm {
  return (
    parseTerms(query).find((term) => term.start <= caret && caret <= term.end) ?? {
      start: caret,
      end: caret,
      negated: false,
      key: null,
      qualifier: null,
      value: "",
    }
  );
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

/** The qualifier a name that is none most likely meant, if one is close. */
export function closestQualifier(name: string): QualifierInfo | null {
  let best: QualifierInfo | null = null;
  let distance = 3;
  for (const info of QUALIFIERS) {
    const candidate = editDistance(name, info.key);
    if (candidate < distance) [best, distance] = [info, candidate];
  }
  return best;
}

/** The comma-separated values of a qualifier, any of which may match. */
function alternatives(value: string): string[] {
  return valuesOf(value).map((part) => part.toLowerCase());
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

function isCountField(qualifier: Qualifier): qualifier is CountField {
  return COUNT_FIELDS.some((field) => field === qualifier);
}

const ignored = (token: string, reason: string): QueryNote => ({ lead: "Ignored ", token, rest: `, as ${reason}.` });

/** A term with no qualifier: its words, including any name before a colon that is no qualifier's. */
function textCondition({ negated, key, value }: QueryTerm): QueryCondition | null {
  const text = (key === null ? value : `${key}:${value}`).toLowerCase();
  return text === "" || (text === "-" && !negated) ? null : { kind: "text", text, negated };
}

/** A note for a second term of a field an issue has one value of, with the one term that gives both. */
function repeatNote(first: QueryTerm, term: QueryTerm & { qualifier: Qualifier }, token: string): QueryNote {
  const values = [...valuesOf(first.value)];
  for (const value of valuesOf(term.value)) {
    if (!values.some((each) => each.toLowerCase() === value.toLowerCase())) values.push(value);
  }
  const joined = formatTerm(term.qualifier, values.join(","));
  return ignored(token, `an issue has one ${term.qualifier}: give several in one term, as in ${joined}`);
}

/** A note for a name that is no qualifier's but close to one's, which is likely a slip. */
function slipNote({ key, qualifier }: QueryTerm, token: string): QueryNote | null {
  const meant = key !== null && qualifier === null ? closestQualifier(key) : null;
  return (
    meant && { lead: "Searched ", token, rest: ` as text, as no qualifier is ${key}:. Did you mean ${meant.key}:?` }
  );
}

function condition(term: QueryTerm, token: string): QueryCondition | QueryNote | null {
  const { negated, qualifier, value } = term;
  if (qualifier === null) return textCondition(term);
  if (isCountField(qualifier)) {
    if (value === "") return null;
    const range = readCountRange(value);
    return range === null ? ignored(token, COUNT_REASON) : { kind: "count", field: qualifier, range, negated };
  }
  const values = alternatives(value);
  if (values.length === 0) return null;
  if (qualifier === "severity") {
    const severities = readSeverities(values);
    return severities === null ? ignored(token, SEVERITY_REASON) : { kind: "severity", severities, negated };
  }
  if (qualifier === "dandiset") {
    const dandisets = readDandisets(values);
    return dandisets === null ? ignored(token, DANDISET_REASON) : { kind: "dandiset", dandisets, negated };
  }
  return { kind: qualifier, values, negated };
}

/**
 * Reads a search into the conditions every issue it finds meets. A qualifier with no value yet (as
 * while it is typed) is left out; one whose value cannot be read is left out and noted, as is a second
 * term of a field an issue has one value of, and a name close to a qualifier's, which is searched as text.
 */
export function parseIssueQuery(query: string): IssueQuery {
  const parsed: IssueQuery = { conditions: [], notes: [] };
  const given = new Map<Qualifier, QueryTerm>();
  for (const term of parseTerms(query)) {
    const token = query.slice(term.start, term.end);
    if (givesField(term)) {
      const first = given.get(term.qualifier);
      if (first) {
        parsed.notes.push(repeatNote(first, term, token));
        continue;
      }
      given.set(term.qualifier, term);
    }
    const slip = slipNote(term, token);
    if (slip) parsed.notes.push(slip);
    const read = condition(term, token);
    if (read === null) continue;
    if ("kind" in read) parsed.conditions.push(read);
    else parsed.notes.push(read);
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
