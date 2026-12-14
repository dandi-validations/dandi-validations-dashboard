import { describe, expect, it } from "vitest";
import {
  JOBS_URL,
  SUMMARY_GZIP_URL,
  SUMMARY_URL,
  archiveUrl,
  capsuleUrl,
  isCapsuleTag,
  isDandisetId,
  neurosiftDandisetUrl,
  neurosiftUrl,
  recordsBranchUrl,
  recordsFileUrl,
  recordsManifestUrl,
  resultsPageUrl,
  resultsUrl,
  runUrl,
  toolRepositoryUrl,
} from "../../src/lib/sources";
import { TAG_COMPONENTS } from "../../src/lib/capsuleTag";

const TAG = "d0.82.0s0.14.0n0.7.2p4.2.0h6.2.0b3.0.2v0.12.0";

describe("sources", () => {
  it("reads the summary and a tag's records from the records' branches", () => {
    expect(SUMMARY_URL).toBe(
      "https://raw.githubusercontent.com/dandi-validations/dandi-validations-records/summary/summary.tsv",
    );
    expect(recordsFileUrl(TAG, "common_issues.tsv")).toBe(
      `https://raw.githubusercontent.com/dandi-validations/dandi-validations-records/${TAG}/common_issues.tsv`,
    );
    expect(recordsBranchUrl(TAG)).toBe(`https://github.com/dandi-validations/dandi-validations-records/tree/${TAG}`);
  });

  it("reads the gzipped copies beside the records' files, and each tag's manifest of them", () => {
    expect(SUMMARY_GZIP_URL).toBe(`${SUMMARY_URL}.gz`);
    expect(recordsFileUrl(TAG, "capsules.tsv", true)).toBe(`${recordsFileUrl(TAG, "capsules.tsv")}.gz`);
    expect(recordsManifestUrl(TAG)).toBe(
      `https://raw.githubusercontent.com/dandi-validations/dandi-validations-records/${TAG}/manifest.json`,
    );
    expect(resultsUrl("000008", TAG, true)).toBe(`${resultsUrl("000008", TAG)}.gz`);
  });

  it("reads a capsule's results from its branch of its Dandiset's repository", () => {
    expect(resultsUrl("000008", TAG)).toBe(
      `https://raw.githubusercontent.com/dandi-validations/000008/${TAG}/derivatives/validation.jsonl`,
    );
    expect(resultsPageUrl("000008", TAG)).toBe(
      `https://github.com/dandi-validations/000008/blob/${TAG}/derivatives/validation.jsonl`,
    );
    expect(resultsPageUrl("000008", TAG, true)).toBe(`${resultsPageUrl("000008", TAG)}.gz`);
    expect(capsuleUrl("000008", TAG)).toBe(`https://github.com/dandi-validations/000008/tree/${TAG}`);
  });

  it.each([
    () => recordsFileUrl("../main", "capsules.tsv"),
    () => recordsFileUrl("a/b", "capsules.tsv"),
    () => recordsManifestUrl("../main"),
    () => resultsUrl("8", TAG),
    () => resultsPageUrl("000008", "a/b"),
    () => neurosiftDandisetUrl("8"),
    () => archiveUrl("00000x"),
  ])("refuses to build a URL from anything but a tag and a Dandiset (%#)", (build) => {
    expect(build).toThrow();
  });

  it.each([
    ["dandi", "https://github.com/dandi/dandi-cli"],
    ["dandischema", "https://github.com/dandi/dandi-schema"],
    ["nwbinspector", "https://github.com/NeurodataWithoutBorders/nwbinspector"],
    ["pynwb", "https://github.com/NeurodataWithoutBorders/pynwb"],
    ["hdmf", "https://github.com/hdmf-dev/hdmf"],
    ["bids-validator", "https://github.com/bids-standard/bids-validator"],
    ["dandi-validations", "https://github.com/dandi-validations/dandi-validations"],
    ["x", null],
    ["constructor", null],
  ])("links the repository of tool %s", (tool, url) => {
    expect(toolRepositoryUrl(tool)).toBe(url);
  });

  it("reads the jobs from the records' jobs branch, and links to each run on GitHub Actions", () => {
    expect(JOBS_URL).toBe(
      "https://raw.githubusercontent.com/dandi-validations/dandi-validations-records/jobs/jobs.json",
    );
    expect(runUrl("000008", 42)).toBe("https://github.com/dandi-validations/000008/actions/runs/42");
    expect(runUrl("000008", 42, 2)).toBe("https://github.com/dandi-validations/000008/actions/runs/42/attempts/2");
    expect(() => runUrl("8", 42)).toThrow("Not a Dandiset: 8");
    expect(() => runUrl("000008", 4.2)).toThrow("Not a run: 4.2");
  });

  it("names a repository for every tool a tag can name", () => {
    for (const tool of Object.values(TAG_COMPONENTS)) expect(toolRepositoryUrl(tool)).not.toBe(null);
  });

  it("validates tags and Dandisets", () => {
    expect(isCapsuleTag(TAG)).toBe(true);
    expect(isCapsuleTag("a..b")).toBe(false);
    expect(isDandisetId("000008")).toBe(true);
    expect(isDandisetId("0008")).toBe(false);
  });

  it("links to the archive and Neurosift", () => {
    expect(archiveUrl("000008")).toBe("https://dandiarchive.org/dandiset/000008/draft");
    expect(archiveUrl("000008", "0.210812.1448")).toBe("https://dandiarchive.org/dandiset/000008/0.210812.1448");
    const blob = "https://dandiarchive.s3.amazonaws.com/blobs/a46/ec1/a46ec10a-5f77-40c9-bc97-6421786e93b2";
    expect(neurosiftUrl(blob, "000008")).toBe(
      `https://neurosift.app/nwb?url=${encodeURIComponent(blob)}&dandisetId=000008&dandisetVersion=draft`,
    );
    expect(neurosiftUrl("https://example.org/blobs/a46", "000008")).toBe(null);
    expect(neurosiftUrl(blob, "8")).toBe(null);
    expect(neurosiftDandisetUrl("000008")).toBe("https://neurosift.app/dandiset/000008?dandisetVersion=draft");
    expect(neurosiftDandisetUrl("000008", "0.210812.1448")).toBe(
      "https://neurosift.app/dandiset/000008?dandisetVersion=0.210812.1448",
    );
  });
});
