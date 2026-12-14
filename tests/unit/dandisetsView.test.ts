// @vitest-environment jsdom
// The Dandisets tab's grid and table against hand-built elements and the mock records: the switch
// between them, the gear and its settings, which the browser keeps between visits, and the order and
// search the two share.
import { throwingStorage } from "@brain-bbqs/test-utils/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readCapsules } from "../../src/lib/capsules";
import {
  DEFAULT_GRID_SETTINGS,
  GRID_FROM,
  LABELLED_TILE,
  TILE_SIZE,
  writeGridSettings,
  type GridSettings,
} from "../../src/lib/dandisetGrid";
import { readCapsuleIssues } from "../../src/lib/issues";
import { MOCK_TAG, mockFiles } from "../../src/lib/mockData";
import { DANDISETS_KEY } from "../../src/lib/settings";
import { recordsFileUrl } from "../../src/lib/sources";
import { describeDandiset } from "../../src/ui/dandisetGrid";
import { dandisetRows, type DandisetRow } from "../../src/ui/dandisets";
import { createDandisetsView, type DandisetsElements } from "../../src/ui/dandisetsView";
import { el } from "../../src/ui/dom";
import { createTooltip } from "../../src/ui/tooltip";

const files = mockFiles();
const read = (url: string): string => files.get(url) ?? "";
const ROWS: DandisetRow[] = dandisetRows(
  readCapsules(read(recordsFileUrl(MOCK_TAG, "capsules.tsv"))),
  readCapsuleIssues(read(recordsFileUrl(MOCK_TAG, "capsule_issues.jsonl"))),
);

function elements(): DandisetsElements {
  const els: DandisetsElements = {
    layout: { grid: el("button"), table: el("button") },
    search: el("input"),
    settingsBtn: el("button"),
    settingsPanel: el("div"),
    tileSettings: el("div"),
    tileSize: el("input"),
    tileSizeValue: el("output"),
    coloring: { severity: el("button"), share: el("button"), status: el("button") },
    order: el("select"),
    direction: { ascending: el("button"), descending: el("button") },
    gridLegend: el("div"),
    grid: el("ul"),
    severityLegend: el("div"),
    tableScroll: el("div"),
    table: el("table"),
    empty: el("p"),
  };
  els.tileSize.type = "range";
  els.tileSize.min = String(TILE_SIZE.min);
  els.tileSize.max = String(TILE_SIZE.max);
  els.tileSize.step = String(TILE_SIZE.step);
  els.tableScroll.append(els.table);
  document.body.append(
    els.layout.grid,
    els.layout.table,
    els.search,
    els.settingsBtn,
    els.settingsPanel,
    els.gridLegend,
    els.grid,
    els.severityLegend,
    els.tableScroll,
    els.empty,
  );
  els.tileSettings.append(els.tileSize, els.tileSizeValue, ...Object.values(els.coloring));
  els.settingsPanel.append(els.tileSettings, els.order, ...Object.values(els.direction));
  return els;
}

const tileIds = (els: DandisetsElements): string[] =>
  [...els.grid.querySelectorAll(".tile-label")].map((label) => label.textContent ?? "");
const tileClasses = (els: DandisetsElements): string[] =>
  [...els.grid.querySelectorAll(".dandiset-tile")].map((tile) => tile.className.replace("dandiset-tile ", ""));
const legend = (els: DandisetsElements): string[] =>
  [...els.gridLegend.querySelectorAll(".legend-item")].map((item) => item.textContent ?? "");
const tableIds = (els: DandisetsElements): string[] =>
  [...els.table.querySelectorAll(".dandiset-link")].map((link) => link.textContent ?? "");
const pressed = (button: HTMLButtonElement): string | null => button.getAttribute("aria-pressed");
const stored = (): unknown => JSON.parse(localStorage.getItem(DANDISETS_KEY) ?? "null");

/**
 * The view over the mock's six Dandisets, with these settings stored first: the grid picked unless a test
 * asks for others, or (with null) nothing stored at all.
 */
function setup(
  stored: GridSettings | null = { ...DEFAULT_GRID_SETTINGS, layout: "grid" },
  rows: readonly DandisetRow[] = ROWS,
) {
  if (stored !== null) localStorage.setItem(DANDISETS_KEY, writeGridSettings(stored));
  const els = elements();
  const tooltipEl = el("div");
  document.body.append(tooltipEl);
  const links = { href: (id: string) => `?dandiset=${id}`, open: vi.fn() };
  const view = createDandisetsView(els, links, createTooltip(tooltipEl), window);
  view.render(rows);
  return { els, links, tooltipEl, view };
}

beforeEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

describe("the grid of Dandisets", () => {
  it("opens on the table for a tag of fewer than 50 Dandisets, on the grid for more, until the switch picks one", () => {
    const { els, view } = setup(null);
    expect(pressed(els.layout.table)).toBe("true");
    expect(els.tableScroll.hidden).toBe(false);
    expect(els.tileSettings.hidden).toBe(true);
    // As many Dandisets as call for the grid: the mock's six, again and again under new IDs.
    const many = Array.from({ length: GRID_FROM }, (_, index) => ({
      ...ROWS[index % ROWS.length],
      capsule: { ...ROWS[index % ROWS.length].capsule, dandisetId: String(990000 + index) },
    }));
    view.render(many);
    expect(pressed(els.layout.grid)).toBe("true");
    expect(els.grid.querySelectorAll(".dandiset-tile").length).toBe(GRID_FROM);
    // Setting the grid up picks no layout; the switch does, and its pick then holds whatever the count.
    els.tileSize.dispatchEvent(new Event("change"));
    expect(stored()).toMatchObject({ layout: null });
    els.layout.table.click();
    expect(stored()).toMatchObject({ layout: "table" });
    view.render(many);
    expect(pressed(els.layout.table)).toBe("true");
  });

  it("opens on the grid once picked: a tile each, by ID, colored by its worst severity, under a legend with counts", () => {
    const { els } = setup();
    expect(pressed(els.layout.grid)).toBe("true");
    expect(pressed(els.layout.table)).toBe("false");
    expect(els.grid.hidden).toBe(false);
    expect(els.tableScroll.hidden).toBe(true);
    expect(els.severityLegend.hidden).toBe(true);
    expect(els.table.children.length).toBe(0);
    expect(tileIds(els)).toEqual(["999001", "999002", "999003", "999004", "999005", "999006"]);
    // 999005 failed, so has no results.
    expect(tileClasses(els)).toEqual([
      "sev-error",
      "sev-error",
      "sev-error",
      "sev-warning",
      "tile-missing",
      "sev-error",
    ]);
    expect(legend(els)).toEqual(["Error4", "Warning1", "No results1"]);
    expect(els.grid.style.getPropertyValue("--tile")).toBe(`${TILE_SIZE.initial}px`);
    expect(els.grid.classList.contains("labelled")).toBe(false);
    expect(els.empty.hidden).toBe(true);
  });

  it("names each tile with its figures, and opens its Dandiset in place on a plain click alone", () => {
    const { els, links, tooltipEl } = setup();
    const [first] = els.grid.querySelectorAll<HTMLAnchorElement>(".dandiset-tile");
    expect(first.getAttribute("href")).toBe("?dandiset=999001");
    expect(first.getAttribute("aria-label")).toBe(
      "Dandiset 999001: 60 Error, 66 Warning, 100.0% of 24 assets with issues, 4 distinct issues, 3.2 GB peak memory",
    );
    first.querySelector(".tile-label")?.dispatchEvent(new MouseEvent("pointerover", { bubbles: true, clientX: 5 }));
    expect(tooltipEl.hidden).toBe(false);
    expect(tooltipEl.querySelector(".tooltip-title")?.textContent).toBe("Dandiset 999001");
    // Neither the status of a capsule with results nor what a click does is spelled out.
    expect(tooltipEl.querySelector(".tooltip-note")).toBe(null);
    expect(tooltipEl.textContent).not.toContain("Successful");

    // A modified click is the browser's, to open a new tab; jsdom, which cannot, is stopped once it is seen.
    const modified = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true });
    let leftToTheBrowser = false;
    const note = (seen: Event) => {
      leftToTheBrowser = !seen.defaultPrevented;
      seen.preventDefault();
    };
    document.addEventListener("click", note);
    first.dispatchEvent(modified);
    document.removeEventListener("click", note);
    expect(leftToTheBrowser).toBe(true);
    expect(links.open).not.toHaveBeenCalled();
    const plain = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    first.querySelector(".tile-label")?.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(true);
    expect(links.open).toHaveBeenCalledWith("999001");
    expect(tooltipEl.hidden).toBe(true);
    // A click between the tiles opens nothing.
    els.grid.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
    expect(links.open).toHaveBeenCalledTimes(1);
  });

  it("says what a Dandiset without results or issues has", () => {
    const failed = ROWS.find((row) => row.capsule.status === "failed") as DandisetRow;
    expect(describeDandiset(failed).rows.map((row) => `${row.value} ${row.label}`)).toEqual([
      "Failed capsule, no results",
      "10.5 GB peak memory",
    ]);
    const clean = {
      capsule: { ...ROWS[0].capsule, severities: { ...ROWS[0].capsule.severities!, error: 0, warning: 0 } },
      distinct: 1,
    };
    expect(describeDandiset(clean).rows.map((row) => `${row.value} ${row.label}`)).toContain("No issues ");
    expect(describeDandiset(clean).rows.map((row) => row.label)).toContain("distinct issue");
  });

  it("searches the grid and its legend's counts, and says when nothing matches", () => {
    const { els, view } = setup();
    els.search.value = "failed";
    els.search.dispatchEvent(new Event("input"));
    expect(tileIds(els)).toEqual(["999005"]);
    expect(legend(els)).toEqual(["No results1"]);
    els.search.value = "000000";
    els.search.dispatchEvent(new Event("input"));
    expect(els.grid.hidden).toBe(true);
    expect(els.gridLegend.hidden).toBe(true);
    expect(els.empty.hidden).toBe(false);
    expect(els.empty.textContent).toBe("No Dandiset matches.");
    view.render([]);
    expect(els.empty.textContent).toBe("No Dandiset has been validated with this capsule tag yet.");
  });
});

describe("the gear", () => {
  it("drops the settings down, and folds them away on a click elsewhere or on Escape", () => {
    const { els } = setup();
    expect(els.settingsPanel.hidden).toBe(true);
    els.settingsBtn.click();
    expect(els.settingsPanel.hidden).toBe(false);
    expect(els.settingsBtn.getAttribute("aria-expanded")).toBe("true");
    // A click on a setting leaves them open.
    els.coloring.share.click();
    expect(els.settingsPanel.hidden).toBe(false);
    els.grid.click();
    expect(els.settingsPanel.hidden).toBe(true);
    expect(els.settingsBtn.getAttribute("aria-expanded")).toBe("false");

    els.settingsBtn.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(els.settingsPanel.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(els.settingsPanel.hidden).toBe(true);
    expect(document.activeElement).toBe(els.settingsBtn);
    els.settingsBtn.click();
    els.settingsBtn.click();
    expect(els.settingsPanel.hidden).toBe(true);
  });

  it.each([
    [
      "share",
      ["heat-4", "heat-4", "heat-4", "heat-0", "tile-missing", "heat-4"],
      ["Over 90%4", "Under 10%1", "No results1"],
    ],
    [
      "status",
      ["tile-clear", "tile-clear", "tile-clear", "tile-clear", "status-failed", "tile-clear"],
      ["Failed1", "Successful5"],
    ],
  ] as const)("colors the tiles by %s, and keeps the choice", (coloring, classes, items) => {
    const { els } = setup();
    els.coloring[coloring].click();
    expect(pressed(els.coloring[coloring])).toBe("true");
    expect(pressed(els.coloring.severity)).toBe("false");
    expect(tileClasses(els)).toEqual(classes);
    expect(legend(els)).toEqual(items);
    expect(stored()).toEqual({ layout: "grid", tileSize: TILE_SIZE.initial, coloring });
  });

  it("sizes the tiles as the slider moves, labels them once they have room, and keeps the size once let go", () => {
    const { els } = setup();
    const tiles = els.grid.querySelectorAll(".dandiset-tile");
    els.tileSize.value = String(LABELLED_TILE);
    els.tileSize.dispatchEvent(new Event("input"));
    expect(els.grid.style.getPropertyValue("--tile")).toBe(`${LABELLED_TILE}px`);
    expect(els.grid.classList.contains("labelled")).toBe(true);
    expect(els.tileSizeValue.textContent).toBe(`${LABELLED_TILE} px`);
    // The same tiles, resized rather than drawn again.
    expect(els.grid.querySelectorAll(".dandiset-tile")[0]).toBe(tiles[0]);
    expect(stored()).toMatchObject({ tileSize: TILE_SIZE.initial });
    els.tileSize.dispatchEvent(new Event("change"));
    expect(stored()).toEqual({ layout: "grid", tileSize: LABELLED_TILE, coloring: "severity" });
  });

  it("orders the tiles as the table's columns do, and turns the order around", () => {
    const { els } = setup();
    expect([...els.order.options].map((option) => option.textContent)).toEqual([
      "Dandiset",
      "Status",
      "Assets",
      "Results by severity",
      "Assets with issues",
      "Distinct issues",
      "Peak memory",
    ]);
    els.order.value = "issues";
    els.order.dispatchEvent(new Event("change"));
    expect(tileIds(els)).toEqual(["999001", "999002", "999003", "999006", "999004", "999005"]);
    expect(pressed(els.direction.descending)).toBe("true");
    els.direction.ascending.click();
    expect(tileIds(els)).toEqual(["999004", "999006", "999003", "999002", "999001", "999005"]);
    expect(pressed(els.direction.ascending)).toBe("true");
    expect(pressed(els.direction.descending)).toBe("false");
    // An order that is not offered falls back to the first.
    els.order.value = "nonsense";
    els.order.dispatchEvent(new Event("change"));
    expect(els.order.value).toBe("dandiset");
    expect(tileIds(els)[0]).toBe("999001");
  });
});

describe("the switch between the grid and the table", () => {
  it("swaps the grid for the table, in the same order, keeping the gear for the order alone, and keeps the choice", () => {
    const { els } = setup();
    els.order.value = "issues";
    els.order.dispatchEvent(new Event("change"));
    els.settingsBtn.click();
    els.layout.table.click();
    expect(pressed(els.layout.table)).toBe("true");
    expect(els.tableScroll.hidden).toBe(false);
    expect(els.severityLegend.hidden).toBe(false);
    expect(els.grid.hidden).toBe(true);
    expect(els.gridLegend.hidden).toBe(true);
    expect(els.grid.children.length).toBe(0);
    // The gear stays, offering only the order, which the table shares; a click on the switch folded it away.
    expect(els.settingsBtn.hidden).toBe(false);
    expect(els.settingsPanel.hidden).toBe(true);
    expect(els.tileSettings.hidden).toBe(true);
    expect(tableIds(els)).toEqual(["999001", "999002", "999003", "999006", "999004", "999005"]);
    els.settingsBtn.click();
    els.direction.ascending.click();
    expect(tableIds(els)).toEqual(["999004", "999006", "999003", "999002", "999001", "999005"]);
    expect(els.settingsPanel.hidden).toBe(false);
    expect(stored()).toEqual({ layout: "table", tileSize: TILE_SIZE.initial, coloring: "severity" });

    // A header of the table orders the grid too.
    const header = [...els.table.querySelectorAll<HTMLButtonElement>(".sort-btn")].find(
      (button) => button.textContent === "Dandiset",
    );
    header?.click();
    expect(els.order.value).toBe("dandiset");
    els.layout.grid.click();
    expect(tileIds(els)).toEqual(["999001", "999002", "999003", "999004", "999005", "999006"]);
    expect(els.tileSettings.hidden).toBe(false);
    expect(els.table.children.length).toBe(0);
  });
});

describe("the settings kept between visits", () => {
  it("opens as they were left", () => {
    const { els } = setup({ layout: "table", tileSize: 56, coloring: "status" });
    expect(pressed(els.layout.table)).toBe("true");
    expect(tableIds(els).length).toBe(6);
    expect(els.tileSize.value).toBe("56");
    expect(els.tileSizeValue.textContent).toBe("56 px");
    expect(pressed(els.coloring.status)).toBe("true");
    els.layout.grid.click();
    expect(els.grid.classList.contains("labelled")).toBe(true);
    expect(tileClasses(els)[4]).toBe("status-failed");
  });

  describe("where the browser refuses its storage", () => {
    let restore: () => void;
    beforeEach(() => {
      restore = throwingStorage();
    });
    afterEach(() => restore());

    it("opens on the defaults, and keeps the settings for the visit alone", () => {
      const { els } = setup(null);
      expect(pressed(els.layout.table)).toBe("true");
      els.layout.grid.click();
      expect(pressed(els.layout.grid)).toBe("true");
      expect(els.tableScroll.hidden).toBe(true);
      els.tileSize.dispatchEvent(new Event("change"));
    });
  });
});

describe("the tab's state, as its URL holds it", () => {
  /** The view over the mock's six Dandisets, with nothing stored but `stored`, telling `onChange` of each change. */
  function withChanges(stored: GridSettings | null = null) {
    if (stored !== null) localStorage.setItem(DANDISETS_KEY, writeGridSettings(stored));
    const els = elements();
    const onChange = vi.fn();
    const links = { href: (id: string) => `?dandiset=${id}`, open: vi.fn() };
    const view = createDandisetsView(els, links, createTooltip(el("div")), window, onChange);
    view.render(ROWS);
    return { els, onChange, view };
  }

  it("starts as the browser kept it, sorted by Dandiset and searching for nothing", () => {
    const kept = { layout: "grid", tileSize: 48, coloring: "status" } as const;
    const { view } = withChanges(kept);
    expect(view.kept).toEqual(kept);
    expect(view.state).toEqual({ ...kept, sort: { key: "dandiset", descending: false }, query: "" });
  });

  it("sets up as a URL says, keeping none of it, and tells of nothing", () => {
    const { els, onChange, view } = withChanges();
    view.set({
      layout: "grid",
      tileSize: 48,
      coloring: "share",
      sort: { key: "assets", descending: true },
      query: "99900",
    });
    expect(pressed(els.layout.grid)).toBe("true");
    expect(pressed(els.coloring.share)).toBe("true");
    expect(pressed(els.direction.descending)).toBe("true");
    expect(els.order.value).toBe("assets");
    expect(els.search.value).toBe("99900");
    expect(els.tileSize.value).toBe("48");
    expect(els.grid.classList.contains("labelled")).toBe(true);
    expect(tileIds(els)).toEqual(["999005", "999004", "999001", "999002", "999003", "999006"]);
    expect(tileClasses(els)).toEqual(["tile-missing", "heat-0", "heat-4", "heat-4", "heat-4", "heat-4"]);
    expect(onChange).not.toHaveBeenCalled();
    expect(localStorage.getItem(DANDISETS_KEY)).toBe(null);
    expect(view.kept).toEqual(DEFAULT_GRID_SETTINGS);
  });

  it("leaves a search as typed where the URL has it without spaces at its ends, and draws nothing anew for the same state", () => {
    const { els, view } = withChanges();
    els.search.value = "failed ";
    els.search.dispatchEvent(new Event("input"));
    const grid = els.table.firstElementChild;
    view.set({ ...view.state, query: "failed" });
    expect(els.search.value).toBe("failed ");
    expect(els.table.firstElementChild).toBe(grid);
    view.set({ ...view.state, query: "" });
    expect(tableIds(els).length).toBe(6);
  });

  it("tells of each change a person makes, typing or not, and keeps only the setting changed", () => {
    const { els, onChange, view } = withChanges();
    view.set({ ...view.state, tileSize: 64, coloring: "status" });
    els.layout.grid.click();
    expect(onChange).toHaveBeenLastCalledWith(false);
    // Not the size or coloring a link set, which this browser never picked.
    expect(stored()).toEqual({ ...DEFAULT_GRID_SETTINGS, layout: "grid" });
    els.search.value = "999";
    els.search.dispatchEvent(new Event("input"));
    expect(onChange).toHaveBeenLastCalledWith(true);
    els.order.value = "memory";
    els.order.dispatchEvent(new Event("change"));
    expect(view.state.sort).toEqual({ key: "memory", descending: true });
    els.direction.ascending.click();
    expect(view.state.sort).toEqual({ key: "memory", descending: false });
    els.tileSize.value = "32";
    els.tileSize.dispatchEvent(new Event("input"));
    els.tileSize.dispatchEvent(new Event("change"));
    expect(stored()).toEqual({ ...DEFAULT_GRID_SETTINGS, layout: "grid", tileSize: 32 });
    expect(view.state).toMatchObject({ layout: "grid", tileSize: 32, coloring: "status", query: "999" });
    expect(onChange.mock.calls).toEqual([[false], [true], [false], [false], [false]]);
  });
});
