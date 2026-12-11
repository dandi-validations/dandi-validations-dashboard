// @vitest-environment jsdom
// Boots on `?test&freeze_loading`: the records never arrive, so the loading card stays up.
import { beforeAll, describe, expect, it } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";

beforeAll(async () => {
  await bootMain("?test&freeze_loading");
});

describe("records still loading", () => {
  it("show the loading card, and nothing of the dashboard", () => {
    expect(el("load-card").hidden).toBe(false);
    expect(el("load-title").textContent).toBe("Loading the records");
    expect(el("load-status").textContent).toBe("Reading the summary of every capsule tag from GitHub…");
    expect(el("load-error").hidden).toBe(true);
    expect(el("dashboard").hidden).toBe(true);
  });
});
