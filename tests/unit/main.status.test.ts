// @vitest-environment jsdom
// Boots straight onto the Status tab, reading from GitHub (a stand-in serving the mock records at
// their real URLs): the tab reads only the jobs, and nothing of the capsule tags' records until
// another tab is opened, and comes back to the jobs from there.
import type { FetchRouter } from "@brain-bbqs/test-utils/vitest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_TAG } from "../../src/lib/mockData";
import { JOBS_KEY } from "../../src/lib/settings";
import { JOBS_URL } from "../../src/lib/sources";
import { bootMain, el, githubFetch, stubScrolling } from "./helpers/mainHarness";

let fetchMock: FetchRouter;

beforeAll(async () => {
  fetchMock = githubFetch();
  await bootMain({ url: "?view=status", fetch: fetchMock, beforeImport: stubScrolling });
  await vi.waitFor(() => expect(el("jobs-content").hidden).toBe(false));
});

describe("the Status tab", () => {
  it("reads the jobs alone, and shows them in place of a capsule tag's records", () => {
    expect(fetchMock.calls.map((call) => call.url)).toEqual([JOBS_URL]);
    expect(fetchMock.calls[0].init?.cache).toBe("no-cache");
    expect(el("load-card").hidden).toBe(true);
    expect(el("dashboard").hidden).toBe(false);
    expect(el("status-view").hidden).toBe(false);
    for (const id of ["records-bar", "tags-card", "overview-view", "dandiset-view", "dashboard-note"]) {
      expect(el(id).hidden).toBe(true);
    }
    expect(el("tab-status").getAttribute("aria-current")).toBe("page");
    expect(el("tab-dandisets").getAttribute("aria-current")).toBe(null);
    expect(document.title).toBe("Status · DANDI Validations");
    // The tab opens on all time, a block a week since the jobs go back years, every Dandiset a square in
    // each (one across, where the page is not laid out): the latest 30 weeks hold none of the mock's jobs
    // of 2000, which are a click away. Over the last week, only the jobs that have yet to end are left,
    // drawn in its first day.
    expect(el("jobs-grid").querySelector<HTMLElement>(".jobs-plot")?.style.height).toBe("36px");
    expect(el("jobs-grid").querySelectorAll(".job-cell")).toHaveLength(0);
    expect(el("jobs-more-btn").hidden).toBe(false);
    expect(el("jobs-more-btn").textContent).toBe("Show 30 earlier weeks");
    el("jobs-week-btn").click();
    expect(el("jobs-grid").querySelectorAll(".job-cell")).toHaveLength(4);
  });

  it("sizes the squares of the 4 Dandisets of the last week from the gear beside the states, and keeps the size", () => {
    const button = el<HTMLButtonElement>("jobs-settings-btn");
    const slider = el<HTMLInputElement>("jobs-cell-size");
    const plot = (): HTMLElement | null => el("jobs-grid").querySelector<HTMLElement>(".jobs-plot");
    expect(el("jobs-settings-panel").hidden).toBe(true);
    button.click();
    expect(el("jobs-settings-panel").hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(slider.value).toBe("6");
    expect(plot()?.style.height).toBe("24px");
    slider.value = "10";
    slider.dispatchEvent(new Event("input"));
    slider.dispatchEvent(new Event("change"));
    expect(el("jobs-cell-size-value").textContent).toBe("10 px");
    expect(plot()?.style.height).toBe("40px");
    expect(localStorage.getItem(JOBS_KEY)).toBe(JSON.stringify({ cellSize: 10 }));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(el("jobs-settings-panel").hidden).toBe(true);
  });

  it("reads the summary and the newest tag's records once another tab is opened", async () => {
    el("tab-dandisets").click();
    expect(new URLSearchParams(window.location.search).get("view")).toBe(null);
    await vi.waitFor(() => expect(el("dandisets-table").querySelectorAll("tbody tr")).toHaveLength(6));
    expect(fetchMock.callsTo("summary.tsv")).toHaveLength(1);
    expect(fetchMock.callsTo(`/${MOCK_TAG}/capsules.tsv`)).toHaveLength(1);
    expect(el("status-view").hidden).toBe(true);
    expect(el("records-bar").hidden).toBe(false);
    expect(el("tags-card").hidden).toBe(false);
    expect(el("overview-view").hidden).toBe(false);
    expect(document.title).toBe("DANDI Validations");
  });

  it("comes back to the jobs, reading them again, each linking to its run", async () => {
    const reads = fetchMock.callsTo("jobs.json").length;
    el("tab-status").click();
    expect(new URLSearchParams(window.location.search).get("view")).toBe("status");
    expect(el("status-view").hidden).toBe(false);
    expect(el("records-bar").hidden).toBe(true);
    await vi.waitFor(() => expect(fetchMock.callsTo("jobs.json").length).toBe(reads + 1));

    // Still over the last week, where 999001's running job is drawn.
    const cell = el("jobs-grid").querySelector<HTMLAnchorElement>('.job-cell[aria-label^="Dandiset 999001,"]');
    expect(cell?.href).toBe("https://github.com/dandi-validations/999001/actions/runs/9000026");
    expect(cell?.target).toBe("_blank");
    // The summary is read once, however often the page goes to and from the Status tab.
    expect(fetchMock.callsTo("summary.tsv")).toHaveLength(1);
  });

  it("reads the capsules of every tag, for the tags of the runs, once the grid is pointed at", async () => {
    const reads = fetchMock.callsTo("/capsules.tsv").length;
    el("jobs-grid").dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    await vi.waitFor(() => expect(fetchMock.callsTo("/capsules.tsv").length).toBe(reads + 2));
  });
});
