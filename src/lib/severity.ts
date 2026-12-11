// The severities `dandi validate` reports, most severe first. INFO records what a validation did
// (such as streaming a file) rather than a problem, so it is not an issue.

export const SEVERITIES = ["CRITICAL", "ERROR", "WARNING", "HINT", "INFO"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const ISSUE_SEVERITIES = ["CRITICAL", "ERROR", "WARNING", "HINT"] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

/** Counts of results by severity, keyed by the lower-case names the records' columns use. */
export interface SeverityCounts {
  critical: number;
  error: number;
  warning: number;
  hint: number;
  info: number;
}

export function readSeverity(value: unknown): Severity | null {
  if (typeof value !== "string") return null;
  const upper = value.toUpperCase();
  return (SEVERITIES as readonly string[]).includes(upper) ? (upper as Severity) : null;
}

export function isIssueSeverity(severity: Severity): severity is IssueSeverity {
  return severity !== "INFO";
}

/** The column name, CSS class and token suffix for a severity: `ERROR` is `error`. */
export function severityKey(severity: Severity): keyof SeverityCounts {
  return severity.toLowerCase() as keyof SeverityCounts;
}

/** How a severity reads in prose and badges: `ERROR` is `Error`. */
export function severityLabel(severity: Severity): string {
  return severity.charAt(0) + severity.slice(1).toLowerCase();
}

/** Orders by severity, the most severe first. */
export function severityRank(severity: Severity): number {
  return SEVERITIES.indexOf(severity);
}

export function emptySeverityCounts(): SeverityCounts {
  return { critical: 0, error: 0, warning: 0, hint: 0, info: 0 };
}

/** Results of severity CRITICAL or ERROR: what keeps a capsule from counting as without errors. */
export function errorCount(counts: SeverityCounts): number {
  return counts.critical + counts.error;
}

/** Results that are issues, that is, of every severity but INFO. */
export function issueCount(counts: SeverityCounts): number {
  return counts.critical + counts.error + counts.warning + counts.hint;
}
