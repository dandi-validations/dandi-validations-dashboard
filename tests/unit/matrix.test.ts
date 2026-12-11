import { describe, expect, it } from "vitest";
import { readCapsules } from "../../src/lib/capsules";
import { readCapsuleIssues, readCommonIssues } from "../../src/lib/issues";
import { SHARE_BINS, SHARE_BIN_LABELS, buildMatrix, shareBin } from "../../src/lib/matrix";
import { fixture } from "./helpers/fixtures";

describe("shareBin", () => {
  it.each([
    [0.01, 0],
    [0.1, 0],
    [0.2, 1],
    [0.5, 2],
    [0.75, 3],
    [1, 4],
    [1.5, 4],
    [null, 2],
  ])("puts %j in bin %d", (share, bin) => {
    expect(shareBin(share)).toBe(bin);
  });

  it("labels every bin", () => {
    expect(SHARE_BIN_LABELS.length).toBe(SHARE_BINS.length);
  });
});

describe("buildMatrix", () => {
  it("has a cell where a Dandiset has an issue, shaded by its share of the Dandiset's files", () => {
    const issues = readCommonIssues(fixture("common_issues.tsv")).slice(0, 2);
    const state = readCapsuleIssues(fixture("capsule_issues.jsonl"));
    const capsules = readCapsules(fixture("capsules.tsv"));
    const matrix = buildMatrix(issues, state, capsules);
    expect(matrix.dandisets).toEqual(["000003", "000004", "000005"]);
    const [age] = matrix.rows;
    expect(age.issue.issue).toBe("NWBI.check_subject_age");
    expect(age.cells[0]).toBe(null);
    // 000004 is in the capsule fixture (87 files streamed); 000005 is not, so its share is unknown.
    expect(age.cells[1]).toEqual({ dandisetId: "000004", results: 87, files: 87, share: 1 });
    expect(age.cells[2]).toEqual({ dandisetId: "000005", results: 148, files: 148, share: null });
  });
});
