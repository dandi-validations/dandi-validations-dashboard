// summary.tsv: one row per capsule tag, newest first, as the records' code/summary.py writes it.
import { parseTsv, numberCell, requireColumns, textCell } from "./tsv";
import type { SeverityCounts } from "./severity";
import type { StatusCounts } from "./status";

export interface TagSummary {
  tag: string;
  dandisets: number;
  status: StatusCounts;
  /** Successful capsules with no result of severity CRITICAL or ERROR. */
  withoutErrors: number;
  severities: SeverityCounts;
  assets: number;
  filesStreamed: number;
  filesMissingContent: number;
  /** Files with at least one result of severity CRITICAL, ERROR or WARNING. */
  filesWithIssues: number;
  wallClockSeconds: number;
  peakRssBytes: number;
  firstCapsule: string | null;
  lastCapsule: string | null;
}

const COLUMNS = ["capsule_tag", "dandisets", "successful", "failed", "without_errors", "error", "warning"];

export function readSummary(text: string): TagSummary[] {
  const rows = parseTsv(text);
  requireColumns(rows, COLUMNS, "summary.tsv");
  const count = (value: string | undefined): number => numberCell(value) ?? 0;
  return rows
    .filter((row) => textCell(row.capsule_tag) !== null)
    .map((row) => ({
      tag: row.capsule_tag.trim(),
      dandisets: count(row.dandisets),
      status: {
        successful: count(row.successful),
        pending: count(row.pending),
        stalled: count(row.stalled),
        failed: count(row.failed),
        unknown: count(row.unknown),
      },
      withoutErrors: count(row.without_errors),
      severities: {
        critical: count(row.critical),
        error: count(row.error),
        warning: count(row.warning),
        hint: count(row.hint),
        info: count(row.info),
      },
      assets: count(row.assets),
      filesStreamed: count(row.files_streamed),
      filesMissingContent: count(row.files_missing_content),
      filesWithIssues: count(row.files_with_issues),
      wallClockSeconds: count(row.wall_clock_seconds),
      peakRssBytes: count(row.peak_rss_bytes),
      firstCapsule: textCell(row.first_capsule),
      lastCapsule: textCell(row.last_capsule),
    }));
}
