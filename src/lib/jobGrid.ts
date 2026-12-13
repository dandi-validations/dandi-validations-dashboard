// The jobs laid out as a grid of Dandisets by time, as GitHub draws its calendar of contributions:
// a row per Dandiset, in the order picked, and a column per hour, day or week (UTC, weeks from
// Monday), the oldest on the left, each cell holding the jobs of that Dandiset queued in that hour,
// day or week.
import type { Job, JobState } from "./jobs";

export type GridUnit = "hour" | "day" | "week";
/** How the rows are ordered: by identifier, the latest job first, or the most failed jobs first. */
export type GridOrder = "id" | "latest" | "failures";

const UNIT_MS: Record<GridUnit, number> = { hour: 3600_000, day: 86_400_000, week: 7 * 86_400_000 };
/** The epoch was a Thursday: weeks are counted from the Monday after it. */
const MONDAY = 4 * 86_400_000;
/** The most days a grid of every job draws a column each for, before it draws a column a week. */
const MOST_DAYS = 120;

export interface GridCell {
  /** The row of its Dandiset. */
  dandiset: number;
  /** Its column, counted from the oldest. */
  time: number;
  /** Newest first. */
  jobs: Job[];
  /** What the cell is drawn as: a job that runs or waits, or else the latest job. */
  state: JobState;
}

export interface JobGrid {
  unit: GridUnit;
  /** When the first column begins (ms since the epoch, UTC). */
  start: number;
  /** How many columns of time there are. */
  times: number;
  /** The Dandiset of each row, in order. */
  dandisets: string[];
  cells: GridCell[];
}

/** The start of the hour, day or week (UTC) a time falls in. */
export function floorTo(time: number, unit: GridUnit): number {
  const offset = unit === "week" ? MONDAY : 0;
  return Math.floor((time - offset) / UNIT_MS[unit]) * UNIT_MS[unit] + offset;
}

/** A column an hour for the last day, a day for the last week, and a day or a week for every job. */
export function gridUnit(range: "day" | "week" | "all", jobs: readonly Job[], now: Date): GridUnit {
  if (range === "day") return "hour";
  if (range === "week") return "day";
  const oldest = jobs.reduce((min, job) => Math.min(min, job.createdAt.getTime()), now.getTime());
  return now.getTime() - oldest > MOST_DAYS * UNIT_MS.day ? "week" : "day";
}

/** When a grid of the last day or week begins: its first hour or day. */
export function gridSince(range: "day" | "week", now: Date): Date {
  const unit = range === "day" ? "hour" : "day";
  const count = range === "day" ? 24 : 7;
  return new Date(floorTo(now.getTime(), unit) - (count - 1) * UNIT_MS[unit]);
}

/** What a cell of several jobs is drawn as: one that runs, else one that waits, else the latest. */
function cellState(jobs: readonly Job[]): JobState {
  if (jobs.some((job) => job.state === "running")) return "running";
  if (jobs.some((job) => job.state === "queued")) return "queued";
  return jobs[0].state;
}

/**
 * The grid of some jobs, its columns from `since` (or the oldest job) up to `now`, every one of them
 * drawn even when no job was queued in it, so that time runs evenly across the grid.
 */
export function buildJobGrid(
  jobs: readonly Job[],
  { unit, now, since, order = "id" }: { unit: GridUnit; now: Date; since: Date | null; order?: GridOrder },
): JobGrid {
  const span = UNIT_MS[unit];
  const end = floorTo(now.getTime(), unit);
  const oldest = jobs.reduce((min, job) => Math.min(min, job.createdAt.getTime()), end);
  const start = floorTo(Math.min(since?.getTime() ?? oldest, end), unit);
  const times = Math.round((end - start) / span) + 1;
  // What each order puts first, the larger first; any tie is in order of identifier.
  const score = new Map<string, number>();
  for (const job of jobs) {
    const before = score.get(job.dandisetId) ?? 0;
    if (order === "latest") score.set(job.dandisetId, Math.max(before, job.createdAt.getTime()));
    else score.set(job.dandisetId, before + (order === "failures" && job.state === "failed" ? 1 : 0));
  }
  const dandisets = [...score.keys()].sort(
    (a, b) => (score.get(b) as number) - (score.get(a) as number) || a.localeCompare(b),
  );
  const rowOf = new Map(dandisets.map((dandisetId, index) => [dandisetId, index]));
  const grouped = new Map<string, { dandiset: number; time: number; jobs: Job[] }>();
  for (const job of jobs) {
    const dandiset = rowOf.get(job.dandisetId) as number;
    // A job queued before the first column (one that still runs or waits) is drawn in it.
    const time = Math.max(0, Math.min(times - 1, Math.floor((job.createdAt.getTime() - start) / span)));
    const key = `${dandiset}/${time}`;
    const cell = grouped.get(key) ?? { dandiset, time, jobs: [] };
    cell.jobs.push(job);
    grouped.set(key, cell);
  }
  const cells = [...grouped.values()].map((cell) => {
    const sorted = [...cell.jobs].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return { ...cell, jobs: sorted, state: cellState(sorted) };
  });
  return { unit, start, times, dandisets, cells };
}

/** The indices of an axis to label, from the first, far enough apart that their labels do not meet. */
export function axisTicks(count: number, pitch: number, spacing: number): number[] {
  const step = Math.max(1, Math.ceil(spacing / Math.max(pitch, 1)));
  const ticks: number[] = [];
  for (let index = 0; index < count; index += step) ticks.push(index);
  return ticks;
}

/** The steps a plot's ticks are counted in. */
const NICE_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

/**
 * The rows of a grid to tick, as a plot ticks its axis: the first, then every so many in a round step
 * (the 10th, 20th, ... or the 50th, 100th, ...), far enough apart that their labels do not meet.
 */
export function rankTicks(count: number, pitch: number, spacing: number): number[] {
  const size = Math.max(pitch, 1);
  const step = NICE_STEPS.find((each) => each * size >= spacing) ?? NICE_STEPS[NICE_STEPS.length - 1];
  const ticks = count > 0 ? [0] : [];
  for (let rank = step; rank <= count; rank += step) {
    // The first round step can fall too near the first row (the 2nd after the 1st) to name both.
    if ((rank - 1 - ticks[ticks.length - 1]) * size >= spacing) ticks.push(rank - 1);
  }
  return ticks;
}

/** A column's label: its day or the Monday of its week (Dec 13), or its hour (06:00), with its day at midnight. */
export function timeLabel(grid: JobGrid, time: number, locale?: string): string {
  const moment = new Date(grid.start + time * UNIT_MS[grid.unit]);
  const day = moment.toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  if (grid.unit !== "hour" || moment.getUTCHours() === 0) return day;
  return `${String(moment.getUTCHours()).padStart(2, "0")}:00`;
}
