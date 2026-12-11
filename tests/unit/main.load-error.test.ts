// @vitest-environment jsdom
// Boots on `?test&load_error`: the records cannot be read, so the loading card turns into the
// error card, and its retry tries again (and, still faked, fails again).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { INJECTED_LOAD_ERROR } from "../../src/lib/testInjection";
import { bootMain, el } from "./helpers/mainHarness";

beforeAll(async () => {
  await bootMain("?test&load_error");
});

describe("records that cannot be loaded", () => {
  it("say so, with a way to try again", async () => {
    await vi.waitFor(() => expect(el("load-error").hidden).toBe(false));
    expect(el("load-title").textContent).toBe("The records could not be loaded");
    expect(el("load-error").textContent).toBe(INJECTED_LOAD_ERROR);
    expect(el("retry-load-btn").hidden).toBe(false);
    expect(el("load-status").hidden).toBe(true);
    expect(el("dashboard").hidden).toBe(true);
  });

  it("are read again from the retry", async () => {
    el("retry-load-btn").click();
    expect(el("load-title").textContent).toBe("Loading the records");
    await vi.waitFor(() => expect(el("load-error").hidden).toBe(false));
    // A fragment change is a popstate too; with no summary there is nothing to redraw.
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(el("dashboard").hidden).toBe(true);
  });
});
