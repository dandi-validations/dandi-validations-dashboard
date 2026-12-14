// The Dandisets of a capsule tag as a grid of tiles, one each, for when they are too many to read down
// a table: what each tile is colored by, and how the grid is set up, and the order it shares with the
// table. A Dandiset with nothing to flag is green, and one without results a hatched tile.
import type { Capsule } from "./capsules";
import { SHARE_BINS, SHARE_BIN_LABELS, shareBin } from "./matrix";
import { errorCount } from "./severity";
import { statusLabel, type CapsuleStatus } from "./status";

/** How the Dandisets are shown: a grid of tiles, or the table of their figures. */
export const LAYOUTS = ["grid", "table"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** What a tile's color says: its worst severity, its share of assets with issues, or its capsule's status. */
export const COLORINGS = ["severity", "share", "status"] as const;
export type Coloring = (typeof COLORINGS)[number];

/** What the Dandisets can be ordered by, in either layout: the table's columns. */
export const SORT_KEYS = ["dandiset", "status", "assets", "issues", "files", "distinct", "memory"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface Sort {
  key: SortKey;
  descending: boolean;
}

/** The order the Dandisets open in: by identifier. */
export const DEFAULT_SORT: Readonly<Sort> = { key: "dandiset", descending: false };

export const COLORING_LABELS: Readonly<Record<Coloring, string>> = {
  severity: "Worst severity",
  share: "Assets with issues",
  status: "Status",
};

export interface TileCategory {
  /** The class that colors it. */
  cls: string;
  label: string;
}

/** The class of a tile with nothing to flag (green), and of one with no results to color it by (hatched). */
export const CLEAR_CLASS = "tile-clear";
export const MISSING_CLASS = "tile-missing";

const NO_RESULTS: TileCategory = { cls: MISSING_CLASS, label: "No results" };

const SEVERITY_CATEGORIES: readonly TileCategory[] = [
  { cls: "sev-error", label: "Error" },
  { cls: "sev-warning", label: "Warning" },
  { cls: "sev-hint", label: "Hint" },
  { cls: CLEAR_CLASS, label: "No issues" },
  NO_RESULTS,
];

/** The shades of the issue grid, the darkest (the largest share) first. */
const SHARE_SHADES: readonly TileCategory[] = SHARE_BIN_LABELS.map((label, bin) => ({
  cls: `heat-${bin}`,
  label,
})).reverse();
const NO_SHARE: TileCategory = { cls: CLEAR_CLASS, label: "None" };
const SHARE_CATEGORIES: readonly TileCategory[] = [...SHARE_SHADES, NO_SHARE, NO_RESULTS];

// Successful is green, as the table's status draws it, and listed last, after the capsules that did not complete.
const STATUS_CATEGORY: Readonly<Record<CapsuleStatus, TileCategory>> = {
  failed: { cls: "status-failed", label: statusLabel("failed") },
  stalled: { cls: "status-stalled", label: statusLabel("stalled") },
  pending: { cls: "status-pending", label: statusLabel("pending") },
  unknown: { cls: "status-unknown", label: statusLabel("unknown") },
  successful: { cls: CLEAR_CLASS, label: statusLabel("successful") },
};
const STATUS_CATEGORIES: readonly TileCategory[] = Object.values(STATUS_CATEGORY);

/** Every category of a coloring, in the order its legend names them: what most needs a look first. */
export function categoriesOf(coloring: Coloring): readonly TileCategory[] {
  if (coloring === "severity") return SEVERITY_CATEGORIES;
  if (coloring === "share") return SHARE_CATEGORIES;
  return STATUS_CATEGORIES;
}

function severityCategory(capsule: Capsule): TileCategory {
  const counts = capsule.severities;
  if (counts === null) return NO_RESULTS;
  const [error, warning, hint, clear] = SEVERITY_CATEGORIES;
  if (errorCount(counts) > 0) return error;
  if (counts.warning > 0) return warning;
  return counts.hint > 0 ? hint : clear;
}

function shareCategory(capsule: Capsule): TileCategory {
  if (!capsule.filesStreamed) return NO_RESULTS;
  const share = (capsule.filesWithIssues ?? 0) / capsule.filesStreamed;
  return share > 0 ? SHARE_SHADES[SHARE_BINS.length - 1 - shareBin(share)] : NO_SHARE;
}

/** The category a Dandiset's tile is drawn in. */
export function categoryOf(capsule: Capsule, coloring: Coloring): TileCategory {
  if (coloring === "severity") return severityCategory(capsule);
  if (coloring === "share") return shareCategory(capsule);
  return STATUS_CATEGORY[capsule.status];
}

/** How many Dandisets each category of a coloring holds, in legend order, leaving out those it has none of. */
export function countCategories(
  capsules: readonly Capsule[],
  coloring: Coloring,
): { category: TileCategory; count: number }[] {
  const counts = new Map<TileCategory, number>();
  for (const capsule of capsules) {
    const category = categoryOf(capsule, coloring);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return categoriesOf(coloring).flatMap((category) => {
    const count = counts.get(category) ?? 0;
    return count > 0 ? [{ category, count }] : [];
  });
}

// ---------------------------------------------------------------------------------------------
// Settings, kept in the browser between visits
// ---------------------------------------------------------------------------------------------

/** The tiles' sizes in pixels: from the smallest that can still be pointed at, to room for a label. */
export const TILE_SIZE = { min: 8, max: 72, step: 4, initial: 20 } as const;
/** The smallest tile that has room for its Dandiset's ID. */
export const LABELLED_TILE = 48;

/**
 * The fewest Dandisets a tag shows as a grid until the switch picks a layout: fewer read more easily down
 * a table, and the grid is for the hundreds.
 */
export const GRID_FROM = 50;

export interface GridSettings {
  /** The layout the switch picked, or null until it is used, for the tag's count to pick. */
  layout: Layout | null;
  tileSize: number;
  coloring: Coloring;
}

export const DEFAULT_GRID_SETTINGS: Readonly<GridSettings> = {
  layout: null,
  tileSize: TILE_SIZE.initial,
  coloring: "severity",
};

/** The layout shown: the one picked, or else the table for fewer than GRID_FROM Dandisets and the grid for more. */
export function layoutFor(picked: Layout | null, count: number): Layout {
  return picked ?? (count < GRID_FROM ? "table" : "grid");
}

/** A tile size on the slider's steps and within its range. */
export function clampTileSize(size: number): number {
  if (!Number.isFinite(size)) return TILE_SIZE.initial;
  const stepped = TILE_SIZE.min + Math.round((size - TILE_SIZE.min) / TILE_SIZE.step) * TILE_SIZE.step;
  return Math.max(TILE_SIZE.min, Math.min(TILE_SIZE.max, stepped));
}

function oneOf<T extends string, F extends T | null>(values: readonly T[], value: unknown, fallback: F): T | F {
  return (values as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

/** The settings stored earlier, each one that is missing or cannot be read taking its default. */
export function readGridSettings(stored: string | null): GridSettings {
  let data: unknown = null;
  try {
    data = stored === null ? null : JSON.parse(stored);
  } catch {
    data = null;
  }
  const record = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  return {
    layout: oneOf(LAYOUTS, record.layout, DEFAULT_GRID_SETTINGS.layout),
    tileSize: typeof record.tileSize === "number" ? clampTileSize(record.tileSize) : DEFAULT_GRID_SETTINGS.tileSize,
    coloring: oneOf(COLORINGS, record.coloring, DEFAULT_GRID_SETTINGS.coloring),
  };
}

export function writeGridSettings(settings: GridSettings): string {
  return JSON.stringify({ layout: settings.layout, tileSize: settings.tileSize, coloring: settings.coloring });
}
