// A capsule's results: its derivatives/validation.jsonl, one JSON object per line as
// `dandi validate --format json_lines` writes them. Grouped here into the issues the records count
// (see issueName) and the files they are in.
import { compareIssues, issueKey, standardOf, type IssueIdentity } from "./issues";
import {
  emptySeverityCounts,
  isIssueSeverity,
  readSeverity,
  severityKey,
  type IssueSeverity,
  type Severity,
  type SeverityCounts,
} from "./severity";

export interface ValidationResult extends Omit<IssueIdentity, "severity"> {
  severity: Severity;
  /** The full ID, as the validator reported it. */
  id: string;
  message: string;
  /** The file, relative to the Dandiset, or null for a result about the Dandiset as a whole. */
  path: string | null;
  /** The object inside the file that pynwb names, e.g. `units/spike_times_index`. */
  object: string | null;
}

/** pynwb names the object of each issue in its ID. */
const PYNWB_OBJECT = /^(pynwb\.\S+) \([^()]*\): (.*)$/s;
/** Some of its messages also quote the data that the file holds there. */
const QUOTED_DATA = /(got non-array data) '.*'$/s;

/**
 * The issue a result's ID reports, as the records' code/common_issues.py counts it: without the
 * object and the data that pynwb names in its IDs, so one issue is counted once wherever it is.
 */
export function issueName(id: string): string {
  const match = PYNWB_OBJECT.exec(id);
  if (match === null) return id;
  return `${match[1]}: ${match[2].replace(QUOTED_DATA, "$1")}`;
}

/** A path the run recorded, made relative to the Dandiset it validated. */
export function relativePath(path: string, dandisetId: string): string {
  const marker = `/sourcedata/${dandisetId}/`;
  const at = path.indexOf(marker);
  return at === -1 ? path : path.slice(at + marker.length);
}

export interface Results {
  /** Every result but INFO. */
  issues: ValidationResult[];
  counts: SeverityCounts;
  /** Where each streamed file's content was read from, by path. */
  blobs: Map<string, string>;
  /** Files whose content was streamed, or could not be. */
  files: number;
  /** Lines that were not a result. */
  skipped: number;
}

const STREAMED_FROM = /streams it from (https:\/\/\S+)/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function objectOf(record: Record<string, unknown>): string | null {
  const within = record.within_asset_paths;
  if (!isRecord(within)) return null;
  const objects = Object.values(within).filter((value): value is string => typeof value === "string");
  return objects.length > 0 ? objects.join(", ") : null;
}

/** A line of the results as a record with a severity and an ID, or null for anything else. */
function readRecord(line: string): { record: Record<string, unknown>; severity: Severity; id: string } | null {
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isRecord(record) || typeof record.id !== "string") return null;
  const severity = readSeverity(record.severity);
  return severity === null ? null : { record, severity, id: record.id };
}

const STREAMING = new Set(["DANDI.FILE_CONTENT_STREAMED", "DANDI.FILE_CONTENT_MISSING"]);

export function readResults(text: string, dandisetId: string): Results {
  const issues: ValidationResult[] = [];
  const counts = emptySeverityCounts();
  const blobs = new Map<string, string>();
  const files = new Set<string>();
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const read = readRecord(line);
    if (read === null) {
      skipped++;
      continue;
    }
    const { record, severity, id } = read;
    counts[severityKey(severity)]++;
    const origin = isRecord(record.origin) ? record.origin : {};
    const path = str(record.path) ? relativePath(str(record.path), dandisetId) : null;
    const message = str(record.message);
    if (STREAMING.has(id) && path !== null) {
      files.add(path);
      const blob = STREAMED_FROM.exec(message);
      if (blob) blobs.set(path, blob[1]);
    }
    if (!isIssueSeverity(severity)) continue;
    issues.push({
      id,
      issue: issueName(id),
      severity,
      validator: str(origin.validator),
      standard: standardOf(str(origin.validator), str(origin.standard)),
      message,
      path,
      object: objectOf(record),
    });
  }
  return { issues, counts, blobs, files: files.size, skipped };
}

export interface MessageCount {
  message: string;
  count: number;
}

/** How a Dandiset's results are listed: a row for each issue, or for each asset they are in. */
export const GROUPINGS = ["issue", "file"] as const;
export type Grouping = (typeof GROUPINGS)[number];

/** How many rows of a Dandiset's results are shown at first, and how many more each ask adds. */
export const RESULTS_PAGE = 50;

export interface IssueGroup extends IssueIdentity {
  key: string;
  results: ValidationResult[];
  /** The files it is in, sorted. */
  paths: string[];
  files: number;
  /** Its distinct messages, the most frequent first. */
  messages: MessageCount[];
}

function countMessages(results: readonly ValidationResult[]): MessageCount[] {
  const counts = new Map<string, number>();
  for (const result of results) counts.set(result.message, (counts.get(result.message) ?? 0) + 1);
  return [...counts]
    .map(([message, count]) => ({ message, count }))
    .sort((a, b) => b.count - a.count || a.message.localeCompare(b.message));
}

/** The results grouped into issues, the most severe and widespread first. */
export function groupByIssue(results: readonly ValidationResult[]): IssueGroup[] {
  const groups = new Map<string, ValidationResult[]>();
  for (const result of results) {
    if (!isIssueSeverity(result.severity)) continue;
    const key = issueKey({ ...result, severity: result.severity });
    const group = groups.get(key);
    if (group) group.push(result);
    else groups.set(key, [result]);
  }
  return [...groups.entries()]
    .map(([key, members]) => {
      const paths = [...new Set(members.map((result) => result.path).filter((path) => path !== null))].sort();
      const first = members[0];
      return {
        key,
        issue: first.issue,
        severity: first.severity as IssueSeverity,
        validator: first.validator,
        standard: first.standard,
        results: members,
        paths,
        files: paths.length,
        messages: countMessages(members),
      };
    })
    .sort((a, b) => compareIssues({ ...a, results: a.results.length }, { ...b, results: b.results.length }));
}

export interface FileGroup {
  /** The file, or null for the results about the Dandiset as a whole. */
  path: string | null;
  results: ValidationResult[];
  counts: SeverityCounts;
}

/** The results grouped by file, those with the most severe and most results first. */
export function groupByFile(results: readonly ValidationResult[]): FileGroup[] {
  const groups = new Map<string | null, ValidationResult[]>();
  for (const result of results) {
    const group = groups.get(result.path);
    if (group) group.push(result);
    else groups.set(result.path, [result]);
  }
  return [...groups.entries()]
    .map(([path, members]) => {
      const counts = emptySeverityCounts();
      for (const result of members) counts[severityKey(result.severity)]++;
      return { path, results: members, counts };
    })
    .sort(
      (a, b) =>
        b.counts.error - a.counts.error ||
        b.results.length - a.results.length ||
        (a.path ?? "").localeCompare(b.path ?? ""),
    );
}
