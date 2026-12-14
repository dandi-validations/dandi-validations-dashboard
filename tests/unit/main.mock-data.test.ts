// @vitest-environment jsdom
// Boots on `?test&mock_data` and drives a capsule tag's tabs: the summary of every tag, which picks
// the tag, the Dandisets under their stat tiles, the common issues and their filters, the issues by
// Dandiset grid, and the links between them.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_OLDER_TAG, MOCK_TAG } from "../../src/lib/mockData";
import { bootMain, clickText, el, stubScrolling } from "./helpers/mainHarness";

const rows = (id: string): HTMLTableRowElement[] => [...el(id).querySelectorAll<HTMLTableRowElement>("tbody tr")];
/** Clicks the toggle of a filter's row whose words start with `label`, whatever its count. */
const toggle = (id: string, label: string): void =>
  [...el(id).querySelectorAll<HTMLButtonElement>(".chip")].find((chip) => chip.textContent?.startsWith(label))!.click();
const texts = (root: ParentNode, selector: string): string[] =>
  [...root.querySelectorAll(selector)].map((node) => node.textContent?.trim() ?? "");

function go(search: string): void {
  window.history.pushState(null, "", search);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

beforeAll(async () => {
  await bootMain({ url: "?test&mock_data", beforeImport: stubScrolling });
  await vi.waitFor(() => expect(el("dashboard").hidden).toBe(false));
});

describe("the overview of a capsule tag", () => {
  it("draws every tag of the summary, the newest picked", () => {
    const tags = rows("tags-table");
    expect(tags.length).toBe(2);
    expect(tags[0].getAttribute("aria-current")).toBe("true");
    expect(tags[0].querySelector(".tag-link")?.textContent).toBe(MOCK_TAG);
    expect(tags[0].querySelector(".status-cell .cell-sub")?.textContent).toBe("5 successful · 1 failed");
    expect(tags[1].querySelector(".status-cell .cell-sub")?.textContent).toBe("1 successful · 1 stalled");
    // Only the statuses some capsule of the summary is in.
    expect(texts(el("status-legend"), ".legend-item")).toEqual(["Successful", "Stalled", "Failed"]);
    expect(el("records-status").textContent?.replace(/\s/gu, " ")).toBe("Records read 4:05 AM UTC");
    const newest = tags[0].querySelector(".time-cell");
    expect(newest?.firstChild?.textContent).toBe("Jan 2, 2000");
    expect(newest?.querySelector(".cell-sub")?.textContent?.replace(/\s/gu, " ")).toBe("3:04 AM UTC");
  });

  it("folds the tags behind the picked tag's versions, which unfold them from their button or anywhere in their box", async () => {
    expect(el("tags-card").classList.contains("collapsed")).toBe(true);
    expect(el("tags-toggle-label").textContent).toBe("Show all 2 capsule tags");
    expect(el("tags-toggle").getAttribute("aria-expanded")).toBe("false");

    el("tags-toggle").click();
    expect(el("tags-card").classList.contains("collapsed")).toBe(false);
    expect(el("tags-toggle-label").textContent).toBe("Hide the capsule tags");
    expect(el("tags-toggle").getAttribute("aria-expanded")).toBe("true");
    // Only the button opens and closes them: a click elsewhere in the box leaves them be.
    document.querySelector<HTMLElement>(".tag-picker")!.click();
    expect(el("tags-toggle").getAttribute("aria-expanded")).toBe("true");

    // The tag's own link opens its records rather than folding the tags.
    el("tag-records-link").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 1 }));
    expect(el("tags-toggle").getAttribute("aria-expanded")).toBe("true");

    // As a dropdown, they fold away on a click anywhere else, on Escape, and on the tag already picked.
    el("kpis").click();
    expect(el("tags-card").classList.contains("collapsed")).toBe(true);
    el("tags-toggle").click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(el("tags-card").classList.contains("collapsed")).toBe(true);
    expect(document.activeElement).toBe(el("tags-toggle"));
    el("tags-toggle").click();
    rows("tags-table")[0].querySelector<HTMLElement>(".tag-link")!.click();
    expect(el("tags-card").classList.contains("collapsed")).toBe(true);
    el("tags-toggle").click();

    // Picking another tag folds them up again, on the tag just picked.
    rows("tags-table")[1].querySelector<HTMLElement>(".num")!.click();
    await vi.waitFor(() => expect(el("tag-records-link").textContent).toBe(MOCK_OLDER_TAG));
    expect(el("tags-card").classList.contains("collapsed")).toBe(true);
    go("?test&mock_data");
    await vi.waitFor(() => expect(el("tag-records-link").textContent).toBe(MOCK_TAG));
  });

  it("spells out the picked tag's versions, over the tag as a link to its branch of the records", () => {
    expect(texts(el("tag-versions"), "li")[0]).toBe("dandi0.0.2");
    expect(el("tag-versions").children.length).toBe(7);
    expect(el("tag-versions").querySelector<HTMLAnchorElement>("a.version-link")?.href).toBe(
      "https://github.com/dandi/dandi-cli",
    );
    expect(el("tag-records-link").textContent).toBe(MOCK_TAG);
    expect(el<HTMLAnchorElement>("tag-records-link").href).toContain(`/tree/${MOCK_TAG}`);
  });

  it("sums the tag up in stat tiles", () => {
    const tiles = Object.fromEntries(
      [...el("kpis").querySelectorAll(".stat-tile")].map((tile) => [
        tile.querySelector(".stat-label")?.textContent,
        tile.querySelector(".stat-value")?.textContent,
      ]),
    );
    expect(tiles).toMatchObject({
      "Dandisets scanned": "6",
      "Dandisets with errors": "80.0%",
      "Distinct issues": "7",
    });
    expect(Object.keys(tiles)).toContain("Total errors");
    expect(Object.keys(tiles)).toContain("Total warnings");
    // The total run time is the Status tab's, of the jobs themselves, and the tab shows no peak memory.
    expect(tiles["Run time"]).toBeUndefined();
    expect(tiles["Peak memory"]).toBeUndefined();
    expect(el("kpis").querySelectorAll(".stat-sub")).toHaveLength(0);
  });

  it("opens on the Dandisets tab, under the tags that pick what it is about", () => {
    expect(el("tab-dandisets").getAttribute("aria-current")).toBe("page");
    expect(el("tab-dandisets").classList.contains("active")).toBe(true);
    expect(el("tags-card").hidden).toBe(false);
    expect(el("dandisets-card").hidden).toBe(false);
    for (const id of ["issue-filters", "issues-card", "matrix-card"]) expect(el(id).hidden).toBe(true);
    expect(el<HTMLAnchorElement>("tab-dandisets").getAttribute("href")).toMatch(/\?test&mock_data$/);
    expect(el<HTMLAnchorElement>("tab-grid").getAttribute("href")).toMatch(/\?test&mock_data&view=grid$/);
  });

  it.each([
    ["tab-issues", "issues", ["issue-filters", "issues-card"], "Common Issues · DANDI Validations"],
    ["tab-grid", "grid", ["issue-filters", "matrix-card"], "Issue Grid · DANDI Validations"],
    ["tab-dandisets", null, ["dandisets-card"], "DANDI Validations"],
  ])("follows %s in place to its own sections", async (tab, view, shown, title) => {
    el(tab).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el(tab).getAttribute("aria-current")).toBe("page"));
    expect(new URLSearchParams(window.location.search).get("view")).toBe(view);
    expect(el("tags-card").hidden).toBe(false);
    const sections = ["issue-filters", "issues-card", "matrix-card", "dandisets-card"];
    expect(sections.filter((id) => !el(id).hidden)).toEqual(shown);
    expect(document.querySelectorAll("[aria-current='page']").length).toBe(1);
    expect(document.title).toBe(title);
  });

  it("names in the Dandisets' legend only the severities their results have", () => {
    expect(texts(el("severity-legend"), ".legend-item")).toEqual(["Error", "Warning", "Hint"]);
  });

  it("lists the common issues, most widespread first, with their share of the Dandisets", () => {
    expect(el("issues-count").textContent).toBe("7 issues");
    const first = el("issues-list").querySelector("li");
    expect(first?.querySelector(".issue-name")?.textContent).toBe("NWBI.check_subject_age");
    expect(first?.querySelector(".meter-figure")?.textContent).toBe("4 of 5");
    expect(el("issues-more-btn").hidden).toBe(true);
  });

  it.each([
    [
      "issue-sort-results-btn",
      ["NWBI.check_electrodes_location_allen_ccf", "pynwb.VectorIndex/description: argument missing"],
    ],
    ["issue-sort-files-btn", ["NWBI.check_subject_age", "pynwb.VectorIndex/description: argument missing"]],
    ["issue-sort-severity-btn", ["NWBI.check_subject_age", "pynwb.VectorIndex/description: argument missing"]],
    ["issue-sort-dandisets-btn", ["NWBI.check_subject_age", "NWBI.check_units_resolution_is_set"]],
  ])("sorts the common issues from %s, leaving the grid's rows as they were", (button, first) => {
    const grid = texts(el("matrix"), ".row-name");
    el(button).click();
    expect(el(button).getAttribute("aria-pressed")).toBe("true");
    expect(el("issue-sort-results-btn").parentElement?.querySelectorAll("[aria-pressed='true']").length).toBe(1);
    expect(texts(el("issues-list"), ".issue-name").slice(0, 2)).toEqual(first);
    expect(texts(el("matrix"), ".row-name")).toEqual(grid);
  });

  it("turns the common issues' order around from the direction toggle, and back", () => {
    el("issue-sort-ascending-btn").click();
    expect(el("issue-sort-ascending-btn").getAttribute("aria-pressed")).toBe("true");
    expect(el("issue-sort-descending-btn").getAttribute("aria-pressed")).toBe("false");
    // Fewest Dandisets first: the three issues in one Dandiset, the most results among them first.
    expect(texts(el("issues-list"), ".issue-name").slice(0, 3)).toEqual([
      "NWBI.check_intracellular_electrode_cell_id_exists",
      "NWBI.check_description",
      "NWBI.check_read_nwb",
    ]);
    expect(texts(el("issues-list"), ".issue-name").at(-1)).toBe("NWBI.check_subject_age");
    el("issue-sort-descending-btn").click();
    expect(texts(el("issues-list"), ".issue-name")[0]).toBe("NWBI.check_subject_age");
  });

  it("opens an issue onto the Dandisets that have it", () => {
    const row = el("issues-list").querySelectorAll("li")[3];
    const details = row.querySelector("details")!;
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    expect(texts(row, ".mini-table tbody td:first-child")).toEqual(["999001", "999002"]);
    expect(row.querySelector(".issue-body .hint")?.textContent).toContain("Grouped from 2 IDs");
    // Toggling again keeps the body it built.
    details.dispatchEvent(new Event("toggle"));
    expect(row.querySelectorAll(".mini-table").length).toBe(1);
  });

  it("filters the issues by severity, search and validator, and counts what is shown", () => {
    const search = el<HTMLInputElement>("issue-search");
    const pressed = (): string[] =>
      [...el("issue-severity-filter").querySelectorAll("[aria-pressed='true']")].map((chip) => chip.textContent ?? "");
    // A severity's toggle is its tag in the search, as on an issue's tags.
    toggle("issue-severity-filter", "Error");
    expect(search.value).toBe("severity:error");
    expect(el("issues-count").textContent).toBe("3 of 7 issues");
    expect(pressed()).toEqual(["Error3"]);
    toggle("issue-severity-filter", "Error");
    expect(search.value).toBe("");
    expect(el("issues-count").textContent).toBe("7 issues");
    expect(pressed()).toEqual([]);
    search.value = "allen severity:warning";
    search.dispatchEvent(new Event("input"));
    expect(pressed()).toEqual(["Warning1"]);
    toggle("issue-severity-filter", "Warning");
    expect(search.value).toBe("allen");
    // Several severities join in one term, whether from the toggles or an issue's tags.
    search.value = "severity:hint";
    search.dispatchEvent(new Event("input"));
    toggle("issue-severity-filter", "Error");
    expect(search.value).toBe("severity:hint,error");
    expect(el("issues-count").textContent).toBe("4 of 7 issues");
    expect(pressed()).toEqual(["Error3", "Hint1"]);
    clickText(el("issues-list"), ".issue-tag", "severityerror");
    expect(search.value).toBe("severity:hint");
    expect(pressed()).toEqual(["Hint1"]);

    search.value = "ALLEN";
    search.dispatchEvent(new Event("input"));
    expect(texts(el("issues-list"), ".issue-name")).toEqual(["NWBI.check_electrodes_location_allen_ccf"]);
    search.value = "nothing like it";
    search.dispatchEvent(new Event("input"));
    expect(el("issues-empty").hidden).toBe(false);
    expect(el("issues-empty").textContent).toBe("No issue matches the filters.");
    expect(el("matrix-empty").hidden).toBe(false);
    search.value = "";
    search.dispatchEvent(new Event("input"));

    // So is a validator's.
    toggle("issue-validator-filter", "pynwb");
    expect(search.value).toBe("validator:pynwb");
    expect(texts(el("issues-list"), ".issue-name")).toEqual(["pynwb.VectorIndex/description: argument missing"]);
    toggle("issue-validator-filter", "nwbinspector");
    expect(search.value).toBe("validator:pynwb,nwbinspector");
    expect(el("issues-count").textContent).toBe("7 issues");
    toggle("issue-validator-filter", "pynwb");
    toggle("issue-validator-filter", "nwbinspector");
    expect(search.value).toBe("");
  });

  it("counts each row of toggles among the issues the rest of the search keeps", () => {
    const search = el<HTMLInputElement>("issue-search");
    const counts = (): string[] => [
      ...texts(el("issue-severity-filter"), ".chip"),
      ...texts(el("issue-validator-filter"), ".chip"),
    ];
    const faded = (): string[] =>
      [...el("issue-filters").querySelectorAll(".chip.none")].map((chip) => chip.textContent ?? "");
    expect(counts()).toEqual(["Error3", "Warning3", "Hint1", "nwbinspector6", "pynwb1"]);
    // A validator picked recounts the severities among its issues; the validators keep theirs.
    toggle("issue-validator-filter", "pynwb");
    expect(counts()).toEqual(["Error1", "Warning0", "Hint0", "nwbinspector6", "pynwb1"]);
    expect(faded()).toEqual(["Warning0", "Hint0"]);
    // Those with none left take no click, as one could only find nothing.
    expect([...el("issue-filters").querySelectorAll("[aria-disabled='true']")].map((chip) => chip.textContent)).toEqual(
      ["Warning0", "Hint0"],
    );
    toggle("issue-severity-filter", "Warning");
    expect(search.value).toBe("validator:pynwb");
    // A severity picked as well recounts the validators among its issues.
    toggle("issue-severity-filter", "Error");
    expect(counts()).toEqual(["Error1", "Warning0", "Hint0", "nwbinspector2", "pynwb1"]);
    // Words narrow both.
    search.value = "allen";
    search.dispatchEvent(new Event("input"));
    expect(counts()).toEqual(["Error0", "Warning1", "Hint0", "nwbinspector1", "pynwb0"]);
    search.value = "";
    search.dispatchEvent(new Event("input"));
    expect(counts()).toEqual(["Error3", "Warning3", "Hint1", "nwbinspector6", "pynwb1"]);
    expect(faded()).toEqual([]);
  });

  it("narrows the issues by qualifiers in the search, and names those it cannot read", () => {
    const search = el<HTMLInputElement>("issue-search");
    const note = el("issue-search-note");
    const type = (query: string): void => {
      search.value = query;
      search.dispatchEvent(new Event("input"));
    };
    expect(note.hidden).toBe(true);
    type("severity:w -validator:pynwb dandisets:>=2 dandiset:999001");
    expect(texts(el("issues-list"), ".issue-name")).toEqual([
      "NWBI.check_units_resolution_is_set",
      "NWBI.check_electrodes_location_allen_ccf",
    ]);
    expect(el("issues-count").textContent).toBe("2 of 7 issues");
    expect(el("matrix").querySelectorAll("tbody tr").length).toBe(2);
    expect(note.hidden).toBe(true);

    // A toggle joins the severity typed, rather than repeating it.
    toggle("issue-severity-filter", "Error");
    expect(search.value).toBe("severity:w,error -validator:pynwb dandisets:>=2 dandiset:999001");
    type("severity:error severity:warning");
    expect(el("issues-count").textContent).toBe("3 of 7 issues");
    expect(note.textContent).toBe(
      "Ignored severity:warning, as an issue has one severity: give several in one term, as in severity:error,warning.",
    );

    type("assets:>40 severity:info dandiset:x");
    expect(texts(el("issues-list"), ".issue-name")).toEqual(["NWBI.check_subject_age"]);
    expect(note.hidden).toBe(false);
    expect(texts(note, "code")).toEqual(["severity:info", "dandiset:x"]);
    expect(note.textContent).toContain("as a severity is error, warning or hint.");
    type("");
    expect(note.hidden).toBe(true);
    expect(el("issues-count").textContent).toBe("7 issues");
  });

  it("draws the issues by Dandiset grid, a link where a Dandiset has the issue", () => {
    expect(texts(el("matrix"), ".col-head")).toEqual(["999001", "999002", "999003", "999004", "999006"]);
    expect(el("matrix").querySelectorAll("tbody tr").length).toBe(7);
    const cell = el("matrix").querySelector<HTMLAnchorElement>("a.cell");
    expect(cell?.getAttribute("aria-label")).toBe(
      "999001: 24 results of NWBI.check_subject_age in 24 assets, 100.0% of its assets",
    );
    expect(cell?.href).toContain("dandiset=999001");
    expect(el("matrix-count").textContent).toBe("Top 7 of 7 by 5 Dandisets");
  });

  it("sorts the grid's Dandisets by ID, by issues or by results", () => {
    expect(el("matrix-sort-id-btn").getAttribute("aria-pressed")).toBe("true");
    el("matrix-sort-results-btn").click();
    expect(texts(el("matrix"), ".col-head")).toEqual(["999001", "999002", "999003", "999006", "999004"]);
    expect(el("matrix-sort-results-btn").getAttribute("aria-pressed")).toBe("true");
    expect(el("matrix-sort-id-btn").getAttribute("aria-pressed")).toBe("false");
    el("matrix-sort-id-btn").click();
    expect(texts(el("matrix"), ".col-head")).toEqual(["999001", "999002", "999003", "999004", "999006"]);
  });

  it("shows a mark's figures in the tooltip on hover and focus", () => {
    const cell = el("matrix").querySelector<HTMLAnchorElement>("a.cell")!;
    cell.dispatchEvent(new MouseEvent("pointerenter", { clientX: 10, clientY: 10 }));
    expect(el("tooltip").hidden).toBe(false);
    expect(el("tooltip").querySelector(".tooltip-title")?.textContent).toBe("999001 · NWBI.check_subject_age");
    cell.dispatchEvent(new MouseEvent("pointermove", { clientX: 20, clientY: 20 }));
    cell.dispatchEvent(new MouseEvent("pointerleave"));
    expect(el("tooltip").hidden).toBe(true);

    const segment = el("dandisets-table").querySelector<HTMLElement>(".segment")!;
    segment.dispatchEvent(new FocusEvent("focus"));
    expect(el("tooltip").querySelectorAll(".tooltip-row").length).toBeGreaterThan(0);
    segment.dispatchEvent(new FocusEvent("blur"));
    expect(el("tooltip").hidden).toBe(true);
    segment.dispatchEvent(new MouseEvent("pointerenter"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(el("tooltip").hidden).toBe(true);
  });

  it("lists every Dandiset, ascending by ID, sortable and searchable", () => {
    const ids = () => rows("dandisets-table").map((row) => row.querySelector(".dandiset-link")?.textContent);
    expect(ids()).toEqual(["999001", "999002", "999003", "999004", "999005", "999006"]);
    clickText(el("dandisets-table"), ".sort-btn", "Dandiset↑");
    expect(ids()[0]).toBe("999006");
    clickText(el("dandisets-table"), ".sort-btn", "Results by severity");
    expect(ids()).toEqual(["999001", "999002", "999003", "999006", "999004", "999005"]);
    clickText(el("dandisets-table"), ".sort-btn", "Distinct issues");
    expect(ids().at(-1)).toBe("999005");
    for (const column of ["Status", "Assets", "Assets with issues", "Peak memory"]) {
      clickText(el("dandisets-table"), ".sort-btn", column);
      expect(ids().length).toBe(6);
    }

    const search = el<HTMLInputElement>("dandiset-search");
    search.value = "failed";
    search.dispatchEvent(new Event("input"));
    expect(ids()).toEqual(["999005"]);
    search.value = "000000";
    search.dispatchEvent(new Event("input"));
    expect(el("dandisets-empty").textContent).toBe("No Dandiset matches.");
    search.value = "";
    search.dispatchEvent(new Event("input"));
  });

  it("keeps the tab and the issue filters across a refresh", async () => {
    go("?test&mock_data&view=issues");
    await vi.waitFor(() => expect(el("issues-card").hidden).toBe(false));
    const search = el<HTMLInputElement>("issue-search");
    search.value = "allen";
    search.dispatchEvent(new Event("input"));
    el("refresh-btn").click();
    await vi.waitFor(() => expect(el<HTMLButtonElement>("refresh-btn").disabled).toBe(false));
    expect(el("issues-card").hidden).toBe(false);
    expect(search.value).toBe("allen");
    expect(texts(el("issues-list"), ".issue-name")).toEqual(["NWBI.check_electrodes_location_allen_ccf"]);
    search.value = "";
    search.dispatchEvent(new Event("input"));
    go("?test&mock_data");
    await vi.waitFor(() => expect(el("dandisets-card").hidden).toBe(false));
  });

  it("follows a Dandiset's link in place, and Back returns to the overview", async () => {
    const link = el("dandisets-table").querySelector<HTMLAnchorElement>(".dandiset-link")!;
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    expect(new URLSearchParams(window.location.search).get("dandiset")).toBe(link.textContent);
    expect(el("dandiset-view").hidden).toBe(false);
    expect(el("overview-view").hidden).toBe(true);
    expect(el("tags-card").hidden).toBe(false);
    expect(document.title).toBe(`Dandiset ${link.textContent} · DANDI Validations`);

    el("back-link").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el("overview-view").hidden).toBe(false));
    const params = new URLSearchParams(window.location.search);
    expect(params.has("dandiset")).toBe(false);
    expect(params.has("view")).toBe(false);
    expect(el("dandisets-card").hidden).toBe(false);
  });

  it("follows a grid cell to its Dandiset filtered to the issue, and a column to the Dandiset", async () => {
    const cell = el("matrix").querySelector<HTMLAnchorElement>("a.cell")!;
    cell.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el("dandiset-view").hidden).toBe(false));
    let params = new URLSearchParams(window.location.search);
    expect([params.get("dandiset"), params.get("issue")]).toEqual(["999001", "NWBI.check_subject_age"]);

    const column = el("matrix").querySelector<HTMLAnchorElement>(".col-head a")!;
    column.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(new URLSearchParams(window.location.search).has("issue")).toBe(false));
    params = new URLSearchParams(window.location.search);
    expect(params.get("dandiset")).toBe("999001");

    el("back-link").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el("dandiset-view").hidden).toBe(true));
  });

  it("leaves a modified click on a link to the browser", () => {
    const link = el("dandisets-table").querySelector<HTMLAnchorElement>(".dandiset-link")!;
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true });
    let leftToTheBrowser = false;
    // Notes what the app did with the click, then stops jsdom, which cannot open a new tab.
    const note = (seen: Event) => {
      leftToTheBrowser = !seen.defaultPrevented;
      seen.preventDefault();
    };
    document.addEventListener("click", note);
    link.dispatchEvent(event);
    document.removeEventListener("click", note);
    expect(leftToTheBrowser).toBe(true);
    expect(el("dandiset-view").hidden).toBe(true);
  });

  it("switches to another tag from its row anywhere, and back from its link", async () => {
    rows("tags-table")[1].querySelector<HTMLElement>(".num")!.click();
    await vi.waitFor(() => expect(rows("tags-table")[1].getAttribute("aria-current")).toBe("true"));
    expect(new URLSearchParams(window.location.search).get("tag")).toBe(MOCK_OLDER_TAG);
    expect(el("issues-count").textContent).toBe("1 issue");
    expect(rows("dandisets-table").length).toBe(2);

    const newest = rows("tags-table")[0].querySelector<HTMLAnchorElement>(".tag-link")!;
    newest.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(rows("tags-table")[0].getAttribute("aria-current")).toBe("true"));
    expect(el("issues-count").textContent).toBe("7 issues");
    // A click on the row already picked changes nothing.
    const before = window.location.href;
    rows("tags-table")[0].querySelector<HTMLElement>(".num")!.click();
    expect(window.location.href).toBe(before);
  });

  it("says when a tag's records cannot be loaded, keeping what it showed", async () => {
    go("?test&mock_data&tag=d9.9.9");
    await vi.waitFor(() => expect(el("tag-error").hidden).toBe(false));
    expect(el("tag-error-message").textContent).toContain("capsule tag d9.9.9 could not be loaded");
    expect(el("tag-error-message").textContent).toContain("not have been published");
    expect(el("dashboard").hidden).toBe(false);
    expect(rows("tags-table")[0].getAttribute("aria-current")).toBe("true");
    el("retry-tag-btn").click();
    await vi.waitFor(() => expect(el("dashboard").classList.contains("is-loading")).toBe(false));
    expect(el("tag-error").hidden).toBe(false);

    go("?test&mock_data");
    await vi.waitFor(() => expect(el("tag-error").hidden).toBe(true));
  });
});
