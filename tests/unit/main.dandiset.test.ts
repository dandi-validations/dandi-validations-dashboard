// @vitest-environment jsdom
// Boots on one mock Dandiset (`?test&mock_data&dandiset=999001`) and drives its split view: the bar
// of what the run was and found, the issues to pick from and the one picked in the pane beside
// them, with its IDs, messages and assets; the arrow keys, the filters, the same by asset, an item
// picked by the URL, an issue shown alone, and the Dandisets whose results are not public, that
// failed, or that the tag never validated.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_TAG } from "../../src/lib/mockData";
import { bootMain, clickText, el, stubScrolling } from "./helpers/mainHarness";

const texts = (root: ParentNode, selector: string): string[] =>
  [...root.querySelectorAll(selector)].map((node) => node.textContent?.trim() ?? "");

function go(search: string): void {
  window.history.pushState(null, "", search);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

const items = (): HTMLButtonElement[] => [...el("dandiset-issues").querySelectorAll<HTMLButtonElement>(".pick-btn")];
const names = (): string[] => texts(el("dandiset-issues"), ".pick-name");
const pane = (): HTMLElement => el("dandiset-detail");
/** The item the pane shows, as the list marks it. */
const picked = (): string | undefined =>
  el("dandiset-issues").querySelector('[aria-current="true"] .pick-name')?.textContent ?? undefined;
const assetRows = (): NodeListOf<HTMLTableRowElement> => pane().querySelectorAll(".asset-table tbody tr");
/** What the URL has picked. */
const open = (): string[] => new URLSearchParams(window.location.search).getAll("open");

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input"));
}

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

const AGE = "NWBI.check_subject_age";
const MISSING = "pynwb.VectorIndex/description: argument missing";
const RESOLUTION = "NWBI.check_units_resolution_is_set";
const LOCATION = "NWBI.check_electrodes_location_allen_ccf";

beforeAll(async () => {
  await bootMain({
    url: "?test&mock_data&dandiset=999001",
    beforeImport: stubScrolling,
  });
  await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
});

describe("one Dandiset", () => {
  it("shows the capsule in a bar: the run, what it found, and where else to see it", () => {
    expect(el("dandiset-view").hidden).toBe(false);
    expect(el("overview-view").hidden).toBe(true);
    expect(el("dandiset-title").textContent).toBe("Dandiset 999001");
    expect(el("dandiset-status").textContent).toBe("Successful");
    expect(texts(el("dandiset-meta"), "li")).toEqual([
      "Version draft",
      "Validated Jan 2, 2000",
      "Ran 20 min 42 s",
      "Peak memory 3.2 GB",
    ]);
    expect(el("dandiset-meta").querySelector<HTMLElement>("li:nth-child(2)")?.title).toMatch(/^Jan 2, 2000, .* UTC$/);
    expect(texts(el("dandiset-stats"), ".dandiset-stat-value")).toEqual(["60", "66", "0", "24 of 24"]);
    expect(texts(el("dandiset-stats"), ".dandiset-stat-label")).toEqual([
      "errors",
      "warnings",
      "hints",
      "assets with issues",
    ]);
    expect(el("dandiset-stats").querySelector<HTMLElement>("li:last-child .dandiset-stat")?.title).toBe(
      "100.0% of the assets",
    );
    const links = [...el("dandiset-links").querySelectorAll("a")];
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual([
      "On the DANDI Archive",
      "On Neurosift",
      "Capsule on GitHub",
      "validation.jsonl",
    ]);
    expect(links.map((link) => link.title)).toEqual(links.map((link) => link.getAttribute("aria-label")));
    expect(el("dandiset-note").hidden).toBe(true);
    // Back to the Dandisets of the tag the Dandiset is of, as they were left.
    expect(el("back-link").getAttribute("href")).toBe(`/?test&mock_data&tag=${MOCK_TAG}`);
  });

  it("lists the issues of the full results, and opens the first in the pane without picking it in the URL", () => {
    expect(el("results-status").textContent).toBe("");
    expect(el("dandiset-count").textContent).toBe("4 issues · 126 results");
    expect(el("dandiset-count").title).toBe("24 info results not shown");
    expect(names()).toEqual([AGE, MISSING, RESOLUTION, LOCATION]);
    expect(items()[1].querySelector(".pick-meta")?.textContent).toBe("Error · 36 results · 18 of 24 assets");
    expect(picked()).toBe(AGE);
    expect(pane().hidden).toBe(false);
    expect(pane().parentElement).toBe(el("dandiset-issues-card"));
    expect(pane().querySelector(".detail-name")?.textContent).toBe(AGE);
    expect(open()).toEqual([]);
  });

  it("picks an issue into the pane, with its IDs, messages and assets, and names it in the URL in place", () => {
    const visits = window.history.length;
    items()[1].click();
    expect(picked()).toBe(MISSING);
    expect(open()).toEqual([MISSING]);
    expect(window.history.length).toBe(visits);
    expect(items()[1].hasAttribute("aria-expanded")).toBe(false);

    expect(pane().querySelector(".detail-title .sev-tag")?.textContent).toBe("Error");
    expect(texts(pane(), ".detail-tag")).toEqual(["validatorpynwb", "standardNWB"]);
    expect(texts(pane(), ".detail-stat-value")).toEqual(["36", "2"]);
    expect(texts(pane(), ".detail-stat-label")).toEqual(["results", "IDs"]);
    expect(pane().querySelector(".meter-figure")?.textContent).toBe("18 of 24 assets");
    expect(texts(pane(), "h4")).toEqual(["IDs (2)", "Message", "Assets (18)"]);
    expect(texts(pane(), ".id-list .message-count")).toEqual(["× 18", "× 18"]);

    expect(texts(pane(), ".asset-table th")).toEqual(["Asset", "Objects", "Neurosift"]);
    expect(assetRows().length).toBe(18);
    expect(pane().querySelector(".file-path")?.textContent).toBe("sub-01/sub-01_ses-01_ecephys.nwb");
    expect(pane().querySelector(".asset-object")?.textContent).toBe("units/spike_times_index");
    expect(pane().querySelector(".asset-rest")?.textContent).toBe("+1");
    expect(pane().querySelector<HTMLElement>(".asset-objects")?.title).toBe(
      "units/spike_times_index\nunits/electrodes_index",
    );
    const links = [...pane().querySelectorAll<HTMLAnchorElement>(".asset-link-col a")];
    expect(links.map((link) => link.textContent)).toEqual(Array<string>(18).fill("Open"));
    expect(links[0].getAttribute("aria-label")).toBe("Open asset on Neurosift");
    expect(links[0].href).toContain(
      "https://neurosift.app/nwb?url=https%3A%2F%2Fdandiarchive.s3.amazonaws.com%2Fblobs%2F",
    );

    items()[3].click();
    expect(texts(pane(), "h4")).toEqual(["Messages (4)", "Assets (12)"]);
    expect(pane().querySelector(".message .message-count")?.textContent).toBe("× 12");
    expect(texts(pane(), ".detail-tag")).toEqual(["validatornwbinspector", "standardNWB"]);
  });

  it("cuts a long list of assets short, shows the rest on request, and filters them as typed", () => {
    items()[0].click();
    expect(texts(pane(), ".asset-table th")).toEqual(["Asset", "Neurosift"]);
    expect(assetRows().length).toBe(20);
    clickText(pane(), "button", "Show all 24 assets");
    expect(assetRows().length).toBe(24);
    expect(pane().querySelector(".asset-more")?.childElementCount).toBe(0);

    const filter = pane().querySelector<HTMLInputElement>(".asset-filter")!;
    expect(filter.placeholder).toBe("Filter the 24 assets");
    type(filter, "SUB-06");
    expect(assetRows().length).toBe(4);
    type(filter, "no such asset");
    expect(pane().querySelector<HTMLElement>(".asset-table")?.hidden).toBe(true);
    expect(pane().querySelector<HTMLElement>(".empty")?.hidden).toBe(false);
    type(filter, "");
    expect(assetRows().length).toBe(20);
  });

  it("walks the list with the arrow keys, the pane following", () => {
    items()[0].click();
    items()[0].focus();
    expect(press(items()[0], "ArrowDown").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(items()[1]);
    expect(picked()).toBe(MISSING);
    press(items()[1], "ArrowUp");
    expect(document.activeElement).toBe(items()[0]);
    expect(picked()).toBe(AGE);

    // Past either end, on another key, or from the list itself, nothing moves.
    expect(press(items()[0], "ArrowUp").defaultPrevented).toBe(false);
    expect(press(items()[3], "ArrowDown").defaultPrevented).toBe(false);
    expect(press(items()[0], "Enter").defaultPrevented).toBe(false);
    expect(press(el("dandiset-issues"), "ArrowDown").defaultPrevented).toBe(false);
    expect(picked()).toBe(AGE);
  });

  it("filters the issues by severity, search and validator, the pane keeping to what is listed", () => {
    clickText(el("result-severity-filter"), "button", "Warning2");
    expect(names()).toEqual([AGE, MISSING]);
    expect(el("dandiset-count").textContent).toBe("2 of 4 issues · 60 results");
    clickText(el("result-severity-filter"), "button", "Error2");
    expect(pane().hidden).toBe(true);
    clickText(el("result-severity-filter"), "button", "Warning2");
    // The issue picked is filtered away, so the first of those left stands in for it.
    expect(names()).toEqual([RESOLUTION, LOCATION]);
    expect(picked()).toBe(RESOLUTION);
    clickText(el("result-severity-filter"), "button", "Error2");
    expect(picked()).toBe(AGE);

    const search = el<HTMLInputElement>("result-search");
    type(search, "sub-06");
    expect(texts(el("dandiset-issues"), ".pick-meta")).toEqual(["Error · 4 results · 4 of 24 assets"]);
    // The toggles count the issues the search keeps.
    expect(texts(el("result-severity-filter"), ".chip")).toEqual(["Error1", "Warning0", "Hint0"]);
    expect(texts(el("result-validator-filter"), ".chip")).toEqual(["nwbinspector1", "pynwb0"]);
    type(search, "no such thing");
    expect(el("dandiset-empty").hidden).toBe(false);
    expect(el("dandiset-empty").textContent).toBe("No issue matches the filters.");
    expect(el("dandiset-count").textContent).toBe("0 of 4 issues · 0 results");
    expect(pane().hidden).toBe(true);
    type(search, "");
    expect(pane().hidden).toBe(false);

    // A validator's toggle hides its issues, as a severity's does.
    expect(texts(el("result-validator-filter"), ".chip")).toEqual(["nwbinspector3", "pynwb1"]);
    clickText(el("result-validator-filter"), "button", "nwbinspector3");
    expect(names()).toEqual([MISSING]);
    // The severities are recounted among the validators shown, which keep their own counts.
    expect(texts(el("result-severity-filter"), ".chip")).toEqual(["Error1", "Warning0", "Hint0"]);
    expect(texts(el("result-validator-filter"), ".chip")).toEqual(["nwbinspector3", "pynwb1"]);
    expect(el("dandiset-count").textContent).toBe("1 of 4 issues · 36 results");
    clickText(el("result-validator-filter"), "button", "pynwb1");
    expect(el("dandiset-empty").hidden).toBe(false);
    clickText(el("result-validator-filter"), "button", "nwbinspector3");
    clickText(el("result-validator-filter"), "button", "pynwb1");
    expect(names()).toEqual([AGE, MISSING, RESOLUTION, LOCATION]);
  });

  it("lists the assets instead, each opening onto its results", () => {
    items()[1].click();
    el("group-files-btn").click();
    expect(el("group-files-btn").getAttribute("aria-pressed")).toBe("true");
    expect(el("dandiset-count").textContent).toBe("24 assets · 126 results");
    expect(items().length).toBe(24);
    expect(names()[0]).toBe("sub-01/sub-01_ses-01_ecephys.nwb");
    expect(items()[0].querySelector(".pick-meta")?.textContent).toBe("8 results of 4 issues");
    expect(items()[0].querySelector(".pick-meta .segbar")).not.toBe(null);
    expect(items()[0].querySelector(".swatch")).toBe(null);

    expect(picked()).toBe("sub-01/sub-01_ses-01_ecephys.nwb");
    expect(pane().querySelector(".detail-name")?.textContent).toBe("sub-01/sub-01_ses-01_ecephys.nwb");
    expect(texts(pane(), ".detail-stat-value")).toEqual(["8", "4"]);
    expect(texts(pane(), ".detail-stat-label")).toEqual(["results", "issues"]);
    expect(texts(pane(), "h4")).toEqual(["Results (8)"]);
    expect(pane().querySelectorAll(".result-list > li").length).toBe(8);
    expect(pane().querySelector(".result-list .sev-tag")?.textContent).toBe("Error");
    expect(pane().querySelector(".result-list .file-object")?.textContent).toBe("units/spike_times_index");
    expect(pane().querySelector(".file-links a")?.textContent).toBe("Open asset on Neurosift");

    // The issue picked is no asset, so the first asset is in the pane until one is picked.
    expect(open()).toEqual([]);
    items()[23].click();
    expect(picked()).toBe("sub-06/sub-06_ses-04_ecephys.nwb");
    expect(texts(pane(), ".detail-stat-label")).toEqual(["result", "issue"]);
    expect(open()).toEqual(["sub-06/sub-06_ses-04_ecephys.nwb"]);

    type(el<HTMLInputElement>("result-search"), "no such thing");
    expect(el("dandiset-empty").textContent).toBe("No asset matches the filters.");
    type(el<HTMLInputElement>("result-search"), "");

    el("group-issues-btn").click();
    expect(items().length).toBe(4);
    expect(picked()).toBe(AGE);
    expect(open()).toEqual([]);
  });

  it("opens on the issue the URL picks, among all of them, and follows the Back button to another", async () => {
    go(`?test&mock_data&dandiset=999001&open=${RESOLUTION}`);
    await vi.waitFor(() => expect(picked()).toBe(RESOLUTION));
    expect(names().length).toBe(4);
    items()[0].click();
    go(`?test&mock_data&dandiset=999001&open=${LOCATION}`);
    await vi.waitFor(() => expect(picked()).toBe(LOCATION));
    // Of several a link has open, as rows once were, the first is picked.
    go(`?test&mock_data&dandiset=999001&open=${MISSING}&open=${RESOLUTION}`);
    await vi.waitFor(() => expect(picked()).toBe(MISSING));
    // An issue the Dandiset does not have leaves the first in the pane.
    go("?test&mock_data&dandiset=999001&open=NWBI.no_such_check");
    await vi.waitFor(() => expect(picked()).toBe(AGE));
  });

  it("shows one issue alone where a link asks for it, in the pane, and every issue again from there", async () => {
    go(`?test&mock_data&dandiset=999001&issue=${RESOLUTION}`);
    await vi.waitFor(() => expect(el("pinned-issue").hidden).toBe(false));
    expect(el("pinned-issue-name").textContent).toBe(RESOLUTION);
    expect(names()).toEqual([RESOLUTION]);
    expect(picked()).toBe(RESOLUTION);
    expect(el("dandiset-count").textContent).toBe("1 of 4 issues · 18 results");
    // It is in the pane whatever the page has picked, so picking it is nothing to keep.
    items()[0].click();
    expect(open()).toEqual([]);
    el("unpin-issue-link").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el("pinned-issue").hidden).toBe(true));
    expect(names().length).toBe(4);
  });

  it("falls back to the records' counts where the results are not public", async () => {
    go(`?test&mock_data&dandiset=999006&issue=${RESOLUTION}`);
    await vi.waitFor(() => expect(el("results-status").classList.contains("unpublished")).toBe(true));
    expect(el("results-status").textContent).toContain("not public on GitHub");
    const labels = [...el("dandiset-links").querySelectorAll("a")].map((link) => link.getAttribute("aria-label"));
    expect(labels).toEqual(["On the DANDI Archive", "On Neurosift", "Capsule on GitHub"]);
    expect(el<HTMLButtonElement>("group-files-btn").disabled).toBe(true);
    expect(el("dandiset-count").textContent).toBe("1 of 2 issues · 6 results");
    expect(el("dandiset-count").title).toBe("");
    expect(names()).toEqual([RESOLUTION]);
    expect(picked()).toBe(RESOLUTION);
    expect(texts(pane(), "h4")).toEqual(["ID"]);
    expect(pane().querySelector(".hint")).toBe(null);
    expect(pane().querySelector(".meter-figure")?.textContent).toBe("6 of 6 assets");
    go("?test&mock_data&dandiset=999006");
    await vi.waitFor(() => expect(names()).toEqual([AGE, RESOLUTION]));
    items()[1].click();
    expect(pane().querySelector(".detail-name")?.textContent).toBe(RESOLUTION);
  });

  it("says why a failed capsule has no results", async () => {
    go("?test&mock_data&dandiset=999005");
    await vi.waitFor(() => expect(el("dandiset-title").textContent).toBe("Dandiset 999005"));
    expect(el("dandiset-note").hidden).toBe(false);
    expect(el("dandiset-note").textContent).toContain("This capsule is failed (exit code 3) after 2 h 8 min");
    expect(el("dandiset-issues-card").hidden).toBe(true);
    expect(texts(el("dandiset-meta"), "li")[1]).toBe("Capsule formed Jan 2, 2000");
    expect(texts(el("dandiset-stats"), ".dandiset-stat-value")).toEqual(["135"]);
    expect(texts(el("dandiset-stats"), ".dandiset-stat-label")).toEqual(["assets"]);
  });

  it("says when the tag never validated the Dandiset", async () => {
    go("?test&mock_data&dandiset=999999");
    await vi.waitFor(() => expect(el("dandiset-title").textContent).toBe("Dandiset 999999"));
    expect(el("dandiset-note").textContent).toBe("Dandiset 999999 has no capsule with this tag.");
    expect(el("dandiset-status").textContent).toBe("");
    expect(el("dandiset-meta").childElementCount).toBe(0);
    expect(el("dandiset-stats").childElementCount).toBe(0);
  });
});
