// Reads the records of DANDI Validations: the summary of every capsule tag, the tables of one tag,
// and the results of one of its capsules. Each is read gzipped where the records say a gzipped copy
// is there and the browser can unpack it, and plain otherwise, as on branches written before the
// records had copies.
import { readCapsules, type Capsule } from "./capsules";
import { SourceError, type FetchText, type FetchTextOptions } from "./fetchText";
import { canGunzip } from "./gzip";
import { readCapsuleIssues, readCommonIssues, type CommonIssue, type DandisetIssues } from "./issues";
import { readManifest, type Manifest } from "./manifest";
import { readResults, type Results } from "./results";
import {
  GZIP_SUFFIX,
  SUMMARY_GZIP_URL,
  SUMMARY_URL,
  recordsFileUrl,
  recordsManifestUrl,
  resultsUrl,
  type RecordsFile,
} from "./sources";
import { readSummary, type TagSummary } from "./summary";

export interface TagRecords {
  tag: string;
  capsules: Capsule[];
  /** Null when the tag's branch has no table of issues (the issues were never counted for it). */
  commonIssues: CommonIssue[] | null;
  state: DandisetIssues[] | null;
}

/** A file that is fine to be without: null when it is not there. */
async function optional(fetchText: FetchText, url: string, options?: FetchTextOptions): Promise<string | null> {
  try {
    return await fetchText(url, options);
  } catch (error) {
    if (error instanceof SourceError && error.notFound) return null;
    throw error;
  }
}

/**
 * The summary branch is written whole by every collection, so it holds summary.tsv.gz from the
 * first collection that writes one; until then, it is read plain.
 */
export async function loadSummary(fetchText: FetchText, options?: FetchTextOptions): Promise<TagSummary[]> {
  const gzipped = canGunzip() ? await optional(fetchText, SUMMARY_GZIP_URL, { ...options, gzip: true }) : null;
  const summary = readSummary(gzipped ?? (await fetchText(SUMMARY_URL, options)));
  if (summary.length === 0) throw new SourceError("The summary of the records lists no capsule tag yet.");
  return summary;
}

/** A tag's manifest, which lists nothing on a branch without one. */
async function loadManifest(tag: string, fetchText: FetchText, options?: FetchTextOptions): Promise<Manifest> {
  const text = await optional(fetchText, recordsManifestUrl(tag), options);
  return readManifest(text ?? "");
}

/** Where one of a tag's files is read, and how, as the tag's manifest says. */
function fileSource(
  tag: string,
  file: RecordsFile,
  manifest: Manifest,
  options?: FetchTextOptions,
): [string, FetchTextOptions] {
  const entry = manifest.get(file);
  const gzip = entry?.gzip === `${file}${GZIP_SUFFIX}` && canGunzip();
  return [recordsFileUrl(tag, file, gzip), { ...options, gzip, sha256: entry?.sha256 ?? null }];
}

export async function loadTagRecords(
  tag: string,
  fetchText: FetchText,
  options?: FetchTextOptions,
): Promise<TagRecords> {
  const manifest = await loadManifest(tag, fetchText, options);
  const read = (file: RecordsFile) => fileSource(tag, file, manifest, options);
  const [capsules, commonIssues, state] = await Promise.all([
    fetchText(...read("capsules.tsv")),
    optional(fetchText, ...read("common_issues.tsv")),
    optional(fetchText, ...read("capsule_issues.jsonl")),
  ]);
  return {
    tag,
    capsules: readCapsules(capsules),
    commonIssues: commonIssues === null ? null : readCommonIssues(commonIssues),
    state: state === null ? null : readCapsuleIssues(state),
  };
}

/**
 * Adds the capsule tag of every run that formed a capsule of these tags to `runs`, by the run's page. A run
 * that formed none (its Dandiset had not changed, or it failed before) is not in the records. Fails once
 * every tag was tried if any could not be read, with the runs of the others added.
 */
export async function loadRunTags(
  tags: readonly string[],
  fetchText: FetchText,
  runs: Map<string, string>,
  options?: FetchTextOptions,
): Promise<void> {
  const reads = await Promise.allSettled(
    tags.map(async (tag) => {
      const manifest = await loadManifest(tag, fetchText, options);
      const capsules = readCapsules(await fetchText(...fileSource(tag, "capsules.tsv", manifest, options)));
      for (const { runUrl } of capsules) if (runUrl !== null) runs.set(runUrl, tag);
    }),
  );
  const failed = reads.find((read) => read.status === "rejected");
  if (failed) throw failed.reason;
}

/** What the records say of a capsule's results, as its row of capsules.tsv gives it. */
export type ResultsFile = Pick<Capsule, "dandisetId" | "resultsSha256" | "resultsGzipped">;

/** A capsule's results, or null when its Dandiset's repository does not publish them. */
export async function loadResults(
  capsule: ResultsFile,
  tag: string,
  fetchText: FetchText,
  options?: FetchTextOptions,
): Promise<Results | null> {
  const gzip = capsule.resultsGzipped && canGunzip();
  const text = await optional(fetchText, resultsUrl(capsule.dandisetId, tag, gzip), {
    ...options,
    gzip,
    sha256: capsule.resultsSha256,
  });
  return text === null ? null : readResults(text, capsule.dandisetId);
}
