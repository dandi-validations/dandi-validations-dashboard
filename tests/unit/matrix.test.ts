import { describe, expect, it } from "vitest";
import { readCapsules } from "../../src/lib/capsules";
import { readCapsuleIssues, readCommonIssues } from "../../src/lib/issues";
import {
  SHARE_BINS,
  SHARE_BIN_LABELS,
  buildMatrix,
  orderMatrix,
  shareBin,
  shareClass,
  type Matrix,
} from "../../src/lib/matrix";
import { fixture } from "./helpers/fixtures";

describe("shareClass", () => {
  it("names the class that shades a bin", () => {
    expect(shareClass(0)).toBe("heat-0");
  });
});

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

describe("orderMatrix", () => {
  const cell = (dandisetId: string, results: number) => ({ dandisetId, results, files: results, share: null });
  const issue = readCommonIssues(fixture("common_issues.tsv"))[0];
  // 000010 has one issue with many results; 000002 has both issues with few; 000001 has neither.
  const matrix: Matrix = {
    dandisets: ["000010", "000002", "000001"],
    rows: [
      { issue, cells: [cell("000010", 50), cell("000002", 1), null] },
      { issue, cells: [null, cell("000002", 2), null] },
    ],
  };

  it.each([
    ["id", ["000001", "000002", "000010"]],
    ["issues", ["000002", "000010", "000001"]],
    ["results", ["000010", "000002", "000001"]],
  ] as const)("orders the Dandisets by %s", (order, expected) => {
    const ordered = orderMatrix(matrix, order);
    expect(ordered.dandisets).toEqual(expected);
    expect(ordered.rows.map((row) => row.cells.map((found) => found?.dandisetId ?? null))).toEqual(
      matrix.rows.map((row) => expected.map((id) => (row.cells.some((found) => found?.dandisetId === id) ? id : null))),
    );
  });
});
