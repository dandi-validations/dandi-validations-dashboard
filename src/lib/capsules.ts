// capsules.tsv: one row per Dandiset validated with a capsule tag, described by capsules.json.
import { tagOfCapsule } from "./capsuleTag";
import { readSha256 } from "./digest";
import { numberCell, parseTsv, requireColumns, textCell } from "./tsv";
import { foldCritical, type SeverityCounts } from "./severity";
import { DRAFT_VERSION, asRunUrl } from "./sources";
import { readStatus, type CapsuleStatus } from "./status";

export interface Capsule {
  dandisetId: string;
  tag: string | null;
  status: CapsuleStatus;
  dandisetVersion: string;
  assets: number | null;
  createdAt: string | null;
  /** The page of the GitHub Actions run that formed it, as `runUrl` gives it, or null where the records give none. */
  runUrl: string | null;
  exitCode: number | null;
  wallClockSeconds: number | null;
  peakRssBytes: number | null;
  totalResults: number | null;
  /** Null for a capsule without results, such as a failed one. */
  severities: SeverityCounts | null;
  filesStreamed: number | null;
  filesMissingContent: number | null;
  filesWithIssues: number | null;
  /** The SHA-256 of its results, or null where the records give none (as before they did). */
  resultsSha256: string | null;
  /** Whether its results are published gzipped. */
  resultsGzipped: boolean;
  /** Whether its results are published uncompressed, which those over GitHub's limit for a file are not. */
  resultsPlain: boolean;
}

/** How the records say a capsule publishes its results: plain, plain and gzipped, or gzipped only. */
function resultsFiles(row: Readonly<Record<string, string>>): Pick<Capsule, "resultsGzipped" | "resultsPlain"> {
  const gzipped = textCell(row.results_gzipped);
  return { resultsGzipped: gzipped === "true" || gzipped === "only", resultsPlain: gzipped !== "only" };
}

const COLUMNS = ["dandiset_id", "capsule", "status", "created_at"];

function severities(row: Readonly<Record<string, string>>): SeverityCounts | null {
  const values = [
    foldCritical(numberCell(row.critical), numberCell(row.error)),
    ...[row.warning, row.hint, row.info].map(numberCell),
  ];
  if (values.every((value) => value === null)) return null;
  const [error, warning, hint, info] = values.map((value) => value ?? 0);
  return { error, warning, hint, info };
}

function runPage(cell: string | undefined): string | null {
  const url = textCell(cell);
  return url === null ? null : asRunUrl(url);
}

export function readCapsules(text: string): Capsule[] {
  const rows = parseTsv(text);
  requireColumns(rows, COLUMNS, "capsules.tsv");
  return rows
    .filter((row) => textCell(row.dandiset_id) !== null)
    .map((row) => ({
      dandisetId: row.dandiset_id.trim(),
      tag: tagOfCapsule(row.capsule),
      status: readStatus(row.status),
      dandisetVersion: textCell(row.dandiset_version) ?? DRAFT_VERSION,
      assets: numberCell(row.assets),
      createdAt: textCell(row.created_at),
      runUrl: runPage(row.claimed_by),
      exitCode: numberCell(row.run_exit_code),
      wallClockSeconds: numberCell(row.wall_clock_seconds),
      peakRssBytes: numberCell(row.peak_rss_bytes),
      totalResults: numberCell(row.total_results),
      severities: severities(row),
      filesStreamed: numberCell(row.files_streamed),
      filesMissingContent: numberCell(row.files_missing_content),
      filesWithIssues: numberCell(row.files_with_issues),
      resultsSha256: readSha256(row.results_sha256),
      ...resultsFiles(row),
    }))
    .sort((a, b) => a.dandisetId.localeCompare(b.dandisetId));
}
