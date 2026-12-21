import { describe, expect, it } from "vitest";
import { describeStatusCounts, readStatus, statusLabel } from "../../src/lib/status";

describe("capsule statuses", () => {
  it.each([
    ["successful", "successful"],
    [" Failed ", "failed"],
    ["stalled", "stalled"],
    ["exploded", "unknown"],
    [undefined, "unknown"],
  ])("readStatus(%j) is %j", (value, expected) => {
    expect(readStatus(value)).toBe(expected);
  });

  it("describes only the statuses some capsule is in, in lifecycle order", () => {
    expect(describeStatusCounts({ successful: 14, pending: 0, stalled: 0, failed: 1, unknown: 0 })).toBe(
      "14 successful · 1 failed",
    );
    expect(describeStatusCounts({ successful: 0, pending: 0, stalled: 0, failed: 0, unknown: 0 })).toBe("No capsules");
  });

  it("labels a status for a badge", () => {
    expect(statusLabel("pending")).toBe("Pending");
  });
});
