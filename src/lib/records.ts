// Reads the records of DANDI Validations: the summary of every capsule tag, the tables of one tag,
// and the results of one of its capsules.
import { readCapsules, type Capsule } from "./capsules";
import { SourceError, type FetchText, type FetchTextOptions } from "./fetchText";
import { readCapsuleIssues, readCommonIssues, type CommonIssue, type DandisetIssues } from "./issues";
import { readResults, type Results } from "./results";
import { SUMMARY_URL, recordsFileUrl, resultsUrl } from "./sources";
import { readSummary, type TagSummary } from "./summary";

export interface TagRecords {
  tag: string;
  capsules: Capsule[];
  /** Null when the tag's branch has no table of issues (the issues were never counted for it). */
  commonIssues: CommonIssue[] | null;
  state: DandisetIssues[] | null;
}

export async function loadSummary(fetchText: FetchText, options?: FetchTextOptions): Promise<TagSummary[]> {
  const summary = readSummary(await fetchText(SUMMARY_URL, options));
  if (summary.length === 0) throw new SourceError("The summary of the records lists no capsule tag yet.");
  return summary;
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

export async function loadTagRecords(
  tag: string,
  fetchText: FetchText,
  options?: FetchTextOptions,
): Promise<TagRecords> {
  const [capsules, commonIssues, state] = await Promise.all([
    fetchText(recordsFileUrl(tag, "capsules.tsv"), options),
    optional(fetchText, recordsFileUrl(tag, "common_issues.tsv"), options),
    optional(fetchText, recordsFileUrl(tag, "capsule_issues.jsonl"), options),
  ]);
  return {
    tag,
    capsules: readCapsules(capsules),
    commonIssues: commonIssues === null ? null : readCommonIssues(commonIssues),
    state: state === null ? null : readCapsuleIssues(state),
  };
}

/** A capsule's results, or null when its Dandiset's repository does not publish them. */
export async function loadResults(
  dandisetId: string,
  tag: string,
  fetchText: FetchText,
  options?: FetchTextOptions,
): Promise<Results | null> {
  const text = await optional(fetchText, resultsUrl(dandisetId, tag), options);
  return text === null ? null : readResults(text, dandisetId);
}
