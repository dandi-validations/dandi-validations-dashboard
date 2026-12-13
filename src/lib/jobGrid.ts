// The jobs laid out as a grid of Dandisets by time, as GitHub draws its calendar of contributions:
// a column per Dandiset, a row per hour, day or week (UTC, weeks from Monday), the oldest at the
// bottom, and in each cell the jobs of that Dandiset queued in that hour, day or week.
import type { Job, JobState } from "./jobs";

export type GridUnit = "hour" | "day" | "week";

const UNIT_MS: Record<GridUnit, number> = { hour: 3600_000, day: 86_400_000, week: 7 * 86_400_000 };
/** The epoch was a Thursday: weeks are counted from the Monday after it. */
const MONDAY = 4 * 86_400_000;
/** The most days a grid of every job draws a row each for, before it draws a row a week. */
const MOST_DAYS = 120;

export interface GridCell {
  column: number;
  /** Counted from the bottom, the oldest row. */
  row: number;
  /** Newest first. */
  jobs: Job[];
  /** What the cell is drawn as: a job that runs or waits, or else the latest job. */
  state: JobState;
}

export interface JobGrid {
  unit: GridUnit;
  /** When the bottom row begins (ms since the epoch, UTC). */
  start: number;
  rows: number;
  /** The Dandiset of each column, in order. */
  dandisets: string[];
  cells: GridCell[];
}

/** The start of the hour, day or week (UTC) a time falls in. */
export function floorTo(time: number, unit: GridUnit): number {
  const offset = unit === "week" ? MONDAY : 0;
  return Math.floor((time - offset) / UNIT_MS[unit]) * UNIT_MS[unit] + offset;
}

/** A row an hour for the last day, a day for the last week, and a day or a week for every job. */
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
 * The grid of some jobs, its rows from `since` (or the oldest job) up to `now`, every one of them
 * drawn even when no job was queued in it, so that time runs evenly up the grid.
 */
export function buildJobGrid(
  jobs: readonly Job[],
  { unit, now, since }: { unit: GridUnit; now: Date; since: Date | null },
): JobGrid {
  const span = UNIT_MS[unit];
  const end = floorTo(now.getTime(), unit);
  const oldest = jobs.reduce((min, job) => Math.min(min, job.createdAt.getTime()), end);
  const start = floorTo(Math.min(since?.getTime() ?? oldest, end), unit);
  const rows = Math.round((end - start) / span) + 1;
  const dandisets = [...new Set(jobs.map((job) => job.dandisetId))].sort();
  const columnOf = new Map(dandisets.map((dandisetId, index) => [dandisetId, index]));
  const grouped = new Map<string, { column: number; row: number; jobs: Job[] }>();
  for (const job of jobs) {
    const column = columnOf.get(job.dandisetId) as number;
    // A job queued before the first row (one that still runs or waits) is drawn in it.
    const row = Math.max(0, Math.min(rows - 1, Math.floor((job.createdAt.getTime() - start) / span)));
    const key = `${column}/${row}`;
    const cell = grouped.get(key) ?? { column, row, jobs: [] };
    cell.jobs.push(job);
    grouped.set(key, cell);
  }
  const cells = [...grouped.values()].map((cell) => {
    const sorted = [...cell.jobs].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return { ...cell, jobs: sorted, state: cellState(sorted) };
  });
  return { unit, start, rows, dandisets, cells };
}

/** The indices of an axis to label, from the first, far enough apart that their labels do not meet. */
export function axisTicks(count: number, pitch: number, spacing: number): number[] {
  const step = Math.max(1, Math.ceil(spacing / Math.max(pitch, 1)));
  const ticks: number[] = [];
  for (let index = 0; index < count; index += step) ticks.push(index);
  return ticks;
}

/** A row's label: its day or the Monday of its week (Dec 13), or its hour (06:00), with its day at midnight. */
export function rowLabel(grid: JobGrid, row: number, locale?: string): string {
  const time = new Date(grid.start + row * UNIT_MS[grid.unit]);
  const day = time.toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  if (grid.unit !== "hour" || time.getUTCHours() === 0) return day;
  return `${String(time.getUTCHours()).padStart(2, "0")}:00`;
}
