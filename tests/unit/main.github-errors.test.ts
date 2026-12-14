// @vitest-environment jsdom
// Boots on a real Dandiset's link with GitHub answering only part of what main.ts asks for: the
// summary and the tag's records are there, but its results come back as a server error. The view
// shows the records' counts, says the full results could not be read, and reads them on a retry.
import { routeFetch, textResponse } from "@brain-bbqs/test-utils/vitest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_OLDER_TAG, MOCK_TAG, mockFiles } from "../../src/lib/mockData";
import { SUMMARY_GZIP_URL, SUMMARY_URL, recordsFileUrl, resultsUrl } from "../../src/lib/sources";
import { bootMain, el, fileResponse, stubScrolling } from "./helpers/mainHarness";

const files = mockFiles();
// The older tag's issues were never counted: its branch of the records has capsules.tsv alone.
files.delete(recordsFileUrl(MOCK_OLDER_TAG, "common_issues.tsv"));
files.delete(recordsFileUrl(MOCK_OLDER_TAG, "capsule_issues.jsonl"));
let failResults = true;

beforeAll(async () => {
  const fetch = routeFetch([
    {
      match: (url) => url === resultsUrl("999001", MOCK_TAG, true),
      // Read again without the blobs the files were streamed from, so no file can open in Neurosift.
      respond: (url) =>
        failResults
          ? textResponse("Server error", 500, false)
          : fileResponse(url, (files.get(url) ?? "").replaceAll(/https:\/\/dandiarchive\.s3[^"]*/g, "elsewhere")),
    },
    { match: (url) => files.has(url), respond: (url) => fileResponse(url, files.get(url) ?? "") },
    { match: () => true, respond: textResponse("404: Not Found", 404, false) },
  ]);
  await bootMain({ url: `?tag=${MOCK_TAG}&dandiset=999001`, fetch, beforeImport: stubScrolling });
});

describe("results GitHub fails to serve", () => {
  it("leave the records' counts in place, and say the results could not be read", async () => {
    await vi.waitFor(() => expect(el("results-status").classList.contains("error")).toBe(true));
    expect(el("results-status").textContent).toContain("The full results could not be read.");
    expect(el("results-status").textContent).toContain("answered 500");
    expect(el("dandiset-issues").querySelectorAll(":scope > li").length).toBe(4);
  });

  it("are read again from the retry", async () => {
    failResults = false;
    const retry = el("results-status").querySelector("button");
    retry?.click();
    await vi.waitFor(() => expect(el("results-status").classList.contains("loaded")).toBe(true));
    expect(el("dandiset-issues").querySelectorAll(".issue-name").length).toBe(4);
    el("group-files-btn").click();
    const file = el("dandiset-issues").querySelector<HTMLDetailsElement>(":scope > li > details");
    if (file === null) throw new Error("No file to open");
    file.open = true;
    file.dispatchEvent(new Event("toggle"));
    expect(file.querySelectorAll(".result-list > li").length).toBe(8);
    expect(file.querySelector(".file-links")).toBe(null);
    el("group-issues-btn").click();
  });

  it("say so on the issue tabs of a tag whose issues were never counted", async () => {
    window.history.pushState(null, "", `?tag=${MOCK_OLDER_TAG}&view=issues`);
    window.dispatchEvent(new PopStateEvent("popstate"));
    await vi.waitFor(() => expect(el("issues-card").hidden).toBe(false));
    await vi.waitFor(() =>
      expect(el("issues-empty").textContent).toBe("The issues of this capsule tag were not counted."),
    );
    expect(el("matrix-empty").textContent).toBe("No Dandiset's results have been read for this capsule tag.");
  });

  it("keep what they showed when a refresh cannot read the records, and say so", async () => {
    files.delete(SUMMARY_GZIP_URL);
    files.delete(SUMMARY_URL);
    el("refresh-btn").click();
    await vi.waitFor(() => expect(el("records-status").classList.contains("err")).toBe(true));
    expect(el("records-status").textContent).toContain("Refresh failed.");
    expect(el("records-status").textContent).toContain("not have been published");
    expect(el("dashboard").hidden).toBe(false);
    expect(el("dashboard").classList.contains("is-loading")).toBe(false);
    expect(el<HTMLButtonElement>("refresh-btn").disabled).toBe(false);
    expect(el("issues-empty").textContent).toBe("The issues of this capsule tag were not counted.");
  });
});
