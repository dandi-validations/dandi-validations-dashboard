// @vitest-environment jsdom
// Boots on `?test&mock_data` and drives the Dandisets tab's grid as the app wires it: the table the mock's
// six Dandisets open on and the grid picked over it, each tile following its Dandiset in place, and the
// switch to the table and back, which the page keeps as the tag changes. The grid's own settings are
// tested against hand-built elements in dandisetsView.test.ts.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_OLDER_TAG } from "../../src/lib/mockData";
import { DANDISETS_KEY } from "../../src/lib/settings";
import { bootMain, el, stubScrolling } from "./helpers/mainHarness";

const tiles = (): HTMLAnchorElement[] => [
  ...el("dandisets-grid").querySelectorAll<HTMLAnchorElement>(".dandiset-tile"),
];

function go(search: string): void {
  window.history.pushState(null, "", search);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

beforeAll(async () => {
  await bootMain({ url: "?test&mock_data", beforeImport: stubScrolling });
  await vi.waitFor(() => expect(el("dashboard").hidden).toBe(false));
});

describe("the Dandisets as a grid", () => {
  it("opens on the table for the mock tag's six Dandisets, and on a tile each once the grid is picked", () => {
    expect(el("layout-table-btn").getAttribute("aria-pressed")).toBe("true");
    expect(el("dandisets-table").querySelectorAll("tbody tr").length).toBe(6);
    el("layout-grid-btn").click();
    expect(el("layout-grid-btn").getAttribute("aria-pressed")).toBe("true");
    expect(tiles().map((tile) => tile.textContent)).toEqual([
      "999001",
      "999002",
      "999003",
      "999004",
      "999005",
      "999006",
    ]);
    expect(el("grid-legend").textContent).toBe("Error4Warning1No results1");
    expect(el("dandisets-table-scroll").hidden).toBe(true);
    expect(el("severity-legend").hidden).toBe(true);
    expect(el("grid-settings-btn").hidden).toBe(false);
    expect(el("grid-settings-panel").hidden).toBe(true);
    expect(el("grid-sort-list").querySelectorAll(".sort-field").length).toBe(7);
  });

  it("follows a tile to its Dandiset in place, and Back returns to the grid", async () => {
    const [, second] = tiles();
    expect(new URL(second.href).searchParams.get("dandiset")).toBe("999002");
    second.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    expect(new URLSearchParams(window.location.search).get("dandiset")).toBe("999002");
    expect(el("dandiset-view").hidden).toBe(false);
    expect(document.title).toBe("Dandiset 999002 · DANDI Validations");

    el("back-link").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el("overview-view").hidden).toBe(false));
    expect(tiles().length).toBe(6);
  });

  it("swaps to the table and back, keeping the choice across another tag", async () => {
    el("layout-table-btn").click();
    expect(el("dandisets-table").querySelectorAll("tbody tr").length).toBe(6);
    expect(el("dandisets-grid").hidden).toBe(true);
    expect(el("grid-settings-btn").hidden).toBe(false);
    expect(el("tile-settings").hidden).toBe(true);
    expect(JSON.parse(localStorage.getItem(DANDISETS_KEY) ?? "{}")).toMatchObject({ layout: "table" });

    go(`?test&mock_data&tag=${MOCK_OLDER_TAG}`);
    await vi.waitFor(() => expect(el("dandisets-table").querySelectorAll("tbody tr").length).toBe(2));
    el("layout-grid-btn").click();
    expect(tiles().length).toBe(2);
    expect(el("dandisets-table").children.length).toBe(0);
  });
});
