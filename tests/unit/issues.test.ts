import { describe, expect, it } from "vitest";
import {
  compareIssues,
  issueKey,
  occurrencesOf,
  orderIssues,
  readCapsuleIssues,
  readCommonIssues,
  standardOf,
  validatorCounts,
} from "../../src/lib/issues";
import { fixture } from "./helpers/fixtures";

describe("readCommonIssues", () => {
  const issues = readCommonIssues(fixture("common_issues.tsv"));

  it("reads a row per issue, most widespread first", () => {
    expect(issues[0]).toEqual({
      issue: "NWBI.check_subject_age",
      severity: "ERROR",
      validator: "nwbinspector",
      standard: "NWB",
      dandisets: 11,
      shareOfDandisets: 0.7857,
      results: 1219,
      files: 1219,
      ids: 1,
      exampleId: "NWBI.check_subject_age",
      exampleDandisets: ["000012", "000015", "000009", "000005", "000004"],
    });
    expect(issues[1]).toMatchObject({
      issue: "pynwb.VectorIndex/description: argument missing",
      standard: "NWB",
      ids: 7,
    });
  });

  it("skips a row without an issue or with a severity that is not one", () => {
    const header = "issue\tseverity\tvalidator\tdandisets\tresults\tfiles\n";
    expect(readCommonIssues(`${header}x\tINFO\td\t1\t1\t1\n\tERROR\td\t1\t1\t1\ny\tERROR\t\tn/a\tn/a\tn/a\n`)).toEqual([
      {
        issue: "y",
        severity: "ERROR",
        validator: "",
        standard: "",
        dandisets: 0,
        shareOfDandisets: 0,
        results: 0,
        files: 0,
        ids: 1,
        exampleId: "y",
        exampleDandisets: [],
      },
    ]);
  });
});

describe("standardOf", () => {
  it.each([
    ["pynwb", "NWB", "NWB"],
    ["nwbinspector", "", "NWB"],
    ["nwbinspector", "BIDS", "BIDS"],
    ["dandi", "", ""],
    ["constructor", "", ""],
  ])("gives %s's result naming %j the standard %j", (validator, named, standard) => {
    expect(standardOf(validator, named)).toBe(standard);
  });
});

describe("readCapsuleIssues", () => {
  it("reads each line of the state, the most severe issues first", () => {
    const state = readCapsuleIssues(fixture("capsule_issues.jsonl"));
    expect(state.map((line) => line.dandisetId)).toEqual(["000003", "000004", "000005"]);
    const issues = state[1].issues;
    expect(issues[0].severity).toBe("ERROR");
    expect(issues.at(-1)?.severity).toBe("WARNING");
    expect(issues.find((issue) => issue.issue === "NWBI.check_subject_age")).toEqual({
      issue: "NWBI.check_subject_age",
      severity: "ERROR",
      validator: "nwbinspector",
      standard: "NWB",
      results: 87,
      files: 87,
      ids: { "NWBI.check_subject_age": 87 },
    });
  });

  it("skips lines and issues that do not read", () => {
    const text = [
      "not json",
      "[1, 2]",
      JSON.stringify({ issues: [] }),
      JSON.stringify({
        dandiset_id: "000001",
        issues: [
          null,
          { issue: "a", severity: "INFO" },
          { issue: "b", severity: "HINT", ids: { b: 2, c: "x" }, validator: 3 },
        ],
      }),
      JSON.stringify({ dandiset_id: "000002", created_at: "t" }),
      "",
    ].join("\n");
    expect(readCapsuleIssues(text)).toEqual([
      {
        dandisetId: "000001",
        createdAt: null,
        issues: [{ issue: "b", severity: "HINT", validator: "", standard: "", results: 0, files: 0, ids: { b: 2 } }],
      },
      { dandisetId: "000002", createdAt: "t", issues: [] },
    ]);
  });
});

describe("issues across the state", () => {
  const state = readCapsuleIssues(fixture("capsule_issues.jsonl"));
  const issues = readCommonIssues(fixture("common_issues.tsv"));

  it("finds the Dandisets with an issue, the most results first", () => {
    const found = occurrencesOf(issues[0], state);
    expect(found.map((each) => each.dandisetId)).toEqual(["000005", "000004"]);
    expect(found[0]).toMatchObject({ results: 148, files: 148 });
  });

  it("keys an issue by everything that makes it one", () => {
    expect(issueKey(issues[0])).toBe(issueKey(state[1].issues.find((each) => each.issue === issues[0].issue)!));
    expect(issueKey({ ...issues[0], validator: "other" })).not.toBe(issueKey(issues[0]));
  });

  it("orders by severity, then files, then results, then name", () => {
    const base = { issue: "b", severity: "ERROR" as const, validator: "", standard: "", files: 1, results: 1 };
    expect(compareIssues(base, { ...base, severity: "WARNING" })).toBeLessThan(0);
    expect(compareIssues(base, { ...base, files: 2 })).toBeGreaterThan(0);
    expect(compareIssues(base, { ...base, results: 2 })).toBeGreaterThan(0);
    expect(compareIssues(base, { ...base, issue: "a" })).toBeGreaterThan(0);
  });

  it("counts the issues of each validator, sorted, without blanks", () => {
    const counts = validatorCounts([...issues, { ...issues[0], validator: "" }]);
    expect([...counts.keys()]).toEqual(["nwbinspector", "pynwb"]);
    expect([...counts.values()].reduce((sum, count) => sum + count, 0)).toBe(issues.length);
  });
});

describe("orderIssues", () => {
  const issue = (
    name: string,
    severity: "ERROR" | "WARNING" | "HINT",
    dandisets: number,
    results: number,
    files: number,
  ) => ({
    ...readCommonIssues(fixture("common_issues.tsv"))[0],
    issue: name,
    severity,
    dandisets,
    results,
    files,
  });
  const issues = [
    issue("a", "WARNING", 3, 10, 9),
    issue("b", "ERROR", 1, 50, 5),
    issue("c", "HINT", 3, 20, 30),
    issue("d", "ERROR", 3, 20, 2),
  ];
  const names = (order: Parameters<typeof orderIssues>[1]) => orderIssues(issues, order).map((each) => each.issue);

  it.each([
    ["dandisets", ["c", "d", "a", "b"]],
    ["results", ["b", "c", "d", "a"]],
    ["files", ["c", "a", "b", "d"]],
    ["severity", ["d", "b", "a", "c"]],
  ] as const)("orders by %s, ties to the most Dandisets, then the most results, then the name", (order, expected) => {
    expect(names(order)).toEqual(expected);
  });

  it.each([
    ["dandisets", ["b", "c", "d", "a"]],
    ["results", ["a", "c", "d", "b"]],
    ["files", ["d", "b", "a", "c"]],
    ["severity", ["c", "a", "d", "b"]],
  ] as const)("turns %s around when ascending, ties still going the same way", (order, expected) => {
    expect(orderIssues(issues, order, true).map((each) => each.issue)).toEqual(expected);
  });

  it("leaves the list it was given as it was", () => {
    orderIssues(issues, "results");
    expect(issues.map((each) => each.issue)).toEqual(["a", "b", "c", "d"]);
  });
});
