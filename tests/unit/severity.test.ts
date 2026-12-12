import { describe, expect, it } from "vitest";
import {
  emptySeverityCounts,
  errorCount,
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
    ["warning", "WARNING"],
    ["Info", "INFO"],
    ["fatal", null],
    [3, null],
    [null, null],
  ])("readSeverity(%j) is %j", (value, expected) => {
    expect(readSeverity(value)).toBe(expected);
  });

  it("names, keys and ranks them", () => {
    expect(severityLabel("CRITICAL")).toBe("Critical");
    expect(severityKey("HINT")).toBe("hint");
    expect(severityRank("CRITICAL")).toBeLessThan(severityRank("ERROR"));
    expect(severityRank("HINT")).toBeLessThan(severityRank("INFO"));
  });

  it("counts every severity but INFO as an issue, and CRITICAL and ERROR as errors", () => {
    expect(isIssueSeverity("HINT")).toBe(true);
    expect(isIssueSeverity("INFO")).toBe(false);
    const counts = { ...emptySeverityCounts(), critical: 1, error: 2, warning: 3, hint: 4, info: 5 };
    expect(errorCount(counts)).toBe(3);
    expect(issueCount(counts)).toBe(10);
  });
});
