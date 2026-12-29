// Where the dashboard reads from, and what it links to. Everything is a public file on a branch of a
// repository of the dandi-validations organization, served by raw.githubusercontent.com, which
// allows any origin to read it.

const ORGANIZATION = "dandi-validations";
const RECORDS_REPOSITORY = "dandi-validations-records";
const RAW = "https://raw.githubusercontent.com";
const GITHUB = "https://github.com";

/** One row per capsule tag, on the records' `summary` branch, which every collection replaces. */
export const SUMMARY_URL = `${RAW}/${ORGANIZATION}/${RECORDS_REPOSITORY}/summary/summary.tsv`;

/** The same, gzipped, which GitHub serves as it is rather than compressing it again for each of its caches. */
export const SUMMARY_GZIP_URL = `${SUMMARY_URL}.gz`;

/**
 * Every job there has been of the Validate workflow of every Dandiset repository, on the records'
 * `jobs` branch, which their Watch jobs workflow replaces every 6 hours.
 */
export const JOBS_URL = `${RAW}/${ORGANIZATION}/${RECORDS_REPOSITORY}/jobs/jobs.json`;

/** The files every capsule tag's branch of the records holds, each also gzipped where it has a manifest. */
export type RecordsFile = "capsules.tsv" | "common_issues.tsv" | "capsule_issues.jsonl";

/** How a gzipped copy is named: the file's name, with `.gz` added. */
export const GZIP_SUFFIX = ".gz";

/** The characters of a capsule tag, as a regular expression's character class. */
export const TAG_CHARACTERS = "[A-Za-z0-9_.+-]";
/** The version of a Dandiset that its capsules validate unless they name another. */
export const DRAFT_VERSION = "draft";

const TAG = new RegExp(`^${TAG_CHARACTERS}+$`);
const DANDISET = /^\d{6}$/;

/** Whether a string can name a branch of the records (and so be put in a URL as one). */
export function isCapsuleTag(value: string): boolean {
  return TAG.test(value) && !value.includes("..");
}

/** Whether a string is a six-digit Dandiset identifier. */
export function isDandisetId(value: string): boolean {
  return DANDISET.test(value);
}

function checkTag(tag: string): void {
  if (!isCapsuleTag(tag)) throw new Error(`Not a capsule tag: ${tag}`);
}

function checkDandiset(dandisetId: string): void {
  if (!isDandisetId(dandisetId)) throw new Error(`Not a Dandiset: ${dandisetId}`);
}

/** One of a tag's files, or its gzipped copy. */
export function recordsFileUrl(tag: string, file: RecordsFile, gzip = false): string {
  checkTag(tag);
  return `${RAW}/${ORGANIZATION}/${RECORDS_REPOSITORY}/${tag}/${file}${gzip ? GZIP_SUFFIX : ""}`;
}

/** The SHA-256 of each of a tag's files, and the name of its gzipped copy. */
export function recordsManifestUrl(tag: string): string {
  checkTag(tag);
  return `${RAW}/${ORGANIZATION}/${RECORDS_REPOSITORY}/${tag}/manifest.json`;
}

/** A capsule's results, or their gzipped copy, on its branch of its Dandiset's repository. */
export function resultsUrl(dandisetId: string, tag: string, gzip = false): string {
  checkTag(tag);
  checkDandiset(dandisetId);
  return `${RAW}/${ORGANIZATION}/${dandisetId}/${tag}/derivatives/validation.jsonl${gzip ? GZIP_SUFFIX : ""}`;
}

/** A run of a Dandiset repository's Validate workflow, on GitHub Actions. */
export function runUrl(dandisetId: string, runId: number, attempt = 1): string {
  checkDandiset(dandisetId);
  if (!Number.isInteger(runId) || runId < 0) throw new Error(`Not a run: ${runId}`);
  const run = `${GITHUB}/${ORGANIZATION}/${dandisetId}/actions/runs/${runId}`;
  return attempt > 1 ? `${run}/attempts/${attempt}` : run;
}

/** A run's page as the records write it, which names even a first attempt, in the form `runUrl` gives it. */
export function asRunUrl(url: string): string {
  return url.replace(/\/attempts\/1$/, "");
}

/** The same results, or their gzipped copy, in GitHub's file view, for a person to read or download. */
export function resultsPageUrl(dandisetId: string, tag: string, gzip = false): string {
  checkTag(tag);
  checkDandiset(dandisetId);
  return `${GITHUB}/${ORGANIZATION}/${dandisetId}/blob/${tag}/derivatives/validation.jsonl${gzip ? GZIP_SUFFIX : ""}`;
}

/** The repository of each tool a capsule tag names, by the name lib/capsuleTag.ts gives it. */
const TOOL_REPOSITORIES = new Map([
  ["dandi", "dandi/dandi-cli"],
  ["dandischema", "dandi/dandi-schema"],
  ["nwbinspector", "NeurodataWithoutBorders/nwbinspector"],
  ["pynwb", "NeurodataWithoutBorders/pynwb"],
  ["hdmf", "hdmf-dev/hdmf"],
  // The tag's `b` is bids-validator-deno, which the BIDS validator's own repository publishes.
  ["bids-validator", "bids-standard/bids-validator"],
  ["dandi-validations", `${ORGANIZATION}/dandi-validations`],
]);

/** A tool's repository on GitHub, or null for a tool this dashboard does not know. */
export function toolRepositoryUrl(tool: string): string | null {
  const repository = TOOL_REPOSITORIES.get(tool);
  return repository === undefined ? null : `${GITHUB}/${repository}`;
}

export function recordsBranchUrl(tag: string): string {
  checkTag(tag);
  return `${GITHUB}/${ORGANIZATION}/${RECORDS_REPOSITORY}/tree/${tag}`;
}

/** The capsule itself on GitHub: its code, logs and results. */
export function capsuleUrl(dandisetId: string, tag: string): string {
  checkTag(tag);
  checkDandiset(dandisetId);
  return `${GITHUB}/${ORGANIZATION}/${dandisetId}/tree/${tag}`;
}

export function archiveUrl(dandisetId: string, version = DRAFT_VERSION): string {
  checkDandiset(dandisetId);
  return `https://dandiarchive.org/dandiset/${dandisetId}/${encodeURIComponent(version)}`;
}

const BLOB = /^https:\/\/dandiarchive\.s3\.amazonaws\.com\/blobs\/[0-9a-f/-]+$/;

/** Opens an NWB file in Neurosift, straight from its blob on the archive's bucket. */
export function neurosiftUrl(blobUrl: string, dandisetId: string, version = DRAFT_VERSION): string | null {
  if (!BLOB.test(blobUrl) || !isDandisetId(dandisetId)) return null;
  const params = new URLSearchParams({
    url: blobUrl,
    dandisetId,
    dandisetVersion: version,
  });
  return `https://neurosift.app/nwb?${params.toString()}`;
}

/** The Dandiset's page on Neurosift, at the given version. */
export function neurosiftDandisetUrl(dandisetId: string, version = DRAFT_VERSION): string {
  checkDandiset(dandisetId);
  const params = new URLSearchParams({ dandisetVersion: version });
  return `https://neurosift.app/dandiset/${dandisetId}?${params.toString()}`;
}
