// The issues the capsules of a tag found, in the records' two layers (see the records'
// docs/common_issues.md): common_issues.tsv, one row per issue over every Dandiset, and
// capsule_issues.jsonl, one line per successful capsule with the issues in its results.
import { numberCell, parseTsv, requireColumns, textCell } from "./tsv";
import { readSeverity, severityRank, type IssueSeverity } from "./severity";

/** What makes an issue one issue: its name, and where its results come from. */
export interface IssueIdentity {
  issue: string;
  severity: IssueSeverity;
  validator: string;
  /** The standard it was reported against, or "" for none. */
  standard: string;
}

export interface CommonIssue extends IssueIdentity {
  /** Dandisets with at least one result of it. */
  dandisets: number;
  shareOfDandisets: number;
  results: number;
  files: number;
  /** Distinct IDs grouped into it. */
  ids: number;
  exampleId: string;
  exampleDandisets: string[];
}

export interface DandisetIssue extends IssueIdentity {
  results: number;
  files: number;
  /** The results of each full ID grouped into the issue. */
  ids: Record<string, number>;
}

export interface DandisetIssues {
  dandisetId: string;
  createdAt: string | null;
  issues: DandisetIssue[];
}

/**
 * The standard each validator checks against, for its results that `dandi validate` names none for:
 * nwbinspector's are NWB's best practices, as pynwb's are NWB's schema.
 */
const VALIDATOR_STANDARDS = new Map([["nwbinspector", "NWB"]]);

/** The standard a result was reported against: the one it names, or else its validator's, or "". */
export function standardOf(validator: string, standard: string): string {
  return standard || (VALIDATOR_STANDARDS.get(validator) ?? "");
}

/** One key per issue, the same for a row of the table and an entry of the state. */
export function issueKey(issue: IssueIdentity): string {
  return [issue.issue, issue.severity, issue.validator, issue.standard].join("\u001f");
}

function readIssueSeverity(value: unknown): IssueSeverity | null {
  const severity = readSeverity(value);
  return severity === null || severity === "INFO" ? null : severity;
}

const COLUMNS = ["issue", "severity", "validator", "dandisets", "results", "files"];

export function readCommonIssues(text: string): CommonIssue[] {
  const rows = parseTsv(text);
  requireColumns(rows, COLUMNS, "common_issues.tsv");
  const issues: CommonIssue[] = [];
  for (const row of rows) {
    const severity = readIssueSeverity(row.severity);
    const issue = textCell(row.issue);
    if (severity === null || issue === null) continue;
    const validator = textCell(row.validator) ?? "";
    issues.push({
      issue,
      severity,
      validator,
      standard: standardOf(validator, textCell(row.standard) ?? ""),
      dandisets: numberCell(row.dandisets) ?? 0,
      shareOfDandisets: numberCell(row.share_of_dandisets) ?? 0,
      results: numberCell(row.results) ?? 0,
      files: numberCell(row.files) ?? 0,
      ids: numberCell(row.ids) ?? 1,
      exampleId: textCell(row.example_id) ?? issue,
      exampleDandisets: (textCell(row.example_dandisets) ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    });
  }
  return issues;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readDandisetIssue(value: unknown): DandisetIssue | null {
  if (!isRecord(value)) return null;
  const severity = readIssueSeverity(value.severity);
  if (severity === null || typeof value.issue !== "string") return null;
  const ids: Record<string, number> = {};
  if (isRecord(value.ids)) {
    for (const [id, count] of Object.entries(value.ids)) {
      if (typeof count === "number") ids[id] = count;
    }
  }
  const validator = typeof value.validator === "string" ? value.validator : "";
  return {
    issue: value.issue,
    severity,
    validator,
    standard: standardOf(validator, typeof value.standard === "string" ? value.standard : ""),
    results: typeof value.results === "number" ? value.results : 0,
    files: typeof value.files === "number" ? value.files : 0,
    ids,
  };
}

/** The state, one line per successful capsule; a line that does not read is skipped. */
export function readCapsuleIssues(text: string): DandisetIssues[] {
  const lines: DandisetIssues[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isRecord(value) || typeof value.dandiset_id !== "string") continue;
    const issues = Array.isArray(value.issues) ? value.issues.map(readDandisetIssue) : [];
    lines.push({
      dandisetId: value.dandiset_id,
      createdAt: typeof value.created_at === "string" ? value.created_at : null,
      issues: issues.filter((issue): issue is DandisetIssue => issue !== null).sort(compareIssues),
    });
  }
  return lines.sort((a, b) => a.dandisetId.localeCompare(b.dandisetId));
}

/** The most severe first, then those in the most files, then those with the most results. */
export function compareIssues(
  a: IssueIdentity & { files: number; results: number },
  b: IssueIdentity & { files: number; results: number },
): number {
  return (
    severityRank(a.severity) - severityRank(b.severity) ||
    b.files - a.files ||
    b.results - a.results ||
    a.issue.localeCompare(b.issue)
  );
}

export interface IssueOccurrence {
  dandisetId: string;
  results: number;
  files: number;
  ids: Record<string, number>;
}

/** Each Dandiset with an issue, those with the most results first. */
export function occurrencesOf(issue: IssueIdentity, state: readonly DandisetIssues[]): IssueOccurrence[] {
  const key = issueKey(issue);
  const found: IssueOccurrence[] = [];
  for (const line of state) {
    const match = line.issues.find((candidate) => issueKey(candidate) === key);
    if (match) found.push({ dandisetId: line.dandisetId, results: match.results, files: match.files, ids: match.ids });
  }
  return found.sort((a, b) => b.results - a.results || a.dandisetId.localeCompare(b.dandisetId));
}

/** The orders the common issues can be listed in. */
export const ISSUE_ORDERS = ["dandisets", "results", "files", "severity"] as const;
export type IssueOrder = (typeof ISSUE_ORDERS)[number];

/** What each order ranks an issue by, the more severe the greater. */
const KEYS: Record<IssueOrder, (issue: CommonIssue) => number> = {
  dandisets: (issue) => issue.dandisets,
  results: (issue) => issue.results,
  files: (issue) => issue.files,
  severity: (issue) => -severityRank(issue.severity),
};

/**
 * The issues in an order, the greatest first unless ascending. Only the order's own key turns
 * around: ties still go to those in the most Dandisets, then with the most results.
 */
export function orderIssues(issues: readonly CommonIssue[], order: IssueOrder, ascending = false): CommonIssue[] {
  const key = KEYS[order];
  const direction = ascending ? 1 : -1;
  return [...issues].sort(
    (a, b) =>
      direction * (key(a) - key(b)) ||
      b.dandisets - a.dandisets ||
      b.results - a.results ||
      a.issue.localeCompare(b.issue),
  );
}

/** The validators the issues come from, sorted, each with how many of the issues it reported, for the filter. */
export function validatorCounts(issues: readonly IssueIdentity[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { validator } of issues) {
    if (validator) counts.set(validator, (counts.get(validator) ?? 0) + 1);
  }
  return new Map([...counts].sort(([a], [b]) => a.localeCompare(b)));
}
