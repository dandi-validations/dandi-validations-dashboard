import { describe, expect, it } from "vitest";
import {
  formatAge,
  formatClock,
  formatCompact,
  formatCount,
  formatDuration,
  formatPercent,
  formatSize,
  formatDay,
  formatMoment,
  nounFor,
  plural,
  readMoment,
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
    expect(nounFor(1, "result")).toBe("result");
    expect(nounFor(0, "result")).toBe("results");
    expect(nounFor(2, "match", "matches")).toBe("matches");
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
    ["en-US", "America/New_York", "1:21 PM EST", "Dec 12, 2026"],
    ["en-GB", "Europe/London", "18:21 GMT", "12 Dec 2026"],
  ])("gives a moment's time and day in the reader's own zone and manner (%s)", (locale, timeZone, time, day) => {
    const moment = new Date("2026-12-12T18:21:59Z");
    expect(formatClock(moment, { locale, timeZone }).replace(/\s/gu, " ")).toBe(time);
    expect(formatDay(moment, { locale, timeZone })).toBe(day);
  });

  it("names the day in the zone it is shown in", () => {
    const moment = new Date("2026-12-12T01:36:11Z");
    expect(formatDay(moment, { locale: "en-US", timeZone: "America/New_York" })).toBe("Dec 11, 2026");
    expect(formatDay(moment, { locale: "en-US", timeZone: "UTC" })).toBe("Dec 12, 2026");
  });

  it.each([
    [-5, "just now"],
    [0.4, "just now"],
    [12.7, "12 s ago"],
    [60, "1 min ago"],
    [3599, "59 min ago"],
    [3600, "1 h ago"],
    [86_399, "23 h ago"],
    [86_400, "1 day ago"],
    [3 * 86_400 + 5, "3 days ago"],
  ])("says how long ago %d s was: %s", (seconds, text) => {
    expect(formatAge(seconds)).toBe(text);
  });

  it("gives a moment to the second, with its day and zone", () => {
    const moment = new Date("2026-12-12T18:21:59Z");
    expect(formatMoment(moment, { locale: "en-US", timeZone: "UTC" }).replace(/\s/gu, " ")).toBe(
      "Dec 12, 2026, 6:21:59 PM UTC",
    );
  });

  it("reads the records' ISO times", () => {
    expect(readMoment("2026-12-11T01:36:11-05:00")?.toISOString()).toBe("2026-12-11T06:36:11.000Z");
    expect(readMoment("soon")).toBe(null);
    expect(readMoment(null)).toBe(null);
  });
});
