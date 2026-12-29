import { afterEach, describe, expect, it, vi } from "vitest";
import { readCapsules } from "../../src/lib/capsules";
import { SourceError, type FetchText, type FetchTextOptions } from "../../src/lib/fetchText";
import { readSummary } from "../../src/lib/summary";
import { loadResults, loadRunTags, loadSummary, loadTagRecords } from "../../src/lib/records";
import { SUMMARY_GZIP_URL, SUMMARY_URL, recordsFileUrl, recordsManifestUrl, resultsUrl } from "../../src/lib/sources";
import { TsvError } from "../../src/lib/tsv";
import { REAL_TAG, fixture } from "./helpers/fixtures";

describe("readSummary", () => {
  it("reads a row per capsule tag, newest first", () => {
    const summary = readSummary(fixture("summary.tsv"));
    expect(summary.map((row) => row.tag)).toEqual([REAL_TAG, "d0.82.0s0.14.0n0.7.2p4.2.0h6.2.0b3.0.2v0.11.1"]);
    expect(summary[0]).toMatchObject({
      dandisets: 15,
      status: { successful: 14, pending: 0, stalled: 0, failed: 1, unknown: 0 },
      withoutErrors: 1,
      severities: { error: 7092, warning: 10973, hint: 0, info: 2823 },
      filesStreamed: 2823,
      filesWithIssues: 2735,
      wallClockSeconds: 13788.5,
      lastCapsule: "2026-12-11T01:36:11+00:00",
    });
  });

  it("counts a missing count as zero, and refuses a summary without its columns", () => {
    const [row] = readSummary(
      "capsule_tag\tdandisets\tsuccessful\tfailed\twithout_errors\terror\twarning\nt\t1\t1\tn/a\t1\t0\t0\n",
    );
    expect(row.status.failed).toBe(0);
    expect(row.lastCapsule).toBe(null);
    expect(() => readSummary("capsule_tag\nt\n")).toThrow(TsvError);
  });
});

describe("readCapsules", () => {
  const capsules = readCapsules(fixture("capsules.tsv"));

  it("reads a successful capsule's results and run", () => {
    const capsule = capsules.find((each) => each.dandisetId === "000008");
    expect(capsule).toMatchObject({
      tag: REAL_TAG,
      status: "successful",
      dandisetVersion: "draft",
      assets: 1328,
      exitCode: 0,
      totalResults: 2658,
      severities: { error: 2, warning: 1328, hint: 0, info: 1328 },
      filesStreamed: 1328,
      filesWithIssues: 1328,
    });
  });

  it("reads no SHA-256 or gzipped copy of the results from a table written before the records gave them", () => {
    expect(capsules.every((c) => c.resultsSha256 === null && !c.resultsGzipped && c.resultsPlain)).toBe(true);
  });

  it("reads the SHA-256 of a capsule's results, and whether they are gzipped too, or only", () => {
    const sha = "0123456789abcdef".repeat(4);
    const [capsule, failed, large] = readCapsules(
      "dandiset_id\tcapsule\tstatus\tcreated_at\tresults_sha256\tresults_gzipped\n" +
        `000008\tpipeline-dandi+validate_tag-${REAL_TAG}\tsuccessful\tn/a\t${sha.toUpperCase()}\ttrue\n` +
        `000628\tpipeline-dandi+validate_tag-${REAL_TAG}\tsuccessful\tn/a\t${sha}\tonly\n` +
        `000016\tpipeline-dandi+validate_tag-${REAL_TAG}\tfailed\tn/a\tn/a\tn/a\n`,
    );
    expect([capsule.resultsSha256, capsule.resultsGzipped, capsule.resultsPlain]).toEqual([sha, true, true]);
    expect([large.resultsSha256, large.resultsGzipped, large.resultsPlain]).toEqual([sha, true, false]);
    expect([failed.resultsSha256, failed.resultsGzipped, failed.resultsPlain]).toEqual([null, false, true]);
  });

  it("reads a failed capsule as one without results", () => {
    const failed = capsules.find((each) => each.dandisetId === "000016");
    expect(failed).toMatchObject({ status: "failed", exitCode: 3, severities: null, filesStreamed: null });
  });

  it("orders the capsules by Dandiset", () => {
    expect(capsules.map((capsule) => capsule.dandisetId)).toEqual(["000004", "000008", "000016"]);
  });
});

describe("loading", () => {
  const files = new Map([
    [SUMMARY_URL, fixture("summary.tsv")],
    [recordsFileUrl(REAL_TAG, "capsules.tsv"), fixture("capsules.tsv")],
    [recordsFileUrl(REAL_TAG, "common_issues.tsv"), fixture("common_issues.tsv")],
    [recordsFileUrl(REAL_TAG, "capsule_issues.jsonl"), fixture("capsule_issues.jsonl")],
    [resultsUrl("000010", REAL_TAG), fixture("validation.jsonl")],
  ]);
  const source: FetchText = (url) => {
    const text = files.get(url);
    return text === undefined ? Promise.reject(new SourceError("404", 404)) : Promise.resolve(text);
  };

  it("loads the summary, and fails on one that lists no tag", async () => {
    expect((await loadSummary(source)).length).toBe(2);
    await expect(loadSummary(() => Promise.resolve("capsule_tag\tdandisets\n"))).rejects.toThrow(
      "lists no capsule tag",
    );
  });

  it("loads a tag's records, without the issues where its branch has none", async () => {
    const records = await loadTagRecords(REAL_TAG, source);
    expect(records.capsules.length).toBe(3);
    expect(records.commonIssues?.length).toBe(5);
    expect(records.state?.length).toBe(3);
    files.delete(recordsFileUrl(REAL_TAG, "common_issues.tsv"));
    expect((await loadTagRecords(REAL_TAG, source)).commonIssues).toBe(null);
  });

  it("fails on a tag without capsules, and on any error but a missing file", async () => {
    await expect(loadTagRecords("no-such-tag", source)).rejects.toThrow(SourceError);
    const down: FetchText = () => Promise.reject(new SourceError("GitHub could not be reached."));
    await expect(loadTagRecords(REAL_TAG, down)).rejects.toThrow("could not be reached");
  });

  it("loads a capsule's results, or null where they are not published", async () => {
    const plain = { resultsSha256: null, resultsGzipped: false };
    expect((await loadResults({ dandisetId: "000010", ...plain }, REAL_TAG, source))?.issues.length).toBe(38);
    expect(await loadResults({ dandisetId: "000004", ...plain }, REAL_TAG, source)).toBe(null);
  });
});

describe("loading gzipped copies", () => {
  const SHA = "a".repeat(64);
  const manifest = JSON.stringify({
    files: {
      "capsules.tsv": { sha256: SHA, bytes: 1, gzip: "capsules.tsv.gz", gzip_bytes: 1 },
      "common_issues.tsv": { sha256: SHA, bytes: 1, gzip: "common_issues.tsv.gz", gzip_bytes: 1 },
      // Anything but the file's own name with `.gz` added is not taken for its copy.
      "capsule_issues.jsonl": { sha256: SHA, bytes: 1, gzip: "../elsewhere.gz", gzip_bytes: 1 },
    },
  });
  const files = new Map([
    [SUMMARY_GZIP_URL, fixture("summary.tsv")],
    [recordsManifestUrl(REAL_TAG), manifest],
    [recordsFileUrl(REAL_TAG, "capsules.tsv", true), fixture("capsules.tsv")],
    [recordsFileUrl(REAL_TAG, "common_issues.tsv", true), fixture("common_issues.tsv")],
    [recordsFileUrl(REAL_TAG, "capsule_issues.jsonl"), fixture("capsule_issues.jsonl")],
    [resultsUrl("000010", REAL_TAG, true), fixture("validation.jsonl")],
  ]);
  const reads: [string, FetchTextOptions | undefined][] = [];
  const source: FetchText = (url, options) => {
    reads.push([url, options]);
    const text = files.get(url);
    return text === undefined ? Promise.reject(new SourceError("404", 404)) : Promise.resolve(text);
  };

  afterEach(() => {
    reads.length = 0;
    vi.unstubAllGlobals();
  });

  it("reads the gzipped summary, and the plain one before the records had a copy", async () => {
    expect((await loadSummary(source, { fresh: true })).length).toBe(2);
    expect(reads).toEqual([[SUMMARY_GZIP_URL, { fresh: true, gzip: true }]]);
    files.set(SUMMARY_URL, files.get(SUMMARY_GZIP_URL) ?? "");
    files.delete(SUMMARY_GZIP_URL);
    expect((await loadSummary(source)).length).toBe(2);
    expect(reads.map(([url]) => url)).toEqual([SUMMARY_GZIP_URL, SUMMARY_GZIP_URL, SUMMARY_URL]);
  });

  it("reads the manifest first, then each copy it lists, with the SHA-256 it gives", async () => {
    const records = await loadTagRecords(REAL_TAG, source);
    expect(records.capsules.length).toBe(3);
    expect(records.state?.length).toBe(3);
    expect(reads[0][0]).toBe(recordsManifestUrl(REAL_TAG));
    expect(reads.slice(1)).toEqual([
      [recordsFileUrl(REAL_TAG, "capsules.tsv", true), { gzip: true, sha256: SHA }],
      [recordsFileUrl(REAL_TAG, "common_issues.tsv", true), { gzip: true, sha256: SHA }],
      [recordsFileUrl(REAL_TAG, "capsule_issues.jsonl"), { gzip: false, sha256: SHA }],
    ]);
  });

  it("reads a capsule's gzipped results, with the SHA-256 its row gives", async () => {
    const capsule = { dandisetId: "000010", resultsSha256: SHA, resultsGzipped: true };
    expect((await loadResults(capsule, REAL_TAG, source))?.issues.length).toBe(38);
    expect(reads).toEqual([[resultsUrl("000010", REAL_TAG, true), { gzip: true, sha256: SHA }]]);
  });

  it("reads the plain files in a browser that cannot unpack gzip", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    files.set(SUMMARY_URL, fixture("summary.tsv"));
    files.set(recordsFileUrl(REAL_TAG, "capsules.tsv"), fixture("capsules.tsv"));
    files.set(resultsUrl("000010", REAL_TAG), fixture("validation.jsonl"));
    await loadSummary(source);
    await loadTagRecords(REAL_TAG, source);
    await loadResults({ dandisetId: "000010", resultsSha256: SHA, resultsGzipped: true }, REAL_TAG, source);
    expect(reads.map(([url]) => url).filter((url) => url.endsWith(".gz"))).toEqual([]);
    expect(reads.at(-1)).toEqual([resultsUrl("000010", REAL_TAG), { gzip: false, sha256: SHA }]);
  });
});

describe("loadRunTags", () => {
  const run = (id: string, attempt: number): string =>
    `https://github.com/dandi-validations/${id}/actions/runs/7/attempts/${attempt}`;

  it("names the tag of every run that formed a capsule, going without the tags it cannot read", async () => {
    const [newest, older] = readSummary(fixture("summary.tsv")).map((row) => row.tag);
    const table =
      "dandiset_id\tcapsule\tstatus\tcreated_at\tclaimed_by\n" +
      `000008\tpipeline-dandi+validate_tag-${newest}\tsuccessful\tn/a\t${run("000008", 1)}\n` +
      `000016\tpipeline-dandi+validate_tag-${newest}\tfailed\tn/a\t${run("000016", 2)}\n` +
      `000020\tpipeline-dandi+validate_tag-${newest}\tpending\tn/a\tn/a\n`;
    const files = new Map([
      [SUMMARY_URL, fixture("summary.tsv")],
      [recordsFileUrl(newest, "capsules.tsv"), table],
    ]);
    const fetchText: FetchText = (url) => {
      const text = files.get(url);
      return text === undefined ? Promise.reject(new SourceError("none", 404)) : Promise.resolve(text);
    };
    expect(files.has(recordsFileUrl(older, "capsules.tsv"))).toBe(false);
    // Keyed as the page links to a run, which leaves out a first attempt.
    expect([...(await loadRunTags(fetchText))]).toEqual([
      ["https://github.com/dandi-validations/000008/actions/runs/7", newest],
      [run("000016", 2), newest],
    ]);
  });
});
