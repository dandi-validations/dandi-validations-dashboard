import { describe, expect, it } from "vitest";
import { axisTicks, buildJobGrid, floorTo, gridSince, gridUnit, rankTicks, timeLabel } from "../../src/lib/jobGrid";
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

  it("orders the Dandisets by identifier, by their latest job, or by their failed jobs, ties by identifier", () => {
    const jobs = [
      job("000010", "2026-12-12T02:00:00Z", { state: "failed" }),
      job("000010", "2026-12-12T03:00:00Z", { state: "failed" }),
      job("000009", "2026-12-13T02:00:00Z", { state: "failed" }),
      job("000008", "2026-12-13T02:00:00Z"),
    ];
    const order = (by: "id" | "latest" | "failures"): string[] =>
      buildJobGrid(jobs, { unit: "day", now: NOW, since: null, order: by }).dandisets;
    expect(order("id")).toEqual(["000008", "000009", "000010"]);
    expect(order("latest")).toEqual(["000008", "000009", "000010"]);
    expect(order("failures")).toEqual(["000010", "000009", "000008"]);
    expect(buildJobGrid(jobs.slice(0, 3), { unit: "day", now: NOW, since: null, order: "latest" }).dandisets).toEqual([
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

describe("the axes of a grid", () => {
  it("label every so many rows or columns, so that their labels do not meet", () => {
    expect(axisTicks(5, 16, 16)).toEqual([0, 1, 2, 3, 4]);
    expect(axisTicks(10, 3, 16)).toEqual([0, 6]);
    expect(axisTicks(0, 3, 16)).toEqual([]);
    expect(axisTicks(3, 0, 16)).toEqual([0]);
  });

  it("tick rows as a plot does: the first, then every round step, as far apart as their labels need", () => {
    // 3-pixel rows 18 pixels apart: the 1st, then every 10th.
    expect(rankTicks(35, 3, 18)).toEqual([0, 9, 19, 29]);
    // 16-pixel rows: every 2nd, less the 2nd, too near the 1st.
    expect(rankTicks(7, 16, 18)).toEqual([0, 3, 5]);
    // 1-pixel rows: every 20th. Labels further apart than the largest step allows: only the first.
    expect(rankTicks(41, 1, 18)).toEqual([0, 19, 39]);
    expect(rankTicks(41, 0.5, 18)).toEqual([0, 19, 39]);
    expect(rankTicks(2500, 1, 5000)).toEqual([0]);
    expect(rankTicks(0, 3, 18)).toEqual([]);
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
