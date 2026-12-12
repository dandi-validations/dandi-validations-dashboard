import { describe, expect, it } from "vitest";
import { describeStatusCounts, emptyStatusCounts, readStatus, statusLabel } from "../../src/lib/status";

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
    expect(describeStatusCounts({ ...emptyStatusCounts(), failed: 1, successful: 14 })).toBe(
      "14 successful · 1 failed",
    );
    expect(describeStatusCounts(emptyStatusCounts())).toBe("No capsules");
  });

  it("labels a status for a badge", () => {
    expect(statusLabel("pending")).toBe("Pending");
  });
});
