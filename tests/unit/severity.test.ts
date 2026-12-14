import { describe, expect, it } from "vitest";
import {
  emptySeverityCounts,
  errorCount,
  foldCritical,
  isIssueSeverity,
  issueCount,
  readSeverity,
  severityKey,
  severityLabel,
  severityRank,
} from "../../src/lib/severity";

describe("severities", () => {
  it.each([
    ["ERROR", "ERROR"],
    // dandi validate never reports CRITICAL; one that arrived would be the error it means.
    ["CRITICAL", "ERROR"],
    ["critical", "ERROR"],
    ["warning", "WARNING"],
    ["Info", "INFO"],
    ["fatal", null],
    [3, null],
    [null, null],
  ])("readSeverity(%j) is %j", (value, expected) => {
    expect(readSeverity(value)).toBe(expected);
  });

  it("names, keys and ranks them", () => {
    expect(severityLabel("ERROR")).toBe("Error");
    expect(severityKey("HINT")).toBe("hint");
    expect(severityRank("ERROR")).toBeLessThan(severityRank("WARNING"));
    expect(severityRank("HINT")).toBeLessThan(severityRank("INFO"));
  });

  it("counts every severity but INFO as an issue, and ERROR as errors", () => {
    expect(isIssueSeverity("HINT")).toBe(true);
    expect(isIssueSeverity("INFO")).toBe(false);
    const counts = { ...emptySeverityCounts(), error: 2, warning: 3, hint: 4, info: 5 };
    expect(errorCount(counts)).toBe(2);
    expect(issueCount(counts)).toBe(9);
  });

  it.each([
    [null, null, null],
    [0, 7, 7],
    [1, 2, 3],
    [2, null, 2],
    [null, 4, 4],
  ])("counts a critical column of %j beside %j errors as %j errors", (critical, error, expected) => {
    expect(foldCritical(critical, error)).toBe(expected);
  });
});
