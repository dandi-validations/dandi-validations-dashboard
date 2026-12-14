import { describe, expect, it } from "vitest";
import {
  CELL_SIZE,
  DEFAULT_JOB_GRID_SETTINGS,
  buildJobGrid,
  clampCellSize,
  floorTo,
  gridSince,
  gridUnit,
  layoutGrid,
  placeInBlock,
  readJobGridSettings,
  timeLabel,
  timeTicks,
  writeJobGridSettings,
} from "../../src/lib/jobGrid";
import type { Job } from "../../src/lib/jobs";

const at = (iso: string): Date => new Date(iso);
const NOW = at("2026-12-13T20:30:00Z");

function job(dandisetId: string, created: string, overrides: Partial<Job> = {}): Job {
  return {
    dandisetId,
    runId: 1,
    runNumber: 1,
    attempt: 1,
    state: "succeeded",
    status: "completed",
    conclusion: "success",
    createdAt: at(created),
    startedAt: at(created),
    completedAt: at(created),
    failedStep: null,
    ...overrides,
  };
}

describe("floorTo", () => {
  it.each([
    ["hour", "2026-12-13T20:30:00Z", "2026-12-13T20:00:00.000Z"],
    ["day", "2026-12-13T20:30:00Z", "2026-12-13T00:00:00.000Z"],
    // Weeks begin on Monday: Sunday the 13th is in the week of Monday the 7th.
    ["week", "2026-12-13T20:30:00Z", "2026-12-07T00:00:00.000Z"],
    ["week", "2026-12-14T00:00:00Z", "2026-12-14T00:00:00.000Z"],
  ] as const)("floors to the %s: %s is in %s", (unit, time, start) => {
    expect(new Date(floorTo(Date.parse(time), unit)).toISOString()).toBe(start);
  });
});

describe("the columns of a grid", () => {
  it("are hours for the last day, days for the last week, and days or weeks for every job", () => {
    const recent = [job("000008", "2026-12-11T01:00:00Z")];
    expect(gridUnit("day", recent, NOW)).toBe("hour");
    expect(gridUnit("week", recent, NOW)).toBe("day");
    expect(gridUnit("all", recent, NOW)).toBe("day");
    expect(gridUnit("all", [job("000008", "2026-06-01T00:00:00Z")], NOW)).toBe("week");
    expect(gridUnit("all", [], NOW)).toBe("day");
  });

  it("begin 24 hours or 7 days back, counting the hour or day that has begun", () => {
    expect(gridSince("day", NOW).toISOString()).toBe("2026-12-12T21:00:00.000Z");
    expect(gridSince("week", NOW).toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });
});

describe("buildJobGrid", () => {
  it("puts each Dandiset's jobs in its row, in order of identifier, by the day they were queued, the oldest first", () => {
    const grid = buildJobGrid(
      [
        job("000009", "2026-12-13T02:00:00Z", { runId: 3 }),
        job("000008", "2026-12-13T01:00:00Z", { runId: 2, state: "failed", conclusion: "failure" }),
        job("000008", "2026-12-11T01:00:00Z", { runId: 1 }),
      ],
      { unit: "day", now: NOW, since: null },
    );
    expect(new Date(grid.start).toISOString()).toBe("2026-12-11T00:00:00.000Z");
    expect(grid.times).toBe(3);
    expect(grid.dandisets).toEqual(["000008", "000009"]);
    expect(
      grid.cells.map((cell) => [cell.dandiset, cell.time, cell.state, cell.jobs.map((each) => each.runId)]),
    ).toEqual([
      [1, 2, "succeeded", [3]],
      [0, 2, "failed", [2]],
      [0, 0, "succeeded", [1]],
    ]);
  });

  it("orders the Dandisets by identifier, each once", () => {
    const jobs = [
      job("000010", "2026-12-12T02:00:00Z", { state: "failed" }),
      job("000010", "2026-12-12T03:00:00Z", { state: "failed" }),
      job("000009", "2026-12-13T02:00:00Z", { state: "failed" }),
      job("000008", "2026-12-13T02:00:00Z"),
    ];
    expect(buildJobGrid(jobs, { unit: "day", now: NOW, since: null }).dandisets).toEqual([
      "000008",
      "000009",
      "000010",
    ]);
  });

  it("draws a cell of several jobs as one that runs, else one that waits, else the latest", () => {
    const cellOf = (...jobs: Job[]): string =>
      buildJobGrid(jobs, { unit: "day", now: NOW, since: null }).cells[0].state;
    const ended = job("000008", "2026-12-13T05:00:00Z", { runId: 9, state: "failed" });
    const earlier = job("000008", "2026-12-13T04:00:00Z", { runId: 8 });
    const queued = job("000008", "2026-12-13T03:00:00Z", { state: "queued" });
    const running = job("000008", "2026-12-13T02:00:00Z", { state: "running" });
    expect(cellOf(earlier, ended)).toBe("failed");
    expect(cellOf(ended, queued)).toBe("queued");
    expect(cellOf(ended, queued, running)).toBe("running");
  });

  it("counts its columns from when it is asked to begin, drawing a job queued before that in the first", () => {
    const grid = buildJobGrid(
      [job("000008", "2026-12-01T00:00:00Z", { state: "running" }), job("000009", "2026-12-13T20:10:00Z")],
      { unit: "hour", now: NOW, since: gridSince("day", NOW) },
    );
    expect(grid.times).toBe(24);
    expect(grid.cells.map((cell) => cell.time)).toEqual([0, 23]);
    expect(buildJobGrid([], { unit: "day", now: NOW, since: null })).toMatchObject({
      times: 1,
      dandisets: [],
      cells: [],
    });
  });
});

describe("the layout of a grid", () => {
  it.each([
    // 3 days in 1,152 pixels: blocks of 63 Dandisets across, 6 pixels each, 12 bands of them.
    [
      "every Dandiset in a few wide blocks",
      { count: 713, columns: 3, width: 1152, cell: 6 },
      { across: 63, bands: 12, cellWidth: 6, cellHeight: 6, blockWidth: 378, pitch: 382 },
    ],
    // No more across than there are Dandisets.
    [
      "a few Dandisets",
      { count: 6, columns: 2, width: 600, cell: 6 },
      { across: 6, bands: 1, cellWidth: 6, cellHeight: 6, blockWidth: 36, pitch: 40 },
    ],
    // Blocks too narrow for a square: one Dandiset across, as wide as there is room for.
    [
      "narrow blocks",
      { count: 10, columns: 30, width: 290, cell: 6 },
      { across: 1, bands: 10, cellWidth: 5, cellHeight: 6, blockWidth: 5, pitch: 9 },
    ],
    // Never narrower than 3 pixels, the page scrolling sideways past that.
    [
      "too many blocks",
      { count: 10, columns: 200, width: 290, cell: 6 },
      { across: 1, bands: 10, cellWidth: 3, cellHeight: 6, blockWidth: 3, pitch: 7 },
    ],
    // Where the width is not known, one Dandiset across.
    [
      "an unknown width",
      { count: 10, columns: 2, width: 0, cell: 8 },
      { across: 1, bands: 10, cellWidth: 8, cellHeight: 8, blockWidth: 8, pitch: 12 },
    ],
    [
      "no Dandisets",
      { count: 0, columns: 1, width: 600, cell: 6 },
      { across: 1, bands: 0, cellWidth: 6, cellHeight: 6, blockWidth: 6, pitch: 10 },
    ],
  ])("lays out %s", (_, place, expected) => {
    expect(layoutGrid({ ...place, gutter: 4 })).toEqual(expected);
  });

  it("places every Dandiset at the same place in every block: along a band, then on in the next", () => {
    const layout = layoutGrid({ count: 713, columns: 3, width: 1152, cell: 6, gutter: 4 });
    expect([0, 62, 63, 712].map((dandiset) => placeInBlock(dandiset, layout))).toEqual([
      { band: 0, along: 0 },
      { band: 0, along: 62 },
      { band: 1, along: 0 },
      { band: 11, along: 19 },
    ]);
  });
});

describe("the axes of a grid", () => {
  it.each([
    // 24-pixel hours 48 pixels apart: every other hour, the first column (21:00) not, too near the
    // first tick; the last (20:00) not, too near the end.
    [
      "hours",
      buildJobGrid([], { unit: "hour", now: NOW, since: gridSince("day", NOW) }),
      { first: 0, pitch: 24 },
      [
        [1, "22:00"],
        [3, "Dec 13"],
        [5, "02:00"],
        [7, "04:00"],
        [9, "06:00"],
        [11, "08:00"],
        [13, "10:00"],
        [15, "12:00"],
        [17, "14:00"],
        [19, "16:00"],
        [21, "18:00"],
      ],
    ],
    // 10-pixel hours: every 6 hours.
    [
      "narrow hours",
      buildJobGrid([], { unit: "hour", now: NOW, since: gridSince("day", NOW) }),
      { first: 0, pitch: 10 },
      [
        [3, "Dec 13"],
        [9, "06:00"],
        [15, "12:00"],
        [21, "18:00"],
      ],
    ],
    // Days wide enough to name each.
    [
      "days",
      buildJobGrid([], { unit: "day", now: NOW, since: at("2026-12-11T00:00:00Z") }),
      { first: 0, pitch: 56 },
      [
        [0, "Dec 11"],
        [1, "Dec 12"],
        [2, "Dec 13"],
      ],
    ],
    // Every other day of the month, the 1st of November too near the 31st of October.
    [
      "days by twos",
      buildJobGrid([], { unit: "day", now: at("2026-11-06T12:00:00Z"), since: at("2026-10-27T00:00:00Z") }),
      { first: 0, pitch: 24 },
      [
        [0, "Oct 27"],
        [2, "Oct 29"],
        [4, "Oct 31"],
        [7, "Nov 3"],
        [9, "Nov 5"],
      ],
    ],
    // Every Monday, of the latest 30 days shown, the first of them (Nov 14) too near the first Monday.
    [
      "days by weeks",
      buildJobGrid([], { unit: "day", now: NOW, since: at("2026-10-27T00:00:00Z") }),
      { first: 18, pitch: 12 },
      [
        [20, "Nov 16"],
        [27, "Nov 23"],
        [34, "Nov 30"],
        [41, "Dec 7"],
      ],
    ],
    // The 1st of every month, and the first day, far enough from it to name too.
    [
      "days by months",
      buildJobGrid([], { unit: "day", now: NOW, since: at("2026-10-15T00:00:00Z") }),
      { first: 0, pitch: 4 },
      [
        [0, "Oct 15"],
        [17, "Nov 1"],
        [47, "Dec 1"],
      ],
    ],
    // The first Monday of every month, the last too near the end.
    [
      "weeks",
      buildJobGrid([], { unit: "week", now: NOW, since: at("2026-06-01T00:00:00Z") }),
      { first: 0, pitch: 12 },
      [
        [0, "Jun 1"],
        [5, "Jul 6"],
        [9, "Aug 3"],
        [14, "Sep 7"],
        [18, "Oct 5"],
        [22, "Nov 2"],
      ],
    ],
    // By months, January by its year.
    [
      "weeks over a new year",
      buildJobGrid([], { unit: "week", now: at("2026-03-15T00:00:00Z"), since: at("2025-11-03T00:00:00Z") }),
      { first: 0, pitch: 12 },
      [
        [0, "Nov 3"],
        [4, "Dec 1"],
        [9, "2026"],
        [13, "Feb 2"],
      ],
    ],
    // The first Monday of every quarter, January by its year, the first column too near it.
    [
      "weeks by quarters",
      buildJobGrid([], { unit: "week", now: NOW, since: at("2025-11-03T00:00:00Z") }),
      { first: 0, pitch: 4 },
      [
        [9, "2026"],
        [22, "Apr 6"],
        [35, "Jul 6"],
        [48, "Oct 5"],
      ],
    ],
    // The first Monday of every year, by its year.
    [
      "weeks by years",
      buildJobGrid([], { unit: "week", now: NOW, since: at("2024-01-01T00:00:00Z") }),
      { first: 0, pitch: 3 },
      [
        [0, "2024"],
        [53, "2025"],
        [105, "2026"],
      ],
    ],
    // Too few columns for any round step: only the first, however near the end.
    [
      "two days",
      buildJobGrid([], { unit: "day", now: at("2000-01-02T12:00:00Z"), since: at("2000-01-01T00:00:00Z") }),
      { first: 0, pitch: 12 },
      [[0, "Jan 1"]],
    ],
  ] as const)(
    "tick %s as a plot ticks time: every round step their labels have room for",
    (_, grid, place, expected) => {
      const ticks = timeTicks(grid, { ...place, spacing: 48, locale: "en-US" });
      expect(ticks.map((tick) => [tick.time, tick.label])).toEqual(expected);
    },
  );

  it("tick time by years at the most, however far apart its labels need to be", () => {
    const weeks = buildJobGrid([], { unit: "week", now: NOW, since: at("2024-01-01T00:00:00Z") });
    expect(timeTicks(weeks, { first: 0, pitch: 3, spacing: 5000, locale: "en-US" })).toEqual([
      { time: 0, label: "Jan 1" },
    ]);
  });

  it("name a column by its day, or its hour and its day at midnight, or the Monday of its week", () => {
    const days = buildJobGrid([job("000008", "2026-12-11T01:00:00Z")], { unit: "day", now: NOW, since: null });
    expect([0, 1, 2].map((time) => timeLabel(days, time, "en-US"))).toEqual(["Dec 11", "Dec 12", "Dec 13"]);
    const hours = buildJobGrid([], { unit: "hour", now: NOW, since: gridSince("day", NOW) });
    expect(timeLabel(hours, 0, "en-US")).toBe("21:00");
    expect(timeLabel(hours, 3, "en-US")).toBe("Dec 13");
    expect(timeLabel(hours, 23, "en-US")).toBe("20:00");
    const weeks = buildJobGrid([job("000008", "2026-06-01T00:00:00Z")], { unit: "week", now: NOW, since: null });
    expect(timeLabel(weeks, weeks.times - 1, "en-US")).toBe("Dec 7");
  });
});

describe("the grid's settings", () => {
  it.each([
    [6, 6],
    [6.4, 6],
    [6.6, 7],
    [1, CELL_SIZE.min],
    [99, CELL_SIZE.max],
    [Number.NaN, CELL_SIZE.initial],
  ])("puts a cell size of %d on the slider's steps, at %d", (size, clamped) => {
    expect(clampCellSize(size)).toBe(clamped);
  });

  it("reads back what it wrote", () => {
    expect(readJobGridSettings(writeJobGridSettings({ cellSize: 11 }))).toEqual({ cellSize: 11 });
  });

  it.each([null, "", "not json", "[]", "null", "42", '{"cellSize":"big"}'])(
    "falls back to the defaults for %j",
    (stored) => {
      expect(readJobGridSettings(stored)).toEqual(DEFAULT_JOB_GRID_SETTINGS);
    },
  );

  it("keeps a cell size it can read, within the range", () => {
    expect(readJobGridSettings(JSON.stringify({ cellSize: 40, extra: 1 }))).toEqual({ cellSize: CELL_SIZE.max });
  });
});
