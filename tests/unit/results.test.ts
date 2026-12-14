import { describe, expect, it } from "vitest";
import { groupByFile, groupByIssue, issueName, readResults, relativePath } from "../../src/lib/results";
import { severityRank } from "../../src/lib/severity";
import { fixture } from "./helpers/fixtures";

describe("issueName", () => {
  it.each([
    ["NWBI.check_subject_age", "NWBI.check_subject_age"],
    [
      "pynwb.VectorIndex/description (units/spike_times_index): argument missing",
      "pynwb.VectorIndex/description: argument missing",
    ],
    [
      "pynwb.root/general/experimenter (root/general/experimenter): incorrect shape - expected an array of shape '[None]', got non-array data 'Jane Doe'",
      "pynwb.root/general/experimenter: incorrect shape - expected an array of shape '[None]', got non-array data",
    ],
    ["pynwb.BehavioralEvents: missing data type TimeSeries", "pynwb.BehavioralEvents: missing data type TimeSeries"],
  ])("groups %j as %j, as the records count it", (id, issue) => {
    expect(issueName(id)).toBe(issue);
  });
});

describe("relativePath", () => {
  it("makes a path the run recorded relative to the Dandiset", () => {
    const run = "/home/runner/work/000010/000010/derivatives/capsules/pipeline-x/sourcedata/000010/sub-1/a.nwb";
    expect(relativePath(run, "000010")).toBe("sub-1/a.nwb");
    expect(relativePath("elsewhere/a.nwb", "000010")).toBe("elsewhere/a.nwb");
  });
});

describe("readResults", () => {
  const results = readResults(fixture("validation.jsonl"), "000010");

  it("keeps every result but INFO as an issue, counting every severity", () => {
    expect(results.issues.length).toBe(38);
    expect(results.counts).toEqual({ error: 26, warning: 12, hint: 0, info: 2 });
    expect(results.skipped).toBe(0);
  });

  it("notes where each streamed file was read from", () => {
    expect(results.files).toBe(2);
    const [path, blob] = [...results.blobs][0];
    expect(path).toMatch(/^sub-[^/]+\/.+\.nwb$/);
    expect(blob).toMatch(/^https:\/\/dandiarchive\.s3\.amazonaws\.com\/blobs\//);
  });

  it("reads each issue's grouped name, validator, file and object", () => {
    const pynwb = results.issues.find((result) => result.id.startsWith("pynwb.VectorIndex/description (units/spike"));
    expect(pynwb).toMatchObject({
      issue: "pynwb.VectorIndex/description: argument missing",
      severity: "ERROR",
      validator: "pynwb",
      standard: "NWB",
      object: "units/spike_times_index",
    });
    expect(pynwb?.path).toMatch(/^sub-/);
    const inspector = results.issues.find((result) => result.id === "NWBI.check_units_resolution_is_set");
    expect(inspector).toMatchObject({ validator: "nwbinspector", standard: "NWB" });
  });

  it("skips what is not a result, and reads a result about the Dandiset as a whole", () => {
    const text = [
      "{",
      "[]",
      JSON.stringify({ id: "X", severity: "LOUD" }),
      JSON.stringify({ severity: "ERROR" }),
      JSON.stringify({
        id: "DANDI.NO_DANDISET_FOUND",
        severity: "ERROR",
        message: "No dandiset.yaml",
        path: null,
        origin: null,
      }),
      JSON.stringify({
        id: "DANDI.FILE_CONTENT_MISSING",
        severity: "INFO",
        message: "Could not stream",
        path: "/x/sourcedata/000001/a.nwb",
      }),
      "",
    ].join("\n");
    const read = readResults(text, "000001");
    expect(read.skipped).toBe(4);
    expect(read.files).toBe(1);
    expect(read.blobs.size).toBe(0);
    expect(read.issues).toEqual([
      {
        id: "DANDI.NO_DANDISET_FOUND",
        issue: "DANDI.NO_DANDISET_FOUND",
        severity: "ERROR",
        validator: "",
        standard: "",
        message: "No dandiset.yaml",
        path: null,
        object: null,
      },
    ]);
  });
});

describe("grouping", () => {
  const results = readResults(fixture("validation.jsonl"), "000010");

  it("groups by issue, the most severe and widespread first, with their files and messages", () => {
    const groups = groupByIssue(results.issues);
    const ranks = groups.map((group) => severityRank(group.severity));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(groups[0].severity).toBe("ERROR");
    expect(groups.at(-1)?.severity).toBe("WARNING");
    const pynwb = groups.find((group) => group.issue === "pynwb.VectorIndex/description: argument missing");
    expect(pynwb?.results.length).toBe(6);
    expect(new Set(pynwb?.results.map((result) => result.id)).size).toBe(3);
    expect(pynwb?.messages).toEqual([{ message: "Failed to validate. argument missing", count: 6 }]);
    expect(pynwb?.paths).toEqual([...new Set(pynwb?.paths)].sort());
    expect(pynwb?.files).toBe(pynwb?.paths.length);
  });

  it("groups by file, the files with the most errors first", () => {
    const files = groupByFile([...results.issues, { ...results.issues[0], path: null }]);
    expect(files.map((group) => group.results.length).reduce((a, b) => a + b, 0)).toBe(39);
    expect(files.filter((group) => group.path === null).length).toBe(1);
    expect(files[0].counts.error).toBeGreaterThanOrEqual(files[1].counts.error);
  });

  it("leaves out INFO when grouping by issue", () => {
    const info = { ...results.issues[0], severity: "INFO" as const };
    expect(groupByIssue([info])).toEqual([]);
  });
});
