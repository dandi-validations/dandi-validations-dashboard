// @vitest-environment jsdom
// Boots on one mock Dandiset (`?test&mock_data&dandiset=999001`) and drives its view: the capsule's
// links and figures, its results by severity, its issues by issue and by asset with their messages
// and files, the filters, an issue pinned from the URL, and the Dandisets whose results are not
// public, that failed, or that the tag never validated.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_TAG } from "../../src/lib/mockData";
import { bootMain, clickText, el, stubScrolling } from "./helpers/mainHarness";

const texts = (root: ParentNode, selector: string): string[] =>
  [...root.querySelectorAll(selector)].map((node) => node.textContent?.trim() ?? "");

function go(search: string): void {
  window.history.pushState(null, "", search);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function open(details: HTMLDetailsElement): HTMLDetailsElement {
  details.open = true;
  details.dispatchEvent(new Event("toggle"));
  return details;
}

const rowsOf = (): HTMLDetailsElement[] => [
  ...el("dandiset-issues").querySelectorAll<HTMLDetailsElement>(":scope > li > details"),
];

beforeAll(async () => {
  await bootMain({
    url: "?test&mock_data&dandiset=999001",
    beforeImport: stubScrolling,
  });
  await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
});

describe("one Dandiset", () => {
  it("shows the capsule, its links and its figures", () => {
    expect(el("dandiset-view").hidden).toBe(false);
    expect(el("overview-view").hidden).toBe(true);
    expect(el("dandiset-title").textContent).toBe("Dandiset 999001");
    expect(el("dandiset-status").textContent).toBe("Successful");
    expect(texts(el("dandiset-links"), "a")).toEqual([
      "On the DANDI Archive",
      "On Neurosift",
      "Capsule on GitHub",
      "validation.jsonl",
    ]);
    expect(texts(el("dandiset-kpis"), ".stat-label")).toEqual([
      "Assets",
      "Issue results",
      "Assets with issues",
      "Distinct issues",
      "Run time",
    ]);
    expect([...el("dandiset-kpis").querySelectorAll(".stat-sub")].map((sub) => sub.textContent)).toEqual([
      "Peak memory 3.2 GB",
    ]);
    expect(el("dandiset-severity").querySelectorAll(".tallbar-block").length).toBe(2);
    expect(texts(el("dandiset-severity"), ".legend-item")).toEqual(["Error", "Warning"]);
    expect(el("dandiset-note").hidden).toBe(true);
    // Back to the Dandisets of the tag the Dandiset is of, as they were left.
    expect(el("back-link").getAttribute("href")).toBe(`/?test&mock_data&tag=${MOCK_TAG}`);
  });

  it("reads the full results and groups them by issue", () => {
    expect(el("results-status").textContent).toBe("126 issue results and 24 info, from validation.jsonl.");
    expect(texts(el("dandiset-issues"), ".issue-name")).toEqual([
      "NWBI.check_subject_age",
      "pynwb.VectorIndex/description: argument missing",
      "NWBI.check_units_resolution_is_set",
      "NWBI.check_electrodes_location_allen_ccf",
    ]);
    expect(rowsOf()[1].querySelector(".issue-meta")?.textContent).toBe("pynwb · NWB · 36 results · 2 IDs");
    expect(rowsOf()[0].querySelector(".meter-figure")?.textContent).toBe("24 of 24");
  });

  it("opens an issue onto its IDs, messages and assets, with a link to each asset", () => {
    const pynwb = open(rowsOf()[1]);
    expect(texts(pynwb, "h4")).toEqual(["IDs (2)", "Message", "Assets (18)"]);
    expect(pynwb.querySelectorAll(".file-list li").length).toBe(18);
    expect(pynwb.querySelector(".file-object")?.textContent).toBe("units/spike_times_index, units/electrodes_index");
    const age = open(rowsOf()[0]);
    expect(age.querySelectorAll(".file-list li").length).toBe(21);
    clickText(age, "button", "Show all 24 assets");
    expect(age.querySelectorAll(".file-list li").length).toBe(24);
    const links = [...pynwb.querySelectorAll<HTMLAnchorElement>(".file-links a")];
    expect(links.map((link) => link.textContent)).toEqual(Array<string>(18).fill("Open asset on Neurosift"));
    expect(links[0].href).toContain(
      "https://neurosift.app/nwb?url=https%3A%2F%2Fdandiarchive.s3.amazonaws.com%2Fblobs%2F",
    );

    const location = open(rowsOf()[3]);
    expect(texts(location, "h4")[0]).toBe("Messages (4)");
    expect(location.querySelector(".message-count")?.textContent).toBe("× 12");
  });

  it("filters the results by severity, search and validator", () => {
    clickText(el("result-severity-filter"), "button", "Warning2");
    expect(rowsOf().length).toBe(2);
    clickText(el("result-severity-filter"), "button", "Warning2");

    const search = el<HTMLInputElement>("result-search");
    search.value = "sub-06";
    search.dispatchEvent(new Event("input"));
    expect(texts(el("dandiset-issues"), ".meter-figure")).toEqual(["4 of 24"]);
    search.value = "no such thing";
    search.dispatchEvent(new Event("input"));
    expect(el("dandiset-empty").textContent).toBe("No issue matches the filters.");
    search.value = "";
    search.dispatchEvent(new Event("input"));

    const validator = el<HTMLSelectElement>("result-validator-filter");
    validator.value = "pynwb";
    validator.dispatchEvent(new Event("change"));
    expect(rowsOf().length).toBe(1);
    validator.value = "";
    validator.dispatchEvent(new Event("change"));
  });

  it("groups the results by asset, each asset opening onto its results", () => {
    el("group-files-btn").click();
    expect(el("group-files-btn").getAttribute("aria-pressed")).toBe("true");
    expect(rowsOf().length).toBe(24);
    expect(rowsOf()[0].querySelector(".issue-name")?.textContent).toBe("sub-01/sub-01_ses-01_ecephys.nwb");
    expect(rowsOf()[0].querySelector(".issue-meta")?.textContent).toBe("8 results of 4 issues");
    const file = open(rowsOf()[0]);
    expect(file.querySelectorAll(".result-list > li").length).toBe(8);
    expect(file.querySelector(".result-list .sev-tag")?.textContent).toBe("Error");
    expect(file.querySelector(".file-links a")?.textContent).toBe("Open asset on Neurosift");
    el("group-issues-btn").click();
    expect(rowsOf().length).toBe(4);
  });

  it("pins one issue from the URL, and shows every issue again from the pin", async () => {
    go("?test&mock_data&dandiset=999001&issue=NWBI.check_subject_age");
    await vi.waitFor(() => expect(el("pinned-issue").hidden).toBe(false));
    expect(el("pinned-issue-name").textContent).toBe("NWBI.check_subject_age");
    expect(rowsOf().length).toBe(1);
    expect(rowsOf()[0].open).toBe(true);
    el("unpin-issue-link").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await vi.waitFor(() => expect(el("pinned-issue").hidden).toBe(true));
    expect(rowsOf().length).toBe(4);
  });

  it("falls back to the records' counts where the results are not public", async () => {
    go("?test&mock_data&dandiset=999006&issue=NWBI.check_subject_age");
    await vi.waitFor(() => expect(el("results-status").classList.contains("unpublished")).toBe(true));
    expect(el("results-status").textContent).toContain("not public on GitHub");
    expect(texts(el("dandiset-links"), "a")).not.toContain("validation.jsonl");
    expect(el<HTMLButtonElement>("group-files-btn").disabled).toBe(true);
    expect(rowsOf().length).toBe(1);
    expect(texts(rowsOf()[0], "h4")).toEqual(["ID"]);
  });

  it("says why a failed capsule has no results", async () => {
    go("?test&mock_data&dandiset=999005");
    await vi.waitFor(() => expect(el("dandiset-title").textContent).toBe("Dandiset 999005"));
    expect(el("dandiset-note").hidden).toBe(false);
    expect(el("dandiset-note").textContent).toContain("This capsule is failed (exit code 3) after 2 h 8 min");
    expect(el("dandiset-issues-card").hidden).toBe(true);
    expect(el("dandiset-severity").childElementCount).toBe(0);
  });

  it("says when the tag never validated the Dandiset", async () => {
    go("?test&mock_data&dandiset=999999");
    await vi.waitFor(() => expect(el("dandiset-title").textContent).toBe("Dandiset 999999"));
    expect(el("dandiset-note").textContent).toBe("Dandiset 999999 has no capsule with this tag.");
    expect(el("dandiset-status").textContent).toBe("");
  });
});
