// @vitest-environment jsdom
// Boots on a link to the Common Issues set up in full (`?test&mock_data&view=issues&q=...`), then
// goes to every other view by its URL: each is set up as its URL says, writes its controls back into it in
// place as they are set, and links to every other view as that view was last left.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { writeJobGridSettings } from "../../src/lib/jobGrid";
import { MOCK_OLDER_TAG, MOCK_TAG } from "../../src/lib/mockData";
import { DANDISETS_KEY, JOBS_KEY } from "../../src/lib/settings";
import { bootMain, el, stubScrolling } from "./helpers/mainHarness";

const OPEN = "NWBI.check_units_resolution_is_set";
const ASSET = "sub-01/sub-01_ses-01_ecephys.nwb";
const LATER_ASSET = "sub-02/sub-02_ses-03_ecephys.nwb";

const url = (): string => `${window.location.pathname}${window.location.search}`;
const pressed = (id: string): string | null => el(id).getAttribute("aria-pressed");
const names = (): string[] =>
  [...el("issues-list").querySelectorAll(".issue-name")].map((name) => name.textContent ?? "");
const chips = (id: string): string[] =>
  [...el(id).querySelectorAll(".chip")].map(
    (chip) => `${chip.textContent?.replace(/\d+$/, "")}:${chip.getAttribute("aria-pressed")}`,
  );
const href = (id: string): string | null => el(id).getAttribute("href");
/** The item a Dandiset's pane shows, as its list marks it. */
const picked = (): string | undefined =>
  el("dandiset-issues").querySelector('[aria-current="true"] .pick-name')?.textContent ?? undefined;

function go(search: string): void {
  window.history.pushState(null, "", search);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function click(id: string): void {
  el(id).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
}

beforeAll(async () => {
  await bootMain({
    url: `?test&mock_data&view=issues&q=severity:warning&sort=-results&open=${OPEN}`,
    beforeImport: () => {
      stubScrolling();
      // A cell size this browser kept, which a URL that says none takes.
      localStorage.setItem(JOBS_KEY, writeJobGridSettings({ cellSize: 9 }));
    },
  });
  await vi.waitFor(() => expect(el("issues-card").hidden).toBe(false));
});

describe("every view's state in its URL", () => {
  it("opens the common issues as the link set them up, and leaves the link as it was", () => {
    expect(chips("issue-severity-filter")).toEqual(["Error:false", "Warning:true", "Hint:false"]);
    expect(pressed("issue-sort-results-btn")).toBe("true");
    expect(pressed("issue-sort-descending-btn")).toBe("true");
    expect(names()).toEqual([
      "NWBI.check_electrodes_location_allen_ccf",
      "NWBI.check_units_resolution_is_set",
      "NWBI.check_intracellular_electrode_cell_id_exists",
    ]);
    const open = [...el("issues-list").querySelectorAll("details")].map((details) => details.open);
    expect(open).toEqual([false, true, false]);
    expect(url()).toBe(`/?test&mock_data&view=issues&q=severity:warning&sort=-results&open=${OPEN}`);
  });

  it("writes each control set into the URL in place, adding nothing to the history", async () => {
    const entries = window.history.length;
    click("issue-sort-ascending-btn");
    expect(url()).toBe(`/?test&mock_data&view=issues&q=severity:warning&sort=results&open=${OPEN}`);
    const severities = [...el("issue-severity-filter").querySelectorAll<HTMLButtonElement>(".chip")];
    severities[0].click();
    expect(new URLSearchParams(window.location.search).get("q")).toBe("severity:warning,error");
    severities[0].click();
    expect(new URLSearchParams(window.location.search).get("q")).toBe("severity:warning");
    // An issue opened and closed by hand.
    const details = el("issues-list").querySelectorAll("details")[0];
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    expect(new URLSearchParams(window.location.search).getAll("open")).toEqual([
      OPEN,
      "NWBI.check_intracellular_electrode_cell_id_exists",
    ]);
    details.open = false;
    details.dispatchEvent(new Event("toggle"));
    // A search, once typing pauses.
    const search = el<HTMLInputElement>("issue-search");
    search.value = "severity:warning units";
    search.dispatchEvent(new Event("input"));
    expect(new URLSearchParams(window.location.search).get("q")).toBe("severity:warning");
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).get("q")).toBe("severity:warning units"));
    search.value = "severity:warning";
    search.dispatchEvent(new Event("input"));
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).get("q")).toBe("severity:warning"));
    expect(window.history.length).toBe(entries);
  });

  it("carries the filters to the Issue Grid, which keeps its own order, and back", async () => {
    expect(href("tab-grid")).toBe("/?test&mock_data&view=grid&q=severity:warning");
    click("tab-grid");
    await vi.waitFor(() => expect(el("matrix-card").hidden).toBe(false));
    expect(el("matrix").querySelectorAll("tbody tr").length).toBe(3);
    click("matrix-sort-issues-btn");
    expect(url()).toBe("/?test&mock_data&view=grid&q=severity:warning&sort=issues");
    expect(href("tab-issues")).toBe(`/?test&mock_data&view=issues&q=severity:warning&sort=results&open=${OPEN}`);
    click("tab-issues");
    await vi.waitFor(() => expect(el("issues-card").hidden).toBe(false));
    expect(pressed("issue-sort-ascending-btn")).toBe("true");
    expect(href("tab-grid")).toBe("/?test&mock_data&view=grid&q=severity:warning&sort=issues");
    el("issues-more-btn").click();
    expect(url()).toBe(`/?test&mock_data&view=issues&q=severity:warning&sort=results&shown=all&open=${OPEN}`);
    // Back to the grid as it was left.
    window.history.back();
    await vi.waitFor(() => expect(el("matrix-card").hidden).toBe(false));
    expect(pressed("matrix-sort-issues-btn")).toBe("true");
  });

  it("starts another tag's issues unfiltered, all of them closed, in the order they were in", async () => {
    expect(href("tab-issues")).toContain("q=severity:warning");
    click("tab-issues");
    await vi.waitFor(() => expect(el("issues-card").hidden).toBe(false));
    el("tags-toggle").click();
    const older = [...el("tags-table").querySelectorAll<HTMLAnchorElement>(".tag-link")].find(
      (link) => link.textContent === MOCK_OLDER_TAG,
    )!;
    expect(older.getAttribute("href")).toBe(`/?test&mock_data&tag=${MOCK_OLDER_TAG}&view=issues&sort=results`);
    older.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(url()).toBe(`/?test&mock_data&tag=${MOCK_OLDER_TAG}&view=issues&sort=results`));
    await vi.waitFor(() => expect(el<HTMLInputElement>("issue-search").value).toBe(""));
    expect(chips("issue-severity-filter")).toEqual(["Error:false", "Warning:false", "Hint:false"]);
    expect(pressed("issue-sort-ascending-btn")).toBe("true");
  });

  it("puts the severities an older link to the issues keeps apart from its search in it", async () => {
    go("?test&mock_data&view=issues&q=units&severity=warning");
    await vi.waitFor(() => expect(url()).toBe("/?test&mock_data&view=issues&q=units+severity:warning"));
    expect(el<HTMLInputElement>("issue-search").value).toBe("units severity:warning");
    expect(chips("issue-severity-filter")).toEqual(["Error:false", "Warning:true", "Hint:false"]);
    expect(names()).toEqual(["NWBI.check_units_resolution_is_set"]);
  });

  it("puts the validator an older link to the issues keeps apart from its search in it", async () => {
    go("?test&mock_data&view=issues&validator=pynwb");
    await vi.waitFor(() => expect(url()).toBe("/?test&mock_data&view=issues&q=validator:pynwb"));
    expect(chips("issue-validator-filter")).toEqual(["nwbinspector:false", "pynwb:true"]);
    expect(names()).toEqual(["pynwb.VectorIndex/description: argument missing"]);
  });

  it("sets the Dandisets up as their URL says, keeping none of it in the browser", async () => {
    go("?test&mock_data&layout=grid&color=status&tile=48&sort=-assets&find=99900");
    await vi.waitFor(() => expect(el("dandisets-card").hidden).toBe(false));
    expect(pressed("layout-grid-btn")).toBe("true");
    expect(pressed("coloring-status-btn")).toBe("true");
    expect(pressed("grid-descending-btn")).toBe("true");
    expect(el<HTMLSelectElement>("grid-order").value).toBe("assets");
    expect(el<HTMLInputElement>("dandiset-search").value).toBe("99900");
    expect(el("dandisets-grid").classList.contains("labelled")).toBe(true);
    expect([...el("dandisets-grid").querySelectorAll(".tile-label")].map((tile) => tile.textContent)[0]).toBe("999005");
    expect(localStorage.getItem(DANDISETS_KEY)).toBe(null);
    expect(url()).toBe("/?test&mock_data&layout=grid&tile=48&color=status&sort=-assets&find=99900");
  });

  it("goes back from a Dandiset to the Dandisets as they were left", async () => {
    const tile = el("dandisets-grid").querySelector<HTMLAnchorElement>(".dandiset-tile")!;
    expect(tile.getAttribute("href")).toBe(`/?test&mock_data&tag=${MOCK_TAG}&dandiset=999005`);
    tile.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el("dandiset-view").hidden).toBe(false));
    const back = `/?test&mock_data&tag=${MOCK_TAG}&layout=grid&tile=48&color=status&sort=-assets&find=99900`;
    expect(href("back-link")).toBe(back);
    click("back-link");
    await vi.waitFor(() => expect(el("dandisets-card").hidden).toBe(false));
    expect(url()).toBe(back);
  });

  it("sets a Dandiset up as its URL says: grouped, filtered, with an item picked", async () => {
    go(`?test&mock_data&dandiset=999001&group=file&severity=warning&open=${LATER_ASSET}`);
    await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
    expect(pressed("group-files-btn")).toBe("true");
    expect(chips("result-severity-filter")).toEqual(["Error:false", "Warning:true", "Hint:false"]);
    expect(picked()).toBe(LATER_ASSET);
    expect(el("dandiset-detail").querySelector(".result-list")).not.toBe(null);
    expect(url()).toBe(`/?test&mock_data&dandiset=999001&group=file&severity=warning&open=${LATER_ASSET}`);
    // Another picked takes its place.
    el("dandiset-issues").querySelector<HTMLButtonElement>(".pick-btn")?.click();
    expect(picked()).toBe(ASSET);
    expect(url()).toBe(`/?test&mock_data&dandiset=999001&group=file&severity=warning&open=${ASSET}`);
    // Grouped by issue again, no asset is picked; each page more of them is shown is written as they are.
    el("group-issues-btn").click();
    expect(url()).toBe("/?test&mock_data&dandiset=999001&severity=warning");
    el("dandiset-more-btn").click();
    expect(url()).toBe("/?test&mock_data&dandiset=999001&severity=warning&shown=100");
  });

  it("sets a Dandiset's validators up as its URL says, and writes each toggled back", async () => {
    go("?test&mock_data&dandiset=999001&validator=pynwb");
    await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
    expect(chips("result-validator-filter")).toEqual(["nwbinspector:false", "pynwb:true"]);
    expect(picked()).toBe("pynwb.VectorIndex/description: argument missing");
    expect(url()).toBe("/?test&mock_data&dandiset=999001&validator=pynwb");
    const toggle = (name: string): void =>
      [...el("result-validator-filter").querySelectorAll<HTMLButtonElement>(".chip")]
        .find((chip) => chip.textContent?.startsWith(name))
        ?.click();
    toggle("nwbinspector");
    expect(url()).toBe("/?test&mock_data&dandiset=999001");
    toggle("pynwb");
    expect(url()).toBe("/?test&mock_data&dandiset=999001&validator=nwbinspector");
    toggle("nwbinspector");
    expect(url()).toBe("/?test&mock_data&dandiset=999001&validator=none");
  });

  it("keeps what an issue's assets are filtered to, once typing pauses, until another issue is picked", async () => {
    go("?test&mock_data&dandiset=999001&open=NWBI.check_subject_age&find=sub-06");
    await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
    const filter = el("dandiset-detail").querySelector<HTMLInputElement>(".asset-filter")!;
    expect(filter.value).toBe("sub-06");
    expect(el("dandiset-detail").querySelectorAll(".asset-table tbody tr").length).toBe(4);
    filter.value = "sub-05";
    filter.dispatchEvent(new Event("input"));
    expect(url()).toBe("/?test&mock_data&dandiset=999001&open=NWBI.check_subject_age&find=sub-06");
    await vi.waitFor(() =>
      expect(url()).toBe("/?test&mock_data&dandiset=999001&open=NWBI.check_subject_age&find=sub-05"),
    );
    el("dandiset-issues").querySelectorAll<HTMLButtonElement>(".pick-btn")[2].click();
    expect(url()).toBe(`/?test&mock_data&dandiset=999001&open=${OPEN}`);
  });

  it("unpins an issue to the Dandiset as it is set up, from its first page", async () => {
    go("?test&mock_data&dandiset=999001&issue=NWBI.check_subject_age&q=age&shown=100");
    await vi.waitFor(() => expect(el("pinned-issue").hidden).toBe(false));
    await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
    // The issue pinned is in the pane, though the URL picks nothing, and picking it writes nothing either.
    expect(picked()).toBe("NWBI.check_subject_age");
    el("dandiset-issues").querySelector<HTMLButtonElement>(".pick-btn")?.click();
    expect(url()).toBe("/?test&mock_data&dandiset=999001&issue=NWBI.check_subject_age&q=age&shown=100");
    expect(href("unpin-issue-link")).toBe("/?test&mock_data&dandiset=999001&q=age");
    const search = el<HTMLInputElement>("result-search");
    search.value = "subject";
    search.dispatchEvent(new Event("input"));
    expect(href("unpin-issue-link")).toBe("/?test&mock_data&dandiset=999001&q=subject");
    click("unpin-issue-link");
    await vi.waitFor(() => expect(el("pinned-issue").hidden).toBe(true));
    expect(url()).toBe("/?test&mock_data&dandiset=999001&q=subject");
    expect(el<HTMLInputElement>("result-search").value).toBe("subject");
  });

  it("sets the Status tab up as its URL says, the cell size kept where it says none, and drops a tag", async () => {
    go(`?test&mock_data&tag=${MOCK_TAG}&view=status`);
    await vi.waitFor(() => expect(el("jobs-content").hidden).toBe(false));
    expect(url()).toBe("/?test&mock_data&view=status&cell=9");
    go("?test&mock_data&view=status&range=week&state=failed,running&cell=12&find=99900");
    await vi.waitFor(() => expect(pressed("jobs-week-btn")).toBe("true"));
    expect(chips("jobs-state-filter")).toEqual([
      "Running:true",
      "Queued:false",
      "Succeeded:false",
      "Failed:true",
      "Cancelled:false",
    ]);
    expect(el<HTMLInputElement>("jobs-cell-size").value).toBe("12");
    expect(el<HTMLInputElement>("jobs-search").value).toBe("99900");
    expect(url()).toBe("/?test&mock_data&view=status&range=week&find=99900&state=running,failed&cell=12");
    el("jobs-all-btn").click();
    expect(url()).toBe("/?test&mock_data&view=status&find=99900&state=running,failed&cell=12");
    // The tabs lead to the views about a tag as they were left, of the tag the last of them was about: the
    // newest, as the Dandiset before was linked to without one.
    expect(href("tab-dandisets")).toBe("/?test&mock_data&layout=grid&tile=48&color=status&sort=-assets&find=99900");
  });

  it("leaves out what a view cannot take, and another view's state", async () => {
    go("?test&mock_data&view=grid&sort=bogus&layout=grid&severity=nope&validator=nobody&open=x");
    await vi.waitFor(() => expect(el("matrix-card").hidden).toBe(false));
    expect(url()).toBe("/?test&mock_data&view=grid");
  });
});
