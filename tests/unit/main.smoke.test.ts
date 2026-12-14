// @vitest-environment jsdom
// Boots the real src/main.ts against the real index.html markup, reading the records from GitHub
// (a stand-in serving the mock records at their real URLs), and drives the shell end to end
// (version stamp, theme toggle, What's New modal). Besides covering main.ts's wiring, this guards
// the index.html/elements.ts id contract: getShell() and getElements() throw on import if any
// registered id is missing from the page.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { throwingStorage, type FetchRouter } from "@brain-bbqs/test-utils/vitest";
import { countChangelogVersions } from "@brain-bbqs/ui";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_TAG } from "../../src/lib/mockData";
import { THEME_KEY } from "../../src/lib/settings";
import { SUMMARY_GZIP_URL, recordsFileUrl, recordsManifestUrl } from "../../src/lib/sources";
import { bootMain, el, githubFetch, stubScrolling } from "./helpers/mainHarness";

const WHATS_NEW_RECENT_VERSIONS = 3;
let fetchMock: FetchRouter;

beforeAll(async () => {
  fetchMock = githubFetch();
  await bootMain({ fetch: fetchMock, beforeImport: stubScrolling });
});

describe("main.ts boot", () => {
  it("stamps the version into the footer link", () => {
    expect(el("version-indicator").textContent).toMatch(/^v\d+\.\d+\.\d+$/);
  });

  it("reads the summary, then the newest tag's manifest and the gzipped records it lists, from GitHub", async () => {
    await vi.waitFor(() => expect(el("dashboard").hidden).toBe(false));
    expect(el("load-card").hidden).toBe(true);
    expect(fetchMock.calls.slice(0, 2).map((call) => call.url)).toEqual([
      SUMMARY_GZIP_URL,
      recordsManifestUrl(MOCK_TAG),
    ]);
    expect(fetchMock.callsTo(`/${MOCK_TAG}/capsules.tsv`).map((call) => call.url)).toEqual([
      recordsFileUrl(MOCK_TAG, "capsules.tsv", true),
    ]);
    expect(el("tags-table").querySelector("[aria-current='true'] .tag-link")?.textContent).toBe(MOCK_TAG);
    expect(document.title).toBe("DANDI Validations");
  });

  it("says when it read the records, and reads them again from GitHub on Refresh", async () => {
    expect(el("records-status").textContent).toMatch(/^Records read \d{1,2}:\d\d\s?(AM|PM)?\s\S+$/);
    const before = fetchMock.callsTo("summary.tsv").length;
    el("refresh-btn").click();
    expect(el<HTMLButtonElement>("refresh-btn").disabled).toBe(true);
    expect(el("refresh-label").textContent).toBe("Refreshing…");
    await vi.waitFor(() => expect(el<HTMLButtonElement>("refresh-btn").disabled).toBe(false));
    expect(el("refresh-label").textContent).toBe("Refresh");
    const summaries = fetchMock.callsTo("summary.tsv");
    expect(summaries.length).toBe(before + 1);
    expect(summaries.at(-1)?.init?.cache).toBe("no-cache");
    expect(fetchMock.callsTo(`/${MOCK_TAG}/capsules.tsv`).at(-1)?.init?.cache).toBe("no-cache");
    expect(el("dashboard").classList.contains("is-loading")).toBe(false);
    expect(el("dandisets-grid").querySelectorAll(".dandiset-tile").length).toBe(6);
  });

  it("flips the theme from the header toggle and remembers the choice", () => {
    // The matchMedia stub reports a light OS preference and nothing is stored, so the first
    // click lands on dark.
    el("theme-toggle").click();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    el("theme-toggle").click();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
  });

  it("still flips the theme when storage refuses the write, and warns rather than throws", () => {
    const restoreStorage = throwingStorage();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      el("theme-toggle").click();
      expect(document.documentElement.dataset.theme).toBe("dark");
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("Could not save theme preference:", expect.any(Error));
    } finally {
      restoreStorage();
      warn.mockRestore();
    }
  });

  it("renders the changelog into the What's New modal", () => {
    const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf-8");
    const rendered = el("whats-new-content").querySelectorAll(".changelog-version");
    expect(rendered.length).toBe(Math.min(countChangelogVersions(changelog), WHATS_NEW_RECENT_VERSIONS));
    expect(el("whats-new-show-more").hidden).toBe(countChangelogVersions(changelog) <= WHATS_NEW_RECENT_VERSIONS);
  });

  it("opens and closes the modal from the footer, tracking the #changelog fragment", async () => {
    const modal = el<HTMLDialogElement>("whats-new-modal");
    el("whats-new-button").click();
    expect(modal.open).toBe(true);
    expect(window.location.hash).toBe("#changelog");

    el("whats-new-close").click();
    expect(modal.open).toBe(false);
    // The dialog's close event, and so the fragment cleanup, may be dispatched asynchronously.
    await vi.waitFor(() => expect(window.location.hash).toBe(""));
  });

  it("opens the modal when the page is pointed at the #changelog fragment", async () => {
    const modal = el<HTMLDialogElement>("whats-new-modal");
    window.location.hash = "changelog";
    await vi.waitFor(() => expect(modal.open).toBe(true));
    el("whats-new-close").click();
    await vi.waitFor(() => expect(window.location.hash).toBe(""));
  });

  it("closes the modal on a backdrop click", () => {
    const modal = el<HTMLDialogElement>("whats-new-modal");
    el("whats-new-button").click();
    expect(modal.open).toBe(true);
    // A click whose target is the <dialog> itself is a click on its backdrop; one on the
    // content inside it is not.
    el("whats-new-content").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(modal.open).toBe(true);
    modal.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(modal.open).toBe(false);
  });

  it("swaps in the entire changelog behind Show more", () => {
    const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf-8");
    el("whats-new-show-more").click();
    expect(el("whats-new-show-more").hidden).toBe(true);
    expect(el("whats-new-content").querySelectorAll(".changelog-version").length).toBe(
      countChangelogVersions(changelog),
    );
  });
});
