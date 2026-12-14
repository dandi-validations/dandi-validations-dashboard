import { describe, expect, it } from "vitest";
import { EMPTY_ROUTE, readRoute, sameRoute, tabOf, writeRoute } from "../../src/lib/route";

const TAG = "d0.82.0s0.14.0n0.7.2p4.2.0h6.2.0b3.0.2v0.12.0";

describe("readRoute", () => {
  it("reads the tag, the tab, the Dandiset and its issue", () => {
    expect(readRoute(`?tag=${TAG}&dandiset=000008&issue=NWBI.check_subject_age`)).toEqual({
      tag: TAG,
      view: "dandisets",
      dandiset: "000008",
      issue: "NWBI.check_subject_age",
    });
    expect(readRoute("?view=grid")).toEqual({ ...EMPTY_ROUTE, view: "grid" });
    expect(readRoute("?view=issues&q=severity:error")).toEqual({ ...EMPTY_ROUTE, view: "issues" });
    expect(readRoute("?view=status")).toEqual({ ...EMPTY_ROUTE, view: "status" });
    expect(readRoute("")).toEqual(EMPTY_ROUTE);
  });

  it("drops what cannot be one, and an issue without a Dandiset", () => {
    expect(readRoute("?tag=../x&dandiset=8&issue=a&view=settings")).toEqual(EMPTY_ROUTE);
    expect(readRoute("?issue=a")).toEqual(EMPTY_ROUTE);
    expect(readRoute("?dandiset=000008&issue=")).toEqual({ ...EMPTY_ROUTE, dandiset: "000008" });
  });
});

describe("tabOf", () => {
  it("is the route's tab, or the Dandisets for a Dandiset's page", () => {
    expect(tabOf({ ...EMPTY_ROUTE, view: "issues" })).toBe("issues");
    expect(tabOf({ ...EMPTY_ROUTE, view: "issues", dandiset: "000008" })).toBe("dandisets");
  });
});

describe("writeRoute", () => {
  it("round-trips a route, keeping the test flags bare", () => {
    const route = {
      tag: TAG,
      view: "dandisets" as const,
      dandiset: "000008",
      issue: "pynwb.VectorIndex: incorrect type - expected 'uint8'",
    };
    const search = writeRoute("?test&mock_data", route);
    expect(search.startsWith("?test&mock_data&tag=")).toBe(true);
    expect(readRoute(search)).toEqual(route);
  });

  it("writes a tab but the default one, no tab for a Dandiset's page, and no tag for the Status tab", () => {
    expect(EMPTY_ROUTE.view).toBe("dandisets");
    expect(writeRoute("", { ...EMPTY_ROUTE, view: "grid" })).toBe("?view=grid");
    expect(writeRoute(`?tag=${TAG}`, { ...EMPTY_ROUTE, tag: TAG, view: "issues" })).toBe(`?tag=${TAG}&view=issues`);
    expect(writeRoute(`?tag=${TAG}`, { ...EMPTY_ROUTE, tag: TAG, view: "status" })).toBe("?view=status");
    expect(writeRoute("?view=grid", { ...EMPTY_ROUTE, view: "dandisets" })).toBe("");
    expect(writeRoute("?view=grid", EMPTY_ROUTE)).toBe("");
    expect(writeRoute("", { ...EMPTY_ROUTE, view: "issues", dandiset: "000008" })).toBe("?dandiset=000008");
  });

  it("writes the page's own state after where it is, readably, dropping any other page's", () => {
    const state = new URLSearchParams([
      ["q", 'severity:error,warning -"a b" dandisets:>10'],
      ["open", "sub-01/sub-01_ecephys.nwb"],
      ["open", "a, b"],
    ]);
    expect(writeRoute("?test&mock_data&layout=grid&tile=40", { ...EMPTY_ROUTE, view: "issues" }, state)).toBe(
      "?test&mock_data&view=issues&q=severity:error,warning+-%22a+b%22+dandisets:%3E10&open=sub-01/sub-01_ecephys.nwb&open=a,+b",
    );
    expect(writeRoute("?view=issues&q=x&sort=-results", { ...EMPTY_ROUTE, view: "issues" })).toBe("?view=issues");
  });

  it("keeps a parameter no page owns where it was", () => {
    expect(writeRoute("?utm_source=x&dandiset=000008", { ...EMPTY_ROUTE, view: "grid" })).toBe(
      "?utm_source=x&view=grid",
    );
  });

  it("removes what the route no longer has", () => {
    expect(writeRoute(`?tag=${TAG}&dandiset=000008&issue=x`, { ...EMPTY_ROUTE, tag: TAG })).toBe(`?tag=${TAG}`);
    expect(writeRoute("?dandiset=000008", EMPTY_ROUTE)).toBe("");
  });

  it("compares routes", () => {
    expect(sameRoute(EMPTY_ROUTE, { tag: null, view: "dandisets", dandiset: null, issue: null })).toBe(true);
    expect(sameRoute(EMPTY_ROUTE, { ...EMPTY_ROUTE, tag: TAG })).toBe(false);
    expect(sameRoute(EMPTY_ROUTE, { ...EMPTY_ROUTE, dandiset: "000008" })).toBe(false);
    expect(sameRoute(EMPTY_ROUTE, { ...EMPTY_ROUTE, view: "grid" })).toBe(false);
    expect(sameRoute({ ...EMPTY_ROUTE, dandiset: "000008" }, { ...EMPTY_ROUTE, dandiset: "000008", issue: "x" })).toBe(
      false,
    );
  });
});
