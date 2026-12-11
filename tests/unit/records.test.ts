import { describe, expect, it } from "vitest";
import { isWithoutErrors, readCapsules } from "../../src/lib/capsules";
import { SourceError, type FetchText } from "../../src/lib/fetchText";
import { readSummary } from "../../src/lib/summary";
import { loadResults, loadSummary, loadTagRecords } from "../../src/lib/records";
import { SUMMARY_URL, recordsFileUrl, resultsUrl } from "../../src/lib/sources";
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
      severities: { critical: 0, error: 7092, warning: 10973, hint: 0, info: 2823 },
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
      severities: { critical: 0, error: 2, warning: 1328, hint: 0, info: 1328 },
      filesStreamed: 1328,
      filesWithIssues: 1328,
      runUrl: "https://github.com/dandi-validations/000008/actions/runs/48691315911/attempts/1",
    });
    expect(isWithoutErrors(capsule!)).toBe(false);
  });

  it("reads a failed capsule as one without results", () => {
    const failed = capsules.find((each) => each.dandisetId === "000016");
    expect(failed).toMatchObject({ status: "failed", exitCode: 3, severities: null, filesStreamed: null });
    expect(isWithoutErrors(failed!)).toBe(false);
  });

  it("orders the capsules by Dandiset and counts one without errors", () => {
    expect(capsules.map((capsule) => capsule.dandisetId)).toEqual(["000004", "000008", "000016"]);
    const clean = { ...capsules[1], severities: { critical: 0, error: 0, warning: 3, hint: 0, info: 1 } };
    expect(isWithoutErrors(clean)).toBe(true);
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
    expect((await loadResults("000010", REAL_TAG, source))?.issues.length).toBe(38);
    expect(await loadResults("000004", REAL_TAG, source)).toBe(null);
  });
});
