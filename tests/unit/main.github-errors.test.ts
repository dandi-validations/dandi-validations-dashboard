// @vitest-environment jsdom
// Boots on a real Dandiset's link with GitHub answering only part of what main.ts asks for: the
// summary and the tag's records are there, but its results come back as a server error. The view
// shows the records' counts, says the full results could not be read, and reads them on a retry.
import { routeFetch, textResponse } from "@brain-bbqs/test-utils/vitest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MOCK_TAG, mockFiles } from "../../src/lib/mockData";
import { resultsUrl } from "../../src/lib/sources";
import { bootMain, el, stubScrolling } from "./helpers/mainHarness";

const files = mockFiles();
let failResults = true;

beforeAll(async () => {
  const fetch = routeFetch([
    {
      match: (url) => url === resultsUrl("999001", MOCK_TAG),
      respond: (url) => (failResults ? textResponse("Server error", 500, false) : textResponse(files.get(url) ?? "")),
    },
    { match: (url) => files.has(url), respond: (url) => textResponse(files.get(url) ?? "") },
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
  });
});
