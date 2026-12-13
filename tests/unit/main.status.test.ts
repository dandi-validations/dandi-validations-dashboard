// @vitest-environment jsdom
// Boots straight onto the Status tab, reading from GitHub (a stand-in serving the mock records at
// their real URLs): the tab reads only the jobs, and nothing of the capsule tags' records until
// another tab is opened, and comes back to the jobs from there.
import type { FetchRouter } from "@brain-bbqs/test-utils/vitest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_TAG } from "../../src/lib/mockData";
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
    // The mock jobs were queued in 2000, so on today's clock only those yet to end are within the week.
    expect(el("jobs-table").querySelectorAll("tbody tr")).toHaveLength(4);
    expect(el("jobs-live").textContent).toBe("Stale");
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

  it("comes back to the jobs, reading them again, and opens a Dandiset from them", async () => {
    const reads = fetchMock.callsTo("jobs.json").length;
    el("tab-status").click();
    expect(new URLSearchParams(window.location.search).get("view")).toBe("status");
    expect(el("status-view").hidden).toBe(false);
    expect(el("records-bar").hidden).toBe(true);
    await vi.waitFor(() => expect(fetchMock.callsTo("jobs.json").length).toBe(reads + 1));

    el("jobs-table").querySelector<HTMLAnchorElement>("tbody tr .dandiset-link")?.click();
    expect(new URLSearchParams(window.location.search).get("dandiset")).toBe("999001");
    expect(el("status-view").hidden).toBe(true);
    expect(el("dandiset-view").hidden).toBe(false);
    expect(el("tab-dandisets").getAttribute("aria-current")).toBe("page");
    // The summary is read once, however often the page goes to and from the Status tab.
    expect(fetchMock.callsTo("summary.tsv")).toHaveLength(1);
  });
});
