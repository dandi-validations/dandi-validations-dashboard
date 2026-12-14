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
    sortList: el("ul"),
    noSort: el("button"),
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
  els.settingsPanel.append(els.tileSettings, els.sortList, els.noSort);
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
/** A column's button in the gear's sort menu, read past the number of its place in the order. */
const sortField = (els: DandisetsElements, label: string): HTMLButtonElement =>
  [...els.sortList.querySelectorAll<HTMLButtonElement>(".sort-field")].find(
    (button) => button.textContent.replace(/^\d+/, "") === label,
  )!;
/** The button beside a sorted column that turns it around. */
const sortDirection = (els: DandisetsElements, label: string): HTMLButtonElement =>
  sortField(els, label).parentElement!.querySelector<HTMLButtonElement>(".sort-direction")!;
/** The sorted columns of the sort menu, in its order, with their places and directions. */
const sortMenu = (els: DandisetsElements): string[] =>
  [...els.sortList.querySelectorAll(".sort-item")]
    .filter((item) => item.querySelector(".sort-field")?.getAttribute("aria-pressed") === "true")
    .map((item) => [...item.querySelectorAll("button")].map((button) => button.textContent).join(" "))
    .sort();
const header = (els: DandisetsElements, label: string): HTMLButtonElement =>
  [...els.table.querySelectorAll<HTMLButtonElement>(".sort-btn")].find((button) =>
    button.textContent.startsWith(label),
  )!;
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

  it("sorts the tiles from the gear's sort menu, by the table's columns", () => {
    const { els } = setup();
    expect([...els.sortList.querySelectorAll(".sort-field")].map((button) => button.textContent)).toEqual([
      "1Dandiset",
      "Status",
      "Assets",
      "Results by severity",
      "Assets with issues",
      "Distinct issues",
      "Peak memory",
    ]);
    expect(sortMenu(els)).toEqual(["1Dandiset ↑ Ascending"]);
    // A sorted column's click drops it, and another's sorts by it, in its first direction.
    sortField(els, "Dandiset").click();
    expect(sortMenu(els)).toEqual([]);
    expect(sortDirection(els, "Dandiset").hidden).toBe(true);
    sortField(els, "Results by severity").click();
    expect(tileIds(els)).toEqual(["999001", "999002", "999003", "999006", "999004", "999005"]);
    expect(sortMenu(els)).toEqual(["1Results by severity ↓ Descending"]);
    sortDirection(els, "Results by severity").click();
    expect(tileIds(els)).toEqual(["999004", "999006", "999003", "999002", "999001", "999005"]);
    expect(sortDirection(els, "Results by severity").getAttribute("aria-label")).toBe("Results by severity ascending");
    // "No sorting" leaves the Dandisets in the order of their IDs.
    els.noSort.click();
    expect(sortMenu(els)).toEqual([]);
    expect(tileIds(els)).toEqual(["999001", "999002", "999003", "999004", "999005", "999006"]);
  });
});

describe("the switch between the grid and the table", () => {
  it("swaps the grid for the table, in the same order, keeping the gear for the sort alone, and keeps the choice", () => {
    const { els } = setup();
    sortField(els, "Dandiset").click();
    sortField(els, "Results by severity").click();
    els.settingsBtn.click();
    els.layout.table.click();
    expect(pressed(els.layout.table)).toBe("true");
    expect(els.tableScroll.hidden).toBe(false);
    expect(els.severityLegend.hidden).toBe(false);
    expect(els.grid.hidden).toBe(true);
    expect(els.gridLegend.hidden).toBe(true);
    expect(els.grid.children.length).toBe(0);
    // The gear stays, offering only the sort, which the table shares; a click on the switch folded it away.
    expect(els.settingsBtn.hidden).toBe(false);
    expect(els.settingsPanel.hidden).toBe(true);
    expect(els.tileSettings.hidden).toBe(true);
    expect(tableIds(els)).toEqual(["999001", "999002", "999003", "999006", "999004", "999005"]);
    els.settingsBtn.click();
    sortDirection(els, "Results by severity").click();
    expect(tableIds(els)).toEqual(["999004", "999006", "999003", "999002", "999001", "999005"]);
    expect(els.settingsPanel.hidden).toBe(false);
    expect(stored()).toEqual({ layout: "table", tileSize: TILE_SIZE.initial, coloring: "severity" });

    // A header of the table sorts the grid too.
    header(els, "Dandiset").click();
    expect(sortMenu(els)).toEqual(["1Dandiset ↑ Ascending"]);
    els.layout.grid.click();
    expect(tileIds(els)).toEqual(["999001", "999002", "999003", "999004", "999005", "999006"]);
    expect(els.tileSettings.hidden).toBe(false);
    expect(els.table.children.length).toBe(0);
  });
});

describe("sorting by several columns", () => {
  const marks = (els: DandisetsElements): string[] =>
    [...els.table.querySelectorAll("thead th")].map(
      (th) =>
        `${th.getAttribute("aria-sort")}:${th.querySelector(".sort-arrow")?.textContent ?? ""}${th.querySelector(".sort-rank")?.textContent ?? ""}`,
    );

  it("sorts by each column clicked in the menu after the last, numbered in the headers, and drops one clicked again", () => {
    const { els } = setup({ layout: "table", tileSize: TILE_SIZE.initial, coloring: "severity" });
    els.noSort.click();
    expect(marks(els).every((mark) => mark === "none:")).toBe(true);
    const status = sortField(els, "Status");
    status.click();
    // The menu's buttons stay the same ones, so the focus stays where it was.
    expect(sortField(els, "Status")).toBe(status);
    sortField(els, "Assets").click();
    expect(sortMenu(els)).toEqual(["1Status ↑ Ascending", "2Assets ↓ Descending"]);
    expect(tableIds(els)).toEqual(["999004", "999001", "999002", "999003", "999006", "999005"]);
    // aria-sort names the leading column alone; the headers show each one's place in the order.
    expect(marks(els)).toEqual(["none:", "ascending:↑1", "none:↓2", "none:", "none:", "none:", "none:"]);
    expect([...els.table.querySelectorAll("th.sorted")].map((th) => th.textContent)).toEqual(["Status↑1", "Assets↓2"]);
    // A stacked row's labels name the columns without their marks.
    expect(els.table.querySelector<HTMLElement>("tbody td:nth-child(3)")?.dataset.label).toBe("Assets");

    // Turning the first column around keeps the second, from the menu or from a header.
    sortDirection(els, "Status").click();
    expect(tableIds(els)).toEqual(["999005", "999004", "999001", "999002", "999003", "999006"]);
    header(els, "Assets").click();
    expect(marks(els)).toEqual(["none:", "descending:↓1", "none:↑2", "none:", "none:", "none:", "none:"]);
    expect(tableIds(els)).toEqual(["999005", "999006", "999003", "999002", "999001", "999004"]);
    sortField(els, "Assets").click();
    expect(marks(els)).toEqual(["none:", "descending:↓", "none:", "none:", "none:", "none:", "none:"]);
    expect(tableIds(els)).toEqual(["999005", "999001", "999002", "999003", "999004", "999006"]);

    // The grid takes the same order, and a header not sorted on sorts by its column alone.
    sortField(els, "Peak memory").click();
    els.layout.grid.click();
    expect(tileIds(els)).toEqual(["999005", "999001", "999003", "999006", "999002", "999004"]);
    els.layout.table.click();
    header(els, "Dandiset").click();
    expect(marks(els)[0]).toBe("ascending:↑");
    expect(els.table.querySelectorAll(".sort-rank").length).toBe(0);
    expect(sortMenu(els)).toEqual(["1Dandiset ↑ Ascending"]);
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
