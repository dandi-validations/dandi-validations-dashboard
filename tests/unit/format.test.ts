import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatCompact,
  formatCount,
  formatDuration,
  formatPercent,
  formatSize,
  formatTime,
  plural,
} from "../../src/lib/format";

describe("format", () => {
  it.each([
    [7092, "7,092"],
    [9999, "9,999"],
    [10973, "11K"],
    [12_900, "12.9K"],
    [250_000, "250K"],
    [1_500_000, "1.5M"],
    [2_000_000_000, "2B"],
  ])("formatCompact(%d) is %s", (value, text) => {
    expect(formatCompact(value)).toBe(text);
  });

  it("formats counts, shares, sizes and plurals", () => {
    expect(formatCount(2823)).toBe("2,823");
    expect(formatPercent(2735, 2823)).toBe("96.9%");
    expect(formatPercent(1, 0)).toBe("–");
    expect(formatSize(11271237632)).toBe("10.5 GB");
    expect(formatSize(512)).toBe("512 B");
    expect(plural(1, "Dandiset")).toBe("1 Dandiset");
    expect(plural(1328, "file")).toBe("1,328 files");
    expect(plural(2, "match", "matches")).toBe("2 matches");
  });

  it.each([
    [48.1, "48 s"],
    [120, "2 min"],
    [1241.8, "20 min 42 s"],
    [7200, "2 h"],
    [7683.9, "2 h 8 min"],
  ])("formatDuration(%d) is %s", (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });

  it.each([
    ["en-US", "America/New_York", "1:21 PM EST"],
    ["en-GB", "Europe/London", "18:21 GMT"],
  ])("gives a time of day in the reader's own zone and manner (%s)", (locale, zone, text) => {
    const clock = formatClock(new Date("2026-12-12T18:21:59Z"), locale, zone);
    expect(clock.replace(/\s/gu, " ")).toBe(text);
  });

  it("gives a time in UTC to the minute", () => {
    expect(formatTime("2026-12-11T01:36:11+00:00")).toBe("2026-12-11 01:36 UTC");
    expect(formatTime("2026-12-11T01:36:11-05:00")).toBe("2026-12-11 06:36 UTC");
    expect(formatTime("soon")).toBe("soon");
    expect(formatTime(null)).toBe("–");
  });
});
