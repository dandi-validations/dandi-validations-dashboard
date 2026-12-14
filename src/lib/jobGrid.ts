// The jobs laid out as a grid of Dandisets by time, as GitHub draws its calendar of contributions:
// a column per hour, day or week (UTC, weeks from Monday), the oldest on the left, and a row per
// Dandiset, by identifier, each cell holding the jobs of that Dandiset queued in that hour, day or week.
import type { Job, JobState } from "./jobs";

export type GridUnit = "hour" | "day" | "week";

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

/** How far back the jobs shown were queued: the last 24 hours, the last 7 days, or all time. */
export const JOBS_RANGES = ["day", "week", "all"] as const;
export type JobsRange = (typeof JOBS_RANGES)[number];

/** How many of the latest hours, days or weeks the grid shows, and how many more each ask for earlier ones adds. */
export const TIME_STEP = 30;

/** A column an hour for the last day, a day for the last week, and a day or a week for every job. */
export function gridUnit(range: JobsRange, jobs: readonly Job[], now: Date): GridUnit {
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
  { unit, now, since }: { unit: GridUnit; now: Date; since: Date | null },
): JobGrid {
  const span = UNIT_MS[unit];
  const end = floorTo(now.getTime(), unit);
  const oldest = jobs.reduce((min, job) => Math.min(min, job.createdAt.getTime()), end);
  const start = floorTo(Math.min(since?.getTime() ?? oldest, end), unit);
  const times = Math.round((end - start) / span) + 1;
  const dandisets = [...new Set(jobs.map((job) => job.dandisetId))].sort((a, b) => a.localeCompare(b));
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

/**
 * How a grid's cells are laid out: a block for each column of time, every Dandiset a square cell in
 * every block, at the same place in each, as many side by side as the block has room for and then on
 * in another band under them.
 */
export interface GridLayout {
  /** How many Dandisets each band of a block holds, side by side, and how many bands there are. */
  across: number;
  bands: number;
  /** A cell's width and height, a block's width, and how far each block begins from the one before. */
  cellWidth: number;
  cellHeight: number;
  blockWidth: number;
  pitch: number;
}

/** The narrowest a cell is drawn, its gap included, when blocks are too many for the width. */
const NARROWEST_CELL = 3;

/**
 * The layout of `count` Dandisets in `columns` blocks across `width` pixels, `gutter` apart, in cells
 * `cell` pixels square: narrower only when a block has no room for one. Where the width is not known,
 * each band holds one Dandiset.
 */
export function layoutGrid({
  count,
  columns,
  width,
  cell,
  gutter,
}: {
  count: number;
  columns: number;
  width: number;
  cell: number;
  gutter: number;
}): GridLayout {
  const room = width > 0 ? Math.max(NARROWEST_CELL, Math.floor(width / Math.max(columns, 1)) - gutter) : cell;
  const cellWidth = Math.min(cell, room);
  const across = Math.max(1, Math.min(count, Math.floor(room / cellWidth)));
  const blockWidth = across * cellWidth;
  return {
    across,
    bands: Math.ceil(count / across),
    cellWidth,
    cellHeight: cell,
    blockWidth,
    pitch: blockWidth + gutter,
  };
}

/** Where a Dandiset's cell is in a block: its band, and how many cells along the band it is. */
export function placeInBlock(dandiset: number, layout: GridLayout): { band: number; along: number } {
  return { band: Math.floor(dandiset / layout.across), along: dandiset % layout.across };
}

/**
 * The round steps of time a time axis is ticked at, the finest first: about how long each is, and
 * when the one a moment falls in begins (UTC, every few hours from midnight, every other day from the
 * 1st, weeks from Monday, quarters from January).
 */
const TIME_STEPS: { span: number; floor: (moment: Date) => number }[] = [
  ...[1, 2, 3, 6, 12].map((hours) => ({
    span: hours * UNIT_MS.hour,
    floor: (moment: Date) => Math.floor(moment.getTime() / (hours * UNIT_MS.hour)) * hours * UNIT_MS.hour,
  })),
  { span: UNIT_MS.day, floor: (moment) => floorTo(moment.getTime(), "day") },
  {
    span: 2 * UNIT_MS.day,
    floor: (moment) =>
      Date.UTC(moment.getUTCFullYear(), moment.getUTCMonth(), moment.getUTCDate() - ((moment.getUTCDate() - 1) % 2)),
  },
  { span: UNIT_MS.week, floor: (moment) => floorTo(moment.getTime(), "week") },
  { span: 30 * UNIT_MS.day, floor: (moment) => Date.UTC(moment.getUTCFullYear(), moment.getUTCMonth(), 1) },
  {
    span: 91 * UNIT_MS.day,
    floor: (moment) => Date.UTC(moment.getUTCFullYear(), moment.getUTCMonth() - (moment.getUTCMonth() % 3), 1),
  },
  { span: 365 * UNIT_MS.day, floor: (moment) => Date.UTC(moment.getUTCFullYear(), 0, 1) },
];

const MONTH_STEP = TIME_STEPS[TIME_STEPS.length - 3];
const YEAR_STEP = TIME_STEPS[TIME_STEPS.length - 1];

export interface TimeTick {
  /** Its column, counted from the oldest. */
  time: number;
  label: string;
}

/**
 * The columns of a grid to tick, from `first` on, as a plot ticks a time axis: the first column of
 * every round step of time (every few hours, every day, every Monday, every month, ...), far enough
 * apart that their labels do not meet and far enough from the end that the last one fits, and the
 * first column shown unless a tick is too near it. Each is named as its column is, or by its year
 * when it begins one and the steps are months or longer.
 */
export function timeTicks(
  grid: JobGrid,
  { first, pitch, spacing, locale }: { first: number; pitch: number; spacing: number; locale?: string },
): TimeTick[] {
  const size = Math.max(pitch, 1);
  const unit = UNIT_MS[grid.unit];
  const finest = TIME_STEPS.filter((each) => each.span >= unit);
  const step = finest.find((each) => (each.span / unit) * size >= spacing) ?? finest[finest.length - 1];
  const byYear = step.span >= MONTH_STEP.span;
  const ticks: TimeTick[] = [];
  for (let time = first; time < grid.times; time += 1) {
    const moment = new Date(grid.start + time * unit);
    const starts = moment.getTime() - step.floor(moment) < unit;
    const fits = (time - first + 0.5) * size + spacing / 2 <= (grid.times - first) * size;
    const apart = ticks.length === 0 || (time - ticks[ticks.length - 1].time) * size >= spacing;
    if (!starts || !fits || !apart) continue;
    const year = moment.getTime() - YEAR_STEP.floor(moment) < unit;
    const label = byYear && year ? String(moment.getUTCFullYear()) : timeLabel(grid, time, locale);
    ticks.push({ time, label });
  }
  if (ticks.length === 0 || (ticks[0].time - first) * size >= spacing) {
    ticks.unshift({ time: first, label: timeLabel(grid, first, locale) });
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

/** The grid's cells, in pixels: as small as can be told apart, up to the largest, from a size that shows
 * a few weeks of every Dandiset at a glance. */
export const CELL_SIZE = { min: 3, max: 16, step: 1, initial: 6 } as const;

export interface JobGridSettings {
  cellSize: number;
}

export const DEFAULT_JOB_GRID_SETTINGS: Readonly<JobGridSettings> = { cellSize: CELL_SIZE.initial };

/** A cell size as a whole number of pixels within the slider's range. */
export function clampCellSize(size: number): number {
  if (!Number.isFinite(size)) return CELL_SIZE.initial;
  return Math.max(CELL_SIZE.min, Math.min(CELL_SIZE.max, Math.round(size)));
}

/** The settings stored earlier, each one that is missing or cannot be read taking its default. */
export function readJobGridSettings(stored: string | null): JobGridSettings {
  let data: unknown = null;
  try {
    data = stored === null ? null : JSON.parse(stored);
  } catch {
    data = null;
  }
  const record = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  return {
    cellSize: typeof record.cellSize === "number" ? clampCellSize(record.cellSize) : DEFAULT_JOB_GRID_SETTINGS.cellSize,
  };
}

export function writeJobGridSettings(settings: JobGridSettings): string {
  return JSON.stringify({ cellSize: settings.cellSize });
}
