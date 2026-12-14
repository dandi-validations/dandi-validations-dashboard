import { describe, expect, it } from "vitest";
import { readCapsules, type Capsule } from "../../src/lib/capsules";
import {
  CLEAR_CLASS,
  COLORINGS,
  COLORING_LABELS,
  DEFAULT_GRID_SETTINGS,
  GRID_FROM,
  MISSING_CLASS,
  TILE_SIZE,
  categoriesOf,
  categoryOf,
  clampTileSize,
  countCategories,
  layoutFor,
  readGridSettings,
  writeGridSettings,
} from "../../src/lib/dandisetGrid";
import { emptySeverityCounts, type SeverityCounts } from "../../src/lib/severity";
import { fixture } from "./helpers/fixtures";

const [real] = readCapsules(fixture("capsules.tsv"));

function capsule(overrides: Partial<Capsule> = {}): Capsule {
  return { ...real, ...overrides };
}

function counts(values: Partial<SeverityCounts>): SeverityCounts {
  return { ...emptySeverityCounts(), ...values };
}

describe("categoryOf by worst severity", () => {
  it.each([
    [{ error: 1, hint: 4 }, "sev-error", "Error"],
    [{ error: 2, warning: 9 }, "sev-error", "Error"],
    [{ warning: 1, hint: 3 }, "sev-warning", "Warning"],
    [{ hint: 1, info: 30 }, "sev-hint", "Hint"],
    [{ info: 30 }, CLEAR_CLASS, "No issues"],
  ])("draws %j as %s", (severities, cls, label) => {
    expect(categoryOf(capsule({ severities: counts(severities) }), "severity")).toEqual({ cls, label });
  });

  it("draws a capsule without results as hatched", () => {
    expect(categoryOf(capsule({ status: "failed", severities: null }), "severity")).toEqual({
      cls: MISSING_CLASS,
      label: "No results",
    });
  });
});

describe("categoryOf by the share of assets with issues", () => {
  it.each([
    [87, 87, "heat-4", "Over 90%"],
    [87, 50, "heat-3", "50–90%"],
    [100, 30, "heat-2", "25–50%"],
    [100, 20, "heat-1", "10–25%"],
    [100, 1, "heat-0", "Under 10%"],
    [100, 0, CLEAR_CLASS, "None"],
    [100, null, CLEAR_CLASS, "None"],
    [null, 3, MISSING_CLASS, "No results"],
    [0, 0, MISSING_CLASS, "No results"],
  ])("draws %d streamed with %j with issues as %s", (filesStreamed, filesWithIssues, cls, label) => {
    expect(categoryOf(capsule({ filesStreamed, filesWithIssues }), "share")).toEqual({ cls, label });
  });
});

describe("categoryOf by status", () => {
  it.each([
    ["successful", CLEAR_CLASS, "Successful"],
    ["failed", "status-failed", "Failed"],
    ["stalled", "status-stalled", "Stalled"],
    ["pending", "status-pending", "Pending"],
    ["unknown", "status-unknown", "Unknown"],
  ] as const)("draws a %s capsule as %s", (status, cls, label) => {
    expect(categoryOf(capsule({ status }), "status")).toEqual({ cls, label });
  });
});

describe("categoriesOf", () => {
  it.each(COLORINGS)("names every category %s can draw a tile in, each once", (coloring) => {
    const labels = categoriesOf(coloring).map((category) => category.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(COLORING_LABELS[coloring]).not.toBe("");
  });

  it("puts what most needs a look first, and the quiet tiles last", () => {
    expect(categoriesOf("severity").map((category) => category.label)).toEqual([
      "Error",
      "Warning",
      "Hint",
      "No issues",
      "No results",
    ]);
    expect(categoriesOf("share")[0].label).toBe("Over 90%");
    expect(categoriesOf("status").map((category) => category.label)).toEqual([
      "Failed",
      "Stalled",
      "Pending",
      "Unknown",
      "Successful",
    ]);
  });
});

describe("countCategories", () => {
  it("counts the Dandisets in each category, in legend order, leaving out the empty ones", () => {
    const capsules = readCapsules(fixture("capsules.tsv"));
    expect(countCategories(capsules, "severity").map(({ category, count }) => [category.label, count])).toEqual([
      ["Error", 2],
      ["No results", 1],
    ]);
    expect(countCategories(capsules, "status").map(({ category, count }) => [category.label, count])).toEqual([
      ["Failed", 1],
      ["Successful", 2],
    ]);
    expect(countCategories([], "share")).toEqual([]);
  });
});

describe("the grid's settings", () => {
  it.each([
    [20, 20],
    [21, 20],
    [23, 24],
    [2, TILE_SIZE.min],
    [500, TILE_SIZE.max],
    [Number.NaN, TILE_SIZE.initial],
  ])("puts a tile size of %d on the slider's steps, at %d", (size, clamped) => {
    expect(clampTileSize(size)).toBe(clamped);
  });

  it.each([
    [null, 0, "table"],
    [null, GRID_FROM - 1, "table"],
    [null, GRID_FROM, "grid"],
    [null, 713, "grid"],
    ["grid", 6, "grid"],
    ["table", 713, "table"],
  ] as const)("shows a layout picked as %j for %d Dandisets as the %s", (picked, count, shown) => {
    expect(layoutFor(picked, count)).toBe(shown);
  });

  it("reads back what it wrote, a layout not yet picked included", () => {
    expect(readGridSettings(writeGridSettings(DEFAULT_GRID_SETTINGS))).toEqual(DEFAULT_GRID_SETTINGS);
  });

  it("reads back what it wrote", () => {
    const settings = { layout: "table", tileSize: 48, coloring: "status" } as const;
    expect(readGridSettings(writeGridSettings(settings))).toEqual(settings);
  });

  it.each([null, "", "not json", "[]", "null", "42"])("falls back to the defaults for %j", (stored) => {
    expect(readGridSettings(stored)).toEqual(DEFAULT_GRID_SETTINGS);
  });

  it("keeps each setting it can read, and defaults the rest", () => {
    expect(readGridSettings(JSON.stringify({ layout: "list", tileSize: 33, coloring: "share", extra: 1 }))).toEqual({
      layout: null,
      tileSize: 32,
      coloring: "share",
    });
    expect(readGridSettings(JSON.stringify({ tileSize: "big" })).tileSize).toBe(TILE_SIZE.initial);
  });
});
