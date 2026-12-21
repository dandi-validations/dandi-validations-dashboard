import { describe, expect, it } from "vitest";
import { INJECTED_LOAD_ERROR, readTestInjection } from "../../src/lib/testInjection";

describe("readTestInjection", () => {
  it("is null without ?test, however many other params are present", () => {
    expect(readTestInjection("")).toBe(null);
    expect(readTestInjection("?mock_data")).toBe(null);
    expect(readTestInjection("?tag=x&dandiset=000008")).toBe(null);
  });

  it("is a no-op plan for a bare ?test", () => {
    expect(readTestInjection("?test")).toEqual({ mockData: false, freezeLoading: false, loadError: false });
  });

  it.each([
    ["?test&mock_data", { mockData: true, freezeLoading: false, loadError: false }],
    ["?mock_data&test&dandiset=999001", { mockData: true, freezeLoading: false, loadError: false }],
    ["?test&freeze_loading", { mockData: false, freezeLoading: true, loadError: false }],
    ["?test&load_error", { mockData: false, freezeLoading: false, loadError: true }],
  ])("reads %s", (search, plan) => {
    expect(readTestInjection(search)).toEqual(plan);
  });

  it("names its fake error as one", () => {
    expect(INJECTED_LOAD_ERROR).toContain("Test injection");
  });
});
