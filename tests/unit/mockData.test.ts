import { describe, expect, it } from "vitest";
import { MOCK_CLOCK, MOCK_OLDER_TAG, MOCK_TAG, createMockSource, mockFiles } from "../../src/lib/mockData";
import { formatClock } from "../../src/lib/format";
import { SourceError } from "../../src/lib/fetchText";
import { loadResults, loadSummary, loadTagRecords } from "../../src/lib/records";
import { groupByIssue } from "../../src/lib/results";
import { issueCount } from "../../src/lib/severity";
import { parseJobs } from "../../src/lib/jobs";
import { readManifest } from "../../src/lib/manifest";
import {
  JOBS_URL,
  SUMMARY_GZIP_URL,
  SUMMARY_URL,
  recordsFileUrl,
  recordsManifestUrl,
  resultsUrl,
} from "../../src/lib/sources";

// The mock records are generated, so what matters is that they agree with each other the way the
// real ones do: the summary with the capsules, the capsules with the state and the results.
describe("the mock records", () => {
  const source = createMockSource();

  it("are read at a fixed time, shown alike wherever the page runs", () => {
    expect(formatClock(MOCK_CLOCK.now(), MOCK_CLOCK).replace(/\s/gu, " ")).toBe("4:05 AM UTC");
  });

  it("serve the summary of two made-up tags, newest first", async () => {
    const summary = await loadSummary(source);
    expect(summary.map((row) => row.tag)).toEqual([MOCK_TAG, MOCK_OLDER_TAG]);
    expect(summary[0].status).toEqual({ successful: 5, pending: 0, stalled: 0, failed: 1, unknown: 0 });
    expect(summary[1].status.stalled).toBe(1);
  });

  it("agree with themselves, from summary to results", async () => {
    const [row] = await loadSummary(source);
    const records = await loadTagRecords(MOCK_TAG, source);
    const done = records.capsules.filter((capsule) => capsule.status === "successful");
    expect(row.severities.error).toBe(done.reduce((sum, capsule) => sum + (capsule.severities?.error ?? 0), 0));
    expect(row.filesWithIssues).toBe(done.reduce((sum, capsule) => sum + (capsule.filesWithIssues ?? 0), 0));
    expect(records.state?.map((line) => line.dandisetId)).toEqual(done.map((capsule) => capsule.dandisetId));
    for (const capsule of done) {
      const results = await loadResults(capsule, MOCK_TAG, source);
      const line = records.state?.find((each) => each.dandisetId === capsule.dandisetId);
      if (results === null) {
        expect(capsule.dandisetId).toBe("999006");
        continue;
      }
      expect(results.issues.length).toBe(issueCount(capsule.severities!));
      expect(
        groupByIssue(results.issues)
          .map((group) => group.issue)
          .sort(),
      ).toEqual(line?.issues.map((issue) => issue.issue).sort());
      expect(results.files).toBe(capsule.filesStreamed);
    }
    const common = records.commonIssues ?? [];
    expect(common[0]).toMatchObject({ issue: "NWBI.check_subject_age", dandisets: 4 });
    expect(common.some((issue) => issue.ids > 1)).toBe(true);
  });

  it("list the made-up Dandisets' jobs in 2000, each running at most once at a time, 999005's all failing", async () => {
    const snapshot = parseJobs(await source(JOBS_URL));
    const dandisets = new Set(snapshot.jobs.map((job) => job.dandisetId));
    expect([...dandisets].sort()).toEqual(["999001", "999002", "999003", "999004", "999005", "999006"]);
    expect(snapshot.jobs.every((job) => job.createdAt.getUTCFullYear() === 2000)).toBe(true);
    const running = snapshot.jobs.filter((job) => job.state === "running" || job.state === "queued");
    expect(new Set(running.map((job) => job.dandisetId)).size).toBe(running.length);
    expect(snapshot.jobs.filter((job) => job.dandisetId === "999005").every((job) => job.state === "failed")).toBe(
      true,
    );
    expect(snapshot.checkedAt < MOCK_CLOCK.now()).toBe(true);
  });

  it("publish the newer tag's files gzipped too, listed in its manifest, and the older tag's plain only", () => {
    const files = mockFiles();
    for (const file of ["capsules.tsv", "common_issues.tsv", "capsule_issues.jsonl"] as const) {
      expect(files.get(recordsFileUrl(MOCK_TAG, file, true))).toBe(files.get(recordsFileUrl(MOCK_TAG, file)));
      expect(files.has(recordsFileUrl(MOCK_OLDER_TAG, file, true))).toBe(false);
    }
    expect(readManifest(files.get(recordsManifestUrl(MOCK_TAG)) ?? "").get("capsules.tsv")).toEqual({
      sha256: null,
      gzip: "capsules.tsv.gz",
    });
    expect(files.has(recordsManifestUrl(MOCK_OLDER_TAG))).toBe(false);
    expect(files.get(SUMMARY_GZIP_URL)).toBe(files.get(SUMMARY_URL));
    expect(files.has(resultsUrl("999001", MOCK_TAG, true))).toBe(true);
    expect(files.has(resultsUrl("999001", MOCK_OLDER_TAG, true))).toBe(false);
  });

  it("answer 404 for anything else, as GitHub does", async () => {
    await expect(source("https://example.org/")).rejects.toThrow(SourceError);
    expect(mockFiles().size).toBeGreaterThan(5);
  });
});
